-- ============================================================
-- MIGRATION: 20261209120000_add_scheduled_service_status.sql
-- Adiciona o status "Serviço Agendado" e o campo obrigatório
-- condicional `scheduled_at` (Data e Hora do Agendamento) nas O.S.
--
-- ALTERAÇÕES:
--   1. Coluna `scheduled_at TIMESTAMPTZ` + índice parcial em `service_orders`.
--   2. Constraint `service_orders_status_check` atualizada com 'Serviço Agendado'
--      + constraint `service_orders_scheduled_at_required` como defesa em profundidade.
--   3. Matriz `order_status_transitions` atualizada com 'Serviço Agendado'
--      como etapa operacional ativa (transições livres entre ativas; reabertura
--      de terminais restrita a admin).
--   4. Trigger `trigger_enforce_order_status` (INSERT + UPDATE OF status, scheduled_at)
--      e função `enforce_order_status_rules()` bloqueando status 'Serviço Agendado'
--      sem `scheduled_at`.
--   5. RPC `change_order_status` com parâmetro opcional `scheduled_at TIMESTAMPTZ DEFAULT NULL`
--      (drop do overload legado de 4 argumentos para evitar ambiguidade no PostgREST).
--   6. RPC `save_order` extraindo e persistindo `scheduled_at` em INSERT e UPDATE.
-- ============================================================

-- 1. COLUNA E ÍNDICE PARCIAL PARA AGENDAMENTO
ALTER TABLE public.service_orders
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_service_orders_scheduled_at
  ON public.service_orders (scheduled_at)
  WHERE scheduled_at IS NOT NULL;


-- 2. CONSTRAINTS DE STATUS E INTEGRIDADE DO AGENDAMENTO
ALTER TABLE public.service_orders
  DROP CONSTRAINT IF EXISTS service_orders_status_check;

ALTER TABLE public.service_orders
  ADD CONSTRAINT service_orders_status_check
  CHECK (status IN (
    'Aguardando Equipamento',
    'Serviço Agendado',
    'Em Análise',
    'Aguardando Aprovação',
    'Aprovado',
    'Aguardando Peças',
    'Em Execução',
    'Em Testes',
    'Pronto para Retirada',
    'Finalizado',
    'Cancelado'
  ));

ALTER TABLE public.service_orders
  DROP CONSTRAINT IF EXISTS service_orders_scheduled_at_required;

ALTER TABLE public.service_orders
  ADD CONSTRAINT service_orders_scheduled_at_required
  CHECK (status <> 'Serviço Agendado' OR scheduled_at IS NOT NULL);


-- 3. MATRIZ COMPLETA DE TRANSIÇÕES DA O.S.
-- Etapas ativas -> qualquer outro status: liberado para equipe operacional (requires_admin = false)
-- Etapas terminais (Finalizado / Cancelado) -> qualquer outro status: restrito a admin (requires_admin = true)
WITH all_statuses(status_name, is_terminal) AS (
  VALUES
    ('Aguardando Equipamento', FALSE),
    ('Serviço Agendado',       FALSE),
    ('Em Análise',             FALSE),
    ('Aguardando Aprovação',   FALSE),
    ('Aprovado',               FALSE),
    ('Aguardando Peças',       FALSE),
    ('Em Execução',            FALSE),
    ('Em Testes',              FALSE),
    ('Pronto para Retirada',   FALSE),
    ('Finalizado',             TRUE),
    ('Cancelado',              TRUE)
)
INSERT INTO public.order_status_transitions (from_status, to_status, requires_admin)
SELECT
  s_from.status_name AS from_status,
  s_to.status_name   AS to_status,
  s_from.is_terminal AS requires_admin
FROM all_statuses s_from
CROSS JOIN all_statuses s_to
WHERE s_from.status_name <> s_to.status_name
ON CONFLICT (from_status, to_status) DO UPDATE
SET requires_admin = EXCLUDED.requires_admin;


-- 4. TRIGGER DE VALIDAÇÃO DE TRANSIÇÕES E REGRAS DE STATUS
CREATE OR REPLACE FUNCTION public.enforce_order_status_rules()
RETURNS TRIGGER AS $$
DECLARE
  v_transition RECORD;
  v_user_role TEXT;
  v_user_id UUID;
BEGIN
  -- Em INSERT, validar invariantes de campos obrigatórios do status inicial
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'Serviço Agendado' AND NEW.scheduled_at IS NULL THEN
      RAISE EXCEPTION 'Para marcar como Serviço Agendado, informe a Data do Agendamento.';
    END IF;
    RETURN NEW;
  END IF;

  -- Se o status não mudou, validar apenas invariantes do status atual (ex.: impedir limpar scheduled_at)
  IF OLD.status = NEW.status THEN
    IF NEW.status = 'Serviço Agendado' AND NEW.scheduled_at IS NULL THEN
      RAISE EXCEPTION 'Para marcar como Serviço Agendado, informe a Data do Agendamento.';
    END IF;
    RETURN NEW;
  END IF;

  -- 1. Validar se a transição existe na matriz
  SELECT * INTO v_transition
  FROM public.order_status_transitions
  WHERE from_status = OLD.status AND to_status = NEW.status;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transição de status inválida: não é permitido mover de "%" para "%".', OLD.status, NEW.status;
  END IF;

  -- 2. Validar permissão de admin se exigido pela transição (reabrir Finalizado/Cancelado)
  IF v_transition.requires_admin THEN
    v_user_id := auth.uid();
    IF v_user_id IS NOT NULL THEN
      SELECT role INTO v_user_role
      FROM public.profiles
      WHERE user_id = v_user_id AND company_id = NEW.company_id;

      IF v_user_role IS NULL OR v_user_role != 'admin' THEN
        RAISE EXCEPTION 'Apenas administradores podem reabrir ou alterar uma O.S. em "%".', OLD.status;
      END IF;
    END IF;
  END IF;

  -- 3. Validação ao finalizar OS: exige problema relatado, laudo técnico ou valor > 0
  IF NEW.status = 'Finalizado' THEN
    IF COALESCE(BTRIM(NEW.reported_problem), '') = ''
       AND COALESCE(BTRIM(NEW.technical_report), '') = ''
       AND COALESCE(NEW.total_value, 0) <= 0 THEN
      RAISE EXCEPTION 'Não é permitido finalizar uma Ordem de Serviço vazia (informe o problema/laudo ou adicione itens/serviços).';
    END IF;
  END IF;

  -- 4. Validação ao agendar OS: exige Data do Agendamento
  IF NEW.status = 'Serviço Agendado' AND NEW.scheduled_at IS NULL THEN
    RAISE EXCEPTION 'Para marcar como Serviço Agendado, informe a Data do Agendamento.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trigger_enforce_order_status ON public.service_orders;
CREATE TRIGGER trigger_enforce_order_status
  BEFORE INSERT OR UPDATE OF status, scheduled_at ON public.service_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_order_status_rules();

REVOKE ALL ON FUNCTION public.enforce_order_status_rules() FROM PUBLIC, anon, authenticated;


-- 5. RPC UNIFICADA: change_order_status (com suporte retrocompatível a scheduled_at)
-- Remover overload anterior de 4 argumentos para evitar ambiguidade na resolução RPC do PostgREST
DROP FUNCTION IF EXISTS public.change_order_status(UUID, TEXT, TEXT, JSONB);

CREATE OR REPLACE FUNCTION public.change_order_status(
  order_id UUID,
  new_status TEXT,
  reason TEXT DEFAULT NULL,
  payment_data JSONB DEFAULT NULL,
  scheduled_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_company_id UUID;
  v_order RECORD;
  v_saved_order RECORD;
BEGIN
  v_company_id := public.get_my_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: Usuário não vinculado a uma empresa.';
  END IF;

  IF public.is_company_read_only(v_company_id) THEN
    RAISE EXCEPTION 'A conta está em modo apenas-leitura. Alterações de status não são permitidas.';
  END IF;

  SELECT * INTO v_order
  FROM public.service_orders
  WHERE id = order_id AND company_id = v_company_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ordem de Serviço % não encontrada ou já excluída.', order_id;
  END IF;

  IF v_order.status = new_status THEN
    IF v_order.status NOT IN ('Finalizado', 'Cancelado')
       AND change_order_status.scheduled_at IS NOT NULL
       AND v_order.scheduled_at IS DISTINCT FROM change_order_status.scheduled_at THEN
      UPDATE public.service_orders
      SET scheduled_at = change_order_status.scheduled_at
      WHERE id = order_id AND company_id = v_company_id;

      SELECT * INTO v_saved_order FROM public.service_orders WHERE id = order_id;
      RETURN to_jsonb(v_saved_order);
    END IF;

    RETURN to_jsonb(v_order);
  END IF;

  IF payment_data IS NOT NULL THEN
    UPDATE public.service_orders
    SET
      status = new_status,
      scheduled_at = COALESCE(change_order_status.scheduled_at, service_orders.scheduled_at),
      pago = COALESCE((payment_data->>'pago')::boolean, pago),
      payment_status = COALESCE(payment_data->>'payment_status', CASE WHEN (payment_data->>'pago')::boolean THEN 'pago' ELSE payment_status END),
      payment_method = COALESCE(payment_data->>'payment_method', payment_method),
      payment_date = CASE
        WHEN (payment_data->>'payment_date') IS NOT NULL AND (payment_data->>'payment_date') != ''
        THEN (payment_data->>'payment_date')::date
        WHEN (payment_data->>'pago')::boolean THEN (now() AT TIME ZONE 'America/Sao_Paulo')::date
        ELSE payment_date
      END
    WHERE id = order_id AND company_id = v_company_id;
  ELSE
    UPDATE public.service_orders
    SET
      status = new_status,
      scheduled_at = COALESCE(change_order_status.scheduled_at, service_orders.scheduled_at)
    WHERE id = order_id AND company_id = v_company_id;
  END IF;

  IF reason IS NOT NULL AND reason != '' THEN
    UPDATE public.order_status_history
    SET reason = change_order_status.reason
    WHERE id = (
      SELECT h.id FROM public.order_status_history h
      WHERE h.service_order_id = change_order_status.order_id
      ORDER BY h.created_at DESC
      LIMIT 1
    );
  END IF;

  SELECT * INTO v_saved_order FROM public.service_orders WHERE id = order_id;
  RETURN to_jsonb(v_saved_order);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.change_order_status(uuid, text, text, jsonb, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_order_status(uuid, text, text, jsonb, timestamptz) TO authenticated, service_role;


-- 6. RPC save_order: extrair e persistir `scheduled_at` em INSERT e UPDATE
CREATE OR REPLACE FUNCTION public.save_order(
  order_data JSONB,
  items_data JSONB DEFAULT '[]'::jsonb,
  services_data JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id UUID;
  v_order_id UUID;
  v_client_id UUID;
  v_equipment_id UUID;
  v_technician_id UUID;
  v_status TEXT;
  v_priority TEXT;
  v_reported_problem TEXT;
  v_technical_report TEXT;
  v_equipment_details TEXT;
  v_delivery_prediction TIMESTAMPTZ;
  v_scheduled_at TIMESTAMPTZ;
  v_discount NUMERIC(10,2);
  v_service_value NUMERIC(10,2);
  v_calculated_items_total NUMERIC(10,2) := 0.00;
  v_calculated_services_total NUMERIC(10,2) := 0.00;
  v_calculated_total NUMERIC(10,2) := 0.00;
  v_logistics_total NUMERIC(10,2) := 0.00;
  v_pago BOOLEAN;
  v_payment_status TEXT;
  v_payment_method TEXT;
  v_payment_date TIMESTAMPTZ;
  v_media JSONB;
  v_entry_checklist JSONB;
  v_exit_checklist JSONB;
  v_existing_status TEXT;
  v_existing_pago BOOLEAN;
  item_record JSONB;
  service_record JSONB;
  v_prod RECORD;
  v_serv RECORD;
  v_saved_order public.service_orders%ROWTYPE;
BEGIN
  -- 1. Determinar Tenant autenticado
  v_company_id := public.get_my_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: Usuário sem tenant vinculado.';
  END IF;

  -- 1.1 Bloqueio de escrita se tenant inadimplente
  IF public.is_company_read_only(v_company_id) THEN
    RAISE EXCEPTION 'Operação bloqueada: A conta está em modo apenas-leitura devido a pendências de pagamento.';
  END IF;

  -- 2. Extração dos parâmetros da OS
  IF (order_data->>'id') IS NOT NULL AND (order_data->>'id') != '' THEN
    v_order_id := (order_data->>'id')::uuid;
  END IF;

  v_client_id := (order_data->>'client_id')::uuid;
  IF v_client_id IS NULL THEN
    RAISE EXCEPTION 'O campo client_id é obrigatório.';
  END IF;

  IF (order_data->>'equipment_id') IS NOT NULL AND (order_data->>'equipment_id') != '' THEN
    v_equipment_id := (order_data->>'equipment_id')::uuid;
  END IF;

  IF (order_data->>'technician_id') IS NOT NULL AND (order_data->>'technician_id') != '' THEN
    v_technician_id := (order_data->>'technician_id')::uuid;
  END IF;

  v_status := COALESCE(order_data->>'status', 'Em Análise');
  v_priority := COALESCE(order_data->>'priority', 'Média');
  v_reported_problem := COALESCE(order_data->>'reported_problem', '');
  v_technical_report := order_data->>'technical_report';
  v_equipment_details := order_data->>'equipment_details';

  IF (order_data->>'delivery_prediction') IS NOT NULL AND (order_data->>'delivery_prediction') != '' THEN
    v_delivery_prediction := (order_data->>'delivery_prediction')::timestamptz;
  END IF;

  IF (order_data->>'scheduled_at') IS NOT NULL AND (order_data->>'scheduled_at') != '' THEN
    v_scheduled_at := (order_data->>'scheduled_at')::timestamptz;
  END IF;

  v_discount := COALESCE((order_data->>'discount')::numeric, 0.00);
  IF v_discount < 0 THEN v_discount := 0.00; END IF;

  v_service_value := COALESCE((order_data->>'service_value')::numeric, 0.00);
  IF v_service_value < 0 THEN v_service_value := 0.00; END IF;

  v_pago := COALESCE((order_data->>'pago')::boolean, false);
  v_payment_status := COALESCE(order_data->>'payment_status', CASE WHEN v_pago THEN 'pago' ELSE 'pendente' END);
  v_payment_method := order_data->>'payment_method';

  IF (order_data->>'payment_date') IS NOT NULL AND (order_data->>'payment_date') != '' THEN
    v_payment_date := (order_data->>'payment_date')::timestamptz;
  ELSIF v_pago THEN
    v_payment_date := now();
  END IF;

  v_media := COALESCE(order_data->'media', '[]'::jsonb);
  v_entry_checklist := order_data->'entry_checklist';
  v_exit_checklist := order_data->'exit_checklist';

  -- 3. Se for UPDATE, checar existência e travar OS
  IF v_order_id IS NOT NULL THEN
    SELECT status, pago, logistics_total INTO v_existing_status, v_existing_pago, v_logistics_total
    FROM public.service_orders
    WHERE id = v_order_id AND company_id = v_company_id AND deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ordem de Serviço % não encontrada ou já excluída.', v_order_id;
    END IF;

    v_logistics_total := COALESCE(v_logistics_total, 0.00);
  END IF;

  -- 4. Validação e Recálculo no SERVIDOR
  -- 4.1 Serviços:
  IF services_data IS NOT NULL AND jsonb_array_length(services_data) > 0 THEN
    FOR service_record IN SELECT * FROM jsonb_array_elements(services_data)
    LOOP
      SELECT id, preco_padrao, nome INTO v_serv
      FROM public.services
      WHERE id = (service_record->>'service_id')::uuid AND company_id = v_company_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Serviço % não encontrado.', service_record->>'service_id';
      END IF;

      v_calculated_services_total := v_calculated_services_total +
        (COALESCE((service_record->>'quantidade')::int, 1) * COALESCE((service_record->>'preco_unitario')::numeric, v_serv.preco_padrao));
    END LOOP;
  END IF;

  -- Soma mão de obra manual, se informada
  v_calculated_services_total := v_calculated_services_total + v_service_value;

  -- 4.2 Peças / Produtos:
  IF v_order_id IS NOT NULL THEN
    DELETE FROM public.service_order_items WHERE service_order_id = v_order_id;
    DELETE FROM public.order_services WHERE os_id = v_order_id;
  END IF;

  IF items_data IS NOT NULL AND jsonb_array_length(items_data) > 0 THEN
    FOR item_record IN SELECT * FROM jsonb_array_elements(items_data)
    LOOP
      -- Se for peça do estoque cadastrada
      IF (item_record->>'product_id') IS NOT NULL AND (item_record->>'product_id') != '' THEN
        SELECT id, name, quantity, cost_price, sale_price INTO v_prod
        FROM public.products_inventory
        WHERE id = (item_record->>'product_id')::uuid AND company_id = v_company_id
        FOR UPDATE;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Produto % não encontrado no estoque.', item_record->>'product_id';
        END IF;

        IF v_status != 'Cancelado' AND v_prod.quantity < (item_record->>'quantity')::int THEN
          RAISE EXCEPTION 'Estoque insuficiente para o produto "%" (Disponível: %, Solicitado: %).',
            v_prod.name, v_prod.quantity, item_record->>'quantity';
        END IF;

        v_calculated_items_total := v_calculated_items_total +
          ((item_record->>'quantity')::int * COALESCE((item_record->>'unit_price')::numeric, v_prod.sale_price));
      ELSE
        -- Peça sob encomenda / avulsa
        IF (item_record->>'custom_name') IS NULL OR trim(item_record->>'custom_name') = '' THEN
          RAISE EXCEPTION 'O nome da peça sob encomenda é obrigatório.';
        END IF;

        v_calculated_items_total := v_calculated_items_total +
          (COALESCE((item_record->>'quantity')::int, 1) * COALESCE((item_record->>'unit_price')::numeric, 0.00));
      END IF;
    END LOOP;
  END IF;

  -- 4.3 Recálculo do Total Geral no Servidor
  v_calculated_total := GREATEST(0.00, (v_calculated_services_total + v_calculated_items_total + v_logistics_total) - v_discount);

  -- 5. Gravação da Ordem de Serviço
  IF v_order_id IS NULL THEN
    INSERT INTO public.service_orders (
      company_id, client_id, equipment_id, equipment_details, reported_problem,
      technical_report, status, priority, technician_id, delivery_prediction,
      scheduled_at, service_value, discount, total_value, pago, payment_status,
      payment_method, payment_date, media, entry_checklist, exit_checklist
    ) VALUES (
      v_company_id, v_client_id, v_equipment_id, v_equipment_details, v_reported_problem,
      v_technical_report, v_status, v_priority, v_technician_id, v_delivery_prediction,
      v_scheduled_at, v_service_value, v_discount, v_calculated_total, v_pago, v_payment_status,
      v_payment_method, v_payment_date, v_media, v_entry_checklist, v_exit_checklist
    ) RETURNING id INTO v_order_id;
  ELSE
    UPDATE public.service_orders SET
      client_id = v_client_id,
      equipment_id = v_equipment_id,
      equipment_details = v_equipment_details,
      reported_problem = v_reported_problem,
      technical_report = v_technical_report,
      status = v_status,
      priority = v_priority,
      technician_id = v_technician_id,
      delivery_prediction = v_delivery_prediction,
      scheduled_at = CASE WHEN order_data ? 'scheduled_at' THEN v_scheduled_at ELSE scheduled_at END,
      service_value = v_service_value,
      discount = v_discount,
      total_value = v_calculated_total,
      pago = v_pago,
      payment_status = v_payment_status,
      payment_method = v_payment_method,
      payment_date = v_payment_date,
      media = v_media,
      entry_checklist = v_entry_checklist,
      exit_checklist = v_exit_checklist
    WHERE id = v_order_id AND company_id = v_company_id;
  END IF;

  -- 6. Gravação dos Itens da OS
  IF items_data IS NOT NULL AND jsonb_array_length(items_data) > 0 AND v_status != 'Cancelado' THEN
    FOR item_record IN SELECT * FROM jsonb_array_elements(items_data)
    LOOP
      IF (item_record->>'product_id') IS NOT NULL AND (item_record->>'product_id') != '' THEN
        SELECT cost_price, sale_price INTO v_prod
        FROM public.products_inventory
        WHERE id = (item_record->>'product_id')::uuid;

        INSERT INTO public.service_order_items (
          company_id, service_order_id, product_id, custom_name, quantity, unit_price, unit_cost,
          part_status, supplier_link, tracking_code, actual_cost
        ) VALUES (
          v_company_id,
          v_order_id,
          (item_record->>'product_id')::uuid,
          NULL,
          (item_record->>'quantity')::int,
          COALESCE((item_record->>'unit_price')::numeric, v_prod.sale_price),
          COALESCE(v_prod.cost_price, 0.00),
          'em_estoque',
          NULL,
          NULL,
          NULL
        );
      ELSE
        INSERT INTO public.service_order_items (
          company_id, service_order_id, product_id, custom_name, quantity, unit_price, unit_cost,
          part_status, supplier_link, tracking_code, actual_cost
        ) VALUES (
          v_company_id,
          v_order_id,
          NULL,
          trim(item_record->>'custom_name'),
          COALESCE((item_record->>'quantity')::int, 1),
          COALESCE((item_record->>'unit_price')::numeric, 0.00),
          COALESCE((item_record->>'unit_cost')::numeric, 0.00),
          COALESCE(item_record->>'part_status', 'pendente'),
          item_record->>'supplier_link',
          item_record->>'tracking_code',
          CASE WHEN (item_record->>'actual_cost') IS NOT NULL AND (item_record->>'actual_cost') != ''
               THEN (item_record->>'actual_cost')::numeric ELSE NULL END
        );
      END IF;
    END LOOP;
  END IF;

  -- 7. Gravação dos Serviços da OS
  IF services_data IS NOT NULL AND jsonb_array_length(services_data) > 0 THEN
    FOR service_record IN SELECT * FROM jsonb_array_elements(services_data)
    LOOP
      SELECT preco_padrao INTO v_serv
      FROM public.services
      WHERE id = (service_record->>'service_id')::uuid;

      INSERT INTO public.order_services (
        company_id, os_id, service_id, quantidade, preco_unitario, subtotal
      ) VALUES (
        v_company_id,
        v_order_id,
        (service_record->>'service_id')::uuid,
        COALESCE((service_record->>'quantidade')::int, 1),
        COALESCE((service_record->>'preco_unitario')::numeric, v_serv.preco_padrao),
        COALESCE((service_record->>'quantidade')::int, 1) * COALESCE((service_record->>'preco_unitario')::numeric, v_serv.preco_padrao)
      );
    END LOOP;
  END IF;

  SELECT * INTO v_saved_order FROM public.service_orders WHERE id = v_order_id;
  RETURN to_jsonb(v_saved_order);
END;
$$;

REVOKE ALL ON FUNCTION public.save_order(jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_order(jsonb, jsonb, jsonb) TO authenticated, service_role;

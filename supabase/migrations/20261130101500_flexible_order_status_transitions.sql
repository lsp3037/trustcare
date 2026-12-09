-- ============================================================
-- MIGRATION: 20261130101500_flexible_order_status_transitions.sql
-- Flexibilização operacional das transições de status da O.S.
--
-- MOTIVO:
--   1. Permitir transições livres entre todas as etapas operacionais ativas
--      (incluindo avançar/retroceder etapas ou finalizar/cancelar direto em
--      atendimentos rápidos de bancada ou lançamentos retroativos).
--   2. Manter trava de administrador (`requires_admin = true`) exclusivamente
--      para reabrir/alterar O.S. que já estão em status terminal
--      (`Finalizado` ou `Cancelado`), permitindo reabrir para qualquer etapa.
--   3. Ajustar `enforce_order_status_rules` para aceitar também `technical_report`
--      preenchido ao finalizar O.S. sem cobrança (ex.: garantia/cortesia).
--   4. Corrigir `handle_order_cancel_and_reopen_stock` (ignorar peças avulsas sem
--      `product_id`) e `handle_inventory_change` (evitar estorno duplicado em
--      itens já marcados com `released = true`).
--   5. Garantir `payment_date` como `DATE` puro em `change_order_status`.
-- ============================================================

-- 1. MATRIZ COMPLETA DE TRANSIÇÕES DA O.S.
-- Etapas ativas -> qualquer outro status: liberado para equipe operacional (requires_admin = false)
-- Etapas terminais (Finalizado / Cancelado) -> qualquer outro status: restrito a admin (requires_admin = true)
WITH all_statuses(status_name, is_terminal) AS (
  VALUES
    ('Aguardando Equipamento', FALSE),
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


-- 2. TRIGGER DE VALIDAÇÃO DE TRANSIÇÕES E CONTEÚDO MÍNIMO NA FINALIZAÇÃO
CREATE OR REPLACE FUNCTION public.enforce_order_status_rules()
RETURNS TRIGGER AS $$
DECLARE
  v_transition RECORD;
  v_user_role TEXT;
  v_user_id UUID;
BEGIN
  -- Se o status não mudou, nada a validar
  IF OLD.status = NEW.status THEN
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

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- 3. PROTEÇÃO CONTRA ESTORNO DUPLICADO EM PEÇAS JÁ LIBERADAS (released = true)
CREATE OR REPLACE FUNCTION public.handle_inventory_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prod_company_id UUID;
  v_current_stock INT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.product_id IS NULL THEN
      RETURN NEW;
    END IF;

    SELECT company_id, quantity INTO v_prod_company_id, v_current_stock
    FROM public.products_inventory
    WHERE id = NEW.product_id;

    IF v_prod_company_id IS NULL OR v_prod_company_id != NEW.company_id THEN
      RAISE EXCEPTION 'Produto % não pertence à mesma empresa da Ordem de Serviço.', NEW.product_id;
    END IF;

    UPDATE public.products_inventory
    SET quantity = quantity - NEW.quantity
    WHERE id = NEW.product_id
      AND company_id = NEW.company_id;

    PERFORM pg_notify(
      'low_stock_alert',
      json_build_object(
        'product_id', NEW.product_id,
        'company_id', NEW.company_id
      )::text
    ) FROM public.products_inventory
    WHERE id = NEW.product_id
      AND quantity <= min_stock_alert
      AND min_stock_alert > 0;

    RETURN NEW;

  ELSIF TG_OP = 'DELETE' THEN
    -- Ignora peças sob encomenda (product_id IS NULL) ou já estornadas no cancelamento (released = true)
    IF OLD.product_id IS NULL OR COALESCE(OLD.released, FALSE) = TRUE THEN
      RETURN OLD;
    END IF;

    UPDATE public.products_inventory
    SET quantity = quantity + OLD.quantity
    WHERE id = OLD.product_id
      AND company_id = OLD.company_id;

    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;


-- 4. ESTORNO / RE-RESERVA DE ESTOQUE NO CANCELAMENTO E REABERTURA (ignorando itens sem product_id)
DROP FUNCTION IF EXISTS public.handle_os_cancel_restock();

CREATE OR REPLACE FUNCTION public.handle_order_cancel_and_reopen_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item RECORD;
  v_prod RECORD;
BEGIN
  IF NEW.status = 'Cancelado' AND OLD.status IS DISTINCT FROM 'Cancelado' THEN
    FOR v_item IN
      SELECT id, product_id, quantity, company_id
      FROM public.service_order_items
      WHERE service_order_id = NEW.id
        AND released = FALSE
        AND product_id IS NOT NULL
    LOOP
      UPDATE public.products_inventory
      SET quantity = quantity + v_item.quantity
      WHERE id = v_item.product_id AND company_id = v_item.company_id;

      UPDATE public.service_order_items
      SET released = TRUE
      WHERE id = v_item.id;
    END LOOP;

  ELSIF OLD.status = 'Cancelado' AND NEW.status IS DISTINCT FROM 'Cancelado' THEN
    FOR v_item IN
      SELECT id, product_id, quantity, company_id
      FROM public.service_order_items
      WHERE service_order_id = NEW.id
        AND released = TRUE
        AND product_id IS NOT NULL
    LOOP
      SELECT id, name, quantity INTO v_prod
      FROM public.products_inventory
      WHERE id = v_item.product_id AND company_id = v_item.company_id
      FOR UPDATE;

      IF v_prod.quantity < v_item.quantity THEN
        RAISE EXCEPTION 'Não é possível reabrir OS: Estoque insuficiente para o produto "%" (Disponível: %, Necessário: %).',
          v_prod.name, v_prod.quantity, v_item.quantity;
      END IF;

      UPDATE public.products_inventory
      SET quantity = quantity - v_item.quantity
      WHERE id = v_item.product_id AND company_id = v_item.company_id;

      UPDATE public.service_order_items
      SET released = FALSE
      WHERE id = v_item.id;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;


-- 5. RPC UNIFICADA: change_order_status (garantindo payment_date como DATE local)
CREATE OR REPLACE FUNCTION public.change_order_status(
  order_id UUID,
  new_status TEXT,
  reason TEXT DEFAULT NULL,
  payment_data JSONB DEFAULT NULL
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
    RETURN to_jsonb(v_order);
  END IF;

  IF payment_data IS NOT NULL THEN
    UPDATE public.service_orders
    SET
      status = new_status,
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
    SET status = new_status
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

GRANT EXECUTE ON FUNCTION public.change_order_status(uuid, text, text, jsonb) TO authenticated;

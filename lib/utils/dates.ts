/**
 * Utilitários padronizados para manipulação e formatação de datas.
 *
 * Evita o bug de deslocamento de fuso horário (F-15), onde `new Date('YYYY-MM-DD').toISOString()`
 * converte a data para meia-noite UTC (21:00 do dia anterior em Brasília, UTC-3),
 * fazendo pagamentos do dia 1º caírem no mês anterior.
 */

/**
 * Converte um objeto Date, string ou timestamp para o formato canônico 'YYYY-MM-DD'
 * respeitando os componentes de data locais (sem converter para UTC).
 */
export function toLocalYMD(dateInput?: Date | string | null): string {
  if (!dateInput) {
    const now = new Date();
    return formatYMD(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  if (typeof dateInput === 'string') {
    // Se já estiver no formato 'YYYY-MM-DD', retorna diretamente sem mexer
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
      return dateInput;
    }
    // Se for ISO string 'YYYY-MM-DDTHH:mm:ss...', extrai a parte da data
    if (dateInput.includes('T')) {
      const parts = dateInput.split('T')[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(parts)) {
        return parts;
      }
    }
  }

  const d = new Date(dateInput);
  if (isNaN(d.getTime())) {
    const fallback = new Date();
    return formatYMD(fallback.getFullYear(), fallback.getMonth() + 1, fallback.getDate());
  }

  return formatYMD(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * Formata números de ano, mês e dia como 'YYYY-MM-DD'.
 */
function formatYMD(year: number, month: number, day: number): string {
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

/**
 * Converte 'YYYY-MM-DD' ou Date para formato legível brasileiro 'DD/MM/YYYY'.
 */
export function toBrazilianDate(dateInput?: Date | string | null): string {
  if (!dateInput) return '-';

  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    const [year, month, day] = dateInput.split('-');
    return `${day}/${month}/${year}`;
  }

  const ymd = toLocalYMD(dateInput);
  const [year, month, day] = ymd.split('-');
  return `${day}/${month}/${year}`;
}

/**
 * Adiciona meses a uma data base preservando o dia do mês sem overflow para o mês seguinte
 * (ex.: 31 de janeiro + 1 mês = 28 de fevereiro, e não 3 de março).
 */
export function addMonthsPreservingDay(baseDate: Date, monthsToAdd: number): Date {
  const result = new Date(baseDate.getTime());
  const targetMonth = result.getMonth() + monthsToAdd;
  result.setMonth(targetMonth);

  // Se o dia do mês mudou (overflow), retrocede para o último dia do mês desejado
  if (result.getMonth() !== ((targetMonth % 12) + 12) % 12) {
    result.setDate(0);
  }
  return result;
}

function parseValidDate(value: string | Date | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Converte um timestamp ISO ou Date para 'YYYY-MM-DDTHH:mm' no fuso horário local,
 * pronto para inputs `<input type="datetime-local">`.
 */
export function toLocalDateTimeInput(value: string | Date | null | undefined): string {
  const date = parseValidDate(value);
  if (!date) return '';
  const ymd = formatYMD(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${ymd}T${hours}:${minutes}`;
}

/**
 * Formata um timestamp ISO ou Date em horário local no padrão brasileiro
 * 'DD/MM/YYYY às HH:mm' (ou 'DD/MM · HH:mm' quando `compact` é true).
 */
export function toBrazilianDateTime(
  value: string | Date | null | undefined,
  options?: { compact?: boolean },
): string {
  const date = parseValidDate(value);
  if (!date) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  if (options?.compact) {
    return `${day}/${month} · ${hours}:${minutes}`;
  }
  return `${day}/${month}/${year} às ${hours}:${minutes}`;
}

/**
 * Converte o valor local 'YYYY-MM-DDTHH:mm' de um `<input type="datetime-local">`
 * para uma string ISO UTC, retornando `null` se vazio ou inválido.
 */
export function localDateTimeInputToIso(value: string | null | undefined): string | null {
  if (!value || value.trim() === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

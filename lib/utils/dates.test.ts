import { describe, it, expect } from 'vitest';
import {
  toLocalYMD,
  toBrazilianDate,
  addMonthsPreservingDay,
  toLocalDateTimeInput,
  toBrazilianDateTime,
  localDateTimeInputToIso,
} from './dates';

describe('Date Utilities (F-15)', () => {
  it('deve formatar data string YYYY-MM-DD sem alteração ou conversão de fuso', () => {
    expect(toLocalYMD('2026-10-01')).toBe('2026-10-01');
    expect(toLocalYMD('2026-01-01')).toBe('2026-01-01');
    expect(toLocalYMD('2026-12-31')).toBe('2026-12-31');
  });

  it('deve extrair data local a partir de string ISO sem deslocamento de dia', () => {
    // Mesmo que venha com horário, extrai a data informada
    expect(toLocalYMD('2026-10-01T12:00:00.000Z')).toBe('2026-10-01');
  });

  it('deve formatar data para exibição brasileira DD/MM/YYYY', () => {
    expect(toBrazilianDate('2026-10-01')).toBe('01/10/2026');
    expect(toBrazilianDate('2026-05-25')).toBe('25/05/2026');
    expect(toBrazilianDate(null)).toBe('-');
  });

  it('deve adicionar meses de forma consistente sem overflow indevido de dia', () => {
    // 31 de janeiro + 1 mês em ano não bissexto (2026) -> 28 de fevereiro
    const jan31 = new Date(2026, 0, 31);
    const febResult = addMonthsPreservingDay(jan31, 1);
    expect(febResult.getFullYear()).toBe(2026);
    expect(febResult.getMonth()).toBe(1); // Fevereiro (0-indexed)
    expect(febResult.getDate()).toBe(28);

    // 15 de março + 2 meses -> 15 de maio
    const mar15 = new Date(2026, 2, 15);
    const mayResult = addMonthsPreservingDay(mar15, 2);
    expect(mayResult.getMonth()).toBe(4); // Maio
    expect(mayResult.getDate()).toBe(15);
  });

  describe('toLocalDateTimeInput', () => {
    it('deve converter Date local para formato YYYY-MM-DDTHH:mm', () => {
      const localDate = new Date(2026, 4, 15, 9, 5); // 15/05/2026 09:05 local
      expect(toLocalDateTimeInput(localDate)).toBe('2026-05-15T09:05');
    });

    it('deve preservar ida e volta com string ISO UTC convertida de input local', () => {
      const iso = localDateTimeInputToIso('2026-11-08T16:45');
      expect(iso).not.toBeNull();
      expect(toLocalDateTimeInput(iso)).toBe('2026-11-08T16:45');
    });

    it('deve retornar string vazia para entradas nulas, vazias ou inválidas', () => {
      expect(toLocalDateTimeInput(null)).toBe('');
      expect(toLocalDateTimeInput(undefined)).toBe('');
      expect(toLocalDateTimeInput('')).toBe('');
      expect(toLocalDateTimeInput('   ')).toBe('');
      expect(toLocalDateTimeInput('data-invalida')).toBe('');
    });
  });

  describe('toBrazilianDateTime', () => {
    it('deve formatar data e hora no padrão brasileiro DD/MM/YYYY às HH:mm', () => {
      const localDate = new Date(2026, 4, 5, 8, 30); // 05/05/2026 08:30 local
      expect(toBrazilianDateTime(localDate)).toBe('05/05/2026 às 08:30');
    });

    it('deve formatar em modo compacto DD/MM · HH:mm quando compact é true', () => {
      const localDate = new Date(2026, 9, 22, 17, 5); // 22/10/2026 17:05 local
      expect(toBrazilianDateTime(localDate, { compact: true })).toBe('22/10 · 17:05');
    });

    it('deve aceitar string ISO e retornar string vazia para valores vazios ou inválidos', () => {
      const iso = new Date(2026, 0, 9, 14, 0).toISOString();
      expect(toBrazilianDateTime(iso)).toBe('09/01/2026 às 14:00');
      expect(toBrazilianDateTime(iso, { compact: true })).toBe('09/01 · 14:00');
      expect(toBrazilianDateTime(null)).toBe('');
      expect(toBrazilianDateTime(undefined)).toBe('');
      expect(toBrazilianDateTime('')).toBe('');
      expect(toBrazilianDateTime('invalido')).toBe('');
    });
  });

  describe('localDateTimeInputToIso', () => {
    it('deve converter valor YYYY-MM-DDTHH:mm válido para ISO UTC', () => {
      const input = '2026-05-15T14:30';
      const expected = new Date(input).toISOString();
      expect(localDateTimeInputToIso(input)).toBe(expected);
      expect(localDateTimeInputToIso(input)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('deve retornar null para entradas vazias, nulas ou inválidas', () => {
      expect(localDateTimeInputToIso(null)).toBeNull();
      expect(localDateTimeInputToIso(undefined)).toBeNull();
      expect(localDateTimeInputToIso('')).toBeNull();
      expect(localDateTimeInputToIso('   ')).toBeNull();
      expect(localDateTimeInputToIso('not-a-date')).toBeNull();
    });
  });
});

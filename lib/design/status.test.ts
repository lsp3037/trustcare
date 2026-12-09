import { describe, expect, it } from 'vitest';
import {
  OS_STATUS_FLOW,
  TERMINAL_OS_STATUSES,
  canTransitionOrderStatus,
  getStatus,
  getStatusClasses,
  getStatusDot,
} from './status';

describe('Serviço Agendado status configuration', () => {
  it('posiciona Serviço Agendado logo após Aguardando Equipamento e antes de Em Análise em OS_STATUS_FLOW', () => {
    const aguardandoIdx = OS_STATUS_FLOW.indexOf('Aguardando Equipamento');
    const agendadoIdx = OS_STATUS_FLOW.indexOf('Serviço Agendado');
    const analiseIdx = OS_STATUS_FLOW.indexOf('Em Análise');

    expect(agendadoIdx).toBeGreaterThan(-1);
    expect(agendadoIdx).toBe(aguardandoIdx + 1);
    expect(analiseIdx).toBe(agendadoIdx + 1);
  });

  it('configura Serviço Agendado com o tom agendado e tokens de cor dedicados', () => {
    const entry = getStatus('Serviço Agendado');
    expect(entry.label).toBe('Serviço Agendado');
    expect(entry.tone).toBe('agendado');
    expect(getStatusClasses('Serviço Agendado')).toContain('status-agendado');
    expect(getStatusDot('Serviço Agendado')).toBe('bg-status-agendado');
  });

  it('aplica regras de etapa ativa para transições envolvendo Serviço Agendado', () => {
    // Não-admin pode transicionar para e a partir de Serviço Agendado
    expect(canTransitionOrderStatus('Aguardando Equipamento', 'Serviço Agendado', false)).toBe(true);
    expect(canTransitionOrderStatus('Serviço Agendado', 'Em Análise', false)).toBe(true);
    expect(canTransitionOrderStatus('Serviço Agendado', 'Finalizado', false)).toBe(true);
    expect(canTransitionOrderStatus('Serviço Agendado', 'Serviço Agendado', false)).toBe(false);

    // Reabertura de status terminal para Serviço Agendado exige admin
    for (const terminal of TERMINAL_OS_STATUSES) {
      expect(canTransitionOrderStatus(terminal, 'Serviço Agendado', false)).toBe(false);
      expect(canTransitionOrderStatus(terminal, 'Serviço Agendado', true)).toBe(true);
    }
  });
});

describe('canTransitionOrderStatus', () => {
  it('permite finalizar diretamente a partir de Aguardando Equipamento para qualquer papel operacional', () => {
    expect(canTransitionOrderStatus('Aguardando Equipamento', 'Finalizado', false)).toBe(true);
    expect(canTransitionOrderStatus('Aguardando Equipamento', 'Finalizado', true)).toBe(true);
  });

  it('permite transições livres entre todas as etapas ativas sem exigir admin', () => {
    const activeStatuses = OS_STATUS_FLOW.filter(
      (s) => !(TERMINAL_OS_STATUSES as readonly string[]).includes(s),
    );

    for (const from of activeStatuses) {
      for (const to of OS_STATUS_FLOW) {
        if (from === to) {
          expect(canTransitionOrderStatus(from, to, false)).toBe(false);
        } else {
          expect(canTransitionOrderStatus(from, to, false)).toBe(true);
        }
      }
    }
  });

  it('bloqueia reabertura de Finalizado ou Cancelado para não-admin e libera para admin', () => {
    for (const terminal of TERMINAL_OS_STATUSES) {
      expect(canTransitionOrderStatus(terminal, 'Em Análise', false)).toBe(false);
      expect(canTransitionOrderStatus(terminal, 'Em Execução', false)).toBe(false);
      expect(canTransitionOrderStatus(terminal, 'Em Análise', true)).toBe(true);
      expect(canTransitionOrderStatus(terminal, 'Em Execução', true)).toBe(true);
    }
  });

  it('rejeita destino inválido ou origem vazia', () => {
    expect(canTransitionOrderStatus(null, 'Em Análise', true)).toBe(false);
    expect(canTransitionOrderStatus('Em Análise', 'Status Inexistente', true)).toBe(false);
  });
});

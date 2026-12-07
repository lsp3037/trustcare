import { describe, it, expect, vi } from 'vitest';
import { generateOrderPdf, formatBRL } from '@/lib/utils/pdfGenerator';

const mockSave = vi.fn();
const mockText = vi.fn();

vi.mock('jspdf', () => {
  return {
    default: vi.fn().mockImplementation(function (this: any) {
      this.setFillColor = vi.fn();
      this.rect = vi.fn();
      this.roundedRect = vi.fn();
      this.setTextColor = vi.fn();
      this.setFontSize = vi.fn();
      this.setFont = vi.fn();
      this.setLineWidth = vi.fn();
      this.getTextWidth = vi.fn().mockReturnValue(25);
      this.text = mockText;
      this.splitTextToSize = vi.fn().mockImplementation((text: string) => [text]);
      this.setDrawColor = vi.fn();
      this.line = vi.fn();
      this.addImage = vi.fn();
      this.addPage = vi.fn();
      this.getNumberOfPages = vi.fn().mockReturnValue(1);
      this.setPage = vi.fn();
      this.save = mockSave;
    }),
  };
});

describe('Official OS PDF Generator', () => {
  it('formata valores em reais no padrão pt-BR', () => {
    expect(formatBRL(95)).toBe('R$ 95,00');
    expect(formatBRL(1295.5)).toBe('R$ 1.295,50');
    expect(formatBRL(0)).toBe('R$ 0,00');
  });

  it('deve montar e salvar o documento PDF oficial da Ordem de Serviço', async () => {
    mockSave.mockClear();
    mockText.mockClear();

    const orderData = {
      order: {
        codigo_os: 'TC-2026-0001',
        status: 'Em Análise',
        priority: 'Alta',
        service_value: 150,
        discount: 20,
        total_value: 280,
        created_at: '2026-07-21T10:00:00Z',
        equipment_details: 'Notebook Dell Inspiron 15',
        reported_problem: 'Tela quebrada e não liga',
        technical_report: 'Necessária troca de display e limpeza preventiva',
      },
      company: {
        name: 'Trust Care - Consultoria em T.I',
        phone: '(65) 99962-0703',
        whatsapp: '(66) 99674-7222',
        email: 'lsp3037@gmail.com',
      },
      client: { name: 'Maria Souza', document: '123.456.789-00', phone: '(11) 98888-7777' },
      items: [{ products_inventory: { nome: 'Display LED 15.6' }, quantity: 1, unit_price: 150 }],
      services: [{ services: { nome: 'Troca de Tela' }, quantidade: 1, preco_unitario: 150 }],
    };

    await expect(generateOrderPdf(orderData)).resolves.toBeUndefined();
    expect(mockSave).toHaveBeenCalledWith('OS_TC-2026-0001_Maria_Souza.pdf');
    expect(mockText).toHaveBeenCalledWith('Trust Care - Consultoria em T.I', 15, 15.5);
  });
});

import { describe, it, expect, vi } from 'vitest';
import {
  generateOrderPdf,
  formatBRL,
  stripHtml,
  parseHtmlToStyledLines,
} from '@/lib/utils/pdfGenerator';

const mockSave = vi.fn();
const mockText = vi.fn();
const mockSetFont = vi.fn();

vi.mock('jspdf', () => {
  return {
    default: vi.fn().mockImplementation(function (this: any) {
      this.setFillColor = vi.fn();
      this.rect = vi.fn();
      this.roundedRect = vi.fn();
      this.setTextColor = vi.fn();
      this.setFontSize = vi.fn();
      this.setFont = mockSetFont;
      this.setLineWidth = vi.fn();
      this.getTextWidth = vi.fn().mockImplementation((text: string) => String(text).length * 2);
      this.text = mockText;
      this.splitTextToSize = vi.fn().mockImplementation((text: string) => String(text).split('\n'));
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

  it('preserva linhas em branco e listas no stripHtml do laudo técnico', () => {
    const html =
      '<p><strong>Diagnóstico</strong></p>' +
      '<ul><li>❌ Item 1</li><li>❌ Item 2</li></ul>' +
      '<p><br></p><p><br></p><p><br></p>' +
      '<p>&nbsp;</p>' +
      '<p><strong>Serviços orçados</strong></p>';

    const result = stripHtml(html);

    expect(result).toBe(
      'Diagnóstico\n• [X]  Item 1\n• [X]  Item 2\n\n\n\n\nServiços orçados'
    );
  });

  it('preserva negrito, itálico, listas e linhas em branco no parseHtmlToStyledLines', () => {
    const html =
      '<p><strong>Diagnóstico</strong></p>' +
      '<ul><li>Item <em>urgente</em></li></ul>' +
      '<p><br></p><p><br></p>' +
      '<p><strong>Serviços orçados</strong></p>';

    const lines = parseHtmlToStyledLines(html);

    expect(lines).toEqual([
      [{ text: 'Diagnóstico', bold: true, italic: false }],
      [
        { text: '• Item ', bold: false, italic: false },
        { text: 'urgente', bold: false, italic: true },
      ],
      [],
      [],
      [{ text: 'Serviços orçados', bold: true, italic: false }],
    ]);
  });

  it('envia negrito e linhas em branco preservadas para o PDF no Parecer Técnico', async () => {
    mockSave.mockClear();
    mockText.mockClear();
    mockSetFont.mockClear();

    const orderData = {
      order: {
        codigo_os: 'TC-2026-0056',
        status: 'Aguardando Aprovação',
        priority: 'Média',
        service_value: 100,
        discount: 0,
        total_value: 100,
        created_at: '2026-12-09T10:00:00Z',
        equipment_details: 'Notebook Lenovo',
        reported_problem: 'Não liga',
        technical_report:
          '<p><strong>Diagnóstico</strong></p><p><br></p><p><br></p><p><strong>Serviços orçados</strong></p>',
      },
      company: { name: 'Trust Care' },
      client: { name: 'Elaine Dias' },
      items: [],
      services: [],
    };

    await generateOrderPdf(orderData);

    expect(mockSetFont).toHaveBeenCalledWith('helvetica', 'bold');
    expect(mockText).toHaveBeenCalledWith('Diagnóstico', expect.any(Number), expect.any(Number));
    expect(mockText).toHaveBeenCalledWith(
      'Serviços orçados',
      expect.any(Number),
      expect.any(Number)
    );
  });
});

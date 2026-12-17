import jsPDF from 'jspdf';

export interface OrderPdfData {
  order: any;
  company: any;
  client: any;
  items?: any[];
  services?: any[];
}

interface LoadedImage {
  dataUrl: string;
  width: number;
  height: number;
}

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const MARGIN_X = 15;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 180mm
const BOTTOM_LIMIT = 276;

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const isNeg = safe < 0;
  const abs = Math.abs(safe);
  const [intPart, decPart] = abs.toFixed(2).split('.');
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${isNeg ? '-' : ''}R$ ${withThousands},${decPart}`;
}

export interface PdfTextSpan {
  text: string;
  bold: boolean;
  italic: boolean;
}

function decodeHtmlEntitiesAndSymbols(html: string): string {
  return String(html)
    .replace(/\r\n/g, '\n')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/✅/g, '[OK] ')
    .replace(/❌/g, '[X] ')
    .replace(/✔️/g, '[OK] ')
    .replace(/✖️/g, '[X] ')
    .replace(/[\u2700-\u27BF]/g, '')
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '');
}

export function stripHtml(html: string): string {
  if (!html) return '';
  let text = decodeHtmlEntitiesAndSymbols(html);

  // Preserve intentional blank lines created by empty paragraphs/divs in rich-text editors (e.g. Quill <p><br></p>)
  text = text
    .replace(/<(p|div|h[1-6])[^>]*>\s*(?:<br\s*\/?>|\s)*<\/\1>/gi, '\n')
    .replace(/<\/(p|div|h[1-6])>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]*>?/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
  return text;
}

export function parseHtmlToStyledLines(html: string): PdfTextSpan[][] {
  if (!html) return [];
  let source = decodeHtmlEntitiesAndSymbols(html);

  const hasHtmlTags = /<[a-z][\s\S]*>/i.test(source);
  if (hasHtmlTags) {
    // Ignore formatting newlines between HTML tags so only explicit <br>/<p> breaks count
    source = source
      .replace(/>\s*\n+\s*</g, '><')
      .replace(/<(p|div|h[1-6])[^>]*>\s*(?:<br\s*\/?>|\s)*<\/\1>/gi, '<br>');
  }

  const lines: PdfTextSpan[][] = [[]];
  let boldDepth = 0;
  let italicDepth = 0;
  const listCounters: Array<{ type: 'ul' | 'ol'; count: number }> = [];

  const pushText = (raw: string) => {
    const text = hasHtmlTags ? raw.replace(/\n+/g, ' ') : raw;
    if (!hasHtmlTags && text.includes('\n')) {
      const parts = text.split('\n');
      parts.forEach((part, idx) => {
        if (idx > 0) lines.push([]);
        if (part) {
          pushSpan(part);
        }
      });
      return;
    }
    if (text) pushSpan(text);
  };

  const pushSpan = (text: string) => {
    const current = lines[lines.length - 1];
    const bold = boldDepth > 0;
    const italic = italicDepth > 0;
    const last = current[current.length - 1];
    if (last && last.bold === bold && last.italic === italic) {
      last.text += text;
    } else {
      current.push({ text, bold, italic });
    }
  };

  const tokenRegex = /(<[^>]+>)|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(source)) !== null) {
    const tag = match[1];
    const text = match[2];

    if (text) {
      pushText(text);
      continue;
    }

    if (!tag) continue;
    const lower = tag.toLowerCase();
    const tagNameMatch = /^<\/?\s*([a-z0-9]+)/i.exec(lower);
    if (!tagNameMatch) continue;
    const tagName = tagNameMatch[1];
    const isClosing = lower.startsWith('</');

    if (tagName === 'br') {
      lines.push([]);
    } else if (tagName === 'strong' || tagName === 'b' || /^h[1-6]$/.test(tagName)) {
      if (isClosing) {
        boldDepth = Math.max(0, boldDepth - 1);
        if (/^h[1-6]$/.test(tagName)) {
          lines.push([]);
        }
      } else {
        boldDepth += 1;
      }
    } else if (tagName === 'em' || tagName === 'i') {
      italicDepth = isClosing ? Math.max(0, italicDepth - 1) : italicDepth + 1;
    } else if (tagName === 'ul') {
      if (isClosing) listCounters.pop();
      else listCounters.push({ type: 'ul', count: 0 });
    } else if (tagName === 'ol') {
      if (isClosing) listCounters.pop();
      else listCounters.push({ type: 'ol', count: 0 });
    } else if (tagName === 'li') {
      if (isClosing) {
        lines.push([]);
      } else {
        const top = listCounters[listCounters.length - 1];
        if (top && top.type === 'ol') {
          top.count += 1;
          pushSpan(`${top.count}. `);
        } else {
          pushSpan('• ');
        }
      }
    } else if (tagName === 'p' || tagName === 'div') {
      if (isClosing) {
        lines.push([]);
      }
    }
  }

  // Trim leading and trailing empty lines while preserving internal blank lines
  const isLineEmpty = (line: PdfTextSpan[]) =>
    line.length === 0 || line.every((s) => s.text.trim() === '');

  while (lines.length > 0 && isLineEmpty(lines[0])) {
    lines.shift();
  }
  while (lines.length > 0 && isLineEmpty(lines[lines.length - 1])) {
    lines.pop();
  }

  return lines.map((line) => (isLineEmpty(line) ? [] : line));
}

function getFontStyle(bold: boolean, italic: boolean): 'normal' | 'bold' | 'italic' | 'bolditalic' {
  if (bold && italic) return 'bolditalic';
  if (bold) return 'bold';
  if (italic) return 'italic';
  return 'normal';
}

function wrapStyledLines(
  doc: jsPDF,
  logicalLines: PdfTextSpan[][],
  maxWidth: number
): PdfTextSpan[][] {
  const wrapped: PdfTextSpan[][] = [];

  for (const line of logicalLines) {
    if (line.length === 0) {
      wrapped.push([]);
      continue;
    }

    let currentLine: PdfTextSpan[] = [];
    let currentWidth = 0;

    for (const span of line) {
      const tokens = span.text.split(/(\s+)/).filter((t) => t.length > 0);
      doc.setFont('helvetica', getFontStyle(span.bold, span.italic));

      for (const token of tokens) {
        const tokenWidth = doc.getTextWidth(token);
        if (currentLine.length > 0 && currentWidth + tokenWidth > maxWidth && token.trim() !== '') {
          wrapped.push(currentLine);
          currentLine = [];
          currentWidth = 0;
        }

        if (currentLine.length === 0 && token.trim() === '') {
          continue;
        }

        const last = currentLine[currentLine.length - 1];
        if (last && last.bold === span.bold && last.italic === span.italic) {
          last.text += token;
        } else {
          currentLine.push({ text: token, bold: span.bold, italic: span.italic });
        }
        currentWidth += tokenWidth;
      }
    }

    wrapped.push(currentLine);
  }

  return wrapped;
}

function drawStyledLines(
  doc: jsPDF,
  lines: PdfTextSpan[][],
  x: number,
  startY: number,
  lineHeight: number
) {
  let cursorY = startY;
  for (const line of lines) {
    let cursorX = x;
    for (const span of line) {
      doc.setFont('helvetica', getFontStyle(span.bold, span.italic));
      doc.text(span.text, cursorX, cursorY);
      cursorX += doc.getTextWidth(span.text);
    }
    cursorY += lineHeight;
  }
}

async function loadImageAsPngDataUrl(url?: string): Promise<LoadedImage | null> {
  if (!url || typeof window === 'undefined') return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    let srcUrl = url;
    let objectUrl: string | null = null;

    if (!url.startsWith('data:')) {
      const response = await fetch(url, { mode: 'cors', signal: controller.signal });
      if (!response.ok) return null;
      const blob = await response.blob();
      objectUrl = URL.createObjectURL(blob);
      srcUrl = objectUrl;
    }

    const loaded = await new Promise<LoadedImage | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 200;
          canvas.height = img.naturalHeight || 200;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0);
          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            width: canvas.width,
            height: canvas.height,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = srcUrl;
    });

    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
    return loaded;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function formatCompanyAddress(company: any): string {
  if (!company) return '';
  const street = [company.address_street, company.address_number].filter(Boolean).join(', ');
  const cityState = [company.address_city, company.address_state].filter(Boolean).join(' - ');
  const parts = [street, company.address_district, cityState].filter(Boolean);
  return parts.join(' • ');
}

function getStatusColors(status: string): { bg: [number, number, number]; text: [number, number, number]; border: [number, number, number] } {
  const normalized = (status || '').toLowerCase();
  if (normalized.includes('conclu') || normalized.includes('entregue') || normalized.includes('aprovad') || normalized.includes('pronto')) {
    return { bg: [209, 250, 229], text: [6, 95, 70], border: [167, 243, 208] };
  }
  if (normalized.includes('cancel') || normalized.includes('recusad')) {
    return { bg: [254, 226, 226], text: [153, 27, 27], border: [254, 202, 202] };
  }
  if (normalized.includes('aguardando') || normalized.includes('pendente')) {
    return { bg: [254, 243, 199], text: [146, 64, 14], border: [253, 230, 138] };
  }
  return { bg: [244, 244, 245], text: [39, 39, 42], border: [228, 228, 231] };
}

export async function generateOrderPdf({ order, company, client, items = [], services = [] }: OrderPdfData): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const osCode = order.codigo_os || (order.id ? order.id.slice(0, 8) : 'OS-1');
  const companyName = company?.name || 'Trust Care';
  const createdDate = order.created_at
    ? new Date(order.created_at).toLocaleDateString('pt-BR')
    : new Date().toLocaleDateString('pt-BR');

  const logoImage = await loadImageAsPngDataUrl(company?.logo_url);

  const ensureSpace = (neededMm: number, currentY: number): number => {
    if (currentY + neededMm <= BOTTOM_LIMIT) return currentY;
    doc.addPage();
    doc.setFillColor(5, 150, 105);
    doc.rect(0, 0, PAGE_WIDTH, 1.2, 'F');
    return 14;
  };

  // ── FAIXA SUPERIOR DE ACENTO ───────────────────────────────────────────
  doc.setFillColor(5, 150, 105); // #059669
  doc.rect(0, 0, PAGE_WIDTH, 1.2, 'F');

  let y = 11;

  // ── CABEÇALHO EDITORIAL CLARO ──────────────────────────────────────────
  let brandTextX = MARGIN_X;

  if (logoImage) {
    const maxW = 22;
    const maxH = 16;
    const ratio = Math.min(maxW / logoImage.width, maxH / logoImage.height);
    const drawW = logoImage.width * ratio;
    const drawH = logoImage.height * ratio;
    const drawY = y + (maxH - drawH) / 2;
    try {
      doc.addImage(logoImage.dataUrl, 'PNG', MARGIN_X, drawY, drawW, drawH);
      brandTextX = MARGIN_X + drawW + 4;
    } catch {
      brandTextX = MARGIN_X;
    }
  }

  doc.setTextColor(9, 9, 11);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(companyName, brandTextX, y + 4.5);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(5, 150, 105);
  doc.text('ASSISTÊNCIA TÉCNICA ESPECIALIZADA EM TI', brandTextX, y + 9);

  const contactParts: string[] = [];
  if (company?.phone) contactParts.push(`Tel: ${company.phone}`);
  if (company?.whatsapp && company.whatsapp !== company.phone) contactParts.push(`WhatsApp: ${company.whatsapp}`);
  const contactLine1 = contactParts.join('  •  ');
  const contactLine2 = [company?.email ? `E-mail: ${company.email}` : '', formatCompanyAddress(company)]
    .filter(Boolean)
    .join('  •  ');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(82, 82, 91);
  let headerLeftBottom = y + 12;
  if (contactLine1) {
    doc.text(contactLine1, brandTextX, y + 13.5);
    headerLeftBottom = y + 15.5;
  }
  if (contactLine2) {
    const wrappedContact2 = doc.splitTextToSize(contactLine2, 95);
    doc.text(wrappedContact2, brandTextX, contactLine1 ? y + 17.5 : y + 13.5);
    headerLeftBottom = (contactLine1 ? y + 17.5 : y + 13.5) + (wrappedContact2.length - 1) * 3.5;
  }

  // Bloco direito: Identificação da O.S.
  const rightX = PAGE_WIDTH - MARGIN_X;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(113, 113, 122);
  doc.text('ORDEM DE SERVIÇO', rightX, y + 3, { align: 'right' });

  doc.setFontSize(14.5);
  doc.setTextColor(9, 9, 11);
  doc.text(`#${osCode}`, rightX, y + 8.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(82, 82, 91);
  doc.text(`Emissão: ${createdDate}`, rightX, y + 13, { align: 'right' });

  // Badge de Status
  const statusLabel = (order.status || 'Em Análise').toUpperCase();
  const statusColors = getStatusColors(statusLabel);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  const pillW = Math.max(doc.getTextWidth(statusLabel) + 7, 26);
  const pillH = 5;
  const pillX = rightX - pillW;
  const pillY = y + 15.2;
  doc.setFillColor(...statusColors.bg);
  doc.setDrawColor(...statusColors.border);
  doc.roundedRect(pillX, pillY, pillW, pillH, 2.5, 2.5, 'FD');
  doc.setTextColor(...statusColors.text);
  doc.text(statusLabel, pillX + pillW / 2, pillY + 3.5, { align: 'center' });

  y = Math.max(headerLeftBottom, pillY + pillH) + 5;

  // Divisor forte do cabeçalho
  doc.setDrawColor(9, 9, 11);
  doc.setLineWidth(0.5);
  doc.line(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y);
  doc.setLineWidth(0.2);

  y += 6;

  // ── GRADE CLIENTE & EQUIPAMENTO ────────────────────────────────────────
  const clientName = client?.name || 'Cliente';
  const clientDoc = client?.document && client.document !== '—' ? client.document : '';
  const clientPhone = client?.phone && client.phone !== '—' ? client.phone : '';
  const equipSpecs = order.equipment_details || 'Equipamento em análise';
  const priorityLabel = order.priority || 'Média';

  const leftRows: Array<[string, string]> = [['Nome', clientName]];
  if (clientPhone) leftRows.push(['Telefone', clientPhone]);
  if (clientDoc) leftRows.push(['CPF/CNPJ', clientDoc]);

  const rightRows: Array<[string, string]> = [
    ['Aparelho', equipSpecs],
    ['Prioridade', priorityLabel],
  ];

  const maxRows = Math.max(leftRows.length, rightRows.length);
  const boxHeight = 12 + maxRows * 5.2;

  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(228, 228, 231);
  doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, boxHeight, 1.5, 1.5, 'FD');

  const colLeftX = MARGIN_X + 4.5;
  const colLeftRightEdge = MARGIN_X + CONTENT_WIDTH / 2 - 4;
  const colRightX = MARGIN_X + CONTENT_WIDTH / 2 + 4;
  const colRightEdge = PAGE_WIDTH - MARGIN_X - 4.5;

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(113, 113, 122);
  doc.text('DADOS DO CLIENTE', colLeftX, y + 5.5);
  doc.text('DADOS DO EQUIPAMENTO', colRightX, y + 5.5);

  doc.setDrawColor(228, 228, 231);
  doc.line(colLeftX, y + 7.5, colLeftRightEdge, y + 7.5);
  doc.line(colRightX, y + 7.5, colRightEdge, y + 7.5);

  leftRows.forEach(([label, val], idx) => {
    const rowY = y + 12.5 + idx * 5.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text(label, colLeftX, rowY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(24, 24, 27);
    doc.text(String(val), colLeftRightEdge, rowY, { align: 'right' });
  });

  rightRows.forEach(([label, val], idx) => {
    const rowY = y + 12.5 + idx * 5.2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text(label, colRightX, rowY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(24, 24, 27);
    const truncated = doc.splitTextToSize(String(val), 60)[0] || String(val);
    doc.text(truncated, colRightEdge, rowY, { align: 'right' });
  });

  y += boxHeight + 7;

  // ── PROBLEMA RELATADO & DIAGNÓSTICO ────────────────────────────────────
  doc.setFontSize(8.5);
  const problemLogicalLines = parseHtmlToStyledLines(
    order.reported_problem || 'Problema relatado pelo cliente.'
  );
  const problemStyledLines = wrapStyledLines(doc, problemLogicalLines, CONTENT_WIDTH - 9);
  const problemBoxH = Math.max(10, problemStyledLines.length * 4.2 + 5);

  y = ensureSpace(problemBoxH + 10, y);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(9, 9, 11);
  doc.text('PROBLEMA RELATADO & DIAGNÓSTICO TÉCNICO', MARGIN_X, y);
  y += 3;

  doc.setFillColor(248, 250, 252);
  doc.rect(MARGIN_X, y, CONTENT_WIDTH, problemBoxH, 'F');
  doc.setFillColor(5, 150, 105);
  doc.rect(MARGIN_X, y, 0.9, problemBoxH, 'F');

  doc.setFontSize(8.5);
  doc.setTextColor(39, 39, 42);
  drawStyledLines(doc, problemStyledLines, MARGIN_X + 4.5, y + 5.2, 4.2);
  y += problemBoxH + 3;

  const reportLogicalLines = order.technical_report
    ? parseHtmlToStyledLines(order.technical_report)
    : [];
  if (reportLogicalLines.length > 0) {
    doc.setFontSize(8.3);
    const reportStyledLines = wrapStyledLines(doc, reportLogicalLines, CONTENT_WIDTH - 9);
    const reportBoxH = Math.max(10, reportStyledLines.length * 4.2 + 7);
    y = ensureSpace(reportBoxH + 4, y);

    doc.setFillColor(250, 250, 250);
    doc.rect(MARGIN_X, y, CONTENT_WIDTH, reportBoxH, 'F');
    doc.setFillColor(24, 24, 27);
    doc.rect(MARGIN_X, y, 0.9, reportBoxH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(82, 82, 91);
    doc.text('PARECER TÉCNICO', MARGIN_X + 4.5, y + 4.5);

    doc.setFontSize(8.3);
    doc.setTextColor(39, 39, 42);
    drawStyledLines(doc, reportStyledLines, MARGIN_X + 4.5, y + 8.8, 4.2);
    y += reportBoxH + 3;
  }

  y += 4;

  // ── TABELA DE SERVIÇOS E PEÇAS ─────────────────────────────────────────
  const drawTableHeader = (startY: number): number => {
    doc.setFillColor(24, 24, 27);
    doc.rect(MARGIN_X, startY, CONTENT_WIDTH, 7.5, 'F');
    doc.setFontSize(7.2);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text('DESCRIÇÃO DOS SERVIÇOS E PEÇAS APLICADAS', MARGIN_X + 3.5, startY + 5);
    doc.text('QTD', MARGIN_X + 114, startY + 5, { align: 'center' });
    doc.text('UNITÁRIO', MARGIN_X + 146, startY + 5, { align: 'right' });
    doc.text('SUBTOTAL', PAGE_WIDTH - MARGIN_X - 3.5, startY + 5, { align: 'right' });
    return startY + 7.5;
  };

  y = ensureSpace(18, y);
  y = drawTableHeader(y);

  interface RowItem {
    name: string;
    tag?: string;
    qty: number;
    unit: number;
    subtotal: number;
  }

  const rows: RowItem[] = [];

  if (Number(order.service_value) > 0) {
    const val = Number(order.service_value);
    rows.push({
      name: 'Mão de obra e serviços técnicos gerais',
      tag: 'SERVIÇO',
      qty: 1,
      unit: val,
      subtotal: val,
    });
  }

  services.forEach((serv) => {
    const name = serv.services?.nome || serv.name || 'Serviço do catálogo';
    const qty = Number(serv.quantidade || serv.quantity || 1);
    const price = Number(serv.preco_unitario || serv.unit_price || 0);
    rows.push({ name, tag: 'SERVIÇO', qty, unit: price, subtotal: qty * price });
  });

  items.forEach((item) => {
    const name = item.products_inventory?.nome || item.name || 'Peça em estoque';
    const qty = Number(item.quantity || 1);
    const price = Number(item.unit_price || 0);
    rows.push({ name, tag: 'PEÇA', qty, unit: price, subtotal: qty * price });
  });

  if (rows.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(113, 113, 122);
    doc.text('Nenhum item ou serviço discriminado até o momento.', MARGIN_X + 3.5, y + 6);
    y += 9;
  } else {
    rows.forEach((row, idx) => {
      if (y + 8.5 > BOTTOM_LIMIT) {
        doc.addPage();
        doc.setFillColor(5, 150, 105);
        doc.rect(0, 0, PAGE_WIDTH, 1.2, 'F');
        y = drawTableHeader(14);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(250, 250, 250);
        doc.rect(MARGIN_X, y, CONTENT_WIDTH, 8.2, 'F');
      }

      doc.setDrawColor(228, 228, 231);
      doc.line(MARGIN_X, y + 8.2, PAGE_WIDTH - MARGIN_X, y + 8.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(39, 39, 42);
      const maxNameW = 94;
      const nameStr = doc.splitTextToSize(row.name, maxNameW)[0] || row.name;
      doc.text(nameStr, MARGIN_X + 3.5, y + 5.4);

      if (row.tag) {
        const textW = doc.getTextWidth(nameStr);
        if (textW + 16 < maxNameW + 8) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6);
          const tagW = doc.getTextWidth(row.tag) + 3.5;
          const tagX = MARGIN_X + 3.5 + textW + 2.5;
          doc.setFillColor(244, 244, 245);
          doc.setDrawColor(228, 228, 231);
          doc.roundedRect(tagX, y + 2.5, tagW, 3.8, 0.8, 0.8, 'FD');
          doc.setTextColor(82, 82, 91);
          doc.text(row.tag, tagX + tagW / 2, y + 5.1, { align: 'center' });
        }
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(82, 82, 91);
      doc.text(String(row.qty), MARGIN_X + 114, y + 5.4, { align: 'center' });

      doc.setTextColor(39, 39, 42);
      doc.text(formatBRL(row.unit), MARGIN_X + 146, y + 5.4, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(9, 9, 11);
      doc.text(formatBRL(row.subtotal), PAGE_WIDTH - MARGIN_X - 3.5, y + 5.4, { align: 'right' });

      y += 8.2;
    });
  }

  y += 4;

  // ── RESUMO FINANCEIRO ──────────────────────────────────────────────────
  const computedSubtotal = rows.reduce((acc, r) => acc + r.subtotal, 0);
  const discount = Number(order.discount || 0);
  const hasOrderTotal = order.total_value !== undefined && order.total_value !== null && Number.isFinite(Number(order.total_value));
  const subtotal = Number(order.subtotal_value || (computedSubtotal > 0 ? computedSubtotal : order.total_value) || 0);
  const total = hasOrderTotal ? Number(order.total_value) : Math.max(0, subtotal - discount);

  const summaryH = discount > 0 ? 22 : 17;
  y = ensureSpace(summaryH + 6, y);

  const summaryW = 74;
  const summaryX = PAGE_WIDTH - MARGIN_X - summaryW;

  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(228, 228, 231);
  doc.rect(summaryX, y, summaryW, summaryH, 'FD');
  doc.setFillColor(9, 9, 11);
  doc.rect(summaryX, y, summaryW, 0.7, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(82, 82, 91);
  doc.text('Subtotal', summaryX + 4, y + 5.5);
  doc.text(formatBRL(subtotal), PAGE_WIDTH - MARGIN_X - 4, y + 5.5, { align: 'right' });

  let totalLineY = y + 12.8;
  if (discount > 0) {
    doc.text('Desconto', summaryX + 4, y + 10.5);
    doc.setTextColor(185, 28, 28);
    doc.text(`- ${formatBRL(discount)}`, PAGE_WIDTH - MARGIN_X - 4, y + 10.5, { align: 'right' });
    totalLineY = y + 17.8;
  }

  doc.setDrawColor(228, 228, 231);
  doc.line(summaryX + 4, totalLineY - 4.2, PAGE_WIDTH - MARGIN_X - 4, totalLineY - 4.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(5, 150, 105);
  doc.text('VALOR TOTAL', summaryX + 4, totalLineY);
  doc.text(formatBRL(total), PAGE_WIDTH - MARGIN_X - 4, totalLineY, { align: 'right' });

  y += summaryH + 8;

  // ── TERMO DE GARANTIA & ASSINATURAS (ANCORADO NA BASE) ────────────────
  const bottomBlockHeight = 46;
  if (y + bottomBlockHeight > BOTTOM_LIMIT) {
    doc.addPage();
    doc.setFillColor(5, 150, 105);
    doc.rect(0, 0, PAGE_WIDTH, 1.2, 'F');
    y = 224;
  } else {
    y = Math.max(y, 224);
  }

  doc.setDrawColor(228, 228, 231);
  doc.line(MARGIN_X, y, PAGE_WIDTH - MARGIN_X, y);
  y += 5;

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(63, 63, 70);
  doc.text('TERMO DE GARANTIA E CONDIÇÕES DE SERVIÇO (LEI Nº 8.078/90 - CDC)', MARGIN_X, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(82, 82, 91);
  const termsText =
    '1. Os serviços prestados e peças substituídas contam com garantia de 90 (noventa) dias a partir da data de retirada/conclusão.\n' +
    '2. A garantia perde a validade em caso de selo violado, quedas, contato com líquidos ou intervenção por técnicos não autorizados.\n' +
    '3. Aparelhos não retirados em até 90 dias após notificação estarão sujeitos a cobrança de taxa diária de permanência.';
  doc.text(doc.splitTextToSize(termsText, CONTENT_WIDTH), MARGIN_X, y + 4);

  y += 22;

  if (order.client_signature) {
    try {
      doc.addImage(order.client_signature, 'PNG', 120, y - 6, 60, 16);
    } catch (_) {}
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(39, 39, 42);
    doc.text(`Assinado por: ${order.client_signature_name || clientName}`, 150, y + 12, { align: 'center' });
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(82, 82, 91);
    doc.text(
      `Aceite Digital em ${order.client_signature_at ? new Date(order.client_signature_at).toLocaleString('pt-BR') : '—'}`,
      150,
      y + 16,
      { align: 'center' }
    );
  } else {
    doc.setDrawColor(161, 161, 170);
    doc.line(MARGIN_X + 10, y + 10, MARGIN_X + 76, y + 10);
    doc.line(PAGE_WIDTH - MARGIN_X - 76, y + 10, PAGE_WIDTH - MARGIN_X - 10, y + 10);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(82, 82, 91);
    doc.text('Assinatura do Técnico Responsável', MARGIN_X + 43, y + 14.5, { align: 'center' });
    doc.text('Assinatura do Cliente / Proprietário', PAGE_WIDTH - MARGIN_X - 43, y + 14.5, { align: 'center' });
  }

  // ── RODAPÉ INSTITUCIONAL EM TODAS AS PÁGINAS ───────────────────────────
  const totalPages = typeof (doc as any).getNumberOfPages === 'function' ? (doc as any).getNumberOfPages() : 1;
  for (let p = 1; p <= totalPages; p++) {
    if (typeof (doc as any).setPage === 'function' && totalPages > 1) {
      (doc as any).setPage(p);
    }
    doc.setDrawColor(244, 244, 245);
    doc.line(MARGIN_X, PAGE_HEIGHT - 14, PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(161, 161, 170);
    doc.text(`${companyName}  •  Documento de Ordem de Serviço`, MARGIN_X, PAGE_HEIGHT - 9.5);
    doc.text(`Página ${p} de ${totalPages}`, PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 9.5, { align: 'right' });
  }

  doc.save(`OS_${osCode}_${clientName.replace(/\s+/g, '_')}.pdf`);
}

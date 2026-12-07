import { jsPDF } from 'jspdf';
import { ShiftReportForm } from '../types/report';
import {
  calculateDateRangePeriod,
  formatDateBR,
  generateFormattedReport,
  parseShiftPeriod,
} from './formatReport';
import { buildVersionStampInfo } from './reportMapper';

const LETTERHEAD_SRC = '/assets/aistudio/papel_timbrado_vibra_3711311a.jpeg';
const LOGO_SRC = '/assets/vibra-logo.png';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const MARGIN_X_MM = 12;
const CONTENT_WIDTH_MM = A4_WIDTH_MM - MARGIN_X_MM * 2;
const CONTENT_START_Y_MM = 21.2;
const CONTENT_MAX_Y_MM = 273.5;

let cachedLetterheadDataUrl: string | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível carregar a imagem.'));
    img.src = src;
  });
}

async function loadAttachmentImageForPdf(url: string): Promise<{
  dataUrl: string;
  width: number;
  height: number;
} | null> {
  if (
    !url ||
    (!url.startsWith('https://') &&
      !url.startsWith('http://') &&
      !url.startsWith('blob:'))
  ) {
    return null;
  }

  let objectUrlToRevoke: string | null = null;
  try {
    let sourceForImg = url;
    if (!url.startsWith('blob:')) {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) return null;
      const blob = await res.blob();
      objectUrlToRevoke = URL.createObjectURL(blob);
      sourceForImg = objectUrlToRevoke;
    }

    const img = await loadImage(sourceForImg);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;

    const maxSide = 1200;
    const scale = Math.max(natW, natH) > maxSide ? maxSide / Math.max(natW, natH) : 1;
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.84),
      width: targetW,
      height: targetH,
    };
  } catch {
    return null;
  } finally {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
  }
}

async function getA4LetterheadDataUrl(): Promise<string | null> {
  if (cachedLetterheadDataUrl) return cachedLetterheadDataUrl;

  try {
    const [img, logoImg] = await Promise.all([
      loadImage(LETTERHEAD_SRC),
      loadImage(LOGO_SRC).catch(() => null),
    ]);
    const canvasWidth = 1240;
    const canvasHeight = 1754; // Exact A4 ratio at 150 DPI
    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Pure white A4 sheet
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const srcW = img.naturalWidth || 896;
    const srcH = img.naturalHeight || 1200;

    // Top decorative green bar only (~4% of source height)
    const headerSrcH = Math.round(srcH * (48 / 1200));
    const headerDestH = Math.round((headerSrcH / srcW) * canvasWidth);
    ctx.drawImage(img, 0, 0, srcW, headerSrcH, 0, 0, canvasWidth, headerDestH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, Math.round(canvasWidth * 0.31), headerDestH + 2);

    // Proportional Vibra logo aligned horizontally with the top green stripe
    const marginX = Math.round((MARGIN_X_MM / A4_WIDTH_MM) * canvasWidth);
    if (logoImg && logoImg.naturalHeight > 0) {
      const logoY = Math.round((4.8 / A4_HEIGHT_MM) * canvasHeight);
      const logoH = Math.round((8.5 / A4_HEIGHT_MM) * canvasHeight);
      const logoW = Math.round((logoImg.naturalWidth / logoImg.naturalHeight) * logoH);
      ctx.drawImage(logoImg, marginX, logoY, logoW, logoH);
    }

    // Dividing line beneath both letterhead arts
    const dividerY = Math.round((15.2 / A4_HEIGHT_MM) * canvasHeight);
    ctx.strokeStyle = 'rgba(6, 78, 59, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(marginX, dividerY);
    ctx.lineTo(canvasWidth - marginX, dividerY);
    ctx.stroke();

    // Bottom letterhead green stripe only (~60/1200 of source height) pinned to bottom edge
    const footerSrcH = Math.round(srcH * (60 / 1200));
    const footerSrcY = srcH - footerSrcH;
    const footerDestH = Math.round((footerSrcH / srcW) * canvasWidth);
    ctx.drawImage(
      img,
      0,
      footerSrcY,
      srcW,
      footerSrcH,
      0,
      canvasHeight - footerDestH,
      canvasWidth,
      footerDestH
    );

    cachedLetterheadDataUrl = canvas.toDataURL('image/jpeg', 0.94);
    return cachedLetterheadDataUrl;
  } catch {
    return null;
  }
}

function buildPdfFilename(form: ShiftReportForm): string {
  const datePart = (formatDateBR(form.dataTurno) || 'sem-data').replace(/\//g, '-');
  const shiftRaw = (form.periodo || 'turno')
    .split('(')[0]
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase();
  const regPart = form.numeroRegistro ? `-Reg-${form.numeroRegistro}` : '';
  const activeVer = form.viewingVersion ?? form.versionCount ?? 1;
  const verPart = activeVer > 1 || form.viewingVersion ? `-v${activeVer}` : '';
  return `Relatorio-Turno-${datePart}-${shiftRaw || 'TURNO'}${regPart}${verPart}.pdf`;
}

export function warmReportPdfAssets(): void {
  void getA4LetterheadDataUrl().catch(() => undefined);
}

export async function generateReportPdfFile(
  form: ShiftReportForm,
  options?: { autoPrint?: boolean }
): Promise<{
  file: File;
  blob: Blob;
  filename: string;
}> {
  const letterheadDataUrl = await getA4LetterheadDataUrl();
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const paintPageBackground = () => {
    if (letterheadDataUrl) {
      doc.addImage(letterheadDataUrl, 'JPEG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'FAST');
    }
  };

  const generatedAt = new Date().toLocaleString('pt-BR');

  paintPageBackground();
  let y = CONTENT_START_Y_MM;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > CONTENT_MAX_Y_MM) {
      doc.addPage();
      paintPageBackground();
      y = CONTENT_START_Y_MM;
    }
  };

  // Main document title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(
    'LIVRO DE OCORRÊNCIA DIGITAL — RELATÓRIO DE TURNO',
    A4_WIDTH_MM / 2,
    y,
    { align: 'center' }
  );
  y += 6;

  const LINE_HEIGHT = 4.2;

  const parsed = parseShiftPeriod(form.periodo);
  const dataFormatada = formatDateBR(form.dataTurno) || 'Não informada';
  const turnoName = (form.turno || parsed.turno || '').trim() || 'Não informado';
  const horarioTurno = (form.horarioTurno || parsed.horarioTurno || '').trim() || '—';
  const supervisao = (form.supervisao || '').trim() || '—';
  const liderTurnoLt = (form.editorLt || '').trim() || '—';
  const editor = (form.editor || '').trim() || '—';

  // 1) 3-column metadata band (clean horizontal rules, no outer box)
  const colGap = 4.5;
  const boxPadX = 2.6;
  const boxPadY = 2.2;
  const innerWidth = CONTENT_WIDTH_MM - boxPadX * 2;
  const colWidth = (innerWidth - colGap * 2) / 3;
  const columns: Array<Array<{ label: string; value: string }>> = [
    [
      { label: 'DATA:', value: dataFormatada },
      { label: 'TURNO:', value: turnoName },
    ],
    [
      { label: 'Supervisores:', value: supervisao },
      { label: 'LT Respo.:', value: liderTurnoLt },
    ],
    [
      { label: 'Editor:', value: editor },
      { label: 'Horário:', value: horarioTurno },
    ],
  ];

  const measureColumnField = (maxWidth: number, label: string, value: string): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    const labelWidth = doc.getTextWidth(`${label} `);
    const firstLineMax = maxWidth - labelWidth;
    doc.setFont('helvetica', 'normal');
    if (firstLineMax > 12) {
      const firstWrapped = doc.splitTextToSize(value, firstLineMax) as string[];
      if (firstWrapped.length === 1) {
        return LINE_HEIGHT;
      }
    }
    const wrappedAll = doc.splitTextToSize(value, maxWidth) as string[];
    return LINE_HEIGHT * (1 + wrappedAll.length);
  };

  const drawColumnField = (
    x: number,
    startY: number,
    maxWidth: number,
    label: string,
    value: string
  ): number => {
    let curY = startY;
    const labelWithSpace = `${label} `;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    const labelWidth = doc.getTextWidth(labelWithSpace);
    const firstLineMax = maxWidth - labelWidth;

    doc.setFont('helvetica', 'normal');
    if (firstLineMax > 12) {
      const firstWrapped = doc.splitTextToSize(value, firstLineMax) as string[];
      if (firstWrapped.length === 1) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(labelWithSpace, x, curY);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(30, 41, 59);
        doc.text(firstWrapped[0], x + labelWidth, curY);
        return curY + LINE_HEIGHT;
      }
    }

    const wrappedAll = doc.splitTextToSize(value, maxWidth) as string[];
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(label, x, curY);
    curY += LINE_HEIGHT;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    for (const line of wrappedAll) {
      doc.text(line, x, curY);
      curY += LINE_HEIGHT;
    }
    return curY;
  };

  const colHeights = columns.map((fields) =>
    fields.reduce((acc, f) => acc + measureColumnField(colWidth, f.label, f.value), 0)
  );
  const headerBoxHeight = Math.max(...colHeights) + boxPadY * 2 - 0.6;
  ensureSpace(headerBoxHeight + 3.5);

  doc.setFillColor(249, 250, 251);
  doc.rect(MARGIN_X_MM, y, CONTENT_WIDTH_MM, headerBoxHeight, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(MARGIN_X_MM, y, MARGIN_X_MM + CONTENT_WIDTH_MM, y);
  doc.line(MARGIN_X_MM, y + headerBoxHeight, MARGIN_X_MM + CONTENT_WIDTH_MM, y + headerBoxHeight);

  const boxTextStartY = y + boxPadY + 2.8;
  columns.forEach((fields, colIdx) => {
    const colX = MARGIN_X_MM + boxPadX + colIdx * (colWidth + colGap);
    let colY = boxTextStartY;
    for (const field of fields) {
      colY = drawColumnField(colX, colY, colWidth, field.label, field.value);
    }
  });

  y += headerBoxHeight + 2.4;

  // Official version & revision audit stamp when report has been edited, deleted, or is a historical snapshot
  const versionStamp = buildVersionStampInfo(form);
  if (versionStamp) {
    const stampPadX = 2.6;
    const stampPadY = 1.9;
    const stampMaxW = CONTENT_WIDTH_MM - stampPadX * 2;
    const stampHeaderLine = `${versionStamp.title} — ${versionStamp.detail}`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    const titleLines = doc.splitTextToSize(stampHeaderLine, stampMaxW) as string[];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    const reasonLines = versionStamp.reason
      ? (doc.splitTextToSize(`Motivo: ${versionStamp.reason}`, stampMaxW) as string[])
      : [];

    const stampLineH = 3.4;
    const stampHeight =
      stampPadY * 2 +
      titleLines.length * stampLineH +
      (reasonLines.length > 0 ? reasonLines.length * stampLineH + 0.6 : 0);

    ensureSpace(stampHeight + 3);

    if (versionStamp.tone === 'deleted') {
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(254, 202, 202);
    } else if (versionStamp.tone === 'edited') {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(253, 230, 138);
    } else {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
    }

    doc.rect(MARGIN_X_MM, y, CONTENT_WIDTH_MM, stampHeight, 'F');
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X_MM, y, MARGIN_X_MM + CONTENT_WIDTH_MM, y);
    doc.line(MARGIN_X_MM, y + stampHeight, MARGIN_X_MM + CONTENT_WIDTH_MM, y + stampHeight);

    let sy = y + stampPadY + 2.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    if (versionStamp.tone === 'deleted') {
      doc.setTextColor(127, 29, 29);
    } else if (versionStamp.tone === 'edited') {
      doc.setTextColor(120, 53, 15);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    for (const line of titleLines) {
      doc.text(line, MARGIN_X_MM + stampPadX, sy);
      sy += stampLineH;
    }

    if (reasonLines.length > 0) {
      sy += 0.4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      for (const line of reasonLines) {
        doc.text(line, MARGIN_X_MM + stampPadX, sy);
        sy += stampLineH;
      }
    }

    y += stampHeight + 2.8;
  } else {
    y += 1.0;
  }

  // Helpers for clean left-accented corporate sections & open horizontal-ruled tables
  const drawSectionBar = (title: string) => {
    const barH = 5.8;
    ensureSpace(barH + 7);
    doc.setFillColor(240, 253, 248); // soft emerald-50 tint
    doc.rect(MARGIN_X_MM, y, CONTENT_WIDTH_MM, barH, 'F');
    // Left accent stripe (emerald-700)
    doc.setFillColor(4, 120, 87);
    doc.rect(MARGIN_X_MM, y, 0.85, barH, 'F');
    // Subtle bottom emerald hairline
    doc.setDrawColor(167, 243, 208);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X_MM, y + barH, MARGIN_X_MM + CONTENT_WIDTH_MM, y + barH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(6, 78, 59); // emerald-950
    doc.text(title.toUpperCase(), MARGIN_X_MM + 2.8, y + 3.95);

    y += barH;
  };

  const drawSubSectionBar = (
    title: string,
    tone: 'amber' | 'sky' | 'emerald'
  ) => {
    const barH = 5.3;
    ensureSpace(barH + 6);
    doc.setFillColor(243, 246, 250); // soft slate-100 tint
    doc.rect(MARGIN_X_MM, y, CONTENT_WIDTH_MM, barH, 'F');

    const accentColor: [number, number, number] =
      tone === 'amber'
        ? [245, 158, 11]
        : tone === 'emerald'
          ? [5, 150, 105]
          : [14, 165, 233];
    doc.setFillColor(...accentColor);
    doc.rect(MARGIN_X_MM, y, 0.65, barH, 'F');

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.22);
    doc.line(MARGIN_X_MM, y + barH, MARGIN_X_MM + CONTENT_WIDTH_MM, y + barH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(30, 41, 59);
    doc.text(title, MARGIN_X_MM + 2.6, y + 3.6);

    y += barH;
  };

  const drawEmptyRow = (message: string) => {
    const rowH = 5.2;
    ensureSpace(rowH);
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_X_MM, y + rowH, MARGIN_X_MM + CONTENT_WIDTH_MM, y + rowH);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.6);
    doc.setTextColor(148, 163, 184);
    doc.text(message, MARGIN_X_MM + 2.6, y + 3.5);
    y += rowH;
  };

  const drawMessageRow = (message: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.0);
    const lines = doc.splitTextToSize(message, CONTENT_WIDTH_MM - 5.2) as string[];
    const rowH = Math.max(6.2, lines.length * 3.8 + 2.6);
    ensureSpace(rowH);
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.22);
    doc.line(MARGIN_X_MM, y + rowH, MARGIN_X_MM + CONTENT_WIDTH_MM, y + rowH);
    doc.setTextColor(30, 41, 59);
    let textY = y + 3.9;
    for (const line of lines) {
      doc.text(line, MARGIN_X_MM + 2.6, textY);
      textY += 3.8;
    }
    y += rowH;
  };

  interface PdfTableColumn {
    header: string;
    widthPct: number;
    bold?: boolean;
    mono?: boolean;
  }

  interface PdfTableCell {
    text: string;
    color?: [number, number, number];
    bold?: boolean;
  }

  interface PdfTableRow {
    cells: PdfTableCell[];
    note?: string;
  }

  const drawTable = (
    cols: PdfTableColumn[],
    rows: PdfTableRow[],
    emptyMessage: string
  ) => {
    if (rows.length === 0) {
      drawEmptyRow(emptyMessage);
      return;
    }

    const colWidths = cols.map((c) => (CONTENT_WIDTH_MM * c.widthPct) / 100);
    const drawTableHeader = () => {
      const thH = 4.8;
      ensureSpace(thH + 6);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_X_MM, y + thH, MARGIN_X_MM + CONTENT_WIDTH_MM, y + thH);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      let cx = MARGIN_X_MM;
      cols.forEach((col, i) => {
        const padLeft = i === 0 ? 2.6 : 1.5;
        doc.text(col.header.toUpperCase(), cx + padLeft, y + 3.3);
        cx += colWidths[i];
      });
      y += thH;
    };

    drawTableHeader();

    rows.forEach((row) => {
      const cellLines = row.cells.map((cell, i) => {
        const col = cols[i];
        doc.setFont(
          col.mono ? 'courier' : 'helvetica',
          cell.bold ?? col.bold ? 'bold' : 'normal'
        );
        doc.setFontSize(8.0);
        const padH = (i === 0 ? 2.6 : 1.5) + (i === cols.length - 1 ? 2.6 : 1.5);
        return doc.splitTextToSize(cell.text || '—', Math.max(colWidths[i] - padH, 10)) as string[];
      });

      const maxLines = Math.max(...cellLines.map((l) => l.length), 1);
      const lineStep = 3.5;
      const baseRowH = maxLines * lineStep + 2.3;

      let noteLines: string[] = [];
      let noteH = 0;
      if (row.note) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        noteLines = doc.splitTextToSize(`Obs.: ${row.note}`, CONTENT_WIDTH_MM - 7.5) as string[];
        noteH = noteLines.length * 3.3 + 2.2;
      }

      const totalRowH = baseRowH + noteH;
      if (y + totalRowH > CONTENT_MAX_Y_MM) {
        doc.addPage();
        paintPageBackground();
        y = CONTENT_START_Y_MM;
        drawTableHeader();
      }

      // Open horizontal hairline only (no vertical box edges)
      doc.setDrawColor(241, 245, 249);
      doc.setLineWidth(0.22);
      doc.line(MARGIN_X_MM, y + totalRowH, MARGIN_X_MM + CONTENT_WIDTH_MM, y + totalRowH);

      let cx = MARGIN_X_MM;
      row.cells.forEach((cell, i) => {
        const col = cols[i];
        const padLeft = i === 0 ? 2.6 : 1.5;
        const isMuted = cell.text === '—';
        doc.setFont(
          col.mono && !isMuted ? 'courier' : 'helvetica',
          !isMuted && (cell.bold ?? col.bold) ? 'bold' : 'normal'
        );
        doc.setFontSize(8.0);
        if (isMuted) {
          doc.setTextColor(148, 163, 184);
        } else if (cell.color) {
          doc.setTextColor(...cell.color);
        } else {
          doc.setTextColor(30, 41, 59);
        }

        let cy = y + 3.6;
        for (const line of cellLines[i]) {
          doc.text(line, cx + padLeft, cy);
          cy += lineStep;
        }
        cx += colWidths[i];
      });

      if (row.note && noteLines.length > 0) {
        const noteY = y + baseRowH - 0.2;
        doc.setFillColor(252, 211, 77); // amber-300 left accent line
        doc.rect(MARGIN_X_MM + 2.6, noteY + 0.3, 0.55, noteH - 1.6, 'F');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        let ny = noteY + 2.7;
        for (const nLine of noteLines) {
          doc.text(nLine, MARGIN_X_MM + 4.8, ny);
          ny += 3.3;
        }
      }

      y += totalRowH;
    });
  };

  // 2) Efetivo — Ausências
  const ausencias = form.ausencias;

  drawSectionBar('Efetivo — Ausências');

  if (ausencias.length > 0) {
    drawTable(
      [
        { header: 'Nome do colaborador', widthPct: 34, bold: true },
        { header: 'Ausência', widthPct: 21, bold: true },
        { header: 'Motivo', widthPct: 31 },
        { header: 'Hr. Saída', widthPct: 14 },
      ],
      ausencias.map((item) => {
        const label =
          item.motivo === 'atestado'
            ? 'Justificada'
            : item.motivo === 'saida_turno'
              ? 'Durante Turno'
              : 'Não Justificado';
        const color: [number, number, number] =
          item.motivo === 'atestado'
            ? [3, 105, 161]
            : item.motivo === 'saida_turno'
              ? [180, 83, 9]
              : [185, 28, 28];
        return {
          cells: [
            { text: item.nome, color: [15, 23, 42] },
            { text: label, color },
            { text: item.observacao?.trim() || '—' },
            {
              text:
                item.motivo === 'saida_turno' && item.horarioSaida?.trim()
                  ? item.horarioSaida.trim()
                  : '—',
            },
          ],
        };
      }),
      'Nenhuma ausência registrada no turno.'
    );
  } else {
    drawEmptyRow('Nenhuma ausência registrada no turno.');
  }

  y += 3.8;

  // 3) Permissões de Trabalho (PT's)
  const ptsLista = form.ptsLista;

  drawSectionBar("Permissões de Trabalho (PT's)");

  if (ptsLista.length > 0) {
    drawTable(
      [
        { header: 'Nº da PT', widthPct: 14, bold: true },
        { header: 'Local', widthPct: 24 },
        { header: 'Serviço / Descrição', widthPct: 40 },
        { header: 'Emissor', widthPct: 22 },
      ],
      ptsLista.map((item) => ({
        cells: [
          { text: item.numero, color: [15, 23, 42] },
          { text: item.local?.trim() || '—' },
          { text: item.descricao?.trim() || '—' },
          { text: item.emissor?.trim() || '—' },
        ],
      })),
      "Nenhuma Permissão de Trabalho emitida no turno."
    );
  } else {
    drawEmptyRow("Nenhuma Permissão de Trabalho emitida no turno.");
  }

  y += 3.8;

  // 4) Segurança Operacional — Vazamento de JET
  const vazamentosLista = form.vazamentosLista;

  drawSectionBar('Segurança Operacional — Vazamento de JET');

  if (vazamentosLista.length > 0) {
    drawTable(
      [
        { header: 'Local', widthPct: 26, bold: true },
        { header: 'Frota', widthPct: 16, bold: true, mono: true },
        { header: 'Operador', widthPct: 28 },
        { header: 'Mantas', widthPct: 15 },
        { header: 'Hr. Fato', widthPct: 15 },
      ],
      vazamentosLista.map((item) => ({
        cells: [
          {
            text: `${item.local || '—'}${item.detalheLocal ? ` — ${item.detalheLocal}` : ''}`,
            color: [15, 23, 42],
          },
          { text: item.frota?.trim() || '—' },
          { text: item.operador?.trim() || '—' },
          { text: item.usouMantas && item.qtdMantas ? item.qtdMantas : '0' },
          { text: item.horaFato?.trim() || '—' },
        ],
        note: item.observacoes?.trim() || undefined,
      })),
      'Sem registro de vazamento de JET no turno.'
    );
  } else {
    drawEmptyRow('Sem registro de vazamento de JET no turno.');
  }

  y += 3.8;

  // 5) Status Frotas (sem caixa envolvendo sub-caixas)
  const frotasFora = form.frotasForaServico;
  const frotasHibernacao = form.frotasHibernacao;
  const frotasLiberadas = form.frotasLiberadas;

  drawSectionBar('Status Frotas');

  y += 2.2;

  drawSubSectionBar('Fora de Serviço', 'amber');
  drawTable(
    [
      { header: 'Frota nº', widthPct: 16, bold: true, mono: true },
      { header: 'Motivo', widthPct: 22, bold: true },
      { header: 'Observações', widthPct: 48 },
      { header: 'Hr. Reg.', widthPct: 14 },
    ],
    frotasFora.map((item) => ({
      cells: [
        { text: item.prefixo, color: [15, 23, 42] },
        { text: item.motivo || '—' },
        { text: item.descricao?.trim() || '—' },
        { text: item.horaRegistro?.trim() || '—' },
      ],
    })),
    'Nenhuma frota fora de serviço.'
  );

  y += 3.2;

  drawSubSectionBar('Em Hibernação', 'sky');
  drawTable(
    [
      { header: 'Frota nº', widthPct: 16, bold: true, mono: true },
      { header: 'Data Inicial', widthPct: 15 },
      { header: 'Data Fim', widthPct: 15 },
      { header: 'Observações', widthPct: 38 },
      { header: 'Período', widthPct: 16, bold: true },
    ],
    frotasHibernacao.map((item) => {
      const period = calculateDateRangePeriod(item.dataInicial, item.dataFim);
      return {
        cells: [
          { text: item.prefixo, color: [15, 23, 42] },
          { text: item.dataInicial ? formatDateBR(item.dataInicial) : '—' },
          { text: item.dataFim ? formatDateBR(item.dataFim) : '—' },
          { text: item.descricao?.trim() || '—' },
          { text: period.label && !period.isInvalid ? period.label : '—' },
        ],
      };
    }),
    'Nenhuma frota em hibernação.'
  );

  y += 3.2;

  drawSubSectionBar('Liberado', 'emerald');
  drawTable(
    [
      { header: 'Frota nº', widthPct: 16, bold: true, mono: true },
      { header: 'Setor', widthPct: 18, bold: true },
      { header: 'Responsável', widthPct: 20 },
      { header: 'Observação', widthPct: 33 },
      { header: 'Hr. Reg.', widthPct: 13 },
    ],
    frotasLiberadas.map((item) => ({
      cells: [
        { text: item.prefixo, color: [15, 23, 42] },
        { text: item.motivo || '—' },
        { text: item.descricao?.trim() || '—' },
        { text: item.observacoes?.trim() || '—' },
        { text: item.horaRegistro?.trim() || '—' },
      ],
    })),
    'Nenhuma frota liberada.'
  );

  y += 3.4;

  // 6) Ocorrências / Observações Adicionais
  const ocorrenciasExtra = (form.observacoesExtra || '').trim();
  drawSectionBar('Ocorrências / Observações Adicionais');

  if (ocorrenciasExtra) {
    drawMessageRow(ocorrenciasExtra);
  } else {
    drawEmptyRow('Nenhuma ocorrência adicional registrada.');
  }

  // 7) Anexos (somente quando houver anexos)
  const anexos = Array.isArray(form.anexos) ? form.anexos : [];
  if (anexos.length > 0) {
    y += 3.8;
    drawSectionBar(`Anexos (${anexos.length})`);
    y += 2.6;

    const imageAnexos = anexos.filter((att) => att.mimeType.startsWith('image/'));
    const fallbackRefs: Array<{ tag: string; label: string }> = [];

    if (imageAnexos.length > 0) {
      const loadedImages = await Promise.all(
        imageAnexos.map(async (att) => ({
          att,
          loaded: await loadAttachmentImageForPdf(att.url),
        }))
      );

      const renderableImages = loadedImages.filter(
        (entry): entry is {
          att: (typeof imageAnexos)[number];
          loaded: { dataUrl: string; width: number; height: number };
        } => Boolean(entry.loaded)
      );

      for (const entry of loadedImages) {
        if (!entry.loaded) {
          const cap = entry.att.caption?.trim();
          fallbackRefs.push({
            tag: 'IMAGEM',
            label: cap ? `${cap} — ${entry.att.fileName}` : entry.att.fileName,
          });
        }
      }

      const cardGapMm = 4;
      const cardW = (CONTENT_WIDTH_MM - cardGapMm) / 2;
      const imgBoxH = 48;

      for (let i = 0; i < renderableImages.length; i += 2) {
        const pair = renderableImages.slice(i, i + 2);

        const pairMeta = pair.map(({ att, loaded }) => {
          const captionText = att.caption?.trim() || '';
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          const capLines = captionText
            ? (doc.splitTextToSize(captionText, cardW - 4) as string[]).slice(0, 2)
            : [];
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          const fileLines = (
            doc.splitTextToSize(att.fileName, cardW - 4) as string[]
          ).slice(0, 1);
          const footerH =
            2.4 + capLines.length * 3.2 + (capLines.length > 0 ? 0.6 : 0) + fileLines.length * 2.9 + 1.8;
          return { att, loaded, capLines, fileLines, footerH };
        });

        const rowCardH = imgBoxH + Math.max(...pairMeta.map((m) => m.footerH));
        ensureSpace(rowCardH + 3.5);

        pairMeta.forEach((meta, colIdx) => {
          const cx = MARGIN_X_MM + colIdx * (cardW + cardGapMm);

          // Card frame
          doc.setFillColor(248, 250, 252);
          doc.rect(cx, y, cardW, imgBoxH, 'F');
          doc.setFillColor(255, 255, 255);
          doc.rect(cx, y + imgBoxH, cardW, rowCardH - imgBoxH, 'F');
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.25);
          doc.rect(cx, y, cardW, rowCardH, 'S');
          doc.line(cx, y + imgBoxH, cx + cardW, y + imgBoxH);

          // Fit image preserving aspect ratio inside padded img box
          const pad = 1.5;
          const maxImgW = cardW - pad * 2;
          const maxImgH = imgBoxH - pad * 2;
          const ratio = Math.min(maxImgW / meta.loaded.width, maxImgH / meta.loaded.height);
          const drawW = meta.loaded.width * ratio;
          const drawH = meta.loaded.height * ratio;
          const drawX = cx + (cardW - drawW) / 2;
          const drawY = y + (imgBoxH - drawH) / 2;

          doc.addImage(
            meta.loaded.dataUrl,
            'JPEG',
            drawX,
            drawY,
            drawW,
            drawH,
            undefined,
            'FAST'
          );

          // Caption + filename below
          let ty = y + imgBoxH + 3.4;
          if (meta.capLines.length > 0) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(15, 23, 42);
            for (const line of meta.capLines) {
              doc.text(line, cx + 2, ty);
              ty += 3.2;
            }
            ty += 0.4;
          }

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          doc.setTextColor(100, 116, 139);
          for (const line of meta.fileLines) {
            doc.text(line, cx + 2, ty);
            ty += 2.9;
          }
        });

        y += rowCardH + 3.2;
      }
    }

    const pdfAnexos = anexos.filter((att) => !att.mimeType.startsWith('image/'));
    for (const att of pdfAnexos) {
      const cap = att.caption?.trim();
      fallbackRefs.push({
        tag: 'PDF',
        label: cap ? `${cap} — ${att.fileName}` : att.fileName,
      });
    }

    if (fallbackRefs.length > 0) {
      for (const ref of fallbackRefs) {
        drawMessageRow(`[${ref.tag}] ${ref.label}`);
      }
    }
  }

  // Stamp metadata footer on every page directly above the bottom letterhead stripe
  const totalPages = doc.getNumberOfPages();
  const footerLineY = 276;
  const footerTextY = 279.8;
  const activeVersion = form.viewingVersion ?? form.versionCount ?? 1;
  const versionSuffix =
    activeVersion > 1 || form.viewingVersion ? ` · VERSÃO ${activeVersion}` : '';
  const footerLeft = form.numeroRegistro
    ? `REGISTRO #${form.numeroRegistro}${versionSuffix}`
    : '';

  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(16, 85, 62);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X_MM, footerLineY, A4_WIDTH_MM - MARGIN_X_MM, footerLineY);

    if (footerLeft) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(6, 78, 59);
      doc.text(footerLeft, MARGIN_X_MM, footerTextY);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    const footerRight =
      totalPages > 1
        ? `Gerado em ${generatedAt} • Pág. ${page}/${totalPages}`
        : `Gerado em ${generatedAt}`;
    doc.text(footerRight, A4_WIDTH_MM - MARGIN_X_MM, footerTextY, {
      align: 'right',
    });
  }

  if (options?.autoPrint) {
    doc.autoPrint({ variant: 'non-conform' });
  }

  const filename = buildPdfFilename(form);
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });

  return { file, blob, filename };
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function openWhatsAppWithText(text: string) {
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  const link = document.createElement('a');
  link.href = whatsappUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function openEmailClient(subject: string, body: string) {
  const mailtoUrl = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const link = document.createElement('a');
  link.href = mailtoUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function tryNativeFileShare(
  file: File,
  title: string,
  text: string
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return 'unsupported';
  }

  const sharePayload: ShareData = {
    files: [file],
    title,
    text,
  };

  if (!navigator.canShare(sharePayload)) {
    return 'unsupported';
  }

  try {
    await navigator.share(sharePayload);
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export async function downloadReportPdf(form: ShiftReportForm): Promise<{
  filename: string;
}> {
  const { blob, filename } = await generateReportPdfFile(form);
  triggerDownload(blob, filename);
  return { filename };
}

export async function printReportPdf(form: ShiftReportForm): Promise<{
  filename: string;
}> {
  const { blob, filename } = await generateReportPdfFile(form, { autoPrint: true });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return { filename };
}

export async function shareReportPdfToWhatsApp(form: ShiftReportForm): Promise<{
  method: 'web-share' | 'download-and-whatsapp' | 'cancelled';
  filename: string;
}> {
  const { file, blob, filename } = await generateReportPdfFile(form);
  const dataFormatada = formatDateBR(form.dataTurno) || 'Sem data';
  const shareTitle = `Relatório de Turno — ${dataFormatada}`;
  const shareCaption = `Segue em anexo o Relatório de Turno em PDF (${form.periodo} — ${dataFormatada}).`;
  const whatsappText = generateFormattedReport(form, 'plain');

  const nativeResult = await tryNativeFileShare(file, shareTitle, shareCaption);
  if (nativeResult === 'shared') {
    return { method: 'web-share', filename };
  }
  if (nativeResult === 'cancelled') {
    return { method: 'cancelled', filename };
  }

  // Fallback for desktop / WhatsApp Web: download the PDF automatically + open WhatsApp ready to attach
  triggerDownload(blob, filename);

  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(whatsappText).catch(() => undefined);
  }

  const fallbackMessage = `${shareCaption}\n\n${whatsappText}`;
  openWhatsAppWithText(fallbackMessage);

  return { method: 'download-and-whatsapp', filename };
}

export async function shareReportPdfByEmail(form: ShiftReportForm): Promise<{
  method: 'web-share' | 'download-and-email' | 'cancelled';
  filename: string;
}> {
  const { file, blob, filename } = await generateReportPdfFile(form);
  const dataFormatada = formatDateBR(form.dataTurno) || 'Sem data';
  const subject = `Relatório de Turno — ${dataFormatada} (${form.periodo || 'Turno'})`;
  const intro = `Olá,\n\nSegue em anexo o Relatório de Turno em PDF (${form.periodo} — ${dataFormatada}).`;
  const plainReport = generateFormattedReport(form, 'plain');

  const nativeResult = await tryNativeFileShare(file, subject, intro);
  if (nativeResult === 'shared') {
    return { method: 'web-share', filename };
  }
  if (nativeResult === 'cancelled') {
    return { method: 'cancelled', filename };
  }

  // Fallback for desktop: download the PDF + open email client with subject & report body ready to attach
  triggerDownload(blob, filename);
  openEmailClient(subject, `${intro}\n\n${plainReport}`);

  return { method: 'download-and-email', filename };
}

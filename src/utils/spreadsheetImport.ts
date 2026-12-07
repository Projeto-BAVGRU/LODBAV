import { readSheet } from 'read-excel-file/browser';
import type { CatalogEntityKey } from '../types/report';

export interface ParsedImportRow {
  rowNumber: number;
  data: Record<string, unknown>;
  displayPrimary: string;
  displaySecondary: string;
  displayTertiary?: string;
  valid: boolean;
  error?: string;
}

export interface SpreadsheetParseOutput {
  rows: ParsedImportRow[];
  totalRows: number;
  validCount: number;
  invalidCount: number;
}

function normalizeHeader(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function cleanCell(raw: unknown, maxLen = 120): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  while (/^[=+\-@]/.test(str)) {
    str = str.slice(1).trim();
  }
  return str.slice(0, maxLen);
}

function parseBooleanStatus(raw: string): boolean {
  if (!raw) return true;
  const n = normalizeHeader(raw);
  if (['inativo', 'nao', 'no', 'false', '0', 'desativado'].includes(n)) {
    return false;
  }
  return true;
}

function detectCsvDelimiter(text: string): ',' | ';' {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const semicolons = (firstLine.match(/;/g) || []).length;
  const commas = (firstLine.match(/,/g) || []).length;
  return semicolons >= commas && semicolons > 0 ? ';' : ',';
}

function parseCsvText(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(cleanText);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

async function extractRawMatrix(file: File): Promise<string[][]> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  if (ext === 'csv' || ext === 'txt' || file.type === 'text/csv') {
    const text = await file.text();
    return parseCsvText(text);
  }

  if (ext === 'xlsx') {
    const xlsxRows = await readSheet(file);
    return xlsxRows
      .map((row) =>
        row.map((cell) => (cell === null || cell === undefined ? '' : String(cell)))
      )
      .filter((r) => r.some((c) => c.trim() !== ''));
  }

  throw new Error(
    'Formato não suportado. Envie uma planilha .xlsx ou arquivo .csv.'
  );
}

function findColumnIndex(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const idx = headers.findIndex((h) => h === alias);
    if (idx !== -1) return idx;
  }
  for (const alias of aliases) {
    const idx = headers.findIndex((h) => h.includes(alias));
    if (idx !== -1) return idx;
  }
  return -1;
}

function normalizeFleetPreview(rawCode: string, prefix = '', num = ''): {
  codigo: string;
  prefixo: string;
  numero: string;
} {
  const cleaned = cleanCell(rawCode, 32).toUpperCase().replace(/\s+/g, '-');
  const pref = cleanCell(prefix, 12).toUpperCase();
  const n = cleanCell(num, 16).replace(/[^0-9A-Z]/gi, '').toUpperCase();
  const code = cleaned || (pref && n ? `${pref}-${n}` : n);
  const m = code.match(/^([A-Z]{2,6})-?(\d+[A-Z]?)$/);
  if (m) {
    return {
      codigo: `${pref || m[1]}-${n || m[2]}`,
      prefixo: pref || m[1],
      numero: n || m[2],
    };
  }
  return {
    codigo: code,
    prefixo: pref || code.replace(/[^A-Z]/g, '').slice(0, 6),
    numero: n || code.replace(/\D/g, '').slice(0, 12),
  };
}

export async function parseCatalogSpreadsheet(
  file: File,
  entity: CatalogEntityKey
): Promise<SpreadsheetParseOutput> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('O arquivo excede o tamanho máximo de 5 MB.');
  }

  const matrix = await extractRawMatrix(file);
  if (matrix.length === 0) {
    throw new Error('A planilha está vazia.');
  }

  const firstRowHeaders = matrix[0].map((cell) => normalizeHeader(cell));
  const knownHeaderWords = [
    'nome',
    'colaborador',
    'supervisor',
    'lider',
    'lt',
    'pin',
    'senha',
    'funcao',
    'cargo',
    'codigo',
    'frota',
    'prefixo',
    'numero',
    'ilha',
    'categoria',
    'descricao',
    'status',
    'ativo',
  ];
  const hasHeaderRow = firstRowHeaders.some((h) =>
    knownHeaderWords.some((word) => h === word || h.includes(word))
  );

  const dataRows = hasHeaderRow ? matrix.slice(1) : matrix;
  if (dataRows.length === 0) {
    throw new Error('A planilha contém apenas o cabeçalho, sem linhas de dados.');
  }
  if (dataRows.length > 500) {
    throw new Error('Limite máximo de 500 linhas por importação.');
  }

  const headers = hasHeaderRow ? firstRowHeaders : [];
  const parsed: ParsedImportRow[] = [];

  dataRows.forEach((cols, index) => {
    const rowNumber = hasHeaderRow ? index + 2 : index + 1;

    if (entity === 'supervisors' || entity === 'lts') {
      const nameIdx = hasHeaderRow
        ? findColumnIndex(headers, ['nome', 'supervisor', 'lider', 'lt', 'usuario', 'membro'])
        : 0;
      const pinIdx = hasHeaderRow
        ? findColumnIndex(headers, ['pin', 'senha', 'codigo', 'acesso'])
        : 1;
      const statusIdx = hasHeaderRow
        ? findColumnIndex(headers, ['status', 'ativo', 'situacao'])
        : 2;

      const nome = cleanCell(cols[nameIdx >= 0 ? nameIdx : 0], 120);
      const pinRaw = cleanCell(cols[pinIdx >= 0 ? pinIdx : 1], 10).replace(/\D/g, '');
      const statusStr = statusIdx >= 0 ? cleanCell(cols[statusIdx], 20) : '';
      const ativo = parseBooleanStatus(statusStr);

      let error: string | undefined;
      if (nome.length < 2) {
        error = 'Nome inválido';
      } else if (pinRaw && !/^\d{4}$/.test(pinRaw)) {
        error = 'PIN deve ter 4 dígitos';
      } else if (!pinRaw) {
        error = 'PIN de 4 dígitos obrigatório para novos cadastros';
      }

      parsed.push({
        rowNumber,
        data: { nome, pin: pinRaw, ativo },
        displayPrimary: nome || '—',
        displaySecondary: pinRaw ? '••••' : 'Sem PIN',
        displayTertiary: ativo ? 'Ativo' : 'Inativo',
        valid: !error,
        error,
      });
      return;
    }

    if (entity === 'collaborators') {
      const nameIdx = hasHeaderRow
        ? findColumnIndex(headers, ['nome', 'colaborador', 'operador', 'funcionario'])
        : 0;
      const roleIdx = hasHeaderRow
        ? findColumnIndex(headers, ['funcao', 'cargo', 'setor', 'area'])
        : 1;
      const statusIdx = hasHeaderRow
        ? findColumnIndex(headers, ['status', 'ativo', 'situacao'])
        : 2;

      const nome = cleanCell(cols[nameIdx >= 0 ? nameIdx : 0], 120);
      const funcao = roleIdx >= 0 ? cleanCell(cols[roleIdx], 80) : '';
      const statusStr = statusIdx >= 0 ? cleanCell(cols[statusIdx], 20) : '';
      const ativo = parseBooleanStatus(statusStr);

      const error = nome.length < 2 ? 'Nome inválido' : undefined;
      parsed.push({
        rowNumber,
        data: { nome, funcao, ativo },
        displayPrimary: nome || '—',
        displaySecondary: funcao || '—',
        displayTertiary: ativo ? 'Ativo' : 'Inativo',
        valid: !error,
        error,
      });
      return;
    }

    if (entity === 'fleets') {
      const codeIdx = hasHeaderRow
        ? findColumnIndex(headers, ['codigo', 'frota', 'veiculo', 'equipamento'])
        : 0;
      const prefixIdx = hasHeaderRow ? findColumnIndex(headers, ['prefixo', 'tipo']) : -1;
      const numIdx = hasHeaderRow ? findColumnIndex(headers, ['numero', 'num', 'nro']) : -1;
      const catIdx = hasHeaderRow
        ? findColumnIndex(headers, ['categoria', 'descricao', 'modelo', 'classe'])
        : 1;
      const statusIdx = hasHeaderRow
        ? findColumnIndex(headers, ['status', 'ativo', 'situacao'])
        : 2;

      const rawCode = cols[codeIdx >= 0 ? codeIdx : 0] ?? '';
      const rawPref = prefixIdx >= 0 ? cols[prefixIdx] ?? '' : '';
      const rawNum = numIdx >= 0 ? cols[numIdx] ?? '' : '';
      const parts = normalizeFleetPreview(rawCode, rawPref, rawNum);
      const categoria = catIdx >= 0 ? cleanCell(cols[catIdx], 60) : '';
      const statusStr = statusIdx >= 0 ? cleanCell(cols[statusIdx], 20) : '';
      const ativo = parseBooleanStatus(statusStr);

      const error = !parts.codigo ? 'Código da frota ausente' : undefined;
      parsed.push({
        rowNumber,
        data: {
          codigo: parts.codigo,
          prefixo: parts.prefixo,
          numero: parts.numero,
          categoria,
          ativo,
        },
        displayPrimary: parts.codigo || '—',
        displaySecondary: categoria || (parts.prefixo ? `Prefixo ${parts.prefixo}` : '—'),
        displayTertiary: ativo ? 'Ativo' : 'Inativo',
        valid: !error,
        error,
      });
      return;
    }

    // islands
    const numIdx = hasHeaderRow
      ? findColumnIndex(headers, ['numero', 'ilha', 'codigo', 'num'])
      : 0;
    const descIdx = hasHeaderRow
      ? findColumnIndex(headers, ['descricao', 'local', 'observacao', 'setor'])
      : 1;
    const statusIdx = hasHeaderRow
      ? findColumnIndex(headers, ['status', 'ativo', 'situacao'])
      : 2;

    const numero = cleanCell(cols[numIdx >= 0 ? numIdx : 0], 20).toUpperCase();
    const descricao = descIdx >= 0 ? cleanCell(cols[descIdx], 120) : '';
    const statusStr = statusIdx >= 0 ? cleanCell(cols[statusIdx], 20) : '';
    const ativo = parseBooleanStatus(statusStr);

    const error = !numero ? 'Número da ilha ausente' : undefined;
    parsed.push({
      rowNumber,
      data: { numero, descricao, ativo },
      displayPrimary: numero || '—',
      displaySecondary: descricao || '—',
      displayTertiary: ativo ? 'Ativo' : 'Inativo',
      valid: !error,
      error,
    });
  });

  const validCount = parsed.filter((r) => r.valid).length;
  return {
    rows: parsed,
    totalRows: parsed.length,
    validCount,
    invalidCount: parsed.length - validCount,
  };
}

export function downloadCatalogCsvTemplate(entity: CatalogEntityKey): void {
  const templates: Record<CatalogEntityKey, { filename: string; content: string }> = {
    supervisors: {
      filename: 'modelo_supervisores.csv',
      content: 'Nome;PIN;Status\nCarlos Silva;1234;Ativo\nMarina Costa;4321;Ativo\n',
    },
    lts: {
      filename: 'modelo_lideres_turno.csv',
      content: 'Nome;PIN;Status\nAnderson Souza;2580;Ativo\nRafael Oliveira;3690;Ativo\n',
    },
    collaborators: {
      filename: 'modelo_colaboradores.csv',
      content: 'Nome;Funcao;Status\nAnderson Lima;Operador de Abastecimento;Ativo\nAnderson Pereira;Operador de Pista;Ativo\n',
    },
    fleets: {
      filename: 'modelo_frotas.csv',
      content: 'Codigo;Categoria;Status\nCTA-1517;CTA;Ativo\nSRV-2125;Servidor;Ativo\n',
    },
    islands: {
      filename: 'modelo_ilhas.csv',
      content: 'Numero;Descricao;Status\n01;Ilha 01 - Pátio Principal;Ativo\n02;Ilha 02 - Pátio Principal;Ativo\n',
    },
  };

  const tpl = templates[entity];
  const blob = new Blob(['\uFEFF' + tpl.content], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = tpl.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

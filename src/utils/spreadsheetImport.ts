import { readSheet } from 'read-excel-file/browser';
import type { AccessProfile, CatalogEntityKey } from '../types/report';
import {
  formatPositionPitsSummary,
  normalizePositionPits,
} from './positionPits';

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

function parseAccessProfileCell(raw: string): {
  valid: boolean;
  value: AccessProfile;
  label: string;
} {
  if (!raw) return { valid: true, value: 'none', label: 'Sem Acesso' };
  const n = normalizeHeader(raw);
  if (
    n === 'admin' ||
    n === 'administrador' ||
    n === 'adm' ||
    n === 'superadmin' ||
    n === 'superadministrador'
  ) {
    return { valid: true, value: 'admin', label: 'Administrador' };
  }
  if (n === 'editor' || n === 'edit') {
    return { valid: true, value: 'editor', label: 'Editor' };
  }
  if (
    n === 'none' ||
    n === 'semacesso' ||
    n === 'nenhum' ||
    n === 'nao' ||
    n === 'user' ||
    n === 'colaborador' ||
    n === 'usuario' ||
    n === 'usuariocomum' ||
    n === 'comum' ||
    n === 'padrao'
  ) {
    return { valid: true, value: 'none', label: 'Sem Acesso' };
  }
  return { valid: false, value: 'none', label: raw };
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

function findColumnIndex(
  headers: string[],
  aliases: string[],
  excludeIndices: number[] = []
): number {
  for (const alias of aliases) {
    const idx = headers.findIndex(
      (h, i) => !excludeIndices.includes(i) && h === alias
    );
    if (idx !== -1) return idx;
  }
  for (const alias of aliases) {
    const idx = headers.findIndex(
      (h, i) => !excludeIndices.includes(i) && h.includes(alias)
    );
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
    'nomedeguerra',
    'nomecompleto',
    'iso',
    'perfil',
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
    'posicao',
    'patio',
    'pit',
    'npit',
    'observacoes',
    'observacao',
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

    if (entity === 'collaborators') {
      const fullNameIdx = hasHeaderRow
        ? findColumnIndex(headers, ['nomecompleto', 'fullname', 'completo'])
        : 1;
      const warNameIdx = hasHeaderRow
        ? findColumnIndex(
            headers,
            [
              'nomedeguerra',
              'guerra',
              'apelido',
              'nome',
              'colaborador',
              'operador',
              'funcionario',
              'membro',
              'supervisor',
            ],
            fullNameIdx >= 0 ? [fullNameIdx] : []
          )
        : 0;
      const isoIdx = hasHeaderRow
        ? findColumnIndex(headers, ['iso', 'codigoiso', 'matricula'])
        : 2;
      const roleIdx = hasHeaderRow
        ? findColumnIndex(headers, ['funcao', 'cargo', 'setor', 'area'])
        : 3;
      const profileIdx = hasHeaderRow
        ? findColumnIndex(headers, ['perfildeacesso', 'perfil', 'acesso', 'nivel', 'role'])
        : 4;
      const pinIdx = hasHeaderRow
        ? findColumnIndex(headers, ['pin', 'senha'])
        : 5;
      const statusIdx = hasHeaderRow
        ? findColumnIndex(headers, ['status', 'ativo', 'situacao'])
        : 6;

      const nome = cleanCell(cols[warNameIdx >= 0 ? warNameIdx : 0], 120);
      const nomeCompleto = fullNameIdx >= 0 ? cleanCell(cols[fullNameIdx], 160) : '';
      const isoRaw = isoIdx >= 0 ? cleanCell(cols[isoIdx], 16) : '';
      const funcao = roleIdx >= 0 ? cleanCell(cols[roleIdx], 80) : '';
      const profileStr = profileIdx >= 0 ? cleanCell(cols[profileIdx], 40) : '';
      const profileParsed = parseAccessProfileCell(profileStr);
      const pinRaw = pinIdx >= 0 ? cleanCell(cols[pinIdx], 10).replace(/\D/g, '') : '';
      const statusStr = statusIdx >= 0 ? cleanCell(cols[statusIdx], 20) : '';
      const ativo = parseBooleanStatus(statusStr);

      let error: string | undefined;
      if (nome.length < 2) {
        error = 'Nome de guerra inválido';
      } else if (isoRaw && !/^\d{4}$/.test(isoRaw)) {
        error = 'ISO deve ter exatamente 4 dígitos numéricos';
      } else if (!profileParsed.valid) {
        error = `Perfil inválido: "${profileStr}"`;
      } else if (pinRaw && !/^\d{4}$/.test(pinRaw)) {
        error = 'PIN deve ter 4 dígitos numéricos';
      }

      const secondaryParts = [
        isoRaw ? `ISO ${isoRaw}` : null,
        funcao || null,
        profileParsed.label,
        pinRaw ? 'PIN ••••' : null,
      ].filter(Boolean);

      parsed.push({
        rowNumber,
        data: {
          nome,
          nomeCompleto,
          iso: isoRaw || null,
          funcao,
          ...(profileStr ? { accessProfile: profileParsed.value } : {}),
          ...(pinRaw ? { pin: pinRaw } : {}),
          ativo,
        },
        displayPrimary: nomeCompleto ? `${nome} (${nomeCompleto})` : nome || '—',
        displaySecondary: secondaryParts.join(' · ') || '—',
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
        displaySecondary:
          categoria || (parts.prefixo ? `Prefixo ${parts.prefixo}` : '—'),
        displayTertiary: ativo ? 'Ativo' : 'Inativo',
        valid: !error,
        error,
      });
      return;
    }

    if (entity === 'islands') {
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
      return;
    }

    // positions
    const patioIdx = hasHeaderRow
      ? findColumnIndex(headers, ['patio', 'area', 'setor'])
      : 0;
    const codeIdx = hasHeaderRow
      ? findColumnIndex(headers, ['posicao', 'codigo', 'numero', 'stand', 'gate'])
      : 1;
    const pitIdx = hasHeaderRow
      ? findColumnIndex(headers, ['npit', 'numeropit', 'pit', 'hidrante'])
      : 2;
    const statusIdx = hasHeaderRow
      ? findColumnIndex(headers, ['status', 'ativo', 'situacao'])
      : 3;
    const obsIdx = hasHeaderRow
      ? findColumnIndex(headers, ['observacoes', 'observacao', 'obs', 'notas', 'tipo'])
      : 4;

    const rawPatio = patioIdx >= 0 ? cleanCell(cols[patioIdx], 40) : '';
    const patioMatch = rawPatio.match(/(\d+)/);
    const patio = patioMatch ? `Pátio ${patioMatch[1]}` : rawPatio || 'Pátio 1';
    const codigo = cleanCell(cols[codeIdx >= 0 ? codeIdx : 1], 20)
      .toUpperCase()
      .replace(/\s+/g, '');
    const rawPit = pitIdx >= 0 ? cleanCell(cols[pitIdx], 120) : '';
    const pits = normalizePositionPits(undefined, rawPit);
    const pit = formatPositionPitsSummary(pits);
    const statusStr = statusIdx >= 0 ? cleanCell(cols[statusIdx], 20) : '';
    const ativo = parseBooleanStatus(statusStr);
    const observacoes = obsIdx >= 0 ? cleanCell(cols[obsIdx], 240) : '';

    const error = !codigo ? 'Código da posição ausente' : undefined;
    const secondaryParts = [
      pit ? `PIT ${pit}` : null,
      observacoes || null,
    ].filter(Boolean);

    parsed.push({
      rowNumber,
      data: { patio, codigo, pit, pits, observacoes, ativo },
      displayPrimary: codigo ? `${patio} · ${codigo}` : '—',
      displaySecondary: secondaryParts.join(' · ') || '—',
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
    collaborators: {
      filename: 'modelo_colaboradores.csv',
      content:
        'Nome de Guerra;Nome Completo;ISO;Funcao;Perfil de Acesso;PIN;Status\n' +
        'Supervisor 01;Nome Completo;0101;Supervisor;Administrador;1234;Ativo\n' +
        'LT 01;Nome Completo;0204;Líder de Turno (LT);Editor;2580;Ativo\n' +
        'Operador 01;Nome Completo;0318;Operador;Sem Acesso;;Ativo\n',
    },
    fleets: {
      filename: 'modelo_frotas.csv',
      content: 'Codigo;Categoria;Status\nCTA-1517;CTA;Ativo\nSRV-2125;Servidor;Ativo\n',
    },
    islands: {
      filename: 'modelo_ilhas.csv',
      content:
        'Numero;Descricao;Status\n01;Ilha 01 - Pátio Principal;Ativo\n02;Ilha 02 - Pátio Principal;Ativo\n',
    },
    positions: {
      filename: 'modelo_posicoes.csv',
      content:
        'Patio;Posicao;N_PIT;Status;Observacoes\nPátio 1;101;101-1, 101-2, 101-3;Ativo;\nPátio 1;102;102-1, 102-2;Ativo;\nPátio 1;110;;Ativo;Remota\n',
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

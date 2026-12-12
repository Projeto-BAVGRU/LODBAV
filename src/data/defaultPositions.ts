import type { CatalogPosition, PositionType } from '../types/report';

export const PATIO_OPTIONS = [
  'Pátio 1',
  'Pátio 2',
  'Pátio 3',
  'Pátio 4',
  'Pátio 5',
  'Pátio 6',
  'Pátio 7',
] as const;

interface RawPatioSeed {
  patio: (typeof PATIO_OPTIONS)[number];
  posicoes: string[];
  remotas: string[];
}

const RAW_PATIO_SEEDS: RawPatioSeed[] = [
  {
    patio: 'Pátio 1',
    posicoes: [
      '101L', '101', '101R', '102', '103L', '103R', '104', '105L', '105R',
      '106', '107L', '107R', '108L', '108R', '109', '111', '112L', '112',
      '112R', '113', '113L', '113R',
    ],
    remotas: ['110', '114', '115'],
  },
  {
    patio: 'Pátio 2',
    posicoes: [
      '201', '202', '202L', '202R', '203', '204L', '204', '204R', '205',
      '206', '207', '208', '209', '210', '211L', '211', '211R', '212L', '212R',
    ],
    remotas: [],
  },
  {
    patio: 'Pátio 3',
    posicoes: [
      '301', '302L', '302R', '303L', '303R', '304', '305', '306', '307',
      '308', '309', '310', '311', '312',
    ],
    remotas: [],
  },
  {
    patio: 'Pátio 4',
    posicoes: [
      '401', '402L', '402', '402R', '403', '404', '405', '406', '407',
      '408', '409', '410L', '410R', '411', '411L', '411R', '412',
    ],
    remotas: [],
  },
  {
    patio: 'Pátio 5',
    posicoes: [
      '503', '504L', '504', '504R', '505', '505R', '506', '507L', '507',
      '507R', '508L', '508R', '509L', '509', '509R', '510L', '510R', '510',
      '511L', '511', '511R', '512', '513',
    ],
    remotas: ['501L', '502', '502R'],
  },
  {
    patio: 'Pátio 6',
    posicoes: [
      '601L', '601R', '602L', '602R', '603L', '603R', '604L', '604R',
      '605L', '605R', '606L', '606', '606R', '607L', '607R', '608L', '608R',
      '609L', '609R', '610L', '610R', '611L', '611R', '612L', '612R',
    ],
    remotas: [],
  },
  {
    patio: 'Pátio 7',
    posicoes: [
      '701L', '701R', '702L', '702R', '703L', '703R', '713L', '713R',
      '714L', '714R', '715L', '715R',
    ],
    remotas: [],
  },
];

function extractPatioOrder(patio: string): number {
  const m = patio.match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 999;
}

function parsePositionSortKey(codigo: string): { num: number; suffixWeight: number; raw: string } {
  const upper = codigo.trim().toUpperCase();
  const m = upper.match(/^(\d+)([A-Z]*)$/);
  if (!m) return { num: 999999, suffixWeight: 9, raw: upper };
  const suffix = m[2];
  const suffixWeight = suffix === 'L' ? 0 : suffix === '' ? 1 : suffix === 'R' ? 2 : 3;
  return { num: parseInt(m[1], 10), suffixWeight, raw: upper };
}

export function comparePositionNatural(
  a: Pick<CatalogPosition, 'patio' | 'codigo'>,
  b: Pick<CatalogPosition, 'patio' | 'codigo'>
): number {
  const patioCmp = extractPatioOrder(a.patio) - extractPatioOrder(b.patio);
  if (patioCmp !== 0) return patioCmp;
  const patioTextCmp = a.patio.localeCompare(b.patio, 'pt-BR', { numeric: true });
  if (patioTextCmp !== 0) return patioTextCmp;

  const ka = parsePositionSortKey(a.codigo);
  const kb = parsePositionSortKey(b.codigo);
  if (ka.num !== kb.num) return ka.num - kb.num;
  if (ka.suffixWeight !== kb.suffixWeight) return ka.suffixWeight - kb.suffixWeight;
  return ka.raw.localeCompare(kb.raw, 'pt-BR', { numeric: true });
}

export const DEFAULT_POSITIONS: CatalogPosition[] = (() => {
  const list: CatalogPosition[] = [];
  const seen = new Set<string>();

  const pushEntry = (patio: string, codigo: string, tipo: PositionType) => {
    const clean = codigo.trim().toUpperCase();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    list.push({
      id: `seed-pos-${clean.toLowerCase()}`,
      codigo: clean,
      patio,
      pit: '',
      pits: [],
      observacoes: tipo === 'remota' ? 'Remota' : '',
      tipo,
      ativo: true,
    });
  };

  for (const group of RAW_PATIO_SEEDS) {
    for (const code of group.posicoes) {
      pushEntry(group.patio, code, 'posicao');
    }
    for (const code of group.remotas) {
      pushEntry(group.patio, code, 'remota');
    }
  }

  return list.sort(comparePositionNatural);
})();

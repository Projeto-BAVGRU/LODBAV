import type { PositionPitItem } from '../types/report';

export function sanitizePitCode(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 24);
}

export function sanitizePitObs(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function normalizePositionPits(
  rawPits: unknown,
  fallbackPitText?: unknown
): PositionPitItem[] {
  const result: PositionPitItem[] = [];
  const seen = new Set<string>();

  const pushItem = (codigoRaw: unknown, ativo = true, obsRaw: unknown = '') => {
    const codigo = sanitizePitCode(codigoRaw);
    if (!codigo || seen.has(codigo) || result.length >= 20) return;
    seen.add(codigo);
    result.push({
      codigo,
      ativo: Boolean(ativo),
      observacoes: sanitizePitObs(obsRaw),
    });
  };

  if (Array.isArray(rawPits)) {
    for (const entry of rawPits) {
      if (typeof entry === 'string') {
        pushItem(entry, true, '');
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        pushItem(
          rec.codigo,
          rec.ativo === undefined ? true : Boolean(rec.ativo),
          rec.observacoes ?? rec.obs ?? ''
        );
      }
    }
    if (result.length > 0 || rawPits.length === 0) {
      return result;
    }
  }

  if (typeof fallbackPitText === 'string' && fallbackPitText.trim()) {
    const tokens = fallbackPitText
      .split(/[,;|/]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const token of tokens) {
      const inactiveMatch = token.match(/^(.+?)\s*\((inativo|interditado|bloqueado)\)$/i);
      if (inactiveMatch) {
        pushItem(inactiveMatch[1], false, '');
      } else {
        pushItem(token, true, '');
      }
    }
  }

  return result;
}

export function formatPositionPitsSummary(pits: PositionPitItem[]): string {
  return pits
    .map((p) => sanitizePitCode(p.codigo))
    .filter(Boolean)
    .join(', ');
}

export function generateSequentialPits(
  positionCode: string,
  count: number,
  existing: PositionPitItem[] = []
): PositionPitItem[] {
  const base = sanitizePitCode(positionCode);
  const safeCount = Math.max(1, Math.min(20, Math.floor(count)));
  const existingMap = new Map<string, PositionPitItem>();
  for (const item of existing) {
    const key = sanitizePitCode(item.codigo);
    if (key) existingMap.set(key, item);
  }

  const next: PositionPitItem[] = [];
  for (let i = 1; i <= safeCount; i++) {
    const code = base ? `${base}-${i}` : `PIT-${i}`;
    const prev = existingMap.get(code);
    next.push(
      prev
        ? { ...prev, codigo: code }
        : { codigo: code, ativo: true, observacoes: '' }
    );
  }
  return next;
}

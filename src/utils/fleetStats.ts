import type { CatalogFleet, FleetEventBreakdown } from '../types/report';

export interface FleetReportEventSource {
  frotas_fora_servico?: unknown;
  frotas_hibernacao?: unknown;
  frotas_liberadas?: unknown;
  vazamentos_lista?: unknown;
}

function compactKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function extractFleetNumber(raw: string): string {
  const match = raw.trim().toUpperCase().match(/\d+[A-Z]?$/);
  return match ? match[0] : '';
}

function extractFleetLetters(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

export function attachFleetEventStats(
  fleets: CatalogFleet[],
  reports: FleetReportEventSource[]
): CatalogFleet[] {
  const exactMap = new Map<string, string>();
  const numberMap = new Map<string, CatalogFleet[]>();
  const counts = new Map<
    string,
    { total: number; breakdown: FleetEventBreakdown }
  >();

  for (const fleet of fleets) {
    counts.set(fleet.id, {
      total: 0,
      breakdown: {
        foraServico: 0,
        hibernacao: 0,
        liberadas: 0,
        vazamentos: 0,
      },
    });

    const codeKey = compactKey(fleet.codigo || '');
    if (codeKey && !exactMap.has(codeKey)) {
      exactMap.set(codeKey, fleet.id);
    }

    const numKey = compactKey(fleet.numero || '') || extractFleetNumber(fleet.codigo || '');
    const prefKey = compactKey(fleet.prefixo || '');
    const catKey = compactKey(fleet.categoria || '');

    if (prefKey && numKey) {
      const combined = `${prefKey}${numKey}`;
      if (!exactMap.has(combined)) exactMap.set(combined, fleet.id);
    }
    if (catKey && numKey) {
      const combined = `${catKey}${numKey}`;
      if (!exactMap.has(combined)) exactMap.set(combined, fleet.id);
    }

    if (numKey) {
      const bucket = numberMap.get(numKey) ?? [];
      bucket.push(fleet);
      numberMap.set(numKey, bucket);
    }
  }

  const resolveFleetId = (rawRef: unknown): string | null => {
    if (typeof rawRef !== 'string') return null;
    const key = compactKey(rawRef);
    if (!key) return null;

    const exact = exactMap.get(key);
    if (exact) return exact;

    const num = extractFleetNumber(rawRef);
    if (!num) return null;

    const candidates = numberMap.get(num);
    if (!candidates || candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0].id;

    const letters = extractFleetLetters(rawRef);
    if (letters) {
      const byLetters = candidates.find(
        (c) =>
          compactKey(c.prefixo || '') === letters ||
          compactKey(c.categoria || '') === letters
      );
      if (byLetters) return byLetters.id;
    }

    return null;
  };

  const recordHit = (
    rawRef: unknown,
    bucket: keyof FleetEventBreakdown
  ): void => {
    const fleetId = resolveFleetId(rawRef);
    if (!fleetId) return;
    const entry = counts.get(fleetId);
    if (!entry) return;
    entry.total += 1;
    entry.breakdown[bucket] += 1;
  };

  for (const report of reports) {
    if (Array.isArray(report.frotas_fora_servico)) {
      for (const item of report.frotas_fora_servico) {
        if (item && typeof item === 'object') {
          recordHit((item as { prefixo?: unknown }).prefixo, 'foraServico');
        }
      }
    }
    if (Array.isArray(report.frotas_hibernacao)) {
      for (const item of report.frotas_hibernacao) {
        if (item && typeof item === 'object') {
          recordHit((item as { prefixo?: unknown }).prefixo, 'hibernacao');
        }
      }
    }
    if (Array.isArray(report.frotas_liberadas)) {
      for (const item of report.frotas_liberadas) {
        if (item && typeof item === 'object') {
          recordHit((item as { prefixo?: unknown }).prefixo, 'liberadas');
        }
      }
    }
    if (Array.isArray(report.vazamentos_lista)) {
      for (const item of report.vazamentos_lista) {
        if (item && typeof item === 'object') {
          recordHit((item as { frota?: unknown }).frota, 'vazamentos');
        }
      }
    }
  }

  return fleets.map((fleet) => {
    const stats = counts.get(fleet.id);
    return {
      ...fleet,
      eventCount: stats?.total ?? 0,
      eventBreakdown: stats?.breakdown ?? {
        foraServico: 0,
        hibernacao: 0,
        liberadas: 0,
        vazamentos: 0,
      },
    };
  });
}

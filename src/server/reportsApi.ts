import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AbsenceItem,
  AbsenceReasonType,
  AuthUser,
  FleetItem,
  JetLeakItem,
  ReportSnapshotPayload,
  ReportsRegistryScope,
  ShiftReportDBRow,
  TriStateFlag,
  WorkPermitItem,
} from '../types/report';
import {
  computeReportFieldChanges,
  extractSnapshotFromDBRow,
} from '../utils/reportMapper';
import { requireAuthenticatedMember } from './catalogAuthApi';

export interface ServerEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export interface ReportListQuery {
  scope?: string;
  month?: string;
  dateFrom?: string;
  dateTo?: string;
  shift?: string;
  q?: string;
  limit?: string | number;
  offset?: string | number;
}

export interface ParsedReportPayload extends ReportSnapshotPayload {
  updated_at: string;
  created_by_member_id?: string | null;
  created_by_name?: string;
}

export interface ApiResult {
  status: number;
  body: Record<string, unknown>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_ISO_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const VALID_ABSENCE_REASONS = new Set<AbsenceReasonType>([
  'atestado',
  'sem_justificativa',
  'saida_turno',
]);
const ALLOWED_SHIFTS = new Set(['1º Turno', '2º Turno', '3º Turno']);

export function cleanEnvValue(val: string | undefined): string {
  return (val || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

export function getKeyFormat(
  key: string
): 'sb_secret' | 'sb_publishable' | 'jwt' | 'empty' | 'unknown' {
  if (!key) return 'empty';
  if (key.startsWith('sb_secret_')) return 'sb_secret';
  if (key.startsWith('sb_publishable_')) return 'sb_publishable';
  if (key.startsWith('eyJ')) return 'jwt';
  return 'unknown';
}

export function getSupabaseAdminResult(
  env: ServerEnv
): { client: SupabaseClient; url: string } | { errorResult: ApiResult } {
  const url = cleanEnvValue(env.SUPABASE_URL);
  const serviceKey = cleanEnvValue(env.SUPABASE_SERVICE_ROLE_KEY);

  if (!url || !serviceKey) {
    return {
      errorResult: {
        status: 503,
        body: {
          error:
            'Conexão Supabase não configurada no servidor. Defina os secrets SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.',
        },
      },
    };
  }

  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('Invalid protocol');
    }
  } catch {
    return {
      errorResult: {
        status: 500,
        body: {
          error: 'A variável SUPABASE_URL configurada no servidor é inválida.',
        },
      },
    };
  }

  if (getKeyFormat(serviceKey) === 'sb_publishable') {
    return {
      errorResult: {
        status: 500,
        body: {
          error:
            'SUPABASE_SERVICE_ROLE_KEY está usando uma chave publishable (sb_publishable_). Configure a chave secreta do servidor (sb_secret_...).',
        },
      },
    };
  }

  return {
    url,
    client: createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }),
  };
}

function asBoundedString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeTriState(val: unknown): TriStateFlag {
  if (val === 'sim' || val === 'nao') return val;
  return null;
}

function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function monthToDateRange(monthStr: string): { start: string; end: string } | null {
  if (!MONTH_ISO_REGEX.test(monthStr)) return null;
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${yStr}-${mStr}-01`,
    end: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`,
  };
}

function extractMandatoryReason(rawBody: unknown, fieldName = 'reason'): string | null {
  if (!rawBody || typeof rawBody !== 'object') return null;
  const record = rawBody as Record<string, unknown>;
  const raw =
    typeof record[fieldName] === 'string'
      ? record[fieldName]
      : typeof record.editReason === 'string'
        ? record.editReason
        : typeof record.reason === 'string'
          ? record.reason
          : '';
  const cleaned = (raw as string).trim().slice(0, 500);
  if (cleaned.length < 5) return null;
  return cleaned;
}

export function mapSchemaError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('permission denied')) {
    return `Permissão negada para service_role (${message}). Execute o script supabase/schema.sql atualizado e confirme que SUPABASE_SERVICE_ROLE_KEY usa a chave sb_secret_...`;
  }
  if (lower.includes('invalid api key') || lower.includes('jwt')) {
    return 'Chave SUPABASE_SERVICE_ROLE_KEY inválida ou incorreta. Use a chave secreta (sb_secret_...) nas variáveis do servidor.';
  }
  if (
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('schema cache') ||
    lower.includes('column')
  ) {
    return `Estrutura do banco desatualizada (${message}). Execute o script supabase/schema.sql completo no SQL Editor do Supabase.`;
  }
  return message;
}

function sanitizeFleetList(input: unknown): FleetItem[] | null {
  if (!Array.isArray(input) || input.length > 100) {
    return null;
  }

  const sanitized: FleetItem[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') {
      return null;
    }
    const record = item as Record<string, unknown>;
    const id = asBoundedString(record.id, 64);
    const prefixo = asBoundedString(record.prefixo, 64);
    const motivo = asBoundedString(record.motivo, 500);
    if (!id || !prefixo || !motivo) {
      return null;
    }
    const dataInicial = asBoundedString(record.dataInicial, 32);
    const dataFim = asBoundedString(record.dataFim, 32);
    const descricao = asBoundedString(record.descricao, 1000);
    const horaRegistro = asBoundedString(record.horaRegistro, 16);
    const observacoes = asBoundedString(record.observacoes, 1000);
    sanitized.push({
      id,
      prefixo,
      motivo,
      ...(dataInicial ? { dataInicial } : {}),
      ...(dataFim ? { dataFim } : {}),
      ...(descricao ? { descricao } : {}),
      ...(horaRegistro ? { horaRegistro } : {}),
      ...(observacoes ? { observacoes } : {}),
    });
  }
  return sanitized;
}

function sanitizeAbsenceList(input: unknown): AbsenceItem[] | null {
  if (!Array.isArray(input) || input.length > 100) {
    return null;
  }

  const sanitized: AbsenceItem[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') {
      return null;
    }
    const record = item as Record<string, unknown>;
    const id = asBoundedString(record.id, 64);
    const nome = asBoundedString(record.nome, 150);
    const motivo = asBoundedString(record.motivo, 32) as AbsenceReasonType;
    if (!id || !nome || !VALID_ABSENCE_REASONS.has(motivo)) {
      return null;
    }
    const horarioSaida = asBoundedString(record.horarioSaida, 16);
    const observacao = asBoundedString(record.observacao, 500);
    sanitized.push({
      id,
      nome,
      motivo,
      ...(horarioSaida ? { horarioSaida } : {}),
      ...(observacao ? { observacao } : {}),
    });
  }
  return sanitized;
}

function sanitizeWorkPermitList(input: unknown): WorkPermitItem[] | null {
  if (!Array.isArray(input) || input.length > 100) {
    return null;
  }

  const sanitized: WorkPermitItem[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') {
      return null;
    }
    const record = item as Record<string, unknown>;
    const id = asBoundedString(record.id, 64);
    const numero = asBoundedString(record.numero, 64);
    if (!id || !numero) {
      return null;
    }
    const local = asBoundedString(record.local, 150);
    const descricao = asBoundedString(record.descricao, 500);
    const emissor = asBoundedString(record.emissor, 150);
    sanitized.push({
      id,
      numero,
      ...(local ? { local } : {}),
      ...(descricao ? { descricao } : {}),
      ...(emissor ? { emissor } : {}),
    });
  }
  return sanitized;
}

function sanitizeJetLeakList(input: unknown): JetLeakItem[] | null {
  if (!Array.isArray(input) || input.length > 100) {
    return null;
  }

  const sanitized: JetLeakItem[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') {
      return null;
    }
    const record = item as Record<string, unknown>;
    const id = asBoundedString(record.id, 64);
    const local = asBoundedString(record.local, 100);
    if (!id || !local) {
      return null;
    }
    const detalheLocal = asBoundedString(record.detalheLocal, 200);
    const frota = asBoundedString(record.frota, 64);
    const operador = asBoundedString(record.operador, 150);
    const usouMantas = Boolean(record.usouMantas);
    const qtdMantas = asBoundedString(record.qtdMantas, 32);
    const horaFato = asBoundedString(record.horaFato, 16);
    const observacoes = asBoundedString(record.observacoes, 1000);
    sanitized.push({
      id,
      local,
      ...(detalheLocal ? { detalheLocal } : {}),
      ...(frota ? { frota } : {}),
      ...(operador ? { operador } : {}),
      ...(usouMantas ? { usouMantas: true } : {}),
      ...(usouMantas && qtdMantas ? { qtdMantas } : {}),
      ...(horaFato ? { horaFato } : {}),
      ...(observacoes ? { observacoes } : {}),
    });
  }
  return sanitized;
}

export function parseReportPayload(
  body: unknown,
  author?: AuthUser
): ParsedReportPayload | null {
  if (!body || typeof body !== 'object') {
    return null;
  }

  const b = body as Record<string, unknown>;
  const periodo = asBoundedString(b.periodo, 120);
  const dataTurno = asBoundedString(b.dataTurno, 10);
  if (!periodo || !DATE_ISO_REGEX.test(dataTurno)) {
    return null;
  }

  const ausencias = sanitizeAbsenceList(b.ausencias ?? []);
  const ptsLista = sanitizeWorkPermitList(b.ptsLista ?? []);
  const vazamentosLista = sanitizeJetLeakList(b.vazamentosLista ?? []);
  const frotasFora = sanitizeFleetList(b.frotasForaServico ?? []);
  const frotasHib = sanitizeFleetList(b.frotasHibernacao ?? []);
  const frotasLib = sanitizeFleetList(b.frotasLiberadas ?? []);

  if (
    !ausencias ||
    !ptsLista ||
    !vazamentosLista ||
    !frotasFora ||
    !frotasHib ||
    !frotasLib
  ) {
    return null;
  }

  const ausencia = ausencias.length > 0 ? 'sim' : sanitizeTriState(b.ausencia);
  const tevePts = ptsLista.length > 0 ? 'sim' : sanitizeTriState(b.tevePts);
  const vazamentoJet =
    vazamentosLista.length > 0 ? 'sim' : sanitizeTriState(b.vazamentoJet);

  return {
    periodo,
    data_turno: dataTurno,
    supervisao: asBoundedString(b.supervisao, 200),
    editor_lt: asBoundedString(b.editorLt, 200),
    editor: asBoundedString(b.editor, 200),
    ausencia,
    ausencias,
    teve_pts: tevePts,
    pts_lista: ptsLista,
    vazamento_jet: vazamentoJet,
    vazamentos_lista: vazamentosLista,
    frotas_fora_servico: frotasFora,
    frotas_hibernacao: frotasHib,
    frotas_liberadas: frotasLib,
    observacoes_extra: asBoundedString(b.observacoesExtra, 4000),
    updated_at: new Date().toISOString(),
    ...(author
      ? {
          created_by_member_id: author.id,
          created_by_name: author.nome,
        }
      : {}),
  };
}

function toSnapshotFromParsed(p: ParsedReportPayload): ReportSnapshotPayload {
  return {
    periodo: p.periodo,
    data_turno: p.data_turno,
    supervisao: p.supervisao,
    editor_lt: p.editor_lt,
    editor: p.editor,
    ausencia: p.ausencia,
    ausencias: p.ausencias,
    teve_pts: p.teve_pts,
    pts_lista: p.pts_lista,
    vazamento_jet: p.vazamento_jet,
    vazamentos_lista: p.vazamentos_lista,
    frotas_fora_servico: p.frotas_fora_servico,
    frotas_hibernacao: p.frotas_hibernacao,
    frotas_liberadas: p.frotas_liberadas,
    observacoes_extra: p.observacoes_extra,
  };
}

function matchesSearchTerm(row: ShiftReportDBRow, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const haystacks: string[] = [
    row.numero_registro ? `#${row.numero_registro} ${row.numero_registro}` : '',
    row.data_turno || '',
    row.periodo || '',
    row.supervisao || '',
    row.editor_lt || '',
    row.editor || '',
    row.created_by_name || '',
    row.last_edited_by_name || '',
    row.last_edit_reason || '',
    row.deleted_by_name || '',
    row.delete_reason || '',
    row.observacoes_extra || '',
    ...(Array.isArray(row.ausencias) ? row.ausencias.map((a) => `${a.nome} ${a.observacao || ''}`) : []),
    ...(Array.isArray(row.pts_lista)
      ? row.pts_lista.map((p) => `${p.numero} ${p.local || ''} ${p.emissor || ''} ${p.descricao || ''}`)
      : []),
    ...(Array.isArray(row.vazamentos_lista)
      ? row.vazamentos_lista.map(
          (v) => `${v.local} ${v.detalheLocal || ''} ${v.frota || ''} ${v.operador || ''}`
        )
      : []),
    ...(Array.isArray(row.frotas_fora_servico)
      ? row.frotas_fora_servico.map((f) => `${f.prefixo} ${f.motivo} ${f.descricao || ''}`)
      : []),
    ...(Array.isArray(row.frotas_hibernacao)
      ? row.frotas_hibernacao.map((f) => `${f.prefixo} ${f.motivo} ${f.descricao || ''}`)
      : []),
    ...(Array.isArray(row.frotas_liberadas)
      ? row.frotas_liberadas.map((f) => `${f.prefixo} ${f.motivo} ${f.descricao || ''}`)
      : []),
  ];

  const joined = normalizeSearchText(haystacks.join(' '));
  return joined.includes(normalizedQuery);
}

async function ensureOriginalRevisionBackfill(
  client: SupabaseClient,
  existing: ShiftReportDBRow
): Promise<void> {
  const { count } = await client
    .from('shift_report_revisions')
    .select('id', { count: 'exact', head: true })
    .eq('report_id', existing.id);

  if ((count ?? 0) === 0) {
    await client.from('shift_report_revisions').insert({
      report_id: existing.id,
      version_number: 1,
      action: 'created',
      actor_member_id: existing.created_by_member_id ?? null,
      actor_name: existing.created_by_name || existing.editor || 'Autor original',
      actor_role: 'lt',
      reason: 'Snapshot original preservado automaticamente antes da primeira reedição.',
      changed_fields: [],
      snapshot: extractSnapshotFromDBRow(existing),
      created_at: existing.created_at,
    });
  }
}

export function handleHealth(env: ServerEnv): ApiResult {
  const url = cleanEnvValue(env.SUPABASE_URL);
  const serviceKey = cleanEnvValue(env.SUPABASE_SERVICE_ROLE_KEY);
  const keyFormat = getKeyFormat(serviceKey);

  let urlHost = '';
  try {
    urlHost = url ? new URL(url).host : '';
  } catch {
    urlHost = 'invalid-url';
  }

  return {
    status: 200,
    body: {
      configured: Boolean(url && serviceKey && keyFormat !== 'sb_publishable'),
      urlHost,
      keyFormat,
      keyLength: serviceKey.length,
    },
  };
}

export async function handleListReports(
  env: ServerEnv,
  authHeader: string | undefined,
  queryParams: ReportListQuery = {}
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  const rawScope = typeof queryParams.scope === 'string' ? queryParams.scope : 'active';
  const scope: ReportsRegistryScope =
    rawScope === 'edited' || rawScope === 'deleted' ? rawScope : 'active';

  const rawLimit = Number(queryParams.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 200) : 50;
  const rawOffset = Number(queryParams.offset);
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;

  const month = typeof queryParams.month === 'string' ? queryParams.month.trim() : '';
  const dateFrom = typeof queryParams.dateFrom === 'string' ? queryParams.dateFrom.trim() : '';
  const dateTo = typeof queryParams.dateTo === 'string' ? queryParams.dateTo.trim() : '';
  const shift = typeof queryParams.shift === 'string' ? queryParams.shift.trim() : '';
  const searchQuery = normalizeSearchText(typeof queryParams.q === 'string' ? queryParams.q : '');

  let effectiveFrom = DATE_ISO_REGEX.test(dateFrom) ? dateFrom : '';
  let effectiveTo = DATE_ISO_REGEX.test(dateTo) ? dateTo : '';
  if (!effectiveFrom && !effectiveTo && month) {
    const range = monthToDateRange(month);
    if (range) {
      effectiveFrom = range.start;
      effectiveTo = range.end;
    }
  }

  let query = auth.client
    .from('shift_reports')
    .select('*', { count: 'exact' });

  if (scope === 'deleted') {
    query = query.not('deleted_at', 'is', null);
  } else if (scope === 'edited') {
    query = query.is('deleted_at', null).gt('version_count', 1);
  } else {
    query = query.is('deleted_at', null);
  }

  if (effectiveFrom) {
    query = query.gte('data_turno', effectiveFrom);
  }
  if (effectiveTo) {
    query = query.lte('data_turno', effectiveTo);
  }
  if (ALLOWED_SHIFTS.has(shift)) {
    query = query.ilike('periodo', `${shift}%`);
  }

  if (scope === 'deleted') {
    query = query.order('deleted_at', { ascending: false }).order('data_turno', { ascending: false });
  } else {
    query = query.order('data_turno', { ascending: false }).order('created_at', { ascending: false });
  }

  // Se houver busca livre, buscamos janela mais ampla e filtramos todos os campos com normalização segura
  const fetchPromise = searchQuery
    ? query.range(0, 499)
    : query.range(offset, offset + limit - 1);

  const [listRes, activeCountRes, editedCountRes, deletedCountRes] = await Promise.all([
    fetchPromise,
    auth.client
      .from('shift_reports')
      .select('id', { count: 'exact', head: true })
      .is('deleted_at', null),
    auth.client
      .from('shift_reports')
      .select('id', { count: 'exact', head: true })
      .is('deleted_at', null)
      .gt('version_count', 1),
    auth.client
      .from('shift_reports')
      .select('id', { count: 'exact', head: true })
      .not('deleted_at', 'is', null),
  ]);

  if (listRes.error) {
    return { status: 500, body: { error: mapSchemaError(listRes.error.message) } };
  }

  const allRows = (listRes.data ?? []) as ShiftReportDBRow[];
  let reports = allRows;
  let total = listRes.count ?? allRows.length;

  if (searchQuery) {
    const filtered = allRows.filter((row) => matchesSearchTerm(row, searchQuery));
    total = filtered.length;
    reports = filtered.slice(offset, offset + limit);
  }

  return {
    status: 200,
    body: {
      reports,
      total,
      limit,
      offset,
      counts: {
        active: activeCountRes.count ?? 0,
        edited: editedCountRes.count ?? 0,
        deleted: deletedCountRes.count ?? 0,
      },
    },
  };
}

export async function handleCreateReport(
  env: ServerEnv,
  authHeader: string | undefined,
  rawBody: unknown
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  const payload = parseReportPayload(rawBody, auth.user);
  if (!payload) {
    return { status: 400, body: { error: 'Dados do relatório inválidos.' } };
  }

  const insertPayload = {
    ...payload,
    version_count: 1,
  };

  const { data, error } = await auth.client
    .from('shift_reports')
    .insert(insertPayload)
    .select()
    .single();

  if (error || !data) {
    return {
      status: 500,
      body: { error: mapSchemaError(error?.message || 'Erro ao gravar relatório.') },
    };
  }

  const createdReport = data as ShiftReportDBRow;
  const snapshot = toSnapshotFromParsed(payload);

  const { error: revError } = await auth.client
    .from('shift_report_revisions')
    .insert({
      report_id: createdReport.id,
      version_number: 1,
      action: 'created',
      actor_member_id: auth.user.id,
      actor_name: auth.user.nome,
      actor_role: auth.user.role,
      reason: 'Emissão original do relatório de turno.',
      changed_fields: [],
      snapshot,
    });

  if (revError) {
    return {
      status: 500,
      body: {
        error: mapSchemaError(revError.message),
      },
    };
  }

  return { status: 201, body: { report: createdReport } };
}

export async function handleUpdateReport(
  env: ServerEnv,
  authHeader: string | undefined,
  id: string,
  rawBody: unknown
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID de relatório inválido.' } };
  }

  const editReason = extractMandatoryReason(rawBody, 'editReason');
  if (!editReason) {
    return {
      status: 400,
      body: {
        error:
          'Informe a justificativa obrigatória da reedição (mínimo de 5 caracteres) para manter a trilha de auditoria.',
      },
    };
  }

  const payload = parseReportPayload(rawBody);
  if (!payload) {
    return { status: 400, body: { error: 'Dados do relatório inválidos.' } };
  }

  const { data: existingData, error: fetchError } = await auth.client
    .from('shift_reports')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) {
    return { status: 500, body: { error: mapSchemaError(fetchError.message) } };
  }

  if (!existingData) {
    return { status: 404, body: { error: 'Relatório não encontrado.' } };
  }

  const existing = existingData as ShiftReportDBRow;
  if (existing.deleted_at) {
    return {
      status: 409,
      body: {
        error:
          'Este relatório está marcado como excluído na auditoria. Restaure-o antes de reeditar.',
      },
    };
  }

  await ensureOriginalRevisionBackfill(auth.client, existing);

  const prevSnapshot = extractSnapshotFromDBRow(existing);
  const nextSnapshot = toSnapshotFromParsed(payload);
  const changedFields = computeReportFieldChanges(prevSnapshot, nextSnapshot);
  const nextVersion = (existing.version_count ?? 1) + 1;
  const nowIso = new Date().toISOString();

  const updatePayload = {
    ...payload,
    updated_at: nowIso,
    version_count: nextVersion,
    last_edited_at: nowIso,
    last_edited_by_member_id: auth.user.id,
    last_edited_by_name: auth.user.nome,
    last_edit_reason: editReason,
  };

  const { data: updatedData, error: updateError } = await auth.client
    .from('shift_reports')
    .update(updatePayload)
    .eq('id', id)
    .select()
    .maybeSingle();

  if (updateError) {
    return { status: 500, body: { error: mapSchemaError(updateError.message) } };
  }

  if (!updatedData) {
    return { status: 404, body: { error: 'Relatório não encontrado.' } };
  }

  const { data: revisionData, error: revError } = await auth.client
    .from('shift_report_revisions')
    .insert({
      report_id: id,
      version_number: nextVersion,
      action: 'edited',
      actor_member_id: auth.user.id,
      actor_name: auth.user.nome,
      actor_role: auth.user.role,
      reason: editReason,
      changed_fields: changedFields,
      snapshot: nextSnapshot,
    })
    .select()
    .single();

  if (revError) {
    return { status: 500, body: { error: mapSchemaError(revError.message) } };
  }

  return {
    status: 200,
    body: {
      report: updatedData,
      revision: revisionData,
    },
  };
}

export async function handleListReportRevisions(
  env: ServerEnv,
  authHeader: string | undefined,
  id: string
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID de relatório inválido.' } };
  }

  const [reportRes, revisionsRes] = await Promise.all([
    auth.client.from('shift_reports').select('*').eq('id', id).maybeSingle(),
    auth.client
      .from('shift_report_revisions')
      .select('*')
      .eq('report_id', id)
      .order('created_at', { ascending: false })
      .order('version_number', { ascending: false }),
  ]);

  if (reportRes.error) {
    return { status: 500, body: { error: mapSchemaError(reportRes.error.message) } };
  }
  if (!reportRes.data) {
    return { status: 404, body: { error: 'Relatório não encontrado.' } };
  }
  if (revisionsRes.error) {
    return { status: 500, body: { error: mapSchemaError(revisionsRes.error.message) } };
  }

  const report = reportRes.data as ShiftReportDBRow;
  let revisions = revisionsRes.data ?? [];

  // Fallback seguro para relatórios criados antes da tabela de revisões
  if (revisions.length === 0) {
    revisions = [
      {
        id: `legacy-${report.id}`,
        report_id: report.id,
        version_number: report.version_count ?? 1,
        action: 'created',
        actor_member_id: report.created_by_member_id ?? null,
        actor_name: report.created_by_name || report.editor || 'Autor original',
        actor_role: 'lt',
        reason: 'Emissão original do relatório de turno.',
        changed_fields: [],
        snapshot: extractSnapshotFromDBRow(report),
        created_at: report.created_at,
      },
    ];
  }

  return {
    status: 200,
    body: {
      report,
      revisions,
    },
  };
}

export async function handleDeleteReport(
  env: ServerEnv,
  authHeader: string | undefined,
  id: string,
  rawBody?: unknown
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (auth.user.role !== 'supervisor') {
    return {
      status: 403,
      body: {
        error: 'Apenas Supervisores têm permissão para excluir relatórios da listagem ativa.',
      },
    };
  }

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID de relatório inválido.' } };
  }

  const reason = extractMandatoryReason(rawBody, 'reason');
  if (!reason) {
    return {
      status: 400,
      body: {
        error:
          'Informe a justificativa obrigatória para exclusão auditada (mínimo de 5 caracteres).',
      },
    };
  }

  const { data: existingData, error: fetchError } = await auth.client
    .from('shift_reports')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) {
    return { status: 500, body: { error: mapSchemaError(fetchError.message) } };
  }
  if (!existingData) {
    return { status: 404, body: { error: 'Relatório não encontrado.' } };
  }

  const existing = existingData as ShiftReportDBRow;
  if (existing.deleted_at) {
    return { status: 409, body: { error: 'Este relatório já está marcado como excluído.' } };
  }

  await ensureOriginalRevisionBackfill(auth.client, existing);

  const nowIso = new Date().toISOString();
  const { data: updatedData, error: updateError } = await auth.client
    .from('shift_reports')
    .update({
      deleted_at: nowIso,
      deleted_by_member_id: auth.user.id,
      deleted_by_name: auth.user.nome,
      delete_reason: reason,
    })
    .eq('id', id)
    .select()
    .maybeSingle();

  if (updateError) {
    return { status: 500, body: { error: mapSchemaError(updateError.message) } };
  }

  const { error: revError } = await auth.client
    .from('shift_report_revisions')
    .insert({
      report_id: id,
      version_number: existing.version_count ?? 1,
      action: 'deleted',
      actor_member_id: auth.user.id,
      actor_name: auth.user.nome,
      actor_role: auth.user.role,
      reason,
      changed_fields: [],
      snapshot: extractSnapshotFromDBRow(existing),
    });

  if (revError) {
    return { status: 500, body: { error: mapSchemaError(revError.message) } };
  }

  return { status: 200, body: { deleted: true, id, report: updatedData } };
}

export async function handleRestoreReport(
  env: ServerEnv,
  authHeader: string | undefined,
  id: string,
  rawBody?: unknown
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (auth.user.role !== 'supervisor') {
    return {
      status: 403,
      body: {
        error: 'Apenas Supervisores podem restaurar relatórios excluídos.',
      },
    };
  }

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID de relatório inválido.' } };
  }

  const reason = extractMandatoryReason(rawBody, 'reason');
  if (!reason) {
    return {
      status: 400,
      body: {
        error: 'Informe a justificativa obrigatória para restauração (mínimo de 5 caracteres).',
      },
    };
  }

  const { data: existingData, error: fetchError } = await auth.client
    .from('shift_reports')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) {
    return { status: 500, body: { error: mapSchemaError(fetchError.message) } };
  }
  if (!existingData) {
    return { status: 404, body: { error: 'Relatório não encontrado.' } };
  }

  const existing = existingData as ShiftReportDBRow;
  if (!existing.deleted_at) {
    return { status: 409, body: { error: 'Este relatório já está ativo.' } };
  }

  const { data: updatedData, error: updateError } = await auth.client
    .from('shift_reports')
    .update({
      deleted_at: null,
      deleted_by_member_id: null,
      deleted_by_name: '',
      delete_reason: '',
    })
    .eq('id', id)
    .select()
    .maybeSingle();

  if (updateError) {
    return { status: 500, body: { error: mapSchemaError(updateError.message) } };
  }

  const { error: revError } = await auth.client
    .from('shift_report_revisions')
    .insert({
      report_id: id,
      version_number: existing.version_count ?? 1,
      action: 'restored',
      actor_member_id: auth.user.id,
      actor_name: auth.user.nome,
      actor_role: auth.user.role,
      reason,
      changed_fields: [],
      snapshot: extractSnapshotFromDBRow(existing),
    });

  if (revError) {
    return { status: 500, body: { error: mapSchemaError(revError.message) } };
  }

  return { status: 200, body: { restored: true, id, report: updatedData } };
}

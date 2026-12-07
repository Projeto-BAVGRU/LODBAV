import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AbsenceItem,
  AbsenceReasonType,
  FleetItem,
  JetLeakItem,
  TriStateFlag,
  WorkPermitItem,
} from '../types/report';

export interface ServerEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export interface ParsedReportPayload {
  periodo: string;
  data_turno: string;
  supervisao: string;
  editor_lt: string;
  editor: string;
  ausencia: TriStateFlag;
  ausencias: AbsenceItem[];
  teve_pts: TriStateFlag;
  pts_lista: WorkPermitItem[];
  vazamento_jet: TriStateFlag;
  vazamentos_lista: JetLeakItem[];
  frotas_fora_servico: FleetItem[];
  frotas_hibernacao: FleetItem[];
  frotas_liberadas: FleetItem[];
  observacoes_extra: string;
  updated_at: string;
}

export interface ApiResult {
  status: number;
  body: Record<string, unknown>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_ABSENCE_REASONS = new Set<AbsenceReasonType>([
  'atestado',
  'sem_justificativa',
  'saida_turno',
]);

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

function getSupabaseAdminResult(
  env: ServerEnv
): { client: SupabaseClient } | { errorResult: ApiResult } {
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

function mapSchemaError(message: string): string {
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
    lower.includes('schema cache')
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

export function parseReportPayload(body: unknown): ParsedReportPayload | null {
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
  };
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

export async function handleListReports(env: ServerEnv): Promise<ApiResult> {
  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) return admin.errorResult;

  const { data, error } = await admin.client
    .from('shift_reports')
    .select('*')
    .order('data_turno', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return { status: 500, body: { error: mapSchemaError(error.message) } };
  }

  return { status: 200, body: { reports: data ?? [] } };
}

export async function handleCreateReport(
  env: ServerEnv,
  rawBody: unknown
): Promise<ApiResult> {
  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) return admin.errorResult;

  const payload = parseReportPayload(rawBody);
  if (!payload) {
    return { status: 400, body: { error: 'Dados do relatório inválidos.' } };
  }

  const { data, error } = await admin.client
    .from('shift_reports')
    .insert(payload)
    .select()
    .single();

  if (error) {
    return { status: 500, body: { error: mapSchemaError(error.message) } };
  }

  return { status: 201, body: { report: data } };
}

export async function handleUpdateReport(
  env: ServerEnv,
  id: string,
  rawBody: unknown
): Promise<ApiResult> {
  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) return admin.errorResult;

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID de relatório inválido.' } };
  }

  const payload = parseReportPayload(rawBody);
  if (!payload) {
    return { status: 400, body: { error: 'Dados do relatório inválidos.' } };
  }

  const { data, error } = await admin.client
    .from('shift_reports')
    .update(payload)
    .eq('id', id)
    .select()
    .maybeSingle();

  if (error) {
    return { status: 500, body: { error: mapSchemaError(error.message) } };
  }

  if (!data) {
    return { status: 404, body: { error: 'Relatório não encontrado.' } };
  }

  return { status: 200, body: { report: data } };
}

export async function handleDeleteReport(
  env: ServerEnv,
  id: string
): Promise<ApiResult> {
  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) return admin.errorResult;

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID de relatório inválido.' } };
  }

  const { data, error } = await admin.client
    .from('shift_reports')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error) {
    return { status: 500, body: { error: mapSchemaError(error.message) } };
  }

  if (!data) {
    return { status: 404, body: { error: 'Relatório não encontrado.' } };
  }

  return { status: 200, body: { deleted: true, id: data.id } };
}

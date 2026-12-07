import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthUser,
  BatchImportResult,
  CatalogBundle,
  CatalogCollaborator,
  CatalogEntityKey,
  CatalogFleet,
  CatalogIsland,
  CatalogMember,
  MemberRole,
  PublicLoginMember,
} from '../types/report';
import {
  cleanEnvValue,
  getKeyFormat,
  getSupabaseAdminResult,
  mapSchemaError,
  resolveServerSupabaseKey,
  type ApiResult,
  type ServerEnv,
} from './reportsApi';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PIN_REGEX = /^\d{4}$/;
const PBKDF2_ITERATIONS = 100_000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutos
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMPORT_ROWS = 500;

const VALID_ENTITIES = new Set<CatalogEntityKey>([
  'supervisors',
  'lts',
  'collaborators',
  'fleets',
  'islands',
]);

// ============================================================================
// Criptografia (WebCrypto PBKDF2-SHA256 + SHA-256 compatível com Node e Workers)
// ============================================================================

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

async function derivePinHashBytes(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const saltBuffer = new Uint8Array(salt);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

async function hashPin(pin: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const derived = await derivePinHashBytes(pin, salt);
  return `pbkdf2_v1$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

async function verifyPin(pin: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2_v1') return false;
  const salt = hexToBytes(parts[1]);
  const expected = hexToBytes(parts[2]);
  if (!salt || !expected) return false;
  const derived = await derivePinHashBytes(pin, salt);
  return timingSafeEqualBytes(derived, expected);
}

function generateSessionToken(): string {
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  return bytesToBase64Url(raw);
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.trim().match(/^Bearer\s+([A-Za-z0-9_-]{20,256})$/);
  return match ? match[1] : null;
}

// ============================================================================
// Sanitização e Normalização
// ============================================================================

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string' && typeof val !== 'number') return '';
  let str = String(val)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Remove prefixos de fórmula (CSV/Excel formula injection)
  while (/^[=+\-@]/.test(str)) {
    str = str.slice(1).trim();
  }
  return str.slice(0, maxLen);
}

function sanitizeAvatarUrl(val: unknown, supabaseUrl: string): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) return null;
  // Bloqueia data:, javascript:, etc.
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    const allowedOrigin = new URL(supabaseUrl).origin;
    if (parsed.origin !== allowedOrigin) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeKey(val: string): string {
  return val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function parseFleetParts(rawCode: string, explicitPrefix?: string, explicitNumber?: string): {
  codigo: string;
  prefixo: string;
  numero: string;
} {
  const cleaned = sanitizeText(rawCode, 32).toUpperCase().replace(/\s+/g, '-');
  const explicitPref = sanitizeText(explicitPrefix ?? '', 12).toUpperCase();
  const explicitNum = sanitizeText(explicitNumber ?? '', 16).replace(/[^0-9A-Z]/gi, '').toUpperCase();

  let codigo = cleaned;
  if (!codigo && explicitPref && explicitNum) {
    codigo = `${explicitPref}-${explicitNum}`;
  } else if (!codigo && explicitNum) {
    codigo = explicitNum;
  }

  const hyphenMatch = codigo.match(/^([A-Z]{2,6})-?(\d+[A-Z]?)$/);
  if (hyphenMatch) {
    const prefixo = explicitPref || hyphenMatch[1];
    const numero = explicitNum || hyphenMatch[2];
    return {
      codigo: `${prefixo}-${numero}`,
      prefixo,
      numero,
    };
  }

  const digits = codigo.replace(/\D/g, '');
  const letters = codigo.replace(/[^A-Z]/g, '');
  return {
    codigo,
    prefixo: explicitPref || letters.slice(0, 6),
    numero: explicitNum || digits.slice(0, 12),
  };
}

function normalizeIslandNumber(raw: string): string {
  return sanitizeText(raw, 20).toUpperCase();
}

function compareIslandNatural(a: string, b: string): number {
  const numA = parseInt(a.replace(/\D/g, ''), 10);
  const numB = parseInt(b.replace(/\D/g, ''), 10);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

function detectImageType(
  bytes: Uint8Array
): { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

// ============================================================================
// Mappers DB -> API DTO
// ============================================================================

interface DBMemberRow {
  id: string;
  nome: string;
  role: MemberRole;
  avatar_url: string | null;
  ativo: boolean;
  pin_hash?: string;
  failed_attempts?: number;
  locked_until?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface DBCollaboratorRow {
  id: string;
  nome: string;
  funcao: string;
  avatar_url: string | null;
  ativo: boolean;
  created_at?: string;
  updated_at?: string;
}

interface DBFleetRow {
  id: string;
  codigo: string;
  prefixo: string;
  numero: string;
  categoria: string;
  ativo: boolean;
  created_at?: string;
  updated_at?: string;
}

interface DBIslandRow {
  id: string;
  numero: string;
  descricao: string;
  ativo: boolean;
  created_at?: string;
  updated_at?: string;
}

function mapMember(row: DBMemberRow): CatalogMember {
  return {
    id: row.id,
    nome: row.nome,
    role: row.role,
    avatarUrl: row.avatar_url ?? null,
    ativo: Boolean(row.ativo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAuthUser(row: DBMemberRow): AuthUser {
  return {
    id: row.id,
    nome: row.nome,
    role: row.role,
    avatarUrl: row.avatar_url ?? null,
  };
}

function mapCollaborator(row: DBCollaboratorRow): CatalogCollaborator {
  return {
    id: row.id,
    nome: row.nome,
    funcao: row.funcao || '',
    avatarUrl: row.avatar_url ?? null,
    ativo: Boolean(row.ativo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapFleet(row: DBFleetRow): CatalogFleet {
  return {
    id: row.id,
    codigo: row.codigo,
    prefixo: row.prefixo || '',
    numero: row.numero || '',
    categoria: row.categoria || '',
    ativo: Boolean(row.ativo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapIsland(row: DBIslandRow): CatalogIsland {
  return {
    id: row.id,
    numero: row.numero,
    descricao: row.descricao || '',
    ativo: Boolean(row.ativo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isDuplicateError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('duplicate key') || lower.includes('unique constraint');
}

// ============================================================================
// Verificação de Sessão (Bearer Token)
// ============================================================================

export async function requireAuthenticatedMember(
  env: ServerEnv,
  authHeader: string | undefined
): Promise<
  | { user: AuthUser; client: SupabaseClient; supabaseUrl: string; tokenHash: string }
  | { errorResult: ApiResult }
> {
  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) return admin;

  const token = extractBearerToken(authHeader);
  if (!token) {
    return {
      errorResult: {
        status: 401,
        body: { error: 'Sessão não autenticada. Faça login com seu nome e PIN.' },
      },
    };
  }

  const tokenHash = await sha256Hex(token);
  const { data: sessionRow, error: sessionErr } = await admin.client
    .from('member_sessions')
    .select('id, member_id, expires_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (sessionErr) {
    return {
      errorResult: {
        status: 500,
        body: { error: mapSchemaError(sessionErr.message) },
      },
    };
  }

  if (!sessionRow) {
    return {
      errorResult: {
        status: 401,
        body: { error: 'Sessão inválida ou encerrada. Faça login novamente.' },
      },
    };
  }

  const expiresAt = new Date(String(sessionRow.expires_at)).getTime();
  if (Number.isNaN(expiresAt) || expiresAt <= Date.now()) {
    await admin.client.from('member_sessions').delete().eq('id', sessionRow.id);
    return {
      errorResult: {
        status: 401,
        body: { error: 'Sua sessão expirou. Informe seu PIN para continuar.' },
      },
    };
  }

  const { data: memberRow, error: memberErr } = await admin.client
    .from('catalog_members')
    .select('id, nome, role, avatar_url, ativo')
    .eq('id', sessionRow.member_id)
    .maybeSingle();

  if (memberErr) {
    return {
      errorResult: {
        status: 500,
        body: { error: mapSchemaError(memberErr.message) },
      },
    };
  }

  const member = memberRow as DBMemberRow | null;
  if (!member || !member.ativo) {
    await admin.client.from('member_sessions').delete().eq('id', sessionRow.id);
    return {
      errorResult: {
        status: 401,
        body: { error: 'Usuário inativo ou removido. Contate a Supervisão.' },
      },
    };
  }

  return {
    user: mapAuthUser(member),
    client: admin.client,
    supabaseUrl: admin.url,
    tokenHash,
  };
}

async function createSessionForMember(
  client: SupabaseClient,
  memberId: string
): Promise<{ token: string } | { error: string }> {
  // Limpa sessões vencidas oportunisticamente
  await client
    .from('member_sessions')
    .delete()
    .lt('expires_at', new Date().toISOString());

  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  const { error } = await client.from('member_sessions').insert({
    member_id: memberId,
    token_hash: tokenHash,
    expires_at: expiresAt,
  });

  if (error) {
    return { error: mapSchemaError(error.message) };
  }

  return { token };
}

// ============================================================================
// Endpoints Públicos e de Autenticação (/api/auth/*)
// ============================================================================

export async function handleAuthStatus(env: ServerEnv): Promise<ApiResult> {
  const url = cleanEnvValue(env.SUPABASE_URL);
  const serviceKey = resolveServerSupabaseKey(env);
  const keyFormat = getKeyFormat(serviceKey);

  if (!url || !serviceKey || keyFormat === 'sb_publishable') {
    return {
      status: 200,
      body: {
        configured: false,
        schemaReady: false,
        needsBootstrap: false,
        members: [],
      },
    };
  }

  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) {
    return {
      status: 200,
      body: {
        configured: false,
        schemaReady: false,
        needsBootstrap: false,
        members: [],
        error: String(admin.errorResult.body.error || ''),
      },
    };
  }

  const { data, error } = await admin.client
    .from('catalog_members')
    .select('id, nome, role, avatar_url, ativo')
    .eq('ativo', true)
    .order('role', { ascending: false }) // supervisor antes de lt
    .order('nome', { ascending: true });

  if (error) {
    return {
      status: 200,
      body: {
        configured: true,
        schemaReady: false,
        needsBootstrap: false,
        members: [],
        error: mapSchemaError(error.message),
      },
    };
  }

  const rows = (data ?? []) as DBMemberRow[];
  const members: PublicLoginMember[] = rows.map((r) => ({
    id: r.id,
    nome: r.nome,
    role: r.role,
    avatarUrl: r.avatar_url ?? null,
  }));

  const hasSupervisor = rows.some((r) => r.role === 'supervisor');

  return {
    status: 200,
    body: {
      configured: true,
      schemaReady: true,
      needsBootstrap: !hasSupervisor,
      members,
    },
  };
}

export async function handleAuthBootstrap(
  env: ServerEnv,
  rawBody: unknown
): Promise<ApiResult> {
  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) return admin.errorResult;

  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { error: 'Dados inválidos.' } };
  }

  const body = rawBody as Record<string, unknown>;
  const nome = sanitizeText(body.nome, 120);
  const pin = typeof body.pin === 'string' ? body.pin.trim() : '';

  if (nome.length < 2) {
    return {
      status: 400,
      body: { error: 'Informe o nome completo do primeiro Supervisor.' },
    };
  }
  if (!PIN_REGEX.test(pin)) {
    return {
      status: 400,
      body: { error: 'O PIN deve conter exatamente 4 dígitos numéricos.' },
    };
  }

  // Verifica atomicamente se já existe algum Supervisor ativo
  const { count, error: countErr } = await admin.client
    .from('catalog_members')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'supervisor')
    .eq('ativo', true);

  if (countErr) {
    return { status: 500, body: { error: mapSchemaError(countErr.message) } };
  }

  if ((count ?? 0) > 0) {
    return {
      status: 409,
      body: {
        error:
          'O primeiro acesso já foi configurado. Entre com seu nome e PIN na tela de login.',
      },
    };
  }

  const pinHash = await hashPin(pin);
  const { data: created, error: insertErr } = await admin.client
    .from('catalog_members')
    .insert({
      nome,
      role: 'supervisor',
      avatar_url: null,
      pin_hash: pinHash,
      ativo: true,
    })
    .select('id, nome, role, avatar_url, ativo')
    .single();

  if (insertErr) {
    if (isDuplicateError(insertErr.message)) {
      return {
        status: 409,
        body: { error: 'Já existe um membro cadastrado com este nome.' },
      };
    }
    return { status: 500, body: { error: mapSchemaError(insertErr.message) } };
  }

  const member = created as DBMemberRow;
  const session = await createSessionForMember(admin.client, member.id);
  if ('error' in session) {
    return { status: 500, body: { error: session.error } };
  }

  return {
    status: 201,
    body: {
      token: session.token,
      user: mapAuthUser(member),
    },
  };
}

export async function handleAuthLogin(
  env: ServerEnv,
  rawBody: unknown
): Promise<ApiResult> {
  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) return admin.errorResult;

  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { error: 'Informe nome e PIN de 4 dígitos.' } };
  }

  const body = rawBody as Record<string, unknown>;
  const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : '';
  const nomeInput = sanitizeText(body.nome, 120);
  const pin = typeof body.pin === 'string' ? body.pin.trim() : '';

  if ((!memberId && !nomeInput) || !PIN_REGEX.test(pin)) {
    return {
      status: 400,
      body: { error: 'Selecione ou digite seu nome e informe o PIN de 4 dígitos.' },
    };
  }

  let member: DBMemberRow | null = null;

  if (memberId && UUID_REGEX.test(memberId)) {
    const { data, error } = await admin.client
      .from('catalog_members')
      .select('id, nome, role, avatar_url, ativo, pin_hash, failed_attempts, locked_until')
      .eq('id', memberId)
      .eq('ativo', true)
      .maybeSingle();

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    member = (data as DBMemberRow | null) ?? null;
  } else if (nomeInput) {
    const { data, error } = await admin.client
      .from('catalog_members')
      .select('id, nome, role, avatar_url, ativo, pin_hash, failed_attempts, locked_until')
      .eq('ativo', true);

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    const target = normalizeKey(nomeInput);
    const list = (data ?? []) as DBMemberRow[];
    member = list.find((m) => normalizeKey(m.nome) === target) ?? null;
  }

  if (!member || !member.pin_hash) {
    return { status: 401, body: { error: 'Nome ou PIN incorreto.' } };
  }

  if (member.locked_until) {
    const lockUntilMs = new Date(member.locked_until).getTime();
    if (!Number.isNaN(lockUntilMs) && lockUntilMs > Date.now()) {
      const remainingMin = Math.max(1, Math.ceil((lockUntilMs - Date.now()) / 60_000));
      return {
        status: 429,
        body: {
          error: `Muitas tentativas incorretas. Aguarde ${remainingMin} ${remainingMin === 1 ? 'minuto' : 'minutos'} para tentar novamente.`,
        },
      };
    }
  }

  const ok = await verifyPin(pin, member.pin_hash);
  if (!ok) {
    const nextAttempts = (member.failed_attempts ?? 0) + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
    const lockUntil = shouldLock
      ? new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString()
      : null;

    await admin.client
      .from('catalog_members')
      .update({
        failed_attempts: shouldLock ? 0 : nextAttempts,
        locked_until: lockUntil,
      })
      .eq('id', member.id);

    if (shouldLock) {
      return {
        status: 429,
        body: {
          error:
            'Acesso temporariamente bloqueado por 5 minutos após 5 tentativas incorretas.',
        },
      };
    }

    return { status: 401, body: { error: 'Nome ou PIN incorreto.' } };
  }

  // Sucesso: zera tentativas e emite sessão
  await admin.client
    .from('catalog_members')
    .update({ failed_attempts: 0, locked_until: null })
    .eq('id', member.id);

  const session = await createSessionForMember(admin.client, member.id);
  if ('error' in session) {
    return { status: 500, body: { error: session.error } };
  }

  return {
    status: 200,
    body: {
      token: session.token,
      user: mapAuthUser(member),
    },
  };
}

export async function handleAuthMe(
  env: ServerEnv,
  authHeader: string | undefined
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;
  return { status: 200, body: { user: auth.user } };
}

export async function handleAuthLogout(
  env: ServerEnv,
  authHeader: string | undefined
): Promise<ApiResult> {
  const admin = getSupabaseAdminResult(env);
  if ('errorResult' in admin) return admin.errorResult;

  const token = extractBearerToken(authHeader);
  if (token) {
    const tokenHash = await sha256Hex(token);
    await admin.client.from('member_sessions').delete().eq('token_hash', tokenHash);
  }

  return { status: 200, body: { ok: true } };
}

export async function handleChangeOwnPin(
  env: ServerEnv,
  authHeader: string | undefined,
  rawBody: unknown
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { error: 'Dados inválidos.' } };
  }

  const body = rawBody as Record<string, unknown>;
  const currentPin = typeof body.currentPin === 'string' ? body.currentPin.trim() : '';
  const newPin = typeof body.newPin === 'string' ? body.newPin.trim() : '';

  if (!PIN_REGEX.test(currentPin) || !PIN_REGEX.test(newPin)) {
    return {
      status: 400,
      body: { error: 'Informe o PIN atual e o novo PIN com exatamente 4 dígitos.' },
    };
  }

  if (currentPin === newPin) {
    return {
      status: 400,
      body: { error: 'O novo PIN deve ser diferente do PIN atual.' },
    };
  }

  const { data: row, error } = await auth.client
    .from('catalog_members')
    .select('pin_hash')
    .eq('id', auth.user.id)
    .single();

  if (error || !row?.pin_hash) {
    return { status: 500, body: { error: 'Não foi possível validar o PIN atual.' } };
  }

  const valid = await verifyPin(currentPin, String(row.pin_hash));
  if (!valid) {
    return { status: 401, body: { error: 'PIN atual incorreto.' } };
  }

  const nextHash = await hashPin(newPin);
  const { error: updateErr } = await auth.client
    .from('catalog_members')
    .update({ pin_hash: nextHash, failed_attempts: 0, locked_until: null })
    .eq('id', auth.user.id);

  if (updateErr) {
    return { status: 500, body: { error: mapSchemaError(updateErr.message) } };
  }

  return { status: 200, body: { ok: true } };
}

// ============================================================================
// Catálogos Unificados e CRUD com RBAC (/api/catalog/*)
// ============================================================================

export function parseCatalogEntity(raw: string): CatalogEntityKey | null {
  const normalized = raw.trim().toLowerCase() as CatalogEntityKey;
  return VALID_ENTITIES.has(normalized) ? normalized : null;
}

function canMutateEntity(role: MemberRole, entity: CatalogEntityKey): boolean {
  if (entity === 'supervisors' || entity === 'lts') {
    return role === 'supervisor';
  }
  return role === 'supervisor' || role === 'lt';
}

export async function handleGetCatalogBundle(
  env: ServerEnv,
  authHeader: string | undefined
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  const [membersRes, collaboratorsRes, fleetsRes, islandsRes] = await Promise.all([
    auth.client
      .from('catalog_members')
      .select('id, nome, role, avatar_url, ativo')
      .eq('ativo', true)
      .order('nome', { ascending: true }),
    auth.client
      .from('catalog_collaborators')
      .select('id, nome, funcao, avatar_url, ativo')
      .eq('ativo', true)
      .order('nome', { ascending: true }),
    auth.client
      .from('catalog_fleets')
      .select('id, codigo, prefixo, numero, categoria, ativo')
      .eq('ativo', true)
      .order('codigo', { ascending: true }),
    auth.client
      .from('catalog_islands')
      .select('id, numero, descricao, ativo')
      .eq('ativo', true)
      .order('numero', { ascending: true }),
  ]);

  const firstErr =
    membersRes.error || collaboratorsRes.error || fleetsRes.error || islandsRes.error;
  if (firstErr) {
    return { status: 500, body: { error: mapSchemaError(firstErr.message) } };
  }

  const allMembers = ((membersRes.data ?? []) as DBMemberRow[]).map(mapMember);
  const islands = ((islandsRes.data ?? []) as DBIslandRow[])
    .map(mapIsland)
    .sort((a, b) => compareIslandNatural(a.numero, b.numero));

  const bundle: CatalogBundle = {
    supervisors: allMembers.filter((m) => m.role === 'supervisor'),
    lts: allMembers.filter((m) => m.role === 'lt'),
    collaborators: ((collaboratorsRes.data ?? []) as DBCollaboratorRow[]).map(
      mapCollaborator
    ),
    fleets: ((fleetsRes.data ?? []) as DBFleetRow[]).map(mapFleet),
    islands,
  };

  return { status: 200, body: { catalog: bundle } };
}

export async function handleListCatalogEntity(
  env: ServerEnv,
  authHeader: string | undefined,
  entity: CatalogEntityKey
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (entity === 'supervisors' || entity === 'lts') {
    const roleFilter: MemberRole = entity === 'supervisors' ? 'supervisor' : 'lt';
    const { data, error } = await auth.client
      .from('catalog_members')
      .select('id, nome, role, avatar_url, ativo, created_at, updated_at')
      .eq('role', roleFilter)
      .order('ativo', { ascending: false })
      .order('nome', { ascending: true });

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    return {
      status: 200,
      body: { items: ((data ?? []) as DBMemberRow[]).map(mapMember) },
    };
  }

  if (entity === 'collaborators') {
    const { data, error } = await auth.client
      .from('catalog_collaborators')
      .select('id, nome, funcao, avatar_url, ativo, created_at, updated_at')
      .order('ativo', { ascending: false })
      .order('nome', { ascending: true });

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    return {
      status: 200,
      body: { items: ((data ?? []) as DBCollaboratorRow[]).map(mapCollaborator) },
    };
  }

  if (entity === 'fleets') {
    const { data, error } = await auth.client
      .from('catalog_fleets')
      .select('id, codigo, prefixo, numero, categoria, ativo, created_at, updated_at')
      .order('ativo', { ascending: false })
      .order('codigo', { ascending: true });

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    return {
      status: 200,
      body: { items: ((data ?? []) as DBFleetRow[]).map(mapFleet) },
    };
  }

  const { data, error } = await auth.client
    .from('catalog_islands')
    .select('id, numero, descricao, ativo, created_at, updated_at')
    .order('ativo', { ascending: false })
    .order('numero', { ascending: true });

  if (error) {
    return { status: 500, body: { error: mapSchemaError(error.message) } };
  }
  const items = ((data ?? []) as DBIslandRow[])
    .map(mapIsland)
    .sort((a, b) => {
      if (a.ativo !== b.ativo) return a.ativo ? -1 : 1;
      return compareIslandNatural(a.numero, b.numero);
    });
  return { status: 200, body: { items } };
}

export async function handleCreateCatalogEntity(
  env: ServerEnv,
  authHeader: string | undefined,
  entity: CatalogEntityKey,
  rawBody: unknown
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (!canMutateEntity(auth.user.role, entity)) {
    return {
      status: 403,
      body: {
        error: 'Apenas Supervisores podem gerenciar acessos de Supervisores e LT\'s.',
      },
    };
  }

  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { error: 'Dados inválidos.' } };
  }
  const body = rawBody as Record<string, unknown>;
  const ativo = body.ativo === undefined ? true : Boolean(body.ativo);

  if (entity === 'supervisors' || entity === 'lts') {
    const nome = sanitizeText(body.nome, 120);
    const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
    const avatarUrl = sanitizeAvatarUrl(body.avatarUrl, auth.supabaseUrl);

    if (nome.length < 2) {
      return { status: 400, body: { error: 'Informe um nome válido.' } };
    }
    if (!PIN_REGEX.test(pin)) {
      return {
        status: 400,
        body: { error: 'Defina um PIN inicial de exatamente 4 dígitos numéricos.' },
      };
    }

    const pinHash = await hashPin(pin);
    const role: MemberRole = entity === 'supervisors' ? 'supervisor' : 'lt';
    const { data, error } = await auth.client
      .from('catalog_members')
      .insert({
        nome,
        role,
        avatar_url: avatarUrl,
        pin_hash: pinHash,
        ativo,
      })
      .select('id, nome, role, avatar_url, ativo, created_at, updated_at')
      .single();

    if (error) {
      if (isDuplicateError(error.message)) {
        return {
          status: 409,
          body: { error: `Já existe um cadastro de acesso com o nome "${nome}".` },
        };
      }
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    return { status: 201, body: { item: mapMember(data as DBMemberRow) } };
  }

  if (entity === 'collaborators') {
    const nome = sanitizeText(body.nome, 120);
    const funcao = sanitizeText(body.funcao ?? '', 80);
    const avatarUrl = sanitizeAvatarUrl(body.avatarUrl, auth.supabaseUrl);
    if (nome.length < 2) {
      return { status: 400, body: { error: 'Informe o nome do colaborador.' } };
    }
    const { data, error } = await auth.client
      .from('catalog_collaborators')
      .insert({ nome, funcao, avatar_url: avatarUrl, ativo })
      .select('id, nome, funcao, avatar_url, ativo, created_at, updated_at')
      .single();

    if (error) {
      if (isDuplicateError(error.message)) {
        return {
          status: 409,
          body: { error: `Colaborador "${nome}" já está cadastrado.` },
        };
      }
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    return {
      status: 201,
      body: { item: mapCollaborator(data as DBCollaboratorRow) },
    };
  }

  if (entity === 'fleets') {
    const parts = parseFleetParts(
      String(body.codigo ?? ''),
      typeof body.prefixo === 'string' ? body.prefixo : undefined,
      typeof body.numero === 'string' ? body.numero : undefined
    );
    const categoria = sanitizeText(body.categoria ?? '', 60);
    if (!parts.codigo) {
      return { status: 400, body: { error: 'Informe o código da frota (ex.: SRV-2125).' } };
    }
    const { data, error } = await auth.client
      .from('catalog_fleets')
      .insert({
        codigo: parts.codigo,
        prefixo: parts.prefixo,
        numero: parts.numero,
        categoria,
        ativo,
      })
      .select('id, codigo, prefixo, numero, categoria, ativo, created_at, updated_at')
      .single();

    if (error) {
      if (isDuplicateError(error.message)) {
        return {
          status: 409,
          body: { error: `Frota "${parts.codigo}" já está cadastrada.` },
        };
      }
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    return { status: 201, body: { item: mapFleet(data as DBFleetRow) } };
  }

  // islands
  const numero = normalizeIslandNumber(String(body.numero ?? ''));
  const descricao = sanitizeText(body.descricao ?? '', 120);
  if (!numero) {
    return { status: 400, body: { error: 'Informe o número da ilha (ex.: 01).' } };
  }
  const { data, error } = await auth.client
    .from('catalog_islands')
    .insert({ numero, descricao, ativo })
    .select('id, numero, descricao, ativo, created_at, updated_at')
    .single();

  if (error) {
    if (isDuplicateError(error.message)) {
      return {
        status: 409,
        body: { error: `Ilha "${numero}" já está cadastrada.` },
      };
    }
    return { status: 500, body: { error: mapSchemaError(error.message) } };
  }
  return { status: 201, body: { item: mapIsland(data as DBIslandRow) } };
}

export async function handleUpdateCatalogEntity(
  env: ServerEnv,
  authHeader: string | undefined,
  entity: CatalogEntityKey,
  id: string,
  rawBody: unknown
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (!canMutateEntity(auth.user.role, entity)) {
    return {
      status: 403,
      body: {
        error: 'Apenas Supervisores podem editar cadastros de Supervisores e LT\'s.',
      },
    };
  }

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID inválido.' } };
  }
  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { error: 'Dados inválidos.' } };
  }
  const body = rawBody as Record<string, unknown>;

  if (entity === 'supervisors' || entity === 'lts') {
    const roleFilter: MemberRole = entity === 'supervisors' ? 'supervisor' : 'lt';
    const updateData: Record<string, unknown> = {};

    if (body.nome !== undefined) {
      const nome = sanitizeText(body.nome, 120);
      if (nome.length < 2) {
        return { status: 400, body: { error: 'Informe um nome válido.' } };
      }
      updateData.nome = nome;
    }

    if (body.avatarUrl !== undefined) {
      updateData.avatar_url = sanitizeAvatarUrl(body.avatarUrl, auth.supabaseUrl);
    }

    if (body.ativo !== undefined) {
      const nextAtivo = Boolean(body.ativo);
      if (entity === 'supervisors' && !nextAtivo) {
        const { count } = await auth.client
          .from('catalog_members')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'supervisor')
          .eq('ativo', true)
          .neq('id', id);

        if ((count ?? 0) === 0) {
          return {
            status: 400,
            body: {
              error: 'É necessário manter ao menos um Supervisor ativo no sistema.',
            },
          };
        }
      }
      updateData.ativo = nextAtivo;
    }

    let pinWasReset = false;
    if (typeof body.pin === 'string' && body.pin.trim() !== '') {
      const pin = body.pin.trim();
      if (!PIN_REGEX.test(pin)) {
        return {
          status: 400,
          body: { error: 'O novo PIN deve conter exatamente 4 dígitos numéricos.' },
        };
      }
      updateData.pin_hash = await hashPin(pin);
      updateData.failed_attempts = 0;
      updateData.locked_until = null;
      pinWasReset = true;
    }

    if (Object.keys(updateData).length === 0) {
      return { status: 400, body: { error: 'Nenhuma alteração informada.' } };
    }

    const { data, error } = await auth.client
      .from('catalog_members')
      .update(updateData)
      .eq('id', id)
      .eq('role', roleFilter)
      .select('id, nome, role, avatar_url, ativo, created_at, updated_at')
      .maybeSingle();

    if (error) {
      if (isDuplicateError(error.message)) {
        return {
          status: 409,
          body: { error: 'Já existe outro membro cadastrado com este nome.' },
        };
      }
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    if (!data) {
      return { status: 404, body: { error: 'Registro não encontrado.' } };
    }

    // Revoga sessões se inativado ou se PIN foi redefinido para outro usuário
    if (updateData.ativo === false || (pinWasReset && id !== auth.user.id)) {
      await auth.client.from('member_sessions').delete().eq('member_id', id);
    }

    return { status: 200, body: { item: mapMember(data as DBMemberRow) } };
  }

  if (entity === 'collaborators') {
    const updateData: Record<string, unknown> = {};
    if (body.nome !== undefined) {
      const nome = sanitizeText(body.nome, 120);
      if (nome.length < 2) {
        return { status: 400, body: { error: 'Informe um nome válido.' } };
      }
      updateData.nome = nome;
    }
    if (body.funcao !== undefined) {
      updateData.funcao = sanitizeText(body.funcao, 80);
    }
    if (body.avatarUrl !== undefined) {
      updateData.avatar_url = sanitizeAvatarUrl(body.avatarUrl, auth.supabaseUrl);
    }
    if (body.ativo !== undefined) {
      updateData.ativo = Boolean(body.ativo);
    }

    const { data, error } = await auth.client
      .from('catalog_collaborators')
      .update(updateData)
      .eq('id', id)
      .select('id, nome, funcao, avatar_url, ativo, created_at, updated_at')
      .maybeSingle();

    if (error) {
      if (isDuplicateError(error.message)) {
        return {
          status: 409,
          body: { error: 'Já existe um colaborador cadastrado com este nome.' },
        };
      }
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    if (!data) {
      return { status: 404, body: { error: 'Colaborador não encontrado.' } };
    }
    return {
      status: 200,
      body: { item: mapCollaborator(data as DBCollaboratorRow) },
    };
  }

  if (entity === 'fleets') {
    const updateData: Record<string, unknown> = {};
    if (
      body.codigo !== undefined ||
      body.prefixo !== undefined ||
      body.numero !== undefined
    ) {
      const parts = parseFleetParts(
        String(body.codigo ?? ''),
        typeof body.prefixo === 'string' ? body.prefixo : undefined,
        typeof body.numero === 'string' ? body.numero : undefined
      );
      if (!parts.codigo) {
        return { status: 400, body: { error: 'Informe um código de frota válido.' } };
      }
      updateData.codigo = parts.codigo;
      updateData.prefixo = parts.prefixo;
      updateData.numero = parts.numero;
    }
    if (body.categoria !== undefined) {
      updateData.categoria = sanitizeText(body.categoria, 60);
    }
    if (body.ativo !== undefined) {
      updateData.ativo = Boolean(body.ativo);
    }

    const { data, error } = await auth.client
      .from('catalog_fleets')
      .update(updateData)
      .eq('id', id)
      .select('id, codigo, prefixo, numero, categoria, ativo, created_at, updated_at')
      .maybeSingle();

    if (error) {
      if (isDuplicateError(error.message)) {
        return {
          status: 409,
          body: { error: 'Já existe uma frota cadastrada com este código.' },
        };
      }
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    if (!data) {
      return { status: 404, body: { error: 'Frota não encontrada.' } };
    }
    return { status: 200, body: { item: mapFleet(data as DBFleetRow) } };
  }

  // islands
  const updateData: Record<string, unknown> = {};
  if (body.numero !== undefined) {
    const numero = normalizeIslandNumber(String(body.numero));
    if (!numero) {
      return { status: 400, body: { error: 'Informe um número de ilha válido.' } };
    }
    updateData.numero = numero;
  }
  if (body.descricao !== undefined) {
    updateData.descricao = sanitizeText(body.descricao, 120);
  }
  if (body.ativo !== undefined) {
    updateData.ativo = Boolean(body.ativo);
  }

  const { data, error } = await auth.client
    .from('catalog_islands')
    .update(updateData)
    .eq('id', id)
    .select('id, numero, descricao, ativo, created_at, updated_at')
    .maybeSingle();

  if (error) {
    if (isDuplicateError(error.message)) {
      return {
        status: 409,
        body: { error: 'Já existe uma ilha cadastrada com este número.' },
      };
    }
    return { status: 500, body: { error: mapSchemaError(error.message) } };
  }
  if (!data) {
    return { status: 404, body: { error: 'Ilha não encontrada.' } };
  }
  return { status: 200, body: { item: mapIsland(data as DBIslandRow) } };
}

export async function handleDeleteCatalogEntity(
  env: ServerEnv,
  authHeader: string | undefined,
  entity: CatalogEntityKey,
  id: string
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (!canMutateEntity(auth.user.role, entity)) {
    return {
      status: 403,
      body: {
        error: 'Apenas Supervisores podem excluir cadastros de Supervisores e LT\'s.',
      },
    };
  }

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID inválido.' } };
  }

  if (entity === 'supervisors' || entity === 'lts') {
    if (id === auth.user.id) {
      return {
        status: 400,
        body: { error: 'Você não pode excluir o seu próprio cadastro enquanto está logado.' },
      };
    }
    if (entity === 'supervisors') {
      const { count } = await auth.client
        .from('catalog_members')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'supervisor')
        .eq('ativo', true)
        .neq('id', id);

      if ((count ?? 0) === 0) {
        return {
          status: 400,
          body: { error: 'É necessário manter ao menos um Supervisor ativo.' },
        };
      }
    }
    const roleFilter: MemberRole = entity === 'supervisors' ? 'supervisor' : 'lt';
    const { data, error } = await auth.client
      .from('catalog_members')
      .delete()
      .eq('id', id)
      .eq('role', roleFilter)
      .select('id')
      .maybeSingle();

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    if (!data) {
      return { status: 404, body: { error: 'Registro não encontrado.' } };
    }
    return { status: 200, body: { deleted: true, id: data.id } };
  }

  const table =
    entity === 'collaborators'
      ? 'catalog_collaborators'
      : entity === 'fleets'
        ? 'catalog_fleets'
        : 'catalog_islands';

  const { data, error } = await auth.client
    .from(table)
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error) {
    return { status: 500, body: { error: mapSchemaError(error.message) } };
  }
  if (!data) {
    return { status: 404, body: { error: 'Registro não encontrado.' } };
  }
  return { status: 200, body: { deleted: true, id: data.id } };
}

// ============================================================================
// Importação em Lote (Planilha / CSV)
// ============================================================================

export async function handleImportCatalogEntity(
  env: ServerEnv,
  authHeader: string | undefined,
  entity: CatalogEntityKey,
  rawBody: unknown
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (!canMutateEntity(auth.user.role, entity)) {
    return {
      status: 403,
      body: {
        error: 'Apenas Supervisores podem importar cadastros de Supervisores e LT\'s.',
      },
    };
  }

  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { error: 'Lote inválido.' } };
  }

  const rows = (rawBody as { rows?: unknown }).rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    return { status: 400, body: { error: 'Nenhuma linha válida para importar.' } };
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return {
      status: 400,
      body: { error: `Limite máximo de ${MAX_IMPORT_ROWS} registros por importação.` },
    };
  }

  const summary: BatchImportResult = {
    created: 0,
    updated: 0,
    skipped: 0,
    errors: [],
  };

  if (entity === 'supervisors' || entity === 'lts') {
    const role: MemberRole = entity === 'supervisors' ? 'supervisor' : 'lt';
    const { data: existingRows, error: fetchErr } = await auth.client
      .from('catalog_members')
      .select('id, nome, role');
    if (fetchErr) {
      return { status: 500, body: { error: mapSchemaError(fetchErr.message) } };
    }

    const existingMap = new Map<string, { id: string; role: MemberRole }>();
    for (const r of (existingRows ?? []) as { id: string; nome: string; role: MemberRole }[]) {
      existingMap.set(normalizeKey(r.nome), { id: r.id, role: r.role });
    }

    const seenInBatch = new Set<string>();
    for (let idx = 0; idx < rows.length; idx++) {
      const rowNum = idx + 1;
      const rec = rows[idx] as Record<string, unknown>;
      const nome = sanitizeText(rec?.nome, 120);
      const pinRaw = typeof rec?.pin === 'string' || typeof rec?.pin === 'number'
        ? String(rec.pin).replace(/\D/g, '')
        : '';
      const ativo = rec?.ativo === undefined ? true : Boolean(rec.ativo);

      if (nome.length < 2) {
        summary.skipped++;
        summary.errors.push({ row: rowNum, reason: 'Nome ausente ou muito curto.' });
        continue;
      }

      const key = normalizeKey(nome);
      if (seenInBatch.has(key)) {
        summary.skipped++;
        continue;
      }
      seenInBatch.add(key);

      const existing = existingMap.get(key);
      if (existing) {
        if (existing.role !== role) {
          summary.skipped++;
          summary.errors.push({
            row: rowNum,
            reason: `"${nome}" já existe em outro perfil de acesso.`,
          });
          continue;
        }
        const updateData: Record<string, unknown> = { nome, ativo };
        if (pinRaw) {
          if (!PIN_REGEX.test(pinRaw)) {
            summary.skipped++;
            summary.errors.push({
              row: rowNum,
              reason: `PIN inválido para "${nome}" (use 4 dígitos).`,
            });
            continue;
          }
          updateData.pin_hash = await hashPin(pinRaw);
          updateData.failed_attempts = 0;
          updateData.locked_until = null;
        }
        const { error: updErr } = await auth.client
          .from('catalog_members')
          .update(updateData)
          .eq('id', existing.id);
        if (updErr) {
          summary.skipped++;
          summary.errors.push({ row: rowNum, reason: updErr.message });
        } else {
          summary.updated++;
        }
      } else {
        if (!PIN_REGEX.test(pinRaw)) {
          summary.skipped++;
          summary.errors.push({
            row: rowNum,
            reason: `Novo acesso "${nome}" exige um PIN de 4 dígitos.`,
          });
          continue;
        }
        const pinHash = await hashPin(pinRaw);
        const { data: inserted, error: insErr } = await auth.client
          .from('catalog_members')
          .insert({ nome, role, avatar_url: null, pin_hash: pinHash, ativo })
          .select('id')
          .single();
        if (insErr) {
          summary.skipped++;
          summary.errors.push({ row: rowNum, reason: insErr.message });
        } else {
          summary.created++;
          if (inserted?.id) {
            existingMap.set(key, { id: String(inserted.id), role });
          }
        }
      }
    }

    return { status: 200, body: { result: summary } };
  }

  if (entity === 'collaborators') {
    const { data: existingRows, error: fetchErr } = await auth.client
      .from('catalog_collaborators')
      .select('id, nome');
    if (fetchErr) {
      return { status: 500, body: { error: mapSchemaError(fetchErr.message) } };
    }
    const existingMap = new Map<string, string>();
    for (const r of (existingRows ?? []) as { id: string; nome: string }[]) {
      existingMap.set(normalizeKey(r.nome), r.id);
    }

    const toInsert: Record<string, unknown>[] = [];
    const seenInBatch = new Set<string>();

    for (let idx = 0; idx < rows.length; idx++) {
      const rowNum = idx + 1;
      const rec = rows[idx] as Record<string, unknown>;
      const nome = sanitizeText(rec?.nome, 120);
      const funcao = sanitizeText(rec?.funcao ?? '', 80);
      const ativo = rec?.ativo === undefined ? true : Boolean(rec.ativo);

      if (nome.length < 2) {
        summary.skipped++;
        summary.errors.push({ row: rowNum, reason: 'Nome ausente ou inválido.' });
        continue;
      }
      const key = normalizeKey(nome);
      if (seenInBatch.has(key)) {
        summary.skipped++;
        continue;
      }
      seenInBatch.add(key);

      const existingId = existingMap.get(key);
      if (existingId) {
        const { error: updErr } = await auth.client
          .from('catalog_collaborators')
          .update({ nome, ...(funcao ? { funcao } : {}), ativo })
          .eq('id', existingId);
        if (updErr) {
          summary.skipped++;
          summary.errors.push({ row: rowNum, reason: updErr.message });
        } else {
          summary.updated++;
        }
      } else {
        toInsert.push({ nome, funcao, avatar_url: null, ativo });
      }
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await auth.client
        .from('catalog_collaborators')
        .insert(toInsert);
      if (insErr) {
        return { status: 500, body: { error: mapSchemaError(insErr.message) } };
      }
      summary.created += toInsert.length;
    }
    return { status: 200, body: { result: summary } };
  }

  if (entity === 'fleets') {
    const { data: existingRows, error: fetchErr } = await auth.client
      .from('catalog_fleets')
      .select('id, codigo');
    if (fetchErr) {
      return { status: 500, body: { error: mapSchemaError(fetchErr.message) } };
    }
    const existingMap = new Map<string, string>();
    for (const r of (existingRows ?? []) as { id: string; codigo: string }[]) {
      existingMap.set(r.codigo.trim().toUpperCase(), r.id);
    }

    const toInsert: Record<string, unknown>[] = [];
    const seenInBatch = new Set<string>();

    for (let idx = 0; idx < rows.length; idx++) {
      const rowNum = idx + 1;
      const rec = rows[idx] as Record<string, unknown>;
      const parts = parseFleetParts(
        String(rec?.codigo ?? ''),
        typeof rec?.prefixo === 'string' ? rec.prefixo : undefined,
        typeof rec?.numero === 'string' || typeof rec?.numero === 'number'
          ? String(rec.numero)
          : undefined
      );
      const categoria = sanitizeText(rec?.categoria ?? '', 60);
      const ativo = rec?.ativo === undefined ? true : Boolean(rec.ativo);

      if (!parts.codigo) {
        summary.skipped++;
        summary.errors.push({ row: rowNum, reason: 'Código da frota ausente.' });
        continue;
      }
      const key = parts.codigo.toUpperCase();
      if (seenInBatch.has(key)) {
        summary.skipped++;
        continue;
      }
      seenInBatch.add(key);

      const existingId = existingMap.get(key);
      if (existingId) {
        const { error: updErr } = await auth.client
          .from('catalog_fleets')
          .update({
            codigo: parts.codigo,
            prefixo: parts.prefixo,
            numero: parts.numero,
            ...(categoria ? { categoria } : {}),
            ativo,
          })
          .eq('id', existingId);
        if (updErr) {
          summary.skipped++;
          summary.errors.push({ row: rowNum, reason: updErr.message });
        } else {
          summary.updated++;
        }
      } else {
        toInsert.push({
          codigo: parts.codigo,
          prefixo: parts.prefixo,
          numero: parts.numero,
          categoria,
          ativo,
        });
      }
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await auth.client
        .from('catalog_fleets')
        .insert(toInsert);
      if (insErr) {
        return { status: 500, body: { error: mapSchemaError(insErr.message) } };
      }
      summary.created += toInsert.length;
    }
    return { status: 200, body: { result: summary } };
  }

  // islands
  const { data: existingRows, error: fetchErr } = await auth.client
    .from('catalog_islands')
    .select('id, numero');
  if (fetchErr) {
    return { status: 500, body: { error: mapSchemaError(fetchErr.message) } };
  }
  const existingMap = new Map<string, string>();
  for (const r of (existingRows ?? []) as { id: string; numero: string }[]) {
    existingMap.set(r.numero.trim().toUpperCase(), r.id);
  }

  const toInsert: Record<string, unknown>[] = [];
  const seenInBatch = new Set<string>();

  for (let idx = 0; idx < rows.length; idx++) {
    const rowNum = idx + 1;
    const rec = rows[idx] as Record<string, unknown>;
    const numero = normalizeIslandNumber(String(rec?.numero ?? ''));
    const descricao = sanitizeText(rec?.descricao ?? '', 120);
    const ativo = rec?.ativo === undefined ? true : Boolean(rec.ativo);

    if (!numero) {
      summary.skipped++;
      summary.errors.push({ row: rowNum, reason: 'Número da ilha ausente.' });
      continue;
    }
    const key = numero.toUpperCase();
    if (seenInBatch.has(key)) {
      summary.skipped++;
      continue;
    }
    seenInBatch.add(key);

    const existingId = existingMap.get(key);
    if (existingId) {
      const { error: updErr } = await auth.client
        .from('catalog_islands')
        .update({ numero, ...(descricao ? { descricao } : {}), ativo })
        .eq('id', existingId);
      if (updErr) {
        summary.skipped++;
        summary.errors.push({ row: rowNum, reason: updErr.message });
      } else {
        summary.updated++;
      }
    } else {
      toInsert.push({ numero, descricao, ativo });
    }
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await auth.client
      .from('catalog_islands')
      .insert(toInsert);
    if (insErr) {
      return { status: 500, body: { error: mapSchemaError(insErr.message) } };
    }
    summary.created += toInsert.length;
  }
  return { status: 200, body: { result: summary } };
}

// ============================================================================
// Upload Seguro de Avatar (Magic Bytes + Supabase Storage)
// ============================================================================

export async function handleUploadCatalogAvatar(
  env: ServerEnv,
  authHeader: string | undefined,
  rawBytes: Uint8Array
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  if (!rawBytes || rawBytes.byteLength === 0) {
    return { status: 400, body: { error: 'Arquivo de imagem vazio.' } };
  }
  if (rawBytes.byteLength > MAX_AVATAR_BYTES) {
    return {
      status: 413,
      body: { error: 'A foto deve ter no máximo 2 MB.' },
    };
  }

  const detected = detectImageType(rawBytes);
  if (!detected) {
    return {
      status: 400,
      body: { error: 'Formato de imagem não suportado. Use JPEG, PNG ou WebP.' },
    };
  }

  const filePath = `members/${crypto.randomUUID()}.${detected.ext}`;
  const { error: uploadErr } = await auth.client.storage
    .from('avatars')
    .upload(filePath, rawBytes, {
      contentType: detected.mime,
      upsert: false,
      cacheControl: '31536000',
    });

  if (uploadErr) {
    return {
      status: 500,
      body: {
        error: `Falha ao enviar avatar para o Storage (${uploadErr.message}). Confirme se o bucket "avatars" foi criado via supabase/schema.sql.`,
      },
    };
  }

  const { data: publicData } = auth.client.storage
    .from('avatars')
    .getPublicUrl(filePath);

  return {
    status: 201,
    body: { avatarUrl: publicData.publicUrl },
  };
}

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AccessProfile,
  AuthUser,
  BatchImportResult,
  CatalogBundle,
  CatalogCollaborator,
  CatalogEntityKey,
  CatalogFleet,
  CatalogIsland,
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
const ISO_REGEX = /^\d{4}$/;
const PBKDF2_ITERATIONS = 100_000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutos
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMPORT_ROWS = 500;

const VALID_ENTITIES = new Set<CatalogEntityKey>([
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
// Sanitização, Validação e Normalização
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

function sanitizeIso(
  val: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (val === null || val === undefined) {
    return { ok: true, value: null };
  }
  const raw = String(val).trim();
  if (!raw) {
    return { ok: true, value: null };
  }
  if (!ISO_REGEX.test(raw)) {
    return {
      ok: false,
      error: 'O código ISO deve conter exatamente 4 dígitos numéricos (ex.: 0142).',
    };
  }
  return { ok: true, value: raw };
}

function parseAccessProfile(val: unknown): AccessProfile | null {
  if (val === undefined || val === null || val === '') return 'user';
  if (typeof val !== 'string') return null;
  const norm = normalizeKey(val).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (
    norm === 'superadmin' ||
    norm === 'superadministrador' ||
    norm === 'super administrador' ||
    norm === 'super admin'
  ) {
    return 'superadmin';
  }
  if (norm === 'admin' || norm === 'administrador' || norm === 'adm') {
    return 'admin';
  }
  if (
    norm === 'user' ||
    norm === 'colaborador' ||
    norm === 'usuario' ||
    norm === 'usuario comum' ||
    norm === 'comum' ||
    norm === 'padrao'
  ) {
    return 'user';
  }
  return null;
}

function normalizeStoredAccessProfile(val: unknown): AccessProfile {
  if (val === 'superadmin' || val === 'admin' || val === 'user') return val;
  return 'user';
}

function accessProfileOrderWeight(profile: AccessProfile): number {
  if (profile === 'superadmin') return 0;
  if (profile === 'admin') return 1;
  return 2;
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

export function parseFleetParts(
  rawCode: string,
  explicitPrefix?: string,
  explicitNumber?: string
): {
  codigo: string;
  prefixo: string;
  numero: string;
} {
  const cleaned = sanitizeText(rawCode, 32).toUpperCase().replace(/\s+/g, '-');
  const explicitPref = sanitizeText(explicitPrefix ?? '', 12).toUpperCase();
  const explicitNum = sanitizeText(explicitNumber ?? '', 16)
    .replace(/[^0-9A-Z]/gi, '')
    .toUpperCase();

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

interface DBCollaboratorRow {
  id: string;
  nome: string;
  nome_completo?: string | null;
  iso?: string | null;
  funcao?: string | null;
  access_profile?: AccessProfile | string | null;
  avatar_url: string | null;
  pin_hash?: string | null;
  ativo: boolean;
  failed_attempts?: number;
  locked_until?: string | null;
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

const COLLABORATOR_SELECT =
  'id, nome, nome_completo, iso, funcao, access_profile, avatar_url, pin_hash, ativo, created_at, updated_at';

function mapAuthUser(row: DBCollaboratorRow): AuthUser {
  return {
    id: row.id,
    nome: row.nome,
    nomeCompleto: row.nome_completo || '',
    iso: row.iso ?? null,
    funcao: row.funcao || '',
    role: normalizeStoredAccessProfile(row.access_profile),
    avatarUrl: row.avatar_url ?? null,
  };
}

function mapCollaborator(row: DBCollaboratorRow): CatalogCollaborator {
  return {
    id: row.id,
    nome: row.nome,
    nomeCompleto: row.nome_completo || '',
    iso: row.iso ?? null,
    funcao: row.funcao || '',
    accessProfile: normalizeStoredAccessProfile(row.access_profile),
    hasPin: Boolean(row.pin_hash),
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

function isDuplicateIsoError(message: string): boolean {
  const lower = message.toLowerCase();
  return isDuplicateError(lower) && lower.includes('iso');
}

// ============================================================================
// Regras de RBAC (Superadministrador / Administrador / Usuário Comum)
// ============================================================================

function isSuperAdmin(role: AccessProfile): boolean {
  return role === 'superadmin';
}

function canModifyCatalog(role: AccessProfile): boolean {
  return role === 'superadmin' || role === 'admin';
}

async function countOtherActiveSuperadmins(
  client: SupabaseClient,
  excludeId: string
): Promise<number> {
  const { count } = await client
    .from('catalog_collaborators')
    .select('id', { count: 'exact', head: true })
    .eq('access_profile', 'superadmin')
    .eq('ativo', true)
    .not('pin_hash', 'is', null)
    .neq('id', excludeId);
  return count ?? 0;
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
    .from('catalog_collaborators')
    .select('id, nome, nome_completo, iso, funcao, access_profile, avatar_url, ativo, pin_hash')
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

  const member = memberRow as DBCollaboratorRow | null;
  if (!member || !member.ativo || !member.pin_hash) {
    await admin.client.from('member_sessions').delete().eq('id', sessionRow.id);
    return {
      errorResult: {
        status: 401,
        body: { error: 'Usuário inativo, sem PIN ou removido. Contate um Superadministrador.' },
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
    .from('catalog_collaborators')
    .select('id, nome, funcao, access_profile, avatar_url, ativo, pin_hash')
    .eq('ativo', true)
    .not('pin_hash', 'is', null)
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

  const rows = ((data ?? []) as DBCollaboratorRow[]).sort((a, b) => {
    const wa = accessProfileOrderWeight(normalizeStoredAccessProfile(a.access_profile));
    const wb = accessProfileOrderWeight(normalizeStoredAccessProfile(b.access_profile));
    if (wa !== wb) return wa - wb;
    return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
  });

  const members: PublicLoginMember[] = rows.map((r) => ({
    id: r.id,
    nome: r.nome,
    funcao: r.funcao || '',
    role: normalizeStoredAccessProfile(r.access_profile),
    avatarUrl: r.avatar_url ?? null,
  }));

  const hasSuperadmin = rows.some(
    (r) => normalizeStoredAccessProfile(r.access_profile) === 'superadmin'
  );

  return {
    status: 200,
    body: {
      configured: true,
      schemaReady: true,
      needsBootstrap: !hasSuperadmin,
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
  const nomeCompleto = sanitizeText(body.nomeCompleto ?? '', 160);
  const funcao = sanitizeText(body.funcao ?? '', 80) || 'Supervisor';
  const isoRes = sanitizeIso(body.iso);
  if (!isoRes.ok) {
    return { status: 400, body: { error: isoRes.error } };
  }
  const pin = typeof body.pin === 'string' ? body.pin.trim() : '';

  if (nome.length < 2) {
    return {
      status: 400,
      body: { error: 'Informe o nome de guerra do primeiro Superadministrador.' },
    };
  }
  if (!PIN_REGEX.test(pin)) {
    return {
      status: 400,
      body: { error: 'O PIN deve conter exatamente 4 dígitos numéricos.' },
    };
  }

  // Verifica atomicamente se já existe algum Superadministrador ativo com PIN
  const { count, error: countErr } = await admin.client
    .from('catalog_collaborators')
    .select('id', { count: 'exact', head: true })
    .eq('access_profile', 'superadmin')
    .eq('ativo', true)
    .not('pin_hash', 'is', null);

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
    .from('catalog_collaborators')
    .insert({
      nome,
      nome_completo: nomeCompleto,
      iso: isoRes.value,
      funcao,
      access_profile: 'superadmin',
      avatar_url: null,
      pin_hash: pinHash,
      ativo: true,
    })
    .select(COLLABORATOR_SELECT)
    .single();

  if (insertErr) {
    if (isDuplicateIsoError(insertErr.message)) {
      return {
        status: 409,
        body: { error: 'Já existe um colaborador cadastrado com este código ISO.' },
      };
    }
    if (isDuplicateError(insertErr.message)) {
      return {
        status: 409,
        body: { error: 'Já existe um colaborador cadastrado com este nome de guerra.' },
      };
    }
    return { status: 500, body: { error: mapSchemaError(insertErr.message) } };
  }

  const member = created as DBCollaboratorRow;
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

  let member: DBCollaboratorRow | null = null;
  const loginSelect =
    'id, nome, nome_completo, iso, funcao, access_profile, avatar_url, ativo, pin_hash, failed_attempts, locked_until';

  if (memberId && UUID_REGEX.test(memberId)) {
    const { data, error } = await admin.client
      .from('catalog_collaborators')
      .select(loginSelect)
      .eq('id', memberId)
      .eq('ativo', true)
      .maybeSingle();

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    member = (data as DBCollaboratorRow | null) ?? null;
  } else if (nomeInput) {
    const { data, error } = await admin.client
      .from('catalog_collaborators')
      .select(loginSelect)
      .eq('ativo', true)
      .not('pin_hash', 'is', null);

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    const target = normalizeKey(nomeInput);
    const list = (data ?? []) as DBCollaboratorRow[];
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
      .from('catalog_collaborators')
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

  await admin.client
    .from('catalog_collaborators')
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
    .from('catalog_collaborators')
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
    .from('catalog_collaborators')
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

export async function handleGetCatalogBundle(
  env: ServerEnv,
  authHeader: string | undefined
): Promise<ApiResult> {
  const auth = await requireAuthenticatedMember(env, authHeader);
  if ('errorResult' in auth) return auth.errorResult;

  const [collaboratorsRes, fleetsRes, islandsRes] = await Promise.all([
    auth.client
      .from('catalog_collaborators')
      .select(COLLABORATOR_SELECT)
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

  const firstErr = collaboratorsRes.error || fleetsRes.error || islandsRes.error;
  if (firstErr) {
    return { status: 500, body: { error: mapSchemaError(firstErr.message) } };
  }

  const islands = ((islandsRes.data ?? []) as DBIslandRow[])
    .map(mapIsland)
    .sort((a, b) => compareIslandNatural(a.numero, b.numero));

  const bundle: CatalogBundle = {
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

  if (entity === 'collaborators') {
    const { data, error } = await auth.client
      .from('catalog_collaborators')
      .select(COLLABORATOR_SELECT)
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

  if (!canModifyCatalog(auth.user.role)) {
    return {
      status: 403,
      body: {
        error: 'Usuário comum não possui permissão para cadastrar ou alterar dados.',
      },
    };
  }

  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { error: 'Dados inválidos.' } };
  }
  const body = rawBody as Record<string, unknown>;
  const ativo = body.ativo === undefined ? true : Boolean(body.ativo);

  if (entity === 'collaborators') {
    const nome = sanitizeText(body.nome, 120);
    const nomeCompleto = sanitizeText(body.nomeCompleto ?? '', 160);
    const funcao = sanitizeText(body.funcao ?? '', 80);
    const avatarUrl = sanitizeAvatarUrl(body.avatarUrl, auth.supabaseUrl);
    const isoRes = sanitizeIso(body.iso);
    if (!isoRes.ok) {
      return { status: 400, body: { error: isoRes.error } };
    }

    const accessProfile = parseAccessProfile(body.accessProfile);
    if (!accessProfile) {
      return {
        status: 400,
        body: { error: 'Perfil de acesso inválido. Use Usuário Comum, Administrador ou Superadministrador.' },
      };
    }

    const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';

    if (!isSuperAdmin(auth.user.role)) {
      if (accessProfile !== 'user') {
        return {
          status: 403,
          body: {
            error:
              'Apenas Superadministradores podem atribuir perfis de Administrador ou Superadministrador.',
          },
        };
      }
      if (rawPin !== '') {
        return {
          status: 403,
          body: {
            error: 'Apenas Superadministradores podem definir PIN de acesso.',
          },
        };
      }
    }

    if (nome.length < 2) {
      return { status: 400, body: { error: 'Informe o nome de guerra do colaborador.' } };
    }

    let pinHash: string | null = null;
    if (accessProfile === 'admin' || accessProfile === 'superadmin') {
      if (!PIN_REGEX.test(rawPin)) {
        return {
          status: 400,
          body: {
            error:
              'Perfis Administrador e Superadministrador exigem um PIN de exatamente 4 dígitos numéricos.',
          },
        };
      }
      pinHash = await hashPin(rawPin);
    } else if (rawPin !== '') {
      if (!PIN_REGEX.test(rawPin)) {
        return {
          status: 400,
          body: { error: 'O PIN deve conter exatamente 4 dígitos numéricos.' },
        };
      }
      pinHash = await hashPin(rawPin);
    }

    const { data, error } = await auth.client
      .from('catalog_collaborators')
      .insert({
        nome,
        nome_completo: nomeCompleto,
        iso: isoRes.value,
        funcao,
        access_profile: accessProfile,
        avatar_url: avatarUrl,
        pin_hash: pinHash,
        ativo,
      })
      .select(COLLABORATOR_SELECT)
      .single();

    if (error) {
      if (isDuplicateIsoError(error.message)) {
        return {
          status: 409,
          body: { error: `Já existe um colaborador cadastrado com o ISO "${isoRes.value}".` },
        };
      }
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

  if (!canModifyCatalog(auth.user.role)) {
    return {
      status: 403,
      body: {
        error: 'Usuário comum não possui permissão para alterar cadastros.',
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

  if (entity === 'collaborators') {
    const { data: existingData, error: fetchErr } = await auth.client
      .from('catalog_collaborators')
      .select(COLLABORATOR_SELECT)
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return { status: 500, body: { error: mapSchemaError(fetchErr.message) } };
    }
    if (!existingData) {
      return { status: 404, body: { error: 'Colaborador não encontrado.' } };
    }

    const existing = existingData as DBCollaboratorRow;
    const existingProfile = normalizeStoredAccessProfile(existing.access_profile);

    // RBAC: Administrador só pode editar colaboradores comuns (user) e não pode promover/gerenciar PIN
    if (!isSuperAdmin(auth.user.role)) {
      if (existingProfile !== 'user') {
        return {
          status: 403,
          body: {
            error:
              'Apenas Superadministradores podem alterar cadastros de Administradores ou Superadministradores.',
          },
        };
      }
      if (body.accessProfile !== undefined) {
        const requested = parseAccessProfile(body.accessProfile);
        if (requested !== 'user') {
          return {
            status: 403,
            body: {
              error:
                'Apenas Superadministradores podem promover perfis de acesso.',
            },
          };
        }
      }
      if (
        (typeof body.pin === 'string' && body.pin.trim() !== '') ||
        body.clearPin === true
      ) {
        return {
          status: 403,
          body: {
            error: 'Apenas Superadministradores podem definir ou remover PIN de acesso.',
          },
        };
      }
    }

    const updateData: Record<string, unknown> = {};

    if (body.nome !== undefined) {
      const nome = sanitizeText(body.nome, 120);
      if (nome.length < 2) {
        return { status: 400, body: { error: 'Informe um nome de guerra válido.' } };
      }
      updateData.nome = nome;
    }

    if (body.nomeCompleto !== undefined) {
      updateData.nome_completo = sanitizeText(body.nomeCompleto, 160);
    }

    if (body.iso !== undefined) {
      const isoRes = sanitizeIso(body.iso);
      if (!isoRes.ok) {
        return { status: 400, body: { error: isoRes.error } };
      }
      updateData.iso = isoRes.value;
    }

    if (body.funcao !== undefined) {
      updateData.funcao = sanitizeText(body.funcao, 80);
    }

    if (body.avatarUrl !== undefined) {
      updateData.avatar_url = sanitizeAvatarUrl(body.avatarUrl, auth.supabaseUrl);
    }

    let nextProfile: AccessProfile = existingProfile;
    if (body.accessProfile !== undefined && isSuperAdmin(auth.user.role)) {
      const parsed = parseAccessProfile(body.accessProfile);
      if (!parsed) {
        return { status: 400, body: { error: 'Perfil de acesso inválido.' } };
      }
      nextProfile = parsed;
      updateData.access_profile = nextProfile;
    }

    let nextAtivo = Boolean(existing.ativo);
    if (body.ativo !== undefined) {
      nextAtivo = Boolean(body.ativo);
      if (id === auth.user.id && !nextAtivo) {
        return {
          status: 400,
          body: {
            error: 'Você não pode inativar o seu próprio cadastro enquanto está logado.',
          },
        };
      }
      updateData.ativo = nextAtivo;
    }

    let pinWasReset = false;
    let pinWasCleared = false;
    const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
    const wantsClearPin = body.clearPin === true && rawPin === '';

    if (rawPin !== '') {
      if (!PIN_REGEX.test(rawPin)) {
        return {
          status: 400,
          body: { error: 'O PIN deve conter exatamente 4 dígitos numéricos.' },
        };
      }
      updateData.pin_hash = await hashPin(rawPin);
      updateData.failed_attempts = 0;
      updateData.locked_until = null;
      pinWasReset = true;
    } else if (wantsClearPin) {
      if (nextProfile === 'admin' || nextProfile === 'superadmin') {
        return {
          status: 400,
          body: {
            error: 'Administradores e Superadministradores precisam manter um PIN de 4 dígitos.',
          },
        };
      }
      updateData.pin_hash = null;
      updateData.failed_attempts = 0;
      updateData.locked_until = null;
      pinWasCleared = true;
    }

    // Promoção para admin/superadmin exige PIN existente ou informado agora
    const willHavePin = pinWasReset || (!pinWasCleared && Boolean(existing.pin_hash));
    if ((nextProfile === 'admin' || nextProfile === 'superadmin') && !willHavePin) {
      return {
        status: 400,
        body: {
          error:
            'Defina um PIN de 4 dígitos para promover este colaborador a Administrador ou Superadministrador.',
        },
      };
    }

    // Garante que sempre reste ao menos 1 Superadministrador ativo com PIN
    const losesSuperadminAccess =
      existingProfile === 'superadmin' &&
      (nextProfile !== 'superadmin' || !nextAtivo || !willHavePin);

    if (losesSuperadminAccess) {
      const others = await countOtherActiveSuperadmins(auth.client, id);
      if (others === 0) {
        return {
          status: 400,
          body: {
            error: 'É necessário manter ao menos um Superadministrador ativo no sistema.',
          },
        };
      }
    }

    if (Object.keys(updateData).length === 0) {
      return { status: 400, body: { error: 'Nenhuma alteração informada.' } };
    }

    const { data, error } = await auth.client
      .from('catalog_collaborators')
      .update(updateData)
      .eq('id', id)
      .select(COLLABORATOR_SELECT)
      .maybeSingle();

    if (error) {
      if (isDuplicateIsoError(error.message)) {
        return {
          status: 409,
          body: { error: 'Já existe outro colaborador cadastrado com este código ISO.' },
        };
      }
      if (isDuplicateError(error.message)) {
        return {
          status: 409,
          body: { error: 'Já existe um colaborador cadastrado com este nome de guerra.' },
        };
      }
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    if (!data) {
      return { status: 404, body: { error: 'Colaborador não encontrado.' } };
    }

    // Revoga sessões quando inativado, PIN removido, PIN redefinido para terceiro ou perfil alterado para terceiro
    const shouldRevokeSessions =
      updateData.ativo === false ||
      pinWasCleared ||
      (pinWasReset && id !== auth.user.id) ||
      (nextProfile !== existingProfile && id !== auth.user.id);

    if (shouldRevokeSessions) {
      await auth.client.from('member_sessions').delete().eq('member_id', id);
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

  // Apenas Superadministrador possui CRUD completo (incluindo DELETE)
  if (!isSuperAdmin(auth.user.role)) {
    return {
      status: 403,
      body: {
        error: 'Apenas Superadministradores possuem permissão para excluir registros.',
      },
    };
  }

  if (!UUID_REGEX.test(id)) {
    return { status: 400, body: { error: 'ID inválido.' } };
  }

  if (entity === 'collaborators') {
    if (id === auth.user.id) {
      return {
        status: 400,
        body: {
          error: 'Você não pode excluir o seu próprio cadastro enquanto está logado.',
        },
      };
    }

    const { data: targetRow, error: fetchErr } = await auth.client
      .from('catalog_collaborators')
      .select('id, access_profile')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return { status: 500, body: { error: mapSchemaError(fetchErr.message) } };
    }
    if (!targetRow) {
      return { status: 404, body: { error: 'Colaborador não encontrado.' } };
    }

    if (normalizeStoredAccessProfile(targetRow.access_profile) === 'superadmin') {
      const others = await countOtherActiveSuperadmins(auth.client, id);
      if (others === 0) {
        return {
          status: 400,
          body: { error: 'É necessário manter ao menos um Superadministrador ativo.' },
        };
      }
    }

    const { data, error } = await auth.client
      .from('catalog_collaborators')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      return { status: 500, body: { error: mapSchemaError(error.message) } };
    }
    if (!data) {
      return { status: 404, body: { error: 'Colaborador não encontrado.' } };
    }
    return { status: 200, body: { deleted: true, id: data.id } };
  }

  const table = entity === 'fleets' ? 'catalog_fleets' : 'catalog_islands';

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

  if (!canModifyCatalog(auth.user.role)) {
    return {
      status: 403,
      body: {
        error: 'Usuário comum não possui permissão para importar dados.',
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

  if (entity === 'collaborators') {
    const { data: existingRows, error: fetchErr } = await auth.client
      .from('catalog_collaborators')
      .select('id, nome, iso, access_profile, pin_hash');
    if (fetchErr) {
      return { status: 500, body: { error: mapSchemaError(fetchErr.message) } };
    }

    type ExistingCollab = {
      id: string;
      nome: string;
      iso: string | null;
      access_profile: AccessProfile;
      hasPin: boolean;
    };

    const existingByName = new Map<string, ExistingCollab>();
    const isoOwnerMap = new Map<string, string>(); // iso -> collaborator id
    for (const r of (existingRows ?? []) as DBCollaboratorRow[]) {
      const item: ExistingCollab = {
        id: r.id,
        nome: r.nome,
        iso: r.iso ?? null,
        access_profile: normalizeStoredAccessProfile(r.access_profile),
        hasPin: Boolean(r.pin_hash),
      };
      existingByName.set(normalizeKey(r.nome), item);
      if (item.iso) isoOwnerMap.set(item.iso, item.id);
    }

    const seenInBatch = new Set<string>();
    const callerIsSuperAdmin = isSuperAdmin(auth.user.role);

    for (let idx = 0; idx < rows.length; idx++) {
      const rowNum = idx + 1;
      const rec = rows[idx] as Record<string, unknown>;
      const nome = sanitizeText(rec?.nome, 120);
      const nomeCompleto = sanitizeText(rec?.nomeCompleto ?? '', 160);
      const funcao = sanitizeText(rec?.funcao ?? '', 80);
      const ativo = rec?.ativo === undefined ? true : Boolean(rec.ativo);

      if (nome.length < 2) {
        summary.skipped++;
        summary.errors.push({ row: rowNum, reason: 'Nome de guerra ausente ou inválido.' });
        continue;
      }

      const isoRes = sanitizeIso(rec?.iso);
      if (!isoRes.ok) {
        summary.skipped++;
        summary.errors.push({ row: rowNum, reason: `"${nome}": ${isoRes.error}` });
        continue;
      }

      const hasExplicitProfile =
        rec?.accessProfile !== undefined &&
        rec?.accessProfile !== null &&
        String(rec.accessProfile).trim() !== '';
      const parsedProfile = hasExplicitProfile
        ? parseAccessProfile(rec.accessProfile)
        : 'user';
      if (!parsedProfile) {
        summary.skipped++;
        summary.errors.push({
          row: rowNum,
          reason: `"${nome}": perfil de acesso inválido.`,
        });
        continue;
      }

      const pinRaw =
        typeof rec?.pin === 'string' || typeof rec?.pin === 'number'
          ? String(rec.pin).replace(/\D/g, '')
          : '';

      if (pinRaw && !PIN_REGEX.test(pinRaw)) {
        summary.skipped++;
        summary.errors.push({
          row: rowNum,
          reason: `"${nome}": PIN inválido (use 4 dígitos numéricos).`,
        });
        continue;
      }

      const key = normalizeKey(nome);
      if (seenInBatch.has(key)) {
        summary.skipped++;
        continue;
      }
      seenInBatch.add(key);

      const existing = existingByName.get(key);

      // Conflito de ISO com outro colaborador
      if (isoRes.value) {
        const currentOwner = isoOwnerMap.get(isoRes.value);
        if (currentOwner && currentOwner !== existing?.id) {
          summary.skipped++;
          summary.errors.push({
            row: rowNum,
            reason: `"${nome}": código ISO ${isoRes.value} já pertence a outro colaborador.`,
          });
          continue;
        }
      }

      if (existing) {
        if (!callerIsSuperAdmin) {
          if (existing.access_profile !== 'user') {
            summary.skipped++;
            summary.errors.push({
              row: rowNum,
              reason: `"${nome}": apenas Superadministradores podem alterar Administradores ou Superadministradores.`,
            });
            continue;
          }
          if (hasExplicitProfile && parsedProfile !== 'user') {
            summary.skipped++;
            summary.errors.push({
              row: rowNum,
              reason: `"${nome}": apenas Superadministradores podem promover perfis de acesso.`,
            });
            continue;
          }
          if (pinRaw) {
            summary.skipped++;
            summary.errors.push({
              row: rowNum,
              reason: `"${nome}": apenas Superadministradores podem definir PIN.`,
            });
            continue;
          }
        }

        const nextProfile =
          callerIsSuperAdmin && hasExplicitProfile
            ? parsedProfile
            : existing.access_profile;

        if (
          (nextProfile === 'admin' || nextProfile === 'superadmin') &&
          !existing.hasPin &&
          !pinRaw
        ) {
          summary.skipped++;
          summary.errors.push({
            row: rowNum,
            reason: `"${nome}": perfil ${nextProfile === 'superadmin' ? 'Superadministrador' : 'Administrador'} exige PIN de 4 dígitos.`,
          });
          continue;
        }

        if (
          existing.access_profile === 'superadmin' &&
          (nextProfile !== 'superadmin' || !ativo)
        ) {
          const others = await countOtherActiveSuperadmins(auth.client, existing.id);
          if (others === 0) {
            summary.skipped++;
            summary.errors.push({
              row: rowNum,
              reason: `"${nome}": não é possível rebaixar ou inativar o último Superadministrador ativo.`,
            });
            continue;
          }
        }

        const updateData: Record<string, unknown> = {
          nome,
          ...(nomeCompleto ? { nome_completo: nomeCompleto } : {}),
          ...(isoRes.value ? { iso: isoRes.value } : {}),
          ...(funcao ? { funcao } : {}),
          ativo,
        };

        if (callerIsSuperAdmin && hasExplicitProfile) {
          updateData.access_profile = nextProfile;
        }
        if (callerIsSuperAdmin && pinRaw) {
          updateData.pin_hash = await hashPin(pinRaw);
          updateData.failed_attempts = 0;
          updateData.locked_until = null;
        }

        const { error: updErr } = await auth.client
          .from('catalog_collaborators')
          .update(updateData)
          .eq('id', existing.id);

        if (updErr) {
          summary.skipped++;
          summary.errors.push({ row: rowNum, reason: updErr.message });
        } else {
          summary.updated++;
          if (isoRes.value) {
            if (existing.iso && existing.iso !== isoRes.value) {
              isoOwnerMap.delete(existing.iso);
            }
            isoOwnerMap.set(isoRes.value, existing.id);
            existing.iso = isoRes.value;
          }
          existing.access_profile = nextProfile;
          if (pinRaw) existing.hasPin = true;
        }
      } else {
        if (!callerIsSuperAdmin && (parsedProfile !== 'user' || pinRaw !== '')) {
          summary.skipped++;
          summary.errors.push({
            row: rowNum,
            reason: `"${nome}": apenas Superadministradores podem cadastrar perfis privilegiados ou PINs.`,
          });
          continue;
        }

        if ((parsedProfile === 'admin' || parsedProfile === 'superadmin') && !pinRaw) {
          summary.skipped++;
          summary.errors.push({
            row: rowNum,
            reason: `"${nome}": novo perfil ${parsedProfile === 'superadmin' ? 'Superadministrador' : 'Administrador'} exige PIN de 4 dígitos.`,
          });
          continue;
        }

        const pinHash = pinRaw ? await hashPin(pinRaw) : null;
        const { data: inserted, error: insErr } = await auth.client
          .from('catalog_collaborators')
          .insert({
            nome,
            nome_completo: nomeCompleto,
            iso: isoRes.value,
            funcao,
            access_profile: parsedProfile,
            avatar_url: null,
            pin_hash: pinHash,
            ativo,
          })
          .select('id')
          .single();

        if (insErr) {
          summary.skipped++;
          summary.errors.push({ row: rowNum, reason: insErr.message });
        } else {
          summary.created++;
          if (inserted?.id) {
            const newId = String(inserted.id);
            existingByName.set(key, {
              id: newId,
              nome,
              iso: isoRes.value,
              access_profile: parsedProfile,
              hasPin: Boolean(pinHash),
            });
            if (isoRes.value) {
              isoOwnerMap.set(isoRes.value, newId);
            }
          }
        }
      }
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

  if (!canModifyCatalog(auth.user.role)) {
    return {
      status: 403,
      body: {
        error: 'Usuário comum não possui permissão para enviar fotos de cadastro.',
      },
    };
  }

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

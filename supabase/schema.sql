-- ============================================================================
-- Livro de Ocorrência Digital — Esquema SQL Completo, Limpo e Idempotente
-- Inclui Governança (Supervisores/LT com PIN), Sessões, Catálogos Mestres,
-- Relatórios de Turno com Versionamento Imutável, Auditoria Anti-Adulteração,
-- Exclusão Lógica e Bucket de Avatares para a nova conta Supabase.
-- ============================================================================

create extension if not exists pgcrypto;

-- Função genérica de atualização automática de updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

-- ============================================================================
-- 1. Liderança e Acesso (Supervisores e Líderes de Turno - LT's)
-- ============================================================================
create table if not exists public.catalog_members (
  id uuid default gen_random_uuid() primary key,
  nome text not null,
  role text not null check (role in ('supervisor', 'lt')),
  avatar_url text,
  pin_hash text not null,
  ativo boolean not null default true,
  failed_attempts integer not null default 0,
  locked_until timestamp with time zone,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create unique index if not exists idx_catalog_members_nome_ci
  on public.catalog_members (lower(btrim(nome)));

create index if not exists idx_catalog_members_role_ativo
  on public.catalog_members (role, ativo, nome);

drop trigger if exists trg_catalog_members_updated_at on public.catalog_members;
create trigger trg_catalog_members_updated_at
  before update on public.catalog_members
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 2. Sessões Autenticadas (Tokens com Hash SHA-256)
-- ============================================================================
create table if not exists public.member_sessions (
  id uuid default gen_random_uuid() primary key,
  member_id uuid not null references public.catalog_members(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamp with time zone not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_member_sessions_member_id
  on public.member_sessions (member_id);

create index if not exists idx_member_sessions_expires_at
  on public.member_sessions (expires_at);

-- ============================================================================
-- 3. Catálogo de Colaboradores
-- ============================================================================
create table if not exists public.catalog_collaborators (
  id uuid default gen_random_uuid() primary key,
  nome text not null,
  funcao text not null default '',
  avatar_url text,
  ativo boolean not null default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create unique index if not exists idx_catalog_collaborators_nome_ci
  on public.catalog_collaborators (lower(btrim(nome)));

create index if not exists idx_catalog_collaborators_ativo_nome
  on public.catalog_collaborators (ativo, nome);

drop trigger if exists trg_catalog_collaborators_updated_at on public.catalog_collaborators;
create trigger trg_catalog_collaborators_updated_at
  before update on public.catalog_collaborators
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 4. Catálogo de Frotas (ex.: CTA-1517, SRV-2125)
-- ============================================================================
create table if not exists public.catalog_fleets (
  id uuid default gen_random_uuid() primary key,
  codigo text not null,
  prefixo text not null default '',
  numero text not null default '',
  categoria text not null default '',
  ativo boolean not null default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create unique index if not exists idx_catalog_fleets_codigo_ci
  on public.catalog_fleets (upper(btrim(codigo)));

create index if not exists idx_catalog_fleets_numero
  on public.catalog_fleets (numero, codigo);

drop trigger if exists trg_catalog_fleets_updated_at on public.catalog_fleets;
create trigger trg_catalog_fleets_updated_at
  before update on public.catalog_fleets
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 5. Catálogo de Ilhas (ex.: 01, 02, 03...)
-- ============================================================================
create table if not exists public.catalog_islands (
  id uuid default gen_random_uuid() primary key,
  numero text not null,
  descricao text not null default '',
  ativo boolean not null default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create unique index if not exists idx_catalog_islands_numero_ci
  on public.catalog_islands (upper(btrim(numero)));

drop trigger if exists trg_catalog_islands_updated_at on public.catalog_islands;
create trigger trg_catalog_islands_updated_at
  before update on public.catalog_islands
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 6. Tabela Principal de Relatórios de Turno (Versionada e com Soft Delete)
-- ============================================================================
create table if not exists public.shift_reports (
  id uuid default gen_random_uuid() primary key,
  numero_registro bigint generated by default as identity,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  created_by_member_id uuid references public.catalog_members(id) on delete set null,
  created_by_name text not null default '',
  version_count integer not null default 1 check (version_count >= 1),
  last_edited_at timestamp with time zone,
  last_edited_by_member_id uuid references public.catalog_members(id) on delete set null,
  last_edited_by_name text not null default '',
  last_edit_reason text not null default '',
  deleted_at timestamp with time zone,
  deleted_by_member_id uuid references public.catalog_members(id) on delete set null,
  deleted_by_name text not null default '',
  delete_reason text not null default '',
  data_turno date not null,
  periodo text not null,
  supervisao text not null default '',
  editor_lt text not null default '',
  editor text not null default '',
  ausencia text check (ausencia is null or ausencia in ('sim', 'nao')),
  ausencias jsonb not null default '[]'::jsonb,
  teve_pts text check (teve_pts is null or teve_pts in ('sim', 'nao')),
  pts_lista jsonb not null default '[]'::jsonb,
  vazamento_jet text check (vazamento_jet is null or vazamento_jet in ('sim', 'nao')),
  vazamentos_lista jsonb not null default '[]'::jsonb,
  frotas_fora_servico jsonb not null default '[]'::jsonb,
  frotas_hibernacao jsonb not null default '[]'::jsonb,
  frotas_liberadas jsonb not null default '[]'::jsonb,
  observacoes_extra text not null default ''
);

-- Garante idempotência caso a tabela shift_reports já exista
alter table public.shift_reports
  add column if not exists created_by_member_id uuid references public.catalog_members(id) on delete set null,
  add column if not exists created_by_name text not null default '',
  add column if not exists version_count integer not null default 1,
  add column if not exists last_edited_at timestamp with time zone,
  add column if not exists last_edited_by_member_id uuid references public.catalog_members(id) on delete set null,
  add column if not exists last_edited_by_name text not null default '',
  add column if not exists last_edit_reason text not null default '',
  add column if not exists deleted_at timestamp with time zone,
  add column if not exists deleted_by_member_id uuid references public.catalog_members(id) on delete set null,
  add column if not exists deleted_by_name text not null default '',
  add column if not exists delete_reason text not null default '';

create index if not exists idx_shift_reports_data_created
  on public.shift_reports (data_turno desc, created_at desc);

create index if not exists idx_shift_reports_active_data
  on public.shift_reports (data_turno desc, created_at desc)
  where deleted_at is null;

create index if not exists idx_shift_reports_deleted_at
  on public.shift_reports (deleted_at desc)
  where deleted_at is not null;

create index if not exists idx_shift_reports_version_count
  on public.shift_reports (version_count);

create index if not exists idx_shift_reports_numero_registro
  on public.shift_reports (numero_registro desc);

create index if not exists idx_shift_reports_created_by
  on public.shift_reports (created_by_member_id);

drop trigger if exists trg_shift_reports_updated_at on public.shift_reports;
create trigger trg_shift_reports_updated_at
  before update on public.shift_reports
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 7. Trilha de Auditoria e Snapshots Imutáveis de Relatórios (Append-Only)
-- ============================================================================
create table if not exists public.shift_report_revisions (
  id uuid default gen_random_uuid() primary key,
  report_id uuid not null references public.shift_reports(id) on delete restrict,
  version_number integer not null check (version_number >= 1),
  action text not null check (action in ('created', 'edited', 'deleted', 'restored')),
  actor_member_id uuid references public.catalog_members(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default 'lt' check (actor_role in ('supervisor', 'lt')),
  reason text not null default '',
  changed_fields jsonb not null default '[]'::jsonb,
  snapshot jsonb not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_shift_report_revisions_report
  on public.shift_report_revisions (report_id, created_at desc, version_number desc);

create index if not exists idx_shift_report_revisions_action
  on public.shift_report_revisions (action, created_at desc);

-- Proteção em nível de banco: impede qualquer alteração ou remoção de logs de auditoria
create or replace function public.prevent_revision_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Registros de auditoria (shift_report_revisions) são imutáveis e não podem ser alterados ou excluídos.';
end;
$$;

drop trigger if exists trg_shift_report_revisions_immutable on public.shift_report_revisions;
create trigger trg_shift_report_revisions_immutable
  before update or delete on public.shift_report_revisions
  for each row
  execute function public.prevent_revision_mutation();

-- ============================================================================
-- 8. Bucket de Storage para Avatares (leitura pública, escrita só service_role)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ============================================================================
-- 9. Segurança: Acesso Exclusivo via Backend (service_role / sb_secret_)
-- ============================================================================
grant usage on schema public to service_role;
grant all privileges on table
  public.catalog_members,
  public.member_sessions,
  public.catalog_collaborators,
  public.catalog_fleets,
  public.catalog_islands,
  public.shift_reports
to service_role;
grant select, insert on table public.shift_report_revisions to service_role;
grant usage, select, update on all sequences in schema public to service_role;

alter table public.catalog_members enable row level security;
alter table public.member_sessions enable row level security;
alter table public.catalog_collaborators enable row level security;
alter table public.catalog_fleets enable row level security;
alter table public.catalog_islands enable row level security;
alter table public.shift_reports enable row level security;
alter table public.shift_report_revisions enable row level security;

revoke all on table
  public.catalog_members,
  public.member_sessions,
  public.catalog_collaborators,
  public.catalog_fleets,
  public.catalog_islands,
  public.shift_reports,
  public.shift_report_revisions
from anon, authenticated;

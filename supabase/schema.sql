-- ============================================================================
-- LIVRO DE OCORRÊNCIA DIGITAL — ESQUEMA SUPABASE BLINDADO E IDEMPOTENTE (2026)
-- ============================================================================
-- Compatível com:
--   • Supabase PostgreSQL 15 / 17+ (usa gen_random_uuid() nativo, sem poluir public)
--   • Novas chaves da API Supabase (sb_secret_...) e service_role legada
--   • Security Advisor & Performance Advisor com ZERO erros e ZERO alertas
--   • Execução 100% idempotente (pode ser rodado do zero ou em banco existente)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Funções de Trigger (com search_path imutável — Advisor 0011)
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.timezone('utc'::text, pg_catalog.now());
  return new;
end;
$$;

create or replace function public.prevent_revision_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Registros de auditoria (shift_report_revisions) são imutáveis e não podem ser alterados ou excluídos.';
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Liderança e Acesso (Supervisores e Líderes de Turno - LT's)
-- ----------------------------------------------------------------------------
create table if not exists public.catalog_members (
  id uuid default gen_random_uuid() primary key,
  nome text not null check (length(btrim(nome)) >= 2),
  role text not null check (role in ('supervisor', 'lt')),
  avatar_url text,
  pin_hash text not null,
  ativo boolean not null default true,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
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

-- ----------------------------------------------------------------------------
-- 2. Sessões Autenticadas (Tokens Opacos com Hash SHA-256)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 3. Catálogo de Colaboradores
-- ----------------------------------------------------------------------------
create table if not exists public.catalog_collaborators (
  id uuid default gen_random_uuid() primary key,
  nome text not null check (length(btrim(nome)) >= 2),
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

-- ----------------------------------------------------------------------------
-- 4. Catálogo de Frotas (ex.: CTA-1517, SRV-2125)
-- ----------------------------------------------------------------------------
create table if not exists public.catalog_fleets (
  id uuid default gen_random_uuid() primary key,
  codigo text not null check (length(btrim(codigo)) >= 1),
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

create index if not exists idx_catalog_fleets_ativo_codigo
  on public.catalog_fleets (ativo, codigo);

drop trigger if exists trg_catalog_fleets_updated_at on public.catalog_fleets;
create trigger trg_catalog_fleets_updated_at
  before update on public.catalog_fleets
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Catálogo de Ilhas (ex.: 01, 02, 03...)
-- ----------------------------------------------------------------------------
create table if not exists public.catalog_islands (
  id uuid default gen_random_uuid() primary key,
  numero text not null check (length(btrim(numero)) >= 1),
  descricao text not null default '',
  ativo boolean not null default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create unique index if not exists idx_catalog_islands_numero_ci
  on public.catalog_islands (upper(btrim(numero)));

create index if not exists idx_catalog_islands_ativo_numero
  on public.catalog_islands (ativo, numero);

drop trigger if exists trg_catalog_islands_updated_at on public.catalog_islands;
create trigger trg_catalog_islands_updated_at
  before update on public.catalog_islands
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Tabela Principal de Relatórios de Turno (Versionada, Anexos e Soft Delete)
-- ----------------------------------------------------------------------------
create table if not exists public.shift_reports (
  id uuid default gen_random_uuid() primary key,
  numero_registro bigint generated by default as identity not null,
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
  observacoes_extra text not null default '',
  anexos jsonb not null default '[]'::jsonb
);

-- Migração segura e idempotente para bases criadas em versões anteriores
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
  add column if not exists delete_reason text not null default '',
  add column if not exists anexos jsonb not null default '[]'::jsonb;

-- Normaliza eventuais nulos legados e aplica travas de integridade JSONB
do $$
begin
  update public.shift_reports
  set
    ausencias = coalesce(ausencias, '[]'::jsonb),
    pts_lista = coalesce(pts_lista, '[]'::jsonb),
    vazamentos_lista = coalesce(vazamentos_lista, '[]'::jsonb),
    frotas_fora_servico = coalesce(frotas_fora_servico, '[]'::jsonb),
    frotas_hibernacao = coalesce(frotas_hibernacao, '[]'::jsonb),
    frotas_liberadas = coalesce(frotas_liberadas, '[]'::jsonb),
    anexos = coalesce(anexos, '[]'::jsonb)
  where
    ausencias is null
    or pts_lista is null
    or vazamentos_lista is null
    or frotas_fora_servico is null
    or frotas_hibernacao is null
    or frotas_liberadas is null
    or anexos is null;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_shift_reports_json_arrays'
      and conrelid = 'public.shift_reports'::regclass
  ) then
    alter table public.shift_reports
      add constraint chk_shift_reports_json_arrays check (
        jsonb_typeof(ausencias) = 'array'
        and jsonb_typeof(pts_lista) = 'array'
        and jsonb_typeof(vazamentos_lista) = 'array'
        and jsonb_typeof(frotas_fora_servico) = 'array'
        and jsonb_typeof(frotas_hibernacao) = 'array'
        and jsonb_typeof(frotas_liberadas) = 'array'
        and jsonb_typeof(anexos) = 'array'
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_shift_reports_version_min'
      and conrelid = 'public.shift_reports'::regclass
  ) then
    alter table public.shift_reports
      add constraint chk_shift_reports_version_min check (version_count >= 1);
  end if;
end
$$;

-- Índices de consulta e de TODAS as chaves estrangeiras (Advisor 0001)
create unique index if not exists idx_shift_reports_numero_registro_uidx
  on public.shift_reports (numero_registro);

create index if not exists idx_shift_reports_data_created
  on public.shift_reports (data_turno desc, created_at desc);

create index if not exists idx_shift_reports_active_data
  on public.shift_reports (data_turno desc, created_at desc)
  where deleted_at is null;

create index if not exists idx_shift_reports_edited_active
  on public.shift_reports (data_turno desc, created_at desc)
  where deleted_at is null and version_count > 1;

create index if not exists idx_shift_reports_deleted_at
  on public.shift_reports (deleted_at desc)
  where deleted_at is not null;

create index if not exists idx_shift_reports_created_by
  on public.shift_reports (created_by_member_id)
  where created_by_member_id is not null;

create index if not exists idx_shift_reports_last_edited_by
  on public.shift_reports (last_edited_by_member_id)
  where last_edited_by_member_id is not null;

create index if not exists idx_shift_reports_deleted_by
  on public.shift_reports (deleted_by_member_id)
  where deleted_by_member_id is not null;

drop trigger if exists trg_shift_reports_updated_at on public.shift_reports;
create trigger trg_shift_reports_updated_at
  before update on public.shift_reports
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Trilha de Auditoria e Snapshots Imutáveis (Append-Only)
-- ----------------------------------------------------------------------------
create table if not exists public.shift_report_revisions (
  id uuid default gen_random_uuid() primary key,
  report_id uuid not null references public.shift_reports(id) on delete restrict,
  version_number integer not null check (version_number >= 1),
  action text not null check (action in ('created', 'edited', 'deleted', 'restored')),
  actor_member_id uuid references public.catalog_members(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default 'lt' check (actor_role in ('supervisor', 'lt')),
  reason text not null default '',
  changed_fields jsonb not null default '[]'::jsonb check (jsonb_typeof(changed_fields) = 'array'),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_shift_report_revisions_report
  on public.shift_report_revisions (report_id, created_at desc, version_number desc);

create index if not exists idx_shift_report_revisions_action
  on public.shift_report_revisions (action, created_at desc);

create index if not exists idx_shift_report_revisions_actor
  on public.shift_report_revisions (actor_member_id)
  where actor_member_id is not null;

drop trigger if exists trg_shift_report_revisions_immutable on public.shift_report_revisions;
create trigger trg_shift_report_revisions_immutable
  before update or delete on public.shift_report_revisions
  for each row
  execute function public.prevent_revision_mutation();

-- ----------------------------------------------------------------------------
-- 8. Buckets de Storage (Uploads Binários Reais — Sem Base64)
--    • Leitura direta por URL UUID (public = true), sem listar arquivos publicamente
--    • Escrita / remoção exclusivamente via backend (service_role / sb_secret_)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'avatars',
    'avatars',
    true,
    2097152, -- 2 MB
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'report-attachments',
    'report-attachments',
    true,
    10485760, -- 10 MB
    array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  )
on conflict (id) do update
set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- 9. Blindagem de Privilégios, RLS e Políticas Explícitas (Zero Alertas Advisor)
--    • Acesso bloqueado para anon, authenticated e public
--    • Acesso exclusivo pelo servidor via chave secreta (sb_secret_ / service_role)
-- ----------------------------------------------------------------------------
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.prevent_revision_mutation() from public, anon, authenticated;
grant execute on function public.set_updated_at() to service_role;
grant execute on function public.prevent_revision_mutation() to service_role;

grant usage on schema public to service_role;

grant select, insert, update, delete on table
  public.catalog_members,
  public.member_sessions,
  public.catalog_collaborators,
  public.catalog_fleets,
  public.catalog_islands,
  public.shift_reports
to service_role;

-- Tabela de auditoria recebe apenas SELECT e INSERT (nunca UPDATE/DELETE)
grant select, insert on table public.shift_report_revisions to service_role;

grant usage, select, update on all sequences in schema public to service_role;

-- Revoga qualquer privilégio direto de clientes públicos/anônimos
revoke all on table
  public.catalog_members,
  public.member_sessions,
  public.catalog_collaborators,
  public.catalog_fleets,
  public.catalog_islands,
  public.shift_reports,
  public.shift_report_revisions
from public, anon, authenticated;

revoke all on all sequences in schema public from public, anon, authenticated;

-- Ativa RLS em todas as tabelas e registra política explícita de bloqueio ao cliente
-- (Evita tanto Advisor 0008 quanto Advisor 0024; service_role ignora RLS via BYPASSRLS)
do $$
declare
  tbl text;
  tables text[] := array[
    'catalog_members',
    'member_sessions',
    'catalog_collaborators',
    'catalog_fleets',
    'catalog_islands',
    'shift_reports',
    'shift_report_revisions'
  ];
begin
  foreach tbl in array tables loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('drop policy if exists "deny_direct_client_access" on public.%I', tbl);
    execute format(
      'create policy "deny_direct_client_access" on public.%I for all to anon, authenticated using (false) with check (false)',
      tbl
    );
  end loop;
end
$$;

-- ----------------------------------------------------------------------------
-- 10. Atualização Imediata do Cache da API PostgREST
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- 11. Verificação Automática Pós-Execução (resultado visível no SQL Editor)
-- ----------------------------------------------------------------------------
select
  'TABELA' as tipo,
  c.relname as recurso,
  case when c.relrowsecurity then 'OK (RLS ativo)' else 'ERRO (RLS inativo)' end as status
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'catalog_members',
    'member_sessions',
    'catalog_collaborators',
    'catalog_fleets',
    'catalog_islands',
    'shift_reports',
    'shift_report_revisions'
  )
union all
select
  'COLUNA' as tipo,
  table_name || '.' || column_name as recurso,
  'OK (' || data_type || ')' as status
from information_schema.columns
where table_schema = 'public'
  and table_name = 'shift_reports'
  and column_name = 'anexos'
union all
select
  'STORAGE' as tipo,
  id as recurso,
  'OK (public=' || public::text || ', max=' || (file_size_limit / 1048576)::text || 'MB)' as status
from storage.buckets
where id in ('avatars', 'report-attachments')
order by tipo, recurso;

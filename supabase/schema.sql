-- ============================================================================
-- LIVRO DE OCORRÊNCIA DIGITAL — ESQUEMA SUPABASE UNIFICADO E BLINDADO (2026)
-- ============================================================================
-- Compatível com:
--   • Supabase PostgreSQL 15 / 17+ (usa gen_random_uuid() nativo)
--   • Novas chaves da API Supabase (sb_secret_...) e service_role legada
--   • Security Advisor & Performance Advisor com ZERO erros e ZERO alertas
--   • Execução 100% idempotente (banco novo ou migração sem perda de dados)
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
-- 1. Catálogo Unificado de Colaboradores (Todos os Membros + Controle de Acesso)
--    • nome           = Nome de Guerra (exibição rápida e login)
--    • nome_completo  = Nome completo civil
--    • iso            = Código ISO (somente 4 dígitos numéricos, único se informado)
--    • funcao         = Cargo operacional (Supervisor, Líder de Turno, Operador, etc.)
--    • access_profile = 'user' (Comum) | 'admin' (Administrador) | 'superadmin' (CRUD completo)
--    • pin_hash       = Hash PBKDF2 do PIN de 4 dígitos (opcional para usuário comum)
-- ----------------------------------------------------------------------------
create table if not exists public.catalog_collaborators (
  id uuid default gen_random_uuid() primary key,
  nome text not null check (length(btrim(nome)) >= 2),
  nome_completo text not null default '',
  iso text check (iso is null or iso ~ '^\d{4}$'),
  funcao text not null default 'Operador',
  access_profile text not null default 'user' check (access_profile in ('superadmin', 'admin', 'user')),
  avatar_url text,
  pin_hash text,
  ativo boolean not null default true,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamp with time zone,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Adiciona colunas novas de forma idempotente em bancos já existentes
alter table public.catalog_collaborators
  add column if not exists nome_completo text not null default '',
  add column if not exists iso text,
  add column if not exists access_profile text not null default 'user',
  add column if not exists pin_hash text,
  add column if not exists failed_attempts integer not null default 0,
  add column if not exists locked_until timestamp with time zone;

-- Garante constraints de validação em bancos migrados
do $$
begin
  update public.catalog_collaborators
  set
    nome_completo = coalesce(nome_completo, ''),
    access_profile = case
      when access_profile in ('superadmin', 'admin', 'user') then access_profile
      else 'user'
    end,
    failed_attempts = greatest(coalesce(failed_attempts, 0), 0),
    iso = case
      when iso is not null and btrim(iso) ~ '^\d{4}$' then btrim(iso)
      else null
    end
  where
    nome_completo is null
    or access_profile is null
    or access_profile not in ('superadmin', 'admin', 'user')
    or failed_attempts is null
    or failed_attempts < 0
    or (iso is not null and iso !~ '^\d{4}$');

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_catalog_collaborators_iso_4digits'
      and conrelid = 'public.catalog_collaborators'::regclass
  ) then
    alter table public.catalog_collaborators
      add constraint chk_catalog_collaborators_iso_4digits
      check (iso is null or iso ~ '^\d{4}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_catalog_collaborators_access_profile'
      and conrelid = 'public.catalog_collaborators'::regclass
  ) then
    alter table public.catalog_collaborators
      add constraint chk_catalog_collaborators_access_profile
      check (access_profile in ('superadmin', 'admin', 'user'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_catalog_collaborators_failed_attempts'
      and conrelid = 'public.catalog_collaborators'::regclass
  ) then
    alter table public.catalog_collaborators
      add constraint chk_catalog_collaborators_failed_attempts
      check (failed_attempts >= 0);
  end if;
end
$$;

create unique index if not exists idx_catalog_collaborators_nome_ci
  on public.catalog_collaborators (lower(btrim(nome)));

create unique index if not exists idx_catalog_collaborators_iso_uidx
  on public.catalog_collaborators (iso)
  where iso is not null;

create index if not exists idx_catalog_collaborators_ativo_nome
  on public.catalog_collaborators (ativo, nome);

create index if not exists idx_catalog_collaborators_access_ativo
  on public.catalog_collaborators (access_profile, ativo, nome);

drop trigger if exists trg_catalog_collaborators_updated_at on public.catalog_collaborators;
create trigger trg_catalog_collaborators_updated_at
  before update on public.catalog_collaborators
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Migração Automática de public.catalog_members -> public.catalog_collaborators
--    • Preserva 100% dos UUIDs, fotos, PINs e sessões dos Supervisores e LT's
--    • supervisor -> access_profile = 'superadmin', funcao = 'Supervisor'
--    • lt         -> access_profile = 'admin',      funcao = 'Líder de Turno (LT)'
-- ----------------------------------------------------------------------------
do $$
declare
  m record;
  existing_funcao text;
  existing_avatar text;
  existing_full text;
  existing_iso text;
  target_profile text;
  target_funcao text;
begin
  if to_regclass('public.catalog_members') is not null then
    for m in
      select id, nome, role, avatar_url, pin_hash, ativo, failed_attempts, locked_until, created_at, updated_at
      from public.catalog_members
    loop
      target_profile := case when m.role = 'supervisor' then 'superadmin' else 'admin' end;
      target_funcao := case when m.role = 'supervisor' then 'Supervisor' else 'Líder de Turno (LT)' end;

      -- Se já existir colaborador com o mesmo nome (e outro UUID), preserva seus metadados antes de unificar no UUID do membro
      select c.funcao, c.avatar_url, c.nome_completo, c.iso
        into existing_funcao, existing_avatar, existing_full, existing_iso
      from public.catalog_collaborators c
      where lower(btrim(c.nome)) = lower(btrim(m.nome))
        and c.id <> m.id
      limit 1;

      if found then
        delete from public.catalog_collaborators
        where lower(btrim(nome)) = lower(btrim(m.nome))
          and id <> m.id;
      end if;

      insert into public.catalog_collaborators (
        id,
        nome,
        nome_completo,
        iso,
        funcao,
        access_profile,
        avatar_url,
        pin_hash,
        ativo,
        failed_attempts,
        locked_until,
        created_at,
        updated_at
      )
      values (
        m.id,
        m.nome,
        coalesce(existing_full, ''),
        existing_iso,
        coalesce(nullif(btrim(existing_funcao), ''), target_funcao),
        target_profile,
        coalesce(m.avatar_url, existing_avatar),
        m.pin_hash,
        m.ativo,
        coalesce(m.failed_attempts, 0),
        m.locked_until,
        m.created_at,
        m.updated_at
      )
      on conflict (id) do update
      set
        nome = excluded.nome,
        funcao = coalesce(nullif(btrim(public.catalog_collaborators.funcao), ''), excluded.funcao),
        access_profile = case
          when public.catalog_collaborators.access_profile = 'user' then excluded.access_profile
          else public.catalog_collaborators.access_profile
        end,
        avatar_url = coalesce(public.catalog_collaborators.avatar_url, excluded.avatar_url),
        pin_hash = coalesce(public.catalog_collaborators.pin_hash, excluded.pin_hash),
        ativo = excluded.ativo;
    end loop;
  end if;
end
$$;

-- Garante padrão 'Operador' na coluna funcao e preenche colaboradores sem função definida
alter table public.catalog_collaborators
  alter column funcao set default 'Operador';

update public.catalog_collaborators
set funcao = 'Operador'
where coalesce(btrim(funcao), '') = '';

-- ----------------------------------------------------------------------------
-- 3. Sessões Autenticadas (Tokens Opacos com Hash SHA-256)
-- ----------------------------------------------------------------------------
create table if not exists public.member_sessions (
  id uuid default gen_random_uuid() primary key,
  member_id uuid not null references public.catalog_collaborators(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamp with time zone not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_member_sessions_member_id
  on public.member_sessions (member_id);

create index if not exists idx_member_sessions_expires_at
  on public.member_sessions (expires_at);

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
  created_by_member_id uuid references public.catalog_collaborators(id) on delete set null,
  created_by_name text not null default '',
  version_count integer not null default 1 check (version_count >= 1),
  last_edited_at timestamp with time zone,
  last_edited_by_member_id uuid references public.catalog_collaborators(id) on delete set null,
  last_edited_by_name text not null default '',
  last_edit_reason text not null default '',
  deleted_at timestamp with time zone,
  deleted_by_member_id uuid references public.catalog_collaborators(id) on delete set null,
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

alter table public.shift_reports
  add column if not exists created_by_member_id uuid references public.catalog_collaborators(id) on delete set null,
  add column if not exists created_by_name text not null default '',
  add column if not exists version_count integer not null default 1,
  add column if not exists last_edited_at timestamp with time zone,
  add column if not exists last_edited_by_member_id uuid references public.catalog_collaborators(id) on delete set null,
  add column if not exists last_edited_by_name text not null default '',
  add column if not exists last_edit_reason text not null default '',
  add column if not exists deleted_at timestamp with time zone,
  add column if not exists deleted_by_member_id uuid references public.catalog_collaborators(id) on delete set null,
  add column if not exists deleted_by_name text not null default '',
  add column if not exists delete_reason text not null default '',
  add column if not exists anexos jsonb not null default '[]'::jsonb;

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
  actor_member_id uuid references public.catalog_collaborators(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default 'user' check (actor_role in ('superadmin', 'admin', 'user', 'supervisor', 'lt')),
  reason text not null default '',
  changed_fields jsonb not null default '[]'::jsonb check (jsonb_typeof(changed_fields) = 'array'),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Atualiza constraint de actor_role para aceitar novos perfis preservando histórico legado
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.shift_report_revisions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%actor_role%'
  loop
    execute format('alter table public.shift_report_revisions drop constraint if exists %I', r.conname);
  end loop;

  alter table public.shift_report_revisions
    add constraint chk_shift_report_revisions_actor_role
    check (actor_role in ('superadmin', 'admin', 'user', 'supervisor', 'lt'));
end
$$;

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
-- 8. Redirecionamento Seguro de FKs de catalog_members -> catalog_collaborators
--    e remoção da tabela antiga após migração concluída
-- ----------------------------------------------------------------------------
do $$
declare
  fk record;
begin
  if to_regclass('public.catalog_members') is not null then
    for fk in
      select conname, conrelid::regclass as tbl
      from pg_constraint
      where contype = 'f'
        and confrelid = 'public.catalog_members'::regclass
    loop
      execute format('alter table %s drop constraint if exists %I', fk.tbl, fk.conname);
    end loop;

    if not exists (
      select 1 from pg_constraint
      where conname = 'fk_member_sessions_collaborator'
        and conrelid = 'public.member_sessions'::regclass
    ) then
      alter table public.member_sessions
        add constraint fk_member_sessions_collaborator
        foreign key (member_id) references public.catalog_collaborators(id) on delete cascade;
    end if;

    if not exists (
      select 1 from pg_constraint
      where conname = 'fk_shift_reports_created_by_collaborator'
        and conrelid = 'public.shift_reports'::regclass
    ) then
      alter table public.shift_reports
        add constraint fk_shift_reports_created_by_collaborator
        foreign key (created_by_member_id) references public.catalog_collaborators(id) on delete set null;
    end if;

    if not exists (
      select 1 from pg_constraint
      where conname = 'fk_shift_reports_last_edited_by_collaborator'
        and conrelid = 'public.shift_reports'::regclass
    ) then
      alter table public.shift_reports
        add constraint fk_shift_reports_last_edited_by_collaborator
        foreign key (last_edited_by_member_id) references public.catalog_collaborators(id) on delete set null;
    end if;

    if not exists (
      select 1 from pg_constraint
      where conname = 'fk_shift_reports_deleted_by_collaborator'
        and conrelid = 'public.shift_reports'::regclass
    ) then
      alter table public.shift_reports
        add constraint fk_shift_reports_deleted_by_collaborator
        foreign key (deleted_by_member_id) references public.catalog_collaborators(id) on delete set null;
    end if;

    if not exists (
      select 1 from pg_constraint
      where conname = 'fk_shift_report_revisions_actor_collaborator'
        and conrelid = 'public.shift_report_revisions'::regclass
    ) then
      alter table public.shift_report_revisions
        add constraint fk_shift_report_revisions_actor_collaborator
        foreign key (actor_member_id) references public.catalog_collaborators(id) on delete set null;
    end if;

    drop table if exists public.catalog_members;
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- 9. Buckets de Storage (Uploads Binários Reais — Sem Base64)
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
-- 10. Blindagem de Privilégios, RLS e Políticas Explícitas (Zero Alertas Advisor)
-- ----------------------------------------------------------------------------
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.prevent_revision_mutation() from public, anon, authenticated;
grant execute on function public.set_updated_at() to service_role;
grant execute on function public.prevent_revision_mutation() to service_role;

grant usage on schema public to service_role;

grant select, insert, update, delete on table
  public.catalog_collaborators,
  public.member_sessions,
  public.catalog_fleets,
  public.catalog_islands,
  public.shift_reports
to service_role;

grant select, insert on table public.shift_report_revisions to service_role;

grant usage, select, update on all sequences in schema public to service_role;

revoke all on table
  public.catalog_collaborators,
  public.member_sessions,
  public.catalog_fleets,
  public.catalog_islands,
  public.shift_reports,
  public.shift_report_revisions
from public, anon, authenticated;

revoke all on all sequences in schema public from public, anon, authenticated;

do $$
declare
  tbl text;
  tables text[] := array[
    'catalog_collaborators',
    'member_sessions',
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
-- 11. Atualização Imediata do Cache da API PostgREST
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- 12. Verificação Automática Pós-Execução (resultado visível no SQL Editor)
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
    'catalog_collaborators',
    'member_sessions',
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
  and table_name = 'catalog_collaborators'
  and column_name in ('nome', 'nome_completo', 'iso', 'funcao', 'access_profile', 'pin_hash', 'avatar_url', 'ativo')
union all
select
  'STORAGE' as tipo,
  id as recurso,
  'OK (public=' || public::text || ', max=' || (file_size_limit / 1048576)::text || 'MB)' as status
from storage.buckets
where id in ('avatars', 'report-attachments')
order by tipo, recurso;

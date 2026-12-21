-- поинтер: аккаунты и синхронизация курсов.
--
-- Как применить:
--   1. Supabase → SQL Editor → New query.
--   2. Вставьте файл целиком и нажмите Run. Скрипт идемпотентен.
--   3. Проверьте, что в Authentication → Providers включён Email,
--      а для Google — нужный провайдер и Redirect URLs.
--
-- Безопасность: anon-ключ публичен, поэтому единственная граница доступа —
-- RLS. Каждая таблица закрыта политикой user_id = auth.uid(), а роль anon
-- лишена прав на таблицы: гости работают локально и в облако не ходят.

create extension if not exists pgcrypto;
create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;

-- Курсы: id — UUID для внешних ключей, client_id сохраняет исходный строковый ID приложения.
create table if not exists public.courses (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  blueprint jsonb not null,
  source text not null default 'import' check (source in ('import', 'demo')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists courses_user_active_idx
  on public.courses (user_id, updated_at desc)
  where deleted_at is null;

-- Прогресс по уроку. lesson_key — позиционный ключ "<module>.<lesson>".
create table if not exists public.lesson_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  lesson_key text not null,
  done boolean not null default false,
  done_at timestamptz,
  note text,
  note_items jsonb not null default '[]'::jsonb,
  quiz jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, course_id, lesson_key)
);

-- Заметка к курсу и пользовательские блоки.
create table if not exists public.course_notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  note text,
  note_items jsonb not null default '[]'::jsonb,
  blocks jsonb not null default '[]'::jsonb,
  term jsonb,
  annotations jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, course_id)
);

-- Настройки AI и зашифрованные ключи провайдеров: одна строка на пользователя.
-- Ключи шифруются мастер-ключом из Supabase Vault через RPC-функции ниже.
create table if not exists public.ai_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{"profiles":[],"activeProvider":null,"secrets":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.ai_settings add column if not exists settings jsonb not null
  default '{"profiles":[],"activeProvider":null,"secrets":[]}'::jsonb;

alter table public.ai_settings enable row level security;
alter table public.ai_settings force row level security;

drop policy if exists "ai_settings owner" on public.ai_settings;
create policy "ai_settings owner" on public.ai_settings
  for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Мастер-ключ шифрования AI-секретов хранится в Supabase Vault, а не в таблице.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'pointer_ai_settings_key') then
    perform vault.create_secret(
      encode(gen_random_bytes(32), 'hex'),
      'pointer_ai_settings_key',
      'Pointer: ключ шифрования AI-провайдеров'
    );
  end if;
end
$$;

-- Расписание: когда учить конкретный урок.
create table if not exists public.schedule (
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  lesson_key text not null,
  due_date date not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, course_id, lesson_key)
);

-- Идемпотентная миграция уже существующих таблиц.
alter table public.courses add column if not exists deleted_at timestamptz;
alter table public.courses add column if not exists client_id text;
alter table public.lesson_progress add column if not exists deleted_at timestamptz;
alter table public.lesson_progress add column if not exists note_items jsonb not null default '[]'::jsonb;
alter table public.course_notes add column if not exists deleted_at timestamptz;
alter table public.course_notes add column if not exists note_items jsonb not null default '[]'::jsonb;
alter table public.course_notes add column if not exists term jsonb;
alter table public.course_notes add column if not exists annotations jsonb not null default '[]'::jsonb;
alter table public.schedule add column if not exists deleted_at timestamptz;

-- client_id сохраняет исходный строковый ID приложения (например, ID демо-курса),
-- тогда как первичный id остаётся UUID для внешних ключей.
update public.courses set client_id = id::text where client_id is null;
alter table public.courses alter column client_id set not null;
create unique index if not exists courses_user_client_id_uidx
  on public.courses (user_id, client_id);

-- updated_at ставит сервер; синхронизация использует его для защиты от гонок записи.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists courses_touch_updated_at on public.courses;
create trigger courses_touch_updated_at
  before update on public.courses
  for each row execute function public.touch_updated_at();

drop trigger if exists lesson_progress_touch_updated_at on public.lesson_progress;
create trigger lesson_progress_touch_updated_at
  before update on public.lesson_progress
  for each row execute function public.touch_updated_at();

drop trigger if exists course_notes_touch_updated_at on public.course_notes;
create trigger course_notes_touch_updated_at
  before update on public.course_notes
  for each row execute function public.touch_updated_at();

drop trigger if exists ai_settings_touch_updated_at on public.ai_settings;
create trigger ai_settings_touch_updated_at
  before update on public.ai_settings
  for each row execute function public.touch_updated_at();

drop trigger if exists schedule_touch_updated_at on public.schedule;
create trigger schedule_touch_updated_at
  before update on public.schedule
  for each row execute function public.touch_updated_at();

-- Ключи AI-провайдеров шифруются мастер-ключом из Supabase Vault.
-- В таблице ai_settings хранится только encryptedKey, а apiKey возвращается
-- авторизованному владельцу через security definer RPC.
create or replace function public.load_ai_settings()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  uid uuid := auth.uid();
  raw jsonb;
  row_version text;
  master_key text;
  item jsonb;
  out_item jsonb;
  out_secrets jsonb := '[]'::jsonb;
  encrypted text;
  decrypted text;
  legacy_plaintext boolean := false;
begin
  if uid is null then
    raise exception 'Требуется вход в аккаунт.' using errcode = '28000';
  end if;

  select decrypted_secret into master_key
    from vault.decrypted_secrets
    where name = 'pointer_ai_settings_key'
    limit 1;
  if master_key is null then
    raise exception 'Ключ шифрования AI-настроек не создан. Примените supabase/schema.sql.';
  end if;

  select settings, updated_at::text into raw, row_version
    from public.ai_settings
    where user_id = uid;
  if raw is null then
    return jsonb_build_object(
      'profiles', '[]'::jsonb,
      'activeProvider', null,
      'secrets', '[]'::jsonb,
      'version', null
    );
  end if;

  for item in select value from jsonb_array_elements(coalesce(raw->'secrets', '[]'::jsonb))
  loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'Повреждён список AI-секретов.';
    end if;
    encrypted := item->>'encryptedKey';
    if encrypted is not null and encrypted <> '' then
      if left(encrypted, 3) = 'v1:' then
        decrypted := pgp_sym_decrypt(decode(substr(encrypted, 4), 'base64'), master_key);
      else
        decrypted := pgp_sym_decrypt(decode(encrypted, 'base64'), master_key);
      end if;
      if left(decrypted, length(uid::text) + 1) <> (uid::text || ':') then
        raise exception 'AI-секрет не принадлежит этому аккаунту.';
      end if;
      out_item := (item - 'encryptedKey') || jsonb_build_object(
        'apiKey', substr(decrypted, length(uid::text) + 2)
      );
    elsif item ? 'apiKey' then
      if item->>'apiKey' is not null then
        legacy_plaintext := true;
      end if;
      out_item := item - 'encryptedKey';
    else
      out_item := (item - 'encryptedKey') || jsonb_build_object('apiKey', null);
    end if;
    out_secrets := out_secrets || jsonb_build_array(out_item);
  end loop;

  -- Старые строки с открытым apiKey перешифровываются при первом чтении.
  if legacy_plaintext then
    perform public.save_ai_settings(raw, row_version);
    select updated_at::text into row_version
      from public.ai_settings
      where user_id = uid;
  end if;

  return jsonb_set(
    jsonb_set(raw, '{secrets}', out_secrets, true),
    '{version}', to_jsonb(row_version), true
  );
end;
$$;

drop function if exists public.save_ai_settings(jsonb);

create or replace function public.save_ai_settings(
  p_settings jsonb,
  p_expected_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  uid uuid := auth.uid();
  current_version text;
  new_version text;
  master_key text;
  item jsonb;
  out_item jsonb;
  out_secrets jsonb := '[]'::jsonb;
  secret_value text;
  profiles jsonb;
  active_provider jsonb;
  sanitized jsonb;
begin
  if uid is null then
    raise exception 'Требуется вход в аккаунт.' using errcode = '28000';
  end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'Некорректный формат AI-настроек.';
  end if;
  if p_settings->'profiles' is not null and jsonb_typeof(p_settings->'profiles') <> 'array' then
    raise exception 'Некорректный список AI-профилей.';
  end if;
  if p_settings->'secrets' is not null and jsonb_typeof(p_settings->'secrets') <> 'array' then
    raise exception 'Некорректный список AI-секретов.';
  end if;

  select updated_at::text into current_version
    from public.ai_settings
    where user_id = uid
    for update;
  if current_version is distinct from p_expected_version then
    raise exception 'AI_SETTINGS_CONFLICT' using errcode = '40001';
  end if;

  select decrypted_secret into master_key
    from vault.decrypted_secrets
    where name = 'pointer_ai_settings_key'
    limit 1;
  if master_key is null then
    raise exception 'Ключ шифрования AI-настроек не создан. Примените supabase/schema.sql.';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_settings->'secrets', '[]'::jsonb))
  loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'Повреждён список AI-секретов.';
    end if;
    secret_value := nullif(trim(item->>'apiKey'), '');
    if secret_value is not null then
      out_item := (item - 'apiKey' - 'encryptedKey') || jsonb_build_object(
        'encryptedKey',
        'v1:' || encode(pgp_sym_encrypt(uid::text || ':' || secret_value, master_key), 'base64')
      );
    else
      out_item := (item - 'apiKey' - 'encryptedKey') || jsonb_build_object('encryptedKey', null);
    end if;
    out_secrets := out_secrets || jsonb_build_array(out_item);
  end loop;

  profiles := coalesce(p_settings->'profiles', '[]'::jsonb);
  if p_settings ? 'activeProvider' then
    if jsonb_typeof(p_settings->'activeProvider') not in ('string', 'null') then
      raise exception 'Некорректный активный AI-провайдер.';
    end if;
    active_provider := p_settings->'activeProvider';
  else
    active_provider := 'null'::jsonb;
  end if;

  sanitized := jsonb_build_object(
    'profiles', profiles,
    'activeProvider', active_provider,
    'secrets', out_secrets
  );

  if current_version is null then
    insert into public.ai_settings (user_id, settings)
    values (uid, sanitized)
    returning updated_at::text into new_version;
  else
    update public.ai_settings
      set settings = sanitized
      where user_id = uid
      returning updated_at::text into new_version;
  end if;

  return jsonb_build_object('version', new_version);
end;
$$;

-- RLS: включён и принудителен, включая владельца таблицы.
alter table public.courses enable row level security;
alter table public.courses force row level security;
alter table public.lesson_progress enable row level security;
alter table public.lesson_progress force row level security;
alter table public.course_notes enable row level security;
alter table public.course_notes force row level security;
alter table public.schedule enable row level security;
alter table public.schedule force row level security;

drop policy if exists "courses owner" on public.courses;
create policy "courses owner" on public.courses
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "lesson_progress owner" on public.lesson_progress;
create policy "lesson_progress owner" on public.lesson_progress
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "course_notes owner" on public.course_notes;
create policy "course_notes owner" on public.course_notes
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "schedule owner" on public.schedule;
create policy "schedule owner" on public.schedule
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Гранты: anon не получает доступ к таблицам, вошедший пользователь — получает,
-- но видит только свои строки благодаря RLS.
revoke all on table public.courses from anon;
revoke all on table public.lesson_progress from anon;
revoke all on table public.course_notes from anon;
revoke all on table public.ai_settings from anon, authenticated;
revoke all on table public.schedule from anon;

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.courses to authenticated;
grant select, insert, update, delete on table public.lesson_progress to authenticated;
grant select, insert, update, delete on table public.course_notes to authenticated;
grant select, insert, update, delete on table public.schedule to authenticated;
grant all on table public.courses, public.lesson_progress, public.course_notes, public.ai_settings, public.schedule
  to service_role;

revoke all on function public.load_ai_settings() from public;
revoke all on function public.save_ai_settings(jsonb, text) from public;
grant execute on function public.load_ai_settings() to authenticated, service_role;
grant execute on function public.save_ai_settings(jsonb, text) to authenticated, service_role;

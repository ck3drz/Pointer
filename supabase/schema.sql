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

-- ============================================================================
-- Telegram-напоминания
-- ============================================================================

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'pointer_telegram_projection_key') then
    perform vault.create_secret(
      encode(gen_random_bytes(32), 'hex'),
      'pointer_telegram_projection_key',
      'Pointer: ключ шифрования Telegram-проекций'
    );
  end if;
  if not exists (select 1 from vault.secrets where name = 'pointer_telegram_cron_secret') then
    perform vault.create_secret(
      encode(gen_random_bytes(32), 'hex'),
      'pointer_telegram_cron_secret',
      'Pointer: секрет внешнего cron для Telegram'
    );
  end if;
end
$$;

create table if not exists public.telegram_link_tokens (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists telegram_link_tokens_user_idx
  on public.telegram_link_tokens (user_id);

create table if not exists public.telegram_subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  chat_id bigint not null unique,
  timezone text not null default 'Europe/Moscow',
  morning_time time not null default '09:00',
  evening_time time not null default '21:00',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.telegram_daily_plans (
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_date date not null,
  payload text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, plan_date)
);

create table if not exists public.telegram_deliveries (
  user_id uuid not null references auth.users (id) on delete cascade,
  reminder_date date not null,
  kind text not null check (kind in ('morning', 'evening')),
  sent_at timestamptz not null default now(),
  primary key (user_id, reminder_date, kind)
);

drop trigger if exists telegram_subscriptions_touch_updated_at on public.telegram_subscriptions;
create trigger telegram_subscriptions_touch_updated_at
  before update on public.telegram_subscriptions
  for each row execute function public.touch_updated_at();

drop trigger if exists telegram_daily_plans_touch_updated_at on public.telegram_daily_plans;
create trigger telegram_daily_plans_touch_updated_at
  before update on public.telegram_daily_plans
  for each row execute function public.touch_updated_at();

alter table public.telegram_link_tokens enable row level security;
alter table public.telegram_subscriptions enable row level security;
alter table public.telegram_daily_plans enable row level security;
alter table public.telegram_deliveries enable row level security;

drop policy if exists "telegram_subscriptions owner" on public.telegram_subscriptions;
create policy "telegram_subscriptions owner" on public.telegram_subscriptions
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on table public.telegram_link_tokens from public, anon, authenticated;
revoke all on table public.telegram_subscriptions from public, anon, authenticated;
revoke all on table public.telegram_daily_plans from public, anon, authenticated;
revoke all on table public.telegram_deliveries from public, anon, authenticated;

grant usage on schema public to anon, authenticated;
grant all on table public.telegram_link_tokens, public.telegram_subscriptions,
  public.telegram_daily_plans, public.telegram_deliveries
  to service_role;

create or replace function public.telegram_cron_secret_ok(p_secret text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  v_secret text;
begin
  select ds.decrypted_secret into v_secret
    from vault.decrypted_secrets ds
    where ds.name = 'pointer_telegram_cron_secret'
    limit 1;
  return v_secret is not null
    and p_secret is not null
    and encode(digest(p_secret, 'sha256'), 'hex') = encode(digest(v_secret, 'sha256'), 'hex');
end;
$$;

create or replace function public.create_telegram_link_token()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_token text;
  v_expires timestamptz := now() + interval '10 minutes';
begin
  if v_uid is null then
    raise exception 'Требуется вход в аккаунт.' using errcode = '28000';
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  delete from public.telegram_link_tokens t
    where t.user_id = v_uid and (t.used_at is not null or t.expires_at < now());
  insert into public.telegram_link_tokens (token_hash, user_id, expires_at)
    values (encode(digest(v_token, 'sha256'), 'hex'), v_uid, v_expires);

  return jsonb_build_object('token', v_token, 'expiresAt', v_expires);
end;
$$;

create or replace function public.get_telegram_subscription()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  sub public.telegram_subscriptions%rowtype;
begin
  if v_uid is null then
    raise exception 'Требуется вход в аккаунт.' using errcode = '28000';
  end if;

  select * into sub from public.telegram_subscriptions s where s.user_id = v_uid;
  if sub.user_id is null then
    return jsonb_build_object(
      'linked', false,
      'enabled', false,
      'timezone', 'Europe/Moscow',
      'morningTime', '09:00',
      'eveningTime', '21:00'
    );
  end if;

  return jsonb_build_object(
    'linked', true,
    'enabled', sub.enabled,
    'timezone', sub.timezone,
    'morningTime', to_char(sub.morning_time, 'HH24:MI'),
    'eveningTime', to_char(sub.evening_time, 'HH24:MI')
  );
end;
$$;

create or replace function public.update_telegram_settings(
  p_enabled boolean,
  p_timezone text,
  p_morning_time text,
  p_evening_time text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Требуется вход в аккаунт.' using errcode = '28000';
  end if;
  if p_timezone is null or not exists (select 1 from pg_timezone_names z where z.name = p_timezone) then
    raise exception 'Неизвестный часовой пояс.';
  end if;
  if p_morning_time is null or p_morning_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or p_evening_time is null or p_evening_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Время должно быть в формате ЧЧ:ММ.';
  end if;
  if p_morning_time::time >= p_evening_time::time then
    raise exception 'Утреннее напоминание должно быть раньше вечернего.';
  end if;

  update public.telegram_subscriptions s
    set enabled = coalesce(p_enabled, s.enabled),
        timezone = p_timezone,
        morning_time = p_morning_time::time,
        evening_time = p_evening_time::time,
        updated_at = now()
    where s.user_id = v_uid;
  if not found then
    raise exception 'Telegram ещё не привязан.';
  end if;

  return public.get_telegram_subscription();
end;
$$;

create or replace function public.unlink_telegram()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Требуется вход в аккаунт.' using errcode = '28000';
  end if;

  delete from public.telegram_daily_plans p where p.user_id = v_uid;
  delete from public.telegram_deliveries d where d.user_id = v_uid;
  delete from public.telegram_link_tokens t where t.user_id = v_uid;
  delete from public.telegram_subscriptions s where s.user_id = v_uid;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.save_telegram_daily_plans(p_plans jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
  v_item jsonb;
  v_lesson jsonb;
  v_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Требуется вход в аккаунт.' using errcode = '28000';
  end if;
  if p_plans is null or jsonb_typeof(p_plans) <> 'array' then
    raise exception 'Ожидается массив планов.';
  end if;
  if jsonb_array_length(p_plans) > 35 then
    raise exception 'Слишком много дней в проекции.';
  end if;

  select ds.decrypted_secret into v_key
    from vault.decrypted_secrets ds
    where ds.name = 'pointer_telegram_projection_key'
    limit 1;
  if v_key is null then
    raise exception 'Ключ шифрования Telegram-проекции не создан.';
  end if;

  for v_item in select value from jsonb_array_elements(p_plans) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'План дня должен быть объектом.';
    end if;
    if coalesce(v_item->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Неверная дата плана.';
    end if;
    perform (v_item->>'date')::date;
    if jsonb_typeof(v_item->'lessons') <> 'array' then
      raise exception 'lessons должен быть массивом.';
    end if;
    if jsonb_array_length(v_item->'lessons') > 100 then
      raise exception 'Слишком много уроков в плане дня.';
    end if;

    for v_lesson in select value from jsonb_array_elements(v_item->'lessons') loop
      if jsonb_typeof(v_lesson) <> 'object' then
        raise exception 'Урок плана должен быть объектом.';
      end if;
      if coalesce(v_lesson->>'courseId', '') = '' or coalesce(v_lesson->>'lessonKey', '') = '' then
        raise exception 'В уроке плана нет идентификаторов.';
      end if;
      if coalesce(v_lesson->>'courseTitle', '') = '' or coalesce(v_lesson->>'lessonTitle', '') = '' then
        raise exception 'В уроке плана нет названия.';
      end if;
      if jsonb_typeof(v_lesson->'minutes') <> 'number' then
        raise exception 'minutes должен быть числом.';
      end if;
      if jsonb_typeof(v_lesson->'done') <> 'boolean' then
        raise exception 'done должен быть boolean.';
      end if;
      if v_lesson ? 'skills' and jsonb_typeof(v_lesson->'skills') <> 'array' then
        raise exception 'skills должен быть массивом.';
      end if;
    end loop;
    v_count := v_count + 1;
  end loop;

  delete from public.telegram_daily_plans p where p.user_id = v_uid;
  for v_item in select value from jsonb_array_elements(p_plans) loop
    insert into public.telegram_daily_plans (user_id, plan_date, payload, updated_at)
    values (
      v_uid,
      (v_item->>'date')::date,
      encode(pgp_sym_encrypt(v_item::text, v_key), 'base64'),
      now()
    );
  end loop;

  return jsonb_build_object('saved', v_count);
end;
$$;

create or replace function public.bind_telegram_chat(p_token text, p_chat_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  v_hash text;
  v_uid uuid;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_chat_id is null or p_chat_id <= 0 then
    raise exception 'Ссылка недействительна или устарела.';
  end if;

  v_hash := encode(digest(p_token, 'sha256'), 'hex');
  update public.telegram_link_tokens t
    set used_at = now()
    where t.token_hash = v_hash
      and t.used_at is null
      and t.expires_at > now()
    returning t.user_id into v_uid;
  if v_uid is null then
    raise exception 'Ссылка недействительна или устарела.';
  end if;

  if exists (
    select 1 from public.telegram_subscriptions s
    where s.chat_id = p_chat_id and s.user_id <> v_uid
  ) then
    raise exception 'Этот чат уже привязан к другому аккаунту.';
  end if;

  insert into public.telegram_subscriptions (user_id, chat_id)
    values (v_uid, p_chat_id)
    on conflict (user_id) do update
      set chat_id = excluded.chat_id,
          updated_at = now();

  delete from public.telegram_link_tokens t where t.user_id = v_uid and t.used_at is null;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.get_due_telegram_reminders(p_secret text)
returns table (
  user_id uuid,
  chat_id bigint,
  kind text,
  reminder_date date,
  plan jsonb,
  tomorrow jsonb
)
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
declare
  sub record;
  v_now timestamp;
  v_date date;
  v_time time;
  v_kind text;
  v_key text;
  v_plan_text text;
  v_tomorrow_text text;
  v_plan jsonb;
  v_tomorrow jsonb;
  v_all_done boolean;
begin
  if not public.telegram_cron_secret_ok(p_secret) then
    raise exception 'Неверный секрет cron.' using errcode = '28000';
  end if;

  select ds.decrypted_secret into v_key
    from vault.decrypted_secrets ds
    where ds.name = 'pointer_telegram_projection_key'
    limit 1;
  if v_key is null then
    raise exception 'Ключ шифрования Telegram-проекции не создан.';
  end if;

  for sub in select * from public.telegram_subscriptions s where s.enabled = true order by s.user_id loop
    v_now := now() at time zone sub.timezone;
    v_date := v_now::date;
    v_time := v_now::time;
    v_kind := null;

    if v_time >= sub.evening_time then
      v_kind := 'evening';
    elsif v_time >= sub.morning_time then
      v_kind := 'morning';
    end if;
    if v_kind is null then
      continue;
    end if;

    if exists (
      select 1 from public.telegram_deliveries d
      where d.user_id = sub.user_id
        and d.reminder_date = v_date
        and d.kind = v_kind
    ) then
      continue;
    end if;

    select p.payload into v_plan_text
      from public.telegram_daily_plans p
      where p.user_id = sub.user_id and p.plan_date = v_date;
    if v_plan_text is null then
      continue;
    end if;
    v_plan := pgp_sym_decrypt(decode(v_plan_text, 'base64'), v_key)::jsonb;
    if jsonb_typeof(v_plan->'lessons') <> 'array'
       or jsonb_array_length(v_plan->'lessons') = 0 then
      continue;
    end if;

    v_tomorrow := null;
    if v_kind = 'evening' then
      select bool_and(coalesce((lesson->>'done')::boolean, false)) into v_all_done
        from jsonb_array_elements(v_plan->'lessons') lesson;
      if coalesce(v_all_done, false) then
        select p.payload into v_tomorrow_text
          from public.telegram_daily_plans p
          where p.user_id = sub.user_id and p.plan_date = v_date + 1;
        if v_tomorrow_text is not null then
          v_tomorrow := pgp_sym_decrypt(decode(v_tomorrow_text, 'base64'), v_key)::jsonb;
          if jsonb_typeof(v_tomorrow->'lessons') <> 'array'
             or jsonb_array_length(v_tomorrow->'lessons') = 0 then
            v_tomorrow := null;
          end if;
        end if;
      end if;
    end if;

    user_id := sub.user_id;
    chat_id := sub.chat_id;
    kind := v_kind;
    reminder_date := v_date;
    plan := v_plan;
    tomorrow := v_tomorrow;
    return next;
  end loop;
end;
$$;

create or replace function public.mark_telegram_reminder_sent(
  p_secret text,
  p_user_id uuid,
  p_reminder_date date,
  p_kind text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault, pg_temp
as $$
begin
  if not public.telegram_cron_secret_ok(p_secret) then
    raise exception 'Неверный секрет cron.' using errcode = '28000';
  end if;
  if p_kind not in ('morning', 'evening') or p_user_id is null or p_reminder_date is null then
    raise exception 'Неверные данные доставки.';
  end if;

  insert into public.telegram_deliveries (user_id, reminder_date, kind)
    values (p_user_id, p_reminder_date, p_kind)
    on conflict (user_id, reminder_date, kind) do nothing;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.telegram_cron_secret_ok(text) from public, anon, authenticated;
revoke all on function public.create_telegram_link_token() from public, anon;
revoke all on function public.get_telegram_subscription() from public, anon;
revoke all on function public.update_telegram_settings(boolean, text, text, text) from public, anon;
revoke all on function public.unlink_telegram() from public, anon;
revoke all on function public.save_telegram_daily_plans(jsonb) from public, anon;
revoke all on function public.bind_telegram_chat(text, bigint) from public, authenticated;
revoke all on function public.get_due_telegram_reminders(text) from public, authenticated;
revoke all on function public.mark_telegram_reminder_sent(text, uuid, date, text) from public, authenticated;

grant execute on function public.create_telegram_link_token() to authenticated, service_role;
grant execute on function public.get_telegram_subscription() to authenticated, service_role;
grant execute on function public.update_telegram_settings(boolean, text, text, text) to authenticated, service_role;
grant execute on function public.unlink_telegram() to authenticated, service_role;
grant execute on function public.save_telegram_daily_plans(jsonb) to authenticated, service_role;
grant execute on function public.bind_telegram_chat(text, bigint) to anon, service_role;
grant execute on function public.get_due_telegram_reminders(text) to anon, service_role;
grant execute on function public.mark_telegram_reminder_sent(text, uuid, date, text) to anon, service_role;

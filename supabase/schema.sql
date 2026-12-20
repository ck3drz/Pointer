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

-- Настройки AI и ключи провайдеров: одна строка на пользователя.
create table if not exists public.ai_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{"profiles":[],"activeProvider":null,"secrets":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.ai_settings add column if not exists settings jsonb not null
  default '{"profiles":[],"activeProvider":null,"secrets":[]}'::jsonb;

drop trigger if exists ai_settings_touch_updated_at on public.ai_settings;
create trigger ai_settings_touch_updated_at
  before update on public.ai_settings
  for each row execute function public.touch_updated_at();

alter table public.ai_settings enable row level security;
alter table public.ai_settings force row level security;

drop policy if exists "ai_settings owner" on public.ai_settings;
create policy "ai_settings owner" on public.ai_settings
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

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

drop trigger if exists schedule_touch_updated_at on public.schedule;
create trigger schedule_touch_updated_at
  before update on public.schedule
  for each row execute function public.touch_updated_at();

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
revoke all on table public.ai_settings from anon;
revoke all on table public.schedule from anon;

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.courses to authenticated;
grant select, insert, update, delete on table public.lesson_progress to authenticated;
grant select, insert, update, delete on table public.course_notes to authenticated;
grant select, insert, update, delete on table public.ai_settings to authenticated;
grant select, insert, update, delete on table public.schedule to authenticated;
grant all on table public.courses, public.lesson_progress, public.course_notes, public.ai_settings, public.schedule
  to service_role;

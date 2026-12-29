-- ============================================================
--  Vixel – Supabase schema
--  Zkopíruj celý soubor do Supabase -> SQL Editor -> Run.
--  Skript je idempotentní (můžeš ho spustit opakovaně).
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. PROFILY UŽIVATELŮ
--    credits = 10 zdarma pro každého nového uživatele
--    api_token = unikátní párovací klíč pro Roblox Studio plugin
-- ------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  email            text,
  full_name        text,
  avatar_url       text,
  credits          integer not null default 10 check (credits >= 0),
  api_token        text not null unique default ('bf_' || encode(gen_random_bytes(16), 'hex')),
  plan             text not null default 'free',
  plugin_last_seen timestamptz,
  scene_context    jsonb not null default '[]'::jsonb,
  created_at       timestamptz not null default now()
);

-- Doplnění sloupce scene_context i do už existující tabulky (idempotentní).
alter table public.profiles
  add column if not exists scene_context jsonb not null default '[]'::jsonb;

-- ------------------------------------------------------------
-- 2. HISTORIE AI CHATU
-- ------------------------------------------------------------
create table if not exists public.chat_messages (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null check (role in ('user', 'assistant')),
  content    text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_user_idx
  on public.chat_messages (user_id, created_at desc);

-- ------------------------------------------------------------
-- 3. PŘÍKAZY PRO ROBLOX STUDIO PLUGIN
--    status: pending -> delivered -> done | error
-- ------------------------------------------------------------
create table if not exists public.plugin_commands (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  prompt       text,
  actions      jsonb not null default '[]'::jsonb,
  status       text not null default 'pending' check (status in ('pending', 'delivered', 'done', 'error')),
  created_at   timestamptz not null default now(),
  delivered_at timestamptz
);

create index if not exists plugin_commands_pending_idx
  on public.plugin_commands (user_id, status, id);

-- ------------------------------------------------------------
-- 4. CHYBY Z OUTPUTU ROBLOX STUDIA
-- ------------------------------------------------------------
create table if not exists public.plugin_errors (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  command_id bigint references public.plugin_commands (id) on delete set null,
  message    text not null,
  context    text,
  created_at timestamptz not null default now()
);

create index if not exists plugin_errors_user_idx
  on public.plugin_errors (user_id, created_at desc);

-- ------------------------------------------------------------
-- 5. AUTOMATICKÉ VYTVOŘENÍ PROFILU PO REGISTRACI
-- ------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Doplnění profilů pro uživatele, kteří už v auth.users existují
insert into public.profiles (id, email, full_name, avatar_url)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
  u.raw_user_meta_data ->> 'avatar_url'
from auth.users u
on conflict (id) do nothing;

-- ------------------------------------------------------------
-- 6. RLS – uživatel vidí jen svoje data
--    Zápisy do commands/errors dělají bezpečné funkce níže.
-- ------------------------------------------------------------
alter table public.profiles        enable row level security;
alter table public.chat_messages   enable row level security;
alter table public.plugin_commands enable row level security;
alter table public.plugin_errors   enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "chat_select_own" on public.chat_messages;
create policy "chat_select_own" on public.chat_messages
  for select using (auth.uid() = user_id);

drop policy if exists "chat_insert_own" on public.chat_messages;
create policy "chat_insert_own" on public.chat_messages
  for insert with check (auth.uid() = user_id);

drop policy if exists "chat_delete_own" on public.chat_messages;
create policy "chat_delete_own" on public.chat_messages
  for delete using (auth.uid() = user_id);

drop policy if exists "commands_select_own" on public.plugin_commands;
create policy "commands_select_own" on public.plugin_commands
  for select using (auth.uid() = user_id);

drop policy if exists "commands_insert_own" on public.plugin_commands;
create policy "commands_insert_own" on public.plugin_commands
  for insert with check (auth.uid() = user_id);

drop policy if exists "errors_select_own" on public.plugin_errors;
create policy "errors_select_own" on public.plugin_errors
  for select using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- 7. FUNKCE
-- ------------------------------------------------------------

-- Odečte 1 kredit přihlášenému uživateli. Vrací nový stav kreditů,
-- nebo NULL, když uživatel nemá žádný kredit.
create or replace function public.consume_credit()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_credits integer;
begin
  if auth.uid() is null then
    return null;
  end if;

  update public.profiles
     set credits = credits - 1
   where id = auth.uid()
     and credits > 0
  returning credits into v_credits;

  return v_credits;
end;
$$;

-- Vrátí 1 kredit (např. když AI volání selže).
create or replace function public.refund_credit()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_credits integer;
begin
  if auth.uid() is null then
    return null;
  end if;

  update public.profiles
     set credits = credits + 1
   where id = auth.uid()
  returning credits into v_credits;

  return v_credits;
end;
$$;

-- Plugin se ptá na nové příkazy pomocí párovacího klíče.
-- Vrací všechny čekající příkazy a označí je jako doručené.
create or replace function public.plugin_poll(p_token text)
returns setof public.plugin_commands
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  if p_token is null or length(trim(p_token)) < 8 then
    return;
  end if;

  select id into v_user from public.profiles where api_token = p_token;
  if v_user is null then
    return;
  end if;

  update public.profiles set plugin_last_seen = now() where id = v_user;

  return query
    with claimed as (
      update public.plugin_commands c
         set status = 'delivered',
             delivered_at = now()
       where c.user_id = v_user
         and c.status = 'pending'
      returning c.*
    )
    select * from claimed order by id asc;
end;
$$;

-- Plugin hlásí chybu z Outputu. Volitelně označí příkaz jako error.
create or replace function public.plugin_report_error(
  p_token text,
  p_message text,
  p_context text default null,
  p_command_id bigint default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  select id into v_user from public.profiles where api_token = p_token;
  if v_user is null then
    return false;
  end if;

  insert into public.plugin_errors (user_id, command_id, message, context)
  values (v_user, p_command_id, left(coalesce(p_message, 'Neznámá chyba'), 2000), left(p_context, 1000));

  if p_command_id is not null then
    update public.plugin_commands
       set status = 'error'
     where id = p_command_id and user_id = v_user;
  end if;

  return true;
end;
$$;

-- Plugin potvrdí úspěšné vykonání příkazu (pro živý log na dashboardu).
create or replace function public.plugin_ack(
  p_token text,
  p_command_id bigint,
  p_status text default 'done'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  select id into v_user from public.profiles where api_token = p_token;
  if v_user is null then
    return false;
  end if;

  update public.plugin_commands
     set status = case when p_status = 'error' then 'error' else 'done' end
   where id = p_command_id and user_id = v_user;

  return true;
end;
$$;

-- Plugin pošle seznam objektů ve Workspace (název, pozice, rozměry).
-- Uloží se do profiles.scene_context a AI ho dostane jako kontext.
create or replace function public.plugin_scene(p_token text, p_scene jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  select id into v_user from public.profiles where api_token = p_token;
  if v_user is null then
    return false;
  end if;

  update public.profiles
     set scene_context = coalesce(p_scene, '[]'::jsonb)
   where id = v_user;

  return true;
end;
$$;

-- Zajistí, že přihlášený uživatel má v profiles svůj řádek.
-- Když chybí (např. účet vznikl před spuštěním schématu), vytvoří ho.
-- Volá ho /api/state a /api/generate při každém načtení dashboardu.
create or replace function public.ensure_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_user is null then
    return null;
  end if;

  insert into public.profiles (id, email, full_name, avatar_url)
  select
    u.id,
    u.email,
    coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
    u.raw_user_meta_data ->> 'avatar_url'
  from auth.users u
  where u.id = v_user
  on conflict (id) do nothing;

  select * into v_profile from public.profiles where id = v_user;
  return v_profile;
end;
$$;

-- ------------------------------------------------------------
-- 8. PRÁVA PRO ANON / AUTHENTICATED ROLE
-- ------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, delete on public.chat_messages to authenticated;
grant select, insert on public.plugin_commands to authenticated;
grant select on public.plugin_errors to authenticated;

grant execute on function public.ensure_profile() to authenticated;
grant execute on function public.consume_credit() to authenticated;
grant execute on function public.refund_credit() to authenticated;
grant execute on function public.plugin_poll(text) to anon, authenticated;
grant execute on function public.plugin_report_error(text, text, text, bigint) to anon, authenticated;
grant execute on function public.plugin_ack(text, bigint, text) to anon, authenticated;
grant execute on function public.plugin_scene(text, jsonb) to anon, authenticated;

-- Hotovo.

-- ------------------------------------------------------------
-- 9. ROBLOX PŘEZDÍVKA + STRIPE PLATBY
-- ------------------------------------------------------------
alter table public.profiles
  add column if not exists roblox_username text;

-- Uloží Roblox přezdívku přihlášenému uživateli.
create or replace function public.set_roblox_username(p_username text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  update public.profiles
     set roblox_username = left(trim(coalesce(p_username, '')), 20)
   where id = auth.uid();

  return true;
end;
$$;

-- Po zaplacení Stripe Checkout: nastaví tarif a přičte kredity.
create or replace function public.apply_stripe_purchase(
  p_user_id uuid,
  p_plan text,
  p_credits integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    return false;
  end if;

  update public.profiles
     set plan = p_plan,
         credits = credits + greatest(coalesce(p_credits, 0), 0)
   where id = p_user_id;

  return found;
end;
$$;

grant execute on function public.set_roblox_username(text) to authenticated;
grant execute on function public.apply_stripe_purchase(uuid, text, integer) to anon, authenticated;

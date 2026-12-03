-- =====================================================================
-- FitSync Elite v2.1 — Supabase setup (run once in the SQL Editor)
-- Private-by-default data, invite-only squads, row-level security.
-- Safe to re-run.
-- =====================================================================

-- ---------- Tables ----------
create table if not exists public.fs_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Athlete'
    check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table if not exists public.fs_squads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 50),
  invite_code text not null unique,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.fs_squad_members (
  squad_id uuid not null references public.fs_squads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  share_logs boolean not null default true,
  joined_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);

create table if not exists public.fs_meals (
  id text not null check (char_length(id) <= 64),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  cat text not null check (cat in ('Breakfast','Lunch','Dinner','Snack')),
  name text not null check (char_length(name) <= 120),
  cals numeric(8,1) not null check (cals between 0 and 20000),
  pro  numeric(7,1) not null default 0 check (pro  between 0 and 2000),
  carb numeric(7,1) not null default 0 check (carb between 0 and 2000),
  fat  numeric(7,1) not null default 0 check (fat  between 0 and 2000),
  fib  numeric(7,1) not null default 0 check (fib  between 0 and 2000),
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.fs_lifts (
  id text not null check (char_length(id) <= 64),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  name text not null check (char_length(name) <= 120),
  muscle text not null check (char_length(muscle) <= 40),
  sets int not null check (sets between 1 and 100),
  reps int not null check (reps between 0 and 1000),
  weight numeric(7,1) not null check (weight between 0 and 3000),
  rpe numeric(3,1) check (rpe between 1 and 10),
  joint smallint not null default 0 check (joint between 0 and 10),
  notes text not null default '' check (char_length(notes) <= 500),
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.fs_user_state (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (char_length(key) <= 60),
  payload jsonb not null check (pg_column_size(payload) < 262144),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- v2.1: nutrient columns on meals (safe to re-run; skipped if already present)
alter table public.fs_meals add column if not exists sugar   numeric(7,1) not null default 0 check (sugar   between 0 and 5000);
alter table public.fs_meals add column if not exists sodium  numeric(8,1) not null default 0 check (sodium  between 0 and 50000);
alter table public.fs_meals add column if not exists iron    numeric(7,1) not null default 0 check (iron    between 0 and 1000);
alter table public.fs_meals add column if not exists calcium numeric(8,1) not null default 0 check (calcium between 0 and 50000);
alter table public.fs_meals add column if not exists b12     numeric(8,1) not null default 0 check (b12     between 0 and 100000);

create index if not exists fs_meals_user_upd  on public.fs_meals (user_id, updated_at);
create index if not exists fs_meals_user_date on public.fs_meals (user_id, date);
create index if not exists fs_lifts_user_upd  on public.fs_lifts (user_id, updated_at);
create index if not exists fs_lifts_user_date on public.fs_lifts (user_id, date);
create index if not exists fs_state_user_upd  on public.fs_user_state (user_id, updated_at);
create index if not exists fs_members_user    on public.fs_squad_members (user_id);

-- ---------- Server-side timestamps ----------
create or replace function public.fs_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists fs_meals_touch on public.fs_meals;
create trigger fs_meals_touch before insert or update on public.fs_meals
  for each row execute function public.fs_touch();
drop trigger if exists fs_lifts_touch on public.fs_lifts;
create trigger fs_lifts_touch before insert or update on public.fs_lifts
  for each row execute function public.fs_touch();
drop trigger if exists fs_state_touch on public.fs_user_state;
create trigger fs_state_touch before insert or update on public.fs_user_state
  for each row execute function public.fs_touch();

-- ---------- Helper functions (security definer avoids RLS recursion) ----------
create or replace function public.fs_is_squad_member(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.fs_squad_members
    where squad_id = sid and user_id = auth.uid()
  );
$$;

create or replace function public.fs_shares_squad_with(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.fs_squad_members me
    join public.fs_squad_members them on them.squad_id = me.squad_id
    where me.user_id = auth.uid() and them.user_id = uid
  );
$$;

create or replace function public.fs_shares_logs_with(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.fs_squad_members me
    join public.fs_squad_members them on them.squad_id = me.squad_id
    where me.user_id = auth.uid() and them.user_id = uid and them.share_logs
  );
$$;

-- ---------- Row-level security ----------
alter table public.fs_profiles      enable row level security;
alter table public.fs_squads        enable row level security;
alter table public.fs_squad_members enable row level security;
alter table public.fs_meals         enable row level security;
alter table public.fs_lifts         enable row level security;
alter table public.fs_user_state    enable row level security;

-- profiles
drop policy if exists "profiles read"   on public.fs_profiles;
drop policy if exists "profiles insert" on public.fs_profiles;
drop policy if exists "profiles update" on public.fs_profiles;
create policy "profiles read"   on public.fs_profiles for select to authenticated
  using (id = auth.uid() or public.fs_shares_squad_with(id));
create policy "profiles insert" on public.fs_profiles for insert to authenticated
  with check (id = auth.uid());
create policy "profiles update" on public.fs_profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- squads (created/joined only through the RPC functions below)
drop policy if exists "squads read"   on public.fs_squads;
drop policy if exists "squads delete" on public.fs_squads;
create policy "squads read"   on public.fs_squads for select to authenticated
  using (public.fs_is_squad_member(id));
create policy "squads delete" on public.fs_squads for delete to authenticated
  using (owner_id = auth.uid());

-- squad members
drop policy if exists "members read"   on public.fs_squad_members;
drop policy if exists "members update" on public.fs_squad_members;
drop policy if exists "members delete" on public.fs_squad_members;
create policy "members read"   on public.fs_squad_members for select to authenticated
  using (user_id = auth.uid() or public.fs_is_squad_member(squad_id));
create policy "members update" on public.fs_squad_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "members delete" on public.fs_squad_members for delete to authenticated
  using (user_id = auth.uid());

-- meals
drop policy if exists "meals read"   on public.fs_meals;
drop policy if exists "meals insert" on public.fs_meals;
drop policy if exists "meals update" on public.fs_meals;
drop policy if exists "meals delete" on public.fs_meals;
create policy "meals read"   on public.fs_meals for select to authenticated
  using (user_id = auth.uid() or public.fs_shares_logs_with(user_id));
create policy "meals insert" on public.fs_meals for insert to authenticated
  with check (user_id = auth.uid());
create policy "meals update" on public.fs_meals for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "meals delete" on public.fs_meals for delete to authenticated
  using (user_id = auth.uid());

-- lifts
drop policy if exists "lifts read"   on public.fs_lifts;
drop policy if exists "lifts insert" on public.fs_lifts;
drop policy if exists "lifts update" on public.fs_lifts;
drop policy if exists "lifts delete" on public.fs_lifts;
create policy "lifts read"   on public.fs_lifts for select to authenticated
  using (user_id = auth.uid() or public.fs_shares_logs_with(user_id));
create policy "lifts insert" on public.fs_lifts for insert to authenticated
  with check (user_id = auth.uid());
create policy "lifts update" on public.fs_lifts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "lifts delete" on public.fs_lifts for delete to authenticated
  using (user_id = auth.uid());

-- user_state (goals, schedule, body metrics): strictly private
drop policy if exists "state all" on public.fs_user_state;
create policy "state all" on public.fs_user_state for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Squad RPC functions ----------
create or replace function public.fs_create_squad(p_name text)
returns public.fs_squads
language plpgsql security definer set search_path = public as $$
declare s public.fs_squads;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if char_length(trim(coalesce(p_name,''))) = 0 then raise exception 'Squad name required'; end if;
  insert into public.fs_squads (name, invite_code, owner_id)
  values (left(trim(p_name), 50),
          upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
          auth.uid())
  returning * into s;
  insert into public.fs_squad_members (squad_id, user_id, role)
  values (s.id, auth.uid(), 'owner');
  return s;
end $$;

create or replace function public.fs_join_squad(p_code text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid; n int;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into sid from public.fs_squads
   where invite_code = upper(trim(coalesce(p_code,'')));
  if sid is null then raise exception 'Invalid invite code'; end if;
  select count(*) into n from public.fs_squad_members where squad_id = sid;
  if n >= 25 then raise exception 'This squad is full (25 members max)'; end if;
  insert into public.fs_squad_members (squad_id, user_id)
  values (sid, auth.uid()) on conflict do nothing;
  return sid;
end $$;

create or replace function public.fs_squad_members_list(p_squad uuid)
returns table (user_id uuid, display_name text, role text, share_logs boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.fs_is_squad_member(p_squad) then
    raise exception 'Not a member of this squad';
  end if;
  return query
    select m.user_id, coalesce(p.display_name, 'Athlete'), m.role, m.share_logs
    from public.fs_squad_members m
    left join public.fs_profiles p on p.id = m.user_id
    where m.squad_id = p_squad
    order by m.joined_at;
end $$;

-- Only signed-in users may call these
revoke all on function public.fs_create_squad(text)       from public, anon;
revoke all on function public.fs_join_squad(text)         from public, anon;
revoke all on function public.fs_squad_members_list(uuid) from public, anon;
revoke all on function public.fs_is_squad_member(uuid)    from public, anon;
revoke all on function public.fs_shares_squad_with(uuid)  from public, anon;
revoke all on function public.fs_shares_logs_with(uuid)   from public, anon;
grant execute on function public.fs_create_squad(text)       to authenticated;
grant execute on function public.fs_join_squad(text)         to authenticated;
grant execute on function public.fs_squad_members_list(uuid) to authenticated;
grant execute on function public.fs_is_squad_member(uuid)    to authenticated;
grant execute on function public.fs_shares_squad_with(uuid)  to authenticated;
grant execute on function public.fs_shares_logs_with(uuid)   to authenticated;

-- ---------- Realtime (live sync across your own devices) ----------
do $$ begin alter publication supabase_realtime add table public.fs_meals;      exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.fs_lifts;      exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table public.fs_user_state; exception when others then null; end $$;

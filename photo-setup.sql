-- FitSync Elite — daily limit for AI photo logging.
-- Run once in Supabase → SQL Editor. Safe to run again.

create table if not exists public.fs_ai_usage (
  day     date    not null,
  user_id uuid    not null references auth.users(id) on delete cascade,
  count   integer not null default 0,
  primary key (day, user_id)
);

-- Locked down on purpose: nobody can read or change this table directly.
-- The function below is the only way in, so people can't reset their own limit.
alter table public.fs_ai_usage enable row level security;
revoke all on public.fs_ai_usage from anon, authenticated;

create or replace function public.fs_ai_take_credit(p_user_limit integer default 30, p_global_limit integer default 300)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid   uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  total integer;
  mine  integer;
begin
  if uid is null then
    return jsonb_build_object('allowed', false, 'reason', 'auth');
  end if;

  select coalesce(sum(count), 0) into total from public.fs_ai_usage where day = today;
  if total >= p_global_limit then
    return jsonb_build_object('allowed', false, 'reason', 'global', 'used', total, 'limit', p_global_limit);
  end if;

  insert into public.fs_ai_usage (day, user_id, count) values (today, uid, 1)
  on conflict (day, user_id) do update set count = public.fs_ai_usage.count + 1
    where public.fs_ai_usage.count < p_user_limit
  returning count into mine;

  if mine is null then
    return jsonb_build_object('allowed', false, 'reason', 'user', 'limit', p_user_limit);
  end if;
  return jsonb_build_object('allowed', true, 'used', mine, 'limit', p_user_limit);
end;
$$;

revoke all on function public.fs_ai_take_credit(integer, integer) from public, anon;
grant execute on function public.fs_ai_take_credit(integer, integer) to authenticated;

-- Gives one credit back when the AI service itself fails, so only successful estimates count.
create or replace function public.fs_ai_refund_credit()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  update public.fs_ai_usage set count = greatest(count - 1, 0)
   where day = (now() at time zone 'utc')::date and user_id = auth.uid();
end;
$$;

revoke all on function public.fs_ai_refund_credit() from public, anon;
grant execute on function public.fs_ai_refund_credit() to authenticated;

notify pgrst, 'reload schema';

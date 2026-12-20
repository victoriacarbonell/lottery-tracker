-- Automatic copies of "Mis loterías", with a username and a password (no email).
-- Run this once in the SQL editor of the Supabase project set in js/config.js.
--
-- Each person has one row with their copy, encrypted in the browser with a key derived from
-- their password: the database only sees unreadable text. Row level security lets each
-- signed-in person reach their own row and nothing else.

create table if not exists public.lottery_backups (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data       text not null check (length(data) <= 25000000),  -- about 18 MB of data and photos
  updated_at timestamptz not null default now()
);

alter table public.lottery_backups enable row level security;

drop policy if exists "Own copy only" on public.lottery_backups;
create policy "Own copy only" on public.lottery_backups
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.lottery_backups from anon;
grant select, insert, update, delete on table public.lottery_backups to authenticated;

-- "Borrar mi copia y mi usuario": deletes the signed-in user, and the copy with it (cascade).
create or replace function public.lottery_delete_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function public.lottery_delete_account() from public, anon;
grant execute on function public.lottery_delete_account() to authenticated;

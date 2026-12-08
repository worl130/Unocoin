-- Classroom registration and virtual-account foundation.
-- All balances and activity are simulated. No real deposits, withdrawals or exchange execution.

create extension if not exists pgcrypto;

alter table public.profiles
  add column if not exists role text not null default 'student',
  add column if not exists account_status text not null default 'active',
  add column if not exists virtual_balance numeric(20,8) not null default 10000,
  add column if not exists created_at timestamptz not null default now();

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','student'));
alter table public.profiles drop constraint if exists profiles_account_status_check;
alter table public.profiles add constraint profiles_account_status_check check (account_status in ('active','suspended'));
alter table public.profiles drop constraint if exists profiles_virtual_balance_check;
alter table public.profiles add constraint profiles_virtual_balance_check check (virtual_balance >= 0);

create table if not exists public.classroom_invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  max_uses integer not null default 25 check (max_uses > 0),
  uses integer not null default 0 check (uses >= 0),
  expires_at timestamptz not null,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.classroom_invites enable row level security;

-- One-time email allowlist used to bootstrap the first teacher/admin safely.
create table if not exists public.classroom_admin_bootstrap (
  email text primary key,
  created_at timestamptz not null default now()
);
alter table public.classroom_admin_bootstrap enable row level security;

-- SECURITY DEFINER helper avoids recursive profile RLS checks.
create or replace function public.is_classroom_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and account_status = 'active');
$$;
revoke all on function public.is_classroom_admin() from public;
grant execute on function public.is_classroom_admin() to authenticated;

-- Students see their own profile; teachers can see the classroom roster.
drop policy if exists profiles_admin_read_roster on public.profiles;
create policy profiles_admin_read_roster on public.profiles
  for select to authenticated using (public.is_classroom_admin());

create or replace function public.check_classroom_invite(p_code text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.classroom_invites
    where code_hash = encode(extensions.digest(upper(trim(p_code)), 'sha256'), 'hex')
      and is_active and uses < max_uses and expires_at > now()
  );
$$;
revoke all on function public.check_classroom_invite(text) from public;
grant execute on function public.check_classroom_invite(text) to anon, authenticated;

create or replace function public.create_classroom_invite(p_max_uses integer default 25, p_expires_in_days integer default 30)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and account_status = 'active') then
    raise exception 'Only classroom admins can create invite codes';
  end if;
  if p_max_uses < 1 or p_max_uses > 500 or p_expires_in_days < 1 or p_expires_in_days > 365 then
    raise exception 'Invalid invite settings';
  end if;
  v_code := upper(encode(extensions.gen_random_bytes(5), 'hex'));
  insert into public.classroom_invites(code_hash, max_uses, expires_at, created_by)
  values (encode(extensions.digest(v_code, 'sha256'), 'hex'), p_max_uses, now() + make_interval(days => p_expires_in_days), auth.uid());
  return v_code;
end;
$$;
revoke all on function public.create_classroom_invite(integer, integer) from public;
grant execute on function public.create_classroom_invite(integer, integer) to authenticated;

-- New registrations must carry a valid invite. The first teacher is allowed only
-- when their email was explicitly inserted into classroom_admin_bootstrap by the owner.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_role text := 'student';
begin
  if exists (select 1 from public.classroom_admin_bootstrap where lower(email) = lower(new.email)) then
    delete from public.classroom_admin_bootstrap where lower(email) = lower(new.email);
    v_role := 'admin';
  else
    v_code := coalesce(new.raw_user_meta_data ->> 'invite_code', '');
    if v_code = '' then
      raise exception 'A classroom invite code is required';
    end if;
    update public.classroom_invites
      set uses = uses + 1
      where code_hash = encode(extensions.digest(upper(trim(v_code)), 'sha256'), 'hex')
        and is_active and uses < max_uses and expires_at > now();
    if not found then
      raise exception 'The classroom invite code is invalid, expired, or fully used';
    end if;
  end if;

  insert into public.profiles (id, display_name, role, account_status, virtual_balance)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''), v_role, 'active', 10000)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Prevent students from editing privileged fields such as role, status or virtual balance.
-- Profile self-service is limited to display name and avatar only. Trusted Edge Functions
-- use the service role for teacher-managed balance/status changes.
drop policy if exists profiles_update_own on public.profiles;
drop policy if exists profiles_admin_update_students on public.profiles;
revoke update on public.profiles from authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;
create policy profiles_update_own on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Bootstrap instructions:
-- 1. Insert your teacher login email before registering that account:
--    insert into public.classroom_admin_bootstrap(email) values ('teacher@example.com');
-- 2. Register that email once using the website. It becomes the admin and the allowlist row is consumed.
-- 3. Students can then register using invite codes generated in the admin panel.

-- Initial platform foundation. Apply through Supabase SQL Editor or Supabase CLI.
-- This migration does NOT implement real-money custody, deposits, withdrawals, or order execution.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  is_public boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  image_url text not null,
  target_url text,
  is_active boolean not null default false,
  sort_order integer not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.trading_pairs (
  id uuid primary key default gen_random_uuid(),
  base_asset text not null,
  quote_asset text not null,
  display_name text,
  is_enabled boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (base_asset, quote_asset)
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  is_published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.user_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists user_activity_user_created_idx
  on public.user_activity (user_id, created_at desc);
create index if not exists banners_active_sort_idx
  on public.banners (is_active, sort_order);

alter table public.profiles enable row level security;
alter table public.site_settings enable row level security;
alter table public.banners enable row level security;
alter table public.trading_pairs enable row level security;
alter table public.announcements enable row level security;
alter table public.user_activity enable row level security;

-- A user can see and edit only their own profile.
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Public website content is readable by everyone; writes are reserved for trusted server/admin paths.
create policy "public_read_site_settings" on public.site_settings
  for select to anon, authenticated using (is_public);
create policy "public_read_active_banners" on public.banners
  for select to anon, authenticated using (
    is_active and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
  );
create policy "public_read_enabled_pairs" on public.trading_pairs
  for select to anon, authenticated using (is_enabled);
create policy "public_read_announcements" on public.announcements
  for select to anon, authenticated using (is_published);

-- Activity is private to its owner. Inserts must identify the signed-in user.
create policy "activity_select_own" on public.user_activity
  for select to authenticated using (auth.uid() = user_id);
create policy "activity_insert_own" on public.user_activity
  for insert to authenticated with check (auth.uid() = user_id);

-- Automatically create a profile for newly registered users.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Do not add a client-writable role/admin column. Assign admin access only through
-- trusted server-side tooling and validate it in every privileged operation.

-- Linkshelf (رف اللينكات) Supabase Schema
-- Run this in Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Folders (Categories with color & emoji)
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#FACC15',
  emoji text not null default '📁',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists folders_user_idx on public.folders(user_id, position, created_at);

-- 2. Links
create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete set null,
  url text not null,
  url_key text not null,
  title text not null default '',
  note text not null default '',
  thumbnail_url text not null default '',
  favicon_url text not null default '',
  platform text not null default 'web',
  seen boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists links_user_url_key_uidx on public.links(user_id, url_key);
create index if not exists links_user_folder_idx on public.links(user_id, folder_id, created_at desc);
create index if not exists links_folder_id_idx on public.links(folder_id);

-- 3. Personal Shortcut Share Tokens (for iOS Shortcuts background save)
create table if not exists public.user_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  share_token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.folders enable row level security;
alter table public.links enable row level security;
alter table public.user_tokens enable row level security;

-- RLS Policies: Folders
drop policy if exists "folders_select_own" on public.folders;
create policy "folders_select_own" on public.folders
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "folders_insert_own" on public.folders;
create policy "folders_insert_own" on public.folders
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "folders_update_own" on public.folders;
create policy "folders_update_own" on public.folders
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "folders_delete_own" on public.folders;
create policy "folders_delete_own" on public.folders
  for delete to authenticated using ((select auth.uid()) = user_id);

-- RLS Policies: Links
drop policy if exists "links_select_own" on public.links;
create policy "links_select_own" on public.links
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "links_insert_own" on public.links;
create policy "links_insert_own" on public.links
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "links_update_own" on public.links;
create policy "links_update_own" on public.links
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "links_delete_own" on public.links;
create policy "links_delete_own" on public.links
  for delete to authenticated using ((select auth.uid()) = user_id);

-- RLS Policies: User Tokens
drop policy if exists "user_tokens_select_own" on public.user_tokens;
create policy "user_tokens_select_own" on public.user_tokens
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "user_tokens_insert_own" on public.user_tokens;
create policy "user_tokens_insert_own" on public.user_tokens
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "user_tokens_update_own" on public.user_tokens;
create policy "user_tokens_update_own" on public.user_tokens
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Auto-update updated_at
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists folders_updated_at on public.folders;
create trigger folders_updated_at before update on public.folders
  for each row execute function public.set_updated_at();

drop trigger if exists links_updated_at on public.links;
create trigger links_updated_at before update on public.links
  for each row execute function public.set_updated_at();

drop trigger if exists user_tokens_updated_at on public.user_tokens;
create trigger user_tokens_updated_at before update on public.user_tokens
  for each row execute function public.set_updated_at();

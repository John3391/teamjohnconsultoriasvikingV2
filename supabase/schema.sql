-- Team John Consultorias Viking V2 — Supabase / PostgreSQL schema
-- Execute in Supabase SQL Editor for project tnuayhurkcinxhxjtoma
-- (When DATABASE_URL / POSTGRES_URL is configured, the backend also ensures these tables automatically.)

create table if not exists public.app_documents (
  collection text not null,
  doc_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (collection, doc_id)
);

create index if not exists idx_app_documents_collection_updated
  on public.app_documents (collection, updated_at desc);

create table if not exists public.app_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_documents enable row level security;
alter table public.app_kv enable row level security;

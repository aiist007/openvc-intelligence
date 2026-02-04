-- OpenVC schema (Postgres + pgvector)
-- English core + Chinese context: schema is English-only by convention.

create extension if not exists pgcrypto;
create extension if not exists vector;
create extension if not exists pg_trgm;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'source_type') then
    create type source_type as enum ('rss', 'website', 'api');
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'job_status') then
    create type job_status as enum ('pending', 'running', 'completed', 'failed');
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'sentiment_label') then
    create type sentiment_label as enum ('bullish', 'bearish', 'neutral');
  end if;
end $$;

create table if not exists public.sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null unique,
  type source_type not null,
  scrape_config jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  last_fetched_at timestamptz,
  fetch_interval_hours int not null default 12,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.sources(id) on delete set null,

  url text not null unique,
  title text not null,
  content text not null,
  summary text,
  author text,
  published_at timestamptz,

  embedding vector(1536),
  sentiment sentiment_label,
  sentiment_score double precision,
  topics text[] not null default '{}',
  mentioned_companies text[] not null default '{}',
  funding_amount_usd bigint,

  content_hash text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  indexed_at timestamptz
);

create index if not exists idx_articles_published_at on public.articles (published_at desc);
create index if not exists idx_articles_sentiment on public.articles (sentiment);
create index if not exists idx_articles_topics on public.articles using gin (topics);
create index if not exists idx_articles_mentioned_companies on public.articles using gin (mentioned_companies);
create index if not exists idx_articles_content_hash on public.articles (content_hash);

-- Vector index (HNSW). Requires pgvector >= 0.5.0.
create index if not exists idx_articles_embedding_hnsw on public.articles
  using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);

create table if not exists public.ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.sources(id) on delete set null,
  status job_status not null default 'pending',
  articles_found int not null default 0,
  articles_new int not null default 0,
  articles_updated int not null default 0,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.search_articles(
  query_embedding vector(1536),
  match_threshold double precision default 0.7,
  match_count int default 10,
  filter_sentiment sentiment_label default null,
  filter_days int default null
)
returns table (
  id uuid,
  title text,
  summary text,
  url text,
  published_at timestamptz,
  sentiment sentiment_label,
  similarity double precision
)
language plpgsql
as $$
begin
  return query
  select
    a.id,
    a.title,
    a.summary,
    a.url,
    a.published_at,
    a.sentiment,
    1 - (a.embedding <=> query_embedding) as similarity
  from public.articles a
  where
    a.embedding is not null
    and (1 - (a.embedding <=> query_embedding)) > match_threshold
    and (filter_sentiment is null or a.sentiment = filter_sentiment)
    and (filter_days is null or a.published_at > now() - make_interval(days => filter_days))
  order by a.embedding <=> query_embedding
  limit match_count;
end;
$$;

-- Grants for Supabase API roles (anon/authenticated)
-- These enable reading the feed and calling the search RPC without service role.
grant usage on schema public to anon, authenticated;
grant select on table public.sources to anon, authenticated;
grant select on table public.articles to anon, authenticated;
grant select on table public.ingestion_jobs to anon, authenticated;
grant execute on function public.search_articles(vector(1536), double precision, int, sentiment_label, int) to anon, authenticated;

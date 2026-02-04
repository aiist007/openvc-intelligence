# OpenVC Implementation Plan

## Architecture

```
User
  ├─ /feed (SSR) ───────┐
  ├─ /chat (client) ─┐  │
  │                  │  │
Next.js App Router   │  │
  ├─ /api/cron/ingest ├──┴─> Ingestion (RSS + Firecrawl)
  │                   └────> Indexing (Embeddings) + Enrichment (Summary/Sentiment)
  └─ /api/chat  ───────────> RAG: embed(query) -> rpc(search_articles) -> streamText

Supabase (Postgres + pgvector)
  ├─ sources
  ├─ articles (embedding, sentiment, topics, ...)
  └─ rpc: search_articles(query_embedding, ...)
```

## Steps

1. Data layer
   - Apply `supabase/schema.sql` to a Supabase project (or self-hosted Postgres with pgvector).
   - Configure env vars in `.env.local` based on `.env.example`.

   Supabase UI quick path:
   - Project Dashboard -> SQL Editor -> New query -> paste `supabase/schema.sql` -> Run.

2. Ingestion
   - Start with RSS sources in `src/lib/ingestion/sourceCatalog.ts`.
   - Trigger ingestion via `GET /api/cron/ingest` (with `Authorization: Bearer $CRON_SECRET`).
   - Optional: enable Firecrawl by setting `FIRECRAWL_API_KEY` and adding `website` sources.

   Notes:
   - `/api/cron/ingest` requires `SUPABASE_SERVICE_ROLE_KEY` because it writes to the database.
   - The service role key must never be exposed to the browser.

3. Indexing + enrichment
   - Embeddings: `src/lib/indexing/indexArticles.ts` (fills `articles.embedding`).
   - Enrichment: `src/lib/indexing/enrichArticles.ts` (fills summary/sentiment/topics/companies).

4. RAG chat
   - API: `src/app/api/chat/route.ts`.
   - Retrieval: `src/lib/rag/retrieve.ts` calls `search_articles` RPC.
   - UI: `src/app/chat/page.tsx` uses `@ai-sdk/react` + streaming.

## Rationale (设计决策)

- 选用 Next.js 单体（modular monolith）而非早拆服务：MVP 阶段迭代速度优先，后续再拆 ingestion worker。
- 选用 RAG 而非 FinGPT fine-tuning：新闻情报的“时效性”更重要；RAG 更容易做来源引用与可解释性。
- 选用 Supabase + pgvector：降低运维成本，同时保留可迁移到自建 Postgres 的路径。
- 把“采集/索引/分析”放在 cron endpoint 里：先跑通闭环，后续再引入 Trigger.dev / 队列做更可靠的 job orchestration。

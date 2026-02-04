import pLimit from 'p-limit';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { DEFAULT_SOURCES } from '@/lib/ingestion/sourceCatalog';
import { fetchRssArticles } from '@/lib/ingestion/rss';
import { firecrawlScrapeUrl } from '@/lib/ingestion/firecrawl';

export type IngestStats = {
  sources: number;
  found: number;
  upserted: number;
  errors: Array<{ source: string; message: string }>;
};

type ArticleRow = {
  source_id?: string | null;
  url: string;
  title: string;
  content: string;
  author?: string | null;
  published_at?: string | null;
};

async function ensureSourceRow(input: { name: string; url: string; type: 'rss' | 'website' }) {
  const supabase = createSupabaseServiceClient();

  const { data, error } = await supabase
    .from('sources')
    .upsert(
      {
        name: input.name,
        url: input.url,
        type: input.type,
        is_active: true,
        last_fetched_at: new Date().toISOString(),
      },
      { onConflict: 'url' },
    )
    .select('id')
    .single();

  if (error) throw error;
  return data.id as string;
}

type DbSource = {
  id: string;
  name: string;
  url: string;
  type: 'rss' | 'website' | 'api';
  is_active: boolean;
};

async function listActiveSources(): Promise<DbSource[]> {
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase
    .from('sources')
    .select('id,name,url,type,is_active')
    .eq('is_active', true);

  if (error) throw error;
  return (data ?? []) as DbSource[];
}

async function seedDefaultSourcesIfEmpty() {
  const existing = await listActiveSources();
  if (existing.length > 0) return existing;

  const seeded: DbSource[] = [];
  for (const s of DEFAULT_SOURCES) {
    const id = await ensureSourceRow({ name: s.name, url: s.url, type: s.type });
    seeded.push({ id, name: s.name, url: s.url, type: s.type, is_active: true });
  }
  return seeded;
}

export async function ingestDefaultSources(): Promise<IngestStats> {
  const supabase = createSupabaseServiceClient();
  const limit = pLimit(4);

  const sources = await seedDefaultSourcesIfEmpty();

  const errors: IngestStats['errors'] = [];

  let found = 0;
  let upserted = 0;

  const tasks = sources.map((source) =>
    limit(async (): Promise<{ found: number; upserted: number }> => {
      try {
        let localFound = 0;
        let localUpserted = 0;
        let rows: ArticleRow[] = [];

        const sourceId = source.id;

        if (source.type === 'rss') {
          const articles = await fetchRssArticles(source.url);
          localFound = articles.length;
          rows = articles.map((a) => ({
            source_id: sourceId,
            url: a.url,
            title: a.title,
            content: a.content || a.title,
            author: a.author ?? null,
            published_at: a.publishedAt ?? null,
          }));
        } else if (source.type === 'website') {
          const scraped = await firecrawlScrapeUrl(source.url);
          localFound = 1;
          rows = [
            {
              source_id: sourceId,
              url: source.url,
              title: `${source.name} (scraped)`,
              content: scraped.markdown || '',
              author: null,
              published_at: null,
            },
          ];
        } else {
          return { found: 0, upserted: 0 };
        }

        if (rows.length === 0) return { found: localFound, upserted: 0 };

        const { error } = await supabase
          .from('articles')
          .upsert(rows, { onConflict: 'url' })
          .select('id');

        if (error) {
          throw error;
        }

        localUpserted = rows.length;
        return { found: localFound, upserted: localUpserted };
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        errors.push({ source: source.url, message });
        return { found: 0, upserted: 0 };
      }
    }),
  );

  const results = await Promise.all(tasks);
  for (const r of results) {
    found += r.found;
    upserted += r.upserted;
  }

  return {
    sources: sources.length,
    found,
    upserted,
    errors,
  };
}

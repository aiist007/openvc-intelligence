import { NextResponse } from 'next/server';
import { ingestDefaultSources } from '@/lib/ingestion/ingest';
import { indexLatestArticles } from '@/lib/indexing/indexArticles';
import { enrichLatestArticles } from '@/lib/indexing/enrichArticles';

export const runtime = 'nodejs';
export const maxDuration = 300;

function isAuthorized(req: Request) {
  const header = req.headers.get('authorization');
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;
  return header === `Bearer ${expected}`;
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const stats = await ingestDefaultSources();
  let indexed = 0;
  let enriched = 0;
  if (process.env.OPENAI_API_KEY) {
    try {
      const r = await indexLatestArticles(50);
      indexed = r.indexed;
    } catch {
      indexed = 0;
    }

    try {
      const r = await enrichLatestArticles(25);
      enriched = r.enriched;
    } catch {
      enriched = 0;
    }
  }

  return NextResponse.json({
    ...stats,
    indexed,
    enriched,
  });
}

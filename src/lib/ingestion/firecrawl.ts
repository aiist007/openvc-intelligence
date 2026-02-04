import { getEnv } from '@/lib/env';

export type FirecrawlScrapeResult = {
  markdown?: string;
  html?: string;
  metadata?: Record<string, unknown>;
};

export async function firecrawlScrapeUrl(url: string): Promise<FirecrawlScrapeResult> {
  const env = getEnv();
  if (!env.FIRECRAWL_API_KEY) {
    throw new Error('Missing env: FIRECRAWL_API_KEY');
  }

  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.FIRECRAWL_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url,
      formats: ['markdown'],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Firecrawl scrape failed: ${res.status} ${res.statusText} ${text}`);
  }

  const json = (await res.json()) as {
    success?: boolean;
    data?: {
      markdown?: string;
      html?: string;
      metadata?: Record<string, unknown>;
    };
  };

  if (!json.success || !json.data) {
    throw new Error('Firecrawl scrape returned unsuccessful payload');
  }

  return {
    markdown: json.data.markdown,
    html: json.data.html,
    metadata: json.data.metadata,
  };
}

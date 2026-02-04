import { createSupabaseServerClient } from '@/lib/supabase/server';

export type RetrievedArticle = {
  id: string;
  title: string;
  summary: string | null;
  url: string;
  published_at: string | null;
  sentiment: 'bullish' | 'bearish' | 'neutral' | null;
  similarity: number;
};

async function getEmbedding(text: string): Promise<number[]> {
  // Direct fetch for compatible APIs (Nebula, OpenAI, etc.)
  const apiKey = process.env.OPENAI_API_KEY;
  const baseURL = process.env.OPENAI_BASE_URL;
  const model = process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small';
  
  if (!apiKey || !baseURL) {
    throw new Error('OPENAI_API_KEY or OPENAI_BASE_URL not configured');
  }
  
  // Ensure proper v1 path for Nebula API
  const url = baseURL.endsWith('/v1') ? `${baseURL}/embeddings` : `${baseURL}/v1/embeddings`;
  
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, input: text }),
  });
  
  if (!res.ok) {
    throw new Error(`Embedding API error: ${res.status}`);
  }
  
  const json = await res.json();
  return json.data[0].embedding;
}

export async function retrieveArticlesForQuery(query: string, options?: {
  days?: number;
  limit?: number;
  threshold?: number;
}) {
  const supabase = createSupabaseServerClient();

  const embedding = await getEmbedding(query);

  const { data, error } = await supabase.rpc('search_articles', {
    query_embedding: embedding,
    match_threshold: options?.threshold ?? 0.25,
    match_count: options?.limit ?? 15,
    filter_days: options?.days ?? 365,
  });

  if (error) throw error;

  return (data ?? []) as RetrievedArticle[];
}

export function formatContextForPrompt(articles: RetrievedArticle[]) {
  if (articles.length === 0) {
    return 'No relevant context found.';
  }

  return articles
    .map((a, idx) => {
      const n = idx + 1;
      const date = a.published_at ? new Date(a.published_at).toISOString().slice(0, 10) : 'unknown-date';
      const summary = (a.summary && a.summary.trim()) ? a.summary.trim() : '(no summary yet)';
      return `[${n}] **[${a.title}](${a.url})** (${date})\nSummary: ${summary}`;
    })
    .join('\n\n---\n\n');
}

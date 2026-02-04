import { embedMany } from 'ai';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { getEmbeddingModel } from '@/lib/ai/openai';

type ArticleToIndex = {
  id: string;
  title: string;
  content: string;
  summary: string | null;
};

function toEmbeddingText(a: ArticleToIndex): string {
  const body = (a.summary && a.summary.trim()) ? a.summary : a.content;
  const text = `${a.title}\n\n${body}`;
  return text.length > 8000 ? text.slice(0, 8000) : text;
}

export async function indexLatestArticles(limit = 50): Promise<{ indexed: number }> {
  const supabase = createSupabaseServiceClient();

  const { data, error } = await supabase
    .from('articles')
    .select('id,title,content,summary')
    .is('embedding', null)
    .order('published_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  const articles = (data ?? []) as ArticleToIndex[];
  if (articles.length === 0) return { indexed: 0 };

  const values = articles.map(toEmbeddingText);
  const { embeddings } = await embedMany({
    model: getEmbeddingModel(),
    values,
  });

  for (let i = 0; i < articles.length; i += 1) {
    const a = articles[i];
    const embedding = embeddings[i];

    const { error: updateError } = await supabase
      .from('articles')
      .update({ embedding, indexed_at: new Date().toISOString() })
      .eq('id', a.id);

    if (updateError) throw updateError;
  }

  return { indexed: articles.length };
}

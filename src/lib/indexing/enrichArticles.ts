import { generateObject } from 'ai';
import { z } from 'zod';
import { createSupabaseServiceClient } from '@/lib/supabase/server';
import { getChatModel } from '@/lib/ai/openai';

type ArticleToEnrich = {
  id: string;
  title: string;
  content: string;
  url: string;
};

const EnrichmentSchema = z.object({
  summary: z.string().min(1).max(900),
  sentiment: z.enum(['bullish', 'bearish', 'neutral']),
  sentimentScore: z.number().min(-1).max(1),
  topics: z.array(z.string().min(1).max(40)).max(10),
  mentionedCompanies: z.array(z.string().min(1).max(80)).max(15),
  fundingAmountUsd: z.number().int().nonnegative().optional(),
});

function toInputText(a: ArticleToEnrich) {
  const body = a.content.length > 6000 ? a.content.slice(0, 6000) : a.content;
  return `Title: ${a.title}\nURL: ${a.url}\n\nContent:\n${body}`;
}

export async function enrichLatestArticles(limit = 25): Promise<{ enriched: number }> {
  const supabase = createSupabaseServiceClient();

  const { data, error } = await supabase
    .from('articles')
    .select('id,title,content,url')
    .or('summary.is.null,sentiment.is.null')
    .order('published_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  const articles = (data ?? []) as ArticleToEnrich[];
  if (articles.length === 0) return { enriched: 0 };

  for (const a of articles) {
    const { object } = await generateObject({
      model: getChatModel(),
      schema: EnrichmentSchema,
      system:
        'You are a VC news analyst. Extract a concise summary and lightweight structured signals. ' +
        'Be conservative: if funding amount is unclear, omit it. ' +
        'Sentiment is about startup/VC opportunity tone, not public equities.',
      prompt: toInputText(a),
    });

    const { error: updateError } = await supabase
      .from('articles')
      .update({
        summary: object.summary,
        sentiment: object.sentiment,
        sentiment_score: object.sentimentScore,
        topics: object.topics,
        mentioned_companies: object.mentionedCompanies,
        funding_amount_usd: object.fundingAmountUsd ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', a.id);

    if (updateError) throw updateError;
  }

  return { enriched: articles.length };
}

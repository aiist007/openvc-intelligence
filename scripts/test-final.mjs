import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { embed } from 'ai';

const env = fs.readFileSync('.env.local', 'utf8').split('\n').reduce((acc, line) => {
  const [k, v] = line.split('=');
  if (k && v) acc[k.trim()] = v.trim();
  return acc;
}, {});

async function test() {
  const { createOpenAI } = await import('@ai-sdk/openai');
  
  const client = createOpenAI({
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL,
  });

  const embeddingModel = client.embedding(env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small');
  
  const query = '有哪些投资趋势';
  
  // Get embedding
  const { embedding } = await embed({
    model: embeddingModel,
    value: query,
  });
  
  console.log('Embedding generated');
  
  // Search
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  
  const { data, error } = await supabase.rpc('search_articles', {
    query_embedding: embedding,
    match_threshold: 0.25,
    match_count: 15,
    filter_days: 365,
  });
  
  console.log('Found articles:', data?.length || 0);
  
  // Format context
  if (data?.length > 0) {
    const context = data.map((a, idx) => {
      const n = idx + 1;
      const date = a.published_at ? new Date(a.published_at).toISOString().slice(0, 10) : 'unknown-date';
      const summary = (a.summary && a.summary.trim()) ? a.summary.trim() : '(no summary yet)';
      return `[${n}] **[${a.title}](${a.url})** (${date})\nSummary: ${summary}`;
    }).join('\n\n---\n\n');
    
    console.log('Context length:', context.length);
    console.log('\\nFirst 300 chars of context:');
    console.log(context.slice(0, 300));
  }
}

test().catch(console.error);

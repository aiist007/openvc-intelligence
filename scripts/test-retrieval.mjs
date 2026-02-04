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
    baseURL: env.OPENAI_BASE_URL && !env.OPENAI_BASE_URL.endsWith('/v1') 
      ? `${env.OPENAI_BASE_URL}/v1` 
      : env.OPENAI_BASE_URL,
  });

  const embeddingModel = client.embedding(env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small');
  
  console.log('Testing embedding generation...');
  
  const result = await embed({
    model: embeddingModel,
    value: 'financing',
  });
  
  console.log('Embedding generated:', result.embedding?.length, 'dimensions');
  
  // Test search
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  
  const { data, error } = await supabase.rpc('search_articles', {
    query_embedding: result.embedding,
    match_threshold: 0.1,
    match_count: 50,
    filter_days: 365,
  });
  
  console.log('Search result:', data?.length || 0, 'articles');
  if (data?.length > 0) {
    data.forEach((a, i) => {
      console.log(`  [${i+1}] ${a.title?.substring(0, 40)} (sim: ${a.similarity?.toFixed(3)})`);
    });
  }
}

test().catch(console.error);

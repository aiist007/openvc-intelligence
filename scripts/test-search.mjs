import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const env = fs.readFileSync('.env.local', 'utf8').split('\n').reduce((acc, line) => {
  const [k, v] = line.split('=');
  if (k && v) acc[k.trim()] = v.trim();
  return acc;
}, {});

async function test() {
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  
  // Get embedding for query
  const query = '最近有什么融资事件';
  
  console.log('Fetching embedding for query:', query);
  
  const embRes = await fetch('https://llm.ai-nebula.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'text-embedding-3-small',
      input: query,
    }),
  });
  
  const embJson = await embRes.json();
  const embedding = embJson.data[0].embedding;
  
  console.log('Embedding dimensions:', embedding.length);
  
  // Test search with high similarity threshold
  console.log('\nTesting search_articles RPC...');
  
  const { data, error } = await supabase.rpc('search_articles', {
    query_embedding: embedding,
    match_threshold: 0.1,  // Very low threshold
    match_count: 20,
    filter_days: 30,
  });
  
  if (error) {
    console.log('RPC Error:', error);
    return;
  }
  
  console.log('Found articles:', data?.length || 0);
  data?.forEach((a, i) => {
    console.log(`[${i+1}] ${a.title?.substring(0, 50)} (sim: ${a.similarity?.toFixed(3)})`);
  });
}

test().catch(console.error);

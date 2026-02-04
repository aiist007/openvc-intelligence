import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const env = fs.readFileSync('.env.local', 'utf8').split('\n').reduce((acc, line) => {
  const [k, v] = line.split('=');
  if (k && v) acc[k.trim()] = v.trim();
  return acc;
}, {});

async function test() {
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  
  const query = '有哪些投资趋势';
  
  // Get embedding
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
  
  // Test with different thresholds
  console.log('Testing query:', query);
  console.log('');
  
  for (const threshold of [0.3, 0.25, 0.2, 0.15]) {
    const { data, error } = await supabase.rpc('search_articles', {
      query_embedding: embedding,
      match_threshold: threshold,
      match_count: 10,
      filter_days: 365,
    });
    
    console.log(`Threshold ${threshold}: Found ${data?.length || 0} articles`);
    data?.slice(0, 3).forEach((a, i) => {
      console.log(`  [${i+1}] ${a.title?.substring(0, 40)} (sim: ${a.similarity?.toFixed(3)})`);
    });
    console.log('');
  }
}

test().catch(console.error);

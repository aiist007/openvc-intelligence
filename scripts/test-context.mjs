import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const env = fs.readFileSync('.env.local', 'utf8').split('\n').reduce((acc, line) => {
  const [k, v] = line.split('=');
  if (k && v) acc[k.trim()] = v.trim();
  return acc;
}, {});

async function testContext() {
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
  
  console.log('Query:', query);
  console.log('Embedding dims:', embedding.length);
  
  // Get articles
  const { data, error } = await supabase.rpc('search_articles', {
    query_embedding: embedding,
    match_threshold: 0.25,
    match_count: 15,
    filter_days: 365,
  });
  
  console.log('Found:', data?.length || 0, 'articles');
  
  // Generate context
  if (data?.length > 0) {
    const context = data.map((a, idx) => {
      const n = idx + 1;
      const date = a.published_at ? new Date(a.published_at).toISOString().slice(0, 10) : 'unknown-date';
      const summary = (a.summary && a.summary.trim()) ? a.summary.trim() : '(no summary yet)';
      return `[${n}] **[${a.title}](${a.url})** (${date})\nSummary: ${summary}`;
    }).join('\n\n---\n\n');
    
    console.log('\\nContext preview:');
    console.log(context.slice(0, 500));
    console.log('\\n...');
    console.log('\\nContext length:', context.length);
  } else {
    console.log('No articles found!');
  }
}

testContext().catch(console.error);

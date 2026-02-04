import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';

function parseEnvFile(text) {
  const env = {};
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

async function main() {
  const projectRoot = path.resolve(process.cwd());
  const envPath = path.join(projectRoot, '.env.local');
  const envText = await fs.readFile(envPath, 'utf8');
  const env = parseEnvFile(envText);

  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

  console.log('📊 Analyzing Supabase Database...\n');

  // 1. Count Articles
  const { count: articleCount, error: err1 } = await supabase
    .from('articles')
    .select('*', { count: 'exact', head: true });
  
  if (err1) console.error('Error counting articles:', err1);

  // 2. Count Indexed Articles
  const { count: indexedCount, error: err2 } = await supabase
    .from('articles')
    .select('*', { count: 'exact', head: true })
    .not('embedding', 'is', null);

  // 3. Count Sources
  const { count: sourceCount } = await supabase
    .from('sources')
    .select('*', { count: 'exact', head: true });

  // 4. Estimate Data Size (Sampling 50 articles)
  const { data: sampleArticles } = await supabase
    .from('articles')
    .select('content, title, summary')
    .limit(50);

  let avgSize = 0;
  if (sampleArticles && sampleArticles.length > 0) {
    const totalChars = sampleArticles.reduce((acc, a) => acc + (a.content?.length || 0) + (a.title?.length || 0), 0);
    avgSize = totalChars / sampleArticles.length;
  }

  const estimatedTextSizeMB = (articleCount * avgSize) / (1024 * 1024);
  const estimatedVectorSizeMB = (indexedCount * 1536 * 4) / (1024 * 1024); // 1536 dims * 4 bytes (float32)

  console.log(`📝 Content Stats:`);
  console.log(`- Total Articles:    ${articleCount}`);
  console.log(`- Indexed (Vector):  ${indexedCount} (${Math.round(indexedCount/articleCount*100)}%)`);
  console.log(`- Active Sources:    ${sourceCount}`);
  console.log(`\n💾 Estimated Size (Raw Data):`);
  console.log(`- Text Data:         ~${estimatedTextSizeMB.toFixed(2)} MB`);
  console.log(`- Vector Index:      ~${estimatedVectorSizeMB.toFixed(2)} MB`);
  console.log(`- Total Estimate:    ~${(estimatedTextSizeMB + estimatedVectorSizeMB).toFixed(2)} MB (excluding DB overhead)`);
}

main().catch(console.error);

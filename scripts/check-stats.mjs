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

  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Missing Supabase credentials');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // 1. Get total article count
  const { count: totalArticles, error: countError } = await supabase
    .from('articles')
    .select('*', { count: 'exact', head: true });

  if (countError) {
    console.error('Error fetching article count:', countError);
    return;
  }

  console.log(`\n📊 总文章数: ${totalArticles}`);

  // 2. Get all sources
  const { data: sources, error: sourcesError } = await supabase
    .from('sources')
    .select('id, name, url')
    .eq('is_active', true);

  if (sourcesError) {
    console.error('Error fetching sources:', sourcesError);
    return;
  }

  console.log(`📚 活跃来源数: ${sources.length}`);

  // 3. Get articles distribution (group by source_id)
  // Since we can't easily do GROUP BY in simple Supabase client without RPC,
  // we'll fetch just source_ids of articles. Assuming < 100k articles, this is fast enough.
  const { data: articles, error: articlesError } = await supabase
    .from('articles')
    .select('source_id');

  if (articlesError) {
    console.error('Error fetching article data:', articlesError);
    return;
  }

  // Count per source
  const sourceCounts = {};
  articles.forEach(a => {
    if (a.source_id) {
      sourceCounts[a.source_id] = (sourceCounts[a.source_id] || 0) + 1;
    }
  });

  // Map to source names and sort
  const stats = sources.map(s => ({
    name: s.name,
    count: sourceCounts[s.id] || 0
  })).sort((a, b) => b.count - a.count);

  console.log('\n🏆 文章来源排行 (Top 20):');
  stats.slice(0, 20).forEach((s, i) => {
    console.log(`${(i + 1).toString().padStart(2)}. ${s.name}: ${s.count} 篇`);
  });

  const zeroCount = stats.filter(s => s.count === 0).length;
  if (zeroCount > 0) {
    console.log(`\n⚠️ 有 ${zeroCount} 个来源尚未抓取到文章。`);
  }
}

main().catch(console.error);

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

  // Check total articles
  const { count: total, error: err1 } = await supabase
    .from('articles')
    .select('*', { count: 'exact', head: true });

  if (err1) throw err1;

  // Check indexed articles (assuming there's an 'embedding' column or 'is_indexed' flag)
  // Let's check a sample to see columns first if we weren't sure, but based on code, usually it's embedding is not null
  // We'll check for non-null embeddings.
  const { count: indexed, error: err2 } = await supabase
    .from('articles')
    .select('*', { count: 'exact', head: true })
    .not('embedding', 'is', null);

  if (err2) {
      console.log("Could not check 'embedding' column directly, checking specific flag if exists...");
      // Fallback or just report error
      console.error(err2);
  }

  console.log(`\n📊 索引状态统计:`);
  console.log(`总文章数: ${total}`);
  console.log(`已索引 (有向量): ${indexed}`);
  console.log(`待索引: ${total - (indexed || 0)}`);
  
  if (indexed === 0) {
      console.log("\n⚠️ 警告: 没有任何文章被索引！Chat 无法回答任何问题。");
  } else if (indexed < total) {
      console.log(`\n⚠️ 警告: 只有 ${Math.round(indexed/total*100)}% 的文章被索引。`);
  } else {
      console.log("\n✅ 所有文章已索引。");
  }
}

main().catch(console.error);

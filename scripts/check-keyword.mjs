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

  // 1. Full text search for "openclaw"
  const { data: articles, error } = await supabase
    .from('articles')
    .select('id, title, content')
    .ilike('content', '%openclaw%')
    .limit(5);

  if (error) {
      console.error(error);
      return;
  }

  console.log(`Found ${articles.length} articles containing 'openclaw':`);
  articles.forEach(a => console.log(`- ${a.title}`));

  // 2. Check title search
  const { data: titleArticles } = await supabase
    .from('articles')
    .select('id, title')
    .ilike('title', '%openclaw%')
    .limit(5);
    
  console.log(`Found ${titleArticles.length} articles with 'openclaw' in title.`);
}

main().catch(console.error);

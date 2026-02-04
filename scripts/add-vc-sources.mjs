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

  // Define new sources
  const targetSources = [
    // RSS sources (verified working)
    { name: 'Sequoia Capital', url: 'https://www.sequoiacap.com/feed', type: 'rss' },
    { name: 'Pear VC', url: 'https://pear.vc/feed/', type: 'rss' },
    { name: 'OpenAI', url: 'https://openai.com/news/rss.xml', type: 'rss' },
    { name: 'Hacker News (YC)', url: 'https://news.ycombinator.com/rss', type: 'rss' },
    // Website sources (no RSS available, will be scraped)
    { name: 'Andreessen Horowitz (a16z)', url: 'https://a16z.com/news-content/', type: 'website' },
    { name: 'Accel', url: 'https://www.accel.com/news', type: 'website' }
  ];

  // 1. Get existing sources to avoid duplicates
  const { data: existingSources, error } = await supabase
    .from('sources')
    .select('url');

  if (error) {
    console.error('Error fetching existing sources:', error);
    return;
  }

  const normalize = (url) => url.toLowerCase().trim().replace(/\/$/, '');
  const existingUrls = new Set(existingSources.map(s => normalize(s.url)));

  // 2. Filter new sources
  const toAdd = targetSources.filter(s => !existingUrls.has(normalize(s.url)));

  if (toAdd.length === 0) {
    console.log('✅ All requested sources are already in the database.');
    return;
  }

  console.log(`\nAdding ${toAdd.length} new sources:`);
  toAdd.forEach(s => console.log(`- ${s.name} (${s.url})`));

  // 3. Insert
  const { error: insertError } = await supabase
    .from('sources')
    .insert(toAdd.map(s => ({
      name: s.name,
      url: s.url,
      type: s.type,
      is_active: true
    })));

  if (insertError) {
    console.error('Failed to insert sources:', insertError);
  } else {
    console.log('\n✅ Successfully added new sources!');
  }
}

main().catch(console.error);

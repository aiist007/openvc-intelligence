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

  // 1. Get existing sources
  const { data: existingSources, error } = await supabase
    .from('sources')
    .select('url');

  if (error) {
    console.error('Error fetching existing sources:', error);
    return;
  }

  // Normalize URLs for comparison (remove trailing slashes, lowercase)
  const normalize = (url) => url.toLowerCase().trim().replace(/\/$/, '');
  const existingUrls = new Set(existingSources.map(s => normalize(s.url)));
  
  console.log(`📚 Existing sources in DB: ${existingUrls.size}`);

  // 2. Parse OPML using Regex
  const opmlPath = path.join(projectRoot, 'data/gist_content.opml');
  const opmlContent = await fs.readFile(opmlPath, 'utf8');
  
  const regex = /<outline[^>]*xmlUrl="([^"]+)"[^>]*text="([^"]*)"/g;
  let match;
  let newSources = [];

  while ((match = regex.exec(opmlContent)) !== null) {
    const url = match[1];
    const name = match[2] || 'Unknown';
    
    if (!existingUrls.has(normalize(url))) {
        newSources.push({ name, url, type: 'rss' });
    }
  }

  console.log(`\n🔍 Found ${newSources.length} NEW sources to add:\n`);
  
  if (newSources.length > 0) {
      newSources.forEach(s => {
          console.log(`- [${s.name}] ${s.url}`);
      });

      // 3. Create a clean OPML for import
      // We will reuse the existing import script 'npm run import:opml' but we need to point it to a file.
      // The existing script 'scripts/import-opml.mjs' reads from 'data/blog-feeds.opml'.
      // We can create a new file 'data/new-feeds.opml' and run a modified import, or just insert directly here.
      
      // Let's insert directly here to save time
      console.log(`\nAdding ${newSources.length} sources to database...`);
      
      const { error: insertError } = await supabase
        .from('sources')
        .insert(newSources.map(s => ({
            name: s.name,
            url: s.url,
            type: 'rss',
            is_active: true
        })));
        
      if (insertError) {
          console.error('Failed to insert sources:', insertError);
      } else {
          console.log('✅ Successfully added new sources!');
      }

  } else {
      console.log(`✅ All sources from OPML are already in the database.`);
  }
}

main().catch(console.error);

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';

const FIRECRAWL_API_KEY = 'fc-771482d9fe22459694b2dfbf31341faa';

async function getArticleLinks() {
  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${FIRECRAWL_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url: 'https://www.accel.com/news',
      formats: ['markdown'],
    }),
  });

  const json = await res.json();
  
  if (!json.data?.markdown) {
    console.log('No markdown found');
    return [];
  }

  // Extract article URLs
  const urls = json.data.markdown.match(/https?:\/\/www\.accel\.com\/noteworthies\/[a-z0-9-]+/g);
  return [...new Set(urls)] || [];
}

async function scrapeArticle(url) {
  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${FIRECRAWL_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url,
      formats: ['markdown'],
    }),
  });

  const json = await res.json();
  return json.data?.markdown || '';
}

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

  // Get Accel source ID
  const { data: accelSource } = await supabase
    .from('sources')
    .select('id')
    .eq('name', 'Accel')
    .single();

  if (!accelSource) {
    console.error('Accel source not found');
    return;
  }

  console.log('Fetching article links from Accel...');
  const articleUrls = await getArticleLinks();
  console.log(`Found ${articleUrls.length} articles`);

  // Delete old Accel articles
  await supabase.from('articles').delete().eq('source_id', accelSource.id);
  console.log('Deleted old articles');

  // Scrape each article
  const limit = pLimit(3);
  const tasks = articleUrls.slice(0, 30).map(url => 
    limit(async () => {
      try {
        console.log(`Scraping: ${url}`);
        const markdown = await scrapeArticle(url);
        
        // Extract title from markdown (first # heading)
        const titleMatch = markdown.match(/^#\s+(.+)$/m);
        const title = titleMatch?.[1] || url.split('/').pop();

        // Extract content (remove title and metadata)
        const content = markdown.replace(/^#\s+.+$/m, '').trim();

        return { url, title, content };
      } catch (e) {
        console.error(`Error scraping ${url}:`, e.message);
        return null;
      }
    })
  );

  const results = await Promise.all(tasks);
  const validArticles = results.filter(r => r !== null);

  console.log(`\\nScraped ${validArticles.length} articles`);

  // Insert into database
  const { error } = await supabase.from('articles').insert(
    validArticles.map(a => ({
      source_id: accelSource.id,
      url: a.url,
      title: a.title,
      content: a.content,
      published_at: null,
    }))
  );

  if (error) {
    console.error('Error inserting articles:', error);
  } else {
    console.log(`✅ Successfully inserted ${validArticles.length} Accel articles`);
  }
}

import pLimit from 'p-limit';
main().catch(console.error);

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import pLimit from 'p-limit';

const FIRECRAWL_API_KEY = 'fc-771482d9fe22459694b2dfbf31341faa';

const SOURCES_CONFIG = [
  {
    name: '36氪 - 新闻快讯',
    url: 'https://36kr.com/newsflashes',
    type: 'website',
    linkPattern: /https?:\/\/36kr\.com\/p\/\d+/g,
    baseUrl: 'https://36kr.com'
  },
  {
    name: '36氪 - 深度报道',
    url: 'https://36kr.com/p/3656253226578441',
    type: 'website',
    linkPattern: /https?:\/\/36kr\.com\/p\/\d+/g,
    baseUrl: 'https://36kr.com'
  },
  {
    name: '投资界 - 投融资快讯',
    url: 'https://www.pedaily.cn/first/t76/',
    type: 'website',
    linkPattern: /https?:\/\/www\.pedaily\.cn\/first\/\d+\.shtml/g,
    baseUrl: 'https://www.pedaily.cn'
  },
  {
    name: '投资界 - 投资事件',
    url: 'https://www.pedaily.cn/vcpeevent/',
    type: 'website',
    linkPattern: /https?:\/\/www\.pedaily\.cn\/i\d+/g,
    baseUrl: 'https://www.pedaily.cn'
  }
];

async function scrapePage(url) {
  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${FIRECRAWL_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url, formats: ['markdown'] }),
  });
  const json = await res.json();
  return json.data?.markdown || '';
}

async function extractLinks(markdown, pattern) {
  if (!markdown) return [];
  const links = markdown.match(pattern) || [];
  return [...new Set(links)];
}

async function scrapeArticle(url, maxRetries = 2) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const markdown = await scrapePage(url);
      if (!markdown) return null;

      // Extract title from first heading
      const titleMatch = markdown.match(/^#\s+(.+)$/m);
      const title = titleMatch?.[1] || url.split('/').pop();

      // Clean content
      const content = markdown.replace(/^#\s+.+$/m, '').trim();

      return { url, title, content };
    } catch (e) {
      if (i === maxRetries - 1) return null;
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  return null;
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

  console.log('=== Adding Chinese Sources ===\n');

  for (const config of SOURCES_CONFIG) {
    console.log(`\n📰 ${config.name}`);
    console.log(`   URL: ${config.url}`);

    // Check if source already exists
    const { data: existing } = await supabase
      .from('sources')
      .select('id')
      .eq('name', config.name)
      .single();

    let sourceId;
    if (existing?.id) {
      console.log('   Source already exists, updating...');
      await supabase.from('sources').update({
        url: config.url,
        type: config.type,
        is_active: true
      }).eq('id', existing.id);
      sourceId = existing.id;
      // Delete old articles
      await supabase.from('articles').delete().eq('source_id', sourceId);
    } else {
      console.log('   Creating new source...');
      const { data: newSource, error: insertError } = await supabase
        .from('sources')
        .insert({
          name: config.name,
          url: config.url,
          type: config.type,
          is_active: true
        })
        .select('id')
        .single();
      
      if (insertError) {
        console.error('   Error creating source:', insertError);
        continue;
      }
      sourceId = newSource.id;
    }

    // Extract article links from main page
    console.log('   Extracting article links...');
    const pageMarkdown = await scrapePage(config.url);
    const articleUrls = await extractLinks(pageMarkdown, config.linkPattern);
    console.log(`   Found ${articleUrls.length} articles`);

    // Scrape each article (limit to 30 to save API calls)
    const limit = pLimit(3);
    const tasks = articleUrls.slice(0, 30).map(url =>
      limit(async () => {
        try {
          const article = await scrapeArticle(url);
          if (article) {
            return {
              source_id: sourceId,
              url: article.url,
              title: article.title,
              content: article.content,
              published_at: null,
            };
          }
        } catch (e) {
          console.error(`   Error scraping ${url}:`, e.message);
        }
        return null;
      })
    );

    const results = await Promise.all(tasks);
    const validArticles = results.filter(r => r !== null);

    // Insert articles
    if (validArticles.length > 0) {
      const { error } = await supabase.from('articles').insert(validArticles);
      if (error) {
        console.error('   Error inserting articles:', error);
      } else {
        console.log(`   ✅ Inserted ${validArticles.length} articles`);
      }
    } else {
      console.log('   ⚠️ No articles scraped');
    }
  }

  console.log('\n=== Done ===');
}

main().catch(console.error);

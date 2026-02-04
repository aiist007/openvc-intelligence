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

function extractOpmlSources(opmlText) {
  // Minimal OPML extraction.
  // - Prefer xmlUrl (RSS/Atom) if present.
  // - Fallback to htmlUrl for website sources.
  // 中文说明：不做完整 XML 解析，只提取 <outline .../> 标签属性，够用且更稳。
  const out = [];
  const re = /<outline\b[^>]*>/gi;
  let m;

  while ((m = re.exec(opmlText))) {
    const tag = m[0];
    const xmlUrl = /\bxmlUrl\s*=\s*"([^"]+)"/i.exec(tag)?.[1]?.trim();
    const htmlUrl = /\bhtmlUrl\s*=\s*"([^"]+)"/i.exec(tag)?.[1]?.trim();
    const typeAttr = /\btype\s*=\s*"([^"]+)"/i.exec(tag)?.[1]?.trim();
    const titleMatch = /\btitle\s*=\s*"([^"]+)"/i.exec(tag);
    const textMatch = /\btext\s*=\s*"([^"]+)"/i.exec(tag);

    const url = xmlUrl || htmlUrl;
    if (!url) continue;

    const name = (titleMatch?.[1] || textMatch?.[1] || url).trim();
    const normalizedType = (typeAttr || '').toLowerCase();
    const sourceType = xmlUrl || normalizedType === 'rss' || normalizedType === 'atom' ? 'rss' : 'website';

    out.push({ name, url, type: sourceType });
  }

  // Deduplicate by URL
  const seen = new Set();
  const unique = [];
  for (const s of out) {
    const key = s.url;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(s);
  }

  return unique;
}

async function main() {
  const opmlPath = process.argv[2];
  if (!opmlPath) {
    console.error('Usage: node scripts/import-opml.mjs <path-to-opml>');
    process.exit(1);
  }

  const projectRoot = path.resolve(process.cwd());
  const envPath = path.join(projectRoot, '.env.local');
  const envText = await fs.readFile(envPath, 'utf8');
  const env = parseEnvFile(envText);

  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl) throw new Error('Missing env: NEXT_PUBLIC_SUPABASE_URL (in .env.local)');
  if (!serviceRoleKey) throw new Error('Missing env: SUPABASE_SERVICE_ROLE_KEY (in .env.local)');

  const opmlText = await fs.readFile(path.resolve(opmlPath), 'utf8');
  const sources = extractOpmlSources(opmlText);

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const rows = sources.map((s) => ({
    name: s.name,
    url: s.url,
    type: s.type,
    is_active: true,
    fetch_interval_hours: 12,
    last_fetched_at: null,
  }));

  const { error } = await supabase.from('sources').upsert(rows, { onConflict: 'url' });
  if (error) throw error;

  console.log(`Imported ${rows.length} sources.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

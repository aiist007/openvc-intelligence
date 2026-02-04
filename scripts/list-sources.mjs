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

  // Get all sources
  const { data: sources, error } = await supabase
    .from('sources')
    .select('name, url, type, is_active')
    .order('name');

  if (error) {
    console.error('Error fetching sources:', error);
    return;
  }

  console.log(`# Source List (${sources.length} Total)\n`);
  console.log('| Name | Type | URL | Active |');
  console.log('|------|------|-----|--------|');
  
  sources.forEach(s => {
    // 简单的 Markdown 表格格式输出
    console.log(`| ${s.name} | ${s.type} | ${s.url} | ${s.is_active ? '✅' : '❌'} |`);
  });
}

main().catch(console.error);

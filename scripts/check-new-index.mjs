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

  const sourceNames = ['OpenAI', 'Pear VC', 'Sequoia Capital'];
  
  const { data: sources } = await supabase
    .from('sources')
    .select('id, name')
    .in('name', sourceNames);

  for (const s of sources) {
      const { count: total } = await supabase
        .from('articles')
        .select('*', { count: 'exact', head: true })
        .eq('source_id', s.id);
        
      const { count: indexed } = await supabase
        .from('articles')
        .select('*', { count: 'exact', head: true })
        .eq('source_id', s.id)
        .not('embedding', 'is', null);

      console.log(`${s.name}: ${indexed}/${total} indexed`);
  }
}

main().catch(console.error);

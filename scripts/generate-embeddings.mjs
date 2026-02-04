import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { embed } from 'ai';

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

function normalizeBaseUrl(input) {
  if (!input) return undefined;
  const trimmed = input.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/v1')) return trimmed;
  return `${trimmed}/v1`;
}

function getEmbeddingModel() {
  const env = parseEnvFile(fs.readFileSync('.env.local', 'utf8'));
  
  const { createOpenAI } = require('@ai-sdk/openai');
  
  const client = createOpenAI({
    apiKey: env.OPENAI_API_KEY,
    baseURL: normalizeBaseUrl(env.OPENAI_BASE_URL),
  });

  return client.embedding(env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small');
}

async function main() {
  const projectRoot = path.resolve(process.cwd());
  const envPath = path.join(projectRoot, '.env.local');
  const envText = await fs.readFile(envPath, 'utf8');
  const env = parseEnvFile(envText);

  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

  // Import dynamically to avoid ESM issues
  const { createOpenAI } = await import('@ai-sdk/openai');
  
  const client = createOpenAI({
    apiKey: env.OPENAI_API_KEY,
    baseURL: normalizeBaseUrl(env.OPENAI_BASE_URL),
  });

  const embeddingModel = client.embedding(env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small');

  console.log('=== Generating Embeddings for Missing Articles ===\n');

  // Get articles without embedding (smaller batch)
  const { data: articles, error } = await supabase
    .from('articles')
    .select('id, title, content, url')
    .is('embedding', null)
    .limit(20);

  if (error) {
    console.error('Error fetching articles:', error);
    return;
  }

  console.log(`Found ${articles.length} articles without embedding\n`);

  for (let i = 0; i < articles.length; i++) {
    const article = articles[i];
    const text = `${article.title} ${article.content || ''}`.slice(0, 4000); // Reduced text length

    try {
      console.log(`[${i + 1}/${articles.length}] Processing: ${article.title?.substring(0, 40)}...`);

      const { embedding } = await embed({
        model: embeddingModel,
        value: text,
      });

      const { error: updateError } = await supabase
        .from('articles')
        .update({ embedding })
        .eq('id', article.id);

      if (updateError) {
        console.error(`  Error updating:`, updateError);
      } else {
        console.log(`  ✅ Done`);
      }

      // Rate limiting
      await new Promise(r => setTimeout(r, 500));
    } catch (e) {
      console.error(`  ❌ Error:`, e.message);
    }
  }

  console.log('\n=== Done ===');
}

main().catch(console.error);

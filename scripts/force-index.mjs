import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { createOpenAI } from '@ai-sdk/openai';
import { embedMany } from 'ai';

// 1. Env parsing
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

// 2. Logic copy from indexArticles.ts (simplified)
function toEmbeddingText(a) {
  const body = (a.summary && a.summary.trim()) ? a.summary : a.content;
  const text = `${a.title}\n\n${body}`;
  return text.length > 8000 ? text.slice(0, 8000) : text;
}

async function main() {
  const projectRoot = path.resolve(process.cwd());
  const envPath = path.join(projectRoot, '.env.local');
  const envText = await fs.readFile(envPath, 'utf8');
  const env = parseEnvFile(envText);

  // Setup Clients
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Missing Supabase credentials');
  
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // Configure AI Provider Explicitly
  let baseURL = env.OPENAI_BASE_URL;
  if (baseURL && !baseURL.endsWith('/v1')) {
    baseURL = baseURL.replace(/\/+$/, '') + '/v1';
  }

  const openai = createOpenAI({
    baseURL,
    apiKey: env.OPENAI_API_KEY,
  });
  
  // Create model instance
  // Fallback to small model to match DB schema (1536 dims) if large fails
  const embeddingModel = openai.embedding('text-embedding-3-small');

  console.log(`🚀 Starting batch indexing...`);
  console.log(`Endpoint: ${env.OPENAI_BASE_URL}`);
  console.log(`Model: ${env.OPENAI_EMBEDDING_MODEL}`);

  let totalIndexed = 0;
  const BATCH_SIZE = 20;

  while (true) {
    // Fetch unindexed articles
    const { data: articles, error } = await supabase
      .from('articles')
      .select('id,title,content,summary')
      .is('embedding', null)
      .limit(BATCH_SIZE);

    if (error) {
      console.error('Supabase error:', error);
      break;
    }

    if (!articles || articles.length === 0) {
      console.log('✅ All articles indexed!');
      break;
    }

    console.log(`Processing batch of ${articles.length} articles...`);

    try {
      // Generate embeddings
      const values = articles.map(toEmbeddingText);
      const { embeddings } = await embedMany({
        model: embeddingModel,
        values,
      });

      // Update DB
      for (let i = 0; i < articles.length; i += 1) {
        const a = articles[i];
        const embedding = embeddings[i];

        const { error: updateError } = await supabase
          .from('articles')
          .update({ embedding, indexed_at: new Date().toISOString() })
          .eq('id', a.id);

        if (updateError) console.error(`Failed to update article ${a.id}:`, updateError);
      }

      totalIndexed += articles.length;
      console.log(`  -> Indexed ${articles.length} (Total: ${totalIndexed})`);

      // Small pause to be nice to APIs
      await new Promise(r => setTimeout(r, 200));

    } catch (e) {
      console.error('Embedding error:', e);
      // Wait a bit on error before retrying
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

main().catch(console.error);

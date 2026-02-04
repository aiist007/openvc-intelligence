import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { createOpenAI } from '@ai-sdk/openai';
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

async function main() {
  const projectRoot = path.resolve(process.cwd());
  const envPath = path.join(projectRoot, '.env.local');
  const envText = await fs.readFile(envPath, 'utf8');
  const env = parseEnvFile(envText);

  // Check key config
  console.log(`Using Embed Model: ${env.OPENAI_EMBEDDING_MODEL}`);
  console.log(`Using Base URL: ${env.OPENAI_BASE_URL}`);

  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

  // Normalize base URL logic
  let baseURL = env.OPENAI_BASE_URL;
  if (baseURL && !baseURL.endsWith('/v1')) {
    baseURL = baseURL.replace(/\/+$/, '') + '/v1';
  }

  const openai = createOpenAI({
    baseURL,
    apiKey: env.OPENAI_API_KEY,
  });
  
  const embeddingModel = openai.embedding(env.OPENAI_EMBEDDING_MODEL);

  const query = "openai";
  console.log(`\n🔍 Testing query: "${query}"`);

  // 1. Generate Embedding
  console.log("Generating embedding...");
  const { embedding } = await embed({
    model: embeddingModel,
    value: query,
  });
  console.log(`Embedding generated (len: ${embedding.length})`);

  // 2. Call RPC directly with very loose thresholds
  console.log("Calling search_articles RPC...");
  const { data, error } = await supabase.rpc('search_articles', {
    query_embedding: embedding,
    match_threshold: 0.01, // Super low threshold
    match_count: 5,
    filter_days: 3650, // 10 years
  });

  if (error) {
    console.error("RPC Error:", error);
    return;
  }

  console.log(`\nFound ${data.length} results:`);
  data.forEach((a, i) => {
    console.log(`[${i+1}] ${a.title}`);
    console.log(`    Similarity: ${a.similarity.toFixed(4)}`);
    console.log(`    Date: ${a.published_at}`);
  });
}

main().catch(console.error);

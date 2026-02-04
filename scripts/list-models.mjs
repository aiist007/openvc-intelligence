import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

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

  let baseUrl = env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  if (!baseUrl.endsWith('/v1')) baseUrl += '/v1';
  
  const apiKey = env.OPENAI_API_KEY;

  console.log(`Querying models from: ${baseUrl}`);

  try {
    const response = await fetch(`${baseUrl}/models`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    const models = data.data || [];

    console.log(`Found ${models.length} models.`);
    
    // Filter for Gemini or Antigravity
    const matches = models.filter(m => 
        m.id.toLowerCase().includes('gemini') || 
        m.id.toLowerCase().includes('antigravity') ||
        m.id.toLowerCase().includes('google')
    );

    console.log('\n--- Matching Models ---');
    if (matches.length > 0) {
        matches.forEach(m => console.log(`- ${m.id}`));
    } else {
        console.log('No models found matching "gemini", "antigravity", or "google".');
        console.log('\n--- First 10 Models ---');
        models.slice(0, 10).forEach(m => console.log(`- ${m.id}`));
    }

  } catch (error) {
    console.error('Error fetching models:', error.message);
  }
}

main().catch(console.error);

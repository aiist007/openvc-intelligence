import { createOpenAI } from '@ai-sdk/openai';

function normalizeBaseUrl(input?: string) {
  if (!input) return undefined;
  const trimmed = input.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/v1')) return trimmed;
  return `${trimmed}/v1`;
}

const client = createOpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: normalizeBaseUrl(process.env.OPENAI_BASE_URL),
});

export function getChatModel() {
  return client(process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini');
}

export function getEmbeddingModel() {
  return client.embedding(process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small');
}

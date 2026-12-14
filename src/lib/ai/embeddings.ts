import { getServerEnv, isOpenAiConfigured } from '@/config/env';

const LOCAL_EMBEDDING_DIMS = 64;

/**
 * Computes a deterministic, normalized local vector over word tokens and character
 * trigrams for offline/test similarity ranking when no embedding API key is active.
 */
export function computeDeterministicEmbedding(text: string, dims = LOCAL_EMBEDDING_DIMS): number[] {
  const vec = new Array<number>(dims).fill(0);
  const normalized = text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  if (!normalized) return vec;

  const tokens = normalized.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i += 1) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const bucket = Math.abs(hash) % dims;
    vec[bucket] += 1;

    for (let i = 0; i <= token.length - 3; i += 1) {
      const tri = token.slice(i, i + 3);
      let triHash = 2166136261;
      for (let j = 0; j < tri.length; j += 1) {
        triHash ^= tri.charCodeAt(j);
        triHash = Math.imul(triHash, 16777619);
      }
      vec[Math.abs(triHash) % dims] += 0.5;
    }
  }

  let norm = 0;
  for (const val of vec) norm += val * val;
  norm = Math.sqrt(norm);
  if (norm === 0) return vec;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Generates an embedding vector via OpenAI text-embedding-3-small when configured,
 * falling back to deterministic local semantic vectors in offline/local dev mode.
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  if (!isOpenAiConfigured()) {
    return computeDeterministicEmbedding(text);
  }

  const env = getServerEnv();
  try {
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.openAiApiKey}`,
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: text.slice(0, 4000),
      }),
    });
    if (!res.ok) {
      return computeDeterministicEmbedding(text);
    }
    const json = (await res.json()) as {
      data?: Array<{ embedding?: number[] }>;
    };
    const emb = json.data?.[0]?.embedding;
    return Array.isArray(emb) && emb.length > 0 ? emb : computeDeterministicEmbedding(text);
  } catch {
    return computeDeterministicEmbedding(text);
  }
}

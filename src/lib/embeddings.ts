/**
 * Generates 384-dimensional normalized gte-small semantic embeddings via our secured
 * Supabase Edge Function (`outliers-embed`).
 *
 * Uses small chunks (2 texts, <= 700 chars each, ~400ms total — well under the 2s Edge CPU cap)
 * with bounded concurrency and per-item retry fallback so one slow request can never drop
 * embeddings for an entire batch of newly discovered posts.
 */

const CHUNK_SIZE = 2;
const MAX_CONCURRENCY = 3;
const MAX_CHARS = 700;

async function embedChunk(inputs: string[]): Promise<number[][]> {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.OUTLIERS_EMBED_SECRET;
  if (!baseUrl) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (secret) headers["x-embed-secret"] = secret;

  const res = await fetch(`${baseUrl}/functions/v1/outliers-embed`, {
    method: "POST",
    headers,
    body: JSON.stringify({ inputs }),
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Embedding service failed (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as { embeddings?: number[][] };
  if (!Array.isArray(data.embeddings) || data.embeddings.length !== inputs.length) {
    throw new Error("Embedding service returned unexpected shape");
  }
  return data.embeddings;
}

async function embedPairWithFallback(inputs: string[]): Promise<Array<number[] | null>> {
  try {
    return await embedChunk(inputs);
  } catch (err) {
    console.warn("Embedding chunk failed, retrying per item:", err instanceof Error ? err.message : err);
    const out: Array<number[] | null> = [];
    for (const item of inputs) {
      try {
        const [vec] = await embedChunk([item.slice(0, 400) || " "]);
        out.push(vec);
      } catch (singleErr) {
        console.error("Single-item embedding failed:", singleErr instanceof Error ? singleErr.message : singleErr);
        out.push(null);
      }
    }
    return out;
  }
}

export async function embedTexts(texts: string[]): Promise<Array<number[] | null>> {
  if (texts.length === 0) return [];
  const cleaned = texts.map((t) => t.trim().slice(0, MAX_CHARS) || " ");

  const chunks: Array<{ start: number; items: string[] }> = [];
  for (let i = 0; i < cleaned.length; i += CHUNK_SIZE) {
    chunks.push({ start: i, items: cleaned.slice(i, i + CHUNK_SIZE) });
  }

  const results: Array<number[] | null> = new Array(cleaned.length).fill(null);

  for (let i = 0; i < chunks.length; i += MAX_CONCURRENCY) {
    const window = chunks.slice(i, i + MAX_CONCURRENCY);
    const windowResults = await Promise.all(window.map((c) => embedPairWithFallback(c.items)));
    for (let j = 0; j < window.length; j++) {
      const { start } = window[j];
      const vecs = windowResults[j];
      for (let k = 0; k < vecs.length; k++) {
        results[start + k] = vecs[k];
      }
    }
  }

  return results;
}

export async function embedQuery(query: string): Promise<number[]> {
  const [vec] = await embedChunk([query.trim().slice(0, MAX_CHARS) || " "]);
  return vec;
}

export function toPgVector(vec: number[]): string {
  return `[${vec.map((v) => Number(v.toFixed(6))).join(",")}]`;
}

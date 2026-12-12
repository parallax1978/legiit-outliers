/**
 * Generates 384-dimensional normalized gte-small semantic embeddings via our secured
 * Supabase Edge Function (`outliers-embed`). Runs in small parallel chunks (<= 4 texts per request)
 * to stay well within Edge Function CPU limits with zero third-party embedding API spend.
 */

const CHUNK_SIZE = 4;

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

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const cleaned = texts.map((t) => t.trim().slice(0, 1800) || " ");
  const chunks: string[][] = [];
  for (let i = 0; i < cleaned.length; i += CHUNK_SIZE) {
    chunks.push(cleaned.slice(i, i + CHUNK_SIZE));
  }
  const results = await Promise.all(chunks.map((chunk) => embedChunk(chunk)));
  return results.flat();
}

export async function embedQuery(query: string): Promise<number[]> {
  const [vec] = await embedTexts([query]);
  return vec;
}

export function toPgVector(vec: number[]): string {
  return `[${vec.map((v) => Number(v.toFixed(6))).join(",")}]`;
}

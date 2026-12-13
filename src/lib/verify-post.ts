const POST_ID_REGEX = /^\d{15,22}$/;
const TWITTER_EPOCH_MS = 1288834974657n;

export interface VerifiableCandidate {
  x_post_id: string;
  author_handle: string;
  post_text: string;
  posted_at: string;
}

export function snowflakeTimestampMs(postId: string): number | null {
  if (!POST_ID_REGEX.test(postId)) return null;
  try {
    const ms = Number((BigInt(postId) >> 22n) + TWITTER_EPOCH_MS);
    if (!Number.isFinite(ms) || ms < Number(TWITTER_EPOCH_MS)) return null;
    return ms;
  } catch {
    return null;
  }
}

function extractMeaningfulWords(raw: string): Set<string> {
  return new Set(
    raw
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/&amp;|&lt;|&gt;|&quot;|&#39;|&mdash;|&nbsp;/g, " ")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4),
  );
}

function extractOembedText(html: string): string {
  const match = html.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  if (!match?.[1]) return "";
  return match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function passesSnowflakeSanity(candidate: VerifiableCandidate): boolean {
  const sfMs = snowflakeTimestampMs(candidate.x_post_id);
  if (sfMs === null) return false;
  // Reject future snowflake IDs (>24h ahead of now)
  if (sfMs > Date.now() + 86_400_000) return false;
  const reportedMs = Date.parse(candidate.posted_at);
  if (Number.isFinite(reportedMs) && Math.abs(sfMs - reportedMs) > 48 * 3_600_000) {
    return false;
  }
  return true;
}

async function verifySingleCandidate(candidate: VerifiableCandidate): Promise<boolean> {
  if (!POST_ID_REGEX.test(candidate.x_post_id)) return false;

  const sfMs = snowflakeTimestampMs(candidate.x_post_id);
  if (sfMs === null || sfMs > Date.now() + 86_400_000) return false;

  const oembedUrl = `https://publish.twitter.com/oembed?url=${encodeURIComponent(
    `https://x.com/i/status/${candidate.x_post_id}`,
  )}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(oembedUrl, {
      headers: { "User-Agent": "curl/8.0" },
      signal: controller.signal,
      cache: "no-store",
    });

    // Authoritative rejection: post ID does not exist or is inaccessible
    if (res.status === 404 || res.status === 403) {
      return false;
    }

    // Transient error: fall back to snowflake timestamp consistency check
    if (!res.ok) {
      return passesSnowflakeSanity(candidate);
    }

    const data = (await res.json()) as { author_url?: string; html?: string };
    const realHandle = data.author_url?.split("/").filter(Boolean).pop()?.toLowerCase() ?? "";
    if (realHandle && realHandle !== candidate.author_handle.toLowerCase()) {
      return false;
    }

    // Also guard against same-author wrong-tweet ID swaps
    if (data.html) {
      const oembedText = extractOembedText(data.html);
      const storedWords = extractMeaningfulWords(candidate.post_text);
      const liveWords = extractMeaningfulWords(oembedText);
      if (storedWords.size >= 4 && liveWords.size >= 4) {
        let overlap = 0;
        for (const w of liveWords) {
          if (storedWords.has(w)) overlap++;
        }
        if (overlap / Math.min(storedWords.size, liveWords.size) < 0.25) {
          return false;
        }
      }
    }

    return true;
  } catch {
    return passesSnowflakeSanity(candidate);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies every Grok-discovered post ID against X's public oEmbed endpoint before storing,
 * rejecting garbled 404 IDs and swapped/wrong-author post IDs.
 */
export async function filterVerifiedCandidates<T extends VerifiableCandidate>(
  candidates: T[],
  deadlineMs = 16_000,
): Promise<T[]> {
  if (candidates.length === 0) return [];

  const accepted = new Array<boolean>(candidates.length).fill(false);
  const startedAt = Date.now();
  let cursor = 0;

  async function worker() {
    while (cursor < candidates.length) {
      const idx = cursor++;
      const candidate = candidates[idx];
      if (Date.now() - startedAt > deadlineMs) {
        accepted[idx] = passesSnowflakeSanity(candidate);
        continue;
      }
      accepted[idx] = await verifySingleCandidate(candidate);
    }
  }

  const concurrency = Math.min(12, candidates.length);
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return candidates.filter((_, idx) => accepted[idx]);
}

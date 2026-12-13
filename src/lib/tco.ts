const TCO_REGEX = /https?:\/\/t\.co\/([A-Za-z0-9]{4,20})/g;
const META_REFRESH_REGEX = /URL=(https?:\/\/[^"'\s>]+)/i;
const SELF_MEDIA_REGEX = /^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/[^/]+\/status\/(\d+)\/(?:photo|video)\/\d+\/?$/i;

async function fetchTcoLocation(code: string, method: "HEAD" | "GET", timeoutMs: number): Promise<string | null> {
  // Strictly hardcoded t.co host with validated alphanumeric code
  const url = `https://t.co/${code}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method,
      redirect: "manual",
      headers: { "User-Agent": "curl/8.0" },
      signal: controller.signal,
      cache: "no-store",
    });

    const location = res.headers.get("location");
    if (location && /^https?:\/\//i.test(location)) {
      try {
        const parsed = new URL(location);
        if (parsed.hostname !== "t.co") {
          return location;
        }
      } catch {
        // ignore invalid redirect URL
      }
    }

    if (method === "GET" && res.status === 200) {
      const html = (await res.text()).slice(0, 4096);
      const match = html.match(META_REFRESH_REGEX);
      if (match?.[1]) {
        try {
          const parsed = new URL(match[1]);
          if ((parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.hostname !== "t.co") {
            return match[1];
          }
        } catch {
          // ignore
        }
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveTcoCode(code: string): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const loc = await fetchTcoLocation(code, "HEAD", 4000);
    if (loc) return loc;
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  return fetchTcoLocation(code, "GET", 4000);
}

/**
 * Resolves https://t.co/<code> short links across a batch of post texts in parallel
 * using modest concurrency (4) so t.co does not throttle connections.
 */
export async function expandTcoLinksInTexts(
  items: Array<{ post_text: string; x_post_id?: string }>,
  deadlineMs = 15_000,
): Promise<string[]> {
  const codeSet = new Set<string>();
  for (const item of items) {
    let match: RegExpExecArray | null;
    TCO_REGEX.lastIndex = 0;
    while ((match = TCO_REGEX.exec(item.post_text)) !== null) {
      codeSet.add(match[1]);
      if (codeSet.size >= 120) break;
    }
    if (codeSet.size >= 120) break;
  }

  if (codeSet.size === 0) {
    return items.map((i) => i.post_text);
  }

  const codes = Array.from(codeSet);
  const resolvedMap = new Map<string, string>();
  const startedAt = Date.now();
  let cursor = 0;

  async function worker() {
    while (cursor < codes.length) {
      if (Date.now() - startedAt > deadlineMs) return;
      const idx = cursor++;
      const code = codes[idx];
      const expanded = await resolveTcoCode(code);
      if (expanded) {
        resolvedMap.set(code, expanded);
      }
    }
  }

  const concurrency = Math.min(4, codes.length);
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (resolvedMap.size === 0) {
    return items.map((i) => i.post_text);
  }

  return items.map((item) => {
    const replaced = item.post_text.replace(TCO_REGEX, (full, code: string) => {
      const dest = resolvedMap.get(code);
      if (!dest) return full;
      const mediaMatch = dest.match(SELF_MEDIA_REGEX);
      if (mediaMatch && (!item.x_post_id || mediaMatch[1] === item.x_post_id)) {
        return "";
      }
      return dest;
    });
    return replaced.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  });
}

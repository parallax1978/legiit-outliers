import { embedTexts, toPgVector } from "./embeddings";
import { createAdminClient } from "./supabase/server";
import { expandTcoLinksInTexts } from "./tco";
import { filterVerifiedCandidates, snowflakeTimestampMs } from "./verify-post";
import {
  canonicalXUrl,
  extractPostId,
  matchesFilters,
  normalizeHandle,
  sanitizeAvatarUrl,
  sanitizeMediaUrls,
  type OutlierPost,
  type SearchFilters,
} from "./types";

const XAI_BASE_URL = "https://api.x.ai/v1/responses";
const DEFAULT_MODEL = process.env.XAI_MODEL || "grok-4.20-0309-non-reasoning";
const CITATION_MARKUP = /\s*<citation\b[^>]*\/>|\s*\[\[\d+\]\]\([^)\s]*\)|<\/?citation\b[^>]*>/g;
const CREATOR_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface RawDiscoveredPost {
  post_id: string;
  url: string;
  text: string;
  posted_at: string | null;
  author_handle: string;
  author_name: string | null;
  author_avatar_url: string | null;
  views: number | null;
  likes: number | null;
  bookmarks: number | null;
  replies: number | null;
  reposts: number | null;
  media_urls: string[];
}

interface RawCreatorProfile {
  handle: string;
  name: string | null;
  followers: number | null;
  avatar_url: string | null;
  bio: string | null;
  verified: boolean | null;
}

export interface DiscoveryResult {
  discoveredCount: number;
  newlyStoredCount: number;
  updatedExistingCount: number;
  qualifyingNewPosts: OutlierPost[];
  newlyStoredPostIds: string[];
  allStoredNewPosts: number;
}

function cleanText(raw: string): string {
  return raw.replace(CITATION_MARKUP, "").replace(/\u0000/g, "").trim();
}

function safeInt(val: unknown): number | null {
  if (typeof val !== "number" || !Number.isFinite(val) || val < 0) return null;
  return Math.round(val);
}

function parseJsonSafe<T>(text: string): T {
  const trimmed = text.trim();
  const candidates = [
    trimmed,
    trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""),
  ];
  const unfenced = candidates[1].replace(CITATION_MARKUP, "");
  if (unfenced !== candidates[1]) candidates.push(unfenced);
  const start = unfenced.search(/[{[]/);
  const end = Math.max(unfenced.lastIndexOf("}"), unfenced.lastIndexOf("]"));
  if (start !== -1 && end > start) candidates.push(unfenced.slice(start, end + 1));

  for (const c of candidates) {
    try {
      return JSON.parse(c) as T;
    } catch {
      // try next candidate
    }
  }
  throw new Error("Could not parse structured response from Grok");
}

async function callGrokResponses<T>(payload: Record<string, unknown>, timeoutMs = 120_000): Promise<T> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    throw new Error("XAI_API_KEY is not configured on the server");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(XAI_BASE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });

    const raw = await res.text();
    if (!res.ok) {
      let message = raw.slice(0, 240);
      try {
        const parsed = JSON.parse(raw) as { error?: string | { message?: string } };
        if (typeof parsed.error === "string") message = parsed.error;
        else if (parsed.error?.message) message = parsed.error.message;
      } catch {
        // use raw snippet
      }
      throw new Error(`Grok API error (HTTP ${res.status}): ${message}`);
    }

    const data = JSON.parse(raw) as {
      status?: string;
      output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
    };

    const messageItem = data.output?.find((item) => item.type === "message");
    const outputText = messageItem?.content?.find((c) => c.type === "output_text")?.text;
    if (!outputText) {
      throw new Error(`Grok returned no text output (status: ${data.status ?? "unknown"})`);
    }
    return parseJsonSafe<T>(outputText);
  } finally {
    clearTimeout(timer);
  }
}

const POSTS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["posts"],
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "post_id",
          "url",
          "text",
          "posted_at",
          "author_handle",
          "author_name",
          "author_avatar_url",
          "views",
          "likes",
          "bookmarks",
          "replies",
          "reposts",
          "media_urls",
        ],
        properties: {
          post_id: { type: "string" },
          url: { type: "string" },
          text: { type: "string" },
          posted_at: { anyOf: [{ type: "string" }, { type: "null" }] },
          author_handle: { type: "string" },
          author_name: { anyOf: [{ type: "string" }, { type: "null" }] },
          author_avatar_url: { anyOf: [{ type: "string" }, { type: "null" }] },
          views: { anyOf: [{ type: "integer" }, { type: "null" }] },
          likes: { anyOf: [{ type: "integer" }, { type: "null" }] },
          bookmarks: { anyOf: [{ type: "integer" }, { type: "null" }] },
          replies: { anyOf: [{ type: "integer" }, { type: "null" }] },
          reposts: { anyOf: [{ type: "integer" }, { type: "null" }] },
          media_urls: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
};

const PROFILES_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["profiles"],
  properties: {
    profiles: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["handle", "name", "followers", "avatar_url", "bio", "verified"],
        properties: {
          handle: { type: "string" },
          name: { anyOf: [{ type: "string" }, { type: "null" }] },
          followers: { anyOf: [{ type: "integer" }, { type: "null" }] },
          avatar_url: { anyOf: [{ type: "string" }, { type: "null" }] },
          bio: { anyOf: [{ type: "string" }, { type: "null" }] },
          verified: { anyOf: [{ type: "boolean" }, { type: "null" }] },
        },
      },
    },
  },
};

function addDaysIso(daysOffset: number): string {
  return new Date(Date.now() + daysOffset * 86_400_000).toISOString().slice(0, 10);
}

function pickDiscoveryDateWindow(
  maxAgeDays: number | null,
  roundIndex: number,
  hasRecentPosts: boolean,
): { fromDate: string | null; toDateExclusive: string | null; windowLabel: string } {
  const today = addDaysIso(0);
  const tomorrow = addDaysIso(1);

  if (maxAgeDays === null) {
    // "Any time": rotate across explicit tool-level historical date slices because X Top search
    // otherwise stays heavily biased toward the last 30-60 days.
    const slices: Array<[number, number]> = hasRecentPosts
      ? [
          [270, 90], // 3-9 months ago first when recent 90d is already populated
          [540, 270], // 9-18 months ago
          [900, 540], // 18-30 months ago
          [90, 0], // revisit recent 90d with fresh sub-topics
          [1260, 900], // 30-42 months ago
        ]
      : [
          [90, 0],
          [270, 90],
          [540, 270],
          [900, 540],
          [1260, 900],
        ];
    const [startDaysAgo, endDaysAgo] = slices[roundIndex % slices.length];
    const from = addDaysIso(-startDaysAgo);
    const toExcl = endDaysAgo === 0 ? tomorrow : addDaysIso(-endDaysAgo);
    const toLabel = endDaysAgo === 0 ? today : addDaysIso(-endDaysAgo);
    return { fromDate: from, toDateExclusive: toExcl, windowLabel: `between ${from} and ${toLabel}` };
  }

  if (maxAgeDays >= 300) {
    const slices: Array<[number, number]> = hasRecentPosts
      ? [
          [210, 90],
          [maxAgeDays, 210],
          [90, 0],
        ]
      : [
          [90, 0],
          [210, 90],
          [maxAgeDays, 210],
        ];
    const [startDaysAgo, endDaysAgo] = slices[roundIndex % slices.length];
    const from = addDaysIso(-startDaysAgo);
    const toExcl = endDaysAgo === 0 ? tomorrow : addDaysIso(-endDaysAgo);
    const toLabel = endDaysAgo === 0 ? today : addDaysIso(-endDaysAgo);
    return { fromDate: from, toDateExclusive: toExcl, windowLabel: `between ${from} and ${toLabel}` };
  }

  if (maxAgeDays >= 150) {
    const slices: Array<[number, number]> = hasRecentPosts
      ? [
          [maxAgeDays, 90],
          [90, 30],
          [maxAgeDays, 0],
        ]
      : [
          [90, 0],
          [maxAgeDays, 90],
          [90, 30],
        ];
    const [startDaysAgo, endDaysAgo] = slices[roundIndex % slices.length];
    const from = addDaysIso(-startDaysAgo);
    const toExcl = endDaysAgo === 0 ? tomorrow : addDaysIso(-endDaysAgo);
    const toLabel = endDaysAgo === 0 ? today : addDaysIso(-endDaysAgo);
    return { fromDate: from, toDateExclusive: toExcl, windowLabel: `between ${from} and ${toLabel}` };
  }

  if (maxAgeDays >= 60) {
    // 90-day window: slice back past the last 30 days on subsequent clicks to break Top recency bias
    const slices: Array<[number, number]> = [
      [maxAgeDays, 0],
      [maxAgeDays, 30],
      [maxAgeDays, 55],
      [30, 0],
    ];
    const [startDaysAgo, endDaysAgo] = slices[roundIndex % slices.length];
    const from = addDaysIso(-startDaysAgo);
    const toExcl = endDaysAgo === 0 ? tomorrow : addDaysIso(-endDaysAgo);
    const toLabel = endDaysAgo === 0 ? today : addDaysIso(-endDaysAgo);
    return { fromDate: from, toDateExclusive: toExcl, windowLabel: `between ${from} and ${toLabel}` };
  }

  const from = addDaysIso(-maxAgeDays);
  return { fromDate: from, toDateExclusive: tomorrow, windowLabel: `between ${from} and ${today}` };
}

function buildTopicDiscoveryPrompt(
  query: string,
  filters: SearchFilters,
  excludePostIds: string[],
  excludeHandles: string[],
  roundIndex: number,
  windowLabel: string,
  today: string,
): { system: string; user: string } {
  const minViewsHint = filters.minViews ?? 10000;
  const maxFollowersHint = filters.maxFollowers ?? 10000;
  const highBreakout = (filters.minRatio ?? 0) >= 15 || minViewsHint >= 10000;
  const favesTop = highBreakout ? 800 : 200;
  const favesSub = highBreakout ? 450 : 100;
  const favesMid = highBreakout ? 350 : 80;
  const favesLow = highBreakout ? 200 : 40;
  const cleanQ = query.trim().replace(/"/g, "");
  const qTerm = /\s/.test(cleanQ) ? `"${cleanQ}"` : cleanQ;

  const bookmarkHint = filters.requireBookmarksGtLikes
    ? "PRIORITIZE high-save posts where bookmarks > likes (breakout teardowns, resource lists, hacks, tools, workflows, guides, case studies)."
    : "Look for high-engagement breakout posts with strong views and saves.";

  const angleStrategies = [
    `Round A (PURE HIGH-VIRALITY TOPIC + CORE SUB-TOPICS): Call ALL 5 SHORT x_keyword_search queries TOGETHER in your FIRST turn (mode Top, count=10 each). Do NOT force extra words like "guide" or "checklist" onto the main topic query:
  1. \`${qTerm} min_faves:${favesTop} -is:retweet -is:reply\`
  2. Pick the #1 most important specific sub-topic / technique in "${cleanQ}" (e.g. for SEO: \`backlinks\`) with \`min_faves:${favesSub} -is:retweet -is:reply\`
  3. Pick the #2 most important specific tool / platform / concept in "${cleanQ}" (e.g. for SEO: \`"Google Search Console"\`) with \`min_faves:${favesMid} -is:retweet -is:reply\`
  4. Pick the #3 high-intent sub-topic in "${cleanQ}" (e.g. for SEO: \`"organic traffic"\`) with \`min_faves:${favesSub} -is:retweet -is:reply\`
  5. \`${qTerm} bookmark min_faves:${favesMid} -is:retweet -is:reply\``,
    `Round B (BREAKOUT HACKS, FREE RESOURCES & FRESH SUB-TOPICS): Call ALL 5 SHORT x_keyword_search queries TOGETHER in your FIRST turn (mode Top, count=10 each):
  1. \`${qTerm} min_faves:${favesMid} -is:retweet -is:reply\`
  2. \`${qTerm} free min_faves:${favesSub} -is:retweet -is:reply\`
  3. \`${qTerm} (hack OR trick) min_faves:${favesMid} -is:retweet -is:reply\`
  4. Pick a fresh practitioner sub-topic in "${cleanQ}" with \`min_faves:${favesSub} -is:retweet -is:reply\`
  5. Pick a second fresh practitioner sub-topic in "${cleanQ}" with \`min_faves:${favesMid} -is:retweet -is:reply\``,
    `Round C (GUIDES, FRAMEWORKS & SEMANTIC SWEEP): Call ALL 5 SHORT searches TOGETHER in your FIRST turn (mode Top, count=10 each):
  1. \`${qTerm} guide min_faves:${favesMid} -is:retweet -is:reply\`
  2. \`${qTerm} (checklist OR workflow) min_faves:${favesMid} -is:retweet -is:reply\`
  3. \`${qTerm} "step by step" min_faves:${favesLow} -is:retweet -is:reply\`
  4. Pick a specific tactical sub-niche in "${cleanQ}" with \`min_faves:${favesMid} -is:retweet -is:reply\`
  5. x_semantic_search with a strictly on-topic query purely about "${cleanQ}" tactics, tools, and lessons learned`,
    `Round D (MID-TIER VIRAL SWEEP & ADJACENT SUB-NICHES): Call ALL 5 SHORT x_keyword_search queries TOGETHER in your FIRST turn (mode Top, count=10 each):
  1. \`${qTerm} min_faves:${favesLow} -is:retweet -is:reply\`
  2. \`${qTerm} (template OR prompt OR playbook) min_faves:${favesLow} -is:retweet -is:reply\`
  3. Pick 3 distinct lesser-explored sub-topics or tools in "${cleanQ}" each with \`min_faves:${favesLow} -is:retweet -is:reply\``,
  ];

  const strategy = angleStrategies[roundIndex % angleStrategies.length];
  const excludedIdsNote =
    excludePostIds.length > 0
      ? `\nDO NOT RETURN ANY OF THESE ALREADY-DISCOVERED POST IDs (actively find NEW posts instead):\n${excludePostIds.slice(0, 60).join(", ")}`
      : "";
  const excludedHandlesNote =
    excludeHandles.length > 0
      ? `\nPrefer discovering posts from creators NOT in this already-seen list unless they have a brand-new unseen post: ${excludeHandles.slice(0, 25).map((h) => `@${h}`).join(", ")}`
      : "";

  const system = [
    "You discover breakout public X posts genuinely about the user's topic using x_keyword_search and x_semantic_search.",
    "STRICT RULES:",
    "1. Return ONLY real posts returned by your X search tools in this request. NEVER invent, guess, or recall any post, URL, text, timestamp, media URL, or metric.",
    "2. SPEED RULE: Issue ALL 5 search tool calls in parallel in your FIRST turn, then immediately output the final JSON. Do NOT call x_user_search or x_thread_fetch.",
    "3. X SEARCH SYNTAX RULE: Keep every x_keyword_search query SHORT. Quote multi-word topics. Always wrap any OR group in parentheses.",
    `4. STAY STRICTLY ON-TOPIC for "${cleanQ}": ONLY include posts whose main subject is genuinely "${cleanQ}" (or its direct sub-topics). Discard off-topic viral posts (e.g. YouTube growth, gaming, politics, sports, prayers, unrelated crypto/news).`,
    `5. Aim for high-reach breakout posts (especially 50,000+ to 1,000,000+ views, >${minViewsHint.toLocaleString()} views) from independent creators (preferring <${maxFollowersHint.toLocaleString()} followers over giant media outlets/brands). ${bookmarkHint}`,
    "6. Return up to 30 distinct genuine ON-TOPIC posts returned by your searches, ordering high-view posts with bookmarks > likes FIRST. Do NOT drop genuine on-topic posts because of unknown follower counts — our server verifies exact follower counts in the next step and saves every discovered post.",
    "7. Copy every number (views, likes, bookmarks, replies, reposts) as an exact plain integer exactly as returned by the tool, or null if not shown. NEVER estimate or round.",
    "8. Copy each post's EXACT post_id and url verbatim from the SAME tool result item as its author_handle and text (never swap IDs across rows), skip replies to other accounts, copy text word-for-word (up to 1,000 chars), exact https://pbs.twimg.com/... media_urls if shown (otherwise []), and exact https://pbs.twimg.com/profile_images/... author_avatar_url if shown (otherwise null).",
  ].join("\n");

  const user = [
    `Today is ${today} (UTC). Search X for fresh, genuinely on-topic, high-performing breakout posts about "${cleanQ}" published ${windowLabel}.`,
    strategy,
    excludedIdsNote,
    excludedHandlesNote,
    `Return up to 30 distinct genuine ON-TOPIC posts with exact transcribed metrics (putting high-view posts with bookmarks > likes first) so all discovered posts are saved to the shared database.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, user };
}

function buildCreatorDiscoveryPrompt(
  handle: string,
  excludePostIds: string[],
  fromDate: string | null,
  today: string,
  baselinePosts = 50,
): { system: string; user: string } {
  const excludedIdsNote =
    excludePostIds.length > 0
      ? `\nDO NOT RETURN THESE ALREADY-STORED POST IDs (find OTHER posts by @${handle}, paging further back with max_id: or until: as needed):\n${excludePostIds.slice(0, 60).join(", ")}`
      : "";

  const targetCount = Math.min(50, Math.max(25, baselinePosts));
  const system = [
    "You retrieve public original X posts from a specific creator using x_keyword_search so our system can calculate an accurate median-views baseline across their recent posts and spot outlier posts (>= 3x median views).",
    "STRICT RULES:",
    "1. Return ONLY real posts returned by your X search tools in this request. NEVER invent any post, URL, text, timestamp, or metric.",
    `2. Gather up to ${targetCount} distinct original posts from @${handle}. Page backward through their timeline using Latest sort with max_id: or until:YYYY-MM-DD so you capture an unbiased sample of their last ${targetCount} recent posts (both typical posts AND breakout posts), PLUS a Top-sorted search so their highest-performing posts are included.`,
    "3. Return EVERY distinct genuine post returned by your searches (up to 50 posts) — do NOT drop lower-view posts; normal posts are essential for computing an accurate median views baseline.",
    "4. Copy every number (views, likes, bookmarks, replies, reposts) as an exact plain integer exactly as returned by the tool, or null if not shown.",
    "5. Copy exact text word-for-word and exact pbs.twimg.com media/avatar URLs if shown.",
    "6. Do NOT call x_user_search in this step — spend all tool calls on x_keyword_search.",
  ].join("\n");

  const topSearchQuery = fromDate
    ? `from:${handle} -is:retweet -is:reply since:${fromDate}`
    : `from:${handle} -is:retweet -is:reply`;
  const user = [
    `Today is ${today} (UTC). Collect up to ${targetCount} original public X posts authored by @${handle} to build their recent ${targetCount}-post baseline and capture their top breakout posts.`,
    `Search strategy:`,
    `1. Call x_keyword_search for \`from:${handle} -is:retweet -is:reply\` (mode Latest, count=10) to get their newest original posts.`,
    `2. Page backward 2-3 more times with \`from:${handle} -is:retweet -is:reply max_id:<lowest_id_minus_1>\` (or earlier \`until:YYYY-MM-DD\`, mode Latest, count=10) to build an unbiased baseline of up to ${targetCount} recent posts.`,
    `3. Also run \`${topSearchQuery}\` (mode Top, count=10) so their highest-performing breakout posts in the active date range are guaranteed to be captured.`,
    excludedIdsNote,
    `Return EVERY distinct genuine post you retrieved with exact metrics so all discovered posts are stored in the shared database.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { system, user };
}

async function lookupCreatorProfiles(handles: string[]): Promise<Map<string, RawCreatorProfile>> {
  const result = new Map<string, RawCreatorProfile>();
  if (handles.length === 0) return result;

  const admin = createAdminClient();
  const normalized = [...new Set(handles.map((h) => h.toLowerCase()))];

  // Check cached creator profiles first (fresh within 24h)
  const { data: cached } = await admin
    .from("outliers_creators")
    .select("handle, display_name, avatar_url, followers_count, bio, verified, updated_at")
    .in("handle", normalized);

  const now = Date.now();
  const missing: string[] = [];
  const cachedSet = new Set<string>();

  for (const row of cached ?? []) {
    const updatedMs = Date.parse(row.updated_at);
    if (Number.isFinite(updatedMs) && now - updatedMs < CREATOR_CACHE_TTL_MS) {
      cachedSet.add(row.handle.toLowerCase());
      result.set(row.handle.toLowerCase(), {
        handle: row.handle.toLowerCase(),
        name: row.display_name,
        followers: row.followers_count,
        avatar_url: row.avatar_url,
        bio: row.bio,
        verified: row.verified,
      });
    }
  }

  for (const h of normalized) {
    if (!cachedSet.has(h)) missing.push(h);
  }

  if (missing.length === 0) return result;

  // Batch look up missing handles in parallel chunks of up to 8 per Grok call for low latency
  const chunks: string[][] = [];
  for (let i = 0; i < missing.length; i += 8) {
    chunks.push(missing.slice(i, i + 8));
  }

  const fetchedBatches = await Promise.all(
    chunks.map(async (batch) => {
      try {
        const res = await callGrokResponses<{ profiles: RawCreatorProfile[] }>(
          {
            model: DEFAULT_MODEL,
            tools: [
              {
                type: "x_search",
                enable_image_understanding: false,
                enable_video_understanding: false,
              },
            ],
            tool_choice: "auto",
            max_turns: 2,
            temperature: 0.2,
            max_output_tokens: 4500,
            text: {
              format: {
                type: "json_schema",
                name: "creator_profiles",
                schema: PROFILES_JSON_SCHEMA,
              },
            },
            input: [
              {
                role: "system",
                content:
                  "Look up ALL requested X handles using x_user_search in parallel in your FIRST turn and transcribe exact followers_count (plain integer), display name, bio, verified boolean, and exact https://pbs.twimg.com/profile_images/... avatar URL. NEVER invent or guess follower counts; set followers to null if the user was not found.",
              },
              {
                role: "user",
                content: `Look up every one of these X accounts with x_user_search (count=1 each) in parallel and return their exact follower counts and profile info:\n${batch.map((h) => `@${h}`).join("\n")}`,
              },
            ],
          },
          45_000,
        );
        return res.profiles ?? [];
      } catch (err) {
        console.error("Creator lookup batch error:", err);
        return [];
      }
    }),
  );

  const toUpsert: Array<{
    handle: string;
    display_name: string | null;
    avatar_url: string | null;
    followers_count: number;
    bio: string | null;
    verified: boolean;
    updated_at: string;
  }> = [];

  for (const prof of fetchedBatches.flat()) {
    const h = normalizeHandle(prof.handle);
    const followers = safeInt(prof.followers);
    if (!h || followers === null) continue;
    const avatar = sanitizeAvatarUrl(prof.avatar_url);
    const name = prof.name ? cleanText(prof.name).slice(0, 120) : null;
    const bio = prof.bio ? cleanText(prof.bio).slice(0, 500) : null;
    const entry: RawCreatorProfile = {
      handle: h,
      name,
      followers,
      avatar_url: avatar,
      bio,
      verified: prof.verified === true,
    };
    result.set(h, entry);
    toUpsert.push({
      handle: h,
      display_name: name,
      avatar_url: avatar,
      followers_count: followers,
      bio,
      verified: prof.verified === true,
      updated_at: new Date().toISOString(),
    });
  }

  if (toUpsert.length > 0) {
    // Deduplicate by handle before upsert
    const deduped = Array.from(new Map(toUpsert.map((row) => [row.handle, row])).values());
    await admin.from("outliers_creators").upsert(deduped, { onConflict: "handle" });
  }

  return result;
}

export async function discoverOutliersWithGrok(params: {
  query: string;
  creatorHandle: string | null;
  filters: SearchFilters;
  excludePostIds: string[];
  excludeHandles?: string[];
  roundIndex?: number;
  hasRecentPosts?: boolean;
}): Promise<DiscoveryResult> {
  const {
    query,
    creatorHandle,
    filters,
    excludePostIds,
    excludeHandles = [],
    roundIndex = 0,
    hasRecentPosts = false,
  } = params;
  const maxAgeDays = filters.maxAgeDays;
  const today = addDaysIso(0);
  const creatorFromDate = maxAgeDays !== null ? addDaysIso(-maxAgeDays) : null;
  const topicWindow = pickDiscoveryDateWindow(maxAgeDays, roundIndex, hasRecentPosts);

  const prompt = creatorHandle
    ? buildCreatorDiscoveryPrompt(creatorHandle, excludePostIds, creatorFromDate, today, filters.baselinePosts)
    : buildTopicDiscoveryPrompt(
        query,
        filters,
        excludePostIds,
        excludeHandles,
        roundIndex,
        topicWindow.windowLabel,
        today,
      );

  // Step A: Discover real posts via Grok x_search (never set allowed_x_handles on tool).
  // For topic searches, pass the explicit tool-level from_date/to_date slice so "Any time" and older ranges
  // genuinely reach historical months/years instead of repeating X Top's last-30-day bias.
  // For creator searches, omit tool-level from_date so we gather an unbiased last-50-posts baseline.
  const xSearchTool: Record<string, unknown> = {
    type: "x_search",
    enable_image_understanding: false,
    enable_video_understanding: false,
  };
  if (!creatorHandle && topicWindow.fromDate && topicWindow.toDateExclusive) {
    xSearchTool.from_date = topicWindow.fromDate;
    xSearchTool.to_date = topicWindow.toDateExclusive;
  }

  const stepA = await callGrokResponses<{ posts: RawDiscoveredPost[] }>({
    model: DEFAULT_MODEL,
    tools: [xSearchTool],
    tool_choice: "auto",
    max_turns: creatorHandle ? 6 : 3,
    temperature: 0.4,
    top_p: 0.95,
    max_output_tokens: creatorHandle ? 28000 : 20000,
    text: {
      format: {
        type: "json_schema",
        name: "discovered_posts",
        schema: POSTS_JSON_SCHEMA,
      },
    },
    input: [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ],
  });

  // Clean, validate, and deduplicate raw posts returned by Step A
  const seenInBatch = new Set<string>();
  const validCandidates: Array<{
    x_post_id: string;
    x_url: string;
    author_handle: string;
    author_name: string | null;
    author_avatar_url: string | null;
    post_text: string;
    media_urls: string[];
    posted_at: string;
    views: number | null;
    likes: number | null;
    bookmarks: number | null;
    replies: number | null;
    reposts: number | null;
  }> = [];

  function snowflakeToIso(postId: string): string | null {
    try {
      const idBig = BigInt(postId);
      const ms = Number((idBig >> BigInt(22)) + BigInt(1288834974657));
      if (!Number.isFinite(ms) || ms < 1288834974657 || ms > Date.now() + 86_400_000) return null;
      return new Date(ms).toISOString();
    } catch {
      return null;
    }
  }

  for (const raw of stepA.posts ?? []) {
    const postId = extractPostId(raw.post_id, raw.url);
    const handle = normalizeHandle(raw.author_handle);
    if (!postId || !handle) continue;
    if (seenInBatch.has(postId)) continue;

    const text = cleanText(raw.text ?? "");
    const mediaUrls = sanitizeMediaUrls(raw.media_urls);
    if (text.length === 0 && mediaUrls.length === 0) continue;

    const parsedDate = raw.posted_at ? Date.parse(raw.posted_at) : NaN;
    const postedIso = Number.isFinite(parsedDate)
      ? new Date(parsedDate).toISOString()
      : snowflakeToIso(postId);
    if (!postedIso) continue;

    seenInBatch.add(postId);
    validCandidates.push({
      x_post_id: postId,
      x_url: canonicalXUrl(handle, postId),
      author_handle: handle,
      author_name: raw.author_name ? cleanText(raw.author_name).slice(0, 120) : null,
      author_avatar_url: sanitizeAvatarUrl(raw.author_avatar_url),
      post_text: text.slice(0, 4000),
      media_urls: mediaUrls,
      posted_at: postedIso,
      views: safeInt(raw.views),
      likes: safeInt(raw.likes),
      bookmarks: safeInt(raw.bookmarks),
      replies: safeInt(raw.replies),
      reposts: safeInt(raw.reposts),
    });
  }

  if (validCandidates.length === 0) {
    return {
      discoveredCount: 0,
      newlyStoredCount: 0,
      updatedExistingCount: 0,
      qualifyingNewPosts: [],
      newlyStoredPostIds: [],
      allStoredNewPosts: 0,
    };
  }

  // Verify every post ID against X public oEmbed, look up creator follower counts, AND expand t.co links in parallel!
  const handlesToLookup = [...new Set(validCandidates.map((c) => c.author_handle))];
  const [verifiedRaw, profileMap, expandedAllTexts] = await Promise.all([
    filterVerifiedCandidates(validCandidates),
    lookupCreatorProfiles(handlesToLookup),
    expandTcoLinksInTexts(validCandidates).catch(() => validCandidates.map((c) => c.post_text)),
  ]);

  const expandedByPostId = new Map<string, string>();
  for (let i = 0; i < validCandidates.length; i++) {
    if (expandedAllTexts[i]) {
      expandedByPostId.set(validCandidates[i].x_post_id, expandedAllTexts[i].slice(0, 4000));
    }
  }

  const verifiedCandidates = verifiedRaw.map((c) => {
    const sfMs = snowflakeTimestampMs(c.x_post_id);
    return {
      ...c,
      post_text: expandedByPostId.get(c.x_post_id) ?? c.post_text,
      posted_at: sfMs !== null ? new Date(sfMs).toISOString() : c.posted_at,
    };
  });

  if (verifiedCandidates.length === 0) {
    return {
      discoveredCount: 0,
      newlyStoredCount: 0,
      updatedExistingCount: 0,
      qualifyingNewPosts: [],
      newlyStoredPostIds: [],
      allStoredNewPosts: 0,
    };
  }

  // Check which verified post IDs already exist in outliers_posts
  const admin = createAdminClient();
  const candidateIds = verifiedCandidates.map((c) => c.x_post_id);
  const { data: existingRows } = await admin
    .from("outliers_posts")
    .select("x_post_id, author_followers, embedding")
    .in("x_post_id", candidateIds);

  const existingIdSet = new Set((existingRows ?? []).map((r) => r.x_post_id));

  // Separate truly new verified posts vs existing verified posts
  const newCandidates = verifiedCandidates.filter((c) => !existingIdSet.has(c.x_post_id));
  const existingCandidates = verifiedCandidates.filter((c) => existingIdSet.has(c.x_post_id));

  // Generate 384-dim semantic embeddings for all new candidates via outliers-embed Edge Function
  let newEmbeddings: Array<number[] | null> = [];
  if (newCandidates.length > 0) {
    try {
      newEmbeddings = await embedTexts(newCandidates.map((c) => c.post_text || `@${c.author_handle}`));
    } catch (err) {
      console.error("Embedding generation error for discovered posts:", err);
      newEmbeddings = [];
    }
  }

  const nowIso = new Date().toISOString();
  const rowsToInsert = newCandidates.map((c, idx) => {
    const prof = profileMap.get(c.author_handle);
    return {
      x_post_id: c.x_post_id,
      x_url: c.x_url,
      author_handle: c.author_handle,
      author_name: prof?.name ?? c.author_name,
      author_avatar_url: prof?.avatar_url ?? c.author_avatar_url,
      author_followers: prof?.followers ?? null,
      post_text: c.post_text,
      media_urls: c.media_urls,
      posted_at: c.posted_at,
      views: c.views,
      likes: c.likes,
      bookmarks: c.bookmarks,
      replies: c.replies,
      reposts: c.reposts,
      embedding: newEmbeddings[idx] ? toPgVector(newEmbeddings[idx]) : null,
      discovered_at: nowIso,
      metrics_updated_at: nowIso,
    };
  });

  let storedNewRows: OutlierPost[] = [];
  if (rowsToInsert.length > 0) {
    const { data: inserted, error: insertError } = await admin
      .from("outliers_posts")
      .upsert(rowsToInsert, { onConflict: "x_post_id", ignoreDuplicates: false })
      .select(
        "id, x_post_id, x_url, author_handle, author_name, author_avatar_url, author_followers, post_text, media_urls, posted_at, views, likes, bookmarks, replies, reposts, views_to_followers_ratio, discovered_at",
      );

    if (insertError) {
      console.error("Error storing discovered posts:", insertError);
      throw new Error(`Failed to store discovered posts: ${insertError.message}`);
    }
    storedNewRows = (inserted ?? []).map((row) => ({
      ...row,
      media_urls: Array.isArray(row.media_urls) ? (row.media_urls as string[]) : [],
      is_new: true,
    }));
  }

  // Opportunistically refresh fresh metrics on verified existing candidates that reappeared
  if (existingCandidates.length > 0) {
    await Promise.all(
      existingCandidates.map((c) => {
        const prof = profileMap.get(c.author_handle);
        return admin
          .from("outliers_posts")
          .update({
            views: c.views,
            likes: c.likes,
            bookmarks: c.bookmarks,
            replies: c.replies,
            reposts: c.reposts,
            author_followers: prof?.followers ?? undefined,
            author_avatar_url: prof?.avatar_url ?? c.author_avatar_url ?? undefined,
            metrics_updated_at: nowIso,
          })
          .eq("x_post_id", c.x_post_id);
      }),
    );
  }

  const qualifyingNewPosts = creatorHandle
    ? []
    : storedNewRows.filter((post) => matchesFilters(post, filters, false));

  return {
    discoveredCount: verifiedCandidates.length,
    newlyStoredCount: storedNewRows.length,
    updatedExistingCount: existingCandidates.length,
    qualifyingNewPosts,
    newlyStoredPostIds: storedNewRows.map((p) => p.x_post_id),
    allStoredNewPosts: storedNewRows.length,
  };
}

import { formatLanguagesSummary, normalizeLanguages } from "./language";

export type SortOption =
  | "ratio"
  | "multiple"
  | "best"
  | "views"
  | "bookmarks"
  | "newest"
  | "followers_asc";

export interface SearchFilters {
  maxFollowers: number | null; // Topic default: 10000 (< 10000); Creator default: null (no restriction)
  minViews: number | null; // Topic default: 10000 (> 10000); Creator default: null (driven by median multiple)
  minRatio: number | null; // Topic default: 20 (> 20:1); Creator default: null
  minCreatorMultiple: number | null; // Creator default: 3 (>= 3x creator's median views)
  baselinePosts: number; // Creator baseline window: default 50 (last 50 posts)
  requireBookmarksGtLikes: boolean; // Topic default: true; Creator default: false
  maxAgeDays: number | null; // Default: 90 (last 90 days)
  languages: string[]; // Topic default: ["en"] (English only); empty [] = Any language
  sortBy: SortOption;
}

export const DEFAULT_FILTERS: SearchFilters = {
  maxFollowers: 10000,
  minViews: 10000,
  minRatio: 20,
  minCreatorMultiple: null,
  baselinePosts: 50,
  requireBookmarksGtLikes: true,
  maxAgeDays: 90,
  languages: ["en"],
  sortBy: "ratio",
};

export const DEFAULT_CREATOR_FILTERS: SearchFilters = {
  maxFollowers: null,
  minViews: null,
  minRatio: null,
  minCreatorMultiple: 3,
  baselinePosts: 50,
  requireBookmarksGtLikes: false,
  maxAgeDays: 90,
  languages: [],
  sortBy: "multiple",
};

export function defaultsForMode(isCreator: boolean): SearchFilters {
  return isCreator ? DEFAULT_CREATOR_FILTERS : DEFAULT_FILTERS;
}

export interface OutlierPost {
  id: string;
  x_post_id: string;
  x_url: string;
  author_handle: string;
  author_name: string | null;
  author_avatar_url: string | null;
  author_followers: number | null;
  post_text: string;
  post_language?: string | null;
  is_article?: boolean;
  media_urls: string[];
  posted_at: string;
  views: number | null;
  likes: number | null;
  bookmarks: number | null;
  replies: number | null;
  reposts: number | null;
  views_to_followers_ratio: number | null;
  discovered_at: string;
  similarity?: number | null;
  creator_median_views?: number | null;
  creator_baseline_count?: number | null;
  outlier_multiple?: number | null;
  is_new?: boolean;
}

export interface SavedCollection {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  post_count: number;
}

export interface SavedPostEntry {
  saved_id: string;
  post_id: string;
  created_at: string;
  collection_ids: string[];
  post: OutlierPost;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  filters: SearchFilters;
  created_at: string;
  updated_at: string;
}

export interface SearchIntent {
  mode: "creator" | "topic";
  rawQuery: string;
  creatorHandle: string | null;
  topicQuery: string;
}

const HANDLE_REGEX = /^@([A-Za-z0-9_]{1,15})$/;
const X_PROFILE_URL_REGEX = /^(?:https?:\/\/)?(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/?$/i;

export function normalizeHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{1,15}$/.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

export function parseSearchIntent(rawInput: string): SearchIntent {
  const rawQuery = rawInput.trim();
  const handleMatch = rawQuery.match(HANDLE_REGEX);
  if (handleMatch) {
    return {
      mode: "creator",
      rawQuery,
      creatorHandle: handleMatch[1].toLowerCase(),
      topicQuery: "",
    };
  }
  const urlMatch = rawQuery.match(X_PROFILE_URL_REGEX);
  if (urlMatch && !["home", "explore", "search", "i", "notifications", "messages"].includes(urlMatch[1].toLowerCase())) {
    return {
      mode: "creator",
      rawQuery,
      creatorHandle: urlMatch[1].toLowerCase(),
      topicQuery: "",
    };
  }
  return {
    mode: "topic",
    rawQuery,
    creatorHandle: null,
    topicQuery: rawQuery,
  };
}

export function extractPostId(rawId: string | null | undefined, url: string | null | undefined): string | null {
  const fromUrl = url?.match(/\/status(?:es)?\/(\d{15,22})/)?.[1] ?? null;
  const cleanedId = rawId?.trim().replace(/\D/g, "") ?? "";
  if (fromUrl) return fromUrl;
  if (/^\d{15,22}$/.test(cleanedId)) return cleanedId;
  return null;
}

export function canonicalXUrl(handle: string, postId: string): string {
  return `https://x.com/${handle}/status/${postId}`;
}

export function sanitizeMediaUrls(urls: unknown): string[] {
  if (!Array.isArray(urls)) return [];
  const out: string[] = [];
  for (const item of urls) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed.startsWith("https://")) continue;
    try {
      const parsed = new URL(trimmed);
      const isTwimgImage =
        parsed.hostname === "pbs.twimg.com" &&
        (parsed.pathname.startsWith("/media/") ||
          parsed.pathname.startsWith("/amplify_video_thumb/") ||
          parsed.pathname.startsWith("/ext_tw_video_thumb/") ||
          parsed.pathname.startsWith("/tweet_video_thumb/") ||
          parsed.pathname.startsWith("/card_img/"));
      if (isTwimgImage && !out.includes(trimmed)) {
        out.push(trimmed);
      }
    } catch {
      // ignore malformed URL
    }
  }
  return out.slice(0, 4);
}

export function sanitizeAvatarUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith("https://")) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname === "pbs.twimg.com" && parsed.pathname.startsWith("/profile_images/")) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

export function matchesFilters(post: OutlierPost, filters: SearchFilters, isCreatorMode = false): boolean {
  if (filters.maxFollowers !== null) {
    if (post.author_followers === null || post.author_followers >= filters.maxFollowers) return false;
  }
  if (filters.minViews !== null) {
    if (post.views === null || post.views <= filters.minViews) return false;
  }
  if (filters.minRatio !== null) {
    if (post.views_to_followers_ratio === null || post.views_to_followers_ratio <= filters.minRatio) return false;
  }
  if (isCreatorMode && filters.minCreatorMultiple !== null) {
    if (post.outlier_multiple === null || post.outlier_multiple === undefined || post.outlier_multiple < filters.minCreatorMultiple) {
      return false;
    }
  }
  if (filters.requireBookmarksGtLikes) {
    if (post.bookmarks === null || post.likes === null || post.bookmarks <= post.likes) return false;
  }
  if (filters.maxAgeDays !== null) {
    const cutoff = Date.now() - filters.maxAgeDays * 86_400_000;
    const ts = Date.parse(post.posted_at);
    if (!Number.isFinite(ts) || ts < cutoff) return false;
  }
  const langs = normalizeLanguages(filters.languages);
  if (langs.length > 0) {
    const postLang = post.post_language?.toLowerCase() ?? "";
    if (!postLang || !langs.includes(postLang)) return false;
  }
  return true;
}

export function formatCompactNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 1 : 1).replace(/\.0$/, "")}K`;
  return Math.round(n).toLocaleString("en-US");
}

export function formatRatio(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  if (ratio >= 100) return `${Math.round(ratio)}x`;
  if (ratio < 1 && ratio > 0) return `${ratio.toFixed(2).replace(/0$/, "")}x`;
  return `${ratio.toFixed(1).replace(/\.0$/, "")}x`;
}

export function formatPostDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function describeFiltersSummary(filters: SearchFilters, isCreatorMode = false): string[] {
  const chips: string[] = [];
  if (isCreatorMode && filters.minCreatorMultiple !== null) {
    chips.push(`≥ ${filters.minCreatorMultiple}× median views`);
  }
  if (isCreatorMode) {
    chips.push(`Baseline: last ${filters.baselinePosts} posts`);
  }
  if (filters.maxFollowers !== null) chips.push(`< ${formatCompactNumber(filters.maxFollowers)} followers`);
  if (filters.minViews !== null) chips.push(`> ${formatCompactNumber(filters.minViews)} views`);
  if (filters.minRatio !== null) chips.push(`> ${filters.minRatio}:1 ratio`);
  if (filters.requireBookmarksGtLikes) chips.push("Bookmarks > Likes");
  if (filters.maxAgeDays !== null) chips.push(`Last ${filters.maxAgeDays}d`);
  const langs = normalizeLanguages(filters.languages);
  if (langs.length > 0) chips.push(formatLanguagesSummary(langs));
  return chips;
}

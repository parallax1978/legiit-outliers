import { embedQuery, toPgVector } from "./embeddings";
import { createAdminClient } from "./supabase/server";
import {
  formatCompactNumber,
  formatRatio,
  parseSearchIntent,
  type OutlierPost,
  type SearchFilters,
} from "./types";

// Empirically calibrated gte-small cosine similarity cutoff:
// True semantic matches (e.g. SEO -> backlinks/Google rankings/crawl budget) score >= 0.80,
// while unrelated topics & homonyms (e.g. SEO -> singer Seo Yoon, fitness, paid ads) score <= 0.788.
export const SEMANTIC_SIMILARITY_THRESHOLD = 0.793;

export interface CreatorProfileSummary {
  handle: string;
  name: string | null;
  followers: number;
}

export interface FilterDiagnostics {
  totalStored: number;
  reasons: string[];
  suggestedRelaxPatch: Partial<SearchFilters>;
}

export interface DatabaseSearchResult {
  posts: OutlierPost[];
  mode: "creator" | "topic";
  creatorHandle: string | null;
  creatorProfile: CreatorProfileSummary | null;
  unfilteredMatchCount: number;
  filterDiagnostics: FilterDiagnostics | null;
  alreadyDiscovered: boolean;
  previousDiscoveryCount: number;
  totalLibraryPosts: number;
  existingTopicPostIds: string[];
}

export function normalizeSearchKey(query: string, creatorHandle: string | null): string {
  if (creatorHandle) {
    return `creator:${creatorHandle.trim().replace(/^@+/, "").toLowerCase()}`;
  }
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
  return `topic:${normalized}`;
}

export async function claimFirstDiscovery(
  query: string,
  creatorHandle: string | null,
): Promise<{ alreadyExisted: boolean; discoveryCount: number }> {
  const admin = createAdminClient();
  const queryKey = normalizeSearchKey(query, creatorHandle);
  const mode = creatorHandle ? "creator" : "topic";
  const queryText = creatorHandle ? `@${creatorHandle.toLowerCase()}` : query.trim();

  const { data: existing } = await admin
    .from("outliers_search_history")
    .select("query_key, discovery_count")
    .eq("query_key", queryKey)
    .maybeSingle();

  if (existing) {
    return { alreadyExisted: true, discoveryCount: existing.discovery_count ?? 1 };
  }

  const nowIso = new Date().toISOString();
  const { error } = await admin.from("outliers_search_history").insert({
    query_key: queryKey,
    mode,
    query_text: queryText,
    discovery_count: 1,
    first_searched_at: nowIso,
    last_discovered_at: nowIso,
  });

  if (error) {
    // 23505 means a concurrent request just claimed this exact first-time search
    if (error.code === "23505") {
      return { alreadyExisted: true, discoveryCount: 1 };
    }
    console.error("Failed to record first search history:", error);
  }

  return { alreadyExisted: false, discoveryCount: 1 };
}

export async function recordDiscoveryRun(
  query: string,
  creatorHandle: string | null,
): Promise<void> {
  const admin = createAdminClient();
  const queryKey = normalizeSearchKey(query, creatorHandle);
  const mode = creatorHandle ? "creator" : "topic";
  const queryText = creatorHandle ? `@${creatorHandle.toLowerCase()}` : query.trim();
  const nowIso = new Date().toISOString();

  const { data: existing } = await admin
    .from("outliers_search_history")
    .select("discovery_count")
    .eq("query_key", queryKey)
    .maybeSingle();

  if (existing) {
    await admin
      .from("outliers_search_history")
      .update({
        discovery_count: (existing.discovery_count ?? 1) + 1,
        last_discovered_at: nowIso,
      })
      .eq("query_key", queryKey);
  } else {
    await admin.from("outliers_search_history").upsert(
      {
        query_key: queryKey,
        mode,
        query_text: queryText,
        discovery_count: 1,
        first_searched_at: nowIso,
        last_discovered_at: nowIso,
      },
      { onConflict: "query_key" },
    );
  }
}

type StoredMetricRow = {
  x_post_id: string;
  author_followers: number | null;
  views: number | null;
  likes: number | null;
  bookmarks: number | null;
  views_to_followers_ratio: number | null;
  posted_at: string;
};

function computeFilterDiagnostics(
  rows: StoredMetricRow[],
  filters: SearchFilters,
  creatorProfile: CreatorProfileSummary | null,
): FilterDiagnostics | null {
  if (rows.length === 0) return null;

  const reasons: string[] = [];
  const suggestedRelaxPatch: Partial<SearchFilters> = {};

  const passFollowers = rows.filter(
    (r) => filters.maxFollowers === null || (r.author_followers !== null && r.author_followers < filters.maxFollowers),
  ).length;
  const passViews = rows.filter(
    (r) => filters.minViews === null || (r.views !== null && r.views > filters.minViews),
  ).length;
  const passRatio = rows.filter(
    (r) =>
      filters.minRatio === null ||
      (r.views_to_followers_ratio !== null && r.views_to_followers_ratio > filters.minRatio),
  ).length;
  const passBookmarks = rows.filter(
    (r) =>
      !filters.requireBookmarksGtLikes ||
      (r.bookmarks !== null && r.likes !== null && r.bookmarks > r.likes),
  ).length;
  const cutoffMs = filters.maxAgeDays !== null ? Date.now() - filters.maxAgeDays * 86_400_000 : null;
  const passAge = rows.filter(
    (r) => cutoffMs === null || (Number.isFinite(Date.parse(r.posted_at)) && Date.parse(r.posted_at) >= cutoffMs),
  ).length;

  const ratios = rows
    .map((r) => r.views_to_followers_ratio)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const maxRatio = ratios.length > 0 ? Math.max(...ratios) : null;

  const viewsList = rows
    .map((r) => r.views)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const maxViews = viewsList.length > 0 ? Math.max(...viewsList) : null;

  if (filters.maxFollowers !== null && passFollowers === 0) {
    suggestedRelaxPatch.maxFollowers = null;
    if (creatorProfile) {
      reasons.push(
        `@${creatorProfile.handle} has ${formatCompactNumber(creatorProfile.followers)} followers (above your < ${formatCompactNumber(filters.maxFollowers)} Max Followers filter)`,
      );
    } else {
      reasons.push(
        `All ${rows.length} stored posts exceed your < ${formatCompactNumber(filters.maxFollowers)} Max Followers filter`,
      );
    }
  }

  if (filters.minViews !== null && passViews === 0) {
    suggestedRelaxPatch.minViews = null;
    reasons.push(
      maxViews !== null
        ? `Highest stored post has ${formatCompactNumber(maxViews)} views (below > ${formatCompactNumber(filters.minViews)} Min Views)`
        : `Stored posts don't have view counts above ${formatCompactNumber(filters.minViews)}`,
    );
  }

  if (filters.minRatio !== null && passRatio === 0) {
    suggestedRelaxPatch.minRatio = null;
    reasons.push(
      maxRatio !== null
        ? `Highest views-to-followers ratio is ${formatRatio(maxRatio)} (below > ${filters.minRatio}:1 Min Ratio)`
        : `Stored posts don't clear the > ${filters.minRatio}:1 Min Ratio filter`,
    );
  }

  if (filters.requireBookmarksGtLikes && passBookmarks === 0) {
    suggestedRelaxPatch.requireBookmarksGtLikes = false;
    reasons.push(`None of the ${rows.length} stored posts have more bookmarks than likes`);
  }

  if (filters.maxAgeDays !== null && passAge === 0) {
    suggestedRelaxPatch.maxAgeDays = null;
    reasons.push(`None of the ${rows.length} stored posts were published within the last ${filters.maxAgeDays} days`);
  }

  // If individual filters each passed on different subsets, their combination still yielded 0:
  // relax all active constraints so the 1-click button is guaranteed to reveal stored posts.
  if (Object.keys(suggestedRelaxPatch).length === 0) {
    if (filters.maxFollowers !== null) suggestedRelaxPatch.maxFollowers = null;
    if (filters.minViews !== null) suggestedRelaxPatch.minViews = null;
    if (filters.minRatio !== null) suggestedRelaxPatch.minRatio = null;
    if (filters.requireBookmarksGtLikes) suggestedRelaxPatch.requireBookmarksGtLikes = false;
    if (filters.maxAgeDays !== null) suggestedRelaxPatch.maxAgeDays = null;
    reasons.push("No single stored post met every active filter at the same time");
  } else {
    // Also verify whether applying suggestedRelaxPatch alone yields > 0 posts; if not, relax remaining active filters
    const nextFilters: SearchFilters = { ...filters, ...suggestedRelaxPatch };
    const nextCutoff = nextFilters.maxAgeDays !== null ? Date.now() - nextFilters.maxAgeDays * 86_400_000 : null;
    const wouldMatch = rows.some((r) => {
      if (nextFilters.maxFollowers !== null && (r.author_followers === null || r.author_followers >= nextFilters.maxFollowers)) return false;
      if (nextFilters.minViews !== null && (r.views === null || r.views <= nextFilters.minViews)) return false;
      if (nextFilters.minRatio !== null && (r.views_to_followers_ratio === null || r.views_to_followers_ratio <= nextFilters.minRatio)) return false;
      if (nextFilters.requireBookmarksGtLikes && (r.bookmarks === null || r.likes === null || r.bookmarks <= r.likes)) return false;
      if (nextCutoff !== null && (!Number.isFinite(Date.parse(r.posted_at)) || Date.parse(r.posted_at) < nextCutoff)) return false;
      return true;
    });
    if (!wouldMatch) {
      if (filters.maxFollowers !== null) suggestedRelaxPatch.maxFollowers = null;
      if (filters.minViews !== null) suggestedRelaxPatch.minViews = null;
      if (filters.minRatio !== null) suggestedRelaxPatch.minRatio = null;
      if (filters.requireBookmarksGtLikes) suggestedRelaxPatch.requireBookmarksGtLikes = false;
      if (filters.maxAgeDays !== null) suggestedRelaxPatch.maxAgeDays = null;
    }
  }

  return {
    totalStored: rows.length,
    reasons,
    suggestedRelaxPatch,
  };
}

export async function searchDatabaseOutliers(params: {
  query: string;
  forceCreator?: boolean;
  filters: SearchFilters;
  limit?: number;
}): Promise<DatabaseSearchResult> {
  const { query, forceCreator = false, filters, limit = 60 } = params;
  const trimmed = query.trim();
  const intent = parseSearchIntent(trimmed);

  const creatorHandle = forceCreator
    ? trimmed.replace(/^@+/, "").toLowerCase() || null
    : intent.creatorHandle;
  const mode: "creator" | "topic" = creatorHandle ? "creator" : "topic";

  const admin = createAdminClient();

  let queryEmbeddingVector: string | null = null;
  if (mode === "topic" && trimmed.length > 0) {
    const vec = await embedQuery(trimmed);
    queryEmbeddingVector = toPgVector(vec);
  }

  const queryKey = trimmed.length > 0 ? normalizeSearchKey(trimmed, creatorHandle) : null;

  const [{ data: rpcRows, error: rpcError }, { count: totalLibraryPosts }, historyRes] =
    await Promise.all([
      admin.rpc("search_outliers_posts", {
        p_query_embedding: queryEmbeddingVector,
        p_query_text: mode === "topic" ? trimmed : null,
        p_creator_handle: creatorHandle,
        p_max_followers: filters.maxFollowers,
        p_min_views: filters.minViews,
        p_min_ratio: filters.minRatio,
        p_require_bookmarks_gt_likes: filters.requireBookmarksGtLikes,
        p_max_age_days: filters.maxAgeDays,
        p_min_similarity: SEMANTIC_SIMILARITY_THRESHOLD,
        p_sort_by: filters.sortBy,
        p_limit: limit,
      }),
      admin.from("outliers_posts").select("id", { count: "exact", head: true }),
      queryKey
        ? admin
            .from("outliers_search_history")
            .select("discovery_count")
            .eq("query_key", queryKey)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const previousDiscoveryCount = historyRes.data?.discovery_count ?? 0;
  const alreadyDiscovered = previousDiscoveryCount > 0;

  if (rpcError) {
    throw new Error(`Database search failed: ${rpcError.message}`);
  }

  const posts: OutlierPost[] = (rpcRows ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    x_post_id: String(row.x_post_id),
    x_url: String(row.x_url),
    author_handle: String(row.author_handle),
    author_name: row.author_name ? String(row.author_name) : null,
    author_avatar_url: row.author_avatar_url ? String(row.author_avatar_url) : null,
    author_followers: typeof row.author_followers === "number" ? row.author_followers : null,
    post_text: String(row.post_text),
    media_urls: Array.isArray(row.media_urls) ? (row.media_urls as string[]) : [],
    posted_at: String(row.posted_at),
    views: typeof row.views === "number" ? row.views : null,
    likes: typeof row.likes === "number" ? row.likes : null,
    bookmarks: typeof row.bookmarks === "number" ? row.bookmarks : null,
    replies: typeof row.replies === "number" ? row.replies : null,
    reposts: typeof row.reposts === "number" ? row.reposts : null,
    views_to_followers_ratio:
      typeof row.views_to_followers_ratio === "number" ? row.views_to_followers_ratio : null,
    discovered_at: String(row.discovered_at),
    similarity: typeof row.similarity === "number" ? row.similarity : null,
  }));

  let existingTopicPostIds: string[] = posts.map((p) => p.x_post_id);
  let unfilteredMatchCount = posts.length;
  let creatorProfile: CreatorProfileSummary | null = null;
  let filterDiagnostics: FilterDiagnostics | null = null;

  if (mode === "creator" && creatorHandle) {
    const [{ data: allCreatorPosts, count: creatorPostCount }, { data: creatorRow }] = await Promise.all([
      admin
        .from("outliers_posts")
        .select("x_post_id, author_followers, views, likes, bookmarks, views_to_followers_ratio, posted_at", {
          count: "exact",
        })
        .ilike("author_handle", creatorHandle)
        .order("views", { ascending: false, nullsFirst: false })
        .limit(80),
      admin
        .from("outliers_creators")
        .select("handle, display_name, followers_count")
        .eq("handle", creatorHandle.toLowerCase())
        .maybeSingle(),
    ]);
    const storedRows = (allCreatorPosts ?? []) as StoredMetricRow[];
    unfilteredMatchCount = creatorPostCount ?? storedRows.length;
    existingTopicPostIds = Array.from(
      new Set([...existingTopicPostIds, ...storedRows.map((r) => r.x_post_id)]),
    );
    if (creatorRow) {
      creatorProfile = {
        handle: creatorRow.handle,
        name: creatorRow.display_name,
        followers: creatorRow.followers_count,
      };
    }
    if (posts.length === 0 && storedRows.length > 0) {
      filterDiagnostics = computeFilterDiagnostics(storedRows, filters, creatorProfile);
    }
  } else if (mode === "topic" && queryEmbeddingVector) {
    const { data: broaderMatches } = await admin.rpc("search_outliers_posts", {
      p_query_embedding: queryEmbeddingVector,
      p_query_text: trimmed,
      p_creator_handle: null,
      p_max_followers: null,
      p_min_views: null,
      p_min_ratio: null,
      p_require_bookmarks_gt_likes: false,
      p_max_age_days: null,
      p_min_similarity: SEMANTIC_SIMILARITY_THRESHOLD,
      p_sort_by: "newest",
      p_limit: 80,
    });
    const broaderList = (broaderMatches ?? []) as StoredMetricRow[];
    unfilteredMatchCount = Math.max(posts.length, broaderList.length);
    existingTopicPostIds = Array.from(
      new Set([...existingTopicPostIds, ...broaderList.map((r) => r.x_post_id)]),
    );
    if (posts.length === 0 && broaderList.length > 0) {
      filterDiagnostics = computeFilterDiagnostics(broaderList, filters, null);
    }
  }

  return {
    posts,
    mode,
    creatorHandle,
    creatorProfile,
    unfilteredMatchCount,
    filterDiagnostics,
    alreadyDiscovered,
    previousDiscoveryCount,
    totalLibraryPosts: totalLibraryPosts ?? 0,
    existingTopicPostIds,
  };
}

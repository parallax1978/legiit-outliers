import { embedQuery, toPgVector } from "./embeddings";
import { createAdminClient } from "./supabase/server";
import { parseSearchIntent, type OutlierPost, type SearchFilters } from "./types";

// Empirically calibrated gte-small cosine similarity cutoff:
// True semantic matches (e.g. SEO -> backlinks/Google rankings/crawl budget) score >= 0.80,
// while unrelated topics & homonyms (e.g. SEO -> singer Seo Yoon, fitness, paid ads) score <= 0.788.
export const SEMANTIC_SIMILARITY_THRESHOLD = 0.793;

export interface CreatorProfileSummary {
  handle: string;
  name: string | null;
  followers: number;
}

export interface DatabaseSearchResult {
  posts: OutlierPost[];
  mode: "creator" | "topic";
  creatorHandle: string | null;
  creatorProfile: CreatorProfileSummary | null;
  unfilteredMatchCount: number;
  totalLibraryPosts: number;
  existingTopicPostIds: string[];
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

  const [{ data: rpcRows, error: rpcError }, { count: totalLibraryPosts }] = await Promise.all([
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
  ]);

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

  // Also fetch broader existing post IDs + unfiltered match count + cached creator profile
  // so clicking "Find More Outliers" excludes already-seen posts AND the UI clearly explains
  // when stored posts exist in the DB but were hidden by active filters (e.g. follower limit).
  let existingTopicPostIds: string[] = posts.map((p) => p.x_post_id);
  let unfilteredMatchCount = posts.length;
  let creatorProfile: CreatorProfileSummary | null = null;

  if (mode === "creator" && creatorHandle) {
    const [{ data: allCreatorPosts, count: creatorPostCount }, { data: creatorRow }] = await Promise.all([
      admin
        .from("outliers_posts")
        .select("x_post_id", { count: "exact" })
        .ilike("author_handle", creatorHandle)
        .order("posted_at", { ascending: false })
        .limit(80),
      admin
        .from("outliers_creators")
        .select("handle, display_name, followers_count")
        .eq("handle", creatorHandle.toLowerCase())
        .maybeSingle(),
    ]);
    unfilteredMatchCount = creatorPostCount ?? (allCreatorPosts?.length ?? 0);
    existingTopicPostIds = Array.from(
      new Set([...existingTopicPostIds, ...(allCreatorPosts ?? []).map((r) => r.x_post_id)]),
    );
    if (creatorRow) {
      creatorProfile = {
        handle: creatorRow.handle,
        name: creatorRow.display_name,
        followers: creatorRow.followers_count,
      };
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
    const broaderList = (broaderMatches ?? []) as Array<{ x_post_id: string }>;
    unfilteredMatchCount = Math.max(posts.length, broaderList.length);
    existingTopicPostIds = Array.from(
      new Set([...existingTopicPostIds, ...broaderList.map((r) => r.x_post_id)]),
    );
  }

  return {
    posts,
    mode,
    creatorHandle,
    creatorProfile,
    unfilteredMatchCount,
    totalLibraryPosts: totalLibraryPosts ?? 0,
    existingTopicPostIds,
  };
}

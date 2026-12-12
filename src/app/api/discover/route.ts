import { NextResponse } from "next/server";
import { z } from "zod";
import { discoverOutliersWithGrok } from "@/lib/grok";
import {
  claimFirstDiscovery,
  recordDiscoveryRun,
  releaseFirstDiscoveryClaim,
  searchDatabaseOutliers,
} from "@/lib/search";
import { createClient } from "@/lib/supabase/server";
import { defaultsForMode, parseSearchIntent, type SearchFilters } from "@/lib/types";

export const maxDuration = 300;

const FiltersSchema = z
  .object({
    maxFollowers: z.number().int().min(100).max(50_000_000).nullable().optional(),
    minViews: z.number().int().min(0).max(500_000_000).nullable().optional(),
    minRatio: z.number().min(0).max(100_000).nullable().optional(),
    minCreatorMultiple: z.number().min(0.5).max(1_000).nullable().optional(),
    baselinePosts: z.number().int().min(5).max(200).optional(),
    requireBookmarksGtLikes: z.boolean().optional(),
    maxAgeDays: z.number().int().min(1).max(3650).nullable().optional(),
    sortBy: z
      .enum(["multiple", "ratio", "best", "views", "bookmarks", "newest", "followers_asc"])
      .optional(),
  })
  .optional();

const DiscoverBodySchema = z.object({
  query: z.string().trim().min(1).max(200),
  forceCreator: z.boolean().optional(),
  autoTriggered: z.boolean().optional(),
  filters: FiltersSchema,
  excludePostIds: z.array(z.string().max(30)).max(120).optional(),
  excludeHandles: z.array(z.string().max(40)).max(40).optional(),
  roundIndex: z.number().int().min(0).max(10).optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = DiscoverBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid discovery request" }, { status: 400 });
  }

  const trimmed = parsed.data.query.trim();
  const intent = parseSearchIntent(trimmed);
  const creatorHandle = parsed.data.forceCreator
    ? trimmed.replace(/^@+/, "").toLowerCase() || null
    : intent.creatorHandle;

  const base = defaultsForMode(Boolean(creatorHandle));
  const f = parsed.data.filters;
  const filters: SearchFilters = {
    maxFollowers: f?.maxFollowers === undefined ? base.maxFollowers : f.maxFollowers,
    minViews: f?.minViews === undefined ? base.minViews : f.minViews,
    minRatio: f?.minRatio === undefined ? base.minRatio : f.minRatio,
    minCreatorMultiple:
      f?.minCreatorMultiple === undefined ? base.minCreatorMultiple : f.minCreatorMultiple,
    baselinePosts: f?.baselinePosts ?? base.baselinePosts,
    requireBookmarksGtLikes:
      f?.requireBookmarksGtLikes === undefined
        ? base.requireBookmarksGtLikes
        : f.requireBookmarksGtLikes,
    maxAgeDays: f?.maxAgeDays === undefined ? base.maxAgeDays : f.maxAgeDays,
    sortBy: f?.sortBy ?? base.sortBy,
  };

  let claimedAutoDiscovery = false;
  try {
    // Server-side guard for automatic first-time search discovery:
    // Claim the query_key atomically so simultaneous requests or repeat searches NEVER double-bill Grok.
    if (parsed.data.autoTriggered) {
      const claim = await claimFirstDiscovery(trimmed, creatorHandle);
      if (claim.alreadyExisted) {
        const existingSearch = await searchDatabaseOutliers({
          query: trimmed,
          forceCreator: parsed.data.forceCreator === true,
          filters,
        });
        return NextResponse.json({
          ...existingSearch,
          alreadyDiscovered: true,
          skippedAutoDiscovery: true,
          discovery: null,
        });
      }
      claimedAutoDiscovery = true;
    } else {
      await recordDiscoveryRun(trimmed, creatorHandle);
    }

    // 1. Gather existing database IDs for this topic/creator to merge with client-provided exclusions
    const preSearch = await searchDatabaseOutliers({
      query: trimmed,
      forceCreator: parsed.data.forceCreator === true,
      filters,
    });

    const excludePostIds = Array.from(
      new Set([...(parsed.data.excludePostIds ?? []), ...preSearch.existingTopicPostIds]),
    );
    const excludeHandles = Array.from(
      new Set([
        ...(parsed.data.excludeHandles ?? []),
        ...preSearch.posts.map((p) => p.author_handle),
      ]),
    );

    // 2. Run live Grok native X Search discovery
    const discovery = await discoverOutliersWithGrok({
      query: creatorHandle ? `@${creatorHandle}` : trimmed,
      creatorHandle,
      filters,
      excludePostIds,
      excludeHandles,
      roundIndex: parsed.data.roundIndex ?? 0,
    });

    // 3. Re-query database so semantic relevance / creator median baseline + filters + sorting stay 100% consistent
    const updatedSearch = await searchDatabaseOutliers({
      query: trimmed,
      forceCreator: parsed.data.forceCreator === true,
      filters,
    });

    const newPostIdSet = new Set(discovery.newlyStoredPostIds);

    const seenIds = new Set(updatedSearch.posts.map((p) => p.x_post_id));
    const mergedPosts = updatedSearch.posts.map((p) => ({
      ...p,
      is_new: newPostIdSet.has(p.x_post_id),
    }));

    if (!creatorHandle) {
      for (const fresh of discovery.qualifyingNewPosts) {
        if (!seenIds.has(fresh.x_post_id)) {
          seenIds.add(fresh.x_post_id);
          mergedPosts.push({ ...fresh, is_new: true });
        }
      }
    }

    // Keep merged results strictly ordered by the active sort option so low-outlier posts never jump to #1
    mergedPosts.sort((a, b) => {
      const multA = a.outlier_multiple ?? -1;
      const multB = b.outlier_multiple ?? -1;
      const ratioA = a.views_to_followers_ratio ?? -1;
      const ratioB = b.views_to_followers_ratio ?? -1;
      const viewsA = a.views ?? -1;
      const viewsB = b.views ?? -1;
      const bmA = a.bookmarks ?? -1;
      const bmB = b.bookmarks ?? -1;
      const folA = a.author_followers ?? Number.MAX_SAFE_INTEGER;
      const folB = b.author_followers ?? Number.MAX_SAFE_INTEGER;

      switch (filters.sortBy) {
        case "multiple":
          return multB - multA || viewsB - viewsA;
        case "ratio":
          return ratioB - ratioA || viewsB - viewsA;
        case "views":
          return viewsB - viewsA || ratioB - ratioA;
        case "bookmarks":
          return bmB - bmA || ratioB - ratioA;
        case "newest":
          return Date.parse(b.posted_at) - Date.parse(a.posted_at);
        case "followers_asc":
          return folA - folB || ratioB - ratioA;
        case "best":
        default: {
          const under5kA = a.author_followers !== null && a.author_followers < 5000 ? 1 : 0;
          const under5kB = b.author_followers !== null && b.author_followers < 5000 ? 1 : 0;
          return under5kB - under5kA || ratioB - ratioA || bmB - bmA || viewsB - viewsA;
        }
      }
    });

    const qualifyingNewInResults = mergedPosts.filter((p) => p.is_new).length;

    return NextResponse.json({
      posts: mergedPosts,
      mode: updatedSearch.mode,
      creatorHandle: updatedSearch.creatorHandle,
      creatorProfile: updatedSearch.creatorProfile,
      unfilteredMatchCount: updatedSearch.unfilteredMatchCount,
      filterDiagnostics: updatedSearch.filterDiagnostics,
      alreadyDiscovered: true,
      totalLibraryPosts: updatedSearch.totalLibraryPosts,
      existingTopicPostIds: Array.from(
        new Set([
          ...updatedSearch.existingTopicPostIds,
          ...excludePostIds,
          ...discovery.newlyStoredPostIds,
        ]),
      ),
      discovery: {
        discoveredCount: discovery.discoveredCount,
        newlyStoredCount: discovery.newlyStoredCount,
        updatedExistingCount: discovery.updatedExistingCount,
        qualifyingNewCount: qualifyingNewInResults,
      },
    });
  } catch (err) {
    if (claimedAutoDiscovery) {
      await releaseFirstDiscoveryClaim(trimmed, creatorHandle).catch(() => {});
    }
    console.error("Grok discovery error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Live X discovery failed" },
      { status: 500 },
    );
  }
}

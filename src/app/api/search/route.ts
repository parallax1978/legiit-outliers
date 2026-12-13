import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeLanguages } from "@/lib/language";
import { searchDatabaseOutliers } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";
import { defaultsForMode, parseSearchIntent, type SearchFilters } from "@/lib/types";

const FiltersSchema = z
  .object({
    maxFollowers: z.number().int().min(100).max(50_000_000).nullable().optional(),
    minViews: z.number().int().min(0).max(500_000_000).nullable().optional(),
    minRatio: z.number().min(0).max(100_000).nullable().optional(),
    minCreatorMultiple: z.number().min(0.5).max(1_000).nullable().optional(),
    baselinePosts: z.number().int().min(5).max(200).optional(),
    requireBookmarksGtLikes: z.boolean().optional(),
    maxAgeDays: z.number().int().min(1).max(3650).nullable().optional(),
    languages: z.array(z.string().trim().min(2).max(12)).max(20).optional(),
    sortBy: z
      .enum(["multiple", "ratio", "best", "views", "bookmarks", "newest", "followers_asc"])
      .optional(),
  })
  .optional();

const SearchBodySchema = z.object({
  query: z.string().trim().max(200),
  forceCreator: z.boolean().optional(),
  filters: FiltersSchema,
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

  const parsed = SearchBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid search parameters" }, { status: 400 });
  }

  const isCreator =
    parsed.data.forceCreator === true || parseSearchIntent(parsed.data.query).mode === "creator";
  const base = defaultsForMode(isCreator);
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
    languages: f?.languages === undefined ? base.languages : normalizeLanguages(f.languages),
    sortBy: f?.sortBy ?? base.sortBy,
  };

  try {
    const result = await searchDatabaseOutliers({
      query: parsed.data.query,
      forceCreator: parsed.data.forceCreator === true,
      filters,
    });
    return NextResponse.json(result, {
      headers: {
        "x-app-build": process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "local",
      },
    });
  } catch (err) {
    console.error("Database search error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Database search failed" },
      { status: 500 },
    );
  }
}

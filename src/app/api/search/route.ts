import { NextResponse } from "next/server";
import { z } from "zod";
import { searchDatabaseOutliers } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_FILTERS, type SearchFilters } from "@/lib/types";

const FiltersSchema = z
  .object({
    maxFollowers: z.number().int().min(100).max(50_000_000).nullable().optional(),
    minViews: z.number().int().min(0).max(500_000_000).nullable().optional(),
    minRatio: z.number().min(0).max(100_000).nullable().optional(),
    requireBookmarksGtLikes: z.boolean().optional(),
    maxAgeDays: z.number().int().min(1).max(3650).nullable().optional(),
    sortBy: z.enum(["best", "ratio", "views", "bookmarks", "newest", "followers_asc"]).optional(),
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

  const f = parsed.data.filters;
  const filters: SearchFilters = {
    maxFollowers: f?.maxFollowers === undefined ? DEFAULT_FILTERS.maxFollowers : f.maxFollowers,
    minViews: f?.minViews === undefined ? DEFAULT_FILTERS.minViews : f.minViews,
    minRatio: f?.minRatio === undefined ? DEFAULT_FILTERS.minRatio : f.minRatio,
    requireBookmarksGtLikes:
      f?.requireBookmarksGtLikes === undefined
        ? DEFAULT_FILTERS.requireBookmarksGtLikes
        : f.requireBookmarksGtLikes,
    maxAgeDays: f?.maxAgeDays === undefined ? DEFAULT_FILTERS.maxAgeDays : f.maxAgeDays,
    sortBy: f?.sortBy ?? DEFAULT_FILTERS.sortBy,
  };

  try {
    const result = await searchDatabaseOutliers({
      query: parsed.data.query,
      forceCreator: parsed.data.forceCreator === true,
      filters,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("Database search error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Database search failed" },
      { status: 500 },
    );
  }
}

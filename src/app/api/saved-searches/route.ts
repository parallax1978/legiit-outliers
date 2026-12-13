import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeLanguages } from "@/lib/language";
import { createClient } from "@/lib/supabase/server";
import { defaultsForMode, parseSearchIntent } from "@/lib/types";

const SaveSearchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  query: z.string().trim().min(1, "Query is required").max(200),
  filters: z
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
    .optional(),
});

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("outliers_saved_searches")
    .select("id, name, query, filters, created_at, updated_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ searches: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const parsed = SaveSearchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid saved search" },
      { status: 400 },
    );
  }

  const isCreator = parseSearchIntent(parsed.data.query).mode === "creator";
  const base = defaultsForMode(isCreator);
  const f = parsed.data.filters;
  const normalizedFilters = {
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

  const name = parsed.data.name || parsed.data.query;

  const { data, error } = await supabase
    .from("outliers_saved_searches")
    .insert({
      user_id: user.id,
      name,
      query: parsed.data.query,
      filters: normalizedFilters,
    })
    .select("id, name, query, filters, created_at, updated_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ search: data }, { status: 201 });
}

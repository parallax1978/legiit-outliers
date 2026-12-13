import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { OutlierPost, SavedPostEntry } from "@/lib/types";

const SavePostSchema = z.object({
  postId: z.string().uuid(),
  collectionId: z.string().uuid().optional(),
});

const DeleteSavedSchema = z.object({
  postId: z.string().uuid(),
});

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const [{ data: savedRows, error: savedErr }, { data: membershipRows, error: memErr }] =
    await Promise.all([
      supabase
        .from("outliers_saved_posts")
        .select(
          `
          id,
          post_id,
          created_at,
          post:outliers_posts (
            id, x_post_id, x_url, author_handle, author_name, author_avatar_url,
            author_followers, post_text, post_language, is_article, media_urls, posted_at, views, likes,
            bookmarks, replies, reposts, views_to_followers_ratio, discovered_at
          )
        `,
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("outliers_collection_posts")
        .select("collection_id, saved_post_id")
        .eq("user_id", user.id),
    ]);

  if (savedErr || memErr) {
    return NextResponse.json(
      { error: savedErr?.message || memErr?.message || "Failed to load saved posts" },
      { status: 500 },
    );
  }

  const collectionsBySaved = new Map<string, string[]>();
  for (const m of membershipRows ?? []) {
    const arr = collectionsBySaved.get(m.saved_post_id) ?? [];
    arr.push(m.collection_id);
    collectionsBySaved.set(m.saved_post_id, arr);
  }

  const items: SavedPostEntry[] = [];
  for (const row of savedRows ?? []) {
    const rawPost = Array.isArray(row.post) ? row.post[0] : row.post;
    if (!rawPost) continue;
    const post: OutlierPost = {
      ...(rawPost as unknown as OutlierPost),
      media_urls: Array.isArray((rawPost as { media_urls?: unknown }).media_urls)
        ? ((rawPost as { media_urls: string[] }).media_urls)
        : [],
    };
    items.push({
      saved_id: row.id,
      post_id: row.post_id,
      created_at: row.created_at,
      collection_ids: collectionsBySaved.get(row.id) ?? [],
      post,
    });
  }

  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const parsed = SavePostSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  const { data: saved, error: saveErr } = await supabase
    .from("outliers_saved_posts")
    .upsert(
      { user_id: user.id, post_id: parsed.data.postId },
      { onConflict: "user_id,post_id" },
    )
    .select("id, post_id, created_at")
    .single();

  if (saveErr || !saved) {
    return NextResponse.json({ error: saveErr?.message || "Could not save post" }, { status: 500 });
  }

  if (parsed.data.collectionId) {
    const { error: linkErr } = await supabase.from("outliers_collection_posts").upsert(
      {
        collection_id: parsed.data.collectionId,
        saved_post_id: saved.id,
        user_id: user.id,
      },
      { onConflict: "collection_id,saved_post_id" },
    );
    if (linkErr) {
      return NextResponse.json({ error: linkErr.message }, { status: 400 });
    }
  }

  return NextResponse.json({ saved });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const parsed = DeleteSavedSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  const { error } = await supabase
    .from("outliers_saved_posts")
    .delete()
    .eq("user_id", user.id)
    .eq("post_id", parsed.data.postId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}

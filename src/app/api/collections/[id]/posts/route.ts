import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const CollectionPostSchema = z.object({
  postId: z.string().uuid(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { id: collectionId } = await context.params;
  const parsed = CollectionPostSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  // Verify collection belongs to user
  const { data: col } = await supabase
    .from("outliers_collections")
    .select("id")
    .eq("id", collectionId)
    .eq("user_id", user.id)
    .single();
  if (!col) {
    return NextResponse.json({ error: "Collection not found" }, { status: 404 });
  }

  // Ensure the post is saved for this user first
  const { data: saved, error: saveErr } = await supabase
    .from("outliers_saved_posts")
    .upsert(
      { user_id: user.id, post_id: parsed.data.postId },
      { onConflict: "user_id,post_id" },
    )
    .select("id")
    .single();

  if (saveErr || !saved) {
    return NextResponse.json({ error: saveErr?.message || "Could not save post" }, { status: 500 });
  }

  const { error: linkErr } = await supabase.from("outliers_collection_posts").upsert(
    {
      collection_id: collectionId,
      saved_post_id: saved.id,
      user_id: user.id,
    },
    { onConflict: "collection_id,saved_post_id" },
  );

  if (linkErr) {
    return NextResponse.json({ error: linkErr.message }, { status: 500 });
  }

  return NextResponse.json({ added: true });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { id: collectionId } = await context.params;
  const parsed = CollectionPostSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  const { data: saved } = await supabase
    .from("outliers_saved_posts")
    .select("id")
    .eq("user_id", user.id)
    .eq("post_id", parsed.data.postId)
    .maybeSingle();

  if (!saved) {
    return NextResponse.json({ removed: true });
  }

  const { error } = await supabase
    .from("outliers_collection_posts")
    .delete()
    .eq("collection_id", collectionId)
    .eq("saved_post_id", saved.id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ removed: true });
}

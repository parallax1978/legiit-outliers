import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { SavedCollection } from "@/lib/types";

const CreateCollectionSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80, "Name must be 80 characters or fewer"),
});

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const [{ data: collections, error: colErr }, { data: links, error: linkErr }] = await Promise.all([
    supabase
      .from("outliers_collections")
      .select("id, name, created_at, updated_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("outliers_collection_posts")
      .select("collection_id")
      .eq("user_id", user.id),
  ]);

  if (colErr || linkErr) {
    return NextResponse.json(
      { error: colErr?.message || linkErr?.message || "Failed to load collections" },
      { status: 500 },
    );
  }

  const counts = new Map<string, number>();
  for (const row of links ?? []) {
    counts.set(row.collection_id, (counts.get(row.collection_id) ?? 0) + 1);
  }

  const result: SavedCollection[] = (collections ?? []).map((c) => ({
    ...c,
    post_count: counts.get(c.id) ?? 0,
  }));

  return NextResponse.json({ collections: result });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const parsed = CreateCollectionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid collection name" },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from("outliers_collections")
    .insert({ user_id: user.id, name: parsed.data.name })
    .select("id, name, created_at, updated_at")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "A collection with that name already exists" }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ collection: { ...data, post_count: 0 } }, { status: 201 });
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  Check,
  Folder,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { PostCard } from "./PostCard";
import type { OutlierPost, SavedCollection, SavedPostEntry } from "@/lib/types";

export function SavedWorkspace() {
  const router = useRouter();
  const [items, setItems] = useState<SavedPostEntry[]>([]);
  const [collections, setCollections] = useState<SavedCollection[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newCollectionName, setNewCollectionName] = useState("");
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [savedRes, colRes] = await Promise.all([fetch("/api/saved"), fetch("/api/collections")]);
      if (!savedRes.ok || !colRes.ok) {
        throw new Error("Could not load your saved posts.");
      }
      const savedData = (await savedRes.json()) as { items?: SavedPostEntry[] };
      const colData = (await colRes.json()) as { collections?: SavedCollection[] };
      setItems(savedData.items ?? []);
      setCollections(colData.collections ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load saved posts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateCollection(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newCollectionName.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create collection");
      setCollections((prev) => [data.collection as SavedCollection, ...prev]);
      setNewCollectionName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create collection.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRenameSubmit(id: string) {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    setError(null);
    const res = await fetch(`/api/collections/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not rename collection.");
      return;
    }
    setCollections((prev) => prev.map((c) => (c.id === id ? { ...c, name: trimmed } : c)));
    setRenamingId(null);
  }

  async function handleDeleteCollection(id: string) {
    setError(null);
    const res = await fetch(`/api/collections/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Could not delete collection.");
      return;
    }
    setCollections((prev) => prev.filter((c) => c.id !== id));
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        collection_ids: item.collection_ids.filter((cid) => cid !== id),
      })),
    );
    if (selectedCollectionId === id) {
      setSelectedCollectionId("all");
    }
  }

  async function handleToggleSave(post: OutlierPost) {
    const res = await fetch("/api/saved", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId: post.id }),
    });
    if (res.ok) {
      const removed = items.find((i) => i.post_id === post.id);
      setItems((prev) => prev.filter((i) => i.post_id !== post.id));
      if (removed) {
        setCollections((prev) =>
          prev.map((c) =>
            removed.collection_ids.includes(c.id)
              ? { ...c, post_count: Math.max(0, c.post_count - 1) }
              : c,
          ),
        );
      }
    }
  }

  async function handleToggleCollection(post: OutlierPost, collectionId: string, currentlyIn: boolean) {
    const res = await fetch(`/api/collections/${collectionId}/posts`, {
      method: currentlyIn ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId: post.id }),
    });
    if (!res.ok) return;

    setItems((prev) =>
      prev.map((item) => {
        if (item.post_id !== post.id) return item;
        const nextCols = currentlyIn
          ? item.collection_ids.filter((id) => id !== collectionId)
          : Array.from(new Set([...item.collection_ids, collectionId]));
        return { ...item, collection_ids: nextCols };
      }),
    );
    setCollections((prev) =>
      prev.map((c) =>
        c.id === collectionId
          ? { ...c, post_count: Math.max(0, c.post_count + (currentlyIn ? -1 : 1)) }
          : c,
      ),
    );
  }

  async function handleCreateCollectionAndAdd(post: OutlierPost, name: string) {
    const res = await fetch("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return;
    const { collection } = (await res.json()) as { collection: SavedCollection };
    setCollections((prev) => [collection, ...prev]);
    await handleToggleCollection(post, collection.id, false);
  }

  const visibleItems =
    selectedCollectionId === "all"
      ? items
      : items.filter((item) => item.collection_ids.includes(selectedCollectionId));

  const activeCollection =
    selectedCollectionId === "all"
      ? null
      : collections.find((c) => c.id === selectedCollectionId) ?? null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col justify-between gap-3 border-b border-[#E5E7EB] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow text-[#8A12DC]">PRIVATE LIBRARY</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0F172A]">
            Saved Posts &amp; Collections
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Your saved outlier posts and custom collections are private to your account.
          </p>
        </div>
        <Link
          href="/search"
          className="inline-flex h-10 items-center gap-1.5 self-start rounded-full border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-[#0F172A] transition hover:border-[#8A12DC] hover:text-[#8A12DC] sm:self-auto"
        >
          <Search className="h-3.5 w-3.5" />
          Back to Search
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          {error}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
        {/* Collections Sidebar */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-card">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Collections</h2>

            <div className="mt-3 space-y-1">
              <button
                type="button"
                onClick={() => setSelectedCollectionId("all")}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium transition cursor-pointer ${
                  selectedCollectionId === "all"
                    ? "bg-[#F3E8FF] text-[#8A12DC]"
                    : "text-[#0F172A] hover:bg-[#F7F7FB]"
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Bookmark className="h-4 w-4" />
                  All Saved
                </span>
                <span className="text-xs font-semibold">{items.length}</span>
              </button>

              {collections.map((col) => {
                const active = selectedCollectionId === col.id;
                const isRenaming = renamingId === col.id;

                return (
                  <div
                    key={col.id}
                    className={`group flex items-center justify-between gap-1 rounded-xl px-3 py-2 transition ${
                      active ? "bg-[#F3E8FF] text-[#8A12DC]" : "text-[#0F172A] hover:bg-[#F7F7FB]"
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleRenameSubmit(col.id);
                        }}
                        className="flex flex-1 items-center gap-1"
                      >
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          autoFocus
                          maxLength={80}
                          className="min-w-0 flex-1 rounded-md border border-[#8A12DC] bg-white px-2 py-0.5 text-xs text-[#0F172A] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="p-1 text-[#15803D] hover:bg-white rounded cursor-pointer"
                          title="Save name"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="p-1 text-[#64748B] hover:bg-white rounded cursor-pointer"
                          title="Cancel"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedCollectionId(col.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium cursor-pointer"
                        >
                          <Folder className="h-4 w-4 shrink-0" />
                          <span className="truncate">{col.name}</span>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <span className="mr-1 text-xs font-semibold opacity-75">
                            {col.post_count}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(col.id);
                              setRenameValue(col.name);
                            }}
                            className="rounded p-1 text-[#64748B] opacity-70 hover:bg-white hover:text-[#0F172A] hover:opacity-100 cursor-pointer"
                            title="Rename collection"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCollection(col.id)}
                            className="rounded p-1 text-[#64748B] opacity-70 hover:bg-white hover:text-[#B91C1C] hover:opacity-100 cursor-pointer"
                            title="Delete collection"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* New Collection Form */}
            <form
              onSubmit={handleCreateCollection}
              className="mt-4 flex items-center gap-1.5 border-t border-[#E5E7EB] pt-4"
            >
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="New collection name..."
                maxLength={80}
                className="h-9 min-w-0 flex-1 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
              />
              <button
                type="submit"
                disabled={creating || !newCollectionName.trim()}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#8A12DC] text-white transition hover:bg-[#6E0DB1] disabled:opacity-40 cursor-pointer"
                title="Create collection"
              >
                {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-4 w-4" />}
              </button>
            </form>
          </div>
        </aside>

        {/* Saved Posts Main Grid */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F172A]">
              {activeCollection ? activeCollection.name : "All Saved Posts"}{" "}
              <span className="ml-1 text-xs font-medium text-[#64748B]">({visibleItems.length})</span>
            </h2>
          </div>

          {loading ? (
            <div className="grid gap-5 md:grid-cols-2">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-56 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white p-5"
                />
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white px-6 py-14 text-center shadow-card">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3E8FF] text-[#8A12DC]">
                <Bookmark className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-bold text-[#0F172A]">
                {activeCollection
                  ? `No posts in "${activeCollection.name}" yet`
                  : "No saved posts yet"}
              </h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#64748B]">
                {activeCollection
                  ? "Use the Collection button on any post card to organize it here."
                  : "Search for outlier posts and click Save on anything worth studying later."}
              </p>
              <Link
                href="/search"
                className="shadow-glow mt-6 inline-flex items-center gap-1.5 rounded-full bg-[#8A12DC] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6E0DB1]"
              >
                Search Outliers
              </Link>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {visibleItems.map((entry) => (
                <PostCard
                  key={entry.saved_id}
                  post={entry.post}
                  isSaved={true}
                  savedCollectionIds={entry.collection_ids}
                  collections={collections}
                  onToggleSave={handleToggleSave}
                  onToggleCollection={handleToggleCollection}
                  onCreateCollectionAndAdd={handleCreateCollectionAndAdd}
                  onSearchCreator={(handle) =>
                    router.push(`/search?q=${encodeURIComponent(`@${handle}`)}&creator=1`)
                  }
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

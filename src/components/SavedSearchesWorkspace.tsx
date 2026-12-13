"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Clock, Search, Trash2 } from "lucide-react";
import { normalizeLanguages } from "@/lib/language";
import {
  defaultsForMode,
  describeFiltersSummary,
  formatPostDate,
  parseSearchIntent,
  type SavedSearch,
  type SearchFilters,
} from "@/lib/types";

function normalizeSavedFilters(item: SavedSearch): { filters: SearchFilters; isCreator: boolean } {
  const isCreator = parseSearchIntent(item.query).mode === "creator";
  const base = defaultsForMode(isCreator);
  const f: SearchFilters = {
    maxFollowers:
      item.filters?.maxFollowers === undefined ? base.maxFollowers : item.filters.maxFollowers,
    minViews: item.filters?.minViews === undefined ? base.minViews : item.filters.minViews,
    minRatio: item.filters?.minRatio === undefined ? base.minRatio : item.filters.minRatio,
    minCreatorMultiple:
      item.filters?.minCreatorMultiple === undefined
        ? base.minCreatorMultiple
        : item.filters.minCreatorMultiple,
    baselinePosts: item.filters?.baselinePosts ?? base.baselinePosts,
    requireBookmarksGtLikes:
      item.filters?.requireBookmarksGtLikes === undefined
        ? base.requireBookmarksGtLikes
        : item.filters.requireBookmarksGtLikes,
    maxAgeDays:
      item.filters?.maxAgeDays === undefined ? base.maxAgeDays : item.filters.maxAgeDays,
    languages:
      item.filters?.languages === undefined
        ? base.languages
        : normalizeLanguages(item.filters.languages),
    sortBy: item.filters?.sortBy ?? base.sortBy,
  };
  return { filters: f, isCreator };
}

function buildReopenUrl(item: SavedSearch): string {
  const { filters: f, isCreator } = normalizeSavedFilters(item);

  const sp = new URLSearchParams();
  sp.set("q", item.query);
  if (isCreator) sp.set("creator", "1");
  sp.set("maxFollowers", f.maxFollowers === null ? "any" : String(f.maxFollowers));
  sp.set("minViews", f.minViews === null ? "any" : String(f.minViews));
  sp.set("minRatio", f.minRatio === null ? "any" : String(f.minRatio));
  if (isCreator) {
    sp.set(
      "minMultiple",
      f.minCreatorMultiple === null ? "any" : String(f.minCreatorMultiple),
    );
    sp.set("baseline", String(f.baselinePosts));
  }
  sp.set("bmGtLikes", f.requireBookmarksGtLikes ? "1" : "0");
  sp.set("maxAgeDays", f.maxAgeDays === null ? "any" : String(f.maxAgeDays));
  sp.set("langs", f.languages.length === 0 ? "any" : f.languages.join(","));
  sp.set("sortBy", f.sortBy);
  sp.set("fromSaved", "1");
  return `/search?${sp.toString()}`;
}

export function SavedSearchesWorkspace() {
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSearches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/saved-searches");
      if (!res.ok) throw new Error("Failed to load saved searches.");
      const data = (await res.json()) as { searches?: SavedSearch[] };
      setSearches(data.searches ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load saved searches.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSearches();
  }, [loadSearches]);

  async function handleDelete(id: string) {
    setError(null);
    const res = await fetch(`/api/saved-searches/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Could not delete saved search.");
      return;
    }
    setSearches((prev) => prev.filter((s) => s.id !== id));
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="flex flex-col justify-between gap-3 border-b border-[#E5E7EB] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow text-[#8A12DC]">PRIVATE SHORTCUTS</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0F172A]">Saved Searches</h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Reopen any keyword, creator, and filter combination instantly against the shared
            database. Saved searches never run background jobs.
          </p>
        </div>
        <Link
          href="/search"
          className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-full border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-[#0F172A] transition hover:border-[#8A12DC] hover:text-[#8A12DC] sm:self-auto"
        >
          <Search className="h-3.5 w-3.5" />
          New Search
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

      {loading ? (
        <div className="mt-6 space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white p-5"
            />
          ))}
        </div>
      ) : searches.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E5E7EB] bg-white px-6 py-14 text-center shadow-card">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3E8FF] text-[#8A12DC]">
            <Clock className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-bold text-[#0F172A]">No saved searches yet</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#64748B]">
            Run any search, dial in your preferred outlier filters, and click{" "}
            <span className="font-semibold text-[#0F172A]">Save Search</span> to revisit it in one
            click.
          </p>
          <Link
            href="/search"
            className="shadow-glow mt-6 inline-flex items-center gap-1.5 rounded-full bg-[#8A12DC] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#6E0DB1]"
          >
            Go to Search
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {searches.map((item) => {
            const { filters: normalizedFilters, isCreator } = normalizeSavedFilters(item);
            const chips = describeFiltersSummary(normalizedFilters, isCreator);
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-card sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-bold text-[#0F172A]">{item.name}</h2>
                    <span className="text-xs text-[#94A3B8]">
                      Saved {formatPostDate(item.created_at)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {chips.map((chip) => (
                      <span
                        key={chip}
                        className="rounded-full bg-[#F1F1F6] px-2.5 py-0.5 text-[11px] font-medium text-[#64748B]"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={buildReopenUrl(item)}
                    className="shadow-glow inline-flex h-9 items-center gap-1.5 rounded-full bg-[#8A12DC] px-4 text-xs font-semibold text-white transition hover:bg-[#6E0DB1]"
                  >
                    Open Search
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E7EB] text-[#64748B] transition hover:border-[#FECACA] hover:bg-[#FEE2E2] hover:text-[#B91C1C] cursor-pointer"
                    title="Delete saved search"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

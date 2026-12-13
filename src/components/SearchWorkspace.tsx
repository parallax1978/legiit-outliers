"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AtSign,
  BookmarkCheck,
  Check,
  Database,
  Loader2,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { LanguagePicker } from "./LanguagePicker";
import { PostCard } from "./PostCard";
import { normalizeLanguages } from "@/lib/language";
import {
  DEFAULT_CREATOR_FILTERS,
  DEFAULT_FILTERS,
  defaultsForMode,
  describeFiltersSummary,
  formatCompactNumber,
  parseSearchIntent,
  type OutlierPost,
  type SavedCollection,
  type SearchFilters,
  type SortOption,
} from "@/lib/types";

const EXAMPLE_SEARCHES = [
  { label: "SEO", query: "SEO" },
  { label: "fitness", query: "fitness" },
  { label: "artificial intelligence", query: "artificial intelligence" },
  { label: "real estate", query: "real estate" },
];

function parseOptionalInt(raw: string | null, fallback: number | null): number | null {
  if (raw === null) return fallback;
  if (raw === "any" || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function parseOptionalFloat(raw: string | null, fallback: number | null): number | null {
  if (raw === null) return fallback;
  if (raw === "any" || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function sameLanguages(a: readonly string[], b: readonly string[]): boolean {
  const na = normalizeLanguages(a);
  const nb = normalizeLanguages(b);
  if (na.length !== nb.length) return false;
  return na.every((code, idx) => code === nb[idx]);
}

function sameFilters(a: SearchFilters, b: SearchFilters): boolean {
  return (
    a.maxFollowers === b.maxFollowers &&
    a.minViews === b.minViews &&
    a.minRatio === b.minRatio &&
    a.minCreatorMultiple === b.minCreatorMultiple &&
    a.baselinePosts === b.baselinePosts &&
    a.requireBookmarksGtLikes === b.requireBookmarksGtLikes &&
    a.maxAgeDays === b.maxAgeDays &&
    sameLanguages(a.languages, b.languages) &&
    a.sortBy === b.sortBy
  );
}

function filtersFromParams(params: URLSearchParams): SearchFilters {
  const q = params.get("q") ?? "";
  const isCreator = params.get("creator") === "1" || parseSearchIntent(q).mode === "creator";
  const base = defaultsForMode(isCreator);

  const sortRaw = params.get("sortBy");
  const validSorts: SortOption[] = [
    "multiple",
    "ratio",
    "best",
    "views",
    "bookmarks",
    "newest",
    "followers_asc",
  ];
  let sortBy = validSorts.includes(sortRaw as SortOption) ? (sortRaw as SortOption) : base.sortBy;
  if (!isCreator && sortBy === "multiple") {
    sortBy = DEFAULT_FILTERS.sortBy;
  }

  const bmParam = params.get("bmGtLikes");
  const langsParam = params.get("langs");
  const parsedLanguages =
    langsParam === null
      ? base.languages
      : langsParam === "any" || langsParam === ""
        ? []
        : normalizeLanguages(langsParam.split(","));

  const baselineParsed = parseOptionalInt(params.get("baseline"), base.baselinePosts);
  return {
    maxFollowers: parseOptionalInt(params.get("maxFollowers"), base.maxFollowers),
    minViews: parseOptionalInt(params.get("minViews"), base.minViews),
    minRatio: parseOptionalFloat(params.get("minRatio"), base.minRatio),
    minCreatorMultiple: parseOptionalFloat(params.get("minMultiple"), base.minCreatorMultiple),
    baselinePosts: baselineParsed !== null && baselineParsed >= 5 ? baselineParsed : base.baselinePosts,
    requireBookmarksGtLikes:
      bmParam === null ? base.requireBookmarksGtLikes : bmParam === "1",
    maxAgeDays: parseOptionalInt(params.get("maxAgeDays"), base.maxAgeDays),
    languages: parsedLanguages,
    sortBy,
  };
}

function buildSearchUrl(query: string, filters: SearchFilters, forceCreator: boolean): string {
  const sp = new URLSearchParams();
  const isCreator = forceCreator || parseSearchIntent(query).mode === "creator";
  if (query.trim()) sp.set("q", query.trim());
  if (forceCreator) sp.set("creator", "1");
  sp.set("maxFollowers", filters.maxFollowers === null ? "any" : String(filters.maxFollowers));
  sp.set("minViews", filters.minViews === null ? "any" : String(filters.minViews));
  sp.set("minRatio", filters.minRatio === null ? "any" : String(filters.minRatio));
  if (isCreator) {
    sp.set(
      "minMultiple",
      filters.minCreatorMultiple === null ? "any" : String(filters.minCreatorMultiple),
    );
    sp.set("baseline", String(filters.baselinePosts));
  }
  sp.set("bmGtLikes", filters.requireBookmarksGtLikes ? "1" : "0");
  sp.set("maxAgeDays", filters.maxAgeDays === null ? "any" : String(filters.maxAgeDays));
  const cleanLangs = normalizeLanguages(filters.languages);
  sp.set("langs", cleanLangs.length === 0 ? "any" : cleanLangs.join(","));
  sp.set("sortBy", filters.sortBy);
  return `/search?${sp.toString()}`;
}

export function SearchWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialQuery = searchParams.get("q") ?? "";
  const initialCreator = searchParams.get("creator") === "1";
  const initialIsCreator = initialCreator || parseSearchIntent(initialQuery).mode === "creator";
  const initialFilters = useMemo(() => filtersFromParams(searchParams), [searchParams]);

  const [inputValue, setInputValue] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [forceCreator, setForceCreator] = useState(initialCreator);
  const [filterMode, setFilterMode] = useState<"creator" | "topic">(
    initialIsCreator ? "creator" : "topic",
  );
  const [filters, setFilters] = useState<SearchFilters>(initialFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [posts, setPosts] = useState<OutlierPost[]>([]);
  const [existingIds, setExistingIds] = useState<string[]>([]);
  const [totalLibraryPosts, setTotalLibraryPosts] = useState<number | null>(null);
  const [unfilteredMatchCount, setUnfilteredMatchCount] = useState<number>(0);
  const [creatorProfile, setCreatorProfile] = useState<{
    handle: string;
    name: string | null;
    followers: number | null;
    medianViews: number | null;
    baselinePostCount: number;
    baselineTarget: number;
  } | null>(null);
  const [filterDiagnostics, setFilterDiagnostics] = useState<{
    totalStored: number;
    reasons: string[];
    suggestedRelaxPatch: Partial<SearchFilters>;
  } | null>(null);
  const [activeMode, setActiveMode] = useState<"creator" | "topic">(
    initialIsCreator ? "creator" : "topic",
  );
  const [activeHandle, setActiveHandle] = useState<string | null>(null);

  const [hasSearched, setHasSearched] = useState(Boolean(initialQuery.trim()));
  const [searchingDb, setSearchingDb] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [autoDiscovering, setAutoDiscovering] = useState(false);
  const [roundByQuery, setRoundByQuery] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [discoveryBanner, setDiscoveryBanner] = useState<{
    qualifyingNewCount: number;
    newlyStoredCount: number;
    discoveredCount: number;
  } | null>(null);

  // Saved posts & collections state
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());
  const [postCollections, setPostCollections] = useState<Record<string, string[]>>({});
  const [collections, setCollections] = useState<SavedCollection[]>([]);

  // Save search feedback
  const [savingSearch, setSavingSearch] = useState(false);
  const [savedSearchDone, setSavedSearchDone] = useState(false);

  const lastAutoSearchedKey = useRef<string>("");
  const prevUrlQueryRef = useRef<string>(initialQuery);

  // Load user's saved posts & collections once on mount
  const loadUserLibrary = useCallback(async () => {
    try {
      const [savedRes, colRes] = await Promise.all([fetch("/api/saved"), fetch("/api/collections")]);
      if (savedRes.ok) {
        const data = (await savedRes.json()) as {
          items?: Array<{ post_id: string; collection_ids: string[] }>;
        };
        const ids = new Set<string>();
        const colMap: Record<string, string[]> = {};
        for (const item of data.items ?? []) {
          ids.add(item.post_id);
          colMap[item.post_id] = item.collection_ids ?? [];
        }
        setSavedPostIds(ids);
        setPostCollections(colMap);
      }
      if (colRes.ok) {
        const data = (await colRes.json()) as { collections?: SavedCollection[] };
        setCollections(data.collections ?? []);
      }
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadUserLibrary();
  }, [loadUserLibrary]);

  const runLiveDiscovery = useCallback(
    async (opts: {
      query: string;
      creatorFlag: boolean;
      filtersToUse: SearchFilters;
      excludeIds: string[];
      excludeHandles: string[];
      autoTriggered: boolean;
    }) => {
      const trimmed = opts.query.trim();
      if (!trimmed) return;
      setDiscovering(true);
      setAutoDiscovering(opts.autoTriggered);
      setError(null);
      setDiscoveryBanner(null);

      const queryKey = `${trimmed.toLowerCase()}|${opts.creatorFlag}`;
      const currentRound = opts.autoTriggered ? 0 : (roundByQuery[queryKey] ?? 0);

      try {
        const res = await fetch("/api/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: trimmed,
            forceCreator: opts.creatorFlag,
            autoTriggered: opts.autoTriggered,
            filters: opts.filtersToUse,
            excludePostIds: opts.excludeIds.slice(0, 200),
            excludeHandles: opts.excludeHandles.slice(0, 40),
            roundIndex: currentRound,
          }),
        });
        const serverBuild = res.headers.get("x-app-build");
        const clientBuild = process.env.NEXT_PUBLIC_APP_BUILD;
        if (serverBuild && clientBuild && serverBuild !== "local" && clientBuild !== "local" && serverBuild !== clientBuild) {
          setUpdateAvailable(true);
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Live X discovery failed");
        }

        setPosts(data.posts ?? []);
        setExistingIds(data.existingTopicPostIds ?? opts.excludeIds);
        if (typeof data.totalLibraryPosts === "number") {
          setTotalLibraryPosts(data.totalLibraryPosts);
        }
        if (typeof data.unfilteredMatchCount === "number") {
          setUnfilteredMatchCount(data.unfilteredMatchCount);
        }
        if (data.creatorProfile !== undefined) {
          setCreatorProfile(data.creatorProfile ?? null);
        }
        if (data.filterDiagnostics !== undefined) {
          setFilterDiagnostics(data.filterDiagnostics ?? null);
        }
        setRoundByQuery((prev) => ({ ...prev, [queryKey]: currentRound + 1 }));
        if (data.discovery) {
          setDiscoveryBanner(data.discovery);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not discover more outliers right now.");
      } finally {
        setDiscovering(false);
        setAutoDiscovering(false);
      }
    },
    [roundByQuery],
  );

  const runDatabaseSearch = useCallback(
    async (
      queryToRun: string,
      filtersToUse: SearchFilters,
      creatorFlag: boolean,
      updateUrl = true,
      allowAutoDiscover = false,
    ) => {
      const trimmed = queryToRun.trim();
      if (!trimmed) {
        setHasSearched(false);
        setPosts([]);
        setActiveQuery("");
        setDiscoveryBanner(null);
        setError(null);
        if (updateUrl) router.replace("/search", { scroll: false });
        return;
      }

      setHasSearched(true);
      setActiveQuery(trimmed);
      setSearchingDb(true);
      setError(null);
      setDiscoveryBanner(null);
      setSavedSearchDone(false);

      if (updateUrl) {
        router.replace(buildSearchUrl(trimmed, filtersToUse, creatorFlag), { scroll: false });
      }

      try {
        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: trimmed,
            forceCreator: creatorFlag,
            filters: filtersToUse,
          }),
        });
        const serverBuild = res.headers.get("x-app-build");
        const clientBuild = process.env.NEXT_PUBLIC_APP_BUILD;
        if (serverBuild && clientBuild && serverBuild !== "local" && clientBuild !== "local" && serverBuild !== clientBuild) {
          setUpdateAvailable(true);
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Search failed");
        }
        const matchedPosts: OutlierPost[] = data.posts ?? [];
        const dbExistingIds: string[] = data.existingTopicPostIds ?? [];
        const unfilteredCount: number =
          typeof data.unfilteredMatchCount === "number" ? data.unfilteredMatchCount : 0;
        const alreadyDiscovered: boolean = data.alreadyDiscovered === true;

        setPosts(matchedPosts);
        setExistingIds(dbExistingIds);
        setTotalLibraryPosts(typeof data.totalLibraryPosts === "number" ? data.totalLibraryPosts : null);
        setUnfilteredMatchCount(unfilteredCount);
        setCreatorProfile(data.creatorProfile ?? null);
        setFilterDiagnostics(data.filterDiagnostics ?? null);
        setActiveMode(data.mode === "creator" ? "creator" : "topic");
        setActiveHandle(data.creatorHandle ?? null);

        // First-time search: the first time ANY user searches a term, niche, or creator not yet
        // in outliers_search_history, automatically fetch live from Grok once (guarded atomically
        // server-side so repeat searches always pull from the shared database at $0).
        const shouldAutoDiscover = allowAutoDiscover && !alreadyDiscovered;

        setSearchingDb(false);

        if (shouldAutoDiscover) {
          await runLiveDiscovery({
            query: trimmed,
            creatorFlag,
            filtersToUse,
            excludeIds: dbExistingIds,
            excludeHandles: [],
            autoTriggered: true,
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not search the database.");
        setSearchingDb(false);
      }
    },
    [router, runLiveDiscovery],
  );

  const clearSearchToHome = useCallback(
    (updateUrl = true) => {
      lastAutoSearchedKey.current = "";
      prevUrlQueryRef.current = "";
      setHasSearched(false);
      setInputValue("");
      setActiveQuery("");
      setForceCreator(false);
      setFilterMode("topic");
      setActiveMode("topic");
      setActiveHandle(null);
      setFilters(DEFAULT_FILTERS);
      setFiltersOpen(false);
      setPosts([]);
      setExistingIds([]);
      setUnfilteredMatchCount(0);
      setCreatorProfile(null);
      setFilterDiagnostics(null);
      setDiscoveryBanner(null);
      setError(null);
      setSavedSearchDone(false);
      if (updateUrl) {
        router.push("/search", { scroll: false });
      }
    },
    [router],
  );

  // Instant reset when clicking the header logo or Search nav link while already on /search
  useEffect(() => {
    const onReset = () => clearSearchToHome(true);
    window.addEventListener("outliers:reset-search", onReset);
    return () => window.removeEventListener("outliers:reset-search", onReset);
  }, [clearSearchToHome]);

  // Sync with URL query parameters (e.g. clicking a Saved Search, logo, Search nav link, or Back)
  useEffect(() => {
    const q = searchParams.get("q") ?? "";
    const prevQ = prevUrlQueryRef.current;
    prevUrlQueryRef.current = q;

    if (!q.trim()) {
      if (prevQ.trim()) {
        clearSearchToHome(false);
      }
      return;
    }
    const creator = searchParams.get("creator") === "1";
    const isCreatorQuery = creator || parseSearchIntent(q).mode === "creator";
    const fromSaved = searchParams.get("fromSaved") === "1";
    const parsedFilters = filtersFromParams(searchParams);
    const key = `${q}|${creator}|${JSON.stringify(parsedFilters)}`;
    if (key !== lastAutoSearchedKey.current) {
      lastAutoSearchedKey.current = key;
      setInputValue(q);
      setForceCreator(creator);
      setFilterMode(isCreatorQuery ? "creator" : "topic");
      setFilters(parsedFilters);
      // Saved Searches must NEVER auto-trigger paid Grok discovery (database-only on open).
      void runDatabaseSearch(q, parsedFilters, creator, false, !fromSaved);
    }
  }, [searchParams, runDatabaseSearch, clearSearchToHome]);

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) {
      clearSearchToHome(true);
      return;
    }
    const intent = parseSearchIntent(trimmed);
    const explicitCreatorFlag = forceCreator && intent.mode !== "creator";
    const useCreator = explicitCreatorFlag || intent.mode === "creator";
    const targetMode: "creator" | "topic" = useCreator ? "creator" : "topic";
    const filtersToUse = targetMode !== filterMode ? defaultsForMode(useCreator) : filters;
    setForceCreator(explicitCreatorFlag);
    if (targetMode !== filterMode) {
      setFilterMode(targetMode);
      setFilters(filtersToUse);
    }
    const nextKey = `${trimmed}|${explicitCreatorFlag}|${JSON.stringify(filtersToUse)}`;
    lastAutoSearchedKey.current = nextKey;
    void runDatabaseSearch(trimmed, filtersToUse, explicitCreatorFlag, true, true);
  }

  function handleExampleClick(query: string) {
    const filtersToUse = filterMode !== "topic" ? DEFAULT_FILTERS : filters;
    setInputValue(query);
    setForceCreator(false);
    if (filterMode !== "topic") {
      setFilterMode("topic");
      setFilters(DEFAULT_FILTERS);
    }
    const nextKey = `${query}|false|${JSON.stringify(filtersToUse)}`;
    lastAutoSearchedKey.current = nextKey;
    void runDatabaseSearch(query, filtersToUse, false, true, true);
  }

  function handleSearchCreator(handle: string) {
    const clean = `@${handle.replace(/^@+/, "")}`;
    const filtersToUse = filterMode !== "creator" ? DEFAULT_CREATOR_FILTERS : filters;
    setInputValue(clean);
    setForceCreator(false);
    if (filterMode !== "creator") {
      setFilterMode("creator");
      setFilters(DEFAULT_CREATOR_FILTERS);
    }
    const nextKey = `${clean}|false|${JSON.stringify(filtersToUse)}`;
    lastAutoSearchedKey.current = nextKey;
    void runDatabaseSearch(clean, filtersToUse, false, true, true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyFilterChange(patch: Partial<SearchFilters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    if (activeQuery.trim()) {
      const nextKey = `${activeQuery}|${forceCreator}|${JSON.stringify(next)}`;
      lastAutoSearchedKey.current = nextKey;
      // Filter tweaks always query the database only — never trigger paid Grok discovery.
      void runDatabaseSearch(activeQuery, next, forceCreator, true, false);
    }
  }

  const isCreatorUi = hasSearched ? activeMode === "creator" : filterMode === "creator";

  function resetFilters() {
    const defaults = defaultsForMode(isCreatorUi);
    setFilters(defaults);
    if (activeQuery.trim()) {
      const nextKey = `${activeQuery}|${forceCreator}|${JSON.stringify(defaults)}`;
      lastAutoSearchedKey.current = nextKey;
      void runDatabaseSearch(activeQuery, defaults, forceCreator, true, false);
    }
  }

  async function handleFindMoreOutliers() {
    if (!activeQuery.trim() || discovering) return;
    await runLiveDiscovery({
      query: activeQuery.trim(),
      creatorFlag: forceCreator,
      filtersToUse: filters,
      excludeIds: existingIds.slice(0, 200),
      excludeHandles: Array.from(new Set(posts.map((p) => p.author_handle))).slice(0, 40),
      autoTriggered: false,
    });
  }

  async function handleSaveSearch() {
    if (!activeQuery.trim() || savingSearch) return;
    setSavingSearch(true);
    setError(null);
    try {
      const label = forceCreator && !activeQuery.startsWith("@") ? `@${activeQuery}` : activeQuery;
      const res = await fetch("/api/saved-searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: label,
          query: label,
          filters,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Could not save search");
      }
      setSavedSearchDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save search.");
    } finally {
      setSavingSearch(false);
    }
  }

  async function handleToggleSave(post: OutlierPost) {
    const currentlySaved = savedPostIds.has(post.id);
    if (currentlySaved) {
      const res = await fetch("/api/saved", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: post.id }),
      });
      if (res.ok) {
        setSavedPostIds((prev) => {
          const next = new Set(prev);
          next.delete(post.id);
          return next;
        });
        setPostCollections((prev) => {
          const copy = { ...prev };
          delete copy[post.id];
          return copy;
        });
      }
    } else {
      const res = await fetch("/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: post.id }),
      });
      if (res.ok) {
        setSavedPostIds((prev) => new Set(prev).add(post.id));
      }
    }
  }

  async function handleToggleCollection(post: OutlierPost, collectionId: string, currentlyIn: boolean) {
    const res = await fetch(`/api/collections/${collectionId}/posts`, {
      method: currentlyIn ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId: post.id }),
    });
    if (res.ok) {
      if (!currentlyIn) {
        setSavedPostIds((prev) => new Set(prev).add(post.id));
      }
      setPostCollections((prev) => {
        const current = prev[post.id] ?? [];
        const updated = currentlyIn
          ? current.filter((id) => id !== collectionId)
          : Array.from(new Set([...current, collectionId]));
        return { ...prev, [post.id]: updated };
      });
    }
  }

  async function handleCreateCollectionAndAdd(post: OutlierPost, name: string) {
    const createRes = await fetch("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!createRes.ok) return;
    const { collection } = (await createRes.json()) as { collection: SavedCollection };
    setCollections((prev) => [collection, ...prev]);
    await handleToggleCollection(post, collection.id, false);
  }

  const activeDefaults = defaultsForMode(isCreatorUi);
  const filterChips = describeFiltersSummary(filters, isCreatorUi);
  const hasAnyActiveFilter = isCreatorUi
    ? filters.minCreatorMultiple !== null ||
      filters.maxFollowers !== null ||
      filters.minViews !== null ||
      filters.minRatio !== null ||
      filters.requireBookmarksGtLikes ||
      filters.maxAgeDays !== null ||
      filters.languages.length > 0
    : filters.maxFollowers !== null ||
      filters.minViews !== null ||
      filters.minRatio !== null ||
      filters.requireBookmarksGtLikes ||
      filters.maxAgeDays !== null ||
      filters.languages.length > 0;

  const isCustomFilters = isCreatorUi
    ? filters.minCreatorMultiple !== activeDefaults.minCreatorMultiple ||
      filters.baselinePosts !== activeDefaults.baselinePosts ||
      filters.maxAgeDays !== activeDefaults.maxAgeDays ||
      filters.maxFollowers !== activeDefaults.maxFollowers ||
      filters.requireBookmarksGtLikes !== activeDefaults.requireBookmarksGtLikes ||
      filters.minViews !== activeDefaults.minViews ||
      filters.minRatio !== activeDefaults.minRatio ||
      !sameLanguages(filters.languages, activeDefaults.languages)
    : filters.maxFollowers !== activeDefaults.maxFollowers ||
      filters.minViews !== activeDefaults.minViews ||
      filters.minRatio !== activeDefaults.minRatio ||
      filters.requireBookmarksGtLikes !== activeDefaults.requireBookmarksGtLikes ||
      filters.maxAgeDays !== activeDefaults.maxAgeDays ||
      !sameLanguages(filters.languages, activeDefaults.languages);

  const filterPanel = (
    <div className="mt-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
        <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
          {isCreatorUi ? "Creator Outlier Filters" : "Outlier Qualification Filters"}
        </span>
        {isCustomFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A12DC] hover:text-[#6E0DB1] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset to defaults
          </button>
        )}
      </div>

      {isCreatorUi ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Views vs Creator Median */}
          <div>
            <label htmlFor="filter-min-multiple" className="block text-xs font-semibold text-[#0F172A]">
              Views
            </label>
            <select
              id="filter-min-multiple"
              value={filters.minCreatorMultiple === null ? "any" : String(filters.minCreatorMultiple)}
              onChange={(e) =>
                applyFilterChange({
                  minCreatorMultiple: e.target.value === "any" ? null : Number(e.target.value),
                })
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              <option value="any">Any views</option>
              <option value="2">At least 2× median</option>
              <option value="3">At least 3× median (default)</option>
              <option value="5">At least 5× median</option>
              <option value="10">At least 10× median</option>
              <option value="20">At least 20× median</option>
            </select>
          </div>

          {/* Baseline Posts */}
          <div>
            <label htmlFor="filter-baseline-posts" className="block text-xs font-semibold text-[#0F172A]">
              Baseline
            </label>
            <select
              id="filter-baseline-posts"
              value={String(filters.baselinePosts)}
              onChange={(e) =>
                applyFilterChange({
                  baselinePosts: Number(e.target.value),
                })
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              <option value="20">Last 20 posts</option>
              <option value="50">Last 50 posts (default)</option>
              <option value="100">Last 100 posts</option>
            </select>
          </div>

          {/* Date Range */}
          <div>
            <label htmlFor="filter-max-age" className="block text-xs font-semibold text-[#0F172A]">
              Date Range
            </label>
            <select
              id="filter-max-age"
              value={filters.maxAgeDays === null ? "any" : String(filters.maxAgeDays)}
              onChange={(e) =>
                applyFilterChange({
                  maxAgeDays: e.target.value === "any" ? null : Number(e.target.value),
                })
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days (default)</option>
              <option value="180">Last 180 days</option>
              <option value="365">Last 12 months</option>
              <option value="any">Any time</option>
            </select>
          </div>

          {/* Follower Count */}
          <div>
            <label htmlFor="filter-max-followers" className="block text-xs font-semibold text-[#0F172A]">
              Follower Count
            </label>
            <select
              id="filter-max-followers"
              value={filters.maxFollowers === null ? "any" : String(filters.maxFollowers)}
              onChange={(e) =>
                applyFilterChange({
                  maxFollowers: e.target.value === "any" ? null : Number(e.target.value),
                })
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              <option value="any">No restriction (default)</option>
              <option value="2500">Under 2,500</option>
              <option value="5000">Under 5,000</option>
              <option value="10000">Under 10,000</option>
              <option value="25000">Under 25,000</option>
              <option value="50000">Under 50,000</option>
              <option value="100000">Under 100,000</option>
            </select>
          </div>

          {/* Languages */}
          <div>
            <label htmlFor="filter-languages" className="block text-xs font-semibold text-[#0F172A]">
              Languages
            </label>
            <LanguagePicker
              id="filter-languages"
              variant="panel"
              value={filters.languages}
              onChange={(languages) => applyFilterChange({ languages })}
            />
          </div>

          {/* Bookmarks vs Likes */}
          <div className="flex flex-col justify-between">
            <span className="block text-xs font-semibold text-[#0F172A]">Bookmarks vs. Likes</span>
            <label className="mt-1.5 flex h-9 cursor-pointer items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F7F7FB] px-3">
              <span className="text-xs font-medium text-[#0F172A]">Bookmarks &gt; Likes</span>
              <input
                type="checkbox"
                checked={filters.requireBookmarksGtLikes}
                onChange={(e) => applyFilterChange({ requireBookmarksGtLikes: e.target.checked })}
                className="h-4 w-4 accent-[#8A12DC] cursor-pointer"
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Max Followers */}
          <div>
            <label htmlFor="filter-max-followers" className="block text-xs font-semibold text-[#0F172A]">
              Max Followers
            </label>
            <select
              id="filter-max-followers"
              value={filters.maxFollowers === null ? "any" : String(filters.maxFollowers)}
              onChange={(e) =>
                applyFilterChange({
                  maxFollowers: e.target.value === "any" ? null : Number(e.target.value),
                })
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              <option value="any">Any follower count</option>
              <option value="2500">Under 2,500</option>
              <option value="5000">Under 5,000</option>
              <option value="10000">Under 10,000 (default)</option>
              <option value="25000">Under 25,000</option>
              <option value="50000">Under 50,000</option>
              <option value="100000">Under 100,000</option>
            </select>
          </div>

          {/* Min Views */}
          <div>
            <label htmlFor="filter-min-views" className="block text-xs font-semibold text-[#0F172A]">
              Minimum Views
            </label>
            <select
              id="filter-min-views"
              value={filters.minViews === null ? "any" : String(filters.minViews)}
              onChange={(e) =>
                applyFilterChange({
                  minViews: e.target.value === "any" ? null : Number(e.target.value),
                })
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              <option value="any">Any views</option>
              <option value="5000">Over 5,000</option>
              <option value="10000">Over 10,000 (default)</option>
              <option value="25000">Over 25,000</option>
              <option value="50000">Over 50,000</option>
              <option value="100000">Over 100,000</option>
              <option value="250000">Over 250,000</option>
            </select>
          </div>

          {/* Min Views-to-Followers Ratio */}
          <div>
            <label htmlFor="filter-min-ratio" className="block text-xs font-semibold text-[#0F172A]">
              Min Views : Followers
            </label>
            <select
              id="filter-min-ratio"
              value={filters.minRatio === null ? "any" : String(filters.minRatio)}
              onChange={(e) =>
                applyFilterChange({
                  minRatio: e.target.value === "any" ? null : Number(e.target.value),
                })
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              <option value="any">Any ratio</option>
              <option value="5">Over 5:1</option>
              <option value="10">Over 10:1</option>
              <option value="20">Over 20:1 (default)</option>
              <option value="30">Over 30:1</option>
              <option value="50">Over 50:1</option>
              <option value="100">Over 100:1</option>
            </select>
          </div>

          {/* Published Within */}
          <div>
            <label htmlFor="filter-max-age" className="block text-xs font-semibold text-[#0F172A]">
              Published Within
            </label>
            <select
              id="filter-max-age"
              value={filters.maxAgeDays === null ? "any" : String(filters.maxAgeDays)}
              onChange={(e) =>
                applyFilterChange({
                  maxAgeDays: e.target.value === "any" ? null : Number(e.target.value),
                })
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days (default)</option>
              <option value="180">Last 180 days</option>
              <option value="365">Last 12 months</option>
              <option value="any">Any time</option>
            </select>
          </div>

          {/* Languages */}
          <div>
            <label htmlFor="filter-languages" className="block text-xs font-semibold text-[#0F172A]">
              Languages
            </label>
            <LanguagePicker
              id="filter-languages"
              variant="panel"
              showDefaultSuffix
              value={filters.languages}
              onChange={(languages) => applyFilterChange({ languages })}
            />
          </div>

          {/* Bookmarks > Likes */}
          <div className="flex flex-col justify-between">
            <span className="block text-xs font-semibold text-[#0F172A]">Save Signal</span>
            <label className="mt-1.5 flex h-9 cursor-pointer items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F7F7FB] px-3">
              <span className="text-xs font-medium text-[#0F172A]">Bookmarks &gt; Likes</span>
              <input
                type="checkbox"
                checked={filters.requireBookmarksGtLikes}
                onChange={(e) => applyFilterChange({ requireBookmarksGtLikes: e.target.checked })}
                className="h-4 w-4 accent-[#8A12DC] cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );

  // =========================================================================
  // INITIAL GOOGLE-SIMPLE HOME STATE (before any search is run)
  // =========================================================================
  if (!hasSearched) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-53px)] max-w-3xl flex-col items-center justify-center px-4 py-12 sm:px-6">
        <BrandLogo size="lg" href="" />
        <p className="mt-3 text-center text-sm text-[#64748B]">
          Discover breakout X posts from smaller creators. Enter a keyword, topic, industry, or{" "}
          <span className="font-semibold text-[#0F172A]">@username</span>.
        </p>

        <form onSubmit={handleFormSubmit} className="mt-7 w-full">
          <div className="shadow-pop flex items-center gap-2 rounded-full border border-[#E5E7EB] bg-white p-1.5 pl-5 transition focus-within:border-[#8A12DC] focus-within:ring-4 focus-within:ring-[#E9D5FF]/70">
            <Search className="h-5 w-5 shrink-0 text-[#94A3B8]" />
            <input
              type="text"
              value={inputValue}
              onChange={(e) => {
                const val = e.target.value;
                setInputValue(val);
                const looksCreator =
                  forceCreator || val.trim().startsWith("@") || parseSearchIntent(val).mode === "creator";
                if (looksCreator && filterMode === "topic" && sameFilters(filters, DEFAULT_FILTERS)) {
                  setFilterMode("creator");
                  setFilters(DEFAULT_CREATOR_FILTERS);
                } else if (
                  !looksCreator &&
                  filterMode === "creator" &&
                  sameFilters(filters, DEFAULT_CREATOR_FILTERS)
                ) {
                  setFilterMode("topic");
                  setFilters(DEFAULT_FILTERS);
                }
              }}
              placeholder="Search SEO, fitness, artificial intelligence, real estate, or @creator..."
              aria-label="Search keyword, topic, industry, or X username"
              autoFocus
              className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
            />
            {inputValue && (
              <button
                type="button"
                onClick={() => {
                  setInputValue("");
                  if (forceCreator || filterMode === "creator") {
                    setForceCreator(false);
                    setFilterMode("topic");
                    if (sameFilters(filters, DEFAULT_CREATOR_FILTERS)) {
                      setFilters(DEFAULT_FILTERS);
                    }
                  }
                }}
                className="rounded-full p-1.5 text-[#94A3B8] hover:bg-[#F7F7FB] hover:text-[#0F172A] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={!inputValue.trim()}
              className="shadow-glow inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-[#8A12DC] px-6 text-sm font-semibold text-white transition hover:bg-[#6E0DB1] disabled:opacity-50 cursor-pointer"
            >
              Search
            </button>
          </div>
        </form>

        {/* Example Search Chips */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs text-[#94A3B8]">Try:</span>
          {EXAMPLE_SEARCHES.map((ex) => (
            <button
              key={ex.query}
              type="button"
              onClick={() => handleExampleClick(ex.query)}
              className="rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#475569] transition hover:border-[#8A12DC] hover:text-[#8A12DC] cursor-pointer"
            >
              {ex.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              const nextCreator = !forceCreator;
              setForceCreator(nextCreator);
              if (nextCreator) {
                setFilterMode("creator");
                setFilters(DEFAULT_CREATOR_FILTERS);
                if (!inputValue.startsWith("@")) setInputValue("@");
              } else {
                setFilterMode("topic");
                setFilters(DEFAULT_FILTERS);
                if (inputValue === "@") setInputValue("");
              }
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              forceCreator || filterMode === "creator"
                ? "border-[#8A12DC] bg-[#F3E8FF] text-[#8A12DC]"
                : "border-[#E5E7EB] bg-white text-[#475569] hover:border-[#8A12DC] hover:text-[#8A12DC]"
            }`}
          >
            <AtSign className="h-3 w-3" />
            Creator search
          </button>
        </div>

        {/* Compact Active Default Filters Bar */}
        <div className="mt-8 w-full">
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#64748B]">
            {filterChips.map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-medium text-[#475569]"
              >
                {chip}
              </span>
            ))}
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-full bg-[#F3E8FF] px-3 py-1 text-[11px] font-semibold text-[#8A12DC] hover:bg-[#E9D5FF] cursor-pointer"
            >
              <SlidersHorizontal className="h-3 w-3" />
              {filtersOpen ? "Hide filters" : "Adjust filters"}
            </button>
          </div>
          {filtersOpen && filterPanel}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SEARCH RESULTS STATE
  // =========================================================================
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
      {updateAvailable && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E9D5FF] bg-[#F3E8FF] px-4 py-2.5 text-xs font-medium text-[#6E0DB1]">
          <span>A newer version of Legiit Outliers is live. Refresh to load the latest interface.</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-full bg-[#8A12DC] px-3.5 py-1 text-xs font-semibold text-white transition hover:bg-[#6E0DB1] cursor-pointer"
          >
            Refresh page
          </button>
        </div>
      )}
      {/* Compact Top Search Bar */}
      <form onSubmit={handleFormSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[#E5E7EB] bg-white p-1.5 pl-4 shadow-card transition focus-within:border-[#8A12DC] focus-within:ring-2 focus-within:ring-[#E9D5FF]">
          <Search className="h-4 w-4 shrink-0 text-[#94A3B8]" />
          <input
            type="text"
            value={inputValue}
            onChange={(e) => {
              const val = e.target.value;
              setInputValue(val);
              if (!val.startsWith("@") && forceCreator && val.includes(" ")) {
                setForceCreator(false);
              }
            }}
            placeholder="Search keyword, topic, industry, or @username..."
            aria-label="Search keyword, topic, industry, or X username"
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
          />
          {inputValue && (
            <button
              type="button"
              onClick={() => {
                setInputValue("");
                setForceCreator(false);
              }}
              className="rounded-full p-1 text-[#94A3B8] transition hover:bg-[#F7F7FB] hover:text-[#0F172A] cursor-pointer"
              aria-label="Clear search input"
              title="Clear input"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setForceCreator((prev) => !prev)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
              forceCreator || parseSearchIntent(inputValue).mode === "creator"
                ? "bg-[#F3E8FF] text-[#8A12DC]"
                : "text-[#64748B] hover:bg-[#F7F7FB]"
            }`}
            title="Toggle creator handle search"
          >
            <AtSign className="h-3 w-3" />
            <span className="hidden sm:inline">Creator</span>
          </button>
          <button
            type="submit"
            disabled={!inputValue.trim() || searchingDb}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-[#8A12DC] px-5 text-xs font-semibold text-white transition hover:bg-[#6E0DB1] disabled:opacity-50 cursor-pointer"
          >
            {searchingDb ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Search"}
          </button>
        </div>

        <div className="flex flex-wrap shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => clearSearchToHome(true)}
            className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-[#64748B] transition hover:border-[#D1D5DB] hover:bg-[#F7F7FB] hover:text-[#0F172A] cursor-pointer"
            title="Clear search and return to search home"
          >
            <X className="h-3.5 w-3.5" />
            Clear Search
          </button>

          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            className={`inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition cursor-pointer ${
              filtersOpen || isCustomFilters
                ? "border-[#8A12DC] bg-[#F3E8FF] text-[#8A12DC]"
                : "border-[#E5E7EB] bg-white text-[#0F172A] hover:border-[#D1D5DB]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            {isCustomFilters && <span className="h-1.5 w-1.5 rounded-full bg-[#8A12DC]" />}
          </button>

          <button
            type="button"
            onClick={handleSaveSearch}
            disabled={savingSearch || savedSearchDone}
            className={`inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition cursor-pointer ${
              savedSearchDone
                ? "border-[#DCFCE7] bg-[#DCFCE7] text-[#15803D]"
                : "border-[#E5E7EB] bg-white text-[#0F172A] hover:border-[#8A12DC] hover:text-[#8A12DC]"
            }`}
          >
            {savedSearchDone ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Saved
              </>
            ) : savingSearch ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                Save Search
              </>
            )}
          </button>
        </div>
      </form>

      {/* Expandable Filter Panel */}
      {filtersOpen && filterPanel}

      {/* Active Filter Summary + Results Toolbar */}
      <div className="mt-5 flex flex-col justify-between gap-4 border-b border-[#E5E7EB] pb-4 md:flex-row md:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">
              {activeMode === "creator" && activeHandle
                ? `Outliers from @${activeHandle}`
                : `Outliers for "${activeQuery}"`}
            </h1>
            <span className="rounded-full bg-white border border-[#E5E7EB] px-2.5 py-0.5 text-xs font-semibold text-[#475569]">
              {posts.length} {posts.length === 1 ? "post" : "posts"}
            </span>
            {activeMode === "creator" && creatorProfile && creatorProfile.followers !== null && (
              <span className="rounded-full bg-[#F3E8FF] px-2.5 py-0.5 text-xs font-semibold text-[#8A12DC]">
                {creatorProfile.followers.toLocaleString()} followers
              </span>
            )}
            {activeMode === "creator" &&
              creatorProfile &&
              creatorProfile.medianViews !== null &&
              creatorProfile.baselinePostCount > 0 && (
                <span className="rounded-full border border-[#E5E7EB] bg-[#F7F7FB] px-2.5 py-0.5 text-xs font-medium text-[#475569]">
                  Median: {formatCompactNumber(creatorProfile.medianViews)} views (last{" "}
                  {creatorProfile.baselinePostCount}{" "}
                  {creatorProfile.baselinePostCount === 1 ? "post" : "posts"})
                </span>
              )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {hasAnyActiveFilter ? (
              filterChips.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full bg-[#F1F1F6] px-2 py-0.5 text-[11px] font-medium text-[#64748B]"
                >
                  {chip}
                </span>
              ))
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309]">
                All outlier filters off
                <button
                  type="button"
                  onClick={resetFilters}
                  className="underline hover:text-[#92400E] cursor-pointer"
                >
                  Restore defaults
                </button>
              </span>
            )}
            {totalLibraryPosts !== null && (
              <span className="inline-flex items-center gap-1 pl-1 text-[11px] text-[#94A3B8]">
                <Database className="h-3 w-3" />
                {totalLibraryPosts.toLocaleString()} posts in shared library
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LanguagePicker
            variant="toolbar"
            align="right"
            value={filters.languages}
            onChange={(languages) => applyFilterChange({ languages })}
          />

          <div className="flex items-center gap-1.5">
            <label htmlFor="sort-by" className="text-xs font-medium text-[#64748B]">
              Sort:
            </label>
            <select
              id="sort-by"
              value={filters.sortBy}
              onChange={(e) => applyFilterChange({ sortBy: e.target.value as SortOption })}
              className="h-9 rounded-full border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#0F172A] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
            >
              {activeMode === "creator" ? (
                <>
                  <option value="multiple">Highest Outlier Multiple</option>
                  <option value="views">Most Views</option>
                  <option value="bookmarks">Most Bookmarks</option>
                  <option value="ratio">Highest Views : Followers</option>
                  <option value="newest">Newest</option>
                </>
              ) : (
                <>
                  <option value="ratio">Biggest Outliers (Highest Ratio)</option>
                  <option value="best">Under 5K Creators First</option>
                  <option value="views">Most Views</option>
                  <option value="bookmarks">Most Bookmarks</option>
                  <option value="newest">Newest</option>
                  <option value="followers_asc">Fewest Followers</option>
                </>
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={handleFindMoreOutliers}
            disabled={discovering || searchingDb}
            className="shadow-glow inline-flex h-10 items-center gap-2 rounded-full bg-[#8A12DC] px-5 text-xs font-semibold text-white transition hover:bg-[#6E0DB1] disabled:opacity-60 cursor-pointer"
          >
            {discovering ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Searching X live...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Find More Outliers
              </>
            )}
          </button>
        </div>
      </div>

      {/* Discovery Progress Notice */}
      {discovering && (
        <div className="mt-5 flex items-center gap-3 rounded-xl border border-[#E9D5FF] bg-[#F3E8FF]/70 px-4 py-3.5 text-sm text-[#6E0DB1]">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          <div>
            {autoDiscovering ? (
              <>
                <span className="font-semibold">
                  First time searching{" "}
                  {activeMode === "creator" && activeHandle
                    ? `@${activeHandle}`
                    : `"${activeQuery}"`}{" "}
                  — searching X live now...
                </span>{" "}
                Pulling real posts, verifying creator follower counts, and saving everything to the
                shared library so future searches are instant (usually 15–35 seconds).
              </>
            ) : (
              <>
                <span className="font-semibold">Searching X for new outliers...</span> Checking
                fresh posts, excluding already-discovered posts, and verifying exact creator
                follower counts (usually 15–35 seconds).
              </>
            )}
          </div>
        </div>
      )}

      {/* Discovery Result Summary Banner */}
      {discoveryBanner && !discovering && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCFCE7] bg-[#DCFCE7]/60 px-4 py-3 text-xs font-medium text-[#15803D]">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="h-4 w-4 shrink-0" />
            {discoveryBanner.qualifyingNewCount > 0 ? (
              <span>
                Found <strong>{discoveryBanner.qualifyingNewCount}</strong> new qualifying{" "}
                {discoveryBanner.qualifyingNewCount === 1 ? "outlier" : "outliers"} matching your
                filters ({discoveryBanner.newlyStoredCount} genuine new{" "}
                {discoveryBanner.newlyStoredCount === 1 ? "post" : "posts"} added to the shared
                library).
              </span>
            ) : discoveryBanner.newlyStoredCount > 0 ? (
              <span>
                Checked {discoveryBanner.discoveredCount} live X posts and saved{" "}
                <strong>{discoveryBanner.newlyStoredCount}</strong> new genuine{" "}
                {discoveryBanner.newlyStoredCount === 1 ? "post" : "posts"} to the library, but none
                cleared all of your current filters. Try adjusting your filters or clicking{" "}
                <strong>Find More Outliers</strong> again.
              </span>
            ) : (
              <span>
                Checked X live — no brand-new qualifying posts were found on this pass. Try
                broadening a filter or searching a related angle.
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setDiscoveryBanner(null)}
            className="text-[#15803D]/70 hover:text-[#15803D] cursor-pointer"
            aria-label="Dismiss banner"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="mt-5 flex items-center gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {searchingDb || (discovering && posts.length === 0) ? (
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-64 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white p-5"
            >
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-[#F1F1F6]" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-32 rounded bg-[#F1F1F6]" />
                  <div className="h-3 w-24 rounded bg-[#F1F1F6]" />
                </div>
              </div>
              <div className="mt-5 space-y-2">
                <div className="h-3.5 w-full rounded bg-[#F1F1F6]" />
                <div className="h-3.5 w-5/6 rounded bg-[#F1F1F6]" />
                <div className="h-3.5 w-2/3 rounded bg-[#F1F1F6]" />
              </div>
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        /* Clear Empty State distinguishing filter mismatch vs unfetched topic/creator */
        <div className="mt-10 rounded-2xl border border-[#E5E7EB] bg-white px-6 py-12 text-center shadow-card">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3E8FF] text-[#8A12DC]">
            <Sparkles className="h-6 w-6" />
          </div>
          {unfilteredMatchCount > 0 ? (
            <>
              <h2 className="mt-4 text-lg font-bold text-[#0F172A]">
                {unfilteredMatchCount} stored {unfilteredMatchCount === 1 ? "post" : "posts"}{" "}
                {activeMode === "creator" && activeHandle ? `from @${activeHandle}` : ""} didn&apos;t
                match your active filters
              </h2>
              {filterDiagnostics && filterDiagnostics.reasons.length > 0 ? (
                <ul className="mx-auto mt-3 max-w-lg space-y-1.5 rounded-xl border border-[#E5E7EB] bg-[#F7F7FB] px-4 py-3 text-left text-xs text-[#475569]">
                  {filterDiagnostics.reasons.map((reason) => (
                    <li key={reason} className="flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8A12DC]" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mx-auto mt-2 max-w-md text-sm text-[#64748B]">
                  The shared library has {unfilteredMatchCount} stored{" "}
                  {unfilteredMatchCount === 1 ? "post" : "posts"} for{" "}
                  <span className="font-semibold text-[#0F172A]">
                    {activeMode === "creator" && activeHandle ? `@${activeHandle}` : `"${activeQuery}"`}
                  </span>
                  , but none cleared every currently selected threshold.
                </p>
              )}
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    applyFilterChange(
                      filterDiagnostics?.suggestedRelaxPatch &&
                        Object.keys(filterDiagnostics.suggestedRelaxPatch).length > 0
                        ? filterDiagnostics.suggestedRelaxPatch
                        : {
                            maxFollowers: null,
                            minViews: null,
                            minRatio: null,
                            minCreatorMultiple: null,
                            requireBookmarksGtLikes: false,
                            maxAgeDays: null,
                            languages: [],
                          },
                    )
                  }
                  className="shadow-glow inline-flex h-11 items-center gap-2 rounded-full bg-[#8A12DC] px-7 text-sm font-semibold text-white transition hover:bg-[#6E0DB1] cursor-pointer"
                >
                  Show All {unfilteredMatchCount} Stored{" "}
                  {unfilteredMatchCount === 1 ? "Post" : "Posts"}
                </button>
                <button
                  type="button"
                  onClick={handleFindMoreOutliers}
                  disabled={discovering}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-5 text-sm font-semibold text-[#0F172A] transition hover:bg-[#F7F7FB] disabled:opacity-60 cursor-pointer"
                >
                  {discovering ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Searching X live...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 text-[#8A12DC]" />
                      Find More Outliers
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-5 text-sm font-semibold text-[#0F172A] transition hover:bg-[#F7F7FB] cursor-pointer"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  Adjust Filters
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className="mt-4 text-lg font-bold text-[#0F172A]">
                {activeMode === "creator" && activeHandle
                  ? `@${activeHandle} hasn't been fetched from X yet`
                  : "No matching outliers in the shared library yet"}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#64748B]">
                We searched the shared database first with zero API wait. Click{" "}
                <span className="font-semibold text-[#0F172A]">Find More Outliers</span> to search X
                live for{" "}
                <span className="font-semibold text-[#0F172A]">
                  {activeMode === "creator" && activeHandle ? `@${activeHandle}` : `"${activeQuery}"`}
                </span>
                .
              </p>
              {activeMode === "creator" && filters.maxFollowers !== null && (
                <p className="mx-auto mt-2 max-w-md text-xs text-[#64748B]">
                  Note: Your active filters require{" "}
                  <span className="font-semibold text-[#0F172A]">
                    &lt; {filters.maxFollowers.toLocaleString()} followers
                  </span>
                  {filters.minRatio !== null ? ` and > ${filters.minRatio}:1 ratio` : ""}. All posts
                  discovered will still be saved to the library, and if this is a larger account
                  you&apos;ll be able to view them in one click.
                </p>
              )}
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleFindMoreOutliers}
                  disabled={discovering}
                  className="shadow-glow inline-flex h-11 items-center gap-2 rounded-full bg-[#8A12DC] px-7 text-sm font-semibold text-white transition hover:bg-[#6E0DB1] disabled:opacity-60 cursor-pointer"
                >
                  {discovering ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Searching X live...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Find More Outliers
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-5 text-sm font-semibold text-[#0F172A] transition hover:bg-[#F7F7FB] cursor-pointer"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  Adjust Filters
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        /* Visual Post Cards Grid + Bottom Find More CTA */
        <>
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                isSaved={savedPostIds.has(post.id)}
                savedCollectionIds={postCollections[post.id] ?? []}
                collections={collections}
                onToggleSave={handleToggleSave}
                onToggleCollection={handleToggleCollection}
                onCreateCollectionAndAdd={handleCreateCollectionAndAdd}
                onSearchCreator={handleSearchCreator}
              />
            ))}
          </div>

          <div
            data-testid="bottom-find-more-bar"
            className="mt-10 rounded-2xl border border-[#E5E7EB] bg-white px-6 py-6 shadow-card"
          >
            <div className="flex flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
              <div>
                <p className="text-base font-bold text-[#0F172A]">
                  Want more outliers for{" "}
                  {activeMode === "creator" && activeHandle
                    ? `@${activeHandle}`
                    : `"${activeQuery}"`}
                  ?
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Showing {posts.length} matching {posts.length === 1 ? "outlier" : "outliers"}
                  {unfilteredMatchCount > posts.length
                    ? ` (${unfilteredMatchCount} related posts stored in library)`
                    : ""}
                  . Search X live across fresh date windows to uncover more posts not already shown.
                </p>
              </div>
              <button
                type="button"
                data-testid="bottom-find-more-btn"
                onClick={handleFindMoreOutliers}
                disabled={discovering || searchingDb}
                className="shadow-glow inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-[#8A12DC] px-7 text-sm font-semibold text-white transition hover:bg-[#6E0DB1] disabled:opacity-60 cursor-pointer"
              >
                {discovering ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Searching X live...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Find More Outliers
                  </>
                )}
              </button>
            </div>

            {discovering && (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#E9D5FF] bg-[#F3E8FF]/70 px-4 py-2.5 text-xs font-medium text-[#6E0DB1]">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                <span>
                  Running parallel live X searches, excluding already-seen accounts, and verifying
                  exact follower counts (usually 25–45 seconds)...
                </span>
              </div>
            )}

            {discoveryBanner && !discovering && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#DCFCE7] bg-[#DCFCE7]/60 px-4 py-2.5 text-xs font-medium text-[#15803D]">
                <BookmarkCheck className="h-4 w-4 shrink-0" />
                {discoveryBanner.qualifyingNewCount > 0 ? (
                  <span>
                    Added <strong>{discoveryBanner.qualifyingNewCount}</strong> new qualifying{" "}
                    {discoveryBanner.qualifyingNewCount === 1 ? "outlier" : "outliers"} above (
                    {discoveryBanner.newlyStoredCount} genuine new{" "}
                    {discoveryBanner.newlyStoredCount === 1 ? "post" : "posts"} saved to the shared
                    library).
                  </span>
                ) : discoveryBanner.newlyStoredCount > 0 ? (
                  <span>
                    Saved <strong>{discoveryBanner.newlyStoredCount}</strong> new genuine{" "}
                    {discoveryBanner.newlyStoredCount === 1 ? "post" : "posts"} to the library, but
                    none cleared all active filters. Click <strong>Find More Outliers</strong> again
                    to sweep another slice of X, or adjust your filters.
                  </span>
                ) : (
                  <span>
                    Checked X live — no brand-new qualifying posts were found on this pass. Click{" "}
                    <strong>Find More Outliers</strong> again for another time slice or adjust a
                    filter.
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

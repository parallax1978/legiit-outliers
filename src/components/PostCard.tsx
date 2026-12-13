"use client";

import { useEffect, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  ExternalLink,
  Eye,
  FileText,
  FolderPlus,
  Heart,
  MessageCircle,
  Plus,
  Repeat2,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  formatCompactNumber,
  formatPostDate,
  formatRatio,
  type OutlierPost,
  type SavedCollection,
} from "@/lib/types";

const BARE_X_ARTICLE_REGEX = /^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/i\/article\/\d+\/?$/i;

function renderLinkedText(text: string) {
  return text.split(/(https?:\/\/[^\s<>"')]+)/g).map((part, idx) => {
    if (!/^https?:\/\//i.test(part)) return part;
    const cleanHref = part.replace(/[.,!?;:]+$/, "");
    const trailing = part.slice(cleanHref.length);
    return (
      <span key={`${idx}-${cleanHref}`}>
        <a
          href={cleanHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#8A12DC] hover:underline"
        >
          {cleanHref}
        </a>
        {trailing}
      </span>
    );
  });
}

interface PostCardProps {
  post: OutlierPost;
  isSaved: boolean;
  savedCollectionIds: string[];
  collections: SavedCollection[];
  onToggleSave: (post: OutlierPost) => Promise<void>;
  onToggleCollection: (post: OutlierPost, collectionId: string, currentlyIn: boolean) => Promise<void>;
  onCreateCollectionAndAdd: (post: OutlierPost, name: string) => Promise<void>;
  onSearchCreator?: (handle: string) => void;
}

export function PostCard({
  post,
  isSaved,
  savedCollectionIds,
  collections,
  onToggleSave,
  onToggleCollection,
  onCreateCollectionAndAdd,
  onSearchCreator,
}: PostCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [articleModalOpen, setArticleModalOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [brokenMedia, setBrokenMedia] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [creatingCol, setCreatingCol] = useState(false);

  const isBareArticleLink = BARE_X_ARTICLE_REGEX.test(post.post_text.trim());
  const isArticle = post.is_article === true || isBareArticleLink;
  const isLongText = !isBareArticleLink && post.post_text.length > 360;
  const displayedText =
    isLongText && (!expanded || isArticle)
      ? `${post.post_text.slice(0, 360).trimEnd()}…`
      : post.post_text;
  const approxWords = isArticle && !isBareArticleLink
    ? post.post_text.trim().split(/\s+/).filter(Boolean).length
    : 0;

  useEffect(() => {
    if (!articleModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setArticleModalOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [articleModalOpen]);

  const visibleMedia = (post.media_urls ?? []).filter((u) => !brokenMedia[u]);
  const isUnder5k = post.author_followers !== null && post.author_followers < 5000;
  const bookmarksExceedLikes =
    post.bookmarks !== null && post.likes !== null && post.bookmarks > post.likes;
  const initials = (post.author_name || post.author_handle || "X").slice(0, 2).toUpperCase();

  async function handleSaveClick() {
    if (saving) return;
    setSaving(true);
    try {
      await onToggleSave(post);
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCollection(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed || creatingCol) return;
    setCreatingCol(true);
    try {
      await onCreateCollectionAndAdd(post, trimmed);
      setNewColName("");
    } finally {
      setCreatingCol(false);
    }
  }

  return (
    <>
      <article className="group relative flex min-w-0 max-w-full flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-card transition-all hover:border-[#D8B4FE] sm:p-5">
        <div className="min-w-0">
          {/* Creator Header */}
          <div className="flex items-start justify-between gap-2.5 sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
              {post.author_avatar_url && !avatarFailed ? (
                <img
                  src={post.author_avatar_url}
                  alt={post.author_name || `@${post.author_handle}`}
                  className="h-10 w-10 shrink-0 rounded-full border border-[#E5E7EB] object-cover bg-[#F7F7FB]"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <div className="brand-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">
                  {initials}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[14px] font-semibold text-[#0F172A]">
                    {post.author_name || `@${post.author_handle}`}
                  </span>
                  {isArticle && (
                    <span
                      data-testid="x-article-badge"
                      className="inline-flex items-center gap-1 rounded-full bg-[#F3E8FF] px-2 py-0.5 text-[10px] font-semibold text-[#8A12DC]"
                    >
                      <FileText className="h-2.5 w-2.5" />
                      X Article
                    </span>
                  )}
                  {post.is_new && (
                    <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#15803D]">
                      New
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#64748B]">
                  {onSearchCreator ? (
                    <button
                      type="button"
                      onClick={() => onSearchCreator(post.author_handle)}
                      className="max-w-full truncate font-medium text-[#64748B] hover:text-[#8A12DC] cursor-pointer"
                      title={`Search outlier posts from @${post.author_handle}`}
                    >
                      @{post.author_handle}
                    </button>
                  ) : (
                    <span className="max-w-full truncate font-medium">@{post.author_handle}</span>
                  )}
                  <span>·</span>
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      isUnder5k ? "text-[#8A12DC]" : "text-[#475569]"
                    }`}
                  >
                    <Users className="h-3 w-3 shrink-0" />
                    {formatCompactNumber(post.author_followers)} followers
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1">
              {post.outlier_multiple !== null && post.outlier_multiple !== undefined ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-1 text-xs font-bold text-[#15803D]"
                  title={
                    post.creator_median_views
                      ? `${formatRatio(post.outlier_multiple)} creator median (${formatCompactNumber(post.creator_median_views)} median views across last ${post.creator_baseline_count ?? 0} posts)`
                      : "Multiple of creator's median views"
                  }
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  {formatRatio(post.outlier_multiple)} median
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-1 text-xs font-bold text-[#15803D]"
                  title="Views-to-followers ratio"
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  {formatRatio(post.views_to_followers_ratio)}
                </span>
              )}
              <time dateTime={post.posted_at} className="text-[11px] text-[#94A3B8]">
                {formatPostDate(post.posted_at)}
              </time>
            </div>
          </div>

          {/* Post Content */}
          {isBareArticleLink ? (
            <div className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-[#E9D5FF] bg-[#F3E8FF]/40 px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3E8FF] text-[#8A12DC]">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A]">Long-form X Article</p>
                  <p className="truncate text-[11px] text-[#64748B]">
                    Open on X to read the full formatted article.
                  </p>
                </div>
              </div>
              <a
                href={post.x_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#8A12DC] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#6E0DB1]"
              >
                Read on X
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ) : (
            <div className="mt-3.5 text-[14.5px] leading-[1.6] text-[#0F172A] whitespace-pre-line break-words [overflow-wrap:anywhere]">
              {renderLinkedText(displayedText)}
              {isLongText && !isArticle && (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => !prev)}
                  className="ml-1.5 inline text-xs font-semibold text-[#8A12DC] hover:text-[#6E0DB1] cursor-pointer"
                >
                  {expanded ? "Show less" : "Read more"}
                </button>
              )}
              {isArticle && (
                <div className="mt-3">
                  <button
                    type="button"
                    data-testid="read-article-btn"
                    onClick={() => setArticleModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E9D5FF] bg-[#F3E8FF]/60 px-3.5 py-1.5 text-xs font-semibold text-[#8A12DC] transition hover:bg-[#E9D5FF]/80 cursor-pointer"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Read full article
                    {approxWords >= 50 && (
                      <span className="font-medium text-[#6E0DB1]/80">
                        · {approxWords.toLocaleString()} words
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Original Media */}
          {visibleMedia.length > 0 && (
            <div
              className={`mt-3.5 grid gap-2 overflow-hidden rounded-xl ${
                visibleMedia.length === 1 ? "grid-cols-1" : "grid-cols-2"
              }`}
            >
              {visibleMedia.map((url) => (
                <a
                  key={url}
                  href={post.x_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F7F7FB]"
                >
                  <img
                    src={url}
                    alt="Post attachment"
                    className="max-h-72 w-full object-cover transition-transform duration-200 hover:scale-[1.01]"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenMedia((prev) => ({ ...prev, [url]: true }))}
                  />
                </a>
              ))}
            </div>
          )}
        </div>

      {/* Metrics & Actions Footer */}
      <div className="mt-4 pt-1">
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E5E7EB]/80 bg-[#F7F7FB] px-3 py-2.5 sm:grid-cols-5">
          <div className="flex flex-col">
            <span className="flex items-center gap-1 text-[11px] text-[#64748B]">
              <Eye className="h-3 w-3" />
              Views
            </span>
            <span className="mt-0.5 text-[13px] font-bold text-[#0F172A]">
              {formatCompactNumber(post.views)}
            </span>
          </div>

          <div className="flex flex-col">
            <span className="flex items-center gap-1 text-[11px] text-[#64748B]">
              <Bookmark className="h-3 w-3" />
              Bookmarks
            </span>
            <span
              className={`mt-0.5 text-[13px] font-bold ${
                bookmarksExceedLikes ? "text-[#8A12DC]" : "text-[#0F172A]"
              }`}
            >
              {formatCompactNumber(post.bookmarks)}
            </span>
          </div>

          <div className="flex flex-col">
            <span className="flex items-center gap-1 text-[11px] text-[#64748B]">
              <Heart className="h-3 w-3" />
              Likes
            </span>
            <span className="mt-0.5 text-[13px] font-semibold text-[#0F172A]">
              {formatCompactNumber(post.likes)}
            </span>
          </div>

          <div className="flex flex-col">
            <span className="flex items-center gap-1 text-[11px] text-[#64748B]">
              <Repeat2 className="h-3 w-3" />
              Reposts
            </span>
            <span className="mt-0.5 text-[13px] font-medium text-[#475569]">
              {formatCompactNumber(post.reposts)}
            </span>
          </div>

          <div className="flex flex-col">
            <span className="flex items-center gap-1 text-[11px] text-[#64748B]">
              <MessageCircle className="h-3 w-3" />
              Replies
            </span>
            <span className="mt-0.5 text-[13px] font-medium text-[#475569]">
              {formatCompactNumber(post.replies)}
            </span>
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSaveClick}
              disabled={saving}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isSaved
                  ? "bg-[#F3E8FF] text-[#8A12DC] hover:bg-[#E9D5FF]"
                  : "border border-[#E5E7EB] bg-white text-[#0F172A] hover:border-[#8A12DC] hover:text-[#8A12DC]"
              }`}
            >
              {isSaved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
              {isSaved ? "Saved" : "Save"}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:border-[#D1D5DB] hover:text-[#0F172A] cursor-pointer"
              title="Organize into collections"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>
                {savedCollectionIds.length > 0 ? `${savedCollectionIds.length}` : "Collection"}
              </span>
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
                <div className="absolute bottom-full left-0 z-30 mb-2 w-64 rounded-xl border border-[#E5E7EB] bg-white p-3 shadow-pop">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Add to collection
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto">
                    {collections.length === 0 ? (
                      <p className="py-1 text-xs text-[#94A3B8]">No collections yet.</p>
                    ) : (
                      collections.map((col) => {
                        const checked = savedCollectionIds.includes(col.id);
                        return (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => onToggleCollection(post, col.id, checked)}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#0F172A] hover:bg-[#F7F7FB] cursor-pointer"
                          >
                            <span className="truncate">{col.name}</span>
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? "border-[#8A12DC] bg-[#8A12DC] text-white"
                                  : "border-[#D1D5DB] bg-white"
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                  <form
                    onSubmit={handleCreateCollection}
                    className="mt-2.5 flex items-center gap-1.5 border-t border-[#E5E7EB] pt-2.5"
                  >
                    <input
                      type="text"
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      placeholder="New collection..."
                      maxLength={80}
                      className="min-w-0 flex-1 rounded-lg border border-[#E5E7EB] px-2.5 py-1 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#8A12DC] focus:outline-none focus:ring-2 focus:ring-[#E9D5FF]"
                    />
                    <button
                      type="submit"
                      disabled={creatingCol || !newColName.trim()}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#8A12DC] text-white hover:bg-[#6E0DB1] disabled:opacity-40 cursor-pointer"
                      title="Create collection and add post"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>

          <a
            href={post.x_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#64748B] transition-colors hover:text-[#8A12DC]"
          >
            {isArticle ? "Read on X" : "View on X"}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </article>

      {/* X Article Reader Modal */}
      {articleModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`X Article by @${post.author_handle}`}
          data-testid="x-article-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-[2px]"
          onClick={() => setArticleModalOpen(false)}
        >
          <div
            className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-pop"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                {post.author_avatar_url && !avatarFailed ? (
                  <img
                    src={post.author_avatar_url}
                    alt={post.author_name || `@${post.author_handle}`}
                    className="h-10 w-10 shrink-0 rounded-full border border-[#E5E7EB] object-cover bg-[#F7F7FB]"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="brand-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-[#0F172A]">
                      {post.author_name || `@${post.author_handle}`}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F3E8FF] px-2 py-0.5 text-[10px] font-semibold text-[#8A12DC]">
                      <FileText className="h-2.5 w-2.5" />
                      X Article
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                      <TrendingUp className="h-3 w-3" />
                      {post.outlier_multiple !== null && post.outlier_multiple !== undefined
                        ? `${formatRatio(post.outlier_multiple)} median`
                        : formatRatio(post.views_to_followers_ratio)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#64748B]">
                    <span>@{post.author_handle}</span>
                    <span>·</span>
                    <span>{formatCompactNumber(post.author_followers)} followers</span>
                    <span>·</span>
                    <time dateTime={post.posted_at}>{formatPostDate(post.posted_at)}</time>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setArticleModalOpen(false)}
                className="rounded-full p-1.5 text-[#64748B] transition hover:bg-[#F7F7FB] hover:text-[#0F172A] cursor-pointer"
                aria-label="Close article"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Scrollable Article Body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              <div className="text-[15px] leading-[1.75] text-[#0F172A] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                {renderLinkedText(post.post_text)}
              </div>

              {visibleMedia.length > 0 && (
                <div className="mt-5 grid gap-3">
                  {visibleMedia.map((url) => (
                    <a
                      key={url}
                      href={post.x_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F7F7FB]"
                    >
                      <img
                        src={url}
                        alt="Article attachment"
                        className="max-h-96 w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] bg-[#F7F7FB] px-5 py-3.5 sm:px-6">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  <Eye className="h-3.5 w-3.5" />
                  <strong className="text-[#0F172A]">{formatCompactNumber(post.views)}</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Bookmark className="h-3.5 w-3.5" />
                  <strong className={bookmarksExceedLikes ? "text-[#8A12DC]" : "text-[#0F172A]"}>
                    {formatCompactNumber(post.bookmarks)}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Heart className="h-3.5 w-3.5" />
                  <strong className="text-[#0F172A]">{formatCompactNumber(post.likes)}</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Repeat2 className="h-3.5 w-3.5" />
                  <span>{formatCompactNumber(post.reposts)}</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveClick}
                  disabled={saving}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition cursor-pointer ${
                    isSaved
                      ? "bg-[#F3E8FF] text-[#8A12DC] hover:bg-[#E9D5FF]"
                      : "border border-[#E5E7EB] bg-white text-[#0F172A] hover:border-[#8A12DC] hover:text-[#8A12DC]"
                  }`}
                >
                  {isSaved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                  {isSaved ? "Saved" : "Save"}
                </button>
                <a
                  href={post.x_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shadow-glow inline-flex h-9 items-center gap-1.5 rounded-full bg-[#8A12DC] px-4 text-xs font-semibold text-white transition hover:bg-[#6E0DB1]"
                >
                  Read on X
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

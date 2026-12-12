import Link from "next/link";
import {
  Bookmark,
  Check,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  Heart,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { HeroSearchForm } from "@/components/HeroSearchForm";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  formatCompactNumber,
  formatPostDate,
  formatRatio,
  type OutlierPost,
} from "@/lib/types";

export const dynamic = "force-dynamic";

async function getLiveSampleOutliers(): Promise<OutlierPost[]> {
  try {
    const admin = createAdminClient();
    const cutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const { data } = await admin
      .from("outliers_posts")
      .select(
        "id, x_post_id, x_url, author_handle, author_name, author_avatar_url, author_followers, post_text, media_urls, posted_at, views, likes, bookmarks, replies, reposts, views_to_followers_ratio, discovered_at",
      )
      .not("author_followers", "is", null)
      .lt("author_followers", 10000)
      .not("views", "is", null)
      .gt("views", 10000)
      .not("views_to_followers_ratio", "is", null)
      .gt("views_to_followers_ratio", 20)
      .gte("posted_at", cutoff)
      .order("views_to_followers_ratio", { ascending: false })
      .limit(12);

    const qualifying = (data ?? [])
      .filter((row) => row.bookmarks !== null && row.likes !== null && row.bookmarks > row.likes)
      .slice(0, 3)
      .map((row) => ({
        ...row,
        media_urls: Array.isArray(row.media_urls) ? (row.media_urls as string[]) : [],
      }));

    return qualifying;
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const [supabase, samplePosts] = await Promise.all([createClient(), getLiveSampleOutliers()]);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isSignedIn = Boolean(user);
  const featured = samplePosts[0] ?? null;

  const faqs = [
    {
      q: "What makes a post an outlier?",
      a: "By default, an outlier is an X post from a creator with fewer than 10,000 followers (prioritizing accounts under 5,000) that earned over 10,000 views, achieved a views-to-followers ratio above 20:1, generated more bookmarks than likes, and was published in the last 90 days. You can adjust every one of those filters.",
    },
    {
      q: "Is Legiit Outliers really free?",
      a: "Yes. Access is free with a quick passwordless account. Enter your email, click the sign-in link we send you, and start searching immediately — no credit card required.",
    },
    {
      q: "Which social platforms are supported?",
      a: "Legiit Outliers focuses exclusively on X (formerly Twitter) right now, pulling real views, bookmarks, likes, replies, reposts, and creator follower counts.",
    },
    {
      q: "How does searching work?",
      a: "Every search checks the shared library of discovered posts first using semantic search — so searching SEO also surfaces posts about backlinks, Google rankings, and technical audits. Whenever you want fresh posts from X, click Find More Outliers.",
    },
    {
      q: "Can I search for a specific creator?",
      a: "Yes. Type any X username like @handle into the search box to find qualifying outlier posts from that account using the same filters.",
    },
    {
      q: "Are my saved posts and searches private?",
      a: "Yes. Discovered posts are shared to make the search library stronger for everyone, while your saved posts, custom collections, and saved searches are completely private to your account.",
    },
  ];

  return (
    <div className="min-h-screen overflow-x-clip bg-white text-[#0F172A]">
      {/* Sticky Top Header (matching legiitkeywords.com 53px bar) */}
      <header className="sticky top-0 z-30 h-[53px] border-b border-[#E5E7EB] bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <BrandLogo href="/" />
          <nav className="flex items-center gap-4 sm:gap-6">
            <a
              href="#how"
              className="hidden text-sm text-[#64748B] transition-colors hover:text-[#0F172A] sm:inline"
            >
              How It Works
            </a>
            <a
              href="#criteria"
              className="hidden text-sm text-[#64748B] transition-colors hover:text-[#0F172A] sm:inline"
            >
              What Qualifies
            </a>
            <a
              href="#faq"
              className="hidden text-sm text-[#64748B] transition-colors hover:text-[#0F172A] sm:inline"
            >
              FAQ
            </a>
            {isSignedIn ? (
              <Link
                href="/search"
                className="shadow-glow inline-flex items-center rounded-full bg-[#8A12DC] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#6E0DB1]"
              >
                Open Search
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-sm text-[#64748B] transition-colors hover:text-[#0F172A]"
                >
                  Sign In
                </Link>
                <Link
                  href="/login"
                  className="shadow-glow inline-flex items-center rounded-full bg-[#8A12DC] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#6E0DB1]"
                >
                  Start Free
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Dark Plum Hero Section (matching legiitkeywords.com .hero-dark) */}
      <section className="hero-dark relative overflow-hidden py-16 text-white sm:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.08fr_1fr]">
          <div className="min-w-0">
            <p className="eyebrow text-[#E9D5FF]">OUTLIER DISCOVERY FOR X</p>
            <h1 className="mt-4 text-4xl font-bold leading-[1.1] tracking-tight text-white sm:text-5xl">
              Find the X posts that
              <br />
              broke out,
              <br />
              <span className="text-gradient">in any niche.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-white/75 sm:text-lg sm:leading-8">
              Type a keyword, topic, or creator username. See real posts from smaller accounts
              that outperformed their follower count by 20x or more — with real views, bookmarks,
              likes, and direct links to X.
            </p>

            <HeroSearchForm isSignedIn={isSignedIn} />

            <p className="mt-3 text-xs text-white/55">
              Free access with email sign-in. No password or credit card needed.
            </p>
          </div>

          {/* Right Floating Preview Card */}
          <div className="relative min-w-0">
            <div className="shadow-pop relative min-w-0 rounded-2xl bg-white p-5 text-[#0F172A] sm:p-6">
              {/* Top-right floating proof pill */}
              <div className="shadow-pop absolute -top-4 right-2 flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 sm:right-4 sm:px-3.5 sm:py-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#15803D]">
                  <TrendingUp className="h-3.5 w-3.5" />
                </span>
                <div>
                  <div className="text-[11px] font-bold leading-tight text-[#0F172A]">
                    {featured ? `${formatRatio(featured.views_to_followers_ratio)} breakout` : "20:1+ Breakout Filter"}
                  </div>
                  <div className="text-[10px] leading-tight text-[#64748B]">
                    {featured ? "Verified live X post" : "Real metrics · Never invented"}
                  </div>
                </div>
              </div>

              {featured ? (
                <div className="min-w-0">
                  <p className="eyebrow text-[#8A12DC]">LIVE OUTLIER FROM THE LIBRARY</p>
                  <div className="mt-3 flex items-center justify-between gap-2.5 sm:gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      {featured.author_avatar_url ? (
                        <img
                          src={featured.author_avatar_url}
                          alt={`@${featured.author_handle}`}
                          className="h-9 w-9 shrink-0 rounded-full border border-[#E5E7EB] object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="brand-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">
                          {(featured.author_name || featured.author_handle).slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-[#0F172A]">
                          {featured.author_name || `@${featured.author_handle}`}
                        </div>
                        <div className="truncate text-xs text-[#64748B]">
                          @{featured.author_handle} ·{" "}
                          <span className="font-semibold text-[#8A12DC]">
                            {formatCompactNumber(featured.author_followers)} followers
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#DCFCE7] px-2.5 py-1 text-xs font-bold text-[#15803D]">
                      {formatRatio(featured.views_to_followers_ratio)}
                    </span>
                  </div>

                  <p className="mt-3.5 line-clamp-4 text-sm leading-relaxed text-[#0F172A] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                    {featured.post_text}
                  </p>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F7FB] p-3">
                    <div>
                      <div className="text-[11px] text-[#64748B]">Views</div>
                      <div className="text-sm font-bold text-[#0F172A]">
                        {formatCompactNumber(featured.views)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#64748B]">Bookmarks</div>
                      <div className="text-sm font-bold text-[#8A12DC]">
                        {formatCompactNumber(featured.bookmarks)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#64748B]">Likes</div>
                      <div className="text-sm font-semibold text-[#0F172A]">
                        {formatCompactNumber(featured.likes)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-xs text-[#94A3B8]">{formatPostDate(featured.posted_at)}</span>
                    <a
                      href={featured.x_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-[#8A12DC] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#6E0DB1]"
                    >
                      View on X
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="eyebrow text-[#8A12DC]">DEFAULT OUTLIER STANDARD</p>
                  <h2 className="mt-1.5 text-base font-bold text-[#0F172A]">
                    Every post must clear all 5 thresholds
                  </h2>
                  <div className="mt-4 space-y-2.5">
                    {[
                      { label: "Creator audience", value: "< 10,000 followers", note: "Under 5K prioritized" },
                      { label: "Minimum reach", value: "10,000+ views", note: "Proven traction" },
                      { label: "Breakout multiplier", value: "20:1+ ratio", note: "Views ÷ followers" },
                      { label: "Save signal", value: "Bookmarks > Likes", note: "High utility content" },
                      { label: "Freshness window", value: "Last 90 days", note: "What works right now" },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-[#F7F7FB] px-3.5 py-2.5"
                      >
                        <div>
                          <div className="text-xs font-semibold text-[#0F172A]">{row.label}</div>
                          <div className="text-[11px] text-[#64748B]">{row.note}</div>
                        </div>
                        <span className="rounded-full bg-[#F3E8FF] px-2.5 py-0.5 text-xs font-bold text-[#8A12DC]">
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex justify-end">
                    <Link
                      href={isSignedIn ? "/search" : "/login"}
                      className="inline-flex items-center gap-1 rounded-full bg-[#8A12DC] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6E0DB1]"
                    >
                      Try a Live Search
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Trust Bar (exact match to legiitkeywords.com) */}
      <section className="border-b border-[#E5E7EB] bg-white py-5">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-xs font-medium text-[#475569] sm:text-[13px]">
            {[
              "Real X metrics — views, bookmarks & likes",
              "Small accounts outperforming 20:1+",
              "Semantic search by topic or @creator",
              "Free to use — no credit card required",
            ].map((item) => (
              <span key={item} className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#8A12DC]" />
                {item}
              </span>
            ))}
          </div>
          <p className="mt-2 text-center text-xs text-[#94A3B8]">From the team behind Legiit</p>
        </div>
      </section>

      {/* Real Discovered Outliers Showcase (only shown when genuine qualifying posts exist in DB) */}
      {samplePosts.length > 0 && (
        <section className="bg-white py-16">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <p className="eyebrow text-[#8A12DC]">REAL OUTLIERS FOUND ON X</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0F172A]">
              Actual posts from the shared library
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-[#64748B]">
              Every post below was discovered live on X and met all five default outlier criteria —
              with zero fabricated metrics.
            </p>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {samplePosts.map((post) => (
                <div
                  key={post.id}
                  className="flex min-w-0 flex-col justify-between rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-card"
                >
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-[#0F172A]">
                          {post.author_name || `@${post.author_handle}`}
                        </div>
                        <div className="truncate text-xs text-[#64748B]">
                          @{post.author_handle} · {formatCompactNumber(post.author_followers)} followers
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-bold text-[#15803D]">
                        {formatRatio(post.views_to_followers_ratio)}
                      </span>
                    </div>
                    <p className="mt-3 line-clamp-5 text-sm leading-relaxed text-[#0F172A] whitespace-pre-line break-words [overflow-wrap:anywhere]">
                      {post.post_text}
                    </p>
                  </div>

                  <div className="mt-4 border-t border-[#E5E7EB] pt-3">
                    <div className="flex items-center justify-between text-xs text-[#64748B]">
                      <span>{formatCompactNumber(post.views)} views</span>
                      <span className="font-semibold text-[#8A12DC]">
                        {formatCompactNumber(post.bookmarks)} bookmarks
                      </span>
                      <span>{formatCompactNumber(post.likes)} likes</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 text-center">
              <Link
                href={isSignedIn ? "/search" : "/login"}
                className="shadow-glow inline-flex items-center gap-1.5 rounded-full bg-[#8A12DC] px-7 py-3 text-sm font-semibold text-white transition hover:bg-[#6E0DB1]"
              >
                Explore All Outliers Free
                <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Comparison / Why It Matters (matching legiitkeywords.com bg-[#F7F7FB]) */}
      <section className="border-t border-[#E5E7EB] bg-[#F7F7FB] py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <p className="eyebrow text-[#8A12DC]">WHY IT MATTERS</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0F172A]">
            Study the idea, not the creator&apos;s follower count
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-[#64748B]">
            Big accounts can post almost anything and get views. When a small account breaks out
            20x above its audience size with more bookmarks than likes, the post itself is doing the
            heavy lifting.
          </p>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
              <h3 className="text-sm font-bold text-[#64748B]">Scrolling X manually</h3>
              <ul className="mt-4 space-y-3 text-sm text-[#64748B]">
                {[
                  "Feeds reward giant accounts with 100K+ followers",
                  "No way to filter by views-to-followers ratio",
                  "No way to find posts with more bookmarks than likes",
                  "Hours lost clicking profiles to verify audience size",
                  "Great formats disappear down your timeline forever",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <X className="mt-0.5 h-4 w-4 shrink-0 text-[#94A3B8]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-[#8A12DC]/25 bg-white p-6 shadow-card">
              <h3 className="text-sm font-bold text-[#8A12DC]">Legiit Outliers gives you</h3>
              <ul className="mt-4 space-y-3 text-sm text-[#0F172A]">
                {[
                  "Breakout posts from smaller creators (<10K followers, under 5K prioritized)",
                  "Instant filtering by views, ratio, bookmarks vs likes, and recency",
                  "Semantic search that understands related sub-topics in your niche",
                  "Real, transparent metrics linked directly to the original X post",
                  "Private collections and saved searches to build your swipe file",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-10 grid gap-6 border-t border-[#E5E7EB] pt-8 sm:grid-cols-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Real metrics only</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                Every post shows actual views, likes, bookmarks, replies, reposts, and follower
                counts. If a required metric isn&apos;t available, the post isn&apos;t shown.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">No filler or black boxes</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                No proprietary scores or vague commentary. Just the actual posts that outperformed
                and the exact numbers behind them so you can judge for yourself.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Shared growing library</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                Every search checks the shared library instantly first, and grows smarter whenever
                users discover new outliers on X.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works (matching legiitkeywords.com 3 numbered purple-circle cards) */}
      <section id="how" className="border-y border-[#E5E7EB] bg-white py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <p className="eyebrow text-[#8A12DC]">HOW IT WORKS</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0F172A]">
            Three steps, as simple as Google
          </h2>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              {
                num: "1",
                title: "Search any topic or @creator",
                body: "Enter a keyword like SEO, fitness, real estate, artificial intelligence, or an X username. Semantic search matches meaning, not just exact words.",
                foot: "Instant library search",
              },
              {
                num: "2",
                title: "Adjust your outlier filters",
                body: "Start with our default breakout thresholds — under 10K followers, 10K+ views, 20:1+ ratio, more bookmarks than likes — or dial in your own criteria.",
                foot: "Full filter control",
              },
              {
                num: "3",
                title: "Discover more & save winners",
                body: "Want fresh posts? Click Find More Outliers to search X live for brand-new breakout posts, then organize your favorites into private collections.",
                foot: "Zero duplicate noise",
              },
            ].map((step) => (
              <div
                key={step.num}
                className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#F7F7FB] p-6"
              >
                <div>
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#8A12DC] text-xs font-bold text-white">
                      {step.num}
                    </span>
                    <h3 className="text-base font-bold text-[#0F172A]">{step.title}</h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#64748B]">{step.body}</p>
                </div>
                <p className="mt-4 text-xs font-semibold text-[#8A12DC]">{step.foot}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 text-center">
            <Link
              href={isSignedIn ? "/search" : "/login"}
              className="shadow-glow inline-flex items-center gap-1.5 rounded-full bg-[#8A12DC] px-8 py-3.5 text-sm font-semibold text-white transition hover:bg-[#6E0DB1]"
            >
              {isSignedIn ? "Go to Search" : "Start Searching Free"}
              <ChevronRight className="h-4 w-4" />
            </Link>
            <p className="mt-2.5 text-xs text-[#94A3B8]">
              Free account. Magic-link sign-in takes seconds.
            </p>
          </div>
        </div>
      </section>

      {/* Default Outlier Criteria Section */}
      <section id="criteria" className="bg-[#F7F7FB] py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <p className="eyebrow text-[#8A12DC]">WHAT QUALIFIES</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0F172A]">
            Transparent criteria you control
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-[#64748B]">
            Every default filter is designed to surface genuinely remarkable content from smaller
            accounts — and every threshold can be customized per search.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { icon: Users, metric: "< 10K Followers", desc: "Smaller creators, prioritizing accounts under 5,000 followers." },
              { icon: Eye, metric: "10K+ Views", desc: "Meaningful organic reach, never tiny fluke impressions." },
              { icon: TrendingUp, metric: "20:1+ Ratio", desc: "Views at least 20x higher than the creator's follower count." },
              { icon: Bookmark, metric: "Bookmarks > Likes", desc: "People saved it for later — the strongest utility signal on X." },
              { icon: Clock, metric: "Last 90 Days", desc: "Fresh formats working in today's feed, not outdated hits." },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.metric}
                  className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-card"
                >
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#F3E8FF] text-[#8A12DC]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[#0F172A]">{item.metric}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ (exact legiitkeywords.com single rounded white container with 2-col Q&A rows) */}
      <section id="faq" className="border-t border-[#E5E7EB] bg-white py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <p className="eyebrow text-[#8A12DC]">FAQ</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0F172A]">
            Common questions
          </h2>

          <div className="mt-8 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-card">
            {faqs.map((item, index) => (
              <div
                key={item.q}
                className={`grid gap-3 p-6 md:grid-cols-[0.9fr_1.5fr] md:gap-8 ${
                  index < faqs.length - 1 ? "border-b border-[#E5E7EB]" : ""
                }`}
              >
                <h3 className="text-sm font-bold text-[#0F172A]">{item.q}</h3>
                <p className="text-sm leading-relaxed text-[#64748B]">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final Dark Plum CTA Band (matching legiitkeywords.com) */}
      <section className="hero-dark py-20 text-center text-white">
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Find your next winning post idea today
          </h2>
          <p className="mt-3 text-base text-white/75">
            Search any niche or creator on X and see the exact posts outperforming by 20x or more.
          </p>
          <div className="mt-8">
            <Link
              href={isSignedIn ? "/search" : "/login"}
              className="shadow-glow inline-flex items-center gap-1.5 rounded-full bg-[#8A12DC] px-8 py-3.5 text-sm font-semibold text-white transition hover:bg-[#6E0DB1]"
            >
              {isSignedIn ? "Open Search" : "Create Your Free Account"}
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
          <p className="mt-3 text-xs text-white/55">
            Free access. No password needed — just click the link in your inbox.
          </p>
          {!isSignedIn && (
            <p className="mt-4 text-xs text-white/70">
              Already have an account?{" "}
              <Link href="/login" className="underline hover:text-white">
                Sign In
              </Link>
            </p>
          )}
        </div>
      </section>

      {/* Compact Sister-Product Footer (matching legiitkeywords.com) */}
      <footer className="border-t border-[#E5E7EB] bg-white py-10">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-4 border-b border-[#E5E7EB] pb-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-sm">
              <BrandLogo href="/" size="sm" />
              <span className="text-xs text-[#94A3B8]">· A Legiit product</span>
            </div>
            <div className="flex flex-wrap items-center gap-5 text-xs text-[#64748B]">
              <a href="#how" className="hover:text-[#0F172A]">
                How It Works
              </a>
              <a href="#criteria" className="hover:text-[#0F172A]">
                What Qualifies
              </a>
              <a href="#faq" className="hover:text-[#0F172A]">
                FAQ
              </a>
              <Link href={isSignedIn ? "/search" : "/login"} className="hover:text-[#0F172A]">
                {isSignedIn ? "Search" : "Sign In"}
              </Link>
            </div>
          </div>

          <div className="mt-5 flex flex-col items-start justify-between gap-2 text-xs text-[#94A3B8] sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} Superstar SEO LLC. All rights reserved.</p>
            <p className="inline-flex items-center gap-1">
              <Heart className="h-3 w-3 text-[#8A12DC]" /> Built for the Legiit ecosystem
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

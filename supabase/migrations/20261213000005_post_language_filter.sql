-- Add post_language column to outliers_posts and language filtering to search_outliers_posts.

ALTER TABLE public.outliers_posts
  ADD COLUMN IF NOT EXISTS post_language TEXT;

CREATE INDEX IF NOT EXISTS idx_outliers_posts_language
  ON public.outliers_posts (post_language);

DROP FUNCTION IF EXISTS public.search_outliers_posts(
  VECTOR(384), TEXT, TEXT, INTEGER, INTEGER, DOUBLE PRECISION, BOOLEAN, INTEGER, DOUBLE PRECISION, TEXT, INTEGER, DOUBLE PRECISION, INTEGER
);

CREATE OR REPLACE FUNCTION public.search_outliers_posts(
  p_query_embedding VECTOR(384) DEFAULT NULL,
  p_query_text TEXT DEFAULT NULL,
  p_creator_handle TEXT DEFAULT NULL,
  p_max_followers INTEGER DEFAULT 10000,
  p_min_views INTEGER DEFAULT 10000,
  p_min_ratio DOUBLE PRECISION DEFAULT 20.0,
  p_require_bookmarks_gt_likes BOOLEAN DEFAULT true,
  p_max_age_days INTEGER DEFAULT 90,
  p_min_similarity DOUBLE PRECISION DEFAULT 0.81,
  p_sort_by TEXT DEFAULT 'ratio',
  p_limit INTEGER DEFAULT 100,
  p_min_creator_multiple DOUBLE PRECISION DEFAULT NULL,
  p_baseline_posts INTEGER DEFAULT 50,
  p_languages TEXT[] DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  x_post_id TEXT,
  x_url TEXT,
  author_handle TEXT,
  author_name TEXT,
  author_avatar_url TEXT,
  author_followers INTEGER,
  post_text TEXT,
  post_language TEXT,
  media_urls JSONB,
  posted_at TIMESTAMPTZ,
  views INTEGER,
  likes INTEGER,
  bookmarks INTEGER,
  replies INTEGER,
  reposts INTEGER,
  views_to_followers_ratio DOUBLE PRECISION,
  discovered_at TIMESTAMPTZ,
  similarity DOUBLE PRECISION,
  creator_median_views DOUBLE PRECISION,
  creator_baseline_count INTEGER,
  outlier_multiple DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  WITH creator_recent AS (
    SELECT p.views
    FROM public.outliers_posts p
    WHERE p_creator_handle IS NOT NULL
      AND lower(p.author_handle) = lower(p_creator_handle)
      AND p.views IS NOT NULL
    ORDER BY p.posted_at DESC, p.x_post_id DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_baseline_posts, 50), 200))
  ),
  creator_baseline AS (
    SELECT
      percentile_cont(0.5) WITHIN GROUP (ORDER BY views)::double precision AS median_views,
      count(*)::integer AS sample_count
    FROM creator_recent
  ),
  scored AS (
    SELECT
      p.id,
      p.x_post_id,
      p.x_url,
      p.author_handle,
      p.author_name,
      p.author_avatar_url,
      p.author_followers,
      p.post_text,
      p.post_language,
      p.media_urls,
      p.posted_at,
      p.views,
      p.likes,
      p.bookmarks,
      p.replies,
      p.reposts,
      p.views_to_followers_ratio,
      p.discovered_at,
      CASE
        WHEN p_creator_handle IS NOT NULL THEN 1.0::double precision
        WHEN p_query_embedding IS NOT NULL AND p.embedding IS NOT NULL
          THEN (1.0 - (p.embedding <=> p_query_embedding))::double precision
        ELSE 0.0::double precision
      END AS similarity,
      CASE
        WHEN p_creator_handle IS NOT NULL THEN cb.median_views
        ELSE NULL::double precision
      END AS creator_median_views,
      CASE
        WHEN p_creator_handle IS NOT NULL THEN cb.sample_count
        ELSE NULL::integer
      END AS creator_baseline_count,
      CASE
        WHEN p_creator_handle IS NOT NULL
          AND p.views IS NOT NULL
          AND cb.median_views IS NOT NULL
          AND cb.median_views > 0
        THEN (p.views::double precision / cb.median_views)
        ELSE NULL::double precision
      END AS outlier_multiple
    FROM public.outliers_posts p
    CROSS JOIN creator_baseline cb
    WHERE
      (p_max_followers IS NULL OR (p.author_followers IS NOT NULL AND p.author_followers < p_max_followers))
      AND (p_min_views IS NULL OR (p.views IS NOT NULL AND p.views > p_min_views))
      AND (p_min_ratio IS NULL OR (p.views_to_followers_ratio IS NOT NULL AND p.views_to_followers_ratio > p_min_ratio))
      AND (
        NOT p_require_bookmarks_gt_likes
        OR (p.bookmarks IS NOT NULL AND p.likes IS NOT NULL AND p.bookmarks > p.likes)
      )
      AND (
        p_max_age_days IS NULL
        OR p.posted_at >= (now() - make_interval(days => p_max_age_days))
      )
      AND (
        p_languages IS NULL
        OR cardinality(p_languages) = 0
        OR lower(COALESCE(p.post_language, '')) = ANY(p_languages)
      )
      AND (
        p_min_creator_multiple IS NULL
        OR p_creator_handle IS NULL
        OR (
          p.views IS NOT NULL
          AND cb.median_views IS NOT NULL
          AND cb.median_views > 0
          AND (p.views::double precision / cb.median_views) >= p_min_creator_multiple
        )
      )
      AND (
        (p_creator_handle IS NOT NULL AND lower(p.author_handle) = lower(p_creator_handle))
        OR (
          p_creator_handle IS NULL
          AND p_query_embedding IS NOT NULL
          AND p.embedding IS NOT NULL
          AND (1.0 - (p.embedding <=> p_query_embedding)) >= p_min_similarity
        )
        OR (
          p_creator_handle IS NULL
          AND p_query_embedding IS NULL
          AND (p_query_text IS NULL OR trim(p_query_text) = '')
        )
      )
  )
  SELECT *
  FROM scored
  ORDER BY
    CASE WHEN p_sort_by = 'multiple' THEN outlier_multiple END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'ratio' THEN views_to_followers_ratio END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'best' THEN
      CASE WHEN author_followers IS NOT NULL AND author_followers < 5000 THEN 1 ELSE 0 END
    END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'best' THEN views_to_followers_ratio END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'views' THEN views END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'bookmarks' THEN bookmarks END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'newest' THEN extract(epoch FROM posted_at) END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'followers_asc' THEN author_followers END ASC NULLS LAST,
    outlier_multiple DESC NULLS LAST,
    views_to_followers_ratio DESC NULLS LAST,
    views DESC NULLS LAST
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 200));
$$;

GRANT EXECUTE ON FUNCTION public.search_outliers_posts(
  VECTOR(384), TEXT, TEXT, INTEGER, INTEGER, DOUBLE PRECISION, BOOLEAN, INTEGER, DOUBLE PRECISION, TEXT, INTEGER, DOUBLE PRECISION, INTEGER, TEXT[]
) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

-- Update search_outliers_posts so 'best' sort prioritizes under-5K creators
-- and highest views-to-followers ratio (strongest outliers first) once posts
-- pass the semantic relevance threshold.

CREATE OR REPLACE FUNCTION public.search_outliers_posts(
  p_query_embedding VECTOR(384) DEFAULT NULL,
  p_query_text TEXT DEFAULT NULL,
  p_creator_handle TEXT DEFAULT NULL,
  p_max_followers INTEGER DEFAULT 10000,
  p_min_views INTEGER DEFAULT 10000,
  p_min_ratio DOUBLE PRECISION DEFAULT 20.0,
  p_require_bookmarks_gt_likes BOOLEAN DEFAULT true,
  p_max_age_days INTEGER DEFAULT 90,
  p_min_similarity DOUBLE PRECISION DEFAULT 0.795,
  p_sort_by TEXT DEFAULT 'best',
  p_limit INTEGER DEFAULT 60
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
  media_urls JSONB,
  posted_at TIMESTAMPTZ,
  views INTEGER,
  likes INTEGER,
  bookmarks INTEGER,
  replies INTEGER,
  reposts INTEGER,
  views_to_followers_ratio DOUBLE PRECISION,
  discovered_at TIMESTAMPTZ,
  similarity DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  WITH scored AS (
    SELECT
      p.id,
      p.x_post_id,
      p.x_url,
      p.author_handle,
      p.author_name,
      p.author_avatar_url,
      p.author_followers,
      p.post_text,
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
      END AS similarity
    FROM public.outliers_posts p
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
    CASE WHEN p_sort_by = 'best' THEN
      CASE WHEN author_followers IS NOT NULL AND author_followers < 5000 THEN 1 ELSE 0 END
    END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'best' THEN views_to_followers_ratio END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'best' THEN bookmarks END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'best' THEN views END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'ratio' THEN views_to_followers_ratio END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'views' THEN views END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'bookmarks' THEN bookmarks END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'newest' THEN extract(epoch FROM posted_at) END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'followers_asc' THEN author_followers END ASC NULLS LAST,
    views_to_followers_ratio DESC NULLS LAST,
    views DESC NULLS LAST
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 60), 200));
$$;

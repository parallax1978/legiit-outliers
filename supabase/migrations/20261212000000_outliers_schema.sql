-- Legiit Outliers clean database schema
-- Created alongside existing Supabase project tables without modifying or deleting any existing data.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Shared X creator profile cache
CREATE TABLE IF NOT EXISTS public.outliers_creators (
  handle TEXT PRIMARY KEY,
  display_name TEXT,
  avatar_url TEXT,
  followers_count INTEGER NOT NULL CHECK (followers_count >= 0),
  bio TEXT,
  verified BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Shared discovered X posts library
CREATE TABLE IF NOT EXISTS public.outliers_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  x_post_id TEXT NOT NULL UNIQUE,
  x_url TEXT NOT NULL,
  author_handle TEXT NOT NULL,
  author_name TEXT,
  author_avatar_url TEXT,
  author_followers INTEGER CHECK (author_followers IS NULL OR author_followers >= 0),
  post_text TEXT NOT NULL,
  media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  posted_at TIMESTAMPTZ NOT NULL,
  views INTEGER CHECK (views IS NULL OR views >= 0),
  likes INTEGER CHECK (likes IS NULL OR likes >= 0),
  bookmarks INTEGER CHECK (bookmarks IS NULL OR bookmarks >= 0),
  replies INTEGER CHECK (replies IS NULL OR replies >= 0),
  reposts INTEGER CHECK (reposts IS NULL OR reposts >= 0),
  views_to_followers_ratio DOUBLE PRECISION GENERATED ALWAYS AS (
    CASE
      WHEN views IS NOT NULL AND author_followers IS NOT NULL AND author_followers > 0
      THEN views::double precision / author_followers::double precision
      ELSE NULL
    END
  ) STORED,
  embedding VECTOR(384),
  fts TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(post_text, '') || ' ' || coalesce(author_handle, '') || ' ' || coalesce(author_name, ''))
  ) STORED,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metrics_updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outliers_posts_embedding
  ON public.outliers_posts USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_outliers_posts_fts
  ON public.outliers_posts USING gin (fts);

CREATE INDEX IF NOT EXISTS idx_outliers_posts_author_handle
  ON public.outliers_posts (lower(author_handle));

CREATE INDEX IF NOT EXISTS idx_outliers_posts_posted_at
  ON public.outliers_posts (posted_at DESC);

CREATE INDEX IF NOT EXISTS idx_outliers_posts_ratio
  ON public.outliers_posts (views_to_followers_ratio DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_outliers_posts_metrics
  ON public.outliers_posts (author_followers, views, bookmarks, likes);

-- 3. Private user collections
CREATE TABLE IF NOT EXISTS public.outliers_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_outliers_collections_user
  ON public.outliers_collections (user_id, created_at DESC);

-- 4. Private user saved posts
CREATE TABLE IF NOT EXISTS public.outliers_saved_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES public.outliers_posts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_outliers_saved_posts_user
  ON public.outliers_saved_posts (user_id, created_at DESC);

-- 5. Private mapping of saved posts to collections (many-to-many per user)
CREATE TABLE IF NOT EXISTS public.outliers_collection_posts (
  collection_id UUID NOT NULL REFERENCES public.outliers_collections(id) ON DELETE CASCADE,
  saved_post_id UUID NOT NULL REFERENCES public.outliers_saved_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, saved_post_id)
);

CREATE INDEX IF NOT EXISTS idx_outliers_collection_posts_user
  ON public.outliers_collection_posts (user_id, collection_id);

-- 6. Private user saved searches
CREATE TABLE IF NOT EXISTS public.outliers_saved_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  query TEXT NOT NULL CHECK (char_length(trim(query)) BETWEEN 1 AND 200),
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outliers_saved_searches_user
  ON public.outliers_saved_searches (user_id, created_at DESC);

-- Enable Row Level Security on every table
ALTER TABLE public.outliers_creators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outliers_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outliers_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outliers_saved_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outliers_collection_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outliers_saved_searches ENABLE ROW LEVEL SECURITY;

-- Shared read-only policies for authenticated users on shared discovery tables
DROP POLICY IF EXISTS "outliers_creators_auth_read" ON public.outliers_creators;
CREATE POLICY "outliers_creators_auth_read"
  ON public.outliers_creators FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "outliers_posts_auth_read" ON public.outliers_posts;
CREATE POLICY "outliers_posts_auth_read"
  ON public.outliers_posts FOR SELECT
  TO authenticated
  USING (true);

-- Strict per-user private policies on user-owned tables
DROP POLICY IF EXISTS "outliers_collections_own_all" ON public.outliers_collections;
CREATE POLICY "outliers_collections_own_all"
  ON public.outliers_collections FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "outliers_saved_posts_own_all" ON public.outliers_saved_posts;
CREATE POLICY "outliers_saved_posts_own_all"
  ON public.outliers_saved_posts FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "outliers_collection_posts_own_all" ON public.outliers_collection_posts;
CREATE POLICY "outliers_collection_posts_own_all"
  ON public.outliers_collection_posts FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "outliers_saved_searches_own_all" ON public.outliers_saved_searches;
CREATE POLICY "outliers_saved_searches_own_all"
  ON public.outliers_saved_searches FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Semantic + filtered search RPC function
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
      -- Strict metric presence & threshold filters (never show posts with missing required metrics)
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
      -- Mode filter: creator search OR semantic topic search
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
    CASE WHEN p_sort_by = 'best' THEN similarity END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'best' THEN views_to_followers_ratio END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'ratio' THEN views_to_followers_ratio END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'views' THEN views END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'bookmarks' THEN bookmarks END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'newest' THEN extract(epoch FROM posted_at) END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'followers_asc' THEN author_followers END ASC NULLS LAST,
    views_to_followers_ratio DESC NULLS LAST
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 60), 200));
$$;

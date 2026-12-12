-- Track normalized first-time search queries so a brand-new topic or creator
-- automatically triggers one live Grok discovery pass, while repeat searches
-- always serve from the shared database unless the user clicks "Find More Outliers".

CREATE TABLE IF NOT EXISTS public.outliers_search_history (
  query_key TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('topic', 'creator')),
  query_text TEXT NOT NULL,
  discovery_count INTEGER NOT NULL DEFAULT 1 CHECK (discovery_count >= 1),
  first_searched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_discovered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.outliers_search_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "outliers_search_history_auth_read" ON public.outliers_search_history;
CREATE POLICY "outliers_search_history_auth_read"
  ON public.outliers_search_history FOR SELECT
  TO authenticated
  USING (true);

-- Seed topics/creators already discovered in the shared library so they serve from DB immediately
INSERT INTO public.outliers_search_history (query_key, mode, query_text, discovery_count)
VALUES
  ('topic:seo', 'topic', 'SEO', 2),
  ('creator:cmwalker', 'creator', '@cmwalker', 1),
  ('creator:elonmusk', 'creator', '@elonmusk', 1)
ON CONFLICT (query_key) DO NOTHING;

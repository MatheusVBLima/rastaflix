-- Resultado conferido pelo servidor. Partidas com inconsistência continuam gravadas
-- (para revisão no administrativo), mas ficam fora das classificações.
ALTER TABLE public.game_scores
  ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS flags TEXT[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.game_scores.verified IS 'true quando o resultado passou na conferência de coerência do servidor';
COMMENT ON COLUMN public.game_scores.flags IS 'Inconsistências encontradas (ver src/lib/games/ilha-do-avo/validation.ts)';

CREATE INDEX IF NOT EXISTS idx_game_scores_unverified
  ON public.game_scores (created_at DESC)
  WHERE NOT verified;

CREATE OR REPLACE FUNCTION public.game_leaderboard(
  p_game_slug TEXT,
  p_board TEXT,
  p_limit INTEGER DEFAULT 15,
  p_user_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  game_slug TEXT,
  user_id TEXT,
  player_name TEXT,
  player_avatar TEXT,
  score INTEGER,
  kills INTEGER,
  level_reached INTEGER,
  survival_seconds INTEGER,
  bosses_defeated INTEGER,
  weapons_used JSONB,
  seed BIGINT,
  created_at TIMESTAMPTZ,
  run_id UUID,
  rules_version INTEGER,
  mode TEXT,
  outcome TEXT,
  start_map TEXT,
  reached_map TEXT,
  defeated_by TEXT,
  rank BIGINT,
  total_players BIGINT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH scoped AS (
    SELECT s.*
    FROM public.game_scores s
    WHERE s.game_slug = p_game_slug
      AND s.verified
      AND (
        CASE
          WHEN s.mode = 'campaign' AND s.start_map = 'ilha_avo_romeno' THEN 'campaign'
          WHEN s.mode = 'endless' AND s.start_map = 'ilha_avo_romeno' THEN 'endless'
          ELSE 'training'
        END
      ) = p_board
  ),
  best AS (
    SELECT DISTINCT ON (s.user_id) s.*
    FROM scoped s
    ORDER BY s.user_id, s.score DESC, s.survival_seconds ASC, s.created_at ASC
  ),
  ranked AS (
    SELECT
      b.*,
      row_number() OVER (ORDER BY b.score DESC, b.survival_seconds ASC, b.created_at ASC) AS rank,
      count(*) OVER () AS total_players
    FROM best b
  )
  SELECT
    r.id, r.game_slug, r.user_id, r.player_name, r.player_avatar, r.score, r.kills,
    r.level_reached, r.survival_seconds, r.bosses_defeated, r.weapons_used, r.seed,
    r.created_at, r.run_id, r.rules_version, r.mode, r.outcome, r.start_map,
    r.reached_map, r.defeated_by, r.rank, r.total_players
  FROM ranked r
  WHERE r.rank <= greatest(p_limit, 0) OR r.user_id = p_user_id
  ORDER BY r.rank;
$$;

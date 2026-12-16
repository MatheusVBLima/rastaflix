-- Dificuldade da partida e desafio semanal.
ALTER TABLE public.game_scores
  ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS challenge_week TEXT;

ALTER TABLE public.game_scores DROP CONSTRAINT IF EXISTS game_scores_difficulty_check;
ALTER TABLE public.game_scores
  ADD CONSTRAINT game_scores_difficulty_check CHECK (difficulty IN ('normal', 'hard', 'nightmare'));

CREATE INDEX IF NOT EXISTS idx_game_scores_challenge_week
  ON public.game_scores (game_slug, challenge_week, score DESC)
  WHERE challenge_week IS NOT NULL;

-- A assinatura e o retorno mudam, então a função anterior é removida antes.
DROP FUNCTION IF EXISTS public.game_leaderboard(TEXT, TEXT, INTEGER, TEXT);

-- Classificações (p_board):
--   campaign = campanha oficial, começando na Ilha do Avô Romeno
--   endless  = continuação no infinito de uma campanha oficial vencida
--   training = partidas iniciadas direto em outra fase
--   weekly   = desafio semanal da semana p_week (mesma semente para todos)
-- Partidas do desafio semanal só entram na classificação "weekly".
-- Só contam partidas verificadas. Desempate: mais pontos, menor tempo, quem registrou primeiro.
CREATE OR REPLACE FUNCTION public.game_leaderboard(
  p_game_slug TEXT,
  p_board TEXT,
  p_limit INTEGER DEFAULT 15,
  p_user_id TEXT DEFAULT NULL,
  p_week TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID, game_slug TEXT, user_id TEXT, player_name TEXT, player_avatar TEXT, score INTEGER,
  kills INTEGER, level_reached INTEGER, survival_seconds INTEGER, bosses_defeated INTEGER,
  weapons_used JSONB, seed BIGINT, created_at TIMESTAMPTZ, run_id UUID, rules_version INTEGER,
  mode TEXT, outcome TEXT, start_map TEXT, reached_map TEXT, defeated_by TEXT,
  difficulty TEXT, challenge_week TEXT, rank BIGINT, total_players BIGINT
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
          WHEN p_board = 'weekly' THEN s.challenge_week IS NOT NULL AND s.challenge_week = p_week AND s.mode = 'campaign'
          WHEN s.challenge_week IS NOT NULL THEN false
          WHEN s.mode = 'campaign' AND s.start_map = 'ilha_avo_romeno' THEN p_board = 'campaign'
          WHEN s.mode = 'endless' AND s.start_map = 'ilha_avo_romeno' THEN p_board = 'endless'
          ELSE p_board = 'training'
        END
      )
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
    r.reached_map, r.defeated_by, r.difficulty, r.challenge_week, r.rank, r.total_players
  FROM ranked r
  WHERE r.rank <= greatest(p_limit, 0) OR r.user_id = p_user_id
  ORDER BY r.rank;
$$;

REVOKE ALL ON FUNCTION public.game_leaderboard(TEXT, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.game_leaderboard(TEXT, TEXT, INTEGER, TEXT, TEXT) TO anon, authenticated, service_role;

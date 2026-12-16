-- Ranking por período (p_since) e classificação de velocidade.
DROP FUNCTION IF EXISTS public.game_leaderboard(TEXT, TEXT, INTEGER, TEXT, TEXT);

-- Classificações (p_board):
--   campaign = campanha oficial, começando na Ilha do Avô Romeno
--   endless  = continuação no infinito de uma campanha oficial vencida
--   training = partidas iniciadas direto em outra fase
--   weekly   = desafio semanal da semana p_week
--   speedrun = campanhas oficiais vencidas, da mais rápida para a mais lenta
-- p_since limita às partidas registradas a partir dessa data (ranking do mês).
-- Só contam partidas verificadas.
CREATE OR REPLACE FUNCTION public.game_leaderboard(
  p_game_slug TEXT,
  p_board TEXT,
  p_limit INTEGER DEFAULT 15,
  p_user_id TEXT DEFAULT NULL,
  p_week TEXT DEFAULT NULL,
  p_since TIMESTAMPTZ DEFAULT NULL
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
    SELECT
      s.*,
      -- Chave de ordenação: na velocidade, menos tempo vem primeiro; nas demais, mais pontos
      CASE WHEN p_board = 'speedrun' THEN s.survival_seconds ELSE -s.score END AS sort_primary,
      CASE WHEN p_board = 'speedrun' THEN -s.score ELSE s.survival_seconds END AS sort_secondary
    FROM public.game_scores s
    WHERE s.game_slug = p_game_slug
      AND s.verified
      AND (p_since IS NULL OR s.created_at >= p_since)
      AND (
        CASE
          WHEN p_board = 'weekly' THEN s.challenge_week IS NOT NULL AND s.challenge_week = p_week AND s.mode = 'campaign'
          WHEN s.challenge_week IS NOT NULL THEN false
          WHEN p_board = 'speedrun' THEN s.mode = 'campaign' AND s.start_map = 'ilha_avo_romeno' AND s.outcome = 'victory'
          WHEN s.mode = 'campaign' AND s.start_map = 'ilha_avo_romeno' THEN p_board = 'campaign'
          WHEN s.mode = 'endless' AND s.start_map = 'ilha_avo_romeno' THEN p_board = 'endless'
          ELSE p_board = 'training'
        END
      )
  ),
  best AS (
    SELECT DISTINCT ON (s.user_id) s.*
    FROM scoped s
    ORDER BY s.user_id, s.sort_primary, s.sort_secondary, s.created_at
  ),
  ranked AS (
    SELECT
      b.*,
      row_number() OVER (ORDER BY b.sort_primary, b.sort_secondary, b.created_at) AS rank,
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

REVOKE ALL ON FUNCTION public.game_leaderboard(TEXT, TEXT, INTEGER, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.game_leaderboard(TEXT, TEXT, INTEGER, TEXT, TEXT, TIMESTAMPTZ) TO anon, authenticated, service_role;

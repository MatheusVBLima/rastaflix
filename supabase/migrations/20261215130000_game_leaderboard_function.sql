-- Ranking calculado no banco: a melhor partida de cada jogador é escolhida ANTES do limite,
-- então ninguém fica de fora por ter muitas partidas repetidas no topo.
--
-- Classificações (p_board):
--   campaign = campanha oficial, começando na Ilha do Avô Romeno
--   endless  = continuação no infinito de uma campanha oficial vencida
--   training = qualquer partida iniciada direto em outra fase (e registros antigos sem modo)
--
-- Desempate: mais pontos, depois menor tempo, depois quem registrou primeiro.
-- Com p_user_id, a linha desse jogador vem junto mesmo fora do Top N (com a posição real).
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

REVOKE ALL ON FUNCTION public.game_leaderboard(TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.game_leaderboard(TEXT, TEXT, INTEGER, TEXT) TO anon, authenticated, service_role;

-- Histórico pessoal ("Minha carreira"): partidas de um jogador, mais recentes primeiro
CREATE INDEX IF NOT EXISTS idx_game_scores_user_history
  ON public.game_scores (game_slug, user_id, created_at DESC);

-- 1) seed: o jogo gera um inteiro de 32 bits SEM sinal (0..4294967295).
--    INTEGER (com sinal) rejeitava metade das partidas com "integer out of range".
ALTER TABLE public.game_scores
  ALTER COLUMN seed TYPE BIGINT;

ALTER TABLE public.game_scores
  DROP CONSTRAINT IF EXISTS game_scores_seed_range;
ALTER TABLE public.game_scores
  ADD CONSTRAINT game_scores_seed_range CHECK (seed IS NULL OR (seed >= 0 AND seed <= 4294967295));

-- 2) Identidade e detalhes da partida. Colunas anuláveis: as linhas antigas ficam como estão.
ALTER TABLE public.game_scores
  ADD COLUMN IF NOT EXISTS run_id UUID,
  ADD COLUMN IF NOT EXISTS rules_version INTEGER,
  ADD COLUMN IF NOT EXISTS mode TEXT,
  ADD COLUMN IF NOT EXISTS outcome TEXT,
  ADD COLUMN IF NOT EXISTS start_map TEXT,
  ADD COLUMN IF NOT EXISTS reached_map TEXT,
  ADD COLUMN IF NOT EXISTS defeated_by TEXT,
  ADD COLUMN IF NOT EXISTS loadout JSONB;

ALTER TABLE public.game_scores
  DROP CONSTRAINT IF EXISTS game_scores_mode_check;
ALTER TABLE public.game_scores
  ADD CONSTRAINT game_scores_mode_check CHECK (mode IS NULL OR mode IN ('campaign', 'endless'));

ALTER TABLE public.game_scores
  DROP CONSTRAINT IF EXISTS game_scores_outcome_check;
ALTER TABLE public.game_scores
  ADD CONSTRAINT game_scores_outcome_check CHECK (outcome IS NULL OR outcome IN ('victory', 'defeat', 'abandoned'));

-- 3) Uma linha por partida e modalidade (a continuação no infinito compartilha o run_id
--    da campanha vencida). NULLs são distintos, então as linhas antigas não conflitam.
CREATE UNIQUE INDEX IF NOT EXISTS idx_game_scores_run_unique
  ON public.game_scores (user_id, run_id, mode);

COMMENT ON COLUMN public.game_scores.run_id IS 'ID estável da partida, gerado no cliente ao iniciar a run';
COMMENT ON COLUMN public.game_scores.mode IS 'campaign = até a vitória final; endless = continuação após a vitória';
COMMENT ON COLUMN public.game_scores.loadout IS 'Armas (nível, evolução) e passivas (nível) ao fim da partida';

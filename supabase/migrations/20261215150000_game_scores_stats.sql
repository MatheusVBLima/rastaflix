ALTER TABLE public.game_scores ADD COLUMN IF NOT EXISTS stats JSONB;
COMMENT ON COLUMN public.game_scores.stats IS 'Análise pós-partida: dano causado por habilidade e dano recebido por origem';

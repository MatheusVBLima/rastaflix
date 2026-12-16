-- Desbloqueios comprados com moedas. As moedas ganhas não são gravadas: são calculadas
-- a partir das partidas verificadas do jogador, então só os gastos ficam aqui.
-- Leitura e escrita só via service_role (Server Actions com Clerk).
CREATE TABLE IF NOT EXISTS public.game_unlocks (
  user_id TEXT NOT NULL,
  game_slug TEXT NOT NULL,
  item_id TEXT NOT NULL,
  cost INTEGER NOT NULL CHECK (cost >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_slug, item_id)
);

ALTER TABLE public.game_unlocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.game_unlocks FROM anon, authenticated;

COMMENT ON TABLE public.game_unlocks IS 'Desbloqueios cosméticos comprados com moedas do jogo (sem efeito no poder do personagem)';

-- Arma com que a partida começou (alternativas são liberadas ao descobrir a evolução)
ALTER TABLE public.game_scores
  ADD COLUMN IF NOT EXISTS start_weapon TEXT NOT NULL DEFAULT 'pedra';

-- Partida em andamento guardada na conta, para continuar em outro aparelho.
-- Uma por jogador e jogo. Leitura e escrita só via service_role (Server Actions com Clerk).
CREATE TABLE IF NOT EXISTS public.game_saves (
  user_id TEXT NOT NULL,
  game_slug TEXT NOT NULL,
  run_id UUID NOT NULL,
  save JSONB NOT NULL,
  -- Relógio do aparelho que salvou (ms desde 1970), usado para decidir qual cópia é a mais nova
  client_saved_at BIGINT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_slug)
);

ALTER TABLE public.game_saves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.game_saves FROM anon, authenticated;

COMMENT ON TABLE public.game_saves IS 'Save da partida em andamento por conta (Ovelhera Survivors)';

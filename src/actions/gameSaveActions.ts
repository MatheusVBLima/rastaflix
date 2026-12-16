"use server";

import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { RULES_VERSION, SAVE_VERSION, type SavedRun } from "@/lib/games/ilha-do-avo/types";

const SLUG = z.string().regex(/^[a-z0-9-]{1,80}$/);
/** Um save cheio (mapa lotado de inimigos e gemas) fica em torno de 60 KB. */
const MAX_SAVE_BYTES = 300_000;

// Só o envelope é conferido aqui: o conteúdo volta para o próprio dono do save,
// e o resultado final da partida passa pela validação de pontuação.
const SaveEnvelope = z
  .object({
    version: z.literal(SAVE_VERSION),
    rulesVersion: z.literal(RULES_VERSION),
    runId: z.string().uuid(),
    savedAt: z.number().int().positive(),
    phase: z.enum(["paused", "levelup", "victory"]),
    endlessMode: z.boolean(),
  })
  .passthrough();

export interface GameSaveSyncResponse {
  success: boolean;
  /** Save guardado na conta, se houver */
  cloud?: SavedRun | null;
  /** true quando a partida do save local já foi encerrada (em outro aparelho ou aba) */
  localFinished?: boolean;
}

/**
 * Chamado ao abrir o jogo: devolve o save da conta e diz se o save local
 * informado pertence a uma partida que já terminou.
 */
export async function syncGameRun(
  gameSlug: string,
  local: { runId: string; phase: SavedRun["phase"]; endlessMode: boolean } | null
): Promise<GameSaveSyncResponse> {
  const { userId } = await auth();
  if (!userId || !SLUG.safeParse(gameSlug).success) return { success: false };

  try {
    const supabase = getSupabaseAdmin();
    const { data: row, error } = await supabase
      .from("game_saves")
      .select("save")
      .eq("user_id", userId)
      .eq("game_slug", gameSlug)
      .maybeSingle();
    if (error) {
      console.error("[gameSaveActions] Erro ao ler save:", error);
      return { success: false };
    }

    let localFinished = false;
    if (local && z.string().uuid().safeParse(local.runId).success) {
      const mode = local.endlessMode ? "endless" : "campaign";
      const { data: result } = await supabase
        .from("game_scores")
        .select("outcome")
        .eq("user_id", userId)
        .eq("run_id", local.runId)
        .eq("mode", mode)
        .maybeSingle();
      // Campanha vencida com o save ainda na tela de vitória não está encerrada:
      // o jogador pode continuar no infinito.
      const awaitingEndlessChoice = mode === "campaign" && result?.outcome === "victory" && local.phase === "victory";
      localFinished = Boolean(result) && !awaitingEndlessChoice;
    }

    const cloud = row && SaveEnvelope.safeParse(row.save).success ? (row.save as SavedRun) : null;
    return { success: true, cloud, localFinished };
  } catch (err) {
    console.error("[gameSaveActions] Exceção ao sincronizar save:", err);
    return { success: false };
  }
}

/** Guarda o save na conta. Uma cópia mais antiga nunca sobrescreve uma mais nova. */
export async function uploadGameRun(gameSlug: string, save: SavedRun): Promise<{ success: boolean }> {
  const { userId } = await auth();
  if (!userId || !SLUG.safeParse(gameSlug).success) return { success: false };

  const envelope = SaveEnvelope.safeParse(save);
  if (!envelope.success) return { success: false };
  if (JSON.stringify(save).length > MAX_SAVE_BYTES) return { success: false };

  try {
    const supabase = getSupabaseAdmin();
    const { data: existing } = await supabase
      .from("game_saves")
      .select("client_saved_at")
      .eq("user_id", userId)
      .eq("game_slug", gameSlug)
      .maybeSingle();
    if (existing && Number(existing.client_saved_at) > envelope.data.savedAt) {
      return { success: true };
    }

    const { error } = await supabase.from("game_saves").upsert(
      {
        user_id: userId,
        game_slug: gameSlug,
        run_id: envelope.data.runId,
        save,
        client_saved_at: envelope.data.savedAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,game_slug" }
    );
    if (error) {
      console.error("[gameSaveActions] Erro ao gravar save:", error);
      return { success: false };
    }
    return { success: true };
  } catch (err) {
    console.error("[gameSaveActions] Exceção ao gravar save:", err);
    return { success: false };
  }
}

/** Apaga o save da conta quando a partida termina ou é descartada. */
export async function clearGameRun(gameSlug: string, runId: string): Promise<{ success: boolean }> {
  const { userId } = await auth();
  if (!userId || !SLUG.safeParse(gameSlug).success || !z.string().uuid().safeParse(runId).success) {
    return { success: false };
  }
  try {
    const { error } = await getSupabaseAdmin()
      .from("game_saves")
      .delete()
      .eq("user_id", userId)
      .eq("game_slug", gameSlug)
      .eq("run_id", runId);
    return { success: !error };
  } catch {
    return { success: false };
  }
}

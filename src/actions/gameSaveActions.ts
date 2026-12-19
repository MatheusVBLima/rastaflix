"use server";

import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { RULES_VERSION, SAVE_VERSION, type SavedRun } from "@/lib/games/ilha-do-avo/types";

import { isFinishedRun, isPlayableSave, newerSave } from "@/lib/games/ilha-do-avo/savedRun";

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

    const cloud = row && SaveEnvelope.safeParse(row.save).success && isPlayableSave(row.save) ? row.save : null;
    const ids = new Set<string>();
    if (cloud) ids.add(cloud.runId);
    if (local && z.string().uuid().safeParse(local.runId).success) ids.add(local.runId);
    if (!ids.size) return { success: true, cloud: null, localFinished: false };
    const { data, error: scoresError } = await supabase
      .from("game_scores")
      .select("run_id, mode, outcome")
      .eq("user_id", userId)
      .eq("game_slug", gameSlug)
      .in("run_id", [...ids]);
    if (scoresError) return { success: false };
    return {
      success: true,
      cloud: cloud && !isFinishedRun(cloud, data ?? []) ? cloud : null,
      localFinished: !!local && isFinishedRun(local, data ?? []),
    };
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
  if (!envelope.success || !isPlayableSave(save)) return { success: false };
  if (Buffer.byteLength(JSON.stringify(save)) > MAX_SAVE_BYTES) return { success: false };

  try {
    const supabase = getSupabaseAdmin();
    const [{ data: existing, error: existingError }, { data: runScores, error: scoresError }] = await Promise.all([
      supabase
        .from("game_saves")
        .select("save, client_saved_at")
        .eq("user_id", userId)
        .eq("game_slug", gameSlug)
        .maybeSingle(),
      supabase
        .from("game_scores")
        .select("run_id, mode, outcome")
        .eq("user_id", userId)
        .eq("game_slug", gameSlug)
        .eq("run_id", envelope.data.runId),
    ]);
    if (existingError || scoresError) {
      console.error("[gameSaveActions] Erro ao conferir save:", existingError ?? scoresError);
      return { success: false };
    }
    // Nunca ressuscita na nuvem uma partida que já foi encerrada no histórico
    if (isFinishedRun(envelope.data, runScores ?? [])) {
      return { success: true };
    }

    if (existing) {
      const existingSave =
        SaveEnvelope.safeParse(existing.save).success && isPlayableSave(existing.save)
          ? existing.save
          : null;
      if (existingSave) {
        let existingFinished = false;
        if (existingSave.runId === envelope.data.runId) {
          existingFinished = isFinishedRun(existingSave, runScores ?? []);
        } else {
          const { data: prevScores, error: prevScoresError } = await supabase
            .from("game_scores")
            .select("run_id, mode, outcome")
            .eq("user_id", userId)
            .eq("game_slug", gameSlug)
            .eq("run_id", existingSave.runId);
          if (prevScoresError) return { success: false };
          existingFinished = isFinishedRun(existingSave, prevScores ?? []);
        }
        if (!existingFinished && newerSave(save, existingSave) === existingSave) {
          return { success: true };
        }
      } else if (Number(existing.client_saved_at) > envelope.data.savedAt) {
        return { success: true };
      }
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

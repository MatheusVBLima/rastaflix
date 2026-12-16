"use server";

import { revalidatePath } from "next/cache";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { MAP_IDS } from "@/lib/games/ilha-do-avo/types";
import { validateRunResult } from "@/lib/games/ilha-do-avo/validation";
import { challengeWeekOf } from "@/lib/games/ilha-do-avo/challenge";
import { computeAchievements } from "@/lib/games/ilha-do-avo/achievements";
import {
  coinsEarned,
  computeBestiary,
  SKINS,
  unlockedStartWeapons,
} from "@/lib/games/ilha-do-avo/collection";
import { missionCoins, missionStatus } from "@/lib/games/ilha-do-avo/missions";
import {
  SubmitGameScoreSchema,
  type ActionResponse,
  type GameBoard,
  type GameCareer,
  type GameCareerActionResponse,
  type GameScoreActionResponse,
  type GameScoreEntry,
  type SubmitGameScoreInput,
} from "@/lib/types";

function resolveDisplayName(user: {
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  emailAddresses?: Array<{ emailAddress: string }>;
}): string {
  if (user.username?.trim()) return user.username.trim();
  const full = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  if (full) return full;
  const email = user.emailAddresses?.[0]?.emailAddress;
  if (email) return email.split("@")[0] ?? "Jogador";
  return "Jogador";
}

/**
 * Registra a pontuação de uma run concluída no Supabase.
 * Requer autenticação via Clerk; a escrita usa service_role.
 */
export async function submitGameScore(
  input: SubmitGameScoreInput
): Promise<GameScoreActionResponse> {
  const { userId } = await auth();
  if (!userId) {
    return {
      success: false,
      message: "Entre com sua conta para registrar sua pontuação no ranking global.",
    };
  }

  const parsed = SubmitGameScoreSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Dados da partida inválidos.",
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    };
  }

  const data = parsed.data;

  try {
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    const playerName = resolveDisplayName(user).slice(0, 48);
    const playerAvatar = user.imageUrl ?? null;

    const supabase = getSupabaseAdmin();

    // Checa recorde pessoal anterior antes de inserir
    const { data: prevBest } = await supabase
      .from("game_scores")
      .select("score")
      .eq("game_slug", data.gameSlug)
      .eq("user_id", userId)
      .order("score", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Conferência de coerência: partidas impossíveis pelas regras ficam fora do ranking
    const flags: string[] = validateRunResult(data);
    // Desafio semanal: só vale para a semana corrente (com um dia de tolerância na virada)
    if (data.challengeWeek) {
      const accepted = [challengeWeekOf(), challengeWeekOf(new Date(Date.now() - 86_400_000))];
      if (!accepted.includes(data.challengeWeek)) flags.push("challenge_expired");
    }
    if (data.mode === "endless") {
      // O infinito só existe depois de uma campanha vencida com o mesmo ID de partida
      const { data: campaign } = await supabase
        .from("game_scores")
        .select("id")
        .eq("user_id", userId)
        .eq("run_id", data.runId)
        .eq("mode", "campaign")
        .eq("outcome", "victory")
        .maybeSingle();
      if (!campaign) flags.push("endless_without_victory");
    }
    // Arma inicial alternativa: só vale se a evolução dela já foi descoberta nesta conta
    if (data.startWeapon !== "pedra") {
      const { data: history } = await supabase
        .from("game_scores")
        .select("loadout, verified, score")
        .eq("game_slug", data.gameSlug)
        .eq("user_id", userId)
        .eq("verified", true)
        .limit(CAREER_HISTORY_LIMIT);
      const unlocked = unlockedStartWeapons(history ?? []) as string[];
      if (!unlocked.includes(data.startWeapon)) flags.push("start_weapon_locked");
    }
    const verified = flags.length === 0;
    if (!verified) {
      console.warn("[gameScoreActions] Partida fora do ranking:", { userId, runId: data.runId, flags });
    }

    const isNewPersonalBest = verified && (!prevBest || data.score > prevBest.score);

    const { data: inserted, error } = await supabase
      .from("game_scores")
      .insert({
        game_slug: data.gameSlug,
        user_id: userId,
        player_name: playerName,
        player_avatar: playerAvatar,
        score: data.score,
        kills: data.kills,
        level_reached: data.levelReached,
        survival_seconds: data.survivalSeconds,
        bosses_defeated: data.bossesDefeated,
        weapons_used: data.weaponsUsed,
        seed: data.seed ?? null,
        run_id: data.runId,
        rules_version: data.rulesVersion,
        mode: data.mode,
        outcome: data.outcome,
        start_map: data.startMap,
        reached_map: data.reachedMap,
        defeated_by: data.defeatedBy,
        loadout: data.loadout,
        stats: data.stats,
        difficulty: data.difficulty,
        challenge_week: data.challengeWeek,
        start_weapon: data.startWeapon,
        verified,
        flags,
      })
      .select("*")
      .single();

    if (error) {
      // Índice único (user_id, run_id, mode): esta partida já foi registrada.
      // Acontece em reenvios após falha de rede ou recarga da página.
      if (error.code === "23505") {
        return {
          success: true,
          message: "Pontuação já registrada no ranking.",
          isNewPersonalBest: false,
        };
      }
      if (error.code === "42P01" || error.code === "PGRST205") {
        return {
          success: false,
          message:
            "A tabela de ranking ainda não foi criada no Supabase (rode a migration game_scores).",
        };
      }
      console.error("[gameScoreActions] Erro ao inserir score:", error);
      return {
        success: false,
        message: "Não foi possível salvar a pontuação no ranking.",
        retryable: true,
      };
    }

    revalidatePath(`/jogos/${data.gameSlug}`);
    revalidatePath("/jogos");

    const entry: GameScoreEntry = {
      ...inserted,
      weapons_used: Array.isArray(inserted.weapons_used)
        ? inserted.weapons_used.map(String)
        : [],
    };

    return {
      success: true,
      verified,
      message: !verified
        ? "Partida guardada no seu histórico, mas fora do ranking: os dados não bateram com as regras do jogo."
        : isNewPersonalBest
        ? "Novo recorde pessoal registrado no ranking!"
        : "Pontuação registrada no ranking!",
      entry,
      isNewPersonalBest,
    };
  } catch (err) {
    console.error("[gameScoreActions] Exceção ao salvar score:", err);
    return {
      success: false,
      message: "Erro inesperado ao registrar pontuação.",
      retryable: true,
    };
  }
}

// Moedas e conquistas saem deste histórico. 1000 é o máximo que o Supabase devolve por consulta.
const CAREER_HISTORY_LIMIT = 1000;
const CAREER_RECENT_RUNS = 25;

async function loadCollection(userId: string, gameSlug: string, runs: GameScoreEntry[]) {
  const { data: unlocks } = await getSupabaseAdmin()
    .from("game_unlocks")
    .select("item_id, cost")
    .eq("user_id", userId)
    .eq("game_slug", gameSlug);
  const earned = coinsEarned(runs) + missionCoins(runs);
  const spent = (unlocks ?? []).reduce((total, row) => total + row.cost, 0);
  return {
    coins: { earned, spent, balance: earned - spent },
    ownedSkins: [SKINS[0]!.id, ...(unlocks ?? []).map((row) => String(row.item_id).replace(/^skin:/, ""))],
    startWeapons: unlockedStartWeapons(runs) as string[],
    bestiary: computeBestiary(runs),
    missions: missionStatus(runs),
  };
}

/** Mesma regra da função game_leaderboard no banco. */
function boardOf(row: GameScoreEntry): GameBoard {
  if (row.challenge_week) return "weekly";
  if (row.start_map === MAP_IDS[0] && row.mode === "campaign") return "campaign";
  if (row.start_map === MAP_IDS[0] && row.mode === "endless") return "endless";
  return "training";
}

/**
 * Histórico e estatísticas do próprio jogador. Só devolve partidas da conta autenticada.
 */
export async function getMyGameCareer(gameSlug: string): Promise<GameCareerActionResponse> {
  const { userId } = await auth();
  if (!userId) {
    return { success: false, message: "Entre com sua conta para ver sua carreira." };
  }
  if (!/^[a-z0-9-]{1,80}$/.test(gameSlug)) {
    return { success: false, message: "Jogo inválido." };
  }

  try {
    const { data, error } = await getSupabaseAdmin()
      .from("game_scores")
      .select("*")
      .eq("game_slug", gameSlug)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(CAREER_HISTORY_LIMIT);

    if (error) {
      console.error("[gameScoreActions] Erro ao buscar carreira:", error);
      return { success: false, message: "Não foi possível carregar sua carreira." };
    }

    const runs: GameScoreEntry[] = (data ?? []).map((row) => ({
      ...row,
      weapons_used: Array.isArray(row.weapons_used) ? row.weapons_used.map(String) : [],
    }));

    const best: GameCareer["best"] = {
      campaign: null,
      training: null,
      endless: null,
      weekly: null,
      speedrun: null,
    };
    const weaponRuns = new Map<string, { runs: number; evolvedRuns: number }>();
    const totals: GameCareer["totals"] = {
      runs: runs.length,
      campaignVictories: 0,
      playSeconds: 0,
      kills: 0,
      bossesDefeated: 0,
      abandoned: 0,
    };
    let furthestIndex = -1;

    for (const run of runs) {
      const board = boardOf(run);
      const currentBest = best[board];
      if (!currentBest || run.score > currentBest.score) best[board] = run;

      // A continuação no infinito repete tempo, abates e chefes da campanha que a originou
      if (run.mode !== "endless") {
        totals.playSeconds += run.survival_seconds;
        totals.kills += run.kills;
        totals.bossesDefeated += run.bosses_defeated;
      }
      if (board === "campaign" && run.outcome === "victory") totals.campaignVictories += 1;
      if (run.outcome === "abandoned") totals.abandoned += 1;

      const reachedIndex = (MAP_IDS as readonly string[]).indexOf(run.reached_map ?? "");
      if (reachedIndex > furthestIndex) furthestIndex = reachedIndex;

      for (const weapon of run.loadout?.weapons ?? []) {
        const entry = weaponRuns.get(weapon.id) ?? { runs: 0, evolvedRuns: 0 };
        entry.runs += 1;
        if (weapon.evolved) entry.evolvedRuns += 1;
        weaponRuns.set(weapon.id, entry);
      }
    }

    return {
      success: true,
      career: {
        totals,
        best,
        furthestMap: furthestIndex >= 0 ? MAP_IDS[furthestIndex]! : null,
        favoriteWeapons: [...weaponRuns.entries()]
          .map(([id, stats]) => ({ id, ...stats }))
          .sort((a, b) => b.runs - a.runs),
        recentRuns: runs.slice(0, CAREER_RECENT_RUNS),
        achievements: computeAchievements(runs),
        collection: await loadCollection(userId, gameSlug, runs),
      },
    };
  } catch (err) {
    console.error("[gameScoreActions] Exceção ao buscar carreira:", err);
    return { success: false, message: "Erro inesperado ao carregar sua carreira." };
  }
}

/**
 * Compra um visual com moedas. O saldo é recalculado no servidor a partir das
 * partidas verificadas menos as compras já feitas.
 */
export async function buyGameSkin(gameSlug: string, skinId: string): Promise<ActionResponse> {
  const { userId } = await auth();
  if (!userId) return { success: false, message: "Entre com sua conta para comprar." };
  if (!/^[a-z0-9-]{1,80}$/.test(gameSlug)) return { success: false, message: "Jogo inválido." };

  const skin = SKINS.find((s) => s.id === skinId);
  if (!skin || skin.cost <= 0) return { success: false, message: "Visual inválido." };

  try {
    const supabase = getSupabaseAdmin();
    const [{ data: runs, error: runsError }, { data: unlocks, error: unlocksError }] = await Promise.all([
      supabase
        .from("game_scores")
        .select(
          "run_id, mode, score, verified, created_at, kills, bosses_defeated, survival_seconds, difficulty, challenge_week, loadout, stats"
        )
        .order("created_at", { ascending: false })
        .eq("game_slug", gameSlug)
        .eq("user_id", userId)
        .limit(CAREER_HISTORY_LIMIT),
      supabase.from("game_unlocks").select("item_id, cost").eq("user_id", userId).eq("game_slug", gameSlug),
    ]);
    if (runsError || unlocksError) {
      console.error("[gameScoreActions] Erro ao ler saldo:", runsError ?? unlocksError);
      return { success: false, message: "Não foi possível conferir seu saldo." };
    }

    const itemId = `skin:${skin.id}`;
    if ((unlocks ?? []).some((row) => row.item_id === itemId)) {
      return { success: true, message: "Você já tem esse visual." };
    }
    const balance = coinsEarned(runs ?? []) + missionCoins(runs ?? []) - (unlocks ?? []).reduce((total, row) => total + row.cost, 0);
    if (balance < skin.cost) {
      return { success: false, message: `Faltam ${skin.cost - balance} moedas para esse visual.` };
    }

    // A chave primária (usuário, jogo, item) impede a compra duplicada em cliques simultâneos
    const { error } = await supabase
      .from("game_unlocks")
      .insert({ user_id: userId, game_slug: gameSlug, item_id: itemId, cost: skin.cost });
    if (error && error.code !== "23505") {
      console.error("[gameScoreActions] Erro ao gravar compra:", error);
      return { success: false, message: "Não foi possível concluir a compra." };
    }
    return { success: true, message: `${skin.name} liberado!` };
  } catch (err) {
    console.error("[gameScoreActions] Exceção na compra:", err);
    return { success: false, message: "Erro inesperado na compra." };
  }
}

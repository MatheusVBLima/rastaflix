"use server";

import { revalidatePath } from "next/cache";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { GAME_SLUG, MAP_IDS } from "@/lib/games/ilha-do-avo/types";
import { WEAPON_DEFINITIONS, EVOLUTIONS } from "@/lib/games/ilha-do-avo/content";
import type { WeaponId } from "@/lib/games/ilha-do-avo/types";
import { validateRunResult } from "@/lib/games/ilha-do-avo/validation";
import { challengeWeekOf } from "@/lib/games/ilha-do-avo/challenge";
import { computeAchievements } from "@/lib/games/ilha-do-avo/achievements";
import {
  coinsEarned,
  computeBestiary,
  difficultyBonusCoins,
  difficultyClearRewards,
  formatSnacks,
  SKINS,
  sushiForRun,
  unlockedPrestigeSkins,
  unlockedStartWeapons,
} from "@/lib/games/ilha-do-avo/collection";
import { computePersonalStats } from "@/lib/games/ilha-do-avo/careerStats";
import { sanitizeMutators } from "@/lib/games/ilha-do-avo/mutators";
import { careerProgress, distinctAdventures, HEROES, restoreHero } from "@/lib/games/ilha-do-avo/progression";
import { computeSeasonProgress } from "@/lib/games/ilha-do-avo/season";
import {
  isSkillNodeId,
  sanitizeSkillNodes,
  SKILL_NODE_BY_ID,
} from "@/lib/games/ilha-do-avo/skillTree";
import { missionCoins, missionStatus, weeklyMissions, weeklyRewards } from "@/lib/games/ilha-do-avo/missions";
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
      retryable: true,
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
  if (data.gameSlug !== GAME_SLUG) return { success: false, message: "Jogo inválido." };

  try {
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    const playerName = resolveDisplayName(user).slice(0, 48);
    const playerAvatar = user.imageUrl ?? null;

    const supabase = getSupabaseAdmin();

    // Checa recorde pessoal anterior na mesma classificação antes de inserir
    const runBoard = boardOf({
      challenge_week: data.challengeWeek,
      start_map: data.startMap,
      mode: data.mode,
    });
    let prevBest: { score: number } | null = null;
    if (runBoard) {
      let bestQuery = supabase
        .from("game_scores")
        .select("score")
        .eq("game_slug", data.gameSlug)
        .eq("user_id", userId)
        .eq("verified", true);
      if (runBoard === "weekly") {
        bestQuery = bestQuery.eq("challenge_week", data.challengeWeek!).eq("mode", "campaign");
      } else {
        bestQuery = bestQuery.is("challenge_week", null);
        if (runBoard === "campaign") {
          bestQuery = bestQuery.eq("mode", "campaign").eq("start_map", MAP_IDS[0]);
        } else if (runBoard === "endless") {
          bestQuery = bestQuery.eq("mode", "endless").eq("start_map", MAP_IDS[0]);
        } else {
          bestQuery = bestQuery.neq("mode", "endless").neq("start_map", MAP_IDS[0]);
        }
      }
      const { data: bestRow } = await bestQuery
        .order("score", { ascending: false })
        .limit(1)
        .maybeSingle();
      prevBest = bestRow;
    }

    // Conferência de coerência: partidas impossíveis pelas regras ficam fora do ranking
    const flags: string[] = validateRunResult(data);
    // Desafio semanal: só vale para a semana corrente (com um dia de tolerância na virada)
    if (data.challengeWeek) {
      const accepted = [challengeWeekOf(), challengeWeekOf(new Date(Date.now() - 86_400_000))];
      if (!accepted.includes(data.challengeWeek)) flags.push("challenge_expired");
    }
    let campaignScore = 0;
    if (data.mode === "endless") {
      // O infinito só existe depois de uma campanha vencida com o mesmo ID de partida
      const { data: campaign, error: campaignError } = await supabase
        .from("game_scores")
        .select("score, verified, start_map, difficulty, seed, kills, survival_seconds, challenge_week, stats, start_weapon, level_reached")
        .eq("game_slug", data.gameSlug)
        .eq("user_id", userId)
        .eq("run_id", data.runId)
        .eq("mode", "campaign")
        .eq("outcome", "victory")
        .maybeSingle();
      if (campaignError) return { success: false, retryable: true };
      if (!campaign?.verified) flags.push("endless_without_victory");
      else if (campaign.start_map !== data.startMap || campaign.difficulty !== data.difficulty ||
        campaign.challenge_week !== data.challengeWeek || Number(campaign.seed) !== data.seed ||
        restoreHero(campaign.stats?.hero) !== (data.stats.hero ?? "ovelhera") ||
        (campaign.stats?.talent ?? "neutro") !== (data.stats.talent ?? "neutro") ||
        sanitizeSkillNodes(campaign.stats?.skills).join(",") !== sanitizeSkillNodes(data.stats.skills).join(",") ||
        sanitizeMutators(campaign.stats?.mutators).join(",") !== sanitizeMutators(data.stats.mutators).join(",") ||
        (campaign.start_weapon ?? "pedra") !== data.startWeapon || data.levelReached < campaign.level_reached ||
        data.kills < campaign.kills || data.score < campaign.score || data.survivalSeconds < campaign.survival_seconds) {
        flags.push("endless_mismatch");
      }
      campaignScore = campaign?.verified === false ? data.score : campaign?.score ?? 0;
    }
    // Arma inicial alternativa: só vale se a evolução dela já foi descoberta nesta conta
    const hero = data.stats.hero ?? "ovelhera";
    const talent = data.stats.talent ?? "neutro";
    if (data.startWeapon !== "pedra" || hero !== "ovelhera" || talent !== "neutro") {
      const { data: history, error: historyError } = await supabase
        .from("game_scores")
        .select("loadout, verified, score, start_map, reached_map, bosses_defeated, mode, difficulty, outcome, challenge_week, stats")
        .order("created_at", { ascending: false })
        .eq("game_slug", data.gameSlug)
        .eq("user_id", userId)
        .eq("verified", true)
        .limit(CAREER_HISTORY_LIMIT);
      if (historyError) return { success: false, retryable: true };
      const unlocked = unlockedStartWeapons(history ?? []) as string[];
      const progress = careerProgress(history ?? []);
      if (!progress.heroes.includes(hero) || !progress.talents.includes(talent)) flags.push("locked_choice");
      const fixedWeapon = HEROES[hero].weapon;
      if (fixedWeapon ? fixedWeapon !== data.startWeapon : !unlocked.includes(data.startWeapon)) flags.push("start_weapon_locked");
    }
    const claimedSkills = data.stats.skills ?? [];
    if (claimedSkills.length > 0) {
      const { data: skillUnlocks, error: skillUnlocksError } = await supabase
        .from("game_unlocks")
        .select("item_id")
        .eq("user_id", userId)
        .eq("game_slug", data.gameSlug);
      if (skillUnlocksError) return { success: false, retryable: true };
      const ownedSkillSet = new Set(
        sanitizeSkillNodes(
          (skillUnlocks ?? [])
            .map((row) => String(row.item_id))
            .filter((id) => id.startsWith("skill:"))
            .map((id) => id.slice(6))
        )
      );
      const uniqueClaimed = new Set(claimedSkills);
      const validClaimed = sanitizeSkillNodes(claimedSkills);
      if (
        validClaimed.length !== uniqueClaimed.size ||
        validClaimed.some((id) => !ownedSkillSet.has(id))
      ) {
        flags.push("locked_choice");
      }
    }
    const verified = flags.length === 0;
    if (!verified) {
      console.warn("[gameScoreActions] Partida fora do ranking:", { userId, runId: data.runId, flags });
    }

    const isNewPersonalBest = Boolean(runBoard) && verified && (!prevBest || data.score > prevBest.score);

    const rowPayload = {
      game_slug: data.gameSlug,
      user_id: userId,
      player_name: playerName,
      player_avatar: playerAvatar,
      score: data.score,
      kills: data.kills,
      level_reached: data.levelReached,
      survival_seconds: data.survivalSeconds,
      bosses_defeated: data.bossesDefeated,
      weapons_used: data.loadout.weapons.flatMap(({ id, evolved, level }) => {
        if (!Object.hasOwn(WEAPON_DEFINITIONS, id)) return [];
        const key = id as WeaponId;
        return [evolved ? EVOLUTIONS[key].name : `${WEAPON_DEFINITIONS[key].shortName} Nv.${level}`];
      }),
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
    };

    const { data: inserted, error } = await supabase
      .from("game_scores")
      .insert(rowPayload)
      .select("*")
      .single();

    if (error) {
      // Índice único (user_id, run_id, mode): esta partida já foi registrada.
      // Se o registro anterior foi um abandono (ex.: outra aba descartou um save antigo)
      // e agora chegou o desfecho real ou um progresso maior, atualizamos o registro.
      if (error.code === "23505") {
        const { data: existing, error: existingError } = await supabase
          .from("game_scores")
          .select("*")
          .eq("user_id", userId)
          .eq("run_id", data.runId)
          .eq("mode", data.mode)
          .maybeSingle();
        if (existingError) {
          return {
            success: false,
            message: "Não foi possível conferir a pontuação já registrada.",
            retryable: true,
          };
        }

        const shouldUpgrade =
          existing &&
          existing.outcome === "abandoned" &&
          (data.outcome !== "abandoned" ||
            data.survivalSeconds > existing.survival_seconds ||
            data.score > existing.score);

        if (shouldUpgrade) {
          const { data: upgraded, error: upgradeError } = await supabase
            .from("game_scores")
            .update(rowPayload)
            .eq("id", existing.id)
            .eq("user_id", userId)
            .eq("outcome", "abandoned")
            .select("*")
            .single();
          if (upgradeError) {
            console.error("[gameScoreActions] Erro ao atualizar score abandonado:", upgradeError);
            return {
              success: false,
              message: "Não foi possível atualizar a pontuação no ranking.",
              retryable: true,
            };
          }

          revalidatePath(`/jogos/${data.gameSlug}`);
          revalidatePath("/jogos");

          const upgradedEntry: GameScoreEntry = {
            ...upgraded,
            weapons_used: Array.isArray(upgraded.weapons_used)
              ? upgraded.weapons_used.map(String)
              : [],
          };
          const reward = sushiForRun(data.score - campaignScore, data.stats.skills, data.stats.mutators);
          const result = isNewPersonalBest
            ? "Novo recorde pessoal registrado no ranking!"
            : "Pontuação registrada no ranking!";
          return {
            success: true,
            verified,
            message: !verified
              ? "Partida guardada no seu histórico, mas fora do ranking: os dados não bateram com as regras do jogo."
              : reward > 0 ? `${result} Você ganhou ${formatSnacks(reward)} pelos pontos.` : result,
            entry: upgradedEntry,
            isNewPersonalBest,
          };
        }

        return {
          success: true,
          verified: existing?.verified,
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

    const reward = sushiForRun(data.score - campaignScore, data.stats.skills, data.stats.mutators);
    const result = isNewPersonalBest ? "Novo recorde pessoal registrado no ranking!" : "Pontuação registrada no ranking!";
    return {
      success: true,
      verified,
      message: !verified
        ? "Partida guardada no seu histórico, mas fora do ranking: os dados não bateram com as regras do jogo."
        : reward > 0 ? `${result} Você ganhou ${formatSnacks(reward)} pelos pontos.` : result,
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
const CAREER_RECENT_RUNS = 30;

async function loadCollection(userId: string, gameSlug: string, runs: GameScoreEntry[]) {
  const { data: unlocks } = await getSupabaseAdmin()
    .from("game_unlocks")
    .select("item_id, cost")
    .eq("user_id", userId)
    .eq("game_slug", gameSlug);
  const earned =
    coinsEarned(runs) +
    missionCoins(runs) +
    weeklyRewards(runs) +
    difficultyBonusCoins(runs);
  const spent = (unlocks ?? []).reduce((total, row) => total + row.cost, 0);
  const skinIds = (unlocks ?? [])
    .map((row) => String(row.item_id))
    .filter((id) => id.startsWith("skin:"))
    .map((id) => id.slice(5));
  const skillNodes = sanitizeSkillNodes(
    (unlocks ?? [])
      .map((row) => String(row.item_id))
      .filter((id) => id.startsWith("skill:"))
      .map((id) => id.slice(6))
  );
  return {
    coins: { earned, spent, balance: earned - spent },
    ownedSkins: Array.from(new Set([SKINS[0]!.id, ...skinIds, ...unlockedPrestigeSkins(runs)])),
    skillNodes,
    startWeapons: unlockedStartWeapons(runs) as string[],
    bestiary: computeBestiary(runs),
    missions: missionStatus(runs),
    weekly: weeklyMissions(runs),
  };
}

/** Mesma regra da função game_leaderboard no banco (null quando fora das classificações). */
function boardOf(row: Pick<GameScoreEntry, "challenge_week" | "start_map" | "mode">): GameBoard | null {
  if (row.challenge_week) return row.mode === "campaign" ? "weekly" : null;
  if (row.start_map === MAP_IDS[0] && row.mode === "campaign") return "campaign";
  if (row.start_map === MAP_IDS[0] && row.mode === "endless") return "endless";
  if (row.mode === "endless") return null;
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
      runs: 0,
      campaignVictories: 0,
      playSeconds: 0,
      kills: 0,
      bossesDefeated: 0,
      abandoned: 0,
    };
    let furthestIndex = -1;

    for (const run of runs) {
      if (run.verified === false) continue;
      const board = boardOf(run);
      if (board) {
        const currentBest = best[board];
        if (!currentBest || run.score > currentBest.score) best[board] = run;
      }

      if (board === "campaign" && run.outcome === "victory" &&
          (!best.speedrun || run.survival_seconds < best.speedrun.survival_seconds)) best.speedrun = run;
      if (board === "campaign" && run.outcome === "victory") totals.campaignVictories += 1;
      if (run.outcome === "abandoned") totals.abandoned += 1;

      const reachedIndex = (MAP_IDS as readonly string[]).indexOf(run.reached_map ?? "");
      if (reachedIndex > furthestIndex) furthestIndex = reachedIndex;

    }

    for (const run of distinctAdventures(runs)) {
      totals.runs++;
      totals.playSeconds += run.survival_seconds;
      totals.kills += run.kills;
      totals.bossesDefeated += run.bosses_defeated;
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
        progress: careerProgress(runs),
        season: computeSeasonProgress(runs),
        personalStats: computePersonalStats(runs),
        difficultyRewards: difficultyClearRewards(runs),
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
          "run_id, mode, outcome, start_map, score, verified, created_at, kills, bosses_defeated, survival_seconds, difficulty, challenge_week, loadout, stats"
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
    const balance =
      coinsEarned(runs ?? []) +
      missionCoins(runs ?? []) +
      weeklyRewards(runs ?? []) +
      difficultyBonusCoins(runs ?? []) -
      (unlocks ?? []).reduce((total, row) => total + row.cost, 0);
    if (balance < skin.cost) {
      const missing = formatSnacks(skin.cost - balance);
      return { success: false, message: `Você precisa de mais ${missing} para esse visual.` };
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

/**
 * Desbloqueia um nó permanente da árvore de habilidades usando Lanchaços (Sushis).
 * Valida pré-requisitos e saldo no servidor a partir do histórico verificado.
 */
export async function buySkillNode(gameSlug: string, nodeId: string): Promise<ActionResponse> {
  const { userId } = await auth();
  if (!userId) return { success: false, message: "Entre com sua conta para desbloquear." };
  if (!/^[a-z0-9-]{1,80}$/.test(gameSlug)) return { success: false, message: "Jogo inválido." };
  if (!isSkillNodeId(nodeId)) return { success: false, message: "Habilidade inválida." };

  const node = SKILL_NODE_BY_ID[nodeId];

  try {
    const supabase = getSupabaseAdmin();
    const [{ data: runs, error: runsError }, { data: unlocks, error: unlocksError }] = await Promise.all([
      supabase
        .from("game_scores")
        .select(
          "run_id, mode, outcome, start_map, score, verified, created_at, kills, bosses_defeated, survival_seconds, difficulty, challenge_week, loadout, stats"
        )
        .order("created_at", { ascending: false })
        .eq("game_slug", gameSlug)
        .eq("user_id", userId)
        .limit(CAREER_HISTORY_LIMIT),
      supabase.from("game_unlocks").select("item_id, cost").eq("user_id", userId).eq("game_slug", gameSlug),
    ]);
    if (runsError || unlocksError) {
      console.error("[gameScoreActions] Erro ao ler saldo para árvore:", runsError ?? unlocksError);
      return { success: false, message: "Não foi possível conferir seu saldo." };
    }

    const itemId = `skill:${node.id}`;
    const ownedSkillIds = sanitizeSkillNodes(
      (unlocks ?? [])
        .map((row) => String(row.item_id))
        .filter((id) => id.startsWith("skill:"))
        .map((id) => id.slice(6))
    );
    if (ownedSkillIds.includes(node.id)) {
      return { success: true, message: "Você já desbloqueou essa habilidade." };
    }
    if (node.requires && !ownedSkillIds.includes(node.requires)) {
      const prereq = SKILL_NODE_BY_ID[node.requires];
      return { success: false, message: `Desbloqueie ${prereq.name} antes.` };
    }

    const balance =
      coinsEarned(runs ?? []) +
      missionCoins(runs ?? []) +
      weeklyRewards(runs ?? []) +
      difficultyBonusCoins(runs ?? []) -
      (unlocks ?? []).reduce((total, row) => total + row.cost, 0);
    if (balance < node.cost) {
      const missing = formatSnacks(node.cost - balance);
      return { success: false, message: `Você precisa de mais ${missing} para essa habilidade.` };
    }

    const { error } = await supabase
      .from("game_unlocks")
      .insert({ user_id: userId, game_slug: gameSlug, item_id: itemId, cost: node.cost });
    if (error && error.code !== "23505") {
      console.error("[gameScoreActions] Erro ao gravar habilidade:", error);
      return { success: false, message: "Não foi possível desbloquear a habilidade." };
    }
    return { success: true, message: `${node.name} desbloqueada!` };
  } catch (err) {
    console.error("[gameScoreActions] Exceção ao desbloquear habilidade:", err);
    return { success: false, message: "Erro inesperado ao desbloquear." };
  }
}

/** Contagens públicas sem expor o histórico individual. */
export async function getCommunityStats() {
  const db = getSupabaseAdmin();
  const campaigns = () => db.from("game_scores").select("score", { count: "exact", head: true })
    .eq("game_slug", GAME_SLUG).eq("verified", true).eq("mode", "campaign")
    .eq("start_map", MAP_IDS[0]).is("challenge_week", null);
  const [total, wins] = await Promise.all([campaigns(), campaigns().eq("outcome", "victory")]);
  if (total.error || wins.error) throw new Error("Não foi possível carregar os totais de campanha.");
  return { total: total.count ?? 0, victories: wins.count ?? 0 };
}

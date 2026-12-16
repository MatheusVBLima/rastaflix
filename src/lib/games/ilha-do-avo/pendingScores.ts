import type { SubmitGameScoreInput } from "@/lib/types";

/**
 * Fila local de resultados ainda não confirmados pelo servidor.
 * Sobrevive a queda de rede e a recarga da página; o servidor deduplica por
 * (usuário, runId, modo), então reenviar é sempre seguro.
 */
const STORAGE_KEY = "rastaflix_ilha_do_avo_pending_scores_v1";
const MAX_PENDING = 20;

export interface PendingScore {
  /** Conta que jogou a partida; nunca enviamos o resultado em nome de outra. */
  readonly userId: string;
  readonly payload: SubmitGameScoreInput;
}

function keyOf(item: PendingScore): string {
  return `${item.userId}:${item.payload.runId}:${item.payload.mode}`;
}

function readAll(): PendingScore[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as PendingScore[]) : [];
  } catch {
    return [];
  }
}

function writeAll(items: PendingScore[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(-MAX_PENDING)));
  } catch {
    /* armazenamento indisponível: o envio imediato ainda é tentado */
  }
}

export function addPendingScore(item: PendingScore): void {
  const key = keyOf(item);
  writeAll([...readAll().filter((existing) => keyOf(existing) !== key), item]);
}

export function removePendingScore(item: PendingScore): void {
  const key = keyOf(item);
  writeAll(readAll().filter((existing) => keyOf(existing) !== key));
}

export function listPendingScores(userId: string): PendingScore[] {
  return readAll().filter((item) => item.userId === userId);
}

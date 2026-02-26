import type { BenchmarkState, ComputedGsiState, ComputedPlayer, RawGsiState } from "../shared/types.js";

const IN_PROGRESS_STATE = "DOTA_GAMERULES_STATE_GAME_IN_PROGRESS";

const IDLE_BENCHMARK: BenchmarkState = {
  status: "idle",
  avgGpm: null,
  avgXpm: null
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function normalizePlayer(playerCandidate: Record<string, unknown>): ComputedPlayer {
  return {
    name: asString(playerCandidate.name),
    heroId: asNumber(playerCandidate.hero_id),
    netWorth: asNumber(playerCandidate.net_worth),
    gpm: asNumber(playerCandidate.gpm),
    xpm: asNumber(playerCandidate.xpm)
  };
}

function extractPlayerCandidates(latestState: RawGsiState): Record<string, unknown>[] {
  const candidates: Record<string, unknown>[] = [];
  const root = asRecord(latestState);

  if (!root) {
    return candidates;
  }

  const directPlayer = asRecord(root.player);
  if (directPlayer) {
    candidates.push(directPlayer);
  }

  if (Array.isArray(root.players)) {
    for (const item of root.players) {
      const player = asRecord(item);
      if (player) {
        candidates.push(player);
      }
    }
  } else {
    const playersObject = asRecord(root.players);
    if (playersObject) {
      for (const value of Object.values(playersObject)) {
        const player = asRecord(value);
        if (player) {
          candidates.push(player);
        }
      }
    }
  }

  return candidates;
}

function getPrimaryPlayer(latestState: RawGsiState): ComputedPlayer | null {
  const candidates = extractPlayerCandidates(latestState);
  if (candidates.length === 0) {
    return null;
  }

  return normalizePlayer(candidates[0]);
}

function getRawGameState(latestState: RawGsiState): string | null {
  const root = asRecord(latestState);
  const map = asRecord(root?.map);
  return asString(map?.game_state);
}

function getHeroIdFallback(latestState: RawGsiState): number | null {
  const root = asRecord(latestState);
  const hero = asRecord(root?.hero);
  return hero ? asNumber(hero.id) : null;
}

export function isMatchInProgress(latestState: RawGsiState): boolean {
  return getRawGameState(latestState) === IN_PROGRESS_STATE;
}

export function buildComputedState(params: {
  latestState: RawGsiState;
  benchmark: BenchmarkState;
  benchmarkHeroId: number | null;
}): ComputedGsiState {
  const { latestState, benchmark, benchmarkHeroId } = params;
  const rawGameState = getRawGameState(latestState);
  const matchInProgress = rawGameState === IN_PROGRESS_STATE;

  if (!matchInProgress) {
    return {
      matchInProgress,
      playerFound: false,
      player: null,
      rawGameState,
      benchmark,
      benchmarkHeroId
    };
  }

  const foundPlayer = getPrimaryPlayer(latestState);
  if (foundPlayer && foundPlayer.heroId === null) {
    const fallbackHeroId = getHeroIdFallback(latestState);
    if (fallbackHeroId !== null) {
      foundPlayer.heroId = fallbackHeroId;
    }
  }
  return {
    matchInProgress,
    playerFound: Boolean(foundPlayer),
    player: foundPlayer,
    rawGameState,
    benchmark,
    benchmarkHeroId
  };
}

export function getIdleBenchmark(): BenchmarkState {
  return { ...IDLE_BENCHMARK };
}

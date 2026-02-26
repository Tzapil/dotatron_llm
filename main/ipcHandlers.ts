import { ipcMain } from "electron";
import type { AppStatus, BenchmarkState, ComputedGsiState, OverlayBounds, OverlayMode, PickRecommendation, PingResponse } from "../shared/types.js";
import { buildComputedState, extractEnemyHeroIds, getIdleBenchmark, isPreMatchMode } from "./computed.js";
import { errorMain, logMain, warnMain } from "./logger.js";
import { fetchBenchmarks, fetchPickRecommendations } from "./opendota.js";
import { getLastGsiAt, getLatestGsiState, onLatestGsiStateChanged } from "./server.js";
import type { WindowManager } from "./windowManager.js";

const GSI_CONNECTED_TIMEOUT_MS = 10_000;

let benchmark: BenchmarkState = getIdleBenchmark();
let benchmarkHeroId: number | null = null;
let benchmarkSessionId = 0;
let benchmarkByHeroId = new Map<number, BenchmarkState>();
let pendingHeroes = new Set<number>();
let matchSessionActive = false;
let lastComputedSummary: string | null = null;
let lastAppStatusSummary: string | null = null;
let lastHasLatestState: boolean | null = null;
let recommendations: PickRecommendation[] | null = null;
let recommendationsEnemyKey: string | null = null;
let recommendationsSessionId = 0;

function cloneBenchmark(value: BenchmarkState): BenchmarkState {
  return {
    status: value.status,
    avgGpm: value.avgGpm,
    avgXpm: value.avgXpm
  };
}

function resetBenchmarkSession(): void {
  benchmarkSessionId += 1;
  benchmark = getIdleBenchmark();
  benchmarkHeroId = null;
  benchmarkByHeroId = new Map<number, BenchmarkState>();
  pendingHeroes = new Set<number>();
  logMain("Benchmark", "Benchmark session reset", { benchmarkSessionId });
}

function computeCurrentState(): ComputedGsiState {
  return buildComputedState({
    latestState: getLatestGsiState(),
    benchmark: cloneBenchmark(benchmark),
    benchmarkHeroId,
    recommendations
  });
}

function buildEnemyKey(enemyHeroIds: number[]): string {
  return enemyHeroIds.slice().sort((a, b) => a - b).join(",");
}

function resetRecommendations(): void {
  recommendations = null;
  recommendationsEnemyKey = null;
  recommendationsSessionId += 1;
}

function syncPickRecommendations(): void {
  const latestState = getLatestGsiState();

  if (!isPreMatchMode(latestState)) {
    if (recommendations !== null || recommendationsEnemyKey !== null) {
      logMain("Recommendations", "Match started, clearing prematch recommendations");
    }
    resetRecommendations();
    return;
  }

  const enemyHeroIds = extractEnemyHeroIds(latestState);
  const enemyKey = buildEnemyKey(enemyHeroIds);

  if (enemyHeroIds.length === 0) {
    if (recommendationsEnemyKey !== enemyKey || recommendations !== null) {
      logMain("Recommendations", "Waiting for enemy picks");
      recommendations = null;
      recommendationsEnemyKey = enemyKey;
      recommendationsSessionId += 1;
    }
    return;
  }

  if (enemyKey === recommendationsEnemyKey) {
    return;
  }

  recommendationsEnemyKey = enemyKey;
  recommendationsSessionId += 1;
  const snapshotSessionId = recommendationsSessionId;

  logMain("Recommendations", "Fetching pick recommendations", { enemyHeroIds });
  void fetchPickRecommendations(enemyHeroIds)
    .then((result) => {
      if (snapshotSessionId !== recommendationsSessionId) {
        warnMain("Recommendations", "Ignoring stale recommendation result", { enemyHeroIds });
        return;
      }
      recommendations = result;
      logMain("Recommendations", "Recommendations updated", { count: result?.length ?? 0 });
    })
    .catch((error) => {
      if (snapshotSessionId !== recommendationsSessionId) {
        warnMain("Recommendations", "Ignoring stale recommendation error", { enemyHeroIds });
        return;
      }
      recommendations = null;
      warnMain("Recommendations", "Recommendation fetch failed", { enemyHeroIds, error });
    });
}

function syncBenchmarkState(): void {
  const computed = computeCurrentState();

  logMain("Benchmark", "Syncing benchmark state", { computed });

  if (!computed.matchInProgress) {
    if (matchSessionActive || benchmark.status !== "idle" || benchmarkHeroId !== null) {
      logMain("Benchmark", "Match is not in progress, resetting benchmark state");
      resetBenchmarkSession();
    }
    matchSessionActive = false;
    return;
  }

  if (!matchSessionActive) {
    matchSessionActive = true;
    logMain("Benchmark", "New match session detected, resetting benchmark state");
    resetBenchmarkSession();
  }

  const heroId = computed.player?.heroId ?? null;
  if (heroId === null) {
    if (benchmarkHeroId !== null || benchmark.status !== "idle") {
      logMain("Benchmark", "Hero not available yet, waiting", { previousHeroId: benchmarkHeroId });
    }
    benchmarkHeroId = null;
    benchmark = getIdleBenchmark();
    return;
  }

  benchmarkHeroId = heroId;

  const cached = benchmarkByHeroId.get(heroId);
  if (cached) {
    benchmark = cloneBenchmark(cached);
    logMain("Benchmark", "Using cached benchmark result", { heroId, status: cached.status });
    return;
  }

  if (pendingHeroes.has(heroId)) {
    benchmark = {
      status: "loading",
      avgGpm: null,
      avgXpm: null
    };
    logMain("Benchmark", "Benchmark request already in flight", { heroId });
    return;
  }

  pendingHeroes.add(heroId);
  benchmark = {
    status: "loading",
    avgGpm: null,
    avgXpm: null
  };
  logMain("Benchmark", "Starting benchmark request", { heroId, benchmarkSessionId });
  const snapshotSessionId = benchmarkSessionId;

  void fetchBenchmarks(heroId)
    .then((result) => {
      if (snapshotSessionId !== benchmarkSessionId) {
        warnMain("Benchmark", "Ignoring stale benchmark result", { heroId, snapshotSessionId, benchmarkSessionId });
        return;
      }

      const nextBenchmark: BenchmarkState = result.error
        ? {
            status: "error",
            avgGpm: null,
            avgXpm: null
          }
        : {
            status: "loaded",
            avgGpm: result.avgGpm,
            avgXpm: result.avgXpm
          };

      benchmarkByHeroId.set(heroId, nextBenchmark);

      if (benchmarkHeroId === heroId) {
        benchmark = cloneBenchmark(nextBenchmark);
      }
      logMain("Benchmark", "Benchmark updated", { heroId, status: nextBenchmark.status, avgGpm: nextBenchmark.avgGpm, avgXpm: nextBenchmark.avgXpm });
    })
    .catch((error) => {
      if (snapshotSessionId !== benchmarkSessionId) {
        warnMain("Benchmark", "Ignoring stale benchmark error", { heroId, snapshotSessionId, benchmarkSessionId });
        return;
      }

      const nextBenchmark: BenchmarkState = {
        status: "error",
        avgGpm: null,
        avgXpm: null
      };
      benchmarkByHeroId.set(heroId, nextBenchmark);

      if (benchmarkHeroId === heroId) {
        benchmark = cloneBenchmark(nextBenchmark);
      }
      errorMain("Benchmark", "Benchmark request failed", { heroId, error });
    })
    .finally(() => {
      if (snapshotSessionId === benchmarkSessionId) {
        pendingHeroes.delete(heroId);
        logMain("Benchmark", "Benchmark request finished", { heroId, pendingCount: pendingHeroes.size });
      }
    });
}

function getAppStatus(): AppStatus {
  const lastGsiAt = getLastGsiAt();
  const gsiConnected = lastGsiAt !== null && Date.now() - lastGsiAt <= GSI_CONNECTED_TIMEOUT_MS;

  return {
    gsiConnected,
    lastGsiAt,
    benchmarkStatus: benchmark.status,
    benchmarkHeroId
  };
}

function summarizeComputedState(computed: ComputedGsiState): string {
  return JSON.stringify({
    matchInProgress: computed.matchInProgress,
    playerFound: computed.playerFound,
    playerName: computed.player?.name ?? null,
    heroId: computed.player?.heroId ?? null,
    rawGameState: computed.rawGameState,
    overlayMode: computed.overlayMode,
    recommendationsCount: computed.recommendations?.length ?? 0,
    benchmarkStatus: computed.benchmark.status,
    benchmarkHeroId: computed.benchmarkHeroId
  });
}

function summarizeAppStatus(status: AppStatus): string {
  return JSON.stringify({
    gsiConnected: status.gsiConnected,
    benchmarkStatus: status.benchmarkStatus,
    benchmarkHeroId: status.benchmarkHeroId,
    hasLastGsiAt: status.lastGsiAt !== null
  });
}

function collectPlayerNamesFromState(state: unknown): string[] {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    return [];
  }

  const root = state as Record<string, unknown>;
  const names: string[] = [];

  const directPlayer = root.player;
  if (directPlayer && typeof directPlayer === "object" && !Array.isArray(directPlayer)) {
    const directName = (directPlayer as Record<string, unknown>).name;
    if (typeof directName === "string" && directName.trim()) {
      names.push(directName);
    }
  }

  const players = root.players;
  if (Array.isArray(players)) {
    for (const item of players) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const name = (item as Record<string, unknown>).name;
        if (typeof name === "string" && name.trim()) {
          names.push(name);
        }
      }
    }
  } else if (players && typeof players === "object") {
    for (const item of Object.values(players as Record<string, unknown>)) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const name = (item as Record<string, unknown>).name;
        if (typeof name === "string" && name.trim()) {
          names.push(name);
        }
      }
    }
  }

  return names;
}

function normalizeOverlayMode(payload: unknown): OverlayMode {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { clickThrough: true };
  }

  const clickThroughValue = (payload as Record<string, unknown>).clickThrough;
  return {
    clickThrough: Boolean(clickThroughValue)
  };
}

function normalizePosition(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function registerIpcHandlers(windowManager: WindowManager): void {
  onLatestGsiStateChanged(() => {
    logMain("IPC", "GSI state changed event received");
    syncBenchmarkState();
    syncPickRecommendations();
  });

  logMain("IPC", "Registering IPC handlers");

  ipcMain.handle("app:ping", (): PingResponse => {
    logMain("IPC", "app:ping");
    return { ok: true };
  });

  ipcMain.handle("app:getStatus", (): AppStatus => {
    const status = getAppStatus();
    const summary = summarizeAppStatus(status);
    if (summary !== lastAppStatusSummary) {
      logMain("IPC", "app:getStatus changed", status);
      lastAppStatusSummary = summary;
    }
    return status;
  });

  ipcMain.handle("gsi:getLatestState", () => {
    const state = getLatestGsiState();
    const hasState = state !== null;
    if (hasState !== lastHasLatestState) {
      logMain("IPC", "gsi:getLatestState changed", { hasState });
      lastHasLatestState = hasState;
    }
    return state;
  });

  ipcMain.handle("gsi:getComputed", (): ComputedGsiState => {
    syncBenchmarkState();
    syncPickRecommendations();
    const computed = computeCurrentState();
    const summary = summarizeComputedState(computed);
    if (summary !== lastComputedSummary) {
      logMain("IPC", "gsi:getComputed changed", computed);
      if (computed.matchInProgress && !computed.playerFound) {
        const availablePlayerNames = collectPlayerNamesFromState(getLatestGsiState());
        warnMain("IPC", "Player not found in match", { availablePlayerNames });
      }
      lastComputedSummary = summary;
    }
    return computed;
  });

  ipcMain.handle("overlay:getMode", (): OverlayMode => {
    const mode = windowManager.getOverlayMode();
    logMain("IPC", "overlay:getMode", mode);
    return mode;
  });
  ipcMain.handle("overlay:setMode", (_event, mode: unknown): OverlayMode => {
    const normalized = normalizeOverlayMode(mode);
    logMain("IPC", "overlay:setMode", { input: mode, normalized });
    return windowManager.setOverlayClickThrough(normalized.clickThrough);
  });

  ipcMain.handle("overlay:setPosition", (_event, x: unknown, y: unknown): OverlayBounds | null => {
    const normalizedX = normalizePosition(x);
    const normalizedY = normalizePosition(y);
    const bounds = windowManager.setOverlayPosition(normalizedX, normalizedY);
    logMain("IPC", "overlay:setPosition", { x: normalizedX, y: normalizedY, applied: bounds !== null });
    return bounds;
  });
  ipcMain.handle("overlay:getBounds", (): OverlayBounds | null => {
    const bounds = windowManager.getOverlayBounds();
    logMain("IPC", "overlay:getBounds", { hasBounds: bounds !== null, bounds });
    return bounds;
  });
}

import { useEffect, useRef, useState } from "react";
import type { ComputedGsiState, OverlayPhase, PickRecommendation } from "../../shared/types";
import { ipc } from "../ipc";
import { errorRenderer, logRenderer } from "../logger";
import { formatDiffValue, formatMetricValue, type DiffSign } from "./formatters";

export type OverlayDataState = "waiting_match" | "waiting_player" | "prematch" | "ready";

export interface RecommendedPickView {
  heroName: string;
  avgWinrate: string;
}

export interface OverlayViewData {
  state: OverlayDataState;
  overlayMode: OverlayPhase;
  recommendedPicks: RecommendedPickView[] | null;
  netWorthDisplay: string;
  gpmDisplay: string;
  xpmDisplay: string;
  avgGpmDisplay: string;
  avgXpmDisplay: string;
  diffGpmDisplay: string;
  diffXpmDisplay: string;
  diffGpmSign: DiffSign;
  diffXpmSign: DiffSign;
}

const POLL_INTERVAL_MS = 2000;

const INITIAL_VIEW_DATA: OverlayViewData = {
  state: "waiting_match",
  overlayMode: "prematch",
  recommendedPicks: null,
  netWorthDisplay: "—",
  gpmDisplay: "—",
  xpmDisplay: "—",
  avgGpmDisplay: "—",
  avgXpmDisplay: "—",
  diffGpmDisplay: "—",
  diffXpmDisplay: "—",
  diffGpmSign: "neutral",
  diffXpmSign: "neutral"
};

function formatRecommendations(recommendations: PickRecommendation[] | null): RecommendedPickView[] | null {
  if (!recommendations || recommendations.length === 0) {
    return null;
  }

  return recommendations.map((pick) => ({
    heroName: pick.heroName,
    avgWinrate: `${pick.avgWinrate.toFixed(1)}%`
  }));
}

function buildOverlayData(computed: ComputedGsiState): OverlayViewData {
  if (!computed.rawGameState) {
    return { ...INITIAL_VIEW_DATA, state: "waiting_match", overlayMode: computed.overlayMode };
  }

  if (computed.overlayMode === "prematch") {
    return {
      ...INITIAL_VIEW_DATA,
      state: "prematch",
      overlayMode: computed.overlayMode,
      recommendedPicks: formatRecommendations(computed.recommendations)
    };
  }

  if (!computed.matchInProgress) {
    return { ...INITIAL_VIEW_DATA, state: "waiting_match", overlayMode: computed.overlayMode };
  }

  if (!computed.playerFound || !computed.player) {
    return { ...INITIAL_VIEW_DATA, state: "waiting_player", overlayMode: computed.overlayMode };
  }

  const avgGpm = computed.benchmark.avgGpm;
  const avgXpm = computed.benchmark.avgXpm;
  const diffGpm = formatDiffValue(computed.player.gpm, avgGpm);
  const diffXpm = formatDiffValue(computed.player.xpm, avgXpm);

  return {
    state: "ready",
    overlayMode: computed.overlayMode,
    recommendedPicks: null,
    netWorthDisplay: formatMetricValue(computed.player.netWorth),
    gpmDisplay: formatMetricValue(computed.player.gpm),
    xpmDisplay: formatMetricValue(computed.player.xpm),
    avgGpmDisplay: formatMetricValue(avgGpm),
    avgXpmDisplay: formatMetricValue(avgXpm),
    diffGpmDisplay: diffGpm.value,
    diffXpmDisplay: diffXpm.value,
    diffGpmSign: diffGpm.sign,
    diffXpmSign: diffXpm.sign
  };
}

export function useGameData(): OverlayViewData {
  const [viewData, setViewData] = useState<OverlayViewData>(INITIAL_VIEW_DATA);
  const lastSummaryRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    logRenderer("useGameData", `Hook mounted, starting ${POLL_INTERVAL_MS}ms polling`);

    const load = async (): Promise<void> => {
      try {
        const computed = await ipc.gsiGetComputed();
        const summary = JSON.stringify({
          matchInProgress: computed.matchInProgress,
          playerFound: computed.playerFound,
          playerName: computed.player?.name ?? null,
          heroId: computed.player?.heroId ?? null,
          benchmarkStatus: computed.benchmark.status,
          overlayMode: computed.overlayMode,
          recommendationsCount: computed.recommendations?.length ?? 0
        });
        if (summary !== lastSummaryRef.current) {
          logRenderer("useGameData", "Computed state changed", computed);
          lastSummaryRef.current = summary;
        }
        if (!cancelled) {
          setViewData(buildOverlayData(computed));
        }
      } catch (error) {
        errorRenderer("useGameData", "Failed to load computed state", error);
        if (!cancelled) {
          setViewData({ ...INITIAL_VIEW_DATA, state: "waiting_match" });
        }
      }
    };

    void load();
    const intervalId = window.setInterval(() => {
      void load();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      logRenderer("useGameData", "Hook unmounted, polling stopped");
    };
  }, []);

  return viewData;
}

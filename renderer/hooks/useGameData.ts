import { useEffect, useRef, useState } from "react";
import type { ComputedGsiState } from "../../shared/types";
import { ipc } from "../ipc";
import { errorRenderer, logRenderer } from "../logger";
import { formatDiffValue, formatMetricValue, type DiffSign } from "./formatters";

export type OverlayDataState = "waiting_match" | "waiting_player" | "ready";

export interface OverlayViewData {
  state: OverlayDataState;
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

const INITIAL_VIEW_DATA: OverlayViewData = {
  state: "waiting_match",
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

function buildOverlayData(computed: ComputedGsiState): OverlayViewData {
  if (!computed.matchInProgress) {
    return { ...INITIAL_VIEW_DATA, state: "waiting_match" };
  }

  if (!computed.playerFound || !computed.player) {
    return { ...INITIAL_VIEW_DATA, state: "waiting_player" };
  }

  const avgGpm = computed.benchmark.avgGpm;
  const avgXpm = computed.benchmark.avgXpm;
  const diffGpm = formatDiffValue(computed.player.gpm, avgGpm);
  const diffXpm = formatDiffValue(computed.player.xpm, avgXpm);

  return {
    state: "ready",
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
    logRenderer("useGameData", "Hook mounted, starting 10s polling");

    const load = async (): Promise<void> => {
      try {
        const computed = await ipc.gsiGetComputed();
        const summary = JSON.stringify({
          matchInProgress: computed.matchInProgress,
          playerFound: computed.playerFound,
          playerName: computed.player?.name ?? null,
          heroId: computed.player?.heroId ?? null,
          benchmarkStatus: computed.benchmark.status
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
    }, 10_000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      logRenderer("useGameData", "Hook unmounted, polling stopped");
    };
  }, []);

  return viewData;
}

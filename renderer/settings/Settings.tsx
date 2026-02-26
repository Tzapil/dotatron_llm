import { useEffect, useMemo, useRef, useState } from "react";
import type { AppStatus, ComputedGsiState } from "../../shared/types";
import { ipc } from "../ipc";
import { errorRenderer, logRenderer } from "../logger";

function formatBenchmarkStatus(status: AppStatus["benchmarkStatus"] | null): string {
  if (status === "loaded") {
    return "Loaded";
  }
  if (status === "loading") {
    return "Loading";
  }
  if (status === "error") {
    return "Error";
  }
  return "Idle";
}

function formatLastUpdate(lastGsiAt: number | null): string {
  if (lastGsiAt === null) {
    return "—";
  }

  const diffSeconds = Math.max(0, Math.floor((Date.now() - lastGsiAt) / 1000));
  return `${diffSeconds} sec ago`;
}

function getMatchMessage(computed: ComputedGsiState | null): string {
  if (!computed || !computed.matchInProgress) {
    return "Waiting for match...";
  }

  if (!computed.playerFound) {
    return "Waiting for player...";
  }

  return "Player found";
}

export function Settings(): JSX.Element {
  const [pingStatus, setPingStatus] = useState<"unknown" | "ok" | "error">("unknown");
  const [appStatus, setAppStatus] = useState<AppStatus | null>(null);
  const [computedState, setComputedState] = useState<ComputedGsiState | null>(null);
  const [hasLatestState, setHasLatestState] = useState(false);
  const lastRefreshSummaryRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    logRenderer("Settings", "Settings mounted");

    const init = async (): Promise<void> => {
      try {
        const pingResponse = await ipc.appPing();
        if (cancelled) {
          return;
        }
        setPingStatus(pingResponse.ok ? "ok" : "error");
        logRenderer("Settings", "Initial data loaded", { pingOk: pingResponse.ok });
      } catch {
        if (!cancelled) {
          setPingStatus("error");
        }
        errorRenderer("Settings", "Failed to initialize settings screen");
      }
    };

    void init();

    return () => {
      cancelled = true;
      logRenderer("Settings", "Settings init effect cleaned up");
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const refresh = async (): Promise<void> => {
      try {
        const [status, latestState, computed] = await Promise.all([
          ipc.appGetStatus(),
          ipc.gsiGetLatestState(),
          ipc.gsiGetComputed()
        ]);

        if (cancelled) {
          return;
        }

        setAppStatus(status);
        setHasLatestState(latestState !== null);
        setComputedState(computed);
        const summary = JSON.stringify({
          gsiConnected: status.gsiConnected,
          hasLatestState: latestState !== null,
          benchmarkStatus: status.benchmarkStatus,
          playerFound: computed.playerFound,
          matchInProgress: computed.matchInProgress,
          heroId: computed.player?.heroId ?? null
        });
        if (summary !== lastRefreshSummaryRef.current) {
          logRenderer("Settings", "Status refresh changed", {
            appStatus: status,
            computed
          });
          lastRefreshSummaryRef.current = summary;
        }
      } catch {
        if (!cancelled) {
          setAppStatus((current) => current ?? null);
        }
        errorRenderer("Settings", "Status refresh failed");
      }
    };

    void refresh();
    const intervalId = window.setInterval(() => {
      void refresh();
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      logRenderer("Settings", "Status polling stopped");
    };
  }, []);

  const onResetOverlayPosition = async (): Promise<void> => {
    try {
      window.localStorage.removeItem("overlay_position");
      await ipc.overlaySetPosition(0, 0);
      logRenderer("Settings", "Overlay position reset to 0,0");
    } catch (error) {
      errorRenderer("Settings", "Failed to reset overlay position", error);
    }
  };

  const heroIdText = useMemo(() => {
    const heroId = computedState?.player?.heroId ?? appStatus?.benchmarkHeroId ?? null;
    return heroId === null ? "—" : String(heroId);
  }, [appStatus?.benchmarkHeroId, computedState?.player?.heroId]);

  return (
    <main className="settings-root">
      <h1>Dota 2 Overlay Settings</h1>

      <section className="settings-card">
        <h2>Status</h2>
        <p>IPC Ping: {pingStatus === "ok" ? "OK" : pingStatus === "error" ? "Error" : "Unknown"}</p>
        <p>GSI: {appStatus?.gsiConnected ? "Connected" : "Not connected"}</p>
        <p>Last update: {formatLastUpdate(appStatus?.lastGsiAt ?? null)}</p>
        <p>Last state received: {hasLatestState ? "yes" : "no"}</p>
        <p>Match state: {getMatchMessage(computedState)}</p>
        <p>Benchmark: {formatBenchmarkStatus(appStatus?.benchmarkStatus ?? null)}</p>
        <p>Hero ID: {heroIdText}</p>
      </section>

      <section className="settings-card">
        <h2>Hotkey</h2>
        <p>Alt + O</p>
        <button type="button" className="secondary-button" onClick={onResetOverlayPosition}>
          Reset overlay position
        </button>
      </section>
    </main>
  );
}

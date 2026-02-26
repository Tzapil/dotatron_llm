import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useGameData, type RecommendedPickView } from "../hooks/useGameData";
import { ipc } from "../ipc";
import { errorRenderer, logRenderer } from "../logger";
import styles from "./Overlay.module.css";

const OVERLAY_POSITION_STORAGE_KEY = "overlay_position";

interface DragState {
  offsetX: number;
  offsetY: number;
  lastX: number;
  lastY: number;
}

function getDiffClassName(sign: "positive" | "negative" | "neutral"): string {
  if (sign === "positive") {
    return styles.positive;
  }
  if (sign === "negative") {
    return styles.negative;
  }
  return styles.neutral;
}

function readStoredPosition(): { x: number; y: number } | null {
  const raw = window.localStorage.getItem(OVERLAY_POSITION_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
    if (typeof parsed.x === "number" && Number.isFinite(parsed.x) && typeof parsed.y === "number" && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // Ignore invalid localStorage data.
  }

  return null;
}

function savePosition(x: number, y: number): void {
  window.localStorage.setItem(
    OVERLAY_POSITION_STORAGE_KEY,
    JSON.stringify({
      x: Math.round(x),
      y: Math.round(y)
    })
  );
}

function RecommendedPicksPanel({ recommendations }: { recommendations: RecommendedPickView[] | null }): JSX.Element {
  if (!recommendations || recommendations.length === 0) {
    return <p className={styles.waiting}>Waiting for enemy picks...</p>;
  }

  return (
    <div className={styles.recommendations}>
      <p className={styles.sectionTitle}>Recommended picks:</p>
      {recommendations.map((pick, index) => (
        <div className={styles.recommendationRow} key={`${pick.heroName}-${index}`}>
          <span className={styles.label}>{index + 1}. {pick.heroName}</span>
          <span className={styles.value}>{pick.avgWinrate}</span>
        </div>
      ))}
    </div>
  );
}

export function Overlay(): JSX.Element {
  const data = useGameData();
  const [clickThrough, setClickThrough] = useState(true);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    let cancelled = false;
    logRenderer("Overlay", "Overlay mounted");

    const loadMode = async (): Promise<void> => {
      try {
        const mode = await ipc.overlayGetMode();
        if (!cancelled) {
          setClickThrough(mode.clickThrough);
          logRenderer("Overlay", "Initial overlay mode loaded", mode);
        }
      } catch (error) {
        errorRenderer("Overlay", "Failed to load overlay mode", error);
        if (!cancelled) {
          setClickThrough(true);
        }
      }
    };

    void loadMode();
    const unsubscribe = window.electronAPI.onOverlayModeChanged((mode) => {
      logRenderer("Overlay", "Received overlay mode change from main", mode);
      setClickThrough(mode.clickThrough);
    });

    return () => {
      cancelled = true;
      unsubscribe();
      logRenderer("Overlay", "Overlay unmounted");
    };
  }, []);

  useEffect(() => {
    const position = readStoredPosition();
    if (position) {
      logRenderer("Overlay", "Applying stored overlay position", position);
      void ipc.overlaySetPosition(position.x, position.y);
    } else {
      logRenderer("Overlay", "No stored overlay position found");
    }
  }, []);

  useEffect(() => {
    const onMouseMove = (event: MouseEvent): void => {
      const drag = dragRef.current;
      if (!drag) {
        return;
      }

      const nextX = event.screenX - drag.offsetX;
      const nextY = event.screenY - drag.offsetY;
      drag.lastX = nextX;
      drag.lastY = nextY;

      void ipc.overlaySetPosition(nextX, nextY);
    };

    const onMouseUp = (): void => {
      const drag = dragRef.current;
      if (!drag) {
        return;
      }

      savePosition(drag.lastX, drag.lastY);
      logRenderer("Overlay", "Drag ended, position saved", { x: drag.lastX, y: drag.lastY });
      dragRef.current = null;
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  useEffect(() => {
    if (clickThrough) {
      logRenderer("Overlay", "Click-through enabled, drag disabled");
      dragRef.current = null;
    } else {
      logRenderer("Overlay", "Interactive mode enabled, drag allowed");
    }
  }, [clickThrough]);

  const onMouseDown = async (event: ReactMouseEvent<HTMLDivElement>): Promise<void> => {
    if (clickThrough) {
      return;
    }

    event.preventDefault();
    try {
      const bounds = await ipc.overlayGetBounds();
      if (!bounds) {
        logRenderer("Overlay", "Drag start ignored: bounds unavailable");
        return;
      }

      dragRef.current = {
        offsetX: event.screenX - bounds.x,
        offsetY: event.screenY - bounds.y,
        lastX: bounds.x,
        lastY: bounds.y
      };
      logRenderer("Overlay", "Drag started", bounds);
    } catch (error) {
      errorRenderer("Overlay", "Failed to start drag", error);
      dragRef.current = null;
    }
  };

  const containerClassName = clickThrough ? styles.container : `${styles.container} ${styles.interactive}`;

  if (data.state === "waiting_match") {
    return (
      <div className={containerClassName} onMouseDown={onMouseDown}>
        <p className={styles.waiting}>Waiting for match...</p>
      </div>
    );
  }

  if (data.state === "waiting_player") {
    return (
      <div className={containerClassName} onMouseDown={onMouseDown}>
        <p className={styles.waiting}>Waiting for player...</p>
      </div>
    );
  }

  if (data.state === "prematch") {
    return (
      <div className={containerClassName} onMouseDown={onMouseDown}>
        <RecommendedPicksPanel recommendations={data.recommendedPicks} />
      </div>
    );
  }

  return (
    <div className={containerClassName} onMouseDown={onMouseDown}>
      <div className={styles.row}>
        <span className={styles.label}>Networth:</span>
        <span className={styles.value}>{data.netWorthDisplay}</span>
      </div>

      <div className={styles.separator} />

      <div className={styles.row}>
        <span className={styles.label}>GPM:</span>
        <span className={styles.value}>{data.gpmDisplay}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Avg GPM:</span>
        <span className={styles.value}>{data.avgGpmDisplay}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Diff:</span>
        <span className={`${styles.value} ${getDiffClassName(data.diffGpmSign)}`}>{data.diffGpmDisplay}</span>
      </div>

      <div className={styles.separator} />

      <div className={styles.row}>
        <span className={styles.label}>XPM:</span>
        <span className={styles.value}>{data.xpmDisplay}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Avg XPM:</span>
        <span className={styles.value}>{data.avgXpmDisplay}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Diff:</span>
        <span className={`${styles.value} ${getDiffClassName(data.diffXpmSign)}`}>{data.diffXpmDisplay}</span>
      </div>
    </div>
  );
}

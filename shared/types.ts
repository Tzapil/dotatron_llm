export interface PingResponse {
  ok: true;
}

export type BenchmarkStatus = "idle" | "loading" | "loaded" | "error";

export interface BenchmarkState {
  status: BenchmarkStatus;
  avgGpm: number | null;
  avgXpm: number | null;
}

export interface AppStatus {
  gsiConnected: boolean;
  lastGsiAt: number | null;
  benchmarkStatus: BenchmarkStatus;
  benchmarkHeroId: number | null;
}

export interface ComputedPlayer {
  name: string | null;
  heroId: number | null;
  netWorth: number | null;
  gpm: number | null;
  xpm: number | null;
}

export type OverlayPhase = "prematch" | "in_game";

export interface PickRecommendation {
  heroName: string;
  avgWinrate: number;
}

export interface ComputedGsiState {
  matchInProgress: boolean;
  playerFound: boolean;
  player: ComputedPlayer | null;
  rawGameState: string | null;
  overlayMode: OverlayPhase;
  recommendations: PickRecommendation[] | null;
  benchmark: BenchmarkState;
  benchmarkHeroId: number | null;
}

export interface OverlayMode {
  clickThrough: boolean;
}

export interface OverlayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type RawGsiState = Record<string, unknown> | null;

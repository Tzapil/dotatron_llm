import type { OverlayMode } from "../shared/types";

interface ElectronApi {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  onOverlayModeChanged: (listener: (mode: OverlayMode) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronApi;
  }
}

export {};

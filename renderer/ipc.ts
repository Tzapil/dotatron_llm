import type {
  AppStatus,
  ComputedGsiState,
  OverlayBounds,
  OverlayMode,
  PingResponse,
  RawGsiState
} from "../shared/types";
import { errorRenderer } from "./logger";

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  try {
    console.log("[IPC invoke] channel:", channel, "args:", args);
    const result = await window.electronAPI.invoke(channel, ...args);
    console.log("[IPC invoke] result:", result);
    return result as T;
  } catch (error) {
    errorRenderer("IPC", `invoke failed for ${channel}` , { args, error });
    throw error;
  }
}

export const ipc = {
  appPing: (): Promise<PingResponse> => invoke<PingResponse>("app:ping"),
  appGetStatus: (): Promise<AppStatus> => invoke<AppStatus>("app:getStatus"),
  gsiGetLatestState: (): Promise<RawGsiState> => invoke<RawGsiState>("gsi:getLatestState"),
  gsiGetComputed: (): Promise<ComputedGsiState> => invoke<ComputedGsiState>("gsi:getComputed"),
  overlayGetMode: (): Promise<OverlayMode> => invoke<OverlayMode>("overlay:getMode"),
  overlaySetMode: (mode: OverlayMode): Promise<OverlayMode> => invoke<OverlayMode>("overlay:setMode", mode),
  overlaySetPosition: (x: number, y: number): Promise<OverlayBounds | null> =>
    invoke<OverlayBounds | null>("overlay:setPosition", x, y),
  overlayGetBounds: (): Promise<OverlayBounds | null> => invoke<OverlayBounds | null>("overlay:getBounds")
};

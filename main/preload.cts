import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { OverlayMode } from "../shared/types.js";

type OverlayModeListener = (mode: OverlayMode) => void;

const electronApi = {
  invoke: (channel: string, ...args: unknown[]): Promise<unknown> => ipcRenderer.invoke(channel, ...args),
  onOverlayModeChanged: (listener: OverlayModeListener): (() => void) => {
    const wrapped = (_event: IpcRendererEvent, mode: OverlayMode) => {
      listener(mode);
    };
    ipcRenderer.on("overlay:modeChanged", wrapped);
    return () => {
      ipcRenderer.removeListener("overlay:modeChanged", wrapped);
    };
  }
};

contextBridge.exposeInMainWorld("electronAPI", electronApi);

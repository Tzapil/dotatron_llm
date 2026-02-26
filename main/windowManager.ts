import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow } from "electron";
import type { OverlayBounds, OverlayMode } from "../shared/types.js";
import { logMain, warnMain } from "./logger.js";

const DEV_SERVER_URL = "http://127.0.0.1:5173";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEBUG_OVERLAY_UI = process.env.OVERLAY_DEBUG_UI === "1";

function isDevMode(): boolean {
  if (process.env.NODE_ENV) {
    return process.env.NODE_ENV !== "production";
  }
  return !app.isPackaged;
}

function getPreloadPath(): string {
  return path.join(__dirname, "preload.cjs");
}

function getRendererFile(filename: string): string {
  return path.join(__dirname, "..", "..", "renderer", filename);
}

export class WindowManager {
  private overlayWindow: BrowserWindow | null = null;
  private settingsWindow: BrowserWindow | null = null;
  private clickThrough = true;

  createWindows(): void {
    logMain("WindowManager", "createWindows called");
    this.createOverlayWindow();
    this.createSettingsWindow();
  }

  getOverlayWindow(): BrowserWindow | null {
    return this.overlayWindow;
  }

  getSettingsWindow(): BrowserWindow | null {
    return this.settingsWindow;
  }

  getOverlayMode(): OverlayMode {
    return { clickThrough: this.clickThrough };
  }

  setOverlayClickThrough(nextMode: boolean): OverlayMode {
    this.clickThrough = nextMode;
    const overlay = this.overlayWindow;
    if (!overlay || overlay.isDestroyed()) {
      warnMain("WindowManager", "setOverlayClickThrough ignored: overlay window missing");
      return this.getOverlayMode();
    }

    overlay.setIgnoreMouseEvents(this.clickThrough, { forward: true });
    overlay.webContents.send("overlay:modeChanged", this.getOverlayMode());
    logMain("WindowManager", "Overlay click-through mode changed", this.getOverlayMode());
    return this.getOverlayMode();
  }

  toggleOverlayClickThrough(): OverlayMode {
    return this.setOverlayClickThrough(!this.clickThrough);
  }

  setOverlayPosition(x: number, y: number): OverlayBounds | null {
    const overlay = this.overlayWindow;
    if (!overlay || overlay.isDestroyed()) {
      warnMain("WindowManager", "setOverlayPosition ignored: overlay window missing");
      return null;
    }

    const nextX = Math.round(x);
    const nextY = Math.round(y);
    overlay.setPosition(nextX, nextY);

    const bounds = overlay.getBounds();
    const normalizedBounds = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height
    };
    logMain("WindowManager", "Overlay position updated", normalizedBounds);
    return normalizedBounds;
  }

  getOverlayBounds(): OverlayBounds | null {
    const overlay = this.overlayWindow;
    if (!overlay || overlay.isDestroyed()) {
      return null;
    }

    const bounds = overlay.getBounds();
    const normalizedBounds = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height
    };
    return normalizedBounds;
  }

  private createOverlayWindow(): void {
    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
      return;
    }

    this.overlayWindow = new BrowserWindow({
      width: 300,
      height: 220,
      x: 0,
      y: 0,
      show: true,
      alwaysOnTop: true,
      transparent: !DEBUG_OVERLAY_UI,
      frame: false,
      resizable: false,
      autoHideMenuBar: true,
      skipTaskbar: !DEBUG_OVERLAY_UI,
      backgroundColor: DEBUG_OVERLAY_UI ? "#202733" : "#00000000",
      webPreferences: {
        preload: getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    this.overlayWindow.setMenuBarVisibility(false);

    this.overlayWindow.on("closed", () => {
      logMain("WindowManager", "Overlay window closed");
      this.overlayWindow = null;
    });

    if (isDevMode()) {
      logMain("WindowManager", "Loading overlay URL (dev)", { url: `${DEV_SERVER_URL}/overlay.html` });
      this.overlayWindow.loadURL(`${DEV_SERVER_URL}/overlay.html`);
      this.overlayWindow.webContents.openDevTools({ mode: "detach" });
    } else {
      logMain("WindowManager", "Loading overlay file (prod)", { file: getRendererFile("overlay.html") });
      this.overlayWindow.loadFile(getRendererFile("overlay.html"));
    }

    this.overlayWindow.setAlwaysOnTop(true, "screen-saver");
    this.overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

    if (DEBUG_OVERLAY_UI) {
      this.setOverlayClickThrough(false);
      logMain("WindowManager", "Overlay debug UI enabled");
    } else {
      this.setOverlayClickThrough(true);
    }
  }

  private createSettingsWindow(): void {
    if (this.settingsWindow && !this.settingsWindow.isDestroyed()) {
      return;
    }

    this.settingsWindow = new BrowserWindow({
      width: 480,
      height: 520,
      show: true,
      autoHideMenuBar: true,
      webPreferences: {
        preload: getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    this.settingsWindow.on("closed", () => {
      logMain("WindowManager", "Settings window closed");
      this.settingsWindow = null;
      app.quit();
    });

    if (isDevMode()) {
      logMain("WindowManager", "Loading settings URL (dev)", { url: `${DEV_SERVER_URL}/settings.html` });
      this.settingsWindow.loadURL(`${DEV_SERVER_URL}/settings.html`);
      this.settingsWindow.webContents.openDevTools({ mode: "detach" });
    } else {
      logMain("WindowManager", "Loading settings file (prod)", { file: getRendererFile("settings.html") });
      this.settingsWindow.loadFile(getRendererFile("settings.html"));
    }
  }
}

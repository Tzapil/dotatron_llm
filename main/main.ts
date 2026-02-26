import { app, globalShortcut } from "electron";
import { registerIpcHandlers } from "./ipcHandlers.js";
import { errorMain, logMain } from "./logger.js";
import { startGsiServer, stopGsiServer } from "./server.js";
import { WindowManager } from "./windowManager.js";

const windowManager = new WindowManager();
let ipcRegistered = false;

function registerGlobalShortcuts(): void {
  const success = globalShortcut.register("Alt+O", () => {
    logMain("Shortcut", "Alt+O pressed, toggling overlay mode");
    windowManager.toggleOverlayClickThrough();
  });

  if (success) {
    logMain("Shortcut", "Global shortcut Alt+O registered");
  } else {
    errorMain("Shortcut", "Failed to register global shortcut Alt+O");
  }
}

function boot(): void {
  logMain("Boot", "Creating windows");
  windowManager.createWindows();

  if (!ipcRegistered) {
    logMain("Boot", "Registering IPC handlers");
    registerIpcHandlers(windowManager);
    ipcRegistered = true;
  }

  logMain("Boot", "Starting GSI server");
  startGsiServer();
  registerGlobalShortcuts();
}

app.whenReady().then(() => {
  logMain("Lifecycle", "Electron app is ready");
  boot();

  app.on("activate", () => {
    logMain("Lifecycle", "App activate event");
    if (app.isReady() && !windowManager.getOverlayWindow() && !windowManager.getSettingsWindow()) {
      logMain("Lifecycle", "No windows found, recreating");
      windowManager.createWindows();
    }
  });
});

app.on("will-quit", () => {
  logMain("Lifecycle", "App will quit, cleaning up");
  globalShortcut.unregisterAll();
  stopGsiServer();
});

app.on("window-all-closed", () => {
  logMain("Lifecycle", "All windows closed");
  if (process.platform !== "darwin") {
    app.quit();
  }
});

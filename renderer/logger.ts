type Level = "INFO" | "WARN" | "ERROR";

function isDebugEnabled(): boolean {
  try {
    return window.localStorage.getItem("overlay_debug") !== "0";
  } catch {
    return true;
  }
}

function emit(level: Level, scope: string, message: string, meta?: unknown): void {
  if (!isDebugEnabled()) {
    return;
  }

  const stamp = new Date().toISOString();
  const prefix = `[${stamp}] [RENDERER] [${level}] [${scope}]`;

  if (meta === undefined) {
    if (level === "ERROR") {
      console.error(`${prefix} ${message}`);
      return;
    }

    if (level === "WARN") {
      console.warn(`${prefix} ${message}`);
      return;
    }

    console.log(`${prefix} ${message}`);
    return;
  }

  if (level === "ERROR") {
    console.error(`${prefix} ${message}`, meta);
    return;
  }

  if (level === "WARN") {
    console.warn(`${prefix} ${message}`, meta);
    return;
  }

  console.log(`${prefix} ${message}`, meta);
}

export function logRenderer(scope: string, message: string, meta?: unknown): void {
  emit("INFO", scope, message, meta);
}

export function warnRenderer(scope: string, message: string, meta?: unknown): void {
  emit("WARN", scope, message, meta);
}

export function errorRenderer(scope: string, message: string, meta?: unknown): void {
  emit("ERROR", scope, message, meta);
}

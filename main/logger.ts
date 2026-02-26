type Level = "INFO" | "WARN" | "ERROR";

const isDebugEnabled = process.env.OVERLAY_DEBUG !== "0";

function emit(level: Level, scope: string, message: string, meta?: unknown): void {
  if (!isDebugEnabled) {
    return;
  }

  const stamp = new Date().toISOString();
  const prefix = `[${stamp}] [MAIN] [${level}] [${scope}]`;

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

export function logMain(scope: string, message: string, meta?: unknown): void {
  emit("INFO", scope, message, meta);
}

export function warnMain(scope: string, message: string, meta?: unknown): void {
  emit("WARN", scope, message, meta);
}

export function errorMain(scope: string, message: string, meta?: unknown): void {
  emit("ERROR", scope, message, meta);
}

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { errorMain, logMain, warnMain } from "./logger.js";
import type { RawGsiState } from "../shared/types.js";
import { log } from "node:console";

const GSI_HOST = "127.0.0.1";
const GSI_PORT = 4001;
const MAX_BODY_SIZE_BYTES = 1_000_000;

let serverInstance: Server | null = null;
let latestState: RawGsiState = null;
let lastGsiAt: number | null = null;
const stateListeners = new Set<(nextState: RawGsiState) => void>();
let requestCounter = 0;

function summarizePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const map = payload.map && typeof payload.map === "object" ? (payload.map as Record<string, unknown>) : null;
  const player = payload.player && typeof payload.player === "object" ? (payload.player as Record<string, unknown>) : null;
  const players =
    payload.players && typeof payload.players === "object" ? (payload.players as Record<string, unknown> | unknown[]) : null;

  const playersCount = Array.isArray(players)
    ? players.length
    : players && typeof players === "object"
      ? Object.keys(players).length
      : 0;

  return {
    gameState: map?.game_state ?? null,
    directPlayerName: player?.name ?? null,
    directPlayerHeroId: player?.hero_id ?? null,
    hasPlayersCollection: Boolean(players),
    playersCount
  };
}

function sendJson(res: ServerResponse, statusCode: number, payload: Record<string, unknown>): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function handlePostRequest(req: IncomingMessage, res: ServerResponse): void {
  let body = "";
  let responded = false;

  const safeSendJson = (statusCode: number, payload: Record<string, unknown>): void => {
    if (responded || res.writableEnded) {
      return;
    }
    responded = true;
    sendJson(res, statusCode, payload);
  };

  req.on("data", (chunk: Buffer) => {
    body += chunk.toString("utf8");

    if (body.length > MAX_BODY_SIZE_BYTES) {
      warnMain("GSI", "Rejected oversized payload", { sizeBytes: body.length });
      safeSendJson(413, { ok: false, error: "Payload is too large" });
      req.destroy();
    }
  });

  req.on("end", () => {
    try {
      const parsed = JSON.parse(body);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        warnMain("GSI", "Rejected payload because root is not object");
        safeSendJson(400, { ok: false, error: "JSON payload must be an object" });
        return;
      }

      latestState = parsed as Record<string, unknown>;
      lastGsiAt = Date.now();
      requestCounter += 1;
      logMain("GSI", "Received POST payload", {
        requestCounter,
        ...summarizePayload(latestState)
      });

      for (const listener of stateListeners) {
        try {
          listener(latestState);
        } catch (error) {
          // Listener failures must never crash GSI intake.
          errorMain("GSI", "State listener failed", error);
        }
      }

      safeSendJson(200, { ok: true });
    } catch {
      warnMain("GSI", "Rejected invalid JSON payload");
      safeSendJson(400, { ok: false, error: "Invalid JSON" });
    }
  });

  req.on("error", (error) => {
    errorMain("GSI", "Request stream error", error);
    safeSendJson(500, { ok: false, error: "Request stream error" });
  });
}

export function startGsiServer(): void {
  if (serverInstance) {
    warnMain("GSI", "startGsiServer ignored: server already running");
    return;
  }

  serverInstance = createServer((req, res) => {
    try {
      if (req.method !== "POST") {
        warnMain("GSI", "Rejected non-POST request", { method: req.method, url: req.url });
        sendJson(res, 405, { ok: false, error: "Method Not Allowed. Use POST." });
        return;
      }

      handlePostRequest(req, res);
    } catch (error) {
      errorMain("GSI", "Unexpected server handler error", error);
      sendJson(res, 500, { ok: false, error: "Unexpected server error" });
    }
  });

  serverInstance.on("clientError", (err, socket) => {
    warnMain("GSI", "Client error", err.message);
    try {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
    } catch (closeError) {
      // Ignore socket shutdown failures.
      warnMain("GSI", "Socket shutdown error", closeError);
    }
  });

  serverInstance.listen(GSI_PORT, GSI_HOST, () => {
    logMain("GSI", "Server is listening", { host: GSI_HOST, port: GSI_PORT });
  });
}

export function stopGsiServer(): void {
  if (!serverInstance) {
    warnMain("GSI", "stopGsiServer ignored: server is not running");
    return;
  }

  serverInstance.close();
  serverInstance = null;
  logMain("GSI", "Server stopped");
}

export function getLatestGsiState(): RawGsiState {
  // logMain("GSI", "Latest GSI state requested", JSON.stringify(latestState, null, 2));
  return latestState;
}

export function getLastGsiAt(): number | null {
  return lastGsiAt;
}

export function onLatestGsiStateChanged(listener: (nextState: RawGsiState) => void): () => void {
  stateListeners.add(listener);
  logMain("GSI", "Registered state listener", { listeners: stateListeners.size });
  return () => {
    stateListeners.delete(listener);
    logMain("GSI", "Unregistered state listener", { listeners: stateListeners.size });
  };
}

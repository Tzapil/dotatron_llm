import { errorMain, logMain, warnMain } from "./logger.js";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function getPct50FromSeries(series: unknown): number | null {
  if (Array.isArray(series)) {
    const match = series.find((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return false;
      }
      const percentile = (entry as Record<string, unknown>).percentile;
      return typeof percentile === "number" && Math.abs(percentile - 0.5) < 1e-6;
    });
    if (match && typeof match === "object" && !Array.isArray(match)) {
      return asNumber((match as Record<string, unknown>).value);
    }
  }

  const asObj = asRecord(series);
  if (asObj && "pct50" in asObj) {
    return asNumber(asObj.pct50);
  }

  return null;
}

export interface OpenDotaBenchmarksResult {
  avgGpm: number | null;
  avgXpm: number | null;
  error: boolean;
}

const REQUEST_TIMEOUT_MS = 7000;

export async function fetchBenchmarks(heroId: number): Promise<OpenDotaBenchmarksResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const startedAt = Date.now();
  logMain("OpenDota", "Fetching benchmarks", { heroId, timeoutMs: REQUEST_TIMEOUT_MS });

  try {
    const response = await fetch(`https://api.opendota.com/api/benchmarks?hero_id=${heroId}`, {
      method: "GET",
      signal: controller.signal
    });

    if (!response.ok) {
      warnMain("OpenDota", "Received non-OK response", { heroId, status: response.status });
      return { avgGpm: null, avgXpm: null, error: true };
    }

    const json: unknown = await response.json();
    const root = asRecord(json);
    const result = asRecord(root?.result);
    const gpmSeries = result?.gold_per_min;
    const xpmSeries = result?.xp_per_min;

    const normalized = {
      avgGpm: getPct50FromSeries(gpmSeries),
      avgXpm: getPct50FromSeries(xpmSeries),
      error: false
    };
    logMain("OpenDota", "Benchmarks fetched", {
      heroId,
      elapsedMs: Date.now() - startedAt,
      ...normalized
    });

    return normalized;
  } catch (error) {
    errorMain("OpenDota", "Fetch failed", { heroId, elapsedMs: Date.now() - startedAt, error });
    return { avgGpm: null, avgXpm: null, error: true };
  } finally {
    clearTimeout(timer);
  }
}

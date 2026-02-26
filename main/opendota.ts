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
const ITEM_PRICE_RETRY_DELAYS_MS = [1000, 2000, 4000];
const HERO_LIST_RETRY_DELAYS_MS = [1000, 2000, 4000];
const MATCHUP_RETRY_DELAYS_MS = [500, 1000];
const MATCHUP_TIMEOUT_MS = 5000;

export interface PickRecommendation {
  heroName: string;
  avgWinrate: number;
}

type ItemDataParseResult = {
  costMap: Map<string, number>;
  consumableItems: Set<string>;
};

let itemCostMap = new Map<string, number>();
let consumableItemSet = new Set<string>();
let itemPricesLoading: Promise<void> | null = null;
let itemCostMapWarned = false;
let consumableSetWarned = false;

let heroNameMap = new Map<number, string>();
let heroIdList: number[] = [];
let heroesLoading: Promise<void> | null = null;

const matchupCache = new Map<number, Map<number, number>>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry(url: string, options: {
  scope: string;
  timeoutMs: number;
  attempts: number;
  backoffMs: number[];
}): Promise<unknown | null> {
  const { scope, timeoutMs, attempts, backoffMs } = options;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = Date.now();

    try {
      const response = await fetch(url, { method: "GET", signal: controller.signal });
      if (!response.ok) {
        warnMain(scope, "Received non-OK response", { url, attempt, status: response.status });
      } else {
        const json: unknown = await response.json();
        logMain(scope, "Fetch succeeded", { url, attempt, elapsedMs: Date.now() - startedAt });
        return json;
      }
    } catch (error) {
      warnMain(scope, "Fetch attempt failed", { url, attempt, elapsedMs: Date.now() - startedAt, error });
    } finally {
      clearTimeout(timer);
    }

    const backoff = backoffMs[Math.min(attempt - 1, backoffMs.length - 1)] ?? 0;
    if (backoff > 0 && attempt < attempts) {
      await sleep(backoff);
    }
  }

  warnMain(scope, "Fetch failed after retries", { url, attempts });
  return null;
}

function normalizeItemKey(rawKey: string): string {
  return rawKey.startsWith("item_") ? rawKey.slice(5) : rawKey;
}

function parseItemConstants(json: unknown): ItemDataParseResult {
  const costMap = new Map<string, number>();
  const consumableItems = new Set<string>();
  const root = asRecord(json);

  if (!root) {
    return { costMap, consumableItems };
  }

  for (const [rawKey, value] of Object.entries(root)) {
    if (!rawKey) {
      continue;
    }

    const itemKey = normalizeItemKey(rawKey);
    const entry = asRecord(value);
    const cost = asNumber(entry?.cost) ?? 0;
    const qual = typeof entry?.qual === "string" ? entry.qual : null;

    costMap.set(itemKey, cost);
    costMap.set(`item_${itemKey}`, cost);

    if (qual === "consumable") {
      consumableItems.add(itemKey);
      consumableItems.add(`item_${itemKey}`);
    }
  }

  return { costMap, consumableItems };
}

export async function fetchItemPrices(): Promise<Map<string, number>> {
  const json = await fetchJsonWithRetry("https://api.opendota.com/api/constants/items", {
    scope: "OpenDota",
    timeoutMs: REQUEST_TIMEOUT_MS,
    attempts: ITEM_PRICE_RETRY_DELAYS_MS.length + 1,
    backoffMs: ITEM_PRICE_RETRY_DELAYS_MS
  });

  if (!json) {
    warnMain("OpenDota", "Item price fetch failed, falling back to empty map");
    return new Map<string, number>();
  }

  const parsed = parseItemConstants(json);
  consumableItemSet = parsed.consumableItems;
  return parsed.costMap;
}

export async function initializeItemPrices(): Promise<void> {
  if (itemPricesLoading) {
    return itemPricesLoading;
  }

  itemPricesLoading = (async () => {
    const loadedMap = await fetchItemPrices();
    itemCostMap = loadedMap;
    logMain("OpenDota", "Item price map initialized", { size: itemCostMap.size });
  })();

  return itemPricesLoading;
}

export function getItemCostMap(): Map<string, number> {
  if (itemCostMap.size === 0 && !itemCostMapWarned) {
    warnMain("OpenDota", "Item price map requested before initialization");
    itemCostMapWarned = true;
  }
  return itemCostMap;
}

export function getConsumableItemSet(): Set<string> {
  if (consumableItemSet.size === 0 && !consumableSetWarned) {
    warnMain("OpenDota", "Consumable item set requested before initialization");
    consumableSetWarned = true;
  }
  return consumableItemSet;
}

function parseHeroList(json: unknown): Map<number, string> {
  const map = new Map<number, string>();
  if (!Array.isArray(json)) {
    return map;
  }

  for (const entry of json) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      continue;
    }

    const record = entry as Record<string, unknown>;
    const id = asNumber(record.id);
    const name = typeof record.localized_name === "string" ? record.localized_name : null;
    if (id === null || !name) {
      continue;
    }

    map.set(id, name);
  }

  return map;
}

async function fetchHeroes(): Promise<Map<number, string>> {
  const json = await fetchJsonWithRetry("https://api.opendota.com/api/heroes", {
    scope: "OpenDota",
    timeoutMs: REQUEST_TIMEOUT_MS,
    attempts: HERO_LIST_RETRY_DELAYS_MS.length + 1,
    backoffMs: HERO_LIST_RETRY_DELAYS_MS
  });

  if (!json) {
    warnMain("OpenDota", "Hero list fetch failed, falling back to empty map");
    return new Map<number, string>();
  }

  return parseHeroList(json);
}

export async function initializeHeroes(): Promise<void> {
  if (heroesLoading) {
    return heroesLoading;
  }

  heroesLoading = (async () => {
    const loadedMap = await fetchHeroes();
    heroNameMap = loadedMap;
    heroIdList = Array.from(heroNameMap.keys());
    logMain("OpenDota", "Hero list initialized", { size: heroNameMap.size });
  })();

  return heroesLoading;
}

export function getHeroIdList(): number[] {
  return heroIdList;
}

export function getHeroName(heroId: number): string | null {
  return heroNameMap.get(heroId) ?? null;
}

function parseMatchups(json: unknown): Map<number, number> {
  const matchups = new Map<number, number>();
  if (!Array.isArray(json)) {
    return matchups;
  }

  for (const entry of json) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      continue;
    }

    const record = entry as Record<string, unknown>;
    const againstHeroId =
      asNumber(record.against_hero_id) ?? asNumber(record.hero_id) ?? asNumber(record.heroId);
    const games =
      asNumber(record.with_games) ?? asNumber(record.games_played) ?? asNumber(record.games);
    const wins = asNumber(record.wins);

    if (againstHeroId === null || games === null || wins === null || games <= 0) {
      continue;
    }

    const winrate = Math.round((wins / games) * 1000) / 10;
    matchups.set(againstHeroId, winrate);
  }

  return matchups;
}

export async function fetchMatchupsForHero(heroId: number): Promise<Map<number, number>> {
  const json = await fetchJsonWithRetry(`https://api.opendota.com/api/heroes/${heroId}/matchups?duration_bin=all`, {
    scope: "OpenDota",
    timeoutMs: MATCHUP_TIMEOUT_MS,
    attempts: MATCHUP_RETRY_DELAYS_MS.length + 1,
    backoffMs: MATCHUP_RETRY_DELAYS_MS
  });

  if (!json) {
    warnMain("OpenDota", "Matchup fetch failed", { heroId });
    return new Map<number, number>();
  }

  const parsed = parseMatchups(json);
  logMain("OpenDota", "Matchups fetched", { heroId, count: parsed.size });
  return parsed;
}

export async function getMatchupsForHero(heroId: number): Promise<Map<number, number>> {
  const cached = matchupCache.get(heroId);
  if (cached) {
    return cached;
  }

  const loaded = await fetchMatchupsForHero(heroId);
  matchupCache.set(heroId, loaded);
  return loaded;
}

export function clearMatchupCache(): void {
  matchupCache.clear();
}

function normalizeEnemyIds(enemyHeroIds: number[]): number[] {
  const unique = new Set<number>();
  for (const id of enemyHeroIds) {
    if (Number.isFinite(id) && id > 0) {
      unique.add(id);
    }
  }
  return Array.from(unique.values());
}

export async function fetchPickRecommendations(enemyHeroIds: number[]): Promise<PickRecommendation[] | null> {
  const normalizedEnemies = normalizeEnemyIds(enemyHeroIds);
  if (normalizedEnemies.length === 0) {
    return null;
  }

  if (heroNameMap.size === 0) {
    await initializeHeroes();
  }

  const matchupByEnemy = new Map<number, Map<number, number>>();

  for (const enemyId of normalizedEnemies) {
    try {
      const matchups = await getMatchupsForHero(enemyId);
      if (matchups.size > 0) {
        matchupByEnemy.set(enemyId, matchups);
      }
    } catch (error) {
      warnMain("OpenDota", "Failed to load matchups for enemy hero", { enemyId, error });
    }
  }

  if (matchupByEnemy.size === 0) {
    warnMain("OpenDota", "No matchup data available for recommendations", { enemyHeroIds: normalizedEnemies });
    return null;
  }

  const effectiveEnemyIds = Array.from(matchupByEnemy.keys());
  const candidateHeroIds = heroIdList.length > 0
    ? heroIdList
    : Array.from(
        new Set(
          Array.from(matchupByEnemy.values()).flatMap((map) => Array.from(map.keys()))
        )
      );

  const recommendations: PickRecommendation[] = [];

  for (const heroId of candidateHeroIds) {
    let sum = 0;
    for (const enemyId of effectiveEnemyIds) {
      const matchups = matchupByEnemy.get(enemyId);
      sum += matchups?.get(heroId) ?? 0;
    }
    const avgWinrate = Math.round((sum / effectiveEnemyIds.length) * 10) / 10;
    const heroName = getHeroName(heroId) ?? `Hero ${heroId}`;
    recommendations.push({ heroName, avgWinrate });
  }

  recommendations.sort((a, b) => b.avgWinrate - a.avgWinrate);
  const topFive = recommendations.slice(0, 5);
  logMain("OpenDota", "Pick recommendations calculated", { enemies: effectiveEnemyIds, topFive });

  return topFive;
}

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

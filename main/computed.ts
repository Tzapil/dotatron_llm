import type { BenchmarkState, ComputedGsiState, ComputedPlayer, PickRecommendation, RawGsiState } from "../shared/types.js";
import { logMain, warnMain } from "./logger.js";
import { getConsumableItemSet, getItemCostMap } from "./opendota.js";

const IN_PROGRESS_STATE = "DOTA_GAMERULES_STATE_GAME_IN_PROGRESS";
const NETWORTH_LOG_THROTTLE_MS = 1000;
let lastNetWorthSummary: string | null = null;
let lastNetWorthItemSignature: string | null = null;
let lastNetWorthLoggedAt = 0;

const IDLE_BENCHMARK: BenchmarkState = {
  status: "idle",
  avgGpm: null,
  avgXpm: null
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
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

function isTruthyFlag(value: unknown): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value > 0;
  }
  if (typeof value === "string") {
    const lowered = value.trim().toLowerCase();
    return lowered === "true" || lowered === "1" || lowered === "yes";
  }
  return false;
}

function hasMoonShardBuff(hero: Record<string, unknown>): boolean {
  const directFlags = ["moon_shard", "moonshard", "moon_shard_consumed"];
  for (const key of directFlags) {
    if (isTruthyFlag(hero[key])) {
      return true;
    }
  }

  const permanentBuffs = hero.permanent_buffs;
  if (permanentBuffs && typeof permanentBuffs === "object" && !Array.isArray(permanentBuffs)) {
    if ("modifier_item_moon_shard_consumed" in permanentBuffs) {
      return true;
    }
  }

  if (Array.isArray(permanentBuffs)) {
    for (const entry of permanentBuffs) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        continue;
      }
      const record = entry as Record<string, unknown>;
      const name = typeof record.name === "string" ? record.name : typeof record.buff === "string" ? record.buff : null;
      if (name && name.toLowerCase().includes("moon_shard")) {
        return true;
      }
    }
  } else if (permanentBuffs && typeof permanentBuffs === "object") {
    for (const [key, value] of Object.entries(permanentBuffs as Record<string, unknown>)) {
      if (key.toLowerCase().includes("moon_shard")) {
        return true;
      }
      if (value && typeof value === "string" && value.toLowerCase().includes("moon_shard")) {
        return true;
      }
    }
  }

  return false;
}

function calculateNetWorth(
  playerCandidate: Record<string, unknown>,
  items: Record<string, unknown>[],
  hero: Record<string, unknown> | null
): number | null {
  const goldReliable = asNumber(playerCandidate.gold_reliable);
  const goldUnreliable = asNumber(playerCandidate.gold_unreliable);

  if (goldReliable === null || goldUnreliable === null) {
    return null;
  }

  const itemCostMap = getItemCostMap();
  const consumableItems = getConsumableItemSet();
  let totalNetWorth = goldReliable + goldUnreliable;
  const ownedItemNames = new Set<string>();
  const itemDetails: Array<{
    name: string;
    baseCost: number;
    charges: number;
    isConsumable: boolean;
    totalCost: number;
  }> = [];

  for (const item of items) {
    const name = asString(item.name);
    if (!name || name === "empty") {
      continue;
    }

    ownedItemNames.add(name);
    let cost = itemCostMap.get(name);
    if (cost === undefined && name.startsWith("item_")) {
      cost = itemCostMap.get(name.slice(5));
    }
    const normalizedCost = cost ?? 0;
    const charges = asNumber(item.item_charges) ?? 0;
    const isConsumable = consumableItems.has(name) || (name.startsWith("item_") && consumableItems.has(name.slice(5)));
    const itemTotalCost = charges > 0 && isConsumable ? normalizedCost * charges : normalizedCost;
    totalNetWorth += itemTotalCost;
    itemDetails.push({
      name,
      baseCost: normalizedCost,
      charges,
      isConsumable,
      totalCost: itemTotalCost
    });
  }

  const ownsItem = (prefix: string): boolean => {
    for (const owned of ownedItemNames) {
      if (owned === prefix || owned.startsWith(prefix)) {
        return true;
      }
    }
    return false;
  };

  let addedScepter = false;
  let addedShard = false;
  let addedMoonShard = false;
  let addedScepterCost = 0;
  let addedShardCost = 0;
  let addedMoonShardCost = 0;

  if (hero) {
    const hasScepter = isTruthyFlag(hero.aghanims_scepter ?? hero.ultimate_scepter);
    const hasShard = isTruthyFlag(hero.aghanims_shard);
    const hasMoonShard = hasMoonShardBuff(hero);

    const scepterKey = "item_ultimate_scepter";
    const shardKey = "item_aghanims_shard";
    const moonShardKey = "item_moon_shard";

    if (hasScepter && !ownsItem(scepterKey) && !ownsItem("ultimate_scepter")) {
      const scepterCost =
        itemCostMap.get(scepterKey) ??
        itemCostMap.get("ultimate_scepter") ??
        itemCostMap.get("ultimate_scepter_2") ??
        0;
      addedScepter = true;
      addedScepterCost = scepterCost;
      totalNetWorth += scepterCost;
    }

    if (hasShard && !ownsItem(shardKey) && !ownsItem("aghanims_shard")) {
      const shardCost =
        itemCostMap.get(shardKey) ??
        itemCostMap.get("aghanims_shard") ??
        0;
      addedShard = true;
      addedShardCost = shardCost;
      totalNetWorth += shardCost;
    }

    if (hasMoonShard && !ownsItem(moonShardKey) && !ownsItem("moon_shard")) {
      const moonShardCost =
        itemCostMap.get(moonShardKey) ??
        itemCostMap.get("moon_shard") ??
        0;
      addedMoonShard = true;
      addedMoonShardCost = moonShardCost;
      totalNetWorth += moonShardCost;
    }
  }

  const itemSignature = JSON.stringify(itemDetails.map((item) => [item.name, item.charges]));
  const summary = JSON.stringify({
    goldReliable,
    goldUnreliable,
    items: itemDetails,
    addedScepter,
    addedShard,
    addedMoonShard,
    totalNetWorth
  });
  const now = Date.now();
  const shouldLog =
    summary !== lastNetWorthSummary &&
    (now - lastNetWorthLoggedAt > NETWORTH_LOG_THROTTLE_MS || itemSignature !== lastNetWorthItemSignature);

  if (shouldLog) {
    logMain("NetWorth", "Computed net worth breakdown", {
      goldReliable,
      goldUnreliable,
      goldTotal: goldReliable + goldUnreliable,
      items: itemDetails,
      addedScepter: { added: addedScepter, cost: addedScepterCost },
      addedShard: { added: addedShard, cost: addedShardCost },
      addedMoonShard: { added: addedMoonShard, cost: addedMoonShardCost },
      totalNetWorth
    });
    lastNetWorthSummary = summary;
    lastNetWorthItemSignature = itemSignature;
    lastNetWorthLoggedAt = now;
  }

  return totalNetWorth;
}

function normalizePlayer(
  playerCandidate: Record<string, unknown>,
  items: Record<string, unknown>[],
  hero: Record<string, unknown> | null
): ComputedPlayer {
  return {
    name: asString(playerCandidate.name),
    heroId: asNumber(playerCandidate.hero_id),
    netWorth: calculateNetWorth(playerCandidate, items, hero),
    gpm: asNumber(playerCandidate.gpm),
    xpm: asNumber(playerCandidate.xpm)
  };
}

function extractPlayerCandidates(latestState: RawGsiState): Record<string, unknown>[] {
  const candidates: Record<string, unknown>[] = [];
  const root = asRecord(latestState);

  if (!root) {
    return candidates;
  }

  const directPlayer = asRecord(root.player);
  if (directPlayer) {
    candidates.push(directPlayer);
  }

  if (Array.isArray(root.players)) {
    for (const item of root.players) {
      const player = asRecord(item);
      if (player) {
        candidates.push(player);
      }
    }
  } else {
    const playersObject = asRecord(root.players);
    if (playersObject) {
      for (const value of Object.values(playersObject)) {
        const player = asRecord(value);
        if (player) {
          candidates.push(player);
        }
      }
    }
  }

  return candidates;
}

function collectItemsFromSection(value: unknown, items: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const record = asRecord(entry);
      if (record) {
        items.push(record);
      }
    }
    return;
  }

  const record = asRecord(value);
  if (!record) {
    return;
  }

  for (const entry of Object.values(record)) {
    const itemRecord = asRecord(entry);
    if (itemRecord) {
      items.push(itemRecord);
    }
  }
}

function extractItems(latestState: RawGsiState): Record<string, unknown>[] {
  const root = asRecord(latestState);
  if (!root) {
    return [];
  }

  const items: Record<string, unknown>[] = [];
  collectItemsFromSection(root.items, items);
  collectItemsFromSection(root.neutralitems, items);

  return items;
}

function extractHero(latestState: RawGsiState): Record<string, unknown> | null {
  const root = asRecord(latestState);
  return asRecord(root?.hero);
}

function getPrimaryPlayer(latestState: RawGsiState): ComputedPlayer | null {
  const candidates = extractPlayerCandidates(latestState);
  if (candidates.length === 0) {
    return null;
  }

  const items = extractItems(latestState);
  const hero = extractHero(latestState);
  return normalizePlayer(candidates[0], items, hero);
}

function getRawGameState(latestState: RawGsiState): string | null {
  const root = asRecord(latestState);
  const map = asRecord(root?.map);
  return asString(map?.game_state);
}

function getHeroIdFallback(latestState: RawGsiState): number | null {
  const root = asRecord(latestState);
  const hero = asRecord(root?.hero);
  return hero ? asNumber(hero.id) : null;
}

export function isMatchInProgress(latestState: RawGsiState): boolean {
  return getRawGameState(latestState) === IN_PROGRESS_STATE;
}

export function isPreMatchMode(latestState: RawGsiState): boolean {
  const rawState = getRawGameState(latestState);
  if (!rawState) {
    return false;
  }
  return rawState !== IN_PROGRESS_STATE;
}

function normalizeTeamName(value: unknown): "radiant" | "dire" | null {
  if (typeof value === "number") {
    if (value === 2) {
      return "radiant";
    }
    if (value === 3) {
      return "dire";
    }
    return null;
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed === "2") {
    return "radiant";
  }
  if (trimmed === "3") {
    return "dire";
  }

  const lowered = trimmed.toLowerCase();
  if (lowered.includes("radiant") || lowered.includes("good") || lowered === "team2") {
    return "radiant";
  }
  if (lowered.includes("dire") || lowered.includes("bad") || lowered === "team3") {
    return "dire";
  }
  return null;
}

function inferIsPick(entry: Record<string, unknown>, keyHint: string | null): boolean {
  const pickValue = entry.is_pick ?? entry.pick ?? entry.isPick;
  if (typeof pickValue === "boolean") {
    return pickValue;
  }
  if (typeof pickValue === "string") {
    if (pickValue.toLowerCase() === "true") {
      return true;
    }
    if (pickValue.toLowerCase() === "false") {
      return false;
    }
  }

  if (keyHint) {
    const lowered = keyHint.toLowerCase();
    if (lowered.includes("pick")) {
      return true;
    }
    if (lowered.includes("ban")) {
      return false;
    }
  }

  return true;
}

function collectDraftPicks(value: unknown, teamHint: "radiant" | "dire" | null, keyHint: string | null): Array<{
  heroId: number;
  team: "radiant" | "dire" | null;
  isPick: boolean;
}> {
  const picks: Array<{ heroId: number; team: "radiant" | "dire" | null; isPick: boolean }> = [];

  if (Array.isArray(value)) {
    for (const entry of value) {
      picks.push(...collectDraftPicks(entry, teamHint, keyHint));
    }
    return picks;
  }

  const record = asRecord(value);
  if (!record) {
    return picks;
  }

  const heroId = asNumber(record.hero_id ?? record.heroId);
  if (heroId !== null) {
    const team = normalizeTeamName(record.team ?? record.team_id ?? record.teamId) ?? teamHint;
    picks.push({ heroId, team, isPick: inferIsPick(record, keyHint) });
    return picks;
  }

  for (const [key, child] of Object.entries(record)) {
    const inferredTeam = normalizeTeamName(key) ?? teamHint;
    picks.push(...collectDraftPicks(child, inferredTeam, key));
  }

  return picks;
}

export function extractEnemyHeroIds(latestState: RawGsiState): number[] {
  const root = asRecord(latestState);
  if (!root) {
    return [];
  }

  const player = asRecord(root.player);
  const playerTeam = normalizeTeamName(player?.team_name ?? player?.team);
  const enemyTeam = playerTeam === "radiant" ? "dire" : playerTeam === "dire" ? "radiant" : null;

  const draftRoot = root.draft ?? asRecord(root.map)?.draft;
  if (!draftRoot) {
    return [];
  }

  const picks = collectDraftPicks(draftRoot, null, null);
  const enemyIds = new Set<number>();

  for (const pick of picks) {
    if (!pick.isPick) {
      continue;
    }
    if (enemyTeam) {
      if (pick.team === null || pick.team !== enemyTeam) {
        continue;
      }
    }
    if (pick.heroId > 0) {
      enemyIds.add(pick.heroId);
    }
  }

  if (enemyTeam && enemyIds.size === 0 && picks.length > 0) {
    warnMain("Computed", "Draft picks found but none matched enemy team", { playerTeam, pickCount: picks.length });
  }

  return Array.from(enemyIds.values());
}

export function buildComputedState(params: {
  latestState: RawGsiState;
  benchmark: BenchmarkState;
  benchmarkHeroId: number | null;
  recommendations: PickRecommendation[] | null;
}): ComputedGsiState {
  const { latestState, benchmark, benchmarkHeroId, recommendations } = params;
  const rawGameState = getRawGameState(latestState);
  const matchInProgress = rawGameState === IN_PROGRESS_STATE;
  const overlayMode = matchInProgress ? "in_game" : "prematch";
  const visibleRecommendations = matchInProgress ? null : recommendations;

  if (!matchInProgress) {
    return {
      matchInProgress,
      playerFound: false,
      player: null,
      rawGameState,
      overlayMode,
      recommendations: visibleRecommendations,
      benchmark,
      benchmarkHeroId
    };
  }

  const foundPlayer = getPrimaryPlayer(latestState);
  if (foundPlayer && foundPlayer.heroId === null) {
    const fallbackHeroId = getHeroIdFallback(latestState);
    if (fallbackHeroId !== null) {
      foundPlayer.heroId = fallbackHeroId;
    }
  }
  return {
    matchInProgress,
    playerFound: Boolean(foundPlayer),
    player: foundPlayer,
    rawGameState,
    overlayMode,
    recommendations: visibleRecommendations,
    benchmark,
    benchmarkHeroId
  };
}

export function getIdleBenchmark(): BenchmarkState {
  return { ...IDLE_BENCHMARK };
}

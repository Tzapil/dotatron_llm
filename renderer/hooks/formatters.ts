export type DiffSign = "positive" | "negative" | "neutral";

export interface DiffDisplay {
  value: string;
  sign: DiffSign;
}

export function formatMetricValue(value: number | null): string {
  if (value === null) {
    return "—";
  }

  return String(Math.round(value));
}

export function formatDiffValue(live: number | null, average: number | null): DiffDisplay {
  if (live === null || average === null) {
    return { value: "—", sign: "neutral" };
  }

  const diff = Math.round(live - average);
  if (diff > 0) {
    return { value: `+${diff}`, sign: "positive" };
  }

  if (diff < 0) {
    return { value: String(diff), sign: "negative" };
  }

  return { value: "0", sign: "neutral" };
}

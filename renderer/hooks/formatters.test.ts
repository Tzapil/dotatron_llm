import { describe, expect, it } from "vitest";
import { formatDiffValue, formatMetricValue } from "./formatters";

describe("formatMetricValue", () => {
  it("returns dash for null", () => {
    expect(formatMetricValue(null)).toBe("—");
  });

  it("returns rounded value for numbers", () => {
    expect(formatMetricValue(512.4)).toBe("512");
    expect(formatMetricValue(512.6)).toBe("513");
  });
});

describe("formatDiffValue", () => {
  it("returns neutral dash when value is missing", () => {
    expect(formatDiffValue(null, 420)).toEqual({ value: "—", sign: "neutral" });
    expect(formatDiffValue(420, null)).toEqual({ value: "—", sign: "neutral" });
  });

  it("formats positive, negative and zero values", () => {
    expect(formatDiffValue(520, 480)).toEqual({ value: "+40", sign: "positive" });
    expect(formatDiffValue(450, 480)).toEqual({ value: "-30", sign: "negative" });
    expect(formatDiffValue(480, 480)).toEqual({ value: "0", sign: "neutral" });
  });
});

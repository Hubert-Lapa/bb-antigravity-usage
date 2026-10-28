import { describe, expect, it } from "vitest";
import { normalizeQuotaWindows, quotaSummarySchema, type QuotaSummary } from "./quota-normalization.js";
import { hostUsageState } from "./usage-host-contract.js";

const summary: QuotaSummary = { groups: [{ displayName: "Claude and GPT models", buckets: [
  { bucketId: "3p-weekly", window: "weekly", remainingFraction: .7, resetTime: "2026-11-01T00:00:00Z" },
  { bucketId: "3p-5h", window: "5h", remainingFraction: .9, resetTime: "2026-10-25T05:00:00Z" },
] }] };
describe("quota windows", () => {
  it("discovers Argon and future groups without collapsing their names or retaining removed buckets", () => {
    const groups = ["Gemini Models", "Gemini 4 Argon", "Future Provider Model"].map((displayName, index) => ({ displayName, buckets: [{ bucketId: `quota-${index}`, window: "weekly", remainingFraction: index === 1 ? 1 : .6 }] }));
    const windows = normalizeQuotaWindows({ groups }, {});
    expect(windows.map(w => w.model)).toEqual(["Future Provider Model", "Gemini", "Gemini 4 Argon"]);
    expect(windows.find(w => w.model === "Gemini 4 Argon")).toMatchObject({ id: "summary:quota-1", kind: "weekly", usedPercent: 0 });
    expect(normalizeQuotaWindows({ groups: groups.slice(0, 1) }, {})).toHaveLength(1);
    expect(normalizeQuotaWindows({ groups: [...groups].reverse() }, {}).map(w => w.id)).toEqual(windows.map(w => w.id));
  });
  it("preserves family, duration and stable bucket IDs through the host contract", () => {
    const windows = normalizeQuotaWindows(summary, {});
    const state = hostUsageState.parse({ status: "ok", accountEmail: null, planLabel: "Antigravity", windows });
    expect(state.status).toBe("ok");
    if (state.status !== "ok") throw Error();
    expect(state.windows.map(w => [w.kind, w.label, w.model])).toEqual([
      ["five-hour", "Claude & GPT · 5 h", "Claude & GPT"], ["weekly", "Claude & GPT · 7 dni", "Claude & GPT"],
    ]);
    expect(state.windows.map(w => w.id)).toEqual(["summary:3p-5h", "summary:3p-weekly"]);
  });
  it("adds model quota as explicitly custom minimum remaining, not an invented time window", () => {
    const windows = normalizeQuotaWindows(summary, { models: {
      "gemini-pro": { quotaInfo: { remainingFraction: .2, resetTime: "2026-10-25T05:00:00Z" } },
      "gemini-flash": { quotaInfo: { remainingFraction: .9, resetTime: "2026-10-25T04:00:00Z" } },
      "claude-opus": { quotaInfo: { remainingFraction: 0 } },
      "gemini-unknown": { quotaInfo: {} },
    } });
    expect(windows).toHaveLength(3);
    expect(windows[2]).toEqual({ id: "gemini:model-quota-minimum", kind: "custom", model: "Gemini", label: "Gemini · najmniejszy zapas modeli", usedPercent: 80, resetsAt: "2026-10-25T05:00:00Z" });
  });
  it("does not imply a common reset when equal worst model quotas reset at different times", () => {
    const windows = normalizeQuotaWindows({}, { models: {
      "gemini-a": { quotaInfo: { remainingFraction: .5, resetTime: "2026-10-25T04:00:00Z" } },
      "gemini-b": { quotaInfo: { remainingFraction: .5, resetTime: "2026-10-26T04:00:00Z" } },
    } });
    expect(windows[0]!.resetsAt).toBeNull();
  });
  it("shows four exact windows if Google provides two Gemini summary buckets", () => {
    const four = { groups: [...summary.groups!, { displayName: "Gemini", buckets: [
      { window: "5h", remainingFraction: .5 }, { window: "weekly", remainingFraction: .2 },
    ] }] };
    const windows = normalizeQuotaWindows(four, { models: { "gemini-a": { quotaInfo: { remainingFraction: 0 } } } });
    expect(windows).toHaveLength(4);
    expect(windows.filter(w => w.model === "Gemini").map(w => w.kind)).toEqual(["five-hour", "weekly"]);
  });
  it("accepts nested summary/remaining envelopes without dropping Gemini buckets", () => {
    const payload = quotaSummarySchema.parse({ quotaSummary: { groups: [{ displayName: "Gemini Models", buckets: [
      { bucketId: "gemini-5h", window: "session", remaining: { remainingFraction: .75, resetTime: "2026-10-25T10:00:00Z" } },
      { bucketId: "gemini-weekly", window: "7d", remaining: { remainingFraction: .5, resetTime: "2026-10-26T10:00:00Z" } },
      { bucketId: "disabled", window: "5h", disabled: true, remainingFraction: 0 },
    ] }] } });
    const windows = normalizeQuotaWindows(payload, {});
    expect(windows.map(window => [window.kind, window.usedPercent, window.resetsAt])).toEqual([
      ["five-hour", 25, "2026-10-25T10:00:00Z"], ["weekly", 50, "2026-10-26T10:00:00Z"],
    ]);
  });
  it("rejects malformed nested summaries rather than treating them as empty flat summaries", () => {
    expect(quotaSummarySchema.safeParse({ quotaSummary: { groups: "malformed" } }).success).toBe(false);
  });
  it("keeps bucket identities stable when Google changes group order", () => {
    const groups = [...summary.groups!, { displayName: "Gemini", buckets: [{ bucketId: "gemini-weekly", window: "weekly", remainingFraction: .5 }] }];
    const a = normalizeQuotaWindows({ groups }, {});
    const b = normalizeQuotaWindows({ groups: [...groups].reverse() }, {});
    expect(a.map(window => window.id)).toEqual(b.map(window => window.id));
  });
  it("respects explicit cadence over conflicting labels", () => {
    const windows = normalizeQuotaWindows({ groups: [{ buckets: [{ bucketId: "old-weekly", displayName: "Weekly limit", window: "unrecognized", remainingFraction: .5 }] }] }, {});
    expect(windows[0]!.kind).toBe("custom");
  });
  it("never converts absent measurements or unknown windows into zero-usage weekly quotas", () => {
    const windows = normalizeQuotaWindows({ groups: [{ buckets: [{ remainingFraction: undefined }, { remainingFraction: .8, window: "unknown" }] }] }, {});
    expect(windows).toHaveLength(1); expect(windows[0]!.kind).toBe("custom"); expect(windows[0]!.usedPercent).toBe(20);
  });
});

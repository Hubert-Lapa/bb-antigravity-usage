import { expect, it } from "vitest";
import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import plugin from "./server.js";

it("forwards exact kinds and model families across public provider-usage RPC", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "bb-antigravity-usage", experimental_callHostRpc: async () => ({
    status: "ok", accountEmail: null, planLabel: "Antigravity", windows: [
      { id: "5h", kind: "five-hour", model: "Claude & GPT", label: "Claude & GPT · 5 h", usedPercent: 10, resetsAt: null },
      { id: "7d", kind: "weekly", model: "Claude & GPT", label: "Claude & GPT · 7 dni", usedPercent: 20, resetsAt: null },
      { id: "gemini", kind: "custom", model: "Gemini", label: "Gemini · najmniejszy zapas modeli", usedPercent: 30, resetsAt: null },
    ],
  }) });
  try {
    plugin(bb);
    const result = await harness.behavior.callRpc("provider-usage.v1.getResource", { resourceId: "host", refresh: true }) as { usage: { windows: {id: string; kind: string; model: string}[] } };
    expect(result.usage.windows.map(w => [w.id, w.kind, w.model])).toEqual([["5h", "five-hour", "Claude & GPT"], ["7d", "weekly", "Claude & GPT"], ["gemini", "custom", "Gemini"]]);
  } finally { await harness.lifecycle.dispose(); }
});
it("does not present a failed attempt as a new successful observation", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "bb-antigravity-usage", experimental_callHostRpc: async () => ({ status: "error", accountEmail: null, planLabel: null, message: "Model quota unavailable" }) });
  try {
    plugin(bb);
    const result = await harness.behavior.callRpc("provider-usage.v1.getResource", { resourceId: "host", refresh: true }) as { observedAt: number | null };
    expect(result.observedAt).toBeNull();
  } finally { await harness.lifecycle.dispose(); }
});

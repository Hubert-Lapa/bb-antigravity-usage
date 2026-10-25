import { z } from "zod";

const quotaBucket = z.object({
  bucketId: z.string().optional(), displayName: z.string().optional(), window: z.string().optional(),
  remainingFraction: z.number().optional(), resetTime: z.string().optional(),
});
export const quotaSummarySchema = z.object({ groups: z.array(z.object({
  displayName: z.string().optional(), buckets: z.array(quotaBucket).max(200).optional(),
})).max(100).optional() });
export const availableModelsSchema = z.object({ models: z.record(z.string(), z.object({
  displayName: z.string().optional(), quotaInfo: quotaBucket.optional(),
})).optional() });
export type QuotaSummary = z.infer<typeof quotaSummarySchema>;
export type AvailableModels = z.infer<typeof availableModelsSchema>;
export interface QuotaWindow {
  id: string; kind: "five-hour" | "weekly" | "daily" | "custom";
  label: string; model: string | null; usedPercent: number; resetsAt: string | null;
}
function percent(remaining: number) { return Math.max(0, Math.min(100, Math.round((1 - remaining) * 100))); }
function family(name: string) { return /gemini/i.test(name) ? "Gemini" : /claude|gpt/i.test(name) ? "Claude & GPT" : name.trim() || "Antigravity"; }
function kindOf(bucket: z.infer<typeof quotaBucket>): QuotaWindow["kind"] {
  if (bucket.window === "5h" || bucket.bucketId?.endsWith("-5h") || /five.hour|5\s*h/i.test(bucket.displayName ?? "")) return "five-hour";
  if (bucket.window === "weekly" || bucket.bucketId?.endsWith("-weekly") || /weekly|7\s*d/i.test(bucket.displayName ?? "")) return "weekly";
  if (bucket.window === "daily") return "daily";
  return "custom";
}
export function normalizeQuotaWindows(summary: QuotaSummary, models: AvailableModels): QuotaWindow[] {
  const windows: QuotaWindow[] = [];
  for (const [groupIndex, group] of (summary.groups ?? []).entries()) {
    const model = family(group.displayName ?? "");
    for (const [bucketIndex, bucket] of (group.buckets ?? []).entries()) {
      // Missing quota is unknown, not 100% remaining.
      if (typeof bucket.remainingFraction !== "number" || !Number.isFinite(bucket.remainingFraction)) continue;
      const kind = kindOf(bucket);
      const prefix = kind === "five-hour" ? "5 h" : kind === "weekly" ? "7 dni" : kind === "daily" ? "1 dzień" : "Limit";
      windows.push({ id: `summary:${groupIndex}:${bucket.bucketId ?? bucketIndex}`, kind, label: `${model} · ${prefix}`, model, usedPercent: percent(bucket.remainingFraction), resetsAt: bucket.resetTime ?? null });
    }
  }
  // Summary owns time windows. Only fall back when it omits Gemini entirely.
  if (!windows.some(w => w.model === "Gemini")) {
    const gemini = Object.entries(models.models ?? {}).flatMap(([id, model]) => {
      const remaining = model.quotaInfo?.remainingFraction;
      return /gemini/i.test(id) && typeof remaining === "number" && Number.isFinite(remaining)
        ? [{ used: percent(remaining), reset: model.quotaInfo?.resetTime ?? null }] : [];
    });
    if (gemini.length) {
      // Equal values/reset times do NOT prove a shared quota bucket. This is an
      // explicitly labelled conservative summary of model quotas, not a 5h/7d window.
      const used = Math.max(...gemini.map(m => m.used));
      const resets = [...new Set(gemini.filter(m => m.used === used).map(m => m.reset))];
      windows.push({ id: "gemini:model-quota-minimum", kind: "custom", model: "Gemini", label: "Gemini · najmniejszy zapas modeli", usedPercent: used, resetsAt: resets.length === 1 ? resets[0]! : null });
    }
  }
  const rank = { "five-hour": 0, daily: 1, weekly: 2, custom: 3 };
  return windows.sort((a, b) => (a.model ?? "").localeCompare(b.model ?? "") || rank[a.kind] - rank[b.kind]);
}

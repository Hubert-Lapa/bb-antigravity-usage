import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const hostUsageState = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ok"),
    accountEmail: z.string().nullable(),
    planLabel: z.string().nullable(),
    windows: z.array(z.object({
      id: z.string().min(1),
      kind: z.enum(["five-hour", "daily", "weekly", "custom"]),
      model: z.string().nullable(),
      label: z.string(),
      usedPercent: z.number(),
      resetsAt: z.string().nullable(),
      cost: z.object({ usedUsdCents: z.number(), limitUsdCents: z.number() }).optional(),
    })),
  }),
  z.object({ status: z.literal("not_installed") }),
  z.object({ status: z.literal("unauthenticated") }),
  z.object({ status: z.literal("expired") }),
  z.object({
    status: z.literal("error"),
    message: z.string(),
    accountEmail: z.string().nullable(),
    planLabel: z.string().nullable(),
  }),
]);

export type AntigravityUsageResult = { supported: true; usage: z.infer<typeof hostUsageState> };

export const usageHostContract = defineRpcContract({
  "usage.readAntigravity": {
    input: z.object({}),
    output: hostUsageState,
  },
});

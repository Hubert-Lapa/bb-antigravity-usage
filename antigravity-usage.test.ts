import { afterEach, expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { quotaUserAgent, readAntigravityUsage } from "./antigravity-usage.js";

const dirs: string[] = [];
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true }); });
async function tokenFile() {
  const dir = await mkdtemp(join(tmpdir(), "agy-usage-test-")); dirs.push(dir);
  const path = join(dir, "token.json");
  await writeFile(path, JSON.stringify({ token: { access_token: "synthetic-token", expiry: "2099-01-01T00:00:00Z" } }));
  return path;
}
const summary = { groups: [{ displayName: "Claude & GPT", buckets: [{ window: "5h", remainingFraction: .8 }] }] };
it("requests both authenticated endpoints and preserves model quotas", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, options) => {
    calls.push(String(url));
    expect((options!.headers as Record<string, string>).Authorization).toBe("Bearer synthetic-token");
    expect((options!.headers as Record<string, string>)["User-Agent"]).toBe(quotaUserAgent());
    return Response.json(String(url).includes("retrieveUserQuotaSummary") ? summary : { models: { "gemini-pro": { quotaInfo: { remainingFraction: .5 } } } });
  };
  const result = await readAntigravityUsage({ tokenPath: await tokenFile(), fetcher });
  expect(calls).toHaveLength(2);
  expect(calls[1]).toContain("fetchAvailableModels");
  expect(result.usage.status).toBe("ok");
  if (result.usage.status === "ok") expect(result.usage.windows.map(w => w.model)).toEqual(["Claude & GPT", "Gemini"]);
});
it("uses the Hub identity to receive all four real windows without model fallback", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, options) => {
    calls.push(String(url));
    if (!String(url).includes("retrieveUserQuotaSummary")) throw Error("Model fallback must not run for complete summary");
    const isHub = (options!.headers as Record<string, string>)["User-Agent"]!.startsWith("antigravity/hub/2.9.1 ");
    return Response.json(isHub ? { groups: [
      { displayName: "Gemini Models", buckets: [{ bucketId: "gemini-5h", window: "5h", remainingFraction: .9 }, { bucketId: "gemini-weekly", window: "weekly", remainingFraction: .8 }] },
      { displayName: "Claude and GPT models", buckets: [{ bucketId: "3p-5h", window: "5h", remainingFraction: .7 }, { bucketId: "3p-weekly", window: "weekly", remainingFraction: .6 }] },
    ] } : summary);
  };
  const result = await readAntigravityUsage({ tokenPath: await tokenFile(), fetcher });
  expect(result.usage.status).toBe("ok");
  if (result.usage.status === "ok") {
    expect(result.usage.windows.map(window => [window.model, window.kind, window.usedPercent])).toEqual([
      ["Claude & GPT", "five-hour", 30], ["Claude & GPT", "weekly", 40], ["Gemini", "five-hour", 10], ["Gemini", "weekly", 20],
    ]);
    expect(result.usage.windows.some(window => window.kind === "custom")).toBe(false);
  }
  expect(calls).toHaveLength(1);
});
it("formats platform and architecture in the verified compatibility user agent", () => {
  expect(quotaUserAgent("linux", "x64")).toBe("antigravity/hub/2.9.1 linux/amd64");
  expect(quotaUserAgent("darwin", "arm64")).toBe("antigravity/hub/2.9.1 darwin/arm64");
  expect(quotaUserAgent("win32", "x64")).toBe("antigravity/hub/2.9.1 windows/amd64");
});
it("uses a refreshed access token for both endpoints", async () => {
  const path = await tokenFile();
  let first = true;
  const fetcher: typeof fetch = async (url, options) => {
    if (first) {
      first = false;
      await writeFile(path, JSON.stringify({ token: { access_token: "new-synthetic-token", expiry: "2099-01-01T00:00:00Z" } }));
      return new Response(null, { status: 401 });
    }
    expect((options!.headers as Record<string, string>).Authorization).toBe("Bearer new-synthetic-token");
    return Response.json(String(url).includes("retrieveUserQuotaSummary") ? summary : { models: { "gemini-pro": { quotaInfo: { remainingFraction: .5 } } } });
  };
  expect((await readAntigravityUsage({ tokenPath: path, fetcher })).usage.status).toBe("ok");
});
it("reports a partial model endpoint failure instead of silently hiding Gemini", async () => {
  const fetcher: typeof fetch = async url => String(url).includes("retrieveUserQuotaSummary") ? Response.json(summary) : new Response(null, { status: 503 });
  const result = await readAntigravityUsage({ tokenPath: await tokenFile(), fetcher });
  expect(result.usage.status).toBe("error");
  if (result.usage.status === "error") expect(result.usage.message).toContain("model quota");
});
it("uses the fallback Google host for model discovery when daily endpoint fails", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async url => {
    calls.push(String(url));
    if (String(url).includes("retrieveUserQuotaSummary")) return Response.json(summary);
    return String(url).includes("daily-cloudcode") ? new Response(null, { status: 500 }) : Response.json({ models: { "gemini-pro": { quotaInfo: { remainingFraction: .5 } } } });
  };
  const result = await readAntigravityUsage({ tokenPath: await tokenFile(), fetcher });
  expect(result.usage.status).toBe("ok");
  expect(calls[2]).toBe("https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels");
});
it("rejects malformed model responses and does not expose credentials", async () => {
  const fetcher: typeof fetch = async url => Response.json(String(url).includes("retrieveUserQuotaSummary") ? summary : { models: { "gemini-pro": { quotaInfo: { remainingFraction: "bad" } } } });
  const result = await readAntigravityUsage({ tokenPath: await tokenFile(), fetcher });
  expect(result.usage.status).toBe("error");
  expect(JSON.stringify(result)).not.toContain("synthetic-token");
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { walletBrief, type Fetch } from "../brief";
import { clientBucket, Limiter } from "../limit";

const fx = (n: string) => JSON.parse(readFileSync(join(__dirname, "../../fixtures", n), "utf8"));
const ADDR = "11111111111111111111111111111111";

function fake(routes: Record<string, unknown | number>): { fetch: Fetch; urls: string[]; headers: Record<string, string>[] } {
  const urls: string[] = [];
  const headers: Record<string, string>[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    urls.push(url);
    headers.push((init?.headers ?? {}) as Record<string, string>);
    const hit = Object.keys(routes).find((k) => url.includes(k));
    const v = hit === undefined ? 404 : routes[hit];
    return typeof v === "number" ? new Response("{}", { status: v }) : Response.json(v);
  }) as unknown as Fetch;
  return { fetch: f, urls, headers };
}

describe("walletBrief", () => {
  it("is not configured without a pro key and calls nothing", async () => {
    const f = fake({});
    for (const env of [{}, { COINGECKO_API_KEY: "k", COINGECKO_KEY_TYPE: "demo" }, { COINGECKO_API_KEY: " ", COINGECKO_KEY_TYPE: "pro" }]) {
      const b = await walletBrief(ADDR, env, f.fetch);
      expect(b.balances).toEqual({ ok: false, reason: "not_configured" });
      expect(b.week).toEqual({ ok: false, reason: "not_configured" });
    }
    expect(f.urls).toHaveLength(0);
  });

  it("reads the three wallet endpoints with the key in a header, never in the URL", async () => {
    const f = fake({ "/balances": fx("balances.sample.json"), "/pnl": fx("pnl.sample.json"), "/trades": fx("trades.sample.json"), "/coins/markets": [] });
    const b = await walletBrief(ADDR, { COINGECKO_API_KEY: "secret-key", COINGECKO_KEY_TYPE: "pro" }, f.fetch, new Date("2026-12-09T12:00:00Z"));
    expect(b.balances.ok && b.pnl.ok && b.week.ok).toBe(true);
    expect(f.urls.some((u) => u.includes("secret-key"))).toBe(false);
    expect(f.headers[0]!["x-cg-pro-api-key"]).toBe("secret-key");
    expect(b.attribution).toBe("Data provided by CoinGecko");
  });

  it("lets each part fail on its own", async () => {
    const f = fake({ "/balances": fx("balances.sample.json"), "/pnl": 429, "/trades": 500 });
    const b = await walletBrief(ADDR, { COINGECKO_API_KEY: "k", COINGECKO_KEY_TYPE: "pro" }, f.fetch);
    expect(b.balances.ok).toBe(true);
    expect(b.pnl).toEqual({ ok: false, reason: "rate_limited" });
    expect(b.week).toEqual({ ok: false, reason: "upstream" });
  });
});

describe("Limiter", () => {
  it("caps a client per minute and everyone per UTC day", () => {
    const l = new Limiter(2, 3);
    const t = Date.parse("2026-12-09T10:00:00Z");
    expect(l.take("a", t)).toBeNull();
    expect(l.take("a", t)).toBeNull();
    expect(l.take("a", t)).toBe("minute");
    expect(l.take("b", t)).toBeNull();
    expect(l.take("c", t)).toBe("day");
    expect(l.take("c", Date.parse("2026-12-10T00:00:01Z"))).toBeNull();
  });

  it("buckets the caller without keeping the IP", () => {
    const b = clientBucket(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }));
    expect(b).not.toContain("203");
    expect(b).toBe(clientBucket(new Headers({ "x-forwarded-for": "203.0.113.7" })));
  });
});

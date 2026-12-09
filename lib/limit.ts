/**
 * Spending guard for the public demo (no login): every brief costs four CoinGecko calls on our key. Per instance and
 * in memory (no extra service): at most PER_MINUTE briefs a minute per client, and at most DAILY briefs per UTC day.
 * Not a hard global limit (several instances each count on their own), but it caps a single runaway client and a day.
 * The client key is a hash bucket of the IP, never the IP itself, and nothing is written anywhere.
 */

export const PER_MINUTE = 10;
export const DAILY = 500;

export class Limiter {
  private minute = new Map<string, number[]>();
  private day = { utc: "", count: 0 };
  constructor(private perMinute = PER_MINUTE, private daily = DAILY) {}

  /** null when allowed (and counted); otherwise why not. */
  take(client: string, now = Date.now()): null | "minute" | "day" {
    const utc = new Date(now).toISOString().slice(0, 10);
    if (this.day.utc !== utc) this.day = { utc, count: 0 };
    if (this.day.count >= this.daily) return "day";
    const recent = (this.minute.get(client) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= this.perMinute) {
      this.minute.set(client, recent);
      return "minute";
    }
    recent.push(now);
    this.minute.set(client, recent);
    this.day.count += 1;
    if (this.minute.size > 5_000) this.minute.clear();
    return null;
  }
}

/** A coarse bucket for the caller: a short hash of the first forwarded address, so the IP itself is never kept. */
export function clientBucket(headers: Headers): string {
  const ip = (headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown";
  let h = 2166136261;
  for (let i = 0; i < ip.length; i++) h = Math.imul(h ^ ip.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

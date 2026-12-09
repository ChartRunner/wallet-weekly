import { ATTRIBUTION, parseBalances, parsePnl, parseTrades, week, whatMovedIt, type Balances, type Pnl, type Trades, type Week } from "./weekly";

/**
 * The wallet brief: one Solana address → holdings, all-time profit and the week, from CoinGecko's on-chain wallet
 * endpoints (Analyst plan or higher, so only with a pro key). The address is used for these calls only: it is not
 * stored and not logged. Each part fails on its own and says so; nothing is filled in.
 */

export type Reason = "not_configured" | "upstream" | "rate_limited" | "unreadable";
export type Part<T> = { ok: true; data: T } | { ok: false; reason: Reason };

export interface Brief {
  readAt: string;
  balances: Part<Balances>;
  pnl: Part<Pnl>;
  week: Part<Week & { sentences: string[] }>;
  attribution: string;
}

export type Env = { COINGECKO_API_KEY?: string; COINGECKO_KEY_TYPE?: string };
export type Fetch = typeof fetch;

const PRO = "https://pro-api.coingecko.com/api/v3";
const TIMEOUT_MS = 6_000;

async function read<T>(url: string, headers: Record<string, string>, parse: (b: unknown) => T | null, fetchImpl: Fetch): Promise<Part<T>> {
  let res: Response;
  try {
    res = await fetchImpl(url, { headers, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return { ok: false, reason: "upstream" };
  }
  if (res.status === 429) return { ok: false, reason: "rate_limited" };
  if (res.status === 401 || res.status === 403) return { ok: false, reason: "not_configured" };
  if (!res.ok) return { ok: false, reason: "upstream" };
  const data = parse(await res.json().catch(() => null));
  return data === null ? { ok: false, reason: "unreadable" } : { ok: true, data };
}

/** coins/markets → coin id → 7-day change in percent (null when CoinGecko has none). */
export function parseChange7d(body: unknown): Record<string, number | null> | null {
  if (!Array.isArray(body)) return null;
  const out: Record<string, number | null> = {};
  for (const row of body) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.id !== "string") continue;
    const c = r.price_change_percentage_7d_in_currency;
    out[r.id] = typeof c === "number" && Number.isFinite(c) ? c : null;
  }
  return out;
}

export async function walletBrief(address: string, env: Env, fetchImpl: Fetch = fetch, now = new Date()): Promise<Brief> {
  const readAt = now.toISOString();
  const off = { ok: false as const, reason: "not_configured" as const };
  const key = env.COINGECKO_API_KEY?.trim();
  // The wallet endpoints need a paid key; a demo key or none answers nothing useful, so say "not configured".
  if (!key || env.COINGECKO_KEY_TYPE !== "pro") return { readAt, balances: off, pnl: off, week: off, attribution: ATTRIBUTION };
  const headers = { accept: "application/json", "x-cg-pro-api-key": key };
  const a = encodeURIComponent(address);
  const [balances, pnl, trades] = await Promise.all([
    read(`${PRO}/onchain/wallets/${a}/balances?networks=solana&per_page=100`, headers, parseBalances, fetchImpl),
    read(`${PRO}/onchain/wallets/${a}/pnl?networks=solana&per_page=300`, headers, parsePnl, fetchImpl),
    read<Trades>(`${PRO}/onchain/networks/solana/wallets/${a}/trades?per_page=300`, headers, parseTrades, fetchImpl),
  ]);
  let weekPart: Brief["week"];
  if (!balances.ok) weekPart = { ok: false, reason: balances.reason };
  else if (!trades.ok) weekPart = { ok: false, reason: trades.reason };
  else {
    const ids = [...new Set(balances.data.holdings.map((h) => h.coinId).filter((v): v is string => v !== null))].slice(0, 100);
    let change: Record<string, number | null> = {};
    if (ids.length > 0) {
      const res = await read(`${PRO}/coins/markets?vs_currency=usd&price_change_percentage=7d&per_page=100&ids=${ids.map(encodeURIComponent).join(",")}`, headers, parseChange7d, fetchImpl);
      // Without 7-day changes every holding is "left out" and the week says so; the trades still count.
      if (res.ok) change = res.data;
    }
    const w = week(balances.data, trades.data, change, now);
    weekPart = { ok: true, data: { ...w, sentences: whatMovedIt(w) } };
  }
  return { readAt, balances, pnl, week: weekPart, attribution: ATTRIBUTION };
}

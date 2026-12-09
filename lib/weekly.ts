/**
 * Wallet weekly: pure functions behind the tracker (the same code as packages/wallet-weekly in ChartRunner).
 *
 * Inputs are CoinGecko's on-chain wallet answers (Analyst plan or higher, docs read 09.12.2026):
 *   GET /onchain/wallets/{address}/balances?networks=solana     → parseBalances
 *   GET /onchain/wallets/{address}/pnl?networks=solana          → parsePnl (all-time, no period)
 *   GET /onchain/networks/solana/wallets/{address}/trades       → parseTrades (no from/to: the last 7 days)
 * plus the 7-day price change of listed coins (GET /coins/markets?ids=…&price_change_percentage=7d) → week().
 *
 * Rules (ChartRunner, "lieber ein Strich als eine Zahl"): a value CoinGecko did not send stays null and is never
 * turned into 0; sums over values with gaps say how many were missing; the week is a calculation and says so.
 */

export const NETWORK = "solana";
export const ATTRIBUTION = "Data provided by CoinGecko";

/** A decimal string or number → number; anything else (null, "", "NaN") → null. */
export function dec(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export interface Holding {
  mint: string;
  symbol: string | null;
  name: string | null;
  native: boolean;
  coinId: string | null;
  amount: number | null;
  priceUsd: number | null;
  valueUsd: number | null;
  change24hPct: number | null;
  reserveUsd: number | null;
}

export interface Balances {
  totalValueUsd: number | null;
  /** CoinGecko's count of holdings (may exceed holdings.length when paged). */
  totalHoldings: number | null;
  lastUpdatedAt: string | null;
  holdings: Holding[];
}

export function parseBalances(body: unknown): Balances | null {
  const a = obj(obj(obj(body)?.data)?.attributes);
  if (!a) return null;
  const net = arr(a.networks).map(obj).find((n) => n?.network === NETWORK) ?? null;
  const holdings = arr(a.balances)
    .map(obj)
    .filter((b): b is Record<string, unknown> => b !== null && (b.network === undefined || b.network === NETWORK) && str(b.address) !== null)
    .map(
      (b): Holding => ({
        mint: b.address as string,
        symbol: str(b.symbol),
        name: str(b.name),
        native: b.token_type === "native",
        coinId: str(b.coingecko_coin_id),
        amount: dec(b.balance),
        priceUsd: dec(b.price_usd),
        valueUsd: dec(b.value_usd),
        change24hPct: dec(b.h24_price_change_percentage),
        reserveUsd: dec(b.total_reserve_in_usd),
      }),
    );
  return {
    totalValueUsd: dec(net?.value_usd ?? a.total_value_usd),
    totalHoldings: typeof a.total_holdings === "number" ? a.total_holdings : null,
    lastUpdatedAt: str(net?.last_updated_at),
    holdings,
  };
}

export interface TokenPnl {
  mint: string;
  symbol: string | null;
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  buyUsd: number | null;
  sellUsd: number | null;
  buys: number | null;
  sells: number | null;
}

export interface Pnl {
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  tokens: TokenPnl[];
}

export function parsePnl(body: unknown): Pnl | null {
  const a = obj(obj(obj(body)?.data)?.attributes);
  if (!a) return null;
  const net = arr(a.networks).map(obj).find((n) => n?.network === NETWORK) ?? null;
  const tokens = arr(a.token_stats)
    .map(obj)
    .filter((t): t is Record<string, unknown> => t !== null && (t.network === undefined || t.network === NETWORK) && str(t.address) !== null)
    .map(
      (t): TokenPnl => ({
        mint: t.address as string,
        symbol: str(t.symbol),
        realizedUsd: dec(t.realized_pnl_usd),
        unrealizedUsd: dec(t.unrealized_pnl_usd),
        buyUsd: dec(t.total_buy_usd),
        sellUsd: dec(t.total_sell_usd),
        buys: typeof t.total_buy_count === "number" ? t.total_buy_count : null,
        sells: typeof t.total_sell_count === "number" ? t.total_sell_count : null,
      }),
    );
  return {
    realizedUsd: dec(net?.realized_pnl_usd ?? a.total_realized_pnl_usd),
    unrealizedUsd: dec(net?.unrealized_pnl_usd ?? a.total_unrealized_pnl_usd),
    tokens,
  };
}

export interface Trade {
  tx: string;
  at: string;
  kind: "buy" | "sell";
  fromMint: string;
  toMint: string;
  fromAmount: number | null;
  toAmount: number | null;
  volumeUsd: number | null;
  dex: string | null;
}

export interface Trades {
  trades: Trade[];
  /** True when CoinGecko has more pages (next_cursor): the week is then incomplete and says so. */
  more: boolean;
  cursor: string | null;
}

/** Anomalous trades (CoinGecko's flag) are left out, as the endpoint does by default. */
export function parseTrades(body: unknown): Trades | null {
  const o = obj(body);
  if (!o || !Array.isArray(o.data)) return null;
  const trades: Trade[] = [];
  for (const row of o.data) {
    const a = obj(obj(row)?.attributes);
    if (!a || a.is_anomalous === true) continue;
    const kind = a.kind === "buy" || a.kind === "sell" ? a.kind : null;
    const tx = str(a.tx_hash);
    const at = str(a.block_timestamp);
    const fromMint = str(a.from_token_address);
    const toMint = str(a.to_token_address);
    if (!kind || !tx || !at || !fromMint || !toMint || Number.isNaN(Date.parse(at))) continue;
    trades.push({ tx, at, kind, fromMint, toMint, fromAmount: dec(a.from_token_amount), toAmount: dec(a.to_token_amount), volumeUsd: dec(a.volume_in_usd), dex: str(a.pool_dex) });
  }
  trades.sort((x, y) => (x.at < y.at ? 1 : -1));
  const cursor = str(obj(o.meta)?.next_cursor);
  return { trades, more: cursor !== null, cursor };
}

/** Sum that keeps gaps visible: null when every value is missing, else the sum of the known ones and the missing count. */
export function sumKnown(values: (number | null)[]): { sum: number | null; missing: number } {
  let sum = 0;
  let known = 0;
  for (const v of values) {
    if (v === null) continue;
    sum += v;
    known += 1;
  }
  return { sum: known > 0 ? sum : null, missing: values.length - known };
}

export interface Mover {
  mint: string;
  symbol: string | null;
  /** Change of the current holding's value over 7 days at today's amount, USD. */
  moveUsd: number;
  change7dPct: number;
}

export interface Week {
  from: string;
  to: string;
  trades: number;
  buys: number;
  sells: number;
  boughtUsd: number | null;
  soldUsd: number | null;
  /** Trades whose USD volume CoinGecko did not report. */
  tradesWithoutUsd: number;
  /** Σ holding value × 7-day change / (100 + change): what today's holdings gained or lost in price over the week. */
  priceMoveUsd: number | null;
  /** Holdings with a value but no 7-day change (not a listed coin): left out of priceMoveUsd. */
  holdingsWithoutChange: number;
  /** Holdings worth more than their pool's liquidity (noMarket): left out of priceMoveUsd. */
  holdingsNoMarket: number;
  movers: Mover[];
  /** The trade list was paged and only the first page was read. */
  incomplete: boolean;
}

/**
 * The week. Trades of [now − 7 d, now]; the price move of the holdings as they are now. It ignores what was bought or
 * sold during the week at other prices (a calculation, explained on the page, not a ledger).
 */
export function week(balances: Balances, trades: Trades, change7dByCoin: Record<string, number | null>, now: Date): Week {
  const to = now.toISOString();
  const fromMs = now.getTime() - 7 * 24 * 3600 * 1000;
  const inWeek = trades.trades.filter((t) => {
    const ms = Date.parse(t.at);
    return ms >= fromMs && ms <= now.getTime();
  });
  const buys = inWeek.filter((t) => t.kind === "buy");
  const sells = inWeek.filter((t) => t.kind === "sell");
  const bought = sumKnown(buys.map((t) => t.volumeUsd));
  const sold = sumKnown(sells.map((t) => t.volumeUsd));
  const movers: Mover[] = [];
  let without = 0;
  let noMarketCount = 0;
  for (const h of balances.holdings) {
    if (h.valueUsd === null) continue;
    if (noMarket(h)) {
      noMarketCount += 1;
      continue;
    }
    const c = h.coinId ? change7dByCoin[h.coinId] : undefined;
    if (c === undefined || c === null || c <= -100) {
      without += 1;
      continue;
    }
    movers.push({ mint: h.mint, symbol: h.symbol, moveUsd: (h.valueUsd * c) / (100 + c), change7dPct: c });
  }
  movers.sort((a, b) => Math.abs(b.moveUsd) - Math.abs(a.moveUsd));
  return {
    from: new Date(fromMs).toISOString(),
    to,
    trades: inWeek.length,
    buys: buys.length,
    sells: sells.length,
    boughtUsd: bought.sum,
    soldUsd: sold.sum,
    tradesWithoutUsd: bought.missing + sold.missing,
    priceMoveUsd: movers.length > 0 ? movers.reduce((s, m) => s + m.moveUsd, 0) : null,
    holdingsWithoutChange: without,
    holdingsNoMarket: noMarketCount,
    movers,
    incomplete: trades.more,
  };
}

const usd = (v: number): string => {
  const a = Math.abs(v);
  const t = a >= 1e6 ? `$${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `$${(a / 1e3).toFixed(1)}K` : `$${a.toFixed(2)}`;
  return v < 0 ? `−${t}` : t;
};
const signedUsd = (v: number): string => (v >= 0 ? `+${usd(v)}` : usd(v));

/** "What moved it": up to `n` short English sentences, each built only from numbers present in the week. */
export function whatMovedIt(w: Week, n = 3): string[] {
  const out: string[] = [];
  for (const m of w.movers.slice(0, n)) {
    out.push(`${m.symbol ?? "A token"} ${m.change7dPct >= 0 ? "rose" : "fell"} ${Math.abs(m.change7dPct).toFixed(1)}% this week: ${signedUsd(m.moveUsd)} on what you hold.`);
  }
  if (w.trades > 0) {
    const parts = [`${w.trades} trade${w.trades === 1 ? "" : "s"} (${w.buys} buy${w.buys === 1 ? "" : "s"}, ${w.sells} sell${w.sells === 1 ? "" : "s"})`];
    if (w.boughtUsd !== null) parts.push(`${usd(w.boughtUsd)} bought`);
    if (w.soldUsd !== null) parts.push(`${usd(w.soldUsd)} sold`);
    out.push(`${parts.join(", ")}${w.incomplete ? ", more than one page: not all trades are counted" : ""}.`);
  } else {
    out.push("No trades in the last 7 days.");
  }
  if (w.holdingsNoMarket > 0) out.push(`${w.holdingsNoMarket} holding${w.holdingsNoMarket === 1 ? " is" : "s are"} worth more than ${w.holdingsNoMarket === 1 ? "its pool holds" : "their pools hold"} and left out.`);
  if (w.holdingsWithoutChange > 0) out.push(`${w.holdingsWithoutChange} holding${w.holdingsWithoutChange === 1 ? " has" : "s have"} no 7-day price and ${w.holdingsWithoutChange === 1 ? "is" : "are"} left out.`);
  return out;
}

/** Base58, 32–44 characters: the only addresses the tracker accepts. Checked before any call. */
export const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isSolanaAddress = (v: string): boolean => SOLANA_ADDRESS.test(v);

/** Holdings worth less than this (USD) are "small balances": listed last and folded away. */
export const DUST_USD = 0.01;

/**
 * No market for this size: the holding is worth more (at CoinGecko's price) than its pool holds in liquidity, so that
 * value could not be sold for. Typical for spam tokens airdropped with a made-up price. Unknown liquidity is not judged.
 */
export const noMarket = (h: Holding): boolean => h.valueUsd !== null && h.reserveUsd !== null && h.valueUsd > h.reserveUsd;

/**
 * The wallet's value without holdings that have no market for their size: CoinGecko's total minus those holdings, and
 * how many were left out. Subtracting keeps the holdings beyond the first page in the total.
 */
export function marketValue(b: Balances): { totalUsd: number | null; excluded: number; excludedUsd: number } {
  const out = b.holdings.filter(noMarket);
  const excludedUsd = out.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  // Clamped at 0 only against float noise; CoinGecko's total includes every holding it lists.
  return { totalUsd: b.totalValueUsd === null ? null : Math.max(0, b.totalValueUsd - excludedUsd), excluded: out.length, excludedUsd };
}

/**
 * Display order of the holdings list: valued holdings by value (largest first), then holdings without a price (CoinGecko
 * sent no value: never shown as worthless), then holdings with no market for their size, then small balances below
 * DUST_USD.
 */
export function splitHoldings(holdings: Holding[], dustUsd = DUST_USD): { valued: Holding[]; unpriced: Holding[]; noMarket: Holding[]; dust: Holding[] } {
  const valued: Holding[] = [];
  const unpriced: Holding[] = [];
  const none: Holding[] = [];
  const dust: Holding[] = [];
  for (const h of holdings) {
    if (h.valueUsd === null) unpriced.push(h);
    else if (noMarket(h)) none.push(h);
    else if (Math.abs(h.valueUsd) < dustUsd) dust.push(h);
    else valued.push(h);
  }
  valued.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  none.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  return { valued, unpriced, noMarket: none, dust };
}

/**
 * A token amount for display: whole numbers with separators from 1,000 up, up to 4 decimals from 1, and 4 significant
 * digits below 1 (0.0048 stays 0.0048, never 0). Exactly 0 is "0"; a missing amount is null for the caller's dash.
 */
export function fmtAmount(v: number | null): string | null {
  if (v === null || !Number.isFinite(v)) return null;
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1000) return Math.round(v).toLocaleString("en-US");
  if (a >= 1) return Number(v.toFixed(4)).toLocaleString("en-US", { maximumFractionDigits: 4 });
  const p = Number(v.toPrecision(4));
  return p.toLocaleString("en-US", { maximumSignificantDigits: 4, maximumFractionDigits: 20 });
}

/** A missing value. */
export const NA = "–";

/** Dollars, compact above $1,000; a dash when CoinGecko sent nothing. */
export function fmtUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return NA;
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `$${(v / 1e3).toFixed(1)}K`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  if (a >= 10) return `$${v.toFixed(0)}`;
  return `$${v.toFixed(2)}`;
}

export const shortAddress = (a: string): string => (a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

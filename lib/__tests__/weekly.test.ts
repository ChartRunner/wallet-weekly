import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dec, fmtAmount, isSolanaAddress, parseBalances, parsePnl, parseTrades, marketValue, noMarket, splitHoldings, sumKnown, week, whatMovedIt } from "../weekly";

const fx = (n: string) => JSON.parse(readFileSync(join(__dirname, "../../fixtures", n), "utf8"));
const NOW = new Date("2026-12-09T12:00:00Z");

describe("parsers (doc-shaped samples)", () => {
  it("balances: numbers from strings, a missing value stays null", () => {
    const b = parseBalances(fx("balances.sample.json"))!;
    expect(b.totalValueUsd).toBe(1500);
    expect(b.lastUpdatedAt).toBe("2026-12-09T12:00:00Z");
    expect(b.holdings).toHaveLength(4);
    expect(b.holdings[0]).toMatchObject({ symbol: "SOL", native: true, amount: 5, valueUsd: 1000, coinId: "solana" });
    expect(b.holdings[3]).toMatchObject({ symbol: "UNP", priceUsd: null, valueUsd: null });
  });
  it("pnl: totals of the solana network, null unrealized stays null", () => {
    const p = parsePnl(fx("pnl.sample.json"))!;
    expect(p).toMatchObject({ realizedUsd: 120.5, unrealizedUsd: -30 });
    expect(p.tokens[1]!.unrealizedUsd).toBeNull();
  });
  it("pnl: a zero CoinGecko sends stays 0, a total it does not send stays null (the card shows a dash)", () => {
    const zero = { data: { attributes: { networks: [{ network: "solana", realized_pnl_usd: "0", unrealized_pnl_usd: "0" }], token_stats: [] } } };
    expect(parsePnl(zero)).toMatchObject({ realizedUsd: 0, unrealizedUsd: 0 });
    const none = { data: { attributes: { networks: [], token_stats: [] } } };
    expect(parsePnl(none)).toMatchObject({ realizedUsd: null, unrealizedUsd: null });
    const nulls = { data: { attributes: { networks: [{ network: "solana", realized_pnl_usd: null, unrealized_pnl_usd: "" }], token_stats: [] } } };
    expect(parsePnl(nulls)).toMatchObject({ realizedUsd: null, unrealizedUsd: null });
  });
  it("trades: newest first, anomalous dropped, cursor means more", () => {
    const t = parseTrades(fx("trades.sample.json"))!;
    expect(t.trades.map((x) => x.tx)).toEqual(["tx1", "tx2", "tx3", "tx5"]);
    expect(t.more).toBe(false);
    expect(parseTrades({ data: [], meta: { next_cursor: "abc" } })!.more).toBe(true);
  });
  it("refuses other shapes", () => {
    expect(parseBalances({})).toBeNull();
    expect(parsePnl(null)).toBeNull();
    expect(parseTrades({ data: {} })).toBeNull();
  });
});

describe("week", () => {
  const b = parseBalances(fx("balances.sample.json"))!;
  const t = parseTrades(fx("trades.sample.json"))!;
  const w = week(b, t, { solana: 10, "jupiter-exchange-solana": -20 }, NOW);

  it("counts only the last 7 days and keeps unknown USD visible", () => {
    expect(w).toMatchObject({ trades: 3, buys: 2, sells: 1, boughtUsd: 200, soldUsd: 90, tradesWithoutUsd: 1, incomplete: false });
  });
  it("price move = value × c / (100 + c); unlisted coins are left out and counted", () => {
    // SOL: 1000 × 10/110 = 90.909…; JUP: 400 × −20/80 = −100.
    expect(w.movers.map((m) => m.symbol)).toEqual(["JUP", "SOL"]);
    expect(w.movers[0]!.moveUsd).toBeCloseTo(-100, 6);
    expect(w.movers[1]!.moveUsd).toBeCloseTo(90.909, 3);
    expect(w.priceMoveUsd).toBeCloseTo(-9.091, 3);
    expect(w.holdingsWithoutChange).toBe(1); // Bonk has a value but no coin id; UNP has no value at all
  });
  it("no 7-day changes at all is a dash, not zero", () => {
    expect(week(b, t, {}, NOW).priceMoveUsd).toBeNull();
  });
  it("sentences use only numbers that exist", () => {
    expect(whatMovedIt(w)).toEqual([
      "JUP fell 20.0% this week: −$100.00 on what you hold.",
      "SOL rose 10.0% this week: +$90.91 on what you hold.",
      "3 trades (2 buys, 1 sell), $200.00 bought, $90.00 sold.",
      "1 holding has no 7-day price and is left out.",
    ]);
    const empty = week(b, { trades: [], more: false, cursor: null }, {}, NOW);
    expect(whatMovedIt(empty)).toEqual(["No trades in the last 7 days.", "3 holdings have no 7-day price and are left out."]);
  });
});

describe("helpers", () => {
  it("dec never invents a zero", () => {
    expect(dec("1.5")).toBe(1.5);
    expect(dec(null)).toBeNull();
    expect(dec("")).toBeNull();
    expect(dec("abc")).toBeNull();
    expect(sumKnown([null, null])).toEqual({ sum: null, missing: 2 });
    expect(sumKnown([1, null, 2])).toEqual({ sum: 3, missing: 1 });
  });
  it("addresses", () => {
    expect(isSolanaAddress("So11111111111111111111111111111111111111112")).toBe(true);
    expect(isSolanaAddress("0x4b3f1048c55faa0c0873e249e541139360501f2a")).toBe(false);
    expect(isSolanaAddress("O0lI".repeat(10))).toBe(false);
  });
});

describe("display helpers", () => {
  it("fmtAmount never rounds a small balance to 0", () => {
    expect(fmtAmount(0.0048)).toBe("0.0048");
    expect(fmtAmount(0.000012346)).toBe("0.00001235");
    expect(fmtAmount(0)).toBe("0");
    expect(fmtAmount(1.23456)).toBe("1.2346");
    expect(fmtAmount(358062.4)).toBe("358,062");
    expect(fmtAmount(null)).toBeNull();
  });
  it("splitHoldings: valued by value, then unpriced, then small balances", () => {
    const h = (mint: string, valueUsd: number | null) => ({ mint, symbol: mint, name: null, native: false, coinId: null, amount: 1, priceUsd: null, valueUsd, change24hPct: null, reserveUsd: null });
    const s = splitHoldings([h("dust", 0.004), h("small", 0.3), h("none", null), h("big", 12), h("zero", 0)]);
    expect(s.valued.map((x) => x.mint)).toEqual(["big", "small"]);
    expect(s.unpriced.map((x) => x.mint)).toEqual(["none"]);
    expect(s.dust.map((x) => x.mint)).toEqual(["dust", "zero"]);
  });
  it("noMarket: a holding worth more than its pool's liquidity leaves the total and the week", () => {
    const h = (mint: string, valueUsd: number | null, reserveUsd: number | null, coinId: string | null = null) => ({ mint, symbol: mint, name: null, native: false, coinId, amount: 1, priceUsd: null, valueUsd, change24hPct: null, reserveUsd });
    const spam = h("spam", 85_000_000, 268_000);
    const ok = h("sol", 1000, 16_000_000_000, "solana");
    const unknown = h("unknown", 50, null);
    expect([spam, ok, unknown].map(noMarket)).toEqual([true, false, false]);
    const b = { totalValueUsd: 85_001_050, totalHoldings: 3, lastUpdatedAt: null, holdings: [spam, ok, unknown] };
    expect(marketValue(b)).toEqual({ totalUsd: 1050, excluded: 1, excludedUsd: 85_000_000 });
    expect(marketValue({ ...b, totalValueUsd: null }).totalUsd).toBeNull();
    const s = splitHoldings(b.holdings);
    expect(s.valued.map((x) => x.mint)).toEqual(["sol", "unknown"]);
    expect(s.noMarket.map((x) => x.mint)).toEqual(["spam"]);
    const w = week(b, { trades: [], more: false, cursor: null }, { solana: 10 }, new Date("2026-12-09T12:00:00Z"));
    expect(w.holdingsNoMarket).toBe(1);
    expect(w.movers.map((m) => m.mint)).toEqual(["sol"]);
    expect(whatMovedIt(w).some((t) => t.includes("1 holding is worth more than its pool holds"))).toBe(true);
  });
});

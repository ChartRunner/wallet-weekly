"use client";

import { useCallback, useEffect, useId, useState, useSyncExternalStore } from "react";
import type { Brief, Part } from "@/lib/brief";
import { fmtAmount, fmtUsd, isSolanaAddress, marketValue, NA, shortAddress, splitHoldings, type Holding } from "@/lib/weekly";

/**
 * The tracker: what a Solana wallet holds, its all-time profit and its week, read from CoinGecko through /api/brief.
 * Watched addresses live in this browser only (localStorage), never on the server. Read only: nothing here signs or
 * trades. A value CoinGecko did not send is a dash.
 */

const WATCH_KEY = "ww_watch";
const WATCH_MAX = 8;

const listeners = new Set<() => void>();
let cache: { raw: string | null; list: string[] } = { raw: null, list: [] };
function readWatch(): string[] {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(WATCH_KEY);
  if (raw === cache.raw) return cache.list;
  let list: string[] = [];
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(v)) list = v.filter((x): x is string => typeof x === "string" && isSolanaAddress(x)).slice(0, WATCH_MAX);
  } catch {
    list = [];
  }
  cache = { raw, list };
  return list;
}
function writeWatch(list: string[]) {
  window.localStorage.setItem(WATCH_KEY, JSON.stringify(list));
  for (const l of listeners) l();
}
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};
const EMPTY: string[] = [];

type Load = { state: "idle" | "loading" } | { state: "ok"; brief: Brief } | { state: "error"; busy: boolean };

function useBrief(address: string | null): { load: Load; retry: () => void } {
  const [done, setDone] = useState<{ key: string; load: Load } | null>(null);
  const [tick, setTick] = useState(0);
  const key = address ? `${address}#${tick}` : null;
  useEffect(() => {
    if (!address || !key) return;
    const ctrl = new AbortController();
    fetch("/api/brief", { method: "POST", signal: ctrl.signal, headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ address }) })
      .then(async (r) => setDone({ key, load: r.ok ? { state: "ok", brief: (await r.json()) as Brief } : { state: "error", busy: r.status === 429 || r.status === 503 } }))
      .catch(() => {
        if (!ctrl.signal.aborted) setDone({ key, load: { state: "error", busy: false } });
      });
    return () => ctrl.abort();
  }, [address, key]);
  const load: Load = !key ? { state: "idle" } : done?.key === key ? done.load : { state: "loading" };
  return { load, retry: useCallback(() => setTick((t) => t + 1), []) };
}

const signed = (v: number | null): string => (v === null ? NA : v < 0 ? `−${fmtUsd(-v)}` : `${v > 0 ? "+" : ""}${fmtUsd(v)}`);
const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
const tone = (v: number | null): string => (v === null || v === 0 ? "" : v > 0 ? "up" : "down");
const pct = (v: number | null): string => (v === null ? NA : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`);

function why(p: Part<unknown>): string {
  if (p.ok) return "";
  if (p.reason === "not_configured") return "Wallet data is not configured on this server.";
  if (p.reason === "rate_limited") return "CoinGecko is busy. Try again in a minute.";
  return "CoinGecko did not answer for this part. Nothing is shown rather than a wrong number.";
}

function Figure({ label, value, className = "", note }: { label: string; value: string; className?: string; note?: string }) {
  return (
    <div className="figure">
      <span className="label">{label}</span>
      <span className={`value ${className}`}>{value}</span>
      {note && <span className="note">{note}</span>}
    </div>
  );
}

function HoldingRow({ h, noMarket = false }: { h: Holding; noMarket?: boolean }) {
  return (
    <li className="row">
      <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <span className="sym">
          <bdi>{h.symbol ?? shortAddress(h.mint)}</bdi>
        </span>
        {noMarket ? (
          <span className="name nomarket">No market for this size</span>
        ) : (
          <span className="name">
            <bdi>{h.name ?? h.mint}</bdi>
          </span>
        )}
      </span>
      <span className="num amt">{fmtAmount(h.amount) ?? NA}</span>
      <span className={`num${noMarket ? " struck" : ""}`}>{fmtUsd(h.valueUsd)}</span>
      <span className={`num ${tone(h.change24hPct)}`} style={{ fontSize: 12 }}>
        {pct(h.change24hPct)}
      </span>
    </li>
  );
}

/** Valued holdings by value, then those without a price, then small balances (under $0.01) folded behind a toggle. */
function HoldingList({ holdings }: { holdings: Holding[] }) {
  const [showDust, setShowDust] = useState(false);
  const { valued, unpriced, noMarket, dust } = splitHoldings(holdings);
  if (holdings.length === 0) return <li className="msg">No Solana tokens in this wallet.</li>;
  return (
    <>
      {[...valued, ...unpriced].map((h) => (
        <HoldingRow key={h.mint} h={h} />
      ))}
      {noMarket.map((h) => (
        <HoldingRow key={h.mint} h={h} noMarket />
      ))}
      {dust.length > 0 && (
        <li>
          <button type="button" className="dust" onClick={() => setShowDust((v) => !v)} aria-expanded={showDust} data-testid="dust-toggle">
            <span>Small balances · {dust.length}</span>
            <span aria-hidden="true">{showDust ? "−" : "+"}</span>
          </button>
        </li>
      )}
      {showDust && dust.map((h) => <HoldingRow key={h.mint} h={h} />)}
    </>
  );
}

export function Tracker() {
  const watch = useSyncExternalStore(subscribe, readWatch, () => EMPTY);
  const [picked, setPicked] = useState<string | null>(null);
  const address = picked && watch.includes(picked) ? picked : (watch[0] ?? null);
  const { load, retry } = useBrief(address);
  const [view, setView] = useState<"holdings" | "week">("holdings");
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const ids = useId();
  const valid = isSolanaAddress(text.trim());
  const showForm = adding || watch.length === 0;

  const add = () => {
    const a = text.trim();
    if (!isSolanaAddress(a)) return;
    if (!watch.includes(a)) writeWatch([...watch, a].slice(0, WATCH_MAX));
    setPicked(a);
    setText("");
    setAdding(false);
  };
  const remove = (a: string) => writeWatch(watch.filter((w) => w !== a));

  const brief = load.state === "ok" ? load.brief : null;
  const bal = brief?.balances;
  const pnl = brief?.pnl;
  const wk = brief?.week;
  const mv = bal?.ok ? marketValue(bal.data) : null;

  return (
    <section aria-labelledby={`${ids}-title`} className="card" data-testid="tracker">
      <div className="card-head">
        <h2 id={`${ids}-title`}>Tracker</h2>
        <span className="tag">Read only · Solana</span>
      </div>

      <div className="wallets" role="group" aria-label="Wallets">
        {watch.map((w) => (
          <span key={w} style={{ display: "flex" }}>
            <button type="button" className="btn addr" onClick={() => setPicked(w)} aria-pressed={w === address} title={w}>
              {shortAddress(w)}
            </button>
            <button type="button" className="btn x" onClick={() => remove(w)} aria-label={`Stop watching ${shortAddress(w)}`}>
              ×
            </button>
          </span>
        ))}
        {showForm ? (
          <form
            className="addform"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <label htmlFor={`${ids}-add`} style={{ position: "absolute", left: -9999 }}>
              Solana address to watch
            </label>
            <input id={`${ids}-add`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a Solana address" autoComplete="off" spellCheck={false} />
            <button type="submit" className="btn go" disabled={!valid}>
              Watch
            </button>
          </form>
        ) : (
          watch.length < WATCH_MAX && (
            <button type="button" className="btn add" onClick={() => setAdding(true)}>
              + Watch a wallet
            </button>
          )
        )}
      </div>

      {!address ? (
        <p className="msg" style={{ borderTop: "1px solid var(--line)" }}>
          Watch any Solana address to see its holdings, profit and week. The list stays in this browser.
        </p>
      ) : load.state === "error" ? (
        <div className="error">
          <p role="status" style={{ margin: 0 }}>
            {load.busy ? "The demo is busy right now. Try again in a minute." : "Wallet data unavailable right now. Nothing is shown rather than a wrong number."}
          </p>
          <button type="button" className="btn" onClick={retry}>
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="figures" aria-busy={load.state !== "ok"}>
            <Figure label="Value" value={mv ? fmtUsd(mv.totalUsd) : brief ? NA : "…"} note={mv && mv.excluded > 0 ? `${count(mv.excluded, "holding")} left out: no market for this size` : undefined} />
            <Figure label="Realized" value={pnl?.ok ? signed(pnl.data.realizedUsd) : brief ? NA : "…"} className={pnl?.ok ? tone(pnl.data.realizedUsd) : ""} note="all time" />
            <Figure label="Unrealized" value={pnl?.ok ? signed(pnl.data.unrealizedUsd) : brief ? NA : "…"} className={pnl?.ok ? tone(pnl.data.unrealizedUsd) : ""} note="all time" />
          </div>

          <div role="tablist" aria-label="Tracker view" className="tabs">
            {(["holdings", "week"] as const).map((v) => (
              <button key={v} type="button" role="tab" className="tab" aria-selected={view === v} onClick={() => setView(v)}>
                {v === "holdings" ? `Holdings${bal?.ok ? ` ${bal.data.holdings.length}` : ""}` : "This week"}
              </button>
            ))}
          </div>

          {view === "holdings" ? (
            bal && !bal.ok ? (
              <p className="msg">{why(bal)}</p>
            ) : (
              <ul className="rows" aria-label="Holdings" data-testid="holdings">
                {bal?.ok ? <HoldingList holdings={bal.data.holdings} /> : <li className="msg">Loading…</li>}
              </ul>
            )
          ) : wk && !wk.ok ? (
            <p className="msg">{why(wk)}</p>
          ) : wk?.ok ? (
            <div className="week" data-testid="week">
              <div className="figures">
                <Figure label="Price move" value={signed(wk.data.priceMoveUsd)} className={tone(wk.data.priceMoveUsd)} note="holdings × 7d change" />
                <Figure label="Bought" value={fmtUsd(wk.data.boughtUsd)} note={count(wk.data.buys, "buy")} />
                <Figure label="Sold" value={fmtUsd(wk.data.soldUsd)} note={count(wk.data.sells, "sell")} />
              </div>
              <div className="moved">
                <span className="tag" style={{ fontSize: 10, color: "var(--dim)" }}>
                  What moved it
                </span>
                <ul>
                  {wk.data.sentences.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
              <p className="small">A calculation, not a statement: today&apos;s holdings times each coin&apos;s 7-day price change, plus the trades of the last 7 days.</p>
            </div>
          ) : (
            <p className="msg">Loading…</p>
          )}
        </>
      )}

      <p className="source">
        {brief?.attribution ?? "Data provided by CoinGecko"}
        {brief ? ` · read ${new Date(brief.readAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}` : ""}. Watched addresses stay in this browser.
      </p>
    </section>
  );
}

# Wallet Weekly · Solana

Paste any Solana address and see, in one card: what the wallet is worth, the profit it took and holds on paper, and
what moved it this week, in plain English. Watch up to eight wallets; the list stays in your browser. Read only:
nothing connects, signs or trades.

This is not a chain radar, not a swap check and not a launchpad study: one card for one Solana address, with what it
holds, the profit CoinGecko reports for it, and what moved it this week.

Built for the Superteam × CoinGecko **Long Tail** hackathon, track _Consumer Apps_. New project, started 9 December 2026.
The same tracker also runs inside [ChartRunner](https://app.chartrunner.xyz) under Portfolio → Wallet (ChartRunner's
private app, switch `wallet_tracker`, on in production since 9 December 2026); this repository is the stand-alone version.

- Live demo (no login): https://wallet-weekly.vercel.app
- Demo video: https://www.youtube.com/watch?v=P5IVj0hUx6s

## Setup

```bash
pnpm install
cp .env.example .env.local  # set COINGECKO_API_KEY (Analyst plan or higher: the wallet endpoints need it)
pnpm dev                    # http://localhost:3000
pnpm test                   # parsers, the week, the brief, the spending guard
```

## How Coingecko API is used

| What | Endpoint | Where |
| --- | --- | --- |
| Holdings and value | `/onchain/wallets/{address}/balances?networks=solana` | `lib/brief.ts`, parsed in `lib/weekly.ts` (`parseBalances`) |
| Profit taken and on paper (all time) | `/onchain/wallets/{address}/pnl?networks=solana` | `lib/brief.ts`, `parsePnl` |
| This week's trades | `/onchain/networks/solana/wallets/{address}/trades` (no from/to: the last 7 days) | `lib/brief.ts`, `parseTrades` |
| 7-day price change of each listed coin | `/coins/markets?ids=…&price_change_percentage=7d` | `lib/brief.ts`, `week()` |

"This week" is a calculation, and the card says so: today's holdings times each coin's 7-day change, plus the trades of
the last 7 days. A coin without a 7-day price is left out and counted as such. A value CoinGecko did not send shows as a
dash, never as 0: `$0.00` on the card means CoinGecko sent a zero (tested in `lib/__tests__/weekly.test.ts`). Each part (holdings, profit, week) fails on its own and says why.

## How Solana is used

Every figure is Solana on-chain data: SPL token balances, realised and unrealised PnL per token, and DEX trades of the
wallet. Addresses are checked as base58 before any call.

## Privacy and cost

- The address goes to CoinGecko to fetch the data (CoinGecko receives it in the request URL). This app sends it in a
  POST body, so it is not in our request logs, and does not store or log it; answers are not cached. The watch list
  lives in your browser's localStorage.
- The API key stays on the server (`app/api/brief`). Each look-up costs four CoinGecko calls, so the public demo caps
  them per instance: 10 a minute per visitor and 500 a UTC day (`lib/limit.ts`). `WALLET_WEEKLY_OFF=1` pauses it.

## Risks and limits

- PnL is CoinGecko's all-time figure; there is no PnL for a week, so the week is our calculation from prices and trades.
- Only coins CoinGecko lists have a 7-day change; long-tail tokens without one are left out of the price move.
- The spending guard counts per server instance, so it is a cap per instance, not a global one.

## Screenshots

Live demo on 9 December 2026, 19:15 Berlin, watching the public System Program address `1111…1111` (it collects
airdropped tokens, including spam, so it shows the "no market for this size" rule). Realized and Unrealized read
`$0.00` because CoinGecko answered 0 for this address: it only receives tokens (it is a program address with no key, so it cannot swap).

![Holdings](docs/screenshot-holdings.jpg)

![This week](docs/screenshot-week.jpg)

## Inside ChartRunner

The same tracker in ChartRunner's production app (app.chartrunner.xyz → Portfolio → Wallet → Tracker), taken on
14 December 2026 at 20:15 UTC as a guest without login, build `V0.1.0+9a9f513d` (shown in the footer). It watches the
same public System Program address `1111…1111`; the figures are live values from that moment.

![ChartRunner, Portfolio → Wallet: tracker with value, realized and unrealized PnL and holdings](docs/inside-chartrunner/a-tracker-holdings.jpg)

![ChartRunner, tracker tab "This week": price move and what moved it](docs/inside-chartrunner/c-tracker-this-week.jpg)

Data by CoinGecko API.

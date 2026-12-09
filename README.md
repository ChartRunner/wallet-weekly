# Wallet Weekly · Solana

Connect a Solana wallet, or paste an address, and get a short note in plain English: what your wallet is worth, what
moved it this week and why, and the profit you took or hold on paper. One page, no charts to decode.

Built for the Superteam × CoinGecko **Long Tail** hackathon, track _Consumer Apps_. New project, started 9 December 2026.

- Live app: `[link]`
- Demo video: `[link]`

## Setup

```bash
npm install
cp .env.example .env        # set COINGECKO_API_KEY (Analyst plan needed for wallet endpoints)
npm run dev                 # http://localhost:3000
npm test
```

## How Coingecko API is used

| What | Endpoint | Where |
| --- | --- | --- |
| Holdings and value | `/onchain/wallets/{address}/token_balances?networks=solana` | `api/brief.ts` |
| This week's trades | `/onchain/wallets/{address}/trades?networks=solana` (last 7 days) | `api/brief.ts` |
| Profit taken and on paper | `/onchain/wallets/{address}/pnl?networks=solana` | `api/brief.ts` |
| Price change of each token | `/onchain/simple/networks/solana/token_price/{addresses}` | `lib/week.ts` |

The key stays on the server (`api/`). Every number shows its source and read time; a missing value shows as a dash.

## How Solana is used

You connect a Solana wallet through Wallet Standard (Phantom, Solflare, Backpack) to fill in your address. Nothing is
signed or sent. All figures are Solana on-chain data.

## Privacy

Your address is sent to CoinGecko to fetch the data. This app does not store or log it.

`[2–4 screenshots]`

Data by CoinGecko API.

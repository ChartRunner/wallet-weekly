Doc-shaped samples, NOT real answers: field names and nesting from docs.coingecko.com (wallet token balances, wallet
PnL, wallet trades; read 09.12.2026), values invented for the tests, mints are well-known public token mints.

The spike on 09.12.2026 (branch `spike/wallet`, `spike/results/wallet-shape.json`) called all three endpoints with a real
wallet and recorded only the shape of each answer (status, field names, counts; no address, no values). The field names
match these samples and the parsers in `lib/weekly.ts`.

# S0 spike: wallet endpoints on Solana

Run in your own shell with the key in the environment, for one public wallet (a treasury listed on CoinGecko's public
treasuries page, never a private person's wallet):

```bash
A=<public treasury address>
for p in "pnl" "trades" "token_balances"; do
  curl -s -H "x-cg-pro-api-key: $COINGECKO_API_KEY" \
    "https://pro-api.coingecko.com/api/v3/onchain/wallets/$A/$p?networks=solana" | head -c 1500; echo; done
```

Record per endpoint: HTTP status, fields present, null fields, response time. Save as `plan/belege/<date>-wallet-spike.md`
in chartrunner-cli (without the key and without headers).

# wallet-weekly: Regeln für Agenten

Stand: 20.12.2026. Eigenständige Version des Wallet-Trackers (wallet-weekly.vercel.app): eine Karte je Solana-Adresse mit Wert, PnL laut CoinGecko und der Woche. In der ChartRunner-App läuft derselbe Tracker hinter dem Schalter `wallet_tracker`.

Teil von ChartRunner (gamifiziertes Trading auf Solana, app.chartrunner.xyz). Für alles, was die App betrifft, gelten
die Regeln im privaten App-Repo; bei Widerspruch gilt die App.

## Arbeitsweise

- Branch von `main`, PR nach `main`. Nie direkt auf `main` pushen. **Julian** (`ssjjul3`) reviewt und merged.
- Prüfen: `pnpm test`; CI in `.github/workflows/ci.yml`, Geheimnis-Scan in `scan.yml`.
- Keinen Test abschalten oder abschwächen, damit CI grün wird. Neue Abhängigkeiten nur nach Rückfrage.
- Dieses Repo ist öffentlich: keine Namen oder Inhalte privater Repos, keine internen Hosts, Projekt-IDs oder App-Pfade hineinschreiben, auch nicht in Commit-Nachrichten.

## Für dieses Repo

- **Nur lesen.** Nichts verbindet, signiert oder handelt.
- CoinGecko-Schlüssel nur serverseitig. Der Analyst-Key aus dem Hackathon läuft am 31.12.2026 aus; ohne gültigen Key sagt jede Fläche „nicht konfiguriert“, nie eine Zahl.

## Immer

- Ein Agent handelt nie: kein Swap, keine Order, keine Überweisung, keine Signatur mit echtem Geld.
- Schlüssel und `.env`-Werte nie ins Repo, in Logs oder in den Chat. Variablennamen lesen ist in Ordnung, Werte nicht.
- Ein Bericht über Code ist eine Beschreibung, keine Messung. Lieber ein Strich als eine Zahl ohne Quelle.

import { Tracker } from "@/components/Tracker";

export default function Page() {
  return (
    <main className="page">
      <header className="intro">
        <h1>Wallet Weekly</h1>
        <p>
          Paste any Solana address to see what it holds, the profit it took or holds on paper, and what moved it this week. Read only:
          nothing here connects, signs or trades.
        </p>
      </header>
      <Tracker />
      <footer className="foot">
        Built for the Superteam × CoinGecko Long Tail hackathon. The same code is built into ChartRunner, switched off there until a release.{" "}
        <a href="https://github.com/ChartRunner/wallet-weekly">Source</a>
      </footer>
    </main>
  );
}

#!/usr/bin/env node
// CLI agent: node scout.mjs <solana-token-address> [--wallet <address>] [--watch <minutes>]
import { scout, memoText } from "./agent.mjs";

const args = process.argv.slice(2);
const address = args.find((a) => !a.startsWith("--"));
const wallet = args.includes("--wallet") ? args[args.indexOf("--wallet") + 1] : null;
const watch = args.includes("--watch") ? Number(args[args.indexOf("--watch") + 1]) : 0;

if (!address) {
  console.error("Usage: node scout.mjs <solana-token-address> [--wallet <address>] [--watch <minutes>]");
  process.exit(1);
}

let lastVerdict = null;
async function run() {
  const report = await scout(address, wallet);
  console.log(memoText(report));
  if (lastVerdict && lastVerdict !== report.risk.verdict) {
    console.log(`\n⚠ Verdict changed: ${lastVerdict} → ${report.risk.verdict}`);
  }
  lastVerdict = report.risk.verdict;
}

await run();
if (watch > 0) {
  console.log(`\nWatching every ${watch} minute(s). Ctrl-C to stop.`);
  setInterval(() => run().catch((e) => console.error(e.message)), watch * 60_000);
}

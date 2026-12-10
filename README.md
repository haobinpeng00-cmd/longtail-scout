# LongTail Scout

An AI due-diligence agent for Solana long-tail tokens, built for the
CoinGecko × Superteam **Long Tail** hackathon (AI Agents track).

Paste any Solana token address and the agent writes a memo — verdict,
risk score, and the reasons — where **every claim cites the figure
behind it**. Nothing is invented: price, FDV, DEX liquidity, pool age,
volume, and trader concentration all come from live CoinGecko onchain
data, and optional wallet exposure comes from Solana RPC.

## Run it

```sh
npm start          # web UI on http://localhost:4173
npm run scout -- EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
npm run scout -- <token-address> --wallet <your-wallet> --watch 15
```

No dependencies. Node 18+.

Optional environment:

- `COINGECKO_API_KEY` — your CoinGecko API plan key (hackathon Analyst
  access). Without it, the agent uses the public onchain endpoints.
- `SOLANA_RPC_URL` — custom Solana RPC endpoint.
- `PORT` — web UI port.

## How CoinGecko API is used

CoinGecko data is the core of the agent. With `COINGECKO_API_KEY` set
(hackathon Analyst access), requests go to the CoinGecko Pro API;
without a key, the public GeckoTerminal endpoints are used as fallback.

- `GET pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/{address}`
  — price, FDV, market cap, total DEX reserve, 24h volume,
  CoinGecko listing id.
- `GET pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/{address}/pools`
  — per-pool reserve, volume, price change, buy/sell counts,
  unique traders, pool age.
- `GET pro-api.coingecko.com/api/v3/coins/{id}` — for listed tokens:
  market-cap rank, categories, 7d/30d change, distance from ATH.

The risk engine (`agent.mjs`) turns those figures into transparent,
rule-based flags: liquidity depth, liquidity/FDV ratio, pool age,
missing CoinGecko listing, price-move extremes, trader concentration,
and sell pressure. Each flag prints the number that triggered it, and
the memo lists its sources.

## How Solana is used

- The subject is Solana onchain tokens and their DEX pools
  (Raydium, Orca, Meteora, PumpSwap, …) via CoinGecko onchain data.
- Wallet exposure is read live from Solana RPC
  (`getTokenAccountsByOwner`) and valued at the CoinGecko price.
- The CLI watch mode re-scouts on an interval and alerts when the
  verdict changes, so it can guard a position unattended.

## Screenshots

![BONK memo — WATCH verdict](docs/screenshot-bonk.svg)

![USDC memo — CALM verdict](docs/screenshot-usdc.svg)

![CLI agent memo](docs/screenshot-cli.svg)

Data by CoinGecko. Not financial advice.

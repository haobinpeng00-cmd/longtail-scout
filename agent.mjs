// LongTail Scout — due-diligence agent for Solana long-tail tokens.
// Every figure in the memo comes from CoinGecko onchain data
// (GeckoTerminal API, CoinGecko's onchain product) or Solana RPC.
// Set COINGECKO_API_KEY to use your CoinGecko API plan key when available.

const GT = "https://api.geckoterminal.com/api/v2";
const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

async function gt(path) {
  const headers = { accept: "application/json" };
  if (process.env.COINGECKO_API_KEY) headers["x-cg-pro-api-key"] = process.env.COINGECKO_API_KEY;
  const res = await fetch(GT + path, { headers });
  if (!res.ok) throw new Error(`CoinGecko onchain API ${res.status} for ${path}`);
  return res.json();
}

const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

export async function fetchToken(address) {
  const [token, pools] = await Promise.all([
    gt(`/networks/solana/tokens/${address}`),
    gt(`/networks/solana/tokens/${address}/pools?page=1`),
  ]);
  const a = token.data.attributes;
  const poolList = (pools.data || []).map((p) => {
    const x = p.attributes;
    return {
      name: x.name,
      address: x.address,
      dex: p.relationships?.dex?.data?.id || "unknown",
      reserveUsd: num(x.reserve_in_usd),
      volume24h: num(x.volume_usd?.h24),
      priceChange24h: num(x.price_change_percentage?.h24),
      priceChange1h: num(x.price_change_percentage?.h1),
      txns24h: (x.transactions?.h24?.buys || 0) + (x.transactions?.h24?.sells || 0),
      buys24h: x.transactions?.h24?.buys || 0,
      sells24h: x.transactions?.h24?.sells || 0,
      uniqueTraders24h: x.transactions?.h24?.unique_traders || 0,
      createdAt: x.pool_created_at,
    };
  }).sort((p, q) => (q.reserveUsd || 0) - (p.reserveUsd || 0));
  return {
    address,
    name: a.name,
    symbol: a.symbol,
    decimals: a.decimals,
    imageUrl: a.image_url,
    coingeckoId: a.coingecko_coin_id,
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    totalReserveUsd: num(a.total_reserve_in_usd),
    volume24h: num(a.volume_usd?.h24),
    pools: poolList,
  };
}

// Transparent rule-based risk read. Each flag cites the figure behind it.
export function assessRisk(t) {
  const flags = [];
  let score = 0; // 0 calm .. 100 danger
  const top = t.pools[0];
  const liq = t.totalReserveUsd ?? 0;
  if (liq < 10_000) { score += 35; flags.push({ level: "high", text: `Total DEX liquidity is only $${fmt(liq)} — a small sell can move the price violently.` }); }
  else if (liq < 100_000) { score += 20; flags.push({ level: "medium", text: `Total DEX liquidity is $${fmt(liq)}, thin for anything but tiny positions.` }); }
  else if (liq < 1_000_000) { score += 8; flags.push({ level: "low", text: `Liquidity of $${fmt(liq)} is workable but not deep.` }); }
  else flags.push({ level: "ok", text: `Liquidity of $${fmt(liq)} across ${t.pools.length} pools is healthy.` });

  if (t.fdvUsd && liq > 0) {
    const ratio = liq / t.fdvUsd;
    if (ratio < 0.01) { score += 20; flags.push({ level: "high", text: `Liquidity is ${(ratio * 100).toFixed(2)}% of FDV ($${fmt(t.fdvUsd)}) — the headline valuation is mostly air.` }); }
    else if (ratio < 0.05) { score += 10; flags.push({ level: "medium", text: `Liquidity/FDV is ${(ratio * 100).toFixed(1)}%, on the fragile side.` }); }
  }
  if (!t.coingeckoId) { score += 12; flags.push({ level: "medium", text: "No CoinGecko listing id — this token lives only in DEX pools, with no curated market page." }); }
  if (top) {
    const ageDays = (Date.now() - Date.parse(top.createdAt)) / 864e5;
    if (ageDays < 2) { score += 15; flags.push({ level: "high", text: `Deepest pool (${top.name}) is ${ageDays.toFixed(1)} days old — brand-new pools are where rugs happen.` }); }
    if (Math.abs(top.priceChange24h ?? 0) > 50) { score += 12; flags.push({ level: "medium", text: `24h price move of ${top.priceChange24h}% in the deepest pool — momentum or manipulation, either way not calm.` }); }
    if (top.uniqueTraders24h > 0 && top.txns24h / top.uniqueTraders24h > 20) {
      score += 10; flags.push({ level: "medium", text: `${top.txns24h} trades from only ${top.uniqueTraders24h} unique traders in 24h — activity looks concentrated or automated.` });
    }
    if (top.buys24h + top.sells24h > 50 && top.sells24h > top.buys24h * 2) {
      score += 8; flags.push({ level: "medium", text: `Sells outnumber buys ${top.sells24h}:${top.buys24h} over 24h in the deepest pool.` });
    }
  } else {
    score += 30; flags.push({ level: "high", text: "No DEX pools found on Solana for this address." });
  }
  score = Math.min(100, score);
  const verdict = score >= 55 ? "AVOID" : score >= 30 ? "CAUTION" : score >= 12 ? "WATCH" : "CALM";
  return { score, verdict, flags };
}

export async function walletExposure(wallet, tokenAddress, priceUsd) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner",
      params: [wallet, { mint: tokenAddress }, { encoding: "jsonParsed" }],
    }),
  });
  const j = await res.json();
  if (j.error) throw new Error(`Solana RPC: ${j.error.message}`);
  let uiAmount = 0;
  for (const acc of j.result.value) {
    uiAmount += acc.account.data.parsed.info.tokenAmount.uiAmount || 0;
  }
  return { wallet, uiAmount, usdValue: priceUsd ? uiAmount * priceUsd : null };
}

export async function scout(address, wallet) {
  const token = await fetchToken(address);
  const risk = assessRisk(token);
  const exposure = wallet ? await walletExposure(wallet, address, token.priceUsd) : null;
  return { generatedAt: new Date().toISOString(), token, risk, exposure, sources: [
    `CoinGecko onchain (GeckoTerminal): /networks/solana/tokens/${address}`,
    `CoinGecko onchain (GeckoTerminal): /networks/solana/tokens/${address}/pools`,
    ...(wallet ? ["Solana RPC getTokenAccountsByOwner"] : []),
  ]};
}

export function fmt(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "n/a";
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return n.toFixed(n < 1 ? 6 : 2);
}

export function memoText(r) {
  const t = r.token;
  const lines = [
    `# ${t.name} (${t.symbol}) — LongTail Scout memo`,
    `Verdict: ${r.risk.verdict} (risk score ${r.risk.score}/100) · ${r.generatedAt}`,
    `Price $${fmt(t.priceUsd)} · FDV $${fmt(t.fdvUsd)} · Liquidity $${fmt(t.totalReserveUsd)} · 24h volume $${fmt(t.volume24h)}`,
    "",
    "Why:",
    ...r.risk.flags.map((f) => `- [${f.level}] ${f.text}`),
    "",
    "Deepest pools:",
    ...t.pools.slice(0, 5).map((p) => `- ${p.name} on ${p.dex}: reserve $${fmt(p.reserveUsd)}, 24h vol $${fmt(p.volume24h)}, 24h ${p.priceChange24h}%`),
  ];
  if (r.exposure) lines.push("", `Wallet exposure: ${r.exposure.uiAmount} ${t.symbol} ≈ $${fmt(r.exposure.usdValue)}`);
  lines.push("", "Sources:", ...r.sources.map((s) => `- ${s}`), "", "Data by CoinGecko. Not financial advice.");
  return lines.join("\n");
}

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { scout } from "./agent.mjs";

const port = process.env.PORT || 4173;
const page = await readFile(new URL("./public/index.html", import.meta.url), "utf8");

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/scout") {
    const address = url.searchParams.get("address") || "";
    const wallet = url.searchParams.get("wallet") || null;
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
      res.writeHead(400, { "content-type": "application/json" });
      return res.end(JSON.stringify({ error: "Enter a valid Solana token address." }));
    }
    try {
      const report = await scout(address, wallet);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(report));
    } catch (e) {
      res.writeHead(502, { "content-type": "application/json" });
      return res.end(JSON.stringify({ error: e.message }));
    }
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(page);
}).listen(port, () => console.log(`LongTail Scout on http://localhost:${port}`));

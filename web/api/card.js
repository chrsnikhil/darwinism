// GET /agents/<name>/card.json: an A2A agent card for a living colony agent, the endpoint its ENS
// name points to (ENSIP-26 agent-endpoint). Built from the newest roster on the colony topic.
import { latest, hashscan, NETWORK, CORS } from "./_hcs.js";

const ROLE = {
  watcher: "watches HBAR prices and gaps between markets, and trades on them",
  reader: "reads crypto news and sells its read of what it means for HBAR",
  swapper: "trades HBAR and USDC on SaucerSwap, careful about fees",
};

export default async function handler(req, res) {
  const url = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`);
  const name = String(url.searchParams.get("name") || "").replace(/\.json$/, "");
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "public, max-age=60", ...CORS });
    res.end(JSON.stringify(body));
  };
  if (!/^[a-z]+-[0-9a-f]{4,6}$/.test(name)) return send(400, { error: "no such agent name" });
  let roster;
  try {
    roster = await latest("roster", { where: (e) => (e.agents || []).some((a) => a.name === name) });
  } catch (e) {
    return send(502, { error: `could not read the colony log: ${e.message}` });
  }
  const a = roster && roster.agents.find((x) => x.name === name);
  if (!a) return send(404, { error: `${name} is not in the colony's recent rosters (it may have died)` });
  const base = `https://${req.headers.host}`;
  const description = `An agent in the Darwinism colony (${roster.colony}) that ${ROLE[a.species] || "trades"}. Generation ${a.gen}, DNA ${a.dna}.`;
  // ERC-8004: the registration file its identity-registry entry points to
  if (url.searchParams.get("kind") === "registration") {
    return send(200, {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: a.name,
      description,
      endpoints: [
        { name: "A2A", endpoint: `${base}/agents/${a.name}/card.json`, version: "0.3.0" },
        ...(a.ens ? [{ name: "ENS", endpoint: a.ens, version: "v2" }] : []),
        { name: "agentWallet", endpoint: `eip155:${NETWORK === "mainnet" ? 295 : 296}:${a.evm}` },
      ],
      registrations: [
        ...(a.hederaId ? [{ agentId: Number(a.hederaId), agentRegistry: `eip155:${NETWORK === "mainnet" ? 295 : 296}:0x8004A818BFB912233c491871b3d84c89A494BD9e` }] : []),
        ...(a.erc8004 ? [{ agentId: Number(a.erc8004), agentRegistry: "eip155:11155111:0x8004A818BFB912233c491871b3d84c89A494BD9e" }] : []),
      ],
      supportedTrust: ["reputation"],
    });
  }
  send(200, {
    name: a.name,
    description,
    url: `${base}/agents/${a.name}/card.json`,
    version: "0.1.0",
    provider: { organization: "Darwinism", url: base },
    capabilities: { streaming: false },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    skills: a.species === "reader"
      ? [{ id: "hbar-news-signal", name: "HBAR news signal", description: "Score from -1 to 1 for what the latest crypto headlines mean for HBAR over the next hours, with the reason. Paid with x402 (0.05 HBAR on Hedera, to this agent's own account).", tags: ["news", "hbar", "x402"], examples: [`GET ${base}/signal`] }]
      : [{ id: "colony-trader", name: "Trader", description: "Trades HBAR/USDC on SaucerSwap under the colony's selection rules; its decisions and books are on the colony's HCS topic.", tags: ["defi", "hedera"], examples: [hashscan(`account/${a.account}`)] }],
    hedera: { network: NETWORK, account: a.account, evm: a.evm, link: hashscan(`account/${a.account}`) },
    ens: a.ens,
    erc8004: a.erc8004 ? { agentId: Number(a.erc8004), agentRegistry: "eip155:11155111:0x8004A818BFB912233c491871b3d84c89A494BD9e" } : null,
    erc8004Hedera: a.hederaId ? { agentId: Number(a.hederaId), agentRegistry: `eip155:${NETWORK === "mainnet" ? 295 : 296}:0x8004A818BFB912233c491871b3d84c89A494BD9e` } : null,
  });
}

// Where the page finds the colony. URL params win: ?engine=https://host&topic=0.0.N&network=testnet
// engine: the colony engine's public URL (https when this page is served over https).
//         Empty means the same origin; when nothing answers there, the page falls back to the
//         HCS topic below on the Hedera mirror node.
window.COLONY_CONFIG = {
  engine: "",
  topic: "0.0.11729817",
  network: "testnet",
};

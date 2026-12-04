// can Hardhat fork Sepolia and see the official Bloxchain factory and the ENS Universal Resolver?
const hre = require("hardhat");
(async () => {
  const p = hre.network.provider;
  const code = async (a) => ((await p.request({ method: "eth_getCode", params: [a, "latest"] })).length - 2) / 2;
  console.log("block", parseInt(await p.request({ method: "eth_blockNumber" }), 16));
  console.log("BasicFactory", await code("0xd0b7fb73518a6f02a06213c909ecb9f410c48da8"));
  console.log("UniversalResolver", await code("0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe"));
  console.log("ETHRegistrar", await code("0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3"));
})().catch((e) => { console.error("probe failed:", e.message); process.exit(1); });

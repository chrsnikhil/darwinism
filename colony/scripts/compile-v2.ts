/** Compile contracts/ColonyLawsV2.sol with solc (npm), the same settings as v1, into contracts/ColonyLawsV2.json. */
import fs from "node:fs";
import path from "node:path";
import solc from "solc";

const dir = path.resolve(import.meta.dirname, "../contracts");
const source = fs.readFileSync(path.join(dir, "ColonyLawsV2.sol"), "utf8");
const out = JSON.parse(solc.compile(JSON.stringify({
  language: "Solidity",
  sources: { "ColonyLawsV2.sol": { content: source } },
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
})));
const errors = (out.errors ?? []).filter((e: any) => e.severity === "error");
for (const e of out.errors ?? []) if (e.severity !== "error") console.warn(e.formattedMessage);
if (errors.length) {
  for (const e of errors) console.error(e.formattedMessage);
  process.exit(1);
}
const c = out.contracts["ColonyLawsV2.sol"].ColonyLawsV2;
fs.writeFileSync(path.join(dir, "ColonyLawsV2.json"), JSON.stringify({ abi: c.abi, bytecode: "0x" + c.evm.bytecode.object }, null, 2));
console.log("ColonyLawsV2 compiled:", c.evm.bytecode.object.length / 2, "bytes");

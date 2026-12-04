/** Compile contracts/ColonyLaws.sol with solc (npm) into contracts/ColonyLaws.json (abi + bytecode). */
import fs from "node:fs";
import path from "node:path";
import solc from "solc";

const dir = path.resolve(import.meta.dirname, "../contracts");
const source = fs.readFileSync(path.join(dir, "ColonyLaws.sol"), "utf8");
const out = JSON.parse(solc.compile(JSON.stringify({
  language: "Solidity",
  sources: { "ColonyLaws.sol": { content: source } },
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
})));
const errors = (out.errors ?? []).filter((e: any) => e.severity === "error");
if (errors.length) {
  for (const e of errors) console.error(e.formattedMessage);
  process.exit(1);
}
const c = out.contracts["ColonyLaws.sol"].ColonyLaws;
fs.writeFileSync(path.join(dir, "ColonyLaws.json"), JSON.stringify({ abi: c.abi, bytecode: "0x" + c.evm.bytecode.object }, null, 2));
console.log("ColonyLaws compiled:", c.evm.bytecode.object.length / 2, "bytes");

import { ethers } from "ethers";
import { AccountAllowanceApproveTransaction, ContractExecuteTransaction, ContractId, Hbar, HbarUnit, TokenId } from "@hiero-ledger/sdk";
import { cfg, RELAY } from "../config.ts";
import { clientFor, longZero, type Signer } from "./net.ts";
import { getJson, retry } from "../retry.ts";

/** SaucerSwap V2 on each network; the USDC/HBAR pool the colony trades in */
export const SAUCER = {
  testnet: { router: "0.0.1414040", quoter: "0.0.1390002", whbar: "0.0.15058", usdc: "0.0.5449", usdcDecimals: 6, fee: 3000, poolId: 91 },
  mainnet: { router: "0.0.3949434", quoter: "0.0.3949424", whbar: "0.0.1456986", usdc: "0.0.456858", usdcDecimals: 6, fee: 1500, poolId: 9 },
}[cfg.NETWORK];

const ROUTER_ABI = new ethers.Interface([
  "function exactInput((bytes path,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum) params) payable returns (uint256)",
  "function refundETH() payable",
  "function unwrapWHBAR(uint256 amountMinimum, address recipient) payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
]);
const QUOTER_ABI = ["function quoteExactInput(bytes path,uint256 amountIn) returns (uint256 amountOut,uint160[],uint32[],uint256)"];

const fee3 = (f: number) => ethers.zeroPadValue(ethers.toBeHex(f), 3);
const pathFor = (from: "HBAR" | "USDC") => from === "HBAR"
  ? ethers.concat([longZero(SAUCER.whbar), fee3(SAUCER.fee), longZero(SAUCER.usdc)])
  : ethers.concat([longZero(SAUCER.usdc), fee3(SAUCER.fee), longZero(SAUCER.whbar)]);

/** smallest units: tinybar for HBAR, 1e-6 for USDC */
export const units = (from: "HBAR" | "USDC", amount: number) => BigInt(Math.floor(amount * (from === "HBAR" ? 1e8 : 10 ** SAUCER.usdcDecimals)));

/**
 * Expected output in smallest units. Testnet asks the QuoterV2 through the public relay; on mainnet
 * the relay refuses the quoter, so the pool's current price (SaucerSwap API) less the fee is used.
 */
export async function quote(from: "HBAR" | "USDC", amountIn: bigint): Promise<bigint> {
  if (cfg.NETWORK === "testnet") {
    const p = new ethers.JsonRpcProvider(RELAY, 296, { staticNetwork: true });
    const q = new ethers.Contract(longZero(SAUCER.quoter), QUOTER_ABI, p);
    const r = await retry(() => q.quoteExactInput.staticCall(pathFor(from), amountIn));
    return r[0] as bigint;
  }
  const pools = await getJson<any[]>("https://api.saucerswap.finance/v2/pools");
  const pool = pools.find((x) => x.id === SAUCER.poolId);
  const s = Number(BigInt(pool.sqrtRatioX96)) / 2 ** 96;
  const bPerA = s * s; // raw units of tokenB per raw unit of tokenA
  const aIsIn = pool.tokenA.id === (from === "HBAR" ? SAUCER.whbar : SAUCER.usdc);
  const out = Number(amountIn) * (aIsIn ? bPerA : 1 / bPerA) * (1 - SAUCER.fee / 1e6);
  return BigInt(Math.floor(out));
}

export type SwapResult = { ok: boolean; out: number; tx?: string; fee?: number; gas?: number; error?: string };

/**
 * Swap from the agent's own account. HBAR in: multicall(exactInput, refundETH) with HBAR attached.
 * USDC in: allowance to the router, then multicall(exactInput to the router, unwrapWHBAR to the agent).
 * `slippage` bounds amountOutMinimum below the quote.
 */
export async function swap(agent: Signer & { evm: string }, from: "HBAR" | "USDC", amount: number, slippage = 0.03): Promise<SwapResult> {
  const c = clientFor(agent);
  const amountIn = units(from, amount);
  if (amountIn <= 0n) return { ok: false, out: 0, error: "amount too small" };
  try {
    const expected = await quote(from, amountIn);
    const minOut = (expected * BigInt(Math.round((1 - slippage) * 10_000))) / 10_000n;
    const deadline = Math.floor(Date.now() / 1000) + 600;
    let data: string;
    let tx = new ContractExecuteTransaction().setContractId(ContractId.fromString(SAUCER.router)).setGas(1_200_000);
    if (from === "HBAR") {
      data = ROUTER_ABI.encodeFunctionData("multicall", [[
        ROUTER_ABI.encodeFunctionData("exactInput", [{ path: pathFor("HBAR"), recipient: agent.evm, deadline, amountIn, amountOutMinimum: minOut }]),
        ROUTER_ABI.encodeFunctionData("refundETH", []),
      ]]);
      tx = tx.setPayableAmount(Hbar.from(Number(amountIn), HbarUnit.Tinybar));
    } else {
      const ap = await new AccountAllowanceApproveTransaction().approveTokenAllowance(TokenId.fromString(SAUCER.usdc), agent.id, SAUCER.router, Number(amountIn)).execute(c);
      await ap.getReceipt(c);
      data = ROUTER_ABI.encodeFunctionData("multicall", [[
        ROUTER_ABI.encodeFunctionData("exactInput", [{ path: pathFor("USDC"), recipient: longZero(SAUCER.router), deadline, amountIn, amountOutMinimum: minOut }]),
        ROUTER_ABI.encodeFunctionData("unwrapWHBAR", [minOut, agent.evm]),
      ]]);
    }
    const resp = await tx.setFunctionParameters(ethers.getBytes(data)).execute(c);
    const rec = await resp.getRecord(c);
    // the real amount out is the first multicall result (exactInput's return value)
    let outUnits = Number(expected);
    try {
      const raw = rec.contractFunctionResult?.bytes;
      if (raw?.length) {
        const [results] = ROUTER_ABI.decodeFunctionResult("multicall", raw);
        outUnits = Number(ethers.AbiCoder.defaultAbiCoder().decode(["uint256"], results[0])[0]);
      }
    } catch { /* keep the quote */ }
    return {
      ok: true,
      out: outUnits / (from === "HBAR" ? 10 ** SAUCER.usdcDecimals : 1e8),
      tx: resp.transactionId.toString(),
      fee: rec.transactionFee.to(HbarUnit.Hbar).toNumber(),
      gas: Number(rec.contractFunctionResult?.gasUsed ?? 0),
    };
  } catch (e) {
    return { ok: false, out: 0, error: String((e as any)?.status ?? (e as Error).message).slice(0, 200) };
  }
}

import type { Chain } from "../src/chain.ts";

/**
 * An in-memory ledger with the same rules that matter on Hedera: allowances cap collection,
 * accounts holding tokens cannot be deleted, schedules run only when approved.
 */
export function fakeChain(o: { treasuryHbar?: number; usdcPerHbar?: number } = {}) {
  const hbar = new Map<string, number>([["0.0.1", o.treasuryHbar ?? 1000]]);
  const usdc = new Map<string, number>();
  const mandate = new Map<string, number>();
  const schedules = new Map<string, { agent: string; hbar: number; status: "pending" | "executed" }>();
  const messages: { topic: string; msg: any }[] = [];
  const log: string[] = [];
  const deleted = new Set<string>();
  let n = 100;
  let rate = o.usdcPerHbar ?? 0.05;
  let failSwaps = false;

  const need = (id: string) => {
    if (deleted.has(id) || !hbar.has(id)) throw new Error(`ACCOUNT_DELETED ${id}`);
  };
  const move = (from: string, to: string, v: number) => {
    need(from);
    need(to);
    if ((hbar.get(from) ?? 0) < v - 1e-9) throw new Error("INSUFFICIENT_PAYER_BALANCE");
    hbar.set(from, (hbar.get(from) ?? 0) - v);
    hbar.set(to, (hbar.get(to) ?? 0) + v);
  };

  const chain: Chain & {
    messages: typeof messages; log: string[]; hbar: typeof hbar; usdc: typeof usdc;
    setRate(r: number): void; setFailSwaps(f: boolean): void; isDeleted(id: string): boolean;
  } = {
    network: "fake",
    treasuryId: "0.0.1",
    messages, log, hbar, usdc,
    setRate: (r) => { rate = r; },
    setFailSwaps: (f) => { failSwaps = f; },
    isDeleted: (id) => deleted.has(id),
    async createAgent(from, v, memo) {
      const id = `0.0.${n++}`;
      hbar.set(id, 0);
      move(from, id, v);
      log.push(`create ${id} ${memo}`);
      return { id, evm: `0x${id.split(".")[2].padStart(40, "0")}` };
    },
    async balances(id) {
      return { hbar: hbar.get(id) ?? 0, usdc: usdc.get(id) ?? 0 };
    },
    async send(from, to, v) {
      move(from, to, v);
      return `tx-send-${from}-${to}`;
    },
    async sendUsdc(from, to, v) {
      need(from);
      need(to);
      if ((usdc.get(from) ?? 0) < v - 1e-9) throw new Error("INSUFFICIENT_TOKEN_BALANCE");
      usdc.set(from, (usdc.get(from) ?? 0) - v);
      usdc.set(to, (usdc.get(to) ?? 0) + v);
      log.push(`usdc ${from}->${to}`);
      return "tx-usdc";
    },
    async signMandate(agent, v) {
      mandate.set(agent, v);
      return "tx-mandate";
    },
    async collect(agent, v) {
      const left = mandate.get(agent) ?? 0;
      if (v > left + 1e-9) throw new Error("AMOUNT_EXCEEDS_ALLOWANCE");
      move(agent, "0.0.1", v);
      mandate.set(agent, left - v);
      return "tx-collect";
    },
    async swap(agent, from, amount) {
      if (failSwaps) return { ok: false, out: 0, error: "CONTRACT_REVERT_EXECUTED" };
      if (from === "HBAR") {
        move(agent, "0.0.1", amount); // the pool
        const out = amount * rate * 0.997;
        usdc.set(agent, (usdc.get(agent) ?? 0) + out);
        return { ok: true, out, tx: "tx-swap", fee: 0.01 };
      }
      if ((usdc.get(agent) ?? 0) < amount - 1e-9) return { ok: false, out: 0, error: "INSUFFICIENT_TOKEN_BALANCE" };
      usdc.set(agent, (usdc.get(agent) ?? 0) - amount);
      const out = (amount / rate) * 0.997;
      move("0.0.1", agent, out);
      return { ok: true, out, tx: "tx-swap", fee: 0.01 };
    },
    async bankSwap(agent, u, h) {
      if ((usdc.get(agent) ?? 0) < u - 1e-9) return { ok: false, out: 0, error: "INSUFFICIENT_TOKEN_BALANCE" };
      usdc.set(agent, (usdc.get(agent) ?? 0) - u);
      usdc.set("0.0.1", (usdc.get("0.0.1") ?? 0) + u);
      move("0.0.1", agent, h);
      log.push(`bank ${agent}`);
      return { ok: true, out: h, tx: "tx-bank", fee: 0 };
    },
    async proposeCapital(agent, v) {
      const id = `0.0.${n++}`;
      schedules.set(id, { agent, hbar: v, status: "pending" });
      return id;
    },
    async approveSchedule(id) {
      const s = schedules.get(id)!;
      s.status = "executed";
      try {
        move("0.0.1", s.agent, s.hbar);
        return { tx: "tx-sign", ok: true, status: "SUCCESS" };
      } catch {
        return { tx: "tx-sign", ok: false, status: "INSUFFICIENT_PAYER_BALANCE" };
      }
    },
    async scheduleStatus(id) {
      return schedules.get(id)?.status ?? "deleted";
    },
    async kill(agent) {
      const steps: string[] = [];
      if ((usdc.get(agent) ?? 0) > 0) {
        await chain.sendUsdc(agent, "0.0.1", usdc.get(agent)!);
        steps.push("sent usdc home");
      }
      if ((usdc.get(agent) ?? 0) > 1e-9) throw new Error("TRANSACTION_REQUIRES_ZERO_TOKEN_BALANCES");
      move(agent, "0.0.1", hbar.get(agent) ?? 0);
      deleted.add(agent);
      steps.push("deleted");
      log.push(`kill ${agent}`);
      return steps;
    },
    async publish(topic, msg) {
      messages.push({ topic, msg });
      return messages.length;
    },
  };
  return chain;
}

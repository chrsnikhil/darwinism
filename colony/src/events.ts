import { EventEmitter } from "node:events";
import type { Chain } from "./chain.ts";

export const KINDS = ["genesis", "birth", "death", "decision", "trade", "vote", "stake", "approval", "antibody", "fitness", "books", "blocked", "law", "sale", "nursery", "name", "fed", "season", "signal", "roster", "identity"] as const;
export type Kind = (typeof KINDS)[number];

export type ColonyEvent = { v: 1; kind: Kind; at: string; agent?: string; seq?: number; [k: string]: unknown };

/**
 * Every colony event goes three places: an in-memory ring for the API, the SSE stream for the app
 * and the web page, and the colony's HCS topic so anyone can audit it later.
 */
export class Events extends EventEmitter {
  recent: ColonyEvent[] = [];
  constructor(private chain: Chain, private topic: string | null, private max = 300) {
    super();
  }
  setTopic(t: string) {
    this.topic = t;
  }
  async record(kind: Kind, payload: Record<string, unknown> = {}): Promise<ColonyEvent> {
    const e: ColonyEvent = { v: 1, kind, at: new Date().toISOString(), ...payload };
    if (this.topic) {
      try {
        e.seq = await this.chain.publish(this.topic, e);
      } catch (err) {
        e.hcsError = String((err as Error).message).slice(0, 120);
      }
    }
    this.recent.push(e);
    if (this.recent.length > this.max) this.recent.shift();
    this.emit("event", e);
    return e;
  }
}

/**
 * The laws of nature. Defaults here; the live values are mirrored on Sepolia in ColonyLaws, where
 * only the owner can change them (an agent may only propose).
 */
export type Laws = {
  /** HBAR an agent pays the colony every tick just to stay alive */
  rent: number;
  /** HBAR per decision (the price of a thought) */
  thinkFee: number;
  /** a birth happens when an agent's energy reaches this multiple of the starting energy */
  birthAt: number;
  /** an agent dies below this multiple of the starting energy */
  dieAt: number;
  /** HBAR value of a trade above which the agent needs quorum and the owner's approval */
  bigMove: number;
  maxPop: number;
  minPop: number;
  /** per-gene mutation probability at birth */
  mutation: number;
  /** a loss above this percent writes an antibody */
  scar: number;
  /** the rent mandate each agent signs (HBAR the colony may pull before it must re-sign) */
  mandate: number;
  /** ticks a newborn is protected from starvation */
  grace: number;
};

export const DEFAULT_LAWS: Laws = {
  rent: 0.02,
  thinkFee: 0.01,
  birthAt: 1.6,
  dieAt: 0.4,
  bigMove: 25,
  maxPop: 8,
  minPop: 3,
  mutation: 0.15,
  scar: 3,
  mandate: 5,
  grace: 3,
};

export const LAW_KEYS = Object.keys(DEFAULT_LAWS) as (keyof Laws)[];

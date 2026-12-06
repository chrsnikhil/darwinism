/**
 * The film, segment by segment: how long each runs, what the narrator says, the section label,
 * and which real recording (if any) plays in it. Each segment is sized to its line (about 2.8 words
 * a second while speaking, plus the pauses); the narrator reads to the picture in the prompter
 * (prompter/), so every take fits its segment.
 *
 * In `vo`, "/" is a short pause and "//" a beat (they split the on-screen captions); *word* is a
 * stress for the reader and is not shown.
 */
export type Live = { id: string; what: string; secs: number; trim?: number };
/** `sponsor`: the sponsor this segment talks about; its embroidered patch is sewn on the corner (parts/patch.tsx) */
export type Seg = { id: string; secs: number; label: string; vo: string; live?: Live; plaque?: string; lead?: number; sponsor?: "hedera" | "ens" | "bloxchain" };

export const REPO = "github.com/chrsnikhil/darwinism";
/** the project's name, said and shown: the narration, the title footer, the logo's two lines */
export const NAME = "Darwinism";
export const MARK: [string, string] = ["DARWIN", "ISM"];

export const SEGMENTS: Seg[] = [
  {
    id: "cold", secs: 9, label: "LIVE ON THE DESK · AN AGENT'S LAST MOMENTS",
    vo: "This is Reader. // It sold everything / right before the market went *up*. // Reader is no longer with us.",
    live: { id: "L1", what: "A reader's death, close up: badge counts to $0.00, shiver, topple, ghost, gravestone", secs: 9 },
  },
  { id: "title", secs: 5.5, label: "", vo: "Don't be sad. // Its cousins / are doing *just fine*. // Here's why." },
  {
    id: "problem", secs: 9.5, label: "THE TROUBLE WITH AGENTS",
    vo: "Anyone can give an AI agent a wallet // and let it trade. // Thousands do. // *But.* // Which ones are any *good*?",
  },
  {
    id: "which", secs: 12.5, lead: 2, label: "A QUESTION FOR EVERY OWNER",
    vo: "The one that buys every dip? // The one that reads the news? // The one that does nothing? // You won't know / until it loses your money.",
  },
  { id: "idea", secs: 4, label: "OUR ANSWER", vo: `At ${NAME}, / we don't pick winners. // *Nature* does.` },
  {
    id: "darwin", secs: 10, label: "A FELLOW NAMED DARWIN",
    vo: "Darwin / saw it / in 1859. // Nobody designs nature's winners. // The finch with the right beak / eats, // and has chicks. // The rest / don't.",
  },
  {
    id: "dna", secs: 13.5, label: "MEET THE COLONY",
    vo: "Welcome to the colony. // Every agent is born with *DNA*: // what move it waits for, // how much it bets, // whether it follows the crowd. // And every agent / must earn a living.",
    live: { id: "L2", what: "Place the colony: find the floor, tap, the founders pop onto the desk with confetti", secs: 13.5 },
    plaque: "The founders, placed on a real desk",
  },
  {
    id: "whyar", secs: 6.5, label: "WHY IN YOUR ROOM?",
    vo: "Why AR? // Agents you can *see* / are easier to manage, // and easier / to understand.",
    live: { id: "L14", what: "The colony standing on the desk, wide, the agents' names floating over them", secs: 6.5 },
  },
  { id: "ch1", secs: 2, label: "", vo: "" },
  {
    id: "piggy", secs: 8, label: "§ 1 · THE RULES OF A LIVING",
    vo: "Rule one: / every agent gets a thousand-dollar book, // at *real* HBAR prices. // Rule two: / pay rent. // Every tick.",
  },
  {
    id: "badge", secs: 7, label: "§ 1 · THE BADGE",
    vo: "That counter on its chest / is its life. // Trade well, / it goes up. // Trade badly...",
    live: { id: "L3", what: "Close on one agent's chest badge: the dollar counter and its ring ticking as rent comes out", secs: 7 },
    plaque: "Its book, live, on its chest",
  },
  {
    id: "brain", secs: 8.5, label: "§ 1 · GENES PROPOSE, THE BRAIN CHECKS",
    vo: "Its *genes* pick the moment. // An AI brain checks the call, / can veto it, // and says why, / in plain words.",
    live: { id: "L4", what: "A trade bubble over an agent: what it did and why, in its own words", secs: 8.5 },
    plaque: "A trade, and the reason for it",
  },
  {
    id: "hashscan", secs: 10, label: "§ 1 · THE RECEIPTS", sponsor: "hedera",
    vo: "Every agent / is real, / on *Hedera*: // its own account, // rent under a spending cap it signed, // every decision / on the public log.",
    live: { id: "L5", what: "HashScan (testnet): an agent's own account, a SaucerSwap swap, then the colony's HCS topic scrolling", secs: 10 },
  },
  { id: "ch2", secs: 2, label: "", vo: "" },
  {
    id: "recipe", secs: 7.5, label: "§ 2 · DARWIN'S RECIPE",
    vo: "Darwin's recipe: / *variation*, / *inheritance*, / *selection*. // The colony has all three. // So it *evolves*.",
  },
  {
    id: "twin", secs: 10, label: "§ 2 · THE LAZY TWIN",
    vo: "Every agent races / its lazy twin, // the one that bought / and did nothing. // Beat it, / and you thrive. // Fall six percent behind...",
  },
  { id: "out", secs: 2.5, label: "§ 2 · THE LAZY TWIN", vo: "...and you're out." },
  {
    id: "rally", secs: 9.5, label: "§ 2 · A SEASON IN THE MARKET",
    vo: "We replay real HBAR history, / two hours a tick. // Some ride the rally. // Some sell too early. // And when a season ends...",
    live: { id: "L6", what: "The time-lapse through the September rally, bubbles flying, the 'vs holding' scoreboard in frame", secs: 9.5 },
    plaque: "Real HBAR prices, two hours a tick",
  },
  {
    id: "birth", secs: 8.5, label: "§ 2 · THE WINNER'S REWARD",
    vo: "...the best trader / has a child. // Half its book, / almost its DNA, // a little mutation. // The worst / makes room.",
    live: { id: "L7", what: "'Won the season!' with confetti, then a baby agent bursting out of a gravestone: 'Reborn! Gen 1'", secs: 8.5 },
    plaque: "A season won, and a child born",
  },
  {
    id: "story", secs: 12.5, label: "§ 2 · A TRUE STORY, RACE 8",
    vo: "A true story. // Swapper four-two-seven-A, a founder, // stayed *nineteen percent* ahead of holding. // It won a season / and had two children. // Its first child / ended *thirteen percent* ahead too.",
  },
  { id: "ch3", secs: 2, label: "", vo: "" },
  { id: "names", secs: 5.5, label: "§ 3 · A NAME, NOT A NUMBER", vo: "Every newborn / gets a name. // Not a number. // A *name*." },
  {
    id: "chart", secs: 7.5, label: "§ 3 · THE FAMILY TREE", sponsor: "ens",
    vo: "On *ENS*, / a child is named under its parent, // so the family tree / *is* the namespace.",
    live: { id: "L8", what: "The family chart standing in the room: agentoscolony.eth on top, parents and children, the dead greyed out", secs: 7.5 },
    plaque: "The family chart, in the room",
  },
  {
    id: "ens", secs: 6.5, label: "§ 3 · THE NAME ON CHAIN", sponsor: "ens",
    vo: "Every agent has an on-chain identity, // where to reach it, // and how to pay it.",
    live: { id: "L9", what: "The ENS app (Sepolia): a nested name like reader-dd9d.reader-6cdc.agentoscolony.eth and its records", secs: 6.5 },
  },
  { id: "ch4", secs: 2.5, label: "", vo: "" },
  { id: "podium", secs: 5, label: "§ 4 · THE LAW", vo: "Now. // Agents are clever. // Some try / to change the rules." },
  {
    id: "law", secs: 9.5, label: "§ 4 · AN AGENT ASKS, YOU DECIDE", sponsor: "bloxchain",
    vo: "An agent can *propose* a law. // It waits on-chain / until *you* say yes. // You pinch approve, // and it changes everywhere at once.",
    live: { id: "L10", what: "The yellow law popup in the room ('Change a law? ... I am close to starving'), approved with a pinch", secs: 9.5 },
    plaque: "A law, proposed by an agent",
  },
  {
    id: "cheat", secs: 8, label: "§ 4 · AND WHEN ONE CHEATS", sponsor: "bloxchain",
    vo: "And when one tries to *cheat*? // The rules live in a *Bloxchain* account. // The chain itself / says no.",
    live: { id: "L11", what: "'Make It Cheat' on an agent's card, and both red pills: its own fitness score, a foreign contract", secs: 8 },
    plaque: "Two cheats, both refused",
  },
  {
    id: "etherscan", secs: 4, label: "§ 4 · THE RECEIPTS", sponsor: "bloxchain", vo: "Every no, / and every yes, / is on *Sepolia*.",
    live: { id: "L12", what: "Etherscan (Sepolia): the reverted cheat transactions, the time-locked law, the owner's approval", secs: 4 },
  },
  {
    id: "result", secs: 12, label: "WHAT IT ADDS UP TO",
    vo: "Season after season, / good strategies spread, // bad ones die out. // Over one replayed week, / the colony beat holding. // Every birth, / trade / and death // is a receipt on-chain.",
  },
  {
    id: "wide", secs: 7, label: "LIVE ON THE DESK · THE WHOLE COLONY",
    vo: "So you don't have to guess // which agent is any good. // You let them earn it.",
    live: { id: "L13", what: "Pull back from the colony on the desk: the bots, the family chart and the scoreboard all in view", secs: 7 },
  },
  { id: "end", secs: 5, label: "", vo: `${NAME}. // Evolve. // Earn. // Or else.` },
  { id: "credits", secs: 3, label: "", vo: "" },
];

export const FPS = 24;
export const frames = (s: number) => Math.round(s * FPS);
export const TOTAL = SEGMENTS.reduce((n, s) => n + frames(s.secs), 0);

/** the narration as caption chunks: split at beats, long chunks split again at pauses */
export function captions(vo: string): { text: string; weight: number }[] {
  if (!vo.trim()) return [];
  const out: { text: string; weight: number }[] = [];
  for (const beat of vo.split("//")) {
    const parts = beat.split("/").map((p) => p.trim()).filter(Boolean);
    let cur: string[] = [];
    const flush = () => {
      if (!cur.length) return;
      const text = cur.join(" ").replace(/\*/g, "").replace(/\s+/g, " ").trim();
      out.push({ text, weight: text.split(" ").length + 1.2 });
      cur = [];
    };
    for (const p of parts) {
      const words = [...cur, p].join(" ").split(/\s+/).length;
      if (cur.length && words > 9) flush();
      cur.push(p);
    }
    flush();
  }
  return out;
}

/** when each caption chunk is on screen, in frames from the segment's start */
export function cues(seg: Seg): { text: string; from: number; to: number }[] {
  const ch = captions(seg.vo);
  const dur = frames(seg.secs);
  const start = Math.round((seg.lead ?? 0) * FPS) + 5;
  const end = dur - 6;
  const total = ch.reduce((n, c) => n + c.weight, 0);
  let f = start;
  return ch.map((c) => {
    const len = ((end - start) * c.weight) / total;
    const r = { text: c.text, from: Math.round(f), to: Math.round(f + len) };
    f += len;
    return r;
  });
}

export type SceneProps = { seg: Seg; dur: number; cue: number[] };

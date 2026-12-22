import { evaluate } from "./evaluate.ts";
import { bellCurve, seededRandom, type Random } from "./random.ts";
import type { Move, Position } from "./rules.ts";
import { MATE, MATE_BOUND, Searcher, type ScoredMove, type SearchLimits } from "./search.ts";

export interface Temperament {
  readonly depth: number;
  readonly noise: number;
  readonly slipChance: number;
  readonly slipCost: number;
  readonly overlookChance: number;
  readonly misjudgeChance: number;
}

export interface Level {
  readonly id: number;
  readonly name: string;
  readonly description: string;
  readonly timeMs: number;
  readonly depth: number;
  readonly human: Temperament | null;
  readonly opening: Temperament | null;
}

export interface ChooseOptions {
  readonly seed: number;
  readonly nodes?: number;
  readonly timeMs?: number;
}

const OPENING_MOVES = 5;
const OPENING_PIECES = 28;

const steady = (depth: number, noise: number): Temperament => ({
  depth,
  noise,
  slipChance: 0,
  slipCost: 0,
  overlookChance: 0,
  misjudgeChance: 0,
});

export const LEVELS: readonly Level[] = [
  {
    id: 1,
    name: "Cub",
    description: "Pounces on anything that moves and forgets to look back.",
    timeMs: 300,
    depth: 1,
    human: {
      depth: 1,
      noise: 60,
      slipChance: 0.3,
      slipCost: 150,
      overlookChance: 0.25,
      misjudgeChance: 0.05,
    },
    opening: null,
  },
  {
    id: 2,
    name: "Meerkat",
    description: "Always on watch, but easily distracted.",
    timeMs: 400,
    depth: 2,
    human: {
      depth: 2,
      noise: 60,
      slipChance: 0.3,
      slipCost: 140,
      overlookChance: 0.15,
      misjudgeChance: 0.045,
    },
    opening: null,
  },
  {
    id: 3,
    name: "Mongoose",
    description: "Quick and bold, and rarely bitten twice.",
    timeMs: 600,
    depth: 3,
    human: {
      depth: 3,
      noise: 40,
      slipChance: 0.2,
      slipCost: 100,
      overlookChance: 0.08,
      misjudgeChance: 0.02,
    },
    opening: null,
  },
  {
    id: 4,
    name: "Mandrill",
    description: "Clever and loud, and sets traps in the undergrowth.",
    timeMs: 900,
    depth: 4,
    human: {
      depth: 4,
      noise: 20,
      slipChance: 0.12,
      slipCost: 60,
      overlookChance: 0.02,
      misjudgeChance: 0.004,
    },
    opening: null,
  },
  {
    id: 5,
    name: "Lioness",
    description: "Stalks for a long time, then strikes once.",
    timeMs: 1000,
    depth: 6,
    human: null,
    opening: steady(5, 10),
  },
  {
    id: 6,
    name: "Jungle King",
    description: "Sees the whole jungle and forgives nothing.",
    timeMs: 2000,
    depth: 64,
    human: null,
    opening: steady(6, 7),
  },
];

export function levelNumbered(id: number): Level {
  const level = LEVELS.find((candidate) => candidate.id === id);
  if (!level) throw new Error(`There is no level ${id}`);
  return level;
}

function inOpening(position: Position): boolean {
  return (
    position.fullmoves <= OPENING_MOVES &&
    position.counts[0]! + position.counts[1]! >= OPENING_PIECES
  );
}

function glance(position: Position, move: number): number {
  position.make(move);
  const mated = position.inCheck() && !position.hasLegalMove();
  const score = mated ? MATE - 1 : -evaluate(position);
  position.unmake();
  return score;
}

function perceive(
  position: Position,
  scored: readonly ScoredMove[],
  human: Temperament,
  random: Random,
): ScoredMove[] {
  const noticed: ScoredMove[] = [];
  for (const { move, score } of scored) {
    const overlooked = random() < human.overlookChance;
    const misjudged = random() < human.misjudgeChance;
    const noise = bellCurve(random) * human.noise;
    if (overlooked) continue;
    const believed = misjudged ? glance(position, move) : score;
    noticed.push({ move, score: Math.abs(believed) > MATE_BOUND ? believed : believed + noise });
  }
  return noticed.length > 0 ? noticed.sort((a, b) => b.score - a.score) : scored.slice(0, 1);
}

function humanMove(
  position: Position,
  scored: readonly ScoredMove[],
  human: Temperament,
  random: Random,
): number {
  const [best, ...others] = perceive(position, scored, human, random);
  if (!best) throw new Error("There is no legal move to choose");
  const tempting = others.slice(0, 2).filter(({ score }) => best.score - score <= human.slipCost);
  const slips = random() < human.slipChance;
  const slip = slips ? tempting[Math.floor(random() * tempting.length)] : undefined;
  return (slip ?? best).move;
}

export function chooseMove(
  searcher: Searcher,
  position: Position,
  level: Level,
  options: ChooseOptions,
): Move {
  const human = level.human ?? (inOpening(position) ? level.opening : null);
  const limits: SearchLimits = {
    depth: human?.depth ?? level.depth,
    timeMs: options.timeMs ?? level.timeMs,
    ...(options.nodes === undefined ? {} : { nodes: options.nodes }),
  };
  if (!human) return position.describe(searcher.search(position, limits).move);
  const span = human.noise * 6 + human.slipCost;
  const scored = searcher.scoreMoves(position, limits, span);
  return position.describe(humanMove(position, scored, human, seededRandom(options.seed)));
}

export function bestMove(searcher: Searcher, position: Position, limits: SearchLimits): Move {
  return position.describe(searcher.search(position, limits).move);
}

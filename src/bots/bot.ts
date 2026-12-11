import { isJoker, type Card } from '../engine/cards';
import type { PlayerAction } from '../engine/types';
import type { DecisionView, TableView } from '../engine/view';
import { STANDARD_RULES, type Rules } from '../engine/rules';
import { estimateEquity } from './equity';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Personality {
  /** Short label shown at the table, e.g. "Tight-aggressive". */
  style: string;
  /** Added to the preflop thresholds: positive plays fewer hands. */
  tightness: number;
  /** 0..1: how often a playable hand bets/raises instead of calling. */
  aggression: number;
  /** 0..1: how often to bluff with weak hands when checked to. */
  bluff: number;
  /** 0..1: willingness to call down with marginal hands. */
  stickiness: number;
}

export const PERSONALITIES: Personality[] = [
  { style: 'Tight-aggressive', tightness: 1, aggression: 0.7, bluff: 0.12, stickiness: 0.3 },
  { style: 'Loose-aggressive', tightness: -2, aggression: 0.75, bluff: 0.25, stickiness: 0.4 },
  { style: 'Tight-passive', tightness: 2, aggression: 0.25, bluff: 0.04, stickiness: 0.45 },
  { style: 'Calling station', tightness: -2.5, aggression: 0.2, bluff: 0.05, stickiness: 0.85 },
  { style: 'Balanced', tightness: 0, aggression: 0.5, bluff: 0.15, stickiness: 0.4 },
  { style: 'Maniac', tightness: -4, aggression: 0.9, bluff: 0.4, stickiness: 0.5 },
];

const ITERATIONS: Record<Difficulty, number> = { easy: 120, medium: 350, hard: 700 };
/** Random decision noise: how often a bot simply misplays. */
const NOISE: Record<Difficulty, number> = { easy: 0.12, medium: 0.04, hard: 0 };

/**
 * What makes the levels different. Hand ranges are the share of all starting hands
 * (0.2 = the best 20%), given for a full table and for heads-up.
 */
interface Skill {
  /** Share of hands it raises with when nobody has raised yet. */
  open: [number, number];
  /** Share it will at least limp in with. */
  limp: [number, number];
  /** Share it calls a normal-sized raise with. */
  defend: [number, number];
  /** Share it re-raises with. */
  reraise: [number, number];
  /** How much personality moves the ranges (skilled players stray less). */
  quirk: number;
  /** How much a big bet lowers its opinion of its own hand. */
  read: number;
  /** Extra equity it wants beyond the pot odds before calling; negative calls too much. */
  callMargin: number;
}

const SKILL: Record<Difficulty, Skill> = {
  // Plays too many hands, mostly by calling, and pays off big bets.
  easy: { open: [0.06, 0.1], limp: [0.6, 0.8], defend: [0.4, 0.6], reraise: [0.015, 0.025], quirk: 1, read: 0, callMargin: -0.1 },
  medium: { open: [0.16, 0.36], limp: [0.3, 0.65], defend: [0.24, 0.48], reraise: [0.04, 0.08], quirk: 0.8, read: 0.1, callMargin: 0 },
  // Raises or folds, defends sensibly, and believes big bets.
  hard: { open: [0.24, 0.7], limp: [0.27, 0.78], defend: [0.2, 0.58], reraise: [0.07, 0.13], quirk: 0.4, read: 0.16, callMargin: 0.01 },
};

/** Position's effect on how wide a bot opens at a full table. */
const POSITION_WIDTH: Record<string, number> = {
  UTG: 0.6, 'UTG+1': 0.65, MP: 0.75, LJ: 0.8, HJ: 0.9, CO: 1.15, BTN: 1.5, SB: 1.1, BB: 1, 'BTN/SB': 1,
};

export interface BotContext {
  view: TableView;
  personality: Personality;
  difficulty: Difficulty;
  rand?: () => number;
  /** The variant's rules, so equity uses its deck and ranking. Default: plain Hold'em. */
  rules?: Rules;
}

export interface ChoiceContext extends BotContext {
  decision: DecisionView;
}

/**
 * Fallback for a decision phase the variant gave no bot logic for: the phase's
 * default choice. Variants override this with `bots.choose`.
 */
export function chooseDefault({ decision }: ChoiceContext): string {
  return decision.defaultChoice;
}

/**
 * Heads-up preflop equity of a random short-deck start at every 5th percentile, measured by
 * simulation. Used to turn a hand's equity into "where it ranks among all starts".
 */
const PREFLOP_QUANTILES = [0.341, 0.388, 0.406, 0.418, 0.43, 0.445, 0.457, 0.468, 0.479, 0.487, 0.496, 0.509, 0.521, 0.534, 0.546, 0.558, 0.569, 0.577, 0.588, 0.61, 0.757];
const PREFLOP_ITERATIONS: Record<Difficulty, number> = { easy: 150, medium: 300, hard: 600 };

/** Where a starting hand ranks among all starting hands: 1 is the best, 0 the worst. */
export function preflopStrength(hole: Card[], difficulty: Difficulty, rand: () => number, rules: Rules): number {
  const eq = estimateEquity(hole, [], 1, PREFLOP_ITERATIONS[difficulty], rand, rules).equity;
  const q = PREFLOP_QUANTILES;
  if (eq <= q[0]) return 0;
  for (let k = 1; k < q.length; k++) {
    if (eq <= q[k]) return (k - 1 + (eq - q[k - 1]) / (q[k] - q[k - 1] || 1)) / (q.length - 1);
  }
  return 1;
}

/** Choose a legal action for the bot whose turn it is, from its own view only. */
export function decide({ view, personality: P, difficulty, rand = Math.random, rules = STANDARD_RULES }: BotContext): PlayerAction {
  const la = view.legal;
  if (!la) throw new Error('Bot asked to act out of turn');
  const me = view.players.find((p) => p.id === view.viewerId)!;
  const hole = me.hole as Card[];
  const bb = view.config.bigBlind;
  const pot = view.pot;
  const toCall = la.callAmount;
  const opponents = view.players.filter((p) => p.id !== me.id && !p.folded).length;
  const skill = SKILL[difficulty];

  const check = (): PlayerAction => (la.canCheck ? { type: 'check' } : { type: 'fold' });
  const call = (): PlayerAction => (la.canCall ? { type: 'call' } : { type: 'check' });
  const raiseTo = (to: number): PlayerAction => {
    if (!la.canRaise) return la.canCall ? { type: 'call' } : { type: 'check' };
    // People bet round numbers: snap to the small blind (or the big blind for bigger bets).
    const step = to > bb * 20 ? bb : Math.max(1, view.config.smallBlind);
    const rounded = Math.round(to / step) * step;
    const amt = Math.max(la.minRaiseTo, Math.min(la.maxRaiseTo, rounded));
    // Shove if the raise would leave a tiny stack behind.
    const final = la.maxRaiseTo - amt < bb * 2 ? la.maxRaiseTo : amt;
    return { type: la.raiseKind, to: final };
  };

  // Occasional random mistakes, scaled by difficulty.
  if (rand() < NOISE[difficulty]) {
    const r = rand();
    if (r < 0.5) return la.canCheck ? { type: 'check' } : { type: 'call' };
    if (r < 0.8) return check();
    return raiseTo(la.minRaiseTo);
  }

  if (view.street === 'preflop') {
    // 0 is the best possible start, 1 the worst: "is this hand in my top x%?"
    const top = 1 - preflopStrength(hole, difficulty, rand, rules) + (rand() - 0.5) * (difficulty === 'easy' ? 0.2 : 0.04);
    const headsUp = view.players.length === 2;
    const i = headsUp ? 1 : 0;
    const seat = headsUp ? 1 : POSITION_WIDTH[me.position] ?? 1;
    const loose = 1 - P.tightness * 0.1 * skill.quirk;
    const pushy = 1 + (P.aggression - 0.5) * 0.8 * skill.quirk;
    const effBB = (me.stack + me.committed) / bb;
    const short = effBB <= 12 && difficulty !== 'easy';

    if (view.currentBet <= bb) {
      // Unopened or limped pot.
      const open = skill.open[i] * seat * loose * pushy;
      if (top < open) {
        if (short) return raiseTo(la.maxRaiseTo);
        const limpers = view.players.filter((p) => p.committed === bb && p.id !== me.id && p.position !== 'BB').length;
        return raiseTo(bb * (2.5 + rand() * 0.5) + limpers * bb);
      }
      if (la.canCheck) return { type: 'check' };
      if (top < skill.limp[i] * seat * loose && toCall <= bb) return call();
      return { type: 'fold' };
    }
    // Facing a raise: the bigger it is, the fewer hands continue.
    const raiseBB = view.currentBet / bb;
    // Short stacks have less to lose per hand, so a raise "costs" less of the range.
    const size = Math.min(1, Math.pow(4 / Math.max(4, raiseBB), difficulty === 'easy' ? 0.35 : 0.65));
    const reraise = skill.reraise[i] * loose * pushy;
    if (top < reraise * Math.max(0.35, size)) {
      if (short || effBB <= 20 || raiseBB * 3 >= effBB * 0.4) return raiseTo(la.maxRaiseTo);
      return raiseTo(view.currentBet * (2.8 + rand() * 0.6));
    }
    const defend = Math.max(difficulty === 'easy' ? 0.12 : 0.07, skill.defend[i] * loose * size * (1 + P.stickiness * 0.3 * skill.quirk));
    if (top < defend) return call();
    if (la.canCheck) return { type: 'check' };
    if (top < defend * 1.4 && toCall / (pot + toCall) < 0.22) return call();
    return { type: 'fold' };
  }

  // Postflop: equity versus random hands, discounted when facing heavy betting.
  const eq = estimateEquity(hole, view.board, opponents, Math.ceil(ITERATIONS[difficulty] / (hole.length > 2 ? 4 : 1)), rand, rules).equity;
  const betFrac = pot > 0 ? toCall / pot : 0;
  const adj = eq - Math.min(0.28, betFrac * skill.read);
  // A wild card on the board makes everyone's hand stronger, so bots ask for a little more to
  // bet or raise and never bluff into it.
  const boardWild = view.board.some(isJoker);
  // The equity that counts as a strong hand against this many opponents.
  const strong = (opponents <= 1 ? 0.6 : opponents === 2 ? 0.5 : 0.42) + (boardWild ? 0.04 : 0);
  const cardsToCome = view.board.length < 5;

  if (difficulty === 'easy') {
    // Passive: bets only very good hands, small, and calls far too often.
    if (toCall === 0) {
      if (eq > strong + 0.15 && rand() < 0.25 + P.aggression * 0.4) return raiseTo(pot * (0.3 + rand() * 0.2));
      return { type: 'check' };
    }
    if (eq > 0.9 && rand() < P.aggression * 0.5) return raiseTo(view.currentBet * 2);
    return eq > toCall / (pot + toCall) + skill.callMargin - P.stickiness * 0.08 ? call() : { type: 'fold' };
  }

  const hard = difficulty === 'hard';
  if (toCall === 0) {
    if (adj > strong + (hard ? 0 : 0.03) && rand() < (hard ? 0.9 : 0.45 + P.aggression * 0.4)) {
      return raiseTo(pot * (hard ? 0.6 + rand() * 0.25 : 0.45 + rand() * 0.3));
    }
    if (opponents <= 2 && !boardWild) {
      // Hard bluffs at a steady rate, more often with a hand that can still improve.
      const draw = hard && cardsToCome && eq > 0.3 && eq < strong;
      const bluffRate = draw ? 0.3 + P.bluff * 0.5 : eq < 0.35 ? P.bluff * (hard ? 1 : 0.8) : 0;
      if (rand() < bluffRate / opponents) return raiseTo(pot * (hard ? 0.6 + rand() * 0.15 : 0.4 + rand() * 0.3));
    }
    return { type: 'check' };
  }
  const potOdds = toCall / (pot + toCall);
  if (adj > strong + (hard ? 0.14 : 0.18) && rand() < (hard ? 0.8 : P.aggression * 0.8)) return raiseTo(view.currentBet * 2.5 + pot * 0.3);
  const margin = skill.callMargin - (P.stickiness - 0.4) * 0.1 * skill.quirk;
  // With cards to come and money behind, a hand that is nearly priced in is still worth a call.
  const implied = hard && cardsToCome && me.stack > toCall * 4 ? 0.04 : 0;
  if (adj + implied > potOdds + margin) return call();
  return { type: 'fold' };
}

/** Rough "how long a person would think" delay for the UI, in ms. */
export function thinkTime(rand = Math.random): number {
  return 450 + rand() * 900;
}

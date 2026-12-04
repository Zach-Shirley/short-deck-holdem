import { rankName, rankOf, suitOf, type Card } from '../engine/cards';
import { encodeScore, type HandValue } from '../engine/evaluator';
import { STANDARD_LADDER, type HandRanking } from '../engine/rules';

/**
 * Short Deck (6+) hand categories, worst to best. With 36 cards a flush is harder to make
 * than a full house, so the two swap places compared with standard poker.
 */
export const SD = {
  HighCard: 0,
  Pair: 1,
  TwoPair: 2,
  Trips: 3,
  Straight: 4,
  FullHouse: 5,
  Flush: 6,
  Quads: 7,
  StraightFlush: 8,
} as const;

const NAMES: Record<number, string> = {
  [SD.HighCard]: 'High Card',
  [SD.Pair]: 'One Pair',
  [SD.TwoPair]: 'Two Pair',
  [SD.Trips]: 'Three of a Kind',
  [SD.Straight]: 'Straight',
  [SD.FullHouse]: 'Full House',
  [SD.Flush]: 'Flush',
  [SD.Quads]: 'Four of a Kind',
  [SD.StraightFlush]: 'Straight Flush',
};

/** Top rank of a straight made of these five distinct ranks (sorted high to low), or 0. A-6-7-8-9 counts, nine-high. */
export function straightTop(ranks: readonly number[]): number {
  if (ranks[0] - ranks[4] === 4) return ranks[0];
  if (ranks[0] === 14 && ranks[1] === 9 && ranks[2] === 8 && ranks[3] === 7 && ranks[4] === 6) return 9;
  return 0;
}

/** Score exactly five cards. */
export function evaluate5(cards: readonly Card[]): HandValue {
  const sorted = cards.slice().sort((a, b) => rankOf(b) - rankOf(a) || suitOf(b) - suitOf(a));
  const ranks = sorted.map(rankOf);
  const flush = sorted.every((c) => suitOf(c) === suitOf(sorted[0]));
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');
  const byGroup = (): Card[] => groups.flatMap(([r]) => sorted.filter((c) => rankOf(c) === r));
  const make = (category: number, tiebreak: number[], best: Card[]): HandValue => ({ score: encodeScore(category, tiebreak), category, best, tiebreak });

  const top = shape === '11111' ? straightTop(ranks) : 0;
  const straightOrder = (): Card[] => (top === 9 && ranks[0] === 14 ? [...sorted.slice(1), sorted[0]] : sorted);
  if (flush && top) return make(SD.StraightFlush, [top], straightOrder());
  if (shape === '41') return make(SD.Quads, [groups[0][0], groups[1][0]], byGroup());
  if (flush) return make(SD.Flush, ranks, sorted);
  if (shape === '32') return make(SD.FullHouse, [groups[0][0], groups[1][0]], byGroup());
  if (top) return make(SD.Straight, [top], straightOrder());
  if (shape === '311') return make(SD.Trips, groups.map((g) => g[0]), byGroup());
  if (shape === '221') return make(SD.TwoPair, groups.map((g) => g[0]), byGroup());
  if (shape === '2111') return make(SD.Pair, groups.map((g) => g[0]), byGroup());
  return make(SD.HighCard, ranks, sorted);
}

/** Reference version: scores every five-card subset with `evaluate5`. Slow; the tests use it to check the fast evaluator. */
export function evaluateShortDeckSlow(cards: readonly Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) throw new Error('evaluate needs 5-7 cards');
  const n = cards.length;
  let best: HandValue | null = null;
  const pick: Card[] = [0, 0, 0, 0, 0];
  const go = (start: number, depth: number) => {
    if (depth === 5) {
      const v = evaluate5(pick);
      if (!best || v.score > best.score) best = v;
      return;
    }
    for (let i = start; i <= n - (5 - depth); i++) {
      pick[depth] = cards[i];
      go(i + 1, depth + 1);
    }
  };
  go(0, 0);
  return best!;
}

/** Highest straight top rank in a rank bitmask (bit r = rank r present), or 0. The ace also plays low: A-6-7-8-9 is nine high. */
function straightHigh(mask: number): number {
  if (mask & (1 << 14)) mask |= 1 << 5; // ace plays low, just under the six
  for (let hi = 14; hi >= 9; hi--) {
    const need = 0b11111 << (hi - 4);
    if ((mask & need) === need) return hi;
  }
  return 0;
}

/** Pick the cards of a straight from a pool (first found per rank), ace last when it plays low. */
function straightCards(pool: Card[], hi: number): Card[] {
  const out: Card[] = [];
  for (let r = hi; r > hi - 5; r--) out.push(pool.find((c) => rankOf(c) === (r === 5 ? 14 : r))!);
  return out;
}

/** Best five-card hand from five to seven cards (fast path used in play and by the bots). */
export function evaluateShortDeck(cards: readonly Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) throw new Error('evaluate needs 5-7 cards');
  const sorted = cards.slice().sort((a, b) => rankOf(b) - rankOf(a) || suitOf(b) - suitOf(a));
  const byRank = new Map<number, Card[]>();
  const bySuit: Card[][] = [[], [], [], []];
  let mask = 0;
  for (const c of sorted) {
    const r = rankOf(c);
    if (!byRank.has(r)) byRank.set(r, []);
    byRank.get(r)!.push(c);
    bySuit[suitOf(c)].push(c);
    mask |= 1 << r;
  }
  const make = (category: number, tiebreak: number[], best: Card[]): HandValue => ({ score: encodeScore(category, tiebreak), category, best, tiebreak });
  const flushCards = bySuit.find((x) => x.length >= 5);
  if (flushCards) {
    let fmask = 0;
    for (const c of flushCards) fmask |= 1 << rankOf(c);
    const sf = straightHigh(fmask);
    if (sf) return make(SD.StraightFlush, [sf], straightCards(flushCards, sf));
  }
  const groups = [...byRank.entries()].sort((a, b) => b[1].length - a[1].length || b[0] - a[0]);
  const kickers = (exclude: Set<number>, n: number): Card[] => sorted.filter((c) => !exclude.has(rankOf(c))).slice(0, n);
  if (groups[0][1].length === 4) {
    const k = kickers(new Set([groups[0][0]]), 1);
    return make(SD.Quads, [groups[0][0], rankOf(k[0])], [...groups[0][1], ...k]);
  }
  if (flushCards) {
    const best = flushCards.slice(0, 5);
    return make(SD.Flush, best.map(rankOf), best); // a flush beats a full house here
  }
  if (groups[0][1].length === 3) {
    const pair = groups.slice(1).find((g) => g[1].length >= 2);
    if (pair) return make(SD.FullHouse, [groups[0][0], pair[0]], [...groups[0][1], ...pair[1].slice(0, 2)]);
  }
  const sHigh = straightHigh(mask);
  if (sHigh) return make(SD.Straight, [sHigh], straightCards(sorted, sHigh));
  if (groups[0][1].length === 3) {
    const k = kickers(new Set([groups[0][0]]), 2);
    return make(SD.Trips, [groups[0][0], ...k.map(rankOf)], [...groups[0][1], ...k]);
  }
  if (groups[0][1].length === 2 && groups[1]?.[1].length === 2) {
    const k = kickers(new Set([groups[0][0], groups[1][0]]), 1);
    return make(SD.TwoPair, [groups[0][0], groups[1][0], rankOf(k[0])], [...groups[0][1], ...groups[1][1], ...k]);
  }
  if (groups[0][1].length === 2) {
    const k = kickers(new Set([groups[0][0]]), 3);
    return make(SD.Pair, [groups[0][0], ...k.map(rankOf)], [...groups[0][1], ...k]);
  }
  const best = sorted.slice(0, 5);
  return make(SD.HighCard, best.map(rankOf), best);
}

export function describeShortDeck(v: HandValue): string {
  const [a, b, c] = v.tiebreak;
  switch (v.category) {
    case SD.StraightFlush:
      return a === 14 ? 'Royal Flush' : `Straight Flush, ${rankName(a)} high`;
    case SD.Quads:
      return `Four of a Kind, ${rankName(a, true)} (${rankName(b)} kicker)`;
    case SD.Flush:
      return `Flush, ${rankName(a)} high`;
    case SD.FullHouse:
      return `Full House, ${rankName(a, true)} full of ${rankName(b, true)}`;
    case SD.Straight:
      return `Straight, ${rankName(a)} high`;
    case SD.Trips:
      return `Three of a Kind, ${rankName(a, true)} (${rankName(b)}, ${rankName(c)} kickers)`;
    case SD.TwoPair:
      return `Two Pair, ${rankName(a, true)} and ${rankName(b, true)} (${rankName(c)} kicker)`;
    case SD.Pair:
      return `Pair of ${rankName(a, true)} (${v.tiebreak.slice(1).map((r) => rankName(r)).join(', ')} kickers)`;
    default:
      return `High Card, ${rankName(a)} (${v.tiebreak.slice(1).map((r) => rankName(r)).join(', ')})`;
  }
}

export const shortShortDeck = (v: HandValue): string =>
  v.category === SD.StraightFlush && v.tiebreak[0] === 14 ? 'Royal Flush' : NAMES[v.category];

const L = Object.fromEntries(STANDARD_LADDER.map((h) => [h.name, h]));
export const shortDeckRanking: HandRanking = {
  evaluate: evaluateShortDeck,
  describe: describeShortDeck,
  short: shortShortDeck,
  ladder: [
    { name: 'Royal Flush', example: 'A♠ K♠ Q♠ J♠ 10♠' },
    { name: 'Straight Flush', example: '9♥ 8♥ 7♥ 6♥ A♥' },
    L['Four of a Kind'],
    { name: 'Flush', example: 'A♦ J♦ 9♦ 8♦ 6♦' },
    L['Full House'],
    { name: 'Straight', example: 'A 9 8 7 6 (nine high)' },
    { name: 'Three of a Kind', example: '8♠ 8♥ 8♦ K♣ 7♠' },
    { name: 'Two Pair', example: 'J♠ J♥ 7♦ 7♣ A♠' },
    { name: 'One Pair', example: '10♠ 10♥ 8♦ 7♣ 6♠' },
    { name: 'High Card', example: 'A♠ J♥ 9♦ 8♣ 6♠' },
  ],
};

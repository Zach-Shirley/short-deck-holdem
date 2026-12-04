import { describe, expect, it } from 'vitest';
import { decide, PERSONALITIES } from '../src/bots/bot';
import { estimateEquity } from '../src/bots/equity';
import { parseCards, rankOf } from '../src/engine/cards';
import { seededRandomInt } from '../src/engine/deck';
import { evaluate } from '../src/engine/evaluator';
import { advanceStreet, applyAction, startHand } from '../src/engine/hand';
import { viewFor } from '../src/engine/view';
import { evaluateShortDeck, evaluateShortDeckSlow, shortDeckRanking, SD } from '../src/variant/short-deck-eval';
import { shortDeck, shortDeckHoldem } from '../src/variant/short-deck';
import { CFG, chipsAfter, play, start } from './helpers';

const rules = shortDeckHoldem.rules;
const ev = (s: string) => evaluateShortDeck(parseCards(s));
const name = (s: string) => shortDeckRanking.short(ev(s));
const score = (s: string) => ev(s).score;

describe('deck', () => {
  it('has 36 distinct cards, 6 through ace, no twos to fives', () => {
    const d = shortDeck();
    expect(d).toHaveLength(36);
    expect(new Set(d).size).toBe(36);
    expect(Math.min(...d.map(rankOf))).toBe(6);
    expect(d.filter((c) => rankOf(c) === 14)).toHaveLength(4);
  });
  it('deals a hand from it', () => {
    const s = start([1000, 1000, 1000, 1000, 1000, 1000], 0, [], '', CFG, rules);
    expect(s.deck.length).toBe(36 - 12);
    expect(s.deck.every((c) => rankOf(c) >= 6)).toBe(true);
  });
});

describe('flush beats full house', () => {
  it('ranks a flush above a full house, and a full house above a straight', () => {
    const flush = '9s 8s 7s 6s Ks Ad Ac'; // flush
    const house = 'Kc Kd Kh 9s 9d 7c 6h'; // full house
    expect(name(flush)).toBe('Flush');
    expect(name(house)).toBe('Full House');
    expect(score(flush)).toBeGreaterThan(score(house));
    expect(score(house)).toBeGreaterThan(score('9c 8d 7h 6s Ac Kd Qh')); // straight
  });
  it('quads still beat a flush, and a straight flush beats quads', () => {
    expect(score('Qc Qd Qh Qs 7c 8d 9h')).toBeGreaterThan(score('9s 8s 7s 6s Ks Ad Ac'));
    expect(score('9s 8s 7s 6s As Ad Ac')).toBeGreaterThan(score('Qc Qd Qh Qs 7c 8d 9h'));
  });
  it('a worse flush loses to a better flush; best flush with ace high', () => {
    expect(score('As 9s 8s 7s 6s Kd Qd')).toBeGreaterThan(score('Ks 9s 8s 7s 6s Qd Jd'));
  });
});

describe('A-6-7-8-9 straight', () => {
  it('counts as a straight, nine high', () => {
    const v = ev('Ac 6d 7h 8s 9c Kd Kh');
    expect(shortDeckRanking.short(v)).toBe('Straight');
    expect(v.tiebreak).toEqual([9]);
    expect(shortDeckRanking.describe(v)).toBe('Straight, Nine high');
  });
  it('is the lowest straight: it loses to 6-7-8-9-T and beats three of a kind', () => {
    expect(score('6c 7d 8h 9s Tc Kd Kh')).toBeGreaterThan(score('Ac 6d 7h 8s 9c Kd Kh'));
    expect(score('Ac 6d 7h 8s 9c Kd Kh')).toBeGreaterThan(score('Kc Kd Kh 6s 9c 7d 8d'.replace('7d 8d', 'Qd Jd')));
  });
  it('lists the ace last in best (low ace)', () => {
    const v = ev('Ac 6d 7h 8s 9c Kd Kh');
    expect(v.best).toHaveLength(5);
    expect(rankOf(v.best[4])).toBe(14);
  });
  it('is a straight flush when suited, nine-high, below a ten-high straight flush', () => {
    const low = ev('Ah 6h 7h 8h 9h Kd Kc');
    expect(shortDeckRanking.describe(low)).toBe('Straight Flush, Nine high');
    expect(low.score).toBeLessThan(score('6h 7h 8h 9h Th Kd Kc'));
  });
  it('broadway A-K-Q-J-T is a straight and a royal flush when suited', () => {
    expect(name('Ac Kd Qh Js Tc 6d 7h')).toBe('Straight');
    expect(name('As Ks Qs Js Ts 6d 7h')).toBe('Royal Flush');
  });
  it('does not wrap around: K-A-6-7-8 is not a straight', () => {
    expect(name('Kc Ad 6h 7s 8c Qd Jh')).not.toBe('Straight');
  });
  it('9-8-7-6 without the ace or a ten is no straight', () => {
    expect(name('9c 8d 7h 6s Kc Qd Jh')).not.toBe('Straight');
  });
  it('the ace-low straight does not apply with a missing six', () => {
    expect(name('Ac 7d 8h 9s Kc Qd Jh')).not.toBe('Straight');
  });
});

describe('standard order otherwise unchanged', () => {
  it('trips lose to a straight (specified rule: only flush/full house swap)', () => {
    expect(score('Qc Qd Qh 6s 9c 7d Kd')).toBeLessThan(score('6c 7d 8h 9s Tc Kd Qs'));
  });
  it('two pair beats a pair; pair beats high card; kickers decide', () => {
    expect(score('Ac Ad Kh Ks 7c 8d 9h')).toBeGreaterThan(score('Ac Ad Qh 6s 7c 8d Th'.replace('Th', 'Js')));
    expect(score('Ac Ad Kh 6s 7c 9d Js')).toBeGreaterThan(score('Ac Ad Qh 6s 7c 9d Js'));
  });
  it('full house compares trips first', () => {
    expect(score('Ac Ad Ah 6s 6c 9d Js')).toBeGreaterThan(score('Kc Kd Kh As Ac 9d Js'));
  });
});

describe('agrees with the standard evaluator wherever the rules do not differ (random 7-card hands)', () => {
  it('same category (flush and full house swapped) and same tiebreak ranks', () => {
    const r = seededRandomInt(31);
    const deck = shortDeck();
    const swap = (c: number) => (c === 5 ? 6 : c === 6 ? 5 : c);
    let compared = 0;
    for (let t = 0; t < 4000; t++) {
      const pool = deck.slice();
      const hand = Array.from({ length: 7 }, () => pool.splice(r(pool.length), 1)[0]);
      const mine = evaluateShortDeck(hand);
      const std = evaluate(hand);
      const hasLowAce = [14, 6, 7, 8, 9].every((x) => hand.some((c) => rankOf(c) === x));
      if (hasLowAce) { expect(mine.category).toBeGreaterThanOrEqual(SD.Straight); continue; }
      expect(mine.category).toBe(swap(std.category));
      expect(mine.tiebreak).toEqual(std.tiebreak);
      compared++;
    }
    expect(compared).toBeGreaterThan(3000);
  });
});

describe('fast evaluator matches the brute-force reference (random 5-7 card hands)', () => {
  it('same score and category on 6,000 hands, including low-ace straights and flush/full-house hands', () => {
    const r = seededRandomInt(77);
    const deck = shortDeck();
    let lowAce = 0;
    for (let t = 0; t < 6000; t++) {
      const n = 5 + (t % 3);
      const pool = deck.slice();
      const hand = Array.from({ length: n }, () => pool.splice(r(pool.length), 1)[0]);
      const a = evaluateShortDeck(hand);
      const b = evaluateShortDeckSlow(hand);
      expect(a.score).toBe(b.score);
      expect(a.category).toBe(b.category);
      if (a.tiebreak[0] === 9 && (a.category === SD.Straight || a.category === SD.StraightFlush)) lowAce++;
    }
    expect(lowAce).toBeGreaterThan(5);
  });
  it('best always holds five distinct cards from the hand', () => {
    const r = seededRandomInt(78);
    const deck = shortDeck();
    for (let t = 0; t < 500; t++) {
      const pool = deck.slice();
      const hand = Array.from({ length: 7 }, () => pool.splice(r(pool.length), 1)[0]);
      const v = evaluateShortDeck(hand);
      expect(new Set(v.best).size).toBe(5);
      expect(v.best.every((c) => hand.includes(c))).toBe(true);
    }
  });
});

describe('engine showdown', () => {
  it('a flush beats a full house at showdown', () => {
    let s = start([1000, 1000], 0, ['As 9s', 'Kc Jc'], 'Ks 8s 6s Kh Jd', CFG, rules);
    s = play(s, 'call', 'check');
    for (let k = 0; k < 3; k++) s = play(s, 'check', 'check');
    expect(s.results![0].winners).toEqual(['p0']);
    expect(s.results![0].description).toMatch(/^Flush/);
    expect(chipsAfter(s)).toBe(2000);
  });
  it('A-6-7-8-9 wins over a pair at showdown', () => {
    let s = start([1000, 1000], 0, ['Ac 6d', 'Kc Qd'], '7h 8s 9c Kd Jh', CFG, rules);
    s = play(s, 'call', 'check');
    for (let k = 0; k < 3; k++) s = play(s, 'check', 'check');
    expect(s.results![0].winners).toEqual(['p0']);
    expect(s.results![0].description).toBe('Straight, Nine high');
  });
});

describe('bots in the 36-card game', () => {
  it('equity: a pair of aces beats a rag hand in short deck', () => {
    const r = seededRandomInt(8);
    const rand = () => r(1 << 30) / (1 << 30);
    const aa = estimateEquity(parseCards('As Ah'), [], 3, 400, rand, rules).equity;
    const rag = estimateEquity(parseCards('6c 7d'), [], 3, 400, rand, rules).equity;
    expect(aa).toBeGreaterThan(rag + 0.1);
  });
  it('250 bot hands: legal moves only, chips conserved, only 36-card deals', () => {
    const r = seededRandomInt(5);
    const rand = () => r(1 << 30) / (1 << 30);
    let stacks = [800, 800, 800, 800, 800];
    for (let h = 0; h < 250; h++) {
      const ids = stacks.map((st, i) => (st > 0 ? i : -1)).filter((i) => i >= 0);
      if (ids.length < 2) { stacks = [800, 800, 800, 800, 800]; continue; }
      const dealt = ids.map((i) => ({ id: `p${i}`, name: `P${i}`, seat: i, stack: stacks[i] }));
      let s = startHand(CFG, dealt, h % dealt.length, { rules, rand: r });
      while (s.phase !== 'complete') {
        if (s.phase === 'between-streets') s = advanceStreet(s);
        else {
          const id = s.players[s.toAct!].id;
          s = applyAction(s, decide({ view: viewFor(s, id), personality: PERSONALITIES[h % PERSONALITIES.length], difficulty: 'easy', rand, rules }));
        }
      }
      expect(s.players.flatMap((p) => p.hole).every((c) => rankOf(c) >= 6)).toBe(true);
      expect(chipsAfter(s)).toBe(4000);
      for (const p of s.players) stacks[Number(p.id.slice(1))] = p.stack;
    }
  });
});

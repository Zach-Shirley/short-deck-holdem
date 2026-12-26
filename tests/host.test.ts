import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalTable, type Snapshot } from '../src/host/table';
import type { GameSettings } from '../src/host/settings';
import { holdem } from '../src/variant/holdem';
import { exampleSplitStealRules } from '../src/variant/examples';
import type { Variant } from '../src/variant/types';

const PREFS = { speed: 0.01, sound: false, fourColor: false, autoDeal: false };

function settings(kinds: ('human' | 'bot')[], stack = 300): GameSettings {
  return {
    seats: kinds.map((kind, i) => ({ kind, name: `${kind}${i}`, level: 'easy' })),
    startingStack: stack, smallBlind: 5, bigBlind: 10, blindsUp: true, handsPerLevel: 5,
  };
}

/** Drive the table: humans always call/check (or shove when `shove`), pick the first decision option. */
function run(t: LocalTable, maxHands: number, onSnap?: (s: Snapshot) => void, shove = false) {
  let hands = 0;
  for (let guard = 0; guard < 200000; guard++) {
    const s = t.getSnapshot();
    onSnap?.(s);
    if (s.status === 'game-over') break;
    if (s.status === 'hand-over') {
      if (++hands > maxHands) break;
      t.nextHand();
      continue;
    }
    if (s.passTo) { t.reveal(s.passTo); continue; }
    const la = s.view?.legal;
    if (la) {
      if (shove && la.canRaise) t.act({ type: la.raiseKind, to: la.maxRaiseTo });
      else t.act(la.canCheck ? { type: 'check' } : { type: 'call' });
      continue;
    }
    if (s.view?.decision?.mustChoose) { t.choose(s.view.decision.options[0].id); continue; }
    vi.advanceTimersByTime(50);
  }
  return hands;
}

afterEach(() => vi.useRealTimers());

describe('LocalTable host', () => {
  it('vs bots: plays to game over with chips conserved', () => {
    vi.useFakeTimers();
    const t = new LocalTable(settings(['human', 'bot', 'bot', 'bot']), { variant: holdem, prefs: PREFS });
    t.nextHand();
    run(t, 400, (s) => {
      if (s.status !== 'playing') expect(s.players.reduce((a, p) => a + p.stack, 0) + s.carry).toBe(1200);
    }, true);
    const end = t.getSnapshot();
    expect(end.status).toBe('game-over');
    t.destroy();
  });

  it('hot-seat: never shows a human cards that are not theirs', () => {
    vi.useFakeTimers();
    const t = new LocalTable(settings(['human', 'human', 'bot']), { variant: holdem, prefs: PREFS });
    t.nextHand();
    let passes = 0;
    run(t, 30, (s) => {
      if (s.passTo) passes++;
      const v = s.view;
      if (!v || v.phase === 'complete') return;
      for (const p of v.players) {
        if (p.id !== s.viewerId && !p.shown) expect(p.hole.every((c) => c === null)).toBe(true);
      }
      // With two or more humans left, cards are only face up for the human whose turn it is.
      // (Once one human is out, the other sees their own cards all the time, like vs bots.)
      const humansLeft = s.players.filter((p) => p.isHuman && !p.busted).length;
      if (s.viewerId && humansLeft > 1) expect(v.toActId === s.viewerId || v.decision?.ids.includes(s.viewerId)).toBe(true);
    });
    expect(passes).toBeGreaterThan(2);
    t.destroy();
  });

  it('runs a variant decision phase with bots and a human, carrying chips between hands', () => {
    vi.useFakeTimers();
    const v: Variant = { ...holdem, rules: exampleSplitStealRules, bots: { choose: () => 'steal' } };
    const t = new LocalTable(settings(['human', 'bot']), { variant: v, prefs: PREFS });
    t.nextHand();
    let decisions = 0;
    let carried = 0;
    run(t, 40, (s) => {
      if (s.view?.decision?.mustChoose) decisions++;
      if (s.status === 'hand-over' && s.carry > 0) carried++;
      if (s.status !== 'playing') expect(s.players.reduce((a, p) => a + p.stack, 0) + s.carry).toBe(600);
    });
    expect(decisions).toBeGreaterThan(0);
    expect(carried).toBe(0); // human always splits, bot always steals: the bot takes it
    t.destroy();
  });
});

describe('reloading mid-game', () => {
  it('resuming deals the same next hand, so a reload cannot re-deal a better one', () => {
    vi.useFakeTimers();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    const set = settings(['human', 'bot', 'bot']);
    const a = new LocalTable(set, { variant: holdem, prefs: PREFS });
    a.nextHand();
    run(a, 0); // play hand 1 to its end: the session is saved with the next deck
    expect(a.getSnapshot().status).toBe('hand-over');
    a.nextHand();
    const hole = (t: LocalTable) => t.getSnapshot().view!.players.find((p) => p.id === t.getSnapshot().viewerId)!.hole;
    const first = hole(a).slice();
    a.destroy();
    const b = new LocalTable(set, { variant: holdem, prefs: PREFS, resume: true });
    b.nextHand();
    expect(hole(b)).toEqual(first);
    b.destroy();
    vi.unstubAllGlobals();
  });
});

describe('leaving in the middle of a hand', () => {
  const store = new Map<string, string>();
  const set = settings(['human', 'bot', 'bot']);
  const open = (resume = false) => new LocalTable(set, { prefs: PREFS, resume });
  beforeEach(() => {
    vi.useFakeTimers();
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Play on, never risking much and taking the first choice, until `stop` says so. */
  function playUntil(t: LocalTable, stop: (s: Snapshot) => boolean) {
    for (let guard = 0; guard < 20000; guard++) {
      const s = t.getSnapshot();
      if (stop(s)) return s;
      if (s.status === 'hand-over') t.nextHand();
      else if (s.view?.legal) t.act({ type: s.view.legal.canCheck ? 'check' : s.view.legal.callAmount <= 40 ? 'call' : 'fold' });
      else if (s.view?.decision?.mustChoose) t.choose(s.view.decision.options[0].id);
      else vi.advanceTimersByTime(5);
    }
    throw new Error('never got there');
  }

  it('Resume brings back the same hand at the same point', () => {
    const a = open();
    const left = playUntil(a, (s) => !!s.view?.legal && s.view.board.length >= 3);
    a.destroy();
    const b = open(true);
    b.nextHand(); // the page asks for a deal on Resume; it must not replace the hand
    expect(b.getSnapshot().view).toEqual(left.view);
    expect(b.getSnapshot().players).toEqual(left.players);
    const end = playUntil(b, (s) => s.status !== 'playing');
    expect(end.view!.handNumber).toBe(left.view!.handNumber);
    expect(end.players.reduce((n, p) => n + p.stack, 0) + end.carry).toBe(900);
    b.destroy();
  });

  it('Resume finishes a hand that was left between its last action and "Hand over"', () => {
    const a = open();
    const left = playUntil(a, (s) => s.status === 'playing' && s.view?.phase === 'complete');
    a.destroy();
    const b = open(true);
    b.nextHand();
    const end = playUntil(b, (s) => s.status !== 'playing');
    expect(end.view!.handNumber).toBe(left.view!.handNumber);
    for (const p of left.view!.players) expect(end.players.find((x) => x.id === p.id)!.stack).toBe(p.stack);
    b.destroy();
  });

  it('a save from before hands were kept still loads', () => {
    const a = open();
    const left = playUntil(a, (s) => s.status === 'hand-over' && s.view !== null);
    a.destroy();
    for (const [k, v] of store) if (k.includes(':session:')) { const old = JSON.parse(v); delete old.hand; store.set(k, JSON.stringify(old)); }
    const b = open(true);
    expect(b.getSnapshot().status).toBe('hand-over');
    expect(b.getSnapshot().players).toEqual(left.players);
    b.nextHand();
    expect(b.getSnapshot().view!.handNumber).toBe(left.view!.handNumber + 1);
    b.destroy();
  });

  it('a closed table does not deal or save', () => {
    const a = open();
    a.destroy();
    a.nextHand();
    expect(a.getSnapshot().status).toBe('hand-over');
    expect(store.size).toBe(0);
  });
});

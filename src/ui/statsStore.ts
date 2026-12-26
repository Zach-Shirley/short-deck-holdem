import { useEffect, useRef, useState } from 'react';
import type { Card } from '../engine/cards';
import type { Snapshot } from '../host/table';
import { loadJSON, saveJSON } from '../host/settings';
import { VARIANT } from '../variant';

/** One finished hand, from the human player's side. */
export interface HandRecord {
  n: number;
  /** Chips won or lost over the hand. */
  net: number;
  hole: Card[];
  board: Card[];
  /** Hand name shown at showdown, if the human's hand was shown. */
  hand: string | null;
  folded: boolean;
  showdown: boolean;
}

export interface Stats {
  hands: number;
  won: number;
  vpip: number;
  showdowns: number;
  showdownsWon: number;
  net: number;
  biggestPot: number;
  /** Index into the hand ladder (0 = best) of the best hand shown down. */
  bestRank: number | null;
  bestName: string | null;
  history: HandRecord[];
}

export const EMPTY_STATS: Stats = {
  hands: 0, won: 0, vpip: 0, showdowns: 0, showdownsWon: 0, net: 0, biggestPot: 0, bestRank: null, bestName: null, history: [],
};

const KEEP = 40;

export function loadStats(): Stats {
  return loadJSON<Stats>('stats', EMPTY_STATS);
}

/** Position of a hand name in the variant's ladder (0 = strongest), or null if unknown. */
export function ladderIndex(name: string): number | null {
  const base = name.split(' (')[0].toLowerCase();
  const i = VARIANT.rules.ranking.ladder.findIndex((h) => base.startsWith(h.name.toLowerCase()));
  return i < 0 ? null : i;
}

/**
 * Watches the table and keeps session-independent stats for the one human player:
 * hands, wins, how often they put chips in before the flop, showdown record, biggest pot, best hand.
 * Hot-seat games (several humans on one device) are not tracked.
 */
export function useStats(snap: Snapshot): [Stats, () => void] {
  const [stats, setStats] = useState<Stats>(loadStats);
  const cur = useRef<{ n: number; start: number; hole: Card[]; done: boolean } | null>(null);
  const humans = snap.players.filter((p) => p.isHuman);
  const hero = humans.length === 1 ? humans[0] : null;
  const view = snap.view;

  useEffect(() => {
    if (!hero || !view) return;
    const me = view.players.find((p) => p.id === hero.id);
    if (!me) return;
    // A hand first seen already complete was counted before the player left and resumed.
    if (!cur.current || cur.current.n !== view.handNumber) {
      cur.current = { n: view.handNumber, start: me.stack + me.total, hole: [], done: view.phase === 'complete' };
    }
    const c = cur.current;
    const seen = me.hole.filter((x): x is Card => x !== null);
    if (seen.length && c.hole.length === 0) c.hole = seen;
    if (view.phase !== 'complete' || c.done) return;
    c.done = true;

    let preflopIn = false;
    let preflop = true;
    let desc: string | null = null;
    let showdown = false;
    let won = 0;
    for (const e of view.events) {
      if (e.t === 'street') preflop = false;
      else if (e.t === 'action' && e.id === hero.id && preflop && ['call', 'bet', 'raise'].includes(e.type)) preflopIn = true;
      else if (e.t === 'show' && e.id === hero.id) { desc = e.description; showdown = true; if (e.cards.length) c.hole = e.cards; }
      else if (e.t === 'award' && e.id === hero.id) won += e.amount;
    }
    // A showdown is any hand the human reached without folding while someone else was still in it.
    if (!me.folded && view.players.filter((q) => !q.folded).length > 1) showdown = true;
    const pot = (view.results ?? []).reduce((a, r) => a + r.amount, 0);
    const net = me.stack - c.start;
    const rank = desc ? ladderIndex(desc) : null;
    const rec: HandRecord = { n: view.handNumber, net, hole: c.hole, board: view.board, hand: desc ? desc.split(' (')[0] : null, folded: me.folded, showdown };
    setStats((s) => {
      const next: Stats = {
        hands: s.hands + 1,
        won: s.won + (won > 0 && net > 0 ? 1 : 0),
        vpip: s.vpip + (preflopIn ? 1 : 0),
        showdowns: s.showdowns + (showdown ? 1 : 0),
        showdownsWon: s.showdownsWon + (showdown && won > 0 ? 1 : 0),
        net: s.net + net,
        biggestPot: net > 0 ? Math.max(s.biggestPot, pot) : s.biggestPot,
        bestRank: rank !== null && (s.bestRank === null || rank < s.bestRank) ? rank : s.bestRank,
        bestName: rank !== null && (s.bestRank === null || rank < s.bestRank) && desc ? desc.split(' (')[0] : s.bestName,
        history: [rec, ...s.history].slice(0, KEEP),
      };
      saveJSON('stats', next);
      return next;
    });
  }, [snap, hero, view]);

  const reset = () => { saveJSON('stats', EMPTY_STATS); setStats(EMPTY_STATS); };
  return [stats, reset];
}

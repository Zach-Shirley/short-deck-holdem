import { useEffect, useRef } from 'react';
import type { Difficulty } from '../bots/bot';
import type { Snapshot } from '../host/table';
import { loadJSON, saveJSON, type GameSettings } from '../host/settings';

export interface Rung { name: string; level: Difficulty; label: string }

export const RUNGS: Rung[] = [
  { name: 'Rookie', level: 'easy', label: 'Easy' },
  { name: 'Regular', level: 'medium', label: 'Medium' },
  { name: 'Shark', level: 'hard', label: 'Hard' },
];

/** `rung` is the index being played; `cleared` is how many were beaten so far. */
export interface LadderRun { rung: number; cleared: number }

export interface LadderBest { rungs: number; clears: number }
const NO_BEST: LadderBest = { rungs: 0, clears: 0 };
export const loadBest = () => loadJSON<LadderBest>('ladder', NO_BEST);

/** The rung waiting after a win. Kept apart from `ladderRun`, which is still there after a loss. */
export function saveNextRung(run: LadderRun) {
  saveJSON('ladderNext', { rung: run.rung + 1, cleared: run.cleared + 1 });
}
export function savedNextRung(): LadderRun | null {
  const n = loadJSON<LadderRun | null>('ladderNext', null);
  return n && RUNGS[n.rung] ? n : null;
}

export function ladderSettings(rung: number): GameSettings {
  const r = RUNGS[rung];
  return {
    seats: [
      { kind: 'human', name: 'You', level: 'medium' },
      { kind: 'bot', name: r.name, level: r.level },
    ],
    startingStack: 1000,
    smallBlind: 10,
    bigBlind: 20,
    blindsUp: true,
    handsPerLevel: 6,
  };
}

export function LadderStrip({ run }: { run: LadderRun }) {
  const r = RUNGS[run.rung];
  return (
    <div className="ladder-strip" aria-label="Challenge ladder progress">
      <div className="ladder-pips">
        {RUNGS.map((x, i) => (
          <i key={x.name} className={i < run.cleared ? 'done' : i === run.rung ? 'cur' : ''} title={x.name} />
        ))}
      </div>
      <span>Rung {run.rung + 1}/3 · vs <b>{r.name}</b> ({r.label})</span>
    </div>
  );
}

export function LadderOver({ snap, run, onNext, onAgain, onMenu, onResult }: {
  snap: Snapshot;
  run: LadderRun;
  onNext: () => void;
  onAgain: () => void;
  onMenu: () => void;
  onResult: (cleared: number) => void;
}) {
  const me = snap.players.find((p) => p.isHuman);
  const won = !!me && snap.winnerId === me.id;
  const cleared = run.cleared + (won ? 1 : 0);
  const last = run.rung >= RUNGS.length - 1;
  const finished = !won || last;
  const recorded = useRef(false);

  useEffect(() => {
    if (recorded.current) return;
    recorded.current = true;
    const b = loadBest();
    const next: LadderBest = { rungs: Math.max(b.rungs, cleared), clears: b.clears + (won && last ? 1 : 0) };
    saveJSON('ladder', next);
    if (!finished) saveNextRung(run);
    onResult(cleared);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const foe = RUNGS[run.rung];
  return (
    <div className="modal-back">
      <div className="modal gameover ladder-over">
        <div className="eyebrow">Challenge Ladder</div>
        <h2>{!finished ? `Beat ${foe.name}!` : won ? 'Ladder cleared!' : `Knocked out by ${foe.name}`}</h2>
        <div className="ladder-pips big">
          {RUNGS.map((x, i) => <i key={x.name} className={i < cleared ? 'done' : ''} title={x.name} />)}
        </div>
        <p className="ladder-sum">Rungs cleared: <b>{cleared}/{RUNGS.length}</b></p>
        <div className="modal-foot">
          <button className="btn ghost" onClick={onMenu}>Menu</button>
          {finished
            ? <button className="btn primary" onClick={onAgain}>Play again</button>
            : <button className="btn primary" onClick={onNext}>Next: {RUNGS[run.rung + 1].name}</button>}
        </div>
      </div>
    </div>
  );
}

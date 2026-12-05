import { useEffect, useRef } from 'react';
import type { Difficulty } from '../bots/bot';
import { loadJSON, saveJSON, type GameSettings } from '../host/settings';

export interface Rung { name: string; level: Difficulty; label: string }

export const RUNGS: Rung[] = [
  { name: 'Rookie', level: 'easy', label: 'Easy' },
  { name: 'Regular', level: 'medium', label: 'Medium' },
  { name: 'Shark', level: 'hard', label: 'Hard' },
];

export interface LadderRun { rung: number; cleared: number }
export interface LadderBest { best: number; clears: number }

export const ladderSettings = (rung: number): GameSettings => ({
  seats: [
    { kind: 'human', name: 'You', level: 'medium' },
    { kind: 'bot', name: RUNGS[rung].name, level: RUNGS[rung].level },
  ],
  startingStack: 1000,
  smallBlind: 10,
  bigBlind: 20,
  blindsUp: true,
  handsPerLevel: 5,
});

export const loadLadderBest = (): LadderBest => loadJSON<LadderBest>('ladder', { best: 0, clears: 0 });

export function recordLadder(cleared: number) {
  const b = loadLadderBest();
  saveJSON('ladder', { best: Math.max(b.best, cleared), clears: b.clears + (cleared >= RUNGS.length ? 1 : 0) });
}

export function ladderBestText(b: LadderBest): string {
  return `Best: ${b.best}/${RUNGS.length} · Cleared ${b.clears} ${b.clears === 1 ? 'time' : 'times'}`;
}

export function LadderStrip({ run }: { run: LadderRun }) {
  const r = RUNGS[run.rung];
  return (
    <div className="ladder-strip" role="status" aria-label={`Challenge ladder, rung ${run.rung + 1} of ${RUNGS.length}`}>
      <div className="ladder-pips">
        {RUNGS.map((x, i) => (
          <i key={x.name} className={i < run.rung ? 'done' : i === run.rung ? 'now' : ''} title={x.name} />
        ))}
      </div>
      <span className="ladder-now">Rung {run.rung + 1}/{RUNGS.length} · <b>{r.name}</b> <small>{r.label}</small></span>
    </div>
  );
}

/** Shown when a ladder match ends: advance, or the final summary. */
export function LadderResult({ run, won, onNext, onAgain, onMenu }: {
  run: LadderRun; won: boolean; onNext: () => void; onAgain: () => void; onMenu: () => void;
}) {
  const total = run.rung + (won ? 1 : 0);
  const finished = !won || run.rung >= RUNGS.length - 1;
  const recorded = useRef(false);
  useEffect(() => {
    if (finished && !recorded.current) { recorded.current = true; recordLadder(total); }
  }, [finished, total]);

  if (!finished) {
    const next = RUNGS[run.rung + 1];
    return (
      <div className="modal-back">
        <div className="modal gameover ladder-result">
          <div className="eyebrow">Rung {run.rung + 1} cleared</div>
          <h2>You beat {RUNGS[run.rung].name}!</h2>
          <p className="ladder-msg">Next up: <b>{next.name}</b> ({next.label}).</p>
          <div className="modal-foot">
            <button className="btn ghost" onClick={onMenu}>Quit</button>
            <button className="btn primary" onClick={onNext}>Face {next.name}</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="modal-back">
      <div className="modal gameover ladder-result">
        <div className="eyebrow">Challenge Ladder</div>
        <h2>{won ? 'Ladder cleared!' : `Knocked out by ${RUNGS[run.rung].name}`}</h2>
        <div className="ladder-pips big">
          {RUNGS.map((x, i) => <i key={x.name} className={i < total ? 'done' : ''} title={x.name} />)}
        </div>
        <p className="ladder-msg">Rungs cleared: <b>{total}/{RUNGS.length}</b></p>
        <div className="modal-foot">
          <button className="btn ghost" onClick={onMenu}>Menu</button>
          <button className="btn primary" onClick={onAgain}>Play again</button>
        </div>
      </div>
    </div>
  );
}

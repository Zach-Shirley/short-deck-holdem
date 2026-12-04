import { useEffect, useState } from 'react';
import { loadJSON, saveJSON } from '../host/settings';
import { VARIANT } from '../variant';

export const tutorialSeen = () => loadJSON<boolean>('tutorial', false);

/** A short, skippable walkthrough: what is different here, how a turn works, how to read the table. */
export function Tutorial({ onClose }: { onClose: () => void }) {
  const steps: { title: string; body: string }[] = [
    { title: `Welcome to ${VARIANT.name}`, body: VARIANT.tagline },
    ...VARIANT.howToPlay.map((t, k) => ({ title: k === 0 ? 'What is different' : k === VARIANT.howToPlay.length - 1 ? 'Good to know' : 'The rules', body: t })),
    { title: 'Your turn', body: 'When the bar at the bottom lights up it is your move. Fold to give up the hand, Check or Call to stay in, Raise to bet more. Drag the slider, tap a size chip or type an amount. Keys: F fold, C check/call, R raise.' },
    { title: 'Reading the table', body: 'Your cards are at the bottom. The pot sits in the middle with the shared cards. The Hand log tab narrates every action, Stats tracks how you are doing, and Rules has the hand ranking whenever you need it.' },
  ];
  const [i, setI] = useState(0);
  const last = i === steps.length - 1;
  const done = () => { saveJSON('tutorial', true); onClose(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') done();
      else if (e.key === 'ArrowRight') setI((x) => Math.min(steps.length - 1, x + 1));
      else if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="modal-back" onClick={done}>
      <div className="modal tutorial" role="dialog" aria-label="How to play" onClick={(e) => e.stopPropagation()}>
        <div className="tut-step">Step {i + 1} of {steps.length}</div>
        <h2>{steps[i].title}</h2>
        <p className="tut-body">{steps[i].body}</p>
        <div className="tut-dots">{steps.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
        <div className="modal-foot">
          <button className="icon-btn" onClick={done}>{last ? 'Close' : 'Skip'}</button>
          <span className="tut-nav">
            {i > 0 && <button className="icon-btn" onClick={() => setI(i - 1)}>Back</button>}
            <button className="btn primary" onClick={() => (last ? done() : setI(i + 1))}>{last ? 'Start playing' : 'Next'}</button>
          </span>
        </div>
      </div>
    </div>
  );
}

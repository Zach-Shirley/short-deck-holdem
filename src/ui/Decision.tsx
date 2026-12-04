import { useEffect } from 'react';
import type { TableView } from '../engine/view';

/**
 * Generic panel for any variant decision phase (e.g. Split or Steal). It draws the
 * phase's own title, prompt and options, so a new phase needs no UI code.
 */
export function DecisionPanel({ view, onChoose }: { view: TableView; onChoose: (id: string) => void }) {
  const d = view.decision!;
  const mine = view.viewerId ? d.visible[view.viewerId] : undefined;

  useEffect(() => {
    if (!d.mustChoose) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-back, .pass-screen')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= d.options.length) onChoose(d.options[n - 1].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [d, onChoose]);

  return (
    <div className="decision-panel">
      <div className="dp-head">
        <span className="dp-title">{d.title}</span>
        {d.secret && <span className="dp-secret">Secret choice</span>}
      </div>
      <p className="dp-prompt">{d.prompt}</p>
      {d.mustChoose ? (
        <div className="dp-options">
          {d.options.map((o, k) => (
            <button key={o.id} className={`btn dp-opt tone-${o.tone ?? 'neutral'}`} onClick={() => onChoose(o.id)}>
              <span className="dp-label">{o.label} <kbd>{k + 1}</kbd></span>
              {o.hint && <span className="dp-hint">{o.hint}</span>}
            </button>
          ))}
        </div>
      ) : (
        <div className="dp-wait">
          {mine ? <>You chose <b>{d.options.find((o) => o.id === mine)?.label ?? mine}</b>. </> : null}
          Waiting for {d.ids.filter((id) => !d.locked.includes(id)).map((id) => view.players.find((p) => p.id === id)?.name ?? id).join(', ') || 'the reveal'}…
        </div>
      )}
    </div>
  );
}

/** Hot-seat cover: hides the table until the named player has the device. */
export function PassScreen({ name, onReveal }: { name: string; onReveal: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onReveal(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onReveal]);
  return (
    <div className="pass-screen">
      <div className="pass-card">
        <div className="pass-eyebrow">Pass the device</div>
        <div className="pass-name">{name}</div>
        <p className="muted">Everyone else, look away. Your cards stay hidden until you tap.</p>
        <button className="btn primary big" onClick={onReveal}>I'm {name}, show my cards</button>
      </div>
    </div>
  );
}

import type { Snapshot } from '../host/table';
import { Card } from './Card';
import { chips } from './format';
import type { Stats } from './statsStore';

const pct = (a: number, b: number) => (b === 0 ? '–' : `${Math.round((a / b) * 100)}%`);

export function StatsPanel({ snap, stats, onReset }: { snap: Snapshot; stats: Stats; onReset: () => void }) {
  const humans = snap.players.filter((p) => p.isHuman).length;
  if (humans !== 1) return <div className="muted">Stats follow a single human player, so they are off in hot-seat games.</div>;
  const rows: [string, string][] = [
    ['Hands played', String(stats.hands)],
    ['Hands won', `${stats.won} (${pct(stats.won, stats.hands)})`],
    ['Chips in pre-flop', pct(stats.vpip, stats.hands)],
    ['Showdowns won', `${stats.showdownsWon}/${stats.showdowns}`],
    ['Net chips', `${stats.net > 0 ? '+' : ''}${chips(stats.net)}`],
    ['Biggest pot won', stats.biggestPot ? chips(stats.biggestPot) : '–'],
    ['Best hand shown', stats.bestName ?? '–'],
  ];
  return (
    <div className="stats">
      <div className="stat-grid">
        {rows.map(([k, v]) => (
          <div key={k} className="stat"><span>{k}</span><b className={k === 'Net chips' ? (stats.net > 0 ? 'up' : stats.net < 0 ? 'down' : '') : ''}>{v}</b></div>
        ))}
      </div>
      <h3>Recent hands</h3>
      {stats.history.length === 0 && <div className="muted">Finished hands show up here.</div>}
      <ol className="hist">
        {stats.history.map((h) => (
          <li key={h.n} className={h.net > 0 ? 'w' : h.net < 0 ? 'l' : ''}>
            <div className="hist-top"><span>#{h.n}</span><b>{h.net > 0 ? '+' : ''}{chips(h.net)}</b></div>
            <div className="hist-cards">
              {h.hole.map((c) => <Card key={c} card={c} size="sm" fourColor={snap.prefs.fourColor} />)}
              {h.board.length > 0 && <span className="hist-sep">|</span>}
              {h.board.map((c) => <Card key={`b${c}`} card={c} size="sm" fourColor={snap.prefs.fourColor} />)}
            </div>
            <div className="hist-note">{h.hand ?? (h.folded ? 'Folded' : h.net > 0 ? 'Won without showdown' : 'Hand over')}</div>
          </li>
        ))}
      </ol>
      {stats.hands > 0 && <button className="icon-btn" onClick={onReset}>Reset stats</button>}
    </div>
  );
}

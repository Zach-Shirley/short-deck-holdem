import { useEffect, useState } from 'react';
import type { Card } from '../engine/cards';
import { estimateEquity } from '../bots/equity';
import type { Snapshot } from '../host/table';
import { VARIANT } from '../variant';

/**
 * Optional coaching chip: your estimated chance to win right now against the players still in
 * (random hands, so it is a guide, not a read), and the share of the pot you need to call.
 */
export function Coach({ snap }: { snap: Snapshot }) {
  const view = snap.view;
  const me = view?.players.find((p) => p.id === view.viewerId);
  const hole = (me?.hole ?? []).filter((c): c is Card => c !== null);
  const opponents = view ? view.players.filter((p) => p.id !== view.viewerId && !p.folded).length : 0;
  const key = view && view.legal ? `${view.handNumber}|${view.board.join(',')}|${hole.join(',')}|${opponents}` : '';
  const [eq, setEq] = useState<{ key: string; pct: number } | null>(null);
  useEffect(() => {
    if (!key || hole.length === 0 || !view) return;
    const t = setTimeout(() => {
      const e = estimateEquity(hole, view.board, opponents, hole.length > 2 ? 160 : 500, Math.random, VARIANT.rules);
      setEq({ key, pct: Math.round(e.equity * 100) });
    }, 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!view?.legal || !eq || eq.key !== key) return null;
  const la = view.legal;
  const need = la.callAmount > 0 ? Math.round((la.callAmount / (view.pot + la.callAmount)) * 100) : 0;
  const good = eq.pct >= need;
  return (
    <div className={`coach ${la.callAmount === 0 ? '' : good ? 'ok' : 'low'}`} role="status">
      <b>~{eq.pct}%</b> to win
      {la.callAmount > 0 ? <> · needs {need}% to call · {good ? 'worth a call' : 'a thin call'}</> : <> · free to check</>}
    </div>
  );
}

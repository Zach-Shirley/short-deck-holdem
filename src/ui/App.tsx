import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerAction } from '../engine/types';
import { LocalTable, savedSession, type Snapshot } from '../host/table';
import { DEFAULT_SETTINGS, loadJSON, saveJSON, type GameSettings, type Preferences } from '../host/settings';
import { VARIANT } from '../variant';
import { ActionBar } from './ActionBar';
import { DecisionPanel, PassScreen } from './Decision';
import { Coach } from './Coach';
import { chips } from './format';
import { Setup } from './Setup';
import { LadderOver, LadderStrip, ladderSettings, savedNextRung, type LadderRun } from './Ladder';
import { SidePanel } from './SidePanel';
import { useStats } from './statsStore';
import { Tutorial, tutorialSeen } from './Tutorial';
import { setSoundEnabled, sfx } from './sound';
import { Table, ordinal } from './Table';

export function App() {
  const [table, setTable] = useState<LocalTable | null>(null);
  const settings = loadJSON<GameSettings>('settings', DEFAULT_SETTINGS);

  const [ladder, setLadder] = useState<LadderRun | null>(null);
  const [bestTick, setBestTick] = useState(0);

  const start = (s: GameSettings, resume = false, run: LadderRun | null = null) => {
    // A challenge run is saved beside the table, so Resume after a reload stays on the ladder.
    if (resume) run = loadJSON<LadderRun | null>('ladderRun', null);
    else saveJSON('ladderRun', run);
    saveJSON('ladderNext', null);
    setLadder(run);
    if (!resume) {
      if (!run) saveJSON('settings', s);
      LocalTable.clearSession();
    }
    const t = new LocalTable(s, { resume });
    setTable(t);
    setTimeout(() => t.nextHand(), 300);
  };

  useEffect(() => () => table?.destroy(), [table]);

  const resume = () => {
    // Left on the "Beat ...!" screen: no table is saved, so go on to the next rung.
    const next = savedSession() ? null : savedNextRung();
    if (next) start(ladderSettings(next.rung), false, next);
    else start(settings, true);
  };

  if (!table) return <Setup key={bestTick} initial={settings} onStart={(s) => start(s)} onResume={resume} onLadder={() => start(ladderSettings(0), false, { rung: 0, cleared: 0 })} />;
  const quit = () => { table.destroy(); setTable(null); setLadder(null); };
  return (
    <Game
      table={table}
      ladder={ladder}
      onQuit={quit}
      onRestart={(s) => { table.destroy(); start(s); }}
      onLadderNext={() => { if (!ladder) return; const n = { rung: ladder.rung + 1, cleared: ladder.cleared + 1 }; table.destroy(); start(ladderSettings(n.rung), false, n); }}
      onLadderAgain={() => { table.destroy(); start(ladderSettings(0), false, { rung: 0, cleared: 0 }); }}
      onLadderResult={() => setBestTick((x) => x + 1)}
    />
  );
}

function useSnapshot(table: LocalTable): Snapshot {
  return useSyncExternalStore(useCallback((cb) => table.subscribe(cb), [table]), table.getSnapshot);
}

function Game({ table, ladder, onQuit, onRestart, onLadderNext, onLadderAgain, onLadderResult }: {
  table: LocalTable; ladder: LadderRun | null; onQuit: () => void; onRestart: (s: GameSettings) => void;
  onLadderNext: () => void; onLadderAgain: () => void; onLadderResult: () => void;
}) {
  const snap = useSnapshot(table);
  // On small screens the page scrolls, so a new game must start at the top of the table.
  useEffect(() => { window.scrollTo(0, 0); }, [table]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(() => !tutorialSeen());
  const [stats, resetStats] = useStats(snap);
  const { view } = snap;
  useSounds(snap);

  const act = (a: PlayerAction) => table.act(a);
  const passName = snap.passTo ? snap.players.find((p) => p.id === snap.passTo)?.name ?? '' : null;
  const myTurn = !!view?.legal;
  const deciding = !!view?.decision;

  return (
    <div className="game">
      <header className="topbar">
        <div className="brand"><span className="suit-mark">♠</span> {VARIANT.name}</div>
        <div className="tb-info">
          <span>Hand <b>#{view?.handNumber ?? 0}</b></span>
          <span>Blinds <b>{snap.blinds.sb}/{snap.blinds.bb}</b></span>
          {snap.settings.blindsUp && <span>Up in <b>{snap.handsUntilLevel}</b></span>}
          {snap.carry > 0 && <span className="carry-pill">Next pot <b>{chips(snap.carry)}</b></span>}
        </div>
        <div className="tb-actions">
          <button className="icon-btn" aria-label="How to play" title="How to play" onClick={() => setTutorialOpen(true)}>?</button>
          <button className="icon-btn" onClick={() => setSettingsOpen(true)}>Settings</button>
          <button className="icon-btn" onClick={onQuit}>Menu</button>
        </div>
      </header>

      {ladder && <LadderStrip run={ladder} />}
      <div className="main">
        <div className="play">
          <Table snap={snap} />
          <div className="controls">
            {myTurn && view ? (
              <>
                {snap.prefs.coach && <Coach snap={snap} />}
                <ActionBar view={view} onAct={act} />
              </>
            ) : deciding && view ? (
              <DecisionPanel view={view} onChoose={(id) => table.choose(id)} />
            ) : (
              <StatusBar snap={snap} onNext={() => table.nextHand()} onHold={() => table.holdAutoDeal()} />
            )}
          </div>
        </div>
        <SidePanel snap={snap} stats={stats} onResetStats={resetStats} />
      </div>

      {passName && snap.passTo && <PassScreen name={passName} onReveal={() => table.reveal(snap.passTo!)} />}
      {snap.status === 'game-over' && ladder && (
        <LadderOver key={ladder.rung} snap={snap} run={ladder} onNext={onLadderNext} onAgain={onLadderAgain} onMenu={onQuit} onResult={onLadderResult} />
      )}
      {snap.status === 'game-over' && !ladder && <GameOver snap={snap} onAgain={() => onRestart(snap.settings)} onMenu={onQuit} />}
      {settingsOpen && <SettingsModal prefs={snap.prefs} onChange={(p) => table.setPrefs(p)} onClose={() => setSettingsOpen(false)} />}
      {tutorialOpen && <Tutorial onClose={() => setTutorialOpen(false)} />}
    </div>
  );
}

function StatusBar({ snap, onNext, onHold }: { snap: Snapshot; onNext: () => void; onHold: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!snap.autoDealAt) return;
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [snap.autoDealAt]);
  useEffect(() => {
    if (snap.status !== 'hand-over') return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-back')) return;
      if (e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'n') { e.preventDefault(); onNext(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snap.status, onNext]);

  const view = snap.view;
  const name = (id: string | null) => snap.players.find((p) => p.id === id)?.name ?? '';
  let text: string;
  if (snap.status === 'game-over') text = 'Game over.';
  else if (snap.status === 'hand-over') text = 'Hand over.';
  else if (snap.thinkingId) text = `${name(snap.thinkingId)} is thinking…`;
  else if (view?.runout) text = 'All-in. Running out the board…';
  else if (view?.toActId) text = `Waiting for ${name(view.toActId)}…`;
  else text = 'Dealing…';
  const secs = snap.autoDealAt ? Math.max(0, Math.ceil((snap.autoDealAt - Date.now()) / 1000)) : null;

  return (
    <div className={`status-bar ${snap.status === 'hand-over' ? 'win' : ''}`}>
      <span>{text}</span>
      {snap.status === 'hand-over' && (
        <>
          {secs !== null && <button className="icon-btn" onClick={onHold}>Hold ({secs}s)</button>}
          <button className="btn primary" onClick={onNext}>Next hand <kbd>N</kbd></button>
        </>
      )}
    </div>
  );
}

function GameOver({ snap, onAgain, onMenu }: { snap: Snapshot; onAgain: () => void; onMenu: () => void }) {
  const humans = snap.players.filter((p) => p.isHuman);
  const winner = snap.players.find((p) => p.id === snap.winnerId);
  const solo = humans.length === 1 ? humans[0] : null;
  let title = winner ? `${winner.name} wins the table` : 'Game over';
  if (solo && winner?.id === solo.id) title = 'You win the table!';
  else if (solo && solo.busted) title = `You finished ${ordinal(solo.finish ?? snap.players.length)}`;
  return (
    <div className="modal-back">
      <div className="modal gameover">
        <div className="eyebrow">Game over</div>
        <h2>{title}</h2>
        <ol className="standings">
          {snap.players.slice().sort((a, b) => (a.finish ?? 0) - (b.finish ?? 0) || b.stack - a.stack).map((p) => (
            <li key={p.id}><span>{p.finish ? ordinal(p.finish) : '—'}</span><b>{p.name}</b><span>{p.busted ? 'out' : chips(p.stack)}</span></li>
          ))}
        </ol>
        <div className="modal-foot">
          <button className="btn ghost" onClick={onMenu}>Menu</button>
          <button className="btn primary" onClick={onAgain}>Play again</button>
        </div>
      </div>
    </div>
  );
}

function SettingsModal({ prefs, onChange, onClose }: { prefs: Preferences; onChange: (p: Partial<Preferences>) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const speeds = [{ v: 1.6, l: 'Relaxed' }, { v: 1, l: 'Normal' }, { v: 0.5, l: 'Fast' }];
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>
        <div className="set-row">
          <span>Game speed</span>
          <div className="seg">
            {speeds.map((s) => <button key={s.v} className={prefs.speed === s.v ? 'on' : ''} onClick={() => onChange({ speed: s.v })}>{s.l}</button>)}
          </div>
        </div>
        <label className="toggle"><input type="checkbox" checked={prefs.sound} onChange={(e) => onChange({ sound: e.target.checked })} /><span>Sound effects</span></label>
        <label className="toggle"><input type="checkbox" checked={prefs.fourColor} onChange={(e) => onChange({ fourColor: e.target.checked })} /><span>Four-color deck<small>Clubs green, diamonds blue.</small></span></label>
        <label className="toggle"><input type="checkbox" checked={prefs.autoDeal} onChange={(e) => onChange({ autoDeal: e.target.checked })} /><span>Auto-deal the next hand</span></label>
        <label className="toggle"><input type="checkbox" checked={!!prefs.coach} onChange={(e) => onChange({ coach: e.target.checked })} /><span>Coach: show my win chance<small>An estimate against random hands, shown on your turn.</small></span></label>
        <div className="modal-foot"><span /><button className="btn primary" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}

/** Synthesized sound effects driven by snapshot changes. */
function useSounds(snap: Snapshot) {
  const prev = useRef<Snapshot | null>(null);
  useEffect(() => {
    setSoundEnabled(snap.prefs.sound);
    const p = prev.current;
    prev.current = snap;
    const v = snap.view;
    if (!p || !v) return;
    const pv = p.view;
    if (!pv || pv.handNumber !== v.handNumber) { sfx.deal(); return; }
    const added = v.events.slice(pv.events.length);
    for (const e of added) {
      if (e.t === 'street') sfx.card();
      else if (e.t === 'action') {
        if (e.type === 'fold') sfx.fold();
        else if (e.type === 'check') sfx.check();
        else if (e.allIn) sfx.allin();
        else sfx.chips();
      } else if (e.t === 'award' && e.id === snap.viewerId) sfx.win();
      else if (e.t === 'reveal') sfx.turn();
    }
    if (v.legal && !pv.legal) sfx.turn();
  }, [snap]);
}

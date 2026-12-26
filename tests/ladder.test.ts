import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, saveJSON } from '../src/host/settings';
import { savedNextRung, saveNextRung } from '../src/ui/Ladder';
import { Setup } from '../src/ui/Setup';

const nothing = () => {};
const menu = () => renderToStaticMarkup(createElement(Setup, { initial: DEFAULT_SETTINGS, onStart: nothing, onResume: nothing, onLadder: nothing }));

describe('leaving the ladder between matches', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('the menu offers Resume after a win, at the next rung', () => {
    expect(menu()).not.toContain('Resume last game');
    saveNextRung({ rung: 0, cleared: 0 });
    expect(savedNextRung()).toEqual({ rung: 1, cleared: 1 });
    expect(menu()).toContain('Resume last game');
  });

  it('offers nothing after the last rung, or from the run that a loss leaves behind', () => {
    saveNextRung({ rung: 2, cleared: 2 });
    expect(savedNextRung()).toBeNull();
    saveJSON('ladderRun', { rung: 1, cleared: 1 });
    expect(menu()).not.toContain('Resume last game');
  });
});

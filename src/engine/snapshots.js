import { TS } from '../../data/constants.js';
import { ctxState } from './state.js';
import { beep } from '../audio/sfx.js';

const TRANS = ['rx', 'ry', 'ox', 'oy', 'flash', 'fade', 'hop', 'sx', 'sy', 'pose', 'animState'];

export function snap() {
  const S = ctxState.S;
  S.hist.push(
    JSON.stringify({
      turn: S.turn,
      units: S.units.map((u) => {
        const c = { ...u };
        TRANS.forEach((k) => delete c[k]);
        return c;
      }),
      map: ctxState.MAP.map((row) => row.join('')),
      bossTalk: S.bossTalk,
      bossKilled: !!S.bossKilled,
      rfDone: { ...S.rfDone },
      visited: { ...(S.visited || {}) },
      vTalkDone: { ...(S.vTalkDone || {}) },
      talkDone: { ...(S.talkDone || {}) },
      activatedGroups: { ...(S.activatedGroups || {}) },
      allyRfDone: { ...(S.allyRfDone || {}) },
      crystalsBroken: S.crystalsBroken || 0,
      convoyEscaped: !!S.convoyEscaped,
      gain: S.gain || 0,
    })
  );
  if (S.hist.length > 60) S.hist.shift();
}

export function rewind({ clearSel, clearSpriteCache, syncMapTiles, log, syncHud }) {
  const S = ctxState.S;
  if (S.phase !== 'player' || !S.hist.length || !S.pulse || !['idle', 'move'].includes(S.mode)) return;
  const o = JSON.parse(S.hist.pop());
  S.turn = o.turn;
  S.units = o.units;
  if (o.map) {
    for (let y = 0; y < o.map.length; y++) {
      for (let x = 0; x < o.map[y].length; x++) {
        const ch = o.map[y][x];
        if (ctxState.MAP[y][x] !== ch) {
          ctxState.MAP[y][x] = ch;
          if (syncMapTiles) syncMapTiles(x, y, ch);
        }
      }
    }
  }
  S.bossTalk = o.bossTalk;
  S.bossKilled = !!o.bossKilled;
  S.rfDone = o.rfDone || {};
  S.visited = o.visited || {};
  S.vTalkDone = o.vTalkDone || {};
  S.talkDone = o.talkDone || {};
  S.activatedGroups = o.activatedGroups || {};
  S.allyRfDone = o.allyRfDone || {};
  S.crystalsBroken = o.crystalsBroken || 0;
  S.convoyEscaped = !!o.convoyEscaped;
  S.gain = o.gain || 0;
  S.pulse--;
  clearSel();
  S.mode = 'idle';
  if (clearSpriteCache) clearSpriteCache();
  S.fl.push({
    x: (ctxState.COLS * TS) / 2,
    y: (ctxState.ROWS * TS) / 2,
    s: '— 时之沙 · 回溯 —',
    c: '#e6c784',
    big: 1,
    t: ctxState.T,
  });
  beep(1200, 0.4, 'sine', 0.05, -900);
  log(`发动时之沙，时间回溯（剩余 ${S.pulse} 次）`);
  syncHud();
}

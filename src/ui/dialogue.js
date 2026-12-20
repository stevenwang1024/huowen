import { ctxState } from '../engine/state.js';
import { sfx } from '../audio/sfx.js';
import { IMG, portrait, preloadExpressionPortrait } from './assets.js';
import { artOf } from '../../data/units.js';

const $ = (id) => document.getElementById(id);

let dlgResolve = null;

export function advanceDialogue() {
  if (dlgResolve) dlgResolve();
}

export async function say(lines) {
  if (!lines || !lines.length) return;
  const S = ctxState.S;
  S.mode = 'dialog';
  const d = $('dlg');
  d.style.display = 'flex';
  for (const ln of lines) {
    const [uOrName, text, expr = 'normal'] = ln;
    const u = typeof uOrName === 'object' ? uOrName : S.units.find((v) => v.name === uOrName);
    if (u && expr !== 'normal') await preloadExpressionPortrait(u.name, expr);
    const pc = $('dp').getContext('2d');
    pc.clearRect(0, 0, 416, 512);
    if (u) {
      const bare = !!(IMG['p_' + (u.part || artOf(u))] || IMG['p_' + artOf(u)]);
      pc.drawImage(portrait(u, bare, expr), 0, 0);
    }
    $('dp').style.visibility = u ? 'visible' : 'hidden';
    $('dw').textContent = u ? u.name.split(' ').pop() : uOrName;
    const el = $('ds');
    el.textContent = '';
    let i = 0;
    let skip = false;
    await new Promise((res) => {
      dlgResolve = () => {
        if (i < text.length) skip = true;
        else res();
      };
      const tick = () => {
        if (skip) {
          i = text.length;
          el.textContent = text;
          return;
        }
        el.textContent = text.slice(0, ++i);
        if (i < text.length) setTimeout(tick, 20);
      };
      tick();
    });
    sfx.sel();
  }
  dlgResolve = null;
  d.style.display = 'none';
}

export function bindDialogueControls() {
  $('dlg').addEventListener('click', () => advanceDialogue());
}

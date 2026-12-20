let AC = null;
let sndEnabled = true;

export function getAudioContext() {
  if (!AC) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) AC = new AudioCtx();
  }
  return AC;
}

export function isSfxOn() {
  return sndEnabled;
}

export function toggleSfx() {
  sndEnabled = !sndEnabled;
  return sndEnabled;
}

export function beep(f = 440, d = 0.08, type = 'square', v = 0.05, slide = 0) {
  if (!sndEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    if (slide) {
      o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), ctx.currentTime + d);
    }
    g.gain.setValueAtTime(v, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + d);
  } catch {
    // AudioContext blocked or unavailable
  }
}

export const sfx = {
  sel: () => beep(880, 0.05, 'triangle', 0.05),
  ok: () => {
    beep(660, 0.06, 'triangle');
    setTimeout(() => beep(990, 0.08, 'triangle'), 60);
  },
  no: () => beep(200, 0.1, 'square', 0.04),
  hit: () => beep(160, 0.15, 'sawtooth', 0.08, -100),
  crit: () => {
    beep(120, 0.3, 'sawtooth', 0.1, -80);
    beep(900, 0.2, 'square', 0.04, -600);
  },
  miss: () => beep(1200, 0.12, 'sine', 0.04, -800),
  heal: () => {
    beep(700, 0.1, 'sine');
    setTimeout(() => beep(1050, 0.15, 'sine'), 90);
  },
  lv: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.14, 'triangle', 0.06), i * 90)),
};

import { getAudioContext } from './sfx.js';

// Optional external audio file overrides, e.g. BGM_FILE.title = 'assets/bgm/title.mp3'
export const BGM_FILE = {};

export const TRACKS = {
  title: {
    bpm: 92,
    ch: 'D A Bm G D A G A',
    lead: 'brass',
    pad: 1,
    arp: { i: 'harp', p: [0, 2, 1, 2, 3, 2, 1, 2], o: 4 },
    bass: 'r...f.r.',
    dr: { t: 'x.......', k: '....x...' },
    mel: 'D5 - - A4 D5 E5 F#5 - | E5 - - C#5 A4 - - . | F#5 - E5 D5 C#5 - D5 E5 | B4 - - - G4 . A4 B4 | A4 - D5 - F#5 - A5 - | G5 F#5 E5 - C#5 - A4 - | B4 - D5 - G5 - F#5 E5 | E5 - - - - - . .',
  },
  dawn: {
    bpm: 70,
    ch: 'D A Bm G D A G A',
    lead: 'flute',
    pad: 1,
    arp: { i: 'harp', p: [0, 1, 2, 3, 4, 3, 2, 1], o: 3 },
    bass: 'r.......',
    mel: 'D5 - - A4 D5 E5 F#5 - | E5 - - C#5 A4 - - . | F#5 - E5 D5 C#5 - D5 E5 | B4 - - - G4 . A4 B4 | A4 - D5 - F#5 - A5 - | G5 F#5 E5 - C#5 - A4 - | B4 - D5 - G5 - F#5 E5 | E5 - - - - - . .',
  },
  calm: {
    bpm: 76,
    ch: 'F C Dm Bb F C Bb C',
    lead: 'flute',
    pad: 0.7,
    arp: { i: 'harp', p: [0, 1, 2, 3, 2, 1, 2, 1], o: 3 },
    bass: 'r...f...',
    mel: 'A4 - C5 - F5 - E5 D5 | E5 - - - G4 - - . | D5 - C5 D5 F5 - E5 D5 | D5 - - - Bb4 - C5 - | A4 - C5 - F5 - G5 A5 | G5 - E5 - C5 - D5 E5 | F5 - D5 - Bb4 - D5 C5 | C5 - - - - - . .',
  },
  sad: {
    bpm: 64,
    ch: 'Am F C G Am F G E',
    lead: 'piano',
    pad: 1,
    arp: { i: 'harp', p: [0, null, 2, null, 3, null, 2, null], o: 3 },
    bass: 'r.......',
    mel: 'E5 - - - A4 - B4 C5 | C5 - - - A4 - - . | G4 - C5 - E5 - D5 C5 | D5 - - - B4 - - . | E5 - - - A5 - G5 E5 | F5 - E5 - C5 - A4 - | B4 - D5 - G5 - F5 D5 | E5 - - - G#4 - - .',
  },
  tense: {
    bpm: 88,
    ch: 'Dm Dm Bb A Dm Dm Gm A',
    lead: 'horn',
    pad: 0.8,
    arp: { i: 'stac', p: [0, 1, 2, 1, 0, 1, 2, 1], o: 3 },
    bass: 'r.r.r.r.',
    dr: { t: 'x...x...' },
    mel: 'D4 - - - . . F4 E4 | D4 - - - A3 - - . | F4 - - - D4 - Bb3 - | A3 - - - C#4 - E4 - | D4 - - - F4 - A4 - | G4 - F4 - E4 - D4 - | Bb4 - A4 - G4 - D4 - | E4 - - - C#4 - - .',
  },
  prep: {
    bpm: 100,
    ch: 'G D Em C G D C D',
    lead: 'flute',
    pad: 0.6,
    arp: { i: 'harp', p: [0, 1, 2, 3, 2, 1, 2, 1], o: 3 },
    bass: 'r...f...',
    dr: { h: 'x.x.x.x.', k: 'x.......' },
    mel: 'B4 - D5 - G5 - F#5 E5 | F#5 - - - D5 - - . | E5 - G5 - B5 - A5 G5 | G5 - - - E5 - - . | D5 - G5 - B5 - A5 G5 | A5 - F#5 - D5 - E5 F#5 | G5 - E5 - C5 - E5 D5 | D5 - - - - - . .',
  },
  player: {
    bpm: 126,
    ch: 'Em C G D Em C D B',
    lead: 'brass',
    pad: 0.8,
    arp: { i: 'stac', p: [0, 2, 1, 2, 0, 2, 1, 2], o: 3 },
    bass: 'r.r.r.fo',
    dr: { k: 'x...x.x.', s: '..x...x.', h: 'xxxxxxxx' },
    mel: 'E5 - B4 - E5 F#5 G5 - | G5 - E5 - C5 - E5 - | D5 - B4 - G4 - B4 D5 | F#5 - - - A5 - F#5 - | G5 - F#5 E5 - B4 E5 - | E5 - G5 - C6 - B5 A5 | A5 - F#5 - D5 - E5 F#5 | F#5 - - - D#5 - - .',
  },
  enemy: {
    bpm: 120,
    ch: 'Cm Ab Bb G Cm Ab Fm G',
    lead: 'horn',
    pad: 0.8,
    arp: { i: 'stac', p: [0, 1, 2, 1, 0, 1, 2, 1], o: 3 },
    bass: 'r..r..r.',
    dr: { k: 'x..x..x.', s: '....x...', h: 'x.x.x.x.', t: 'x.......' },
    mel: 'C5 - - Eb5 D5 - C5 - | Ab4 - - - C5 - Eb5 - | D5 - - - Bb4 - F4 - | G4 - - - B4 - D5 - | Eb5 - D5 C5 G5 - - - | Ab5 - G5 F5 Eb5 - C5 - | F5 - Eb5 - D5 - C5 - | B4 - - - D5 - - .',
  },
  boss: {
    bpm: 144,
    ch: 'Dm Bb C A Dm Bb Gm A',
    lead: 'brass',
    pad: 1,
    arp: { i: 'stac', p: [0, 1, 2, 3, 0, 1, 2, 3], o: 3 },
    bass: 'rrfrrrfr',
    dr: { k: 'x..x..x.', s: '..x...x.', h: 'xxxxxxxx', t: 'x.......' },
    mel: 'D5 - - - A5 - - - | Bb5 - A5 - G5 - F5 - | E5 - - - G5 - - - | A5 - - - C#5 - E5 - | F5 - E5 D5 A4 - D5 - | F5 - G5 - Bb5 - A5 G5 | Bb5 - A5 - G5 - D5 - | C#5 - E5 - A5 - - .',
  },
  win: {
    bpm: 132,
    once: 1,
    ch: 'D D',
    lead: 'brass',
    pad: 1,
    bass: 'r.......',
    dr: { t: 'x.x.x...x.......' },
    mel: 'D5 F#5 A5 - D6 - - - | - - - - - - . .',
  },
  lose: {
    bpm: 66,
    once: 1,
    ch: 'Am E',
    lead: 'piano',
    pad: 1,
    bass: 'r.......',
    mel: 'A4 - G4 - F4 - E4 - | E4 - - - - - . .',
  },
};

export const BGDEF = {
  night: 'sad',
  village: 'calm',
  camp: 'calm',
  ford: 'tense',
  snow: 'tense',
  desert: 'calm',
  castle: 'tense',
  dawn: 'dawn',
};

export const MUS = (() => {
  let ctx = null;
  let master;
  let rev;
  let noise;
  let cur = null;
  let want = null;
  let file = null;
  let on = true;
  try {
    on = localStorage.getItem('hw_bgm') !== '0';
  } catch {
    on = true;
  }

  const NI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = (n) => {
    const m = /^([A-G])(#|b)?(\d)$/.exec(n);
    return 12 * (+m[3] + 1) + NI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  };
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const QI = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], sus4: [0, 5, 7], dim: [0, 3, 6] };
  const chord = (c, o) => {
    const m = /^([A-G][#b]?)(.*)$/.exec(c);
    const r = midi(m[1] + o);
    return QI[m[2]].map((i) => r + i);
  };

  function prep(sp) {
    if (sp._) return sp._;
    const ch = sp.ch.split(' ');
    const mel = sp.mel.replace(/\|/g, ' ').trim().split(/\s+/);
    return (sp._ = { ch, mel, n: ch.length * 8 });
  }

  function init() {
    if (ctx) return true;
    try {
      ctx = getAudioContext();
      if (!ctx) return false;
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master.connect(comp);
    comp.connect(ctx.destination);
    rev = ctx.createConvolver();
    const L = (ctx.sampleRate * 2.6) | 0;
    const b = ctx.createBuffer(2, L, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 2.6);
    }
    rev.buffer = b;
    const w = ctx.createGain();
    w.gain.value = 0.45;
    rev.connect(w);
    w.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    setInterval(tick, 40);
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      document.hidden ? ctx.suspend() : ctx.resume();
    });
    return true;
  }

  function out(tr, send) {
    const g = ctx.createGain();
    g.connect(tr.dry);
    if (send) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(rev);
    }
    return g;
  }

  function osc(type, f, t, e, dest, det = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = det;
    o.connect(dest);
    o.start(t);
    o.stop(e);
    return o;
  }

  function env(g, t, a, pk, d, rel) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(pk, t + a);
    g.gain.setValueAtTime(pk, Math.max(t + a, t + d));
    g.gain.linearRampToValueAtTime(0, t + d + rel);
  }

  function nz(tr, t, dur, v, ft, ff, send = 0.1) {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = ft;
    f.frequency.value = ff;
    const g = out(tr, send);
    s.connect(f);
    f.connect(g);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  function voice(tr, ins, m, t, d, v = 1) {
    const f = hz(m);
    let g;
    switch (ins) {
      case 'pad': {
        g = out(tr, 0.5);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1300;
        lp.connect(g);
        env(g, t, 0.4, 0.018 * v, d, 0.7);
        osc('sawtooth', f, t, t + d + 0.8, lp, -7);
        osc('sawtooth', f, t, t + d + 0.8, lp, 7);
        break;
      }
      case 'harp': {
        g = out(tr, 0.45);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.075 * v, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
        osc('triangle', f, t, t + 1.35, g);
        const h = ctx.createGain();
        h.gain.value = 0.25;
        h.connect(g);
        osc('sine', f * 2, t, t + 1.35, h);
        break;
      }
      case 'piano': {
        g = out(tr, 0.4);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.14 * v, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.045 * v, t + 0.4);
        g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.6, d) + 1.2);
        const e = t + Math.max(0.6, d) + 1.25;
        osc('triangle', f, t, e, g);
        const h = ctx.createGain();
        h.gain.value = 0.35;
        h.connect(g);
        osc('sine', f * 2, t, e, h);
        break;
      }
      case 'flute': {
        g = out(tr, 0.4);
        env(g, t, 0.06, 0.075 * v, d * 0.92, 0.18);
        const o = osc('sine', f, t, t + d + 0.25, g);
        const o2 = ctx.createGain();
        o2.gain.value = 0.18;
        o2.connect(g);
        osc('triangle', f, t, t + d + 0.25, o2);
        if (d > 0.3) {
          const l = ctx.createOscillator();
          const lg = ctx.createGain();
          l.frequency.value = 5.2;
          lg.gain.setValueAtTime(0, t);
          lg.gain.linearRampToValueAtTime(f * 0.007, t + 0.35);
          l.connect(lg);
          lg.connect(o.frequency);
          l.start(t);
          l.stop(t + d + 0.25);
        }
        break;
      }
      case 'brass':
      case 'horn': {
        g = out(tr, 0.3);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        const hi = ins === 'brass' ? 2600 : 1300;
        const lo = ins === 'brass' ? 1500 : 800;
        lp.frequency.setValueAtTime(500, t);
        lp.frequency.linearRampToValueAtTime(hi, t + 0.06);
        lp.frequency.linearRampToValueAtTime(lo, t + 0.3);
        lp.connect(g);
        env(g, t, 0.035, (ins === 'brass' ? 0.05 : 0.065) * v, d * 0.9, 0.12);
        osc('sawtooth', f, t, t + d + 0.2, lp, -5);
        osc('sawtooth', f, t, t + d + 0.2, lp, 5);
        break;
      }
      case 'stac': {
        g = out(tr, 0.25);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1700;
        lp.connect(g);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.04 * v, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc('sawtooth', f, t, t + 0.25, lp);
        break;
      }
      case 'bass': {
        g = out(tr, 0.05);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.16 * v, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.05 * v, t + d);
        g.gain.linearRampToValueAtTime(0, t + d + 0.06);
        osc('triangle', f, t, t + d + 0.1, g);
        const s = ctx.createGain();
        s.gain.value = 0.6;
        s.connect(g);
        osc('sine', f / 2, t, t + d + 0.1, s);
        break;
      }
    }
  }

  function drum(tr, k, t) {
    if (k === 'k') {
      const g = out(tr, 0.05);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      o.connect(g);
      g.gain.setValueAtTime(0.42, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.start(t);
      o.stop(t + 0.32);
    } else if (k === 's') {
      nz(tr, t, 0.15, 0.13, 'highpass', 1300, 0.15);
      const g = out(tr, 0.1);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc('triangle', 190, t, t + 0.1, g);
    } else if (k === 'h') {
      nz(tr, t, 0.04, 0.035, 'highpass', 7500, 0);
    } else if (k === 't') {
      const g = out(tr, 0.3);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(100, t);
      o.frequency.exponentialRampToValueAtTime(80, t + 0.4);
      o.connect(g);
      g.gain.setValueAtTime(0.32, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
      o.start(t);
      o.stop(t + 1.2);
      nz(tr, t, 0.18, 0.06, 'lowpass', 500, 0.2);
    }
  }

  function step(tr) {
    const sp = tr.sp;
    const P = prep(sp);
    const s = tr.step % P.n;
    const bar = (s / 8) | 0;
    const i = s % 8;
    const t = tr.t;
    const sd = 60 / sp.bpm / 2;
    const c = P.ch[bar];
    if (sp.pad && i === 0) chord(c, 4).forEach((m) => voice(tr, 'pad', m, t, sd * 8 * 0.98, sp.pad));
    if (sp.arp) {
      const ix = sp.arp.p[i];
      if (ix != null) {
        const ct = chord(c, sp.arp.o);
        const m = ct[ix % ct.length] + 12 * Math.floor(ix / ct.length);
        voice(tr, sp.arp.i, m, t, sd * 1.5, 0.8);
      }
    }
    if (sp.bass) {
      const b = sp.bass[i];
      const r = chord(c, 2)[0];
      if (b && b !== '.') voice(tr, 'bass', b === 'f' ? r + 7 : b === 'o' ? r + 12 : r, t, sd * 0.9);
    }
    const tk = P.mel[s];
    if (tk && tk !== '-' && tk !== '.') {
      let n = 1;
      while (P.mel[s + n] === '-') n++;
      voice(tr, sp.lead, midi(tk), t, sd * n);
    }
    if (sp.dr) {
      for (const k in sp.dr) {
        const p = sp.dr[k];
        if (p[s % p.length] === 'x') drum(tr, k, t);
      }
    }
  }

  function tick() {
    if (!cur || !cur.sp) return;
    const sd = 60 / cur.sp.bpm / 2;
    while (cur && cur.t < ctx.currentTime + 0.3) {
      step(cur);
      cur.t += sd;
      cur.step++;
      if (cur.sp.once && cur.step >= prep(cur.sp).n) {
        cur = null;
      }
    }
  }

  function fadeOut(tr, s = 0.35) {
    if (!tr) return;
    const g = tr.dry;
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.setTargetAtTime(0, ctx.currentTime, s);
    setTimeout(() => g.disconnect(), 4000);
  }

  function stopFile() {
    if (file) {
      const a = file;
      let v = a.volume;
      const iv = setInterval(() => {
        v -= 0.08;
        if (v <= 0) {
          a.pause();
          clearInterval(iv);
        } else a.volume = v;
      }, 50);
      file = null;
    }
  }

  function play(name) {
    want = name;
    if (!on || !name) return;
    if (!init()) return;
    if (ctx.state === 'suspended') ctx.resume();
    if (cur && cur.name === name && !cur.sp.once) return;
    if (file && file._n === name) return;
    fadeOut(cur);
    cur = null;
    stopFile();
    if (BGM_FILE[name]) {
      const a = new Audio(BGM_FILE[name]);
      a.loop = !TRACKS[name] || !TRACKS[name].once;
      a.volume = 0.6;
      a._n = name;
      a.play().catch(() => {});
      file = a;
      return;
    }
    const sp = TRACKS[name];
    if (!sp) return;
    const dry = ctx.createGain();
    dry.connect(master);
    dry.gain.setValueAtTime(0, ctx.currentTime);
    dry.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.5);
    cur = { name, sp, step: 0, t: ctx.currentTime + 0.08, dry };
  }

  function stop() {
    want = null;
    if (ctx) fadeOut(cur);
    cur = null;
    stopFile();
  }

  function toggle() {
    on = !on;
    try {
      localStorage.setItem('hw_bgm', on ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (on) {
      const w = want;
      want = null;
      play(w);
    } else {
      const w = want;
      stop();
      want = w;
    }
    return on;
  }

  return {
    play,
    stop,
    toggle,
    get on() {
      return on;
    },
    get name() {
      return cur && cur.name;
    },
  };
})();

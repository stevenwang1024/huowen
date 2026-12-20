export const TS = 48;
export const SC = 2;
export const X = 99;

export const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export const TER0 = {
  '.': { n: '平原', avo: 0, def: 0 },
  F: { n: '森林', avo: 20, def: 1 },
  M: { n: '山地', avo: 30, def: 2 },
  W: { n: '河流', avo: 0, def: 0 },
  B: { n: '桥梁', avo: 0, def: 0 },
  '#': { n: '城墙', avo: 0, def: 0 },
  T: { n: '要塞', avo: 20, def: 2, heal: 0.2 },
  G: { n: '王座', avo: 15, def: 1, heal: 0.1 },
  S: { n: '石地', avo: 0, def: 0 },
  V: { n: '村庄', avo: 10, def: 0, heal: 0.1 },
  R: { n: '废墟', avo: 5, def: 0 },
  C: { n: '宝箱', avo: 0, def: 0 },
  c: { n: '空宝箱', avo: 0, def: 0 },
  D: { n: '沙地', avo: 5, def: 0 },
  P: { n: '石柱', avo: 20, def: 1 },
};

export const COST = {
  inf: { '.': 1, F: 2, M: 3, W: X, B: 1, '#': X, T: 1, G: 1, S: 1, V: 1, R: 1, C: 1, c: 1, D: 2, P: 2 },
  arm: { '.': 1, F: 2, M: X, W: X, B: 1, '#': X, T: 1, G: 1, S: 1, V: 1, R: 1, C: 1, c: 1, D: 3, P: 2 },
  cav: { '.': 1, F: 3, M: X, W: X, B: 1, '#': X, T: 1, G: 1, S: 1, V: 1, R: 2, C: 1, c: 1, D: 3, P: 3 },
  fly: { '.': 1, F: 1, M: 1, W: 1, B: 1, '#': X, T: 1, G: 1, S: 1, V: 1, R: 1, C: 1, c: 1, D: 1, P: 1 },
};

/* Visual themes: crisp Three Houses-inspired daylight palette, aerial perspective fog, weather */
export const THEME = {
  grass: {
    base: '#8fad5c',
    hue: 80,
    sat: 35,
    lit: 42,
    leaf: [0x2e6430, 0x568d3e],
    fog: 0xb6d3e6,
    fogNear: 34,
    fogFar: 86,
    sunColor: 0xfff5e0,
    sunIntensity: 2.65,
    hemiSky: 0xebf6ff,
    hemiGround: 0x627348,
    rimColor: 0xaad4ff,
    out: 0x4c623d,
    skirt: 0x6b5a42,
    sky: 'linear-gradient(#7ab2de,#cbe4f2 58%,#e8e4ce)',
    weather: 'leaves',
    names: {},
  },
  ford: {
    base: '#8ca05a',
    hue: 74,
    sat: 30,
    lit: 40,
    leaf: [0x366034, 0x5c8242],
    fog: 0xc2cfd9,
    fogNear: 32,
    fogFar: 82,
    sunColor: 0xffe4be,
    sunIntensity: 2.55,
    hemiSky: 0xe3eef8,
    hemiGround: 0x61604a,
    rimColor: 0xffc082,
    out: 0x495642,
    skirt: 0x685946,
    sky: 'linear-gradient(#6e96bc,#c5d6e2 56%,#e6d4b8)',
    weather: 'embers',
    names: {},
  },
  snow: {
    base: '#dde6ec',
    hue: 205,
    sat: 18,
    lit: 82,
    leaf: [0x234c3e, 0xe2eef6],
    fog: 0xc8dceb,
    fogNear: 30,
    fogFar: 78,
    sunColor: 0xf4f9ff,
    sunIntensity: 2.45,
    hemiSky: 0xeaf4ff,
    hemiGround: 0x74889c,
    rimColor: 0xbce2ff,
    out: 0xb8c8d4,
    skirt: 0x7d8d9a,
    sky: 'linear-gradient(#7ca6c9,#cfe3f2 58%,#e7eff5)',
    weather: 'snow',
    names: { '.': '雪原', F: '冷杉雪林', M: '凛脊岩峰' },
  },
  desert: {
    base: '#d9bc82',
    hue: 38,
    sat: 45,
    lit: 66,
    leaf: [0x517830, 0x82a346],
    fog: 0xe3cea2,
    fogNear: 32,
    fogFar: 82,
    sunColor: 0xffebd0,
    sunIntensity: 2.75,
    hemiSky: 0xfff6e2,
    hemiGround: 0x9c7b4f,
    rimColor: 0xffd28e,
    out: 0xc9a86d,
    skirt: 0x8f6f44,
    sky: 'linear-gradient(#8bb5d6,#ebd8b0 60%,#dfc58f)',
    weather: 'sand',
    names: { '.': '赤沙荒地', F: '绿洲树林', W: '绿洲泉水', S: '古穹地砖' },
  },
  castle: {
    base: '#8a9a5e',
    hue: 85,
    sat: 26,
    lit: 40,
    leaf: [0x335a34, 0x517840],
    fog: 0x62506d,
    fogNear: 30,
    fogFar: 78,
    sunColor: 0xffd5b0,
    sunIntensity: 2.35,
    hemiSky: 0xc4b0d6,
    hemiGround: 0x584a4c,
    rimColor: 0xff9a6c,
    out: 0x423846,
    skirt: 0x5c4c44,
    sky: 'linear-gradient(#4c395c,#a37b78 60%,#7a6162)',
    weather: 'embers',
    names: { S: '白曜石板', W: '御苑水池', T: '王城箭塔' },
  },
};

export const DIFF = {
  easy: {
    n: '简单',
    d: '敌人略弱、命中降低，时之沙 10 次',
    ehp: 0.82,
    eatk: -2,
    espd: -1,
    edef: -1,
    ehit: -10,
    pulse: 10,
    xp: 1.4,
    gr: 10,
    vul: 4,
    guard: 1,
    rf: 0.5,
  },
  normal: {
    n: '普通',
    d: '标准 1.0× 数值无暗削，时之沙 6 次',
    ehp: 1.0,
    eatk: 0,
    espd: 0,
    edef: 0,
    ehit: 0,
    pulse: 6,
    xp: 1.15,
    gr: 5,
    vul: 3,
    guard: 0,
    rf: 1,
  },
  hard: {
    n: '困难',
    d: '硬核战棋强化敌军，时之沙 3 次',
    ehp: 1.12,
    eatk: 1,
    espd: 1,
    edef: 1,
    ehit: 5,
    pulse: 3,
    xp: 1.0,
    gr: 0,
    vul: 2,
    guard: 0,
    rf: 1,
  },
};

export const GAME_MODES = {
  classic: {
    n: '经典模式',
    d: '队友阵亡后永久退场（经典火纹规则）',
  },
  casual: {
    n: '轻松模式',
    d: '队友阵亡后于下一章重新归队',
  },
};

export const MAX_TRAIN_PER_CH = 3;

export const SK = ['hp', 'str', 'mag', 'dex', 'spd', 'lck', 'def', 'res'];
export const SN = {
  hp: 'HP',
  str: '力量',
  mag: '魔力',
  dex: '技巧',
  spd: '速度',
  lck: '幸运',
  def: '防守',
  res: '魔防',
  mov: '移动',
};

export const TEAM = {
  p: { c: '#3d6fc2', hex: 0x3d6fc2, bg: ['#dfe8f3', '#9fb4d4'] },
  e: { c: '#c2443a', hex: 0xc2443a, bg: ['#f1dcd4', '#c79a90'] },
};

export const SKIN = [
  { n: '原色' },
  { n: '异色·霞', h: 60 },
  { n: '异色·苍', h: 150 },
  { n: '异色·翠', h: -90 },
  { n: '暗夜', dark: 1 },
  { n: '白银', silver: 1 },
];

/* 3D Visible Armor Tiers & Unlockable Cosmetic Skins */
export const OUTFITS = {
  trainee: {
    id: 'trainee',
    n: '见习轻甲',
    tier: 'Lv1 默认',
    desc: '轻便机动战甲与短披风，适合见习阶段行军作战',
    unlockType: 'free',
    cost: 0,
    badge: '默认',
    palette: null, // uses unit's natural look
  },
  promoted: {
    id: 'promoted',
    n: '晋升重甲披风',
    tier: 'Lv10 / 转职解锁',
    desc: '镀金肩甲、纹章胸甲与曳地长披风，彰显高阶骑士威仪',
    unlockType: 'promoted',
    cost: 0,
    badge: '晋升',
    palette: { trim: '#e6be58', capeScale: 1.35, pauldronScale: 1.28, crown: true },
  },
  frostcrow_royal: {
    id: 'frostcrow_royal',
    n: '霜鸦礼装',
    tier: '王室礼服皮肤',
    desc: '银白霜纹礼甲与冰蓝天鹅绒斗篷，霜鸦骑团正统仪仗',
    unlockType: 'shop',
    cost: 280,
    badge: '礼装',
    palette: {
      armor: '#e6edf6',
      accent: '#2c548a',
      cape: '#1f4273',
      trim: '#d9e6f7',
      metalness: 0.62,
      roughness: 0.28,
      capeScale: 1.32,
      pauldronScale: 1.2,
    },
  },
  winter_cloak: {
    id: 'winter_cloak',
    n: '寒冬斗篷',
    tier: '外传 / 商队皮肤',
    desc: '北境厚毛领霜狼斗篷与玄铁护臂，抵御凛冬风雪',
    unlockType: 'shop',
    cost: 260,
    badge: '北境',
    palette: {
      armor: '#4a5568',
      accent: '#2c3440',
      cape: '#3b4a5e',
      trim: '#dce6f0',
      furTrim: '#e8eef5',
      metalness: 0.45,
      roughness: 0.48,
      capeScale: 1.4,
      pauldronScale: 1.15,
    },
  },
  obsidian_oath: {
    id: 'obsidian_oath',
    n: '誓约玄甲',
    tier: '秘宝 / 商队皮肤',
    desc: '曜石黑曜重甲缀以赤金铭文与猩红战袍，气场慑人',
    unlockType: 'shop',
    cost: 340,
    badge: '玄甲',
    palette: {
      armor: '#252630',
      accent: '#8a232b',
      cape: '#6e1922',
      trim: '#e4b74f',
      metalness: 0.78,
      roughness: 0.24,
      capeScale: 1.38,
      pauldronScale: 1.32,
      glowTrim: '#f0a840',
    },
  },
};

export const OUTFIT_ORDER = ['trainee', 'promoted', 'frostcrow_royal', 'winter_cloak', 'obsidian_oath'];

export const BOOK_COST = 200;
export const TRAIN_COST = 120;
export const WUP_COST = [150, 250, 400];
export const WUP_ORE = [1, 2, 3];
export const SEAL_COST = 300;
export const PROM_LV = 10;

export const GAME_TITLE = '残冬之剑';
export const GAME_SUBTITLE = '瓦 尔 德 兰 · 霜 鸦 骑 团';

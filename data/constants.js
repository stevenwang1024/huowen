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
  D: { n: '沙地', avo: 5, def: 0 },
  P: { n: '石柱', avo: 20, def: 1 },
};

export const COST = {
  inf: { '.': 1, F: 2, M: 3, W: X, B: 1, '#': X, T: 1, G: 1, S: 1, V: 1, D: 2, P: 2 },
  arm: { '.': 1, F: 2, M: X, W: X, B: 1, '#': X, T: 1, G: 1, S: 1, V: 1, D: 3, P: 2 },
  cav: { '.': 1, F: 3, M: X, W: X, B: 1, '#': X, T: 1, G: 1, S: 1, V: 1, D: 3, P: 3 },
  fly: { '.': 1, F: 1, M: 1, W: 1, B: 1, '#': X, T: 1, G: 1, S: 1, V: 1, D: 1, P: 1 },
};

/* Visual themes: procedural palette, 3D atmospheric lighting, weather, terrain renames */
export const THEME = {
  grass: {
    base: '#8fad5c',
    hue: 80,
    sat: 35,
    lit: 42,
    leaf: [0x2f5a2c, 0x4c7c38],
    fog: 0x3b4d3e,
    fogNear: 28,
    fogFar: 68,
    sunColor: 0xfff0d4,
    sunIntensity: 2.2,
    hemiSky: 0xdceeff,
    hemiGround: 0x4a5d38,
    rimColor: 0x9ec5ff,
    out: 0x35462c,
    skirt: 0x5c4d35,
    sky: 'linear-gradient(#9ec3e2,#e6dfc6 68%,#c8c19e)',
    weather: 'leaves',
    names: {},
  },
  ford: {
    base: '#8ca05a',
    hue: 74,
    sat: 30,
    lit: 40,
    leaf: [0x335430, 0x4d6e3a],
    fog: 0x353c3d,
    fogNear: 26,
    fogFar: 64,
    sunColor: 0xffd7a8,
    sunIntensity: 2.0,
    hemiSky: 0xcfdbe6,
    hemiGround: 0x484b3b,
    rimColor: 0xffa66b,
    out: 0x313b2d,
    skirt: 0x544838,
    sky: 'linear-gradient(#7d94a8,#d8c8ae 68%,#b5a88e)',
    weather: 'embers',
    names: {},
  },
  snow: {
    base: '#dde6ec',
    hue: 205,
    sat: 18,
    lit: 82,
    leaf: [0x244236, 0xd8e6ee],
    fog: 0x8ea2b5,
    fogNear: 24,
    fogFar: 62,
    sunColor: 0xeaf4ff,
    sunIntensity: 1.9,
    hemiSky: 0xdcebf7,
    hemiGround: 0x586878,
    rimColor: 0xaad8ff,
    out: 0xa3b3c0,
    skirt: 0x6f7c87,
    sky: 'linear-gradient(#8ca5bc,#dde7ef 68%,#c5d1db)',
    weather: 'snow',
    names: { '.': '雪原', F: '冷杉雪林', M: '凛脊雪峰' },
  },
  desert: {
    base: '#d9bc82',
    hue: 38,
    sat: 45,
    lit: 66,
    leaf: [0x516e2d, 0x7b9442],
    fog: 0x9c8258,
    fogNear: 26,
    fogFar: 64,
    sunColor: 0xffe4b0,
    sunIntensity: 2.4,
    hemiSky: 0xfff0d4,
    hemiGround: 0x85663e,
    rimColor: 0xffc87a,
    out: 0xb6955d,
    skirt: 0x7d6039,
    sky: 'linear-gradient(#d8b882,#f2e3be 68%,#d4bd87)',
    weather: 'sand',
    names: { '.': '赤沙荒地', F: '绿洲树林', W: '绿洲泉水', S: '古穹地砖' },
  },
  castle: {
    base: '#8a9a5e',
    hue: 85,
    sat: 26,
    lit: 40,
    leaf: [0x2d4a2b, 0x456936],
    fog: 0x2c2230,
    fogNear: 24,
    fogFar: 60,
    sunColor: 0xffc59e,
    sunIntensity: 1.95,
    hemiSky: 0x9682a8,
    hemiGround: 0x3b3136,
    rimColor: 0xff7b54,
    out: 0x2b262c,
    skirt: 0x453b36,
    sky: 'linear-gradient(#3e2e45,#8f6f6d 65%,#604c4e)',
    weather: 'embers',
    names: { S: '白曜石板', W: '御苑水池', T: '王城箭塔' },
  },
};

export const DIFF = {
  easy: {
    n: '简单',
    d: '敌人更弱、命中更低，时之沙 10 次',
    ehp: 0.78,
    eatk: -2,
    espd: -1,
    edef: -1,
    ehit: -10,
    pulse: 10,
    xp: 1.5,
    gr: 10,
    vul: 5,
    guard: 1,
    rf: 0.5,
  },
  normal: {
    n: '普通',
    d: '适度挑战，时之沙 6 次',
    ehp: 0.9,
    eatk: -1,
    espd: 0,
    edef: 0,
    ehit: -5,
    pulse: 6,
    xp: 1.2,
    gr: 5,
    vul: 3,
    guard: 0,
    rf: 1,
  },
  hard: {
    n: '困难',
    d: '经典硬核战棋难度，时之沙 3 次',
    ehp: 1.08,
    eatk: 1,
    espd: 1,
    edef: 1,
    ehit: 0,
    pulse: 3,
    xp: 1,
    gr: 0,
    vul: 2,
    guard: 0,
    rf: 1,
  },
};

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

export const BOOK_COST = 200;
export const TRAIN_COST = 120;
export const WUP_COST = [150, 250, 400];
export const PROM_LV = 10;

export const GAME_TITLE = '黯冠挽歌';
export const GAME_SUBTITLE = '霜 鸦 旧 誓';

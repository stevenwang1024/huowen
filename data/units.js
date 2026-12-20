/* Player roster with Western-fantasy epic names + canonical unitId for 3D GLB & portraits */
export const PL = [
  {
    unitId: 'serena',
    name: '塞蕾娜',
    cls: 'lord',
    lv: 3,
    s: [22, 7, 2, 8, 9, 7, 5, 4],
    mov: 5,
    wps: ['iron_sword', 'rapier'],
    lord: 1,
    gr: [70, 45, 20, 55, 55, 50, 30, 30],
    look: { hair: '#ead7a4', eye: '#3f7fbf', armor: '#ebe5d4', style: 1, acc: 'circlet' },
    quote: '我……还不能倒在这里……誓约尚未完成……',
  },
  {
    unitId: 'gareth',
    name: '加雷斯',
    cls: 'fighter',
    lv: 3,
    s: [28, 9, 0, 5, 6, 3, 5, 1],
    mov: 5,
    wps: ['iron_axe', 'hand_axe'],
    gr: [85, 55, 5, 40, 35, 25, 30, 10],
    look: { hair: '#8a3b20', eye: '#6b4a2a', armor: '#8a6a43', style: 3, acc: 'band' },
    quote: '抱歉了，团长……我先退一步。',
  },
  {
    unitId: 'duran',
    name: '杜兰',
    cls: 'cav',
    lv: 4,
    s: [24, 8, 1, 6, 6, 4, 7, 2],
    mov: 7,
    wps: ['iron_lance', 'javelin'],
    gr: [75, 45, 5, 45, 40, 30, 35, 15],
    look: { hair: '#2b2b38', eye: '#4a6b3a', armor: '#9aa3ad', style: 0 },
    quote: '霜鸦的旧誓……难道要止步于此了吗。',
  },
  {
    unitId: 'fiona',
    name: '菲奥娜',
    cls: 'peg',
    lv: 3,
    s: [19, 6, 3, 7, 11, 6, 4, 7],
    mov: 7,
    wps: ['iron_lance'],
    gr: [55, 40, 25, 50, 65, 45, 20, 45],
    look: { hair: '#e0915e', eye: '#4f8a3a', armor: '#dde2ea', style: 2 },
    quote: '凛脊的苍穹……好远啊……',
  },
  {
    unitId: 'leon',
    name: '里昂',
    cls: 'archer',
    lv: 2,
    s: [20, 6, 1, 8, 6, 4, 4, 1],
    mov: 5,
    wps: ['iron_bow'],
    gr: [65, 45, 10, 60, 40, 35, 25, 15],
    look: { hair: '#3d5a3f', eye: '#8a6a2a', armor: '#5d7a4a', style: 0, acc: 'band' },
    quote: '可恶……箭袋还没射空呢。',
  },
  {
    unitId: 'julian',
    name: '尤利安',
    cls: 'mage',
    lv: 2,
    s: [18, 1, 8, 6, 6, 3, 2, 6],
    mov: 5,
    wps: ['fire', 'thunder'],
    gr: [50, 10, 60, 45, 45, 30, 15, 45],
    look: { hair: '#3b3f72', eye: '#8a4ab0', armor: '#4b3f72', style: 1 },
    quote: '按推演……我不该在这里退场的……',
  },
  {
    unitId: 'cecilia',
    name: '塞西莉亚',
    cls: 'priest',
    lv: 1,
    s: [17, 1, 6, 5, 5, 8, 1, 8],
    mov: 5,
    wps: ['heal', 'light'],
    gr: [50, 5, 55, 40, 40, 60, 15, 55],
    look: { hair: '#f4f0e6', eye: '#b07a3a', armor: '#f4f0e6', style: 1, acc: 'hood' },
    quote: '初晓之光啊……请庇佑大家……',
  },
];

/* Enemy templates: base level, stats, weapons, per-level growth (%) */
export const ET = {
  fighter: {
    unitId: 'bandit',
    n: '匪徒',
    lv: 3,
    s: [26, 8, 0, 4, 4, 0, 3, 0],
    w: ['iron_axe'],
    mov: 5,
    g: [80, 50, 0, 30, 30, 10, 25, 5],
    look: { hair: '#3a2a1a', eye: '#333', armor: '#7a4a34', style: 3, acc: 'band' },
  },
  soldier: {
    unitId: 'soldier',
    n: '枪兵',
    lv: 3,
    s: [22, 7, 0, 5, 4, 1, 5, 1],
    w: ['iron_lance'],
    mov: 5,
    g: [70, 40, 0, 40, 30, 15, 40, 10],
    look: { hair: '#4a3a2a', eye: '#333', armor: '#704038', style: 0, acc: 'helm' },
  },
  merc: {
    unitId: 'merc',
    n: '佣兵',
    lv: 4,
    s: [24, 7, 0, 7, 7, 2, 5, 1],
    w: ['steel_sword'],
    mov: 5,
    g: [70, 40, 0, 50, 50, 20, 30, 15],
    look: { hair: '#6a4a2a', eye: '#333', armor: '#6a3a34', style: 3 },
  },
  archer: {
    unitId: 'earcher',
    n: '弓兵',
    lv: 3,
    s: [20, 6, 0, 6, 5, 1, 3, 1],
    w: ['iron_bow'],
    mov: 5,
    g: [60, 40, 0, 50, 40, 15, 25, 15],
    look: { hair: '#5a3a2a', eye: '#333', armor: '#6a4a34', style: 0 },
  },
  mage: {
    unitId: 'emage',
    n: '魔导士',
    lv: 3,
    s: [18, 0, 7, 5, 5, 1, 2, 5],
    w: ['fire'],
    mov: 5,
    g: [50, 0, 50, 40, 40, 15, 15, 40],
    look: { hair: '#5a2a4a', eye: '#a33', armor: '#4a2a3a', style: 1 },
  },
  wyvern: {
    unitId: 'wyvern',
    n: '飞龙骑士',
    lv: 5,
    s: [28, 9, 0, 6, 5, 1, 8, 1],
    w: ['iron_axe'],
    mov: 7,
    g: [75, 50, 0, 35, 30, 10, 45, 5],
    look: { hair: '#2a2a2a', eye: '#a33', armor: '#4a4a3a', style: 3, acc: 'helm' },
  },
  armor: {
    unitId: 'armor',
    n: '重甲骑士',
    lv: 4,
    s: [30, 9, 0, 4, 2, 0, 11, 1],
    w: ['iron_lance'],
    mov: 4,
    g: [80, 45, 0, 30, 15, 5, 55, 10],
    look: { hair: '#555', eye: '#555', armor: '#5a4a48', style: 0, acc: 'helm' },
  },
};

/* Backward-compatible legacy asset key maps (preserves existing assets/img/p_*.webp) */
export const PN = {
  塞蕾娜: 'eileen',
  加雷斯: 'cassius',
  杜兰: 'gerard',
  菲奥娜: 'sera',
  里昂: 'vic',
  尤利安: 'oscar',
  塞西莉亚: 'lise',
};

export const CN = {
  count: 'vestal',
  armor: 'armor',
  fighter: 'bandit',
  soldier: 'soldier',
  merc: 'merc',
  archer: 'earcher',
  mage: 'emage',
  wyvern: 'wyvern',
};

export const NPC = {
  巴尔德温: 'raymond',
  伊索尔德: 'morgan',
  格伦瓦尔德: 'vestal',
  巴尔克: 'bandit',
  雷文: 'sieg',
  扎哈德: 'hed',
  芙蕾雅: 'sephia',
};

/* Canonical new IDs for portrait expression files and 3D GLB drop-in models */
export const CANON_ID = {
  塞蕾娜: 'serena',
  加雷斯: 'gareth',
  杜兰: 'duran',
  菲奥娜: 'fiona',
  里昂: 'leon',
  尤利安: 'julian',
  塞西莉亚: 'cecilia',
  巴尔德温: 'baldwin',
  伊索尔德: 'isolde',
  格伦瓦尔德: 'grunwald',
  巴尔克: 'balke',
  雷文: 'raven',
  扎哈德: 'zahad',
  芙蕾雅: 'freya',
};

export const artOf = (u) => (u.team === 'p' ? PN[u.name] : CN[u.cls]);
export const canonIdOf = (nameOrUnit) => {
  if (!nameOrUnit) return null;
  if (typeof nameOrUnit === 'string') {
    const clean = nameOrUnit.split(' ').pop();
    return CANON_ID[clean] || CANON_ID[nameOrUnit] || PN[clean] || NPC[clean] || null;
  }
  const clean = nameOrUnit.name.split(' ').pop();
  return nameOrUnit.unitId || CANON_ID[clean] || nameOrUnit.part || artOf(nameOrUnit);
};

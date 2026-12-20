export const WT = {
  sword: ['剑', '#4f7ab8'],
  lance: ['枪', '#3f8a6a'],
  axe: ['斧', '#a8553a'],
  bow: ['弓', '#7a8a3a'],
  anima: ['理', '#c0622f'],
  light: ['光', '#c9a33a'],
  staff: ['杖', '#7a6ab8'],
};

export const WC = {
  sword: '150,200,255',
  lance: '140,230,190',
  axe: '255,170,90',
  bow: '230,240,170',
  anima: '255,140,60',
  light: '255,230,140',
  staff: '140,240,160',
};

export const WP = {
  iron_sword: { n: '铁剑', t: 'sword', mt: 5, hit: 90, crit: 0, r: [1, 1] },
  rapier: { n: '誓约细剑', t: 'sword', mt: 7, hit: 95, crit: 10, r: [1, 1], eff: ['cav', 'arm'] },
  steel_sword: { n: '钢剑', t: 'sword', mt: 8, hit: 75, crit: 0, r: [1, 1] },
  iron_lance: { n: '铁枪', t: 'lance', mt: 6, hit: 85, crit: 0, r: [1, 1] },
  javelin: { n: '标枪', t: 'lance', mt: 5, hit: 70, crit: 0, r: [1, 2] },
  heavy_spear: { n: '重枪', t: 'lance', mt: 6, hit: 70, crit: 0, r: [1, 1], eff: ['arm'] },
  steel_lance: { n: '钢枪', t: 'lance', mt: 9, hit: 70, crit: 0, r: [1, 1] },
  hammer: { n: '破甲锤', t: 'axe', mt: 6, hit: 60, crit: 0, r: [1, 1], eff: ['arm'] },
  silver_sword: { n: '银剑', t: 'sword', mt: 11, hit: 80, crit: 0, r: [1, 1] },
  silver_axe: { n: '银斧', t: 'axe', mt: 13, hit: 65, crit: 0, r: [1, 1] },
  silver_bow: { n: '银弓', t: 'bow', mt: 10, hit: 75, crit: 0, r: [2, 2], eff: ['fly'] },
  elfire: { n: '烈焰', t: 'anima', mt: 9, hit: 85, crit: 5, r: [1, 2], mag: 1 },
  shine: { n: '初晓圣耀', t: 'light', mt: 8, hit: 90, crit: 10, r: [1, 2], mag: 1 },
  silver_lance: { n: '银枪', t: 'lance', mt: 12, hit: 75, crit: 5, r: [1, 1] },
  iron_axe: { n: '铁斧', t: 'axe', mt: 8, hit: 75, crit: 0, r: [1, 1] },
  hand_axe: { n: '手斧', t: 'axe', mt: 6, hit: 65, crit: 0, r: [1, 2] },
  iron_bow: { n: '铁弓', t: 'bow', mt: 6, hit: 85, crit: 0, r: [2, 2], eff: ['fly'] },
  fire: { n: '火焰', t: 'anima', mt: 5, hit: 90, crit: 0, r: [1, 2], mag: 1 },
  thunder: { n: '雷霆', t: 'anima', mt: 7, hit: 80, crit: 5, r: [1, 2], mag: 1 },
  light: { n: '圣光', t: 'light', mt: 4, hit: 95, crit: 5, r: [1, 2], mag: 1 },
  heal: { n: '回复杖', t: 'staff', heal: 10, r: [1, 1] },
};
for (const k in WP) WP[k].id = k;

export const EXTRA_W = {
  加雷斯: [1, 'hammer'],
  杜兰: [1, 'heavy_spear'],
};

export const PROMW = {
  塞蕾娜: 'silver_sword',
  加雷斯: 'silver_axe',
  杜兰: 'silver_lance',
  菲奥娜: 'silver_lance',
  里昂: 'silver_bow',
  尤利安: 'elfire',
  塞西莉亚: 'shine',
  雷文: 'silver_sword',
};

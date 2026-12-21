export const CLS = {
  lord: { n: '见习骑士', mt: 'inf' },
  fighter: { n: '斗士', mt: 'inf' },
  cav: { n: '枪骑兵', mt: 'cav' },
  peg: { n: '天马骑士', mt: 'fly' },
  archer: { n: '弓兵', mt: 'inf' },
  mage: { n: '魔导士', mt: 'inf' },
  priest: { n: '修道士', mt: 'inf' },
  merc: { n: '佣兵', mt: 'inf' },
  soldier: { n: '枪兵', mt: 'inf' },
  wyvern: { n: '飞龙骑士', mt: 'fly' },
  armor: { n: '重甲骑士', mt: 'arm' },
  count: { n: '重甲将军', mt: 'arm' },
  convoy: { n: '押运队长', mt: 'cav' },
  crystal: { n: '记忆水晶', mt: 'arm' },
};

export const PCLS = {
  lord: { n: '见习骑士', mt: 'inf', d: '均衡的剑士' },
  blade: { n: '剑圣', mt: 'inf', mods: { spd: 2, dex: 1, def: -1 }, sk: 'keen', d: '速度、技巧提升，自带「锐眼」' },
  guardk: { n: '守护骑士', mt: 'inf', mods: { def: 2, res: 1, spd: -1 }, add: ['iron_lance'], d: '防御提升，可用枪' },
  fighter: { n: '斗士', mt: 'inf', d: '力量型斧兵' },
  berserk: { n: '狂战士', mt: 'inf', mods: { str: 3, def: -2 }, sk: 'keen', d: '力量大增，自带「锐眼」' },
  warrior: { n: '战士', mt: 'inf', mods: { hp: 3, dex: 1 }, add: ['iron_bow'], d: '体力提升，可用弓' },
  cav: { n: '枪骑兵', mt: 'cav', d: '机动力强' },
  paladin: { n: '圣骑士', mt: 'cav', mods: { def: 1, res: 2 }, add: ['iron_sword'], d: '魔防提升，可用剑' },
  horsearch: { n: '弓骑兵', mt: 'cav', mods: { dex: 2, str: -1 }, add: ['iron_bow'], d: '可用弓远程攻击' },
  peg: { n: '天马骑士', mt: 'fly', d: '飞行，无视地形' },
  falcon: { n: '霜翼骑士', mt: 'fly', mods: { str: 2, spd: 1 }, add: ['iron_sword'], d: '攻击提升，可用剑' },
  pegsis: { n: '天马修女', mt: 'fly', mods: { mag: 3, res: 2, str: -2 }, add: ['heal'], d: '可使用回复杖' },
  archer: { n: '弓兵', mt: 'inf', d: '远程射击' },
  sniper: { n: '狙击手', mt: 'inf', mods: { dex: 3, str: 1, spd: -1 }, sk: 'aim', d: '技巧大增，自带「精准」' },
  hunter: { n: '猎人', mt: 'inf', mods: { spd: 2, mov: 1 }, add: ['hand_axe'], d: '移动 +1，可用手斧' },
  mage: { n: '魔导士', mt: 'inf', d: '理魔法攻击' },
  sage: { n: '贤者', mt: 'inf', mods: { mag: 2, res: 1 }, add: ['heal'], d: '魔力提升，可使用回复杖' },
  spellblade: { n: '魔剑士', mt: 'inf', mods: { str: 3, def: 2, mag: -1 }, add: ['iron_sword'], d: '可用剑近战' },
  priest: { n: '修道士', mt: 'inf', d: '治疗与光魔法' },
  bishop: { n: '主教', mt: 'inf', mods: { mag: 2, res: 2 }, d: '魔力、魔防提升' },
  valkyrie: { n: '战斗修女', mt: 'inf', mods: { str: 3, spd: 2, def: 1 }, add: ['iron_lance'], d: '可用枪近战' },
  merc: { n: '佣兵', mt: 'inf', d: '高技速均衡剑士' },
  wyvern: { n: '飞龙骑士', mt: 'fly', d: '沙海空骑，高攻高防' },
};

for (const k in PCLS) {
  if (!CLS[k]) CLS[k] = { n: PCLS[k].n, mt: PCLS[k].mt };
}

Object.entries({
  lord: '霜鸦领主',
  blade: '剑皇',
  guardk: '圣盾骑士',
  fighter: '豪斗士',
  berserk: '修罗',
  warrior: '勇将',
  cav: '圣枪骑士',
  paladin: '圣骑士长',
  horsearch: '游侠骑士',
  peg: '天空骑士',
  falcon: '苍穹骑士',
  pegsis: '圣翼修女',
  archer: '神射手',
  sniper: '鹰眼',
  hunter: '游侠',
  mage: '大魔导士',
  sage: '大贤者',
  spellblade: '魔剑圣',
  priest: '司祭',
  bishop: '大主教',
  valkyrie: '女武神',
  merc: '勇者',
  wyvern: '飞龙统帅',
}).forEach(([k, v]) => {
  PCLS[k].pn = v;
});

export const PROMB = {
  塞蕾娜: { hp: 4, str: 2, dex: 2, spd: 2, lck: 1, def: 2, res: 2 },
  加雷斯: { hp: 5, str: 3, dex: 1, spd: 1, def: 2, res: 1 },
  杜兰: { hp: 4, str: 2, dex: 2, spd: 1, def: 3, res: 2 },
  菲奥娜: { hp: 3, str: 2, dex: 2, spd: 2, def: 2, res: 3 },
  里昂: { hp: 4, str: 2, dex: 3, spd: 2, def: 2, res: 1 },
  尤利安: { hp: 3, mag: 3, dex: 2, spd: 2, def: 1, res: 3 },
  塞西莉亚: { hp: 3, mag: 3, dex: 1, spd: 2, lck: 1, def: 1, res: 3 },
  雷文: { hp: 4, str: 2, dex: 3, spd: 3, lck: 1, def: 2, res: 1 },
  扎哈德: { hp: 5, str: 3, dex: 2, spd: 2, def: 3, res: 1 },
};

export const COPT = {
  塞蕾娜: ['lord', 'blade', 'guardk'],
  加雷斯: ['fighter', 'berserk', 'warrior'],
  杜兰: ['cav', 'paladin', 'horsearch'],
  菲奥娜: ['peg', 'falcon', 'pegsis'],
  里昂: ['archer', 'sniper', 'hunter'],
  尤利安: ['mage', 'sage', 'spellblade'],
  塞西莉亚: ['priest', 'bishop', 'valkyrie'],
  雷文: ['merc', 'blade', 'warrior'],
  扎哈德: ['wyvern', 'warrior', 'berserk'],
};

export const SKILLS = {
  keen: { n: '锐眼', d: '必杀 +15', u: '适合技巧高的剑士、弓手，打出三倍伤害' },
  aim: { n: '精准', d: '命中 +15', u: '对付回避高的剑士、在森林里的敌人' },
  wind: { n: '疾风', d: '回避 +15', u: '适合速度高的单位，站前排闪避' },
  might: { n: '怪力', d: '造成伤害 +3', u: '人人适用；追击时每下都 +3' },
  guard: { n: '坚盾', d: '受到伤害 -3', u: '给前排重甲、坦克，或防御低的法师保命' },
  swift: { n: '神速', d: '速度比对手高 3 即可追击', u: '原本要高 4，让中速单位也能打两下' },
  regen: { n: '再生', d: '回合开始回复 20% HP', u: '适合常驻前线的单位，减轻治疗压力' },
  drain: { n: '吸星', d: '造成伤害的一半回复自身', u: '适合输出高的主力，边打边回血' },
  light: { n: '轻身', d: '移动 +1', u: '适合步兵、重甲，或负责占领的主角' },
  lucky: { n: '天运', d: '不会被必杀', u: '对付 Boss 和必杀高的敌人，防止秒杀' },
};

export const SIG = {
  塞蕾娜: { n: '霜鸦誓斩', k: 'falcon', d: '三连斩' },
  加雷斯: { n: '裂地重劈', k: 'smash', d: '跃起重劈' },
  杜兰: { n: '疾风贯刺', k: 'charge', d: '残影冲锋' },
  菲奥娜: { n: '天穹俯冲', k: 'dive', d: '俯冲突刺' },
  里昂: { n: '流星箭雨', k: 'rain', d: '箭雨' },
  尤利安: { n: '星陨爆炎', k: 'meteor', d: '陨石火球', need: 'anima' },
  塞西莉亚: { n: '初晓审判', k: 'judge', d: '多重光柱', need: 'light' },
  雷文: { n: '霜月孤斩', k: 'falcon', d: '极速三连斩' },
  扎哈德: { n: '沙暴裂空', k: 'dive', d: '飞龙俯冲突袭' },
};

export const BOSS_PASSIVES = {
  armor_wall: { n: '重甲壁垒', d: '受到重甲特攻倍率由 3× 压低至 1.5×' },
  sky_shield: { n: '苍穹护盾', d: '免疫弓箭飞行特攻，受到物理伤害 -2' },
  soul_ward: { n: '蚀魂结界', d: '受到魔法伤害减半且免疫必杀（击碎记忆水晶可层层削弱）' },
  cold_edge: { n: '寒刃架势', d: '必杀 +15，回避 +10' },
  eclipse_awake: { n: '蚀日觉醒', d: '第二阶段暴走：全属性解放，施放远程蚀焰陨星' },
};

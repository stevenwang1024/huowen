/* Act II: Chapters 5–8 (Snow Pass, Defense of Frost-Ridge, Night Ambush & Trial, Sunken Oasis Dome)
 *   ch5: Snow canyon + flanking wyverns + Freya confrontation
 *   ch6: 10-turn twin-wall defense + Talk-recruit Raven (`flags.recruitedRaven`) + CG3 Isolde/Julian reveal
 *   ch7: Night camp ambush + pre-battle `{choice}` on trusting Julian (`flags.trustedJulian`) + Duran confession
 *   ch8: Sunken Desert Dome + 3 chests + Talk-recruit Zahad (`flags.recruitedZahad`) + Saint Seal sacrifice truth
 */
const E = (c, x, y, lv, o = {}) => ({ c, x, y, lv, ...o });

export const ACT2_CHAPTERS = [
  /* ==================== 第 5 章《凛脊风雪》（雪山峡谷）22×15 ==================== */
  {
    id: 'ch5',
    n: '第五章',
    t: '凛脊风雪',
    region: '雪山峡谷',
    theme: 'snow',
    img: 'map_ch2',
    cols: 22,
    rows: 15,
    plv: 5,
    win: { t: 'rout' },
    map: [
      'MMMMM....T...M...MMMMM', // y=0 (T at 9,0)
      'MMM..FF..S..MM..C..MMM', // y=1 (C at 16,1)
      'MM..F...SSS..M..F...MM', // y=2
      'M......SS.SS.......F.M', // y=3
      'M..MM..S...S..MM.....M', // y=4
      '...M...S.T.S...M..FF..', // y=5 (T at 9,5)
      '..FF...S...S.....F....', // y=6
      '....M..SS.SS..M.......', // y=7
      '..C.M...SSS...M..FF...', // y=8 (C at 2,8)
      '....FF...S...FF.......', // y=9
      'M........S........M..M', // y=10
      'MM..F...SSS...F..MM..M', // y=11
      'MM......SSS.......MMMM', // y=12
      'MMM....SSSSS.....MMMMM', // y=13
      'MMMM...SSSSS....MMMMMM', // y=14
    ],
    ps: [
      [8, 13],
      [9, 13],
      [10, 13],
      [7, 13],
      [11, 13],
      [8, 14],
      [9, 14],
      [10, 14],
      [7, 14],
    ],
    en: [
      E('wyvern', 9, 0, 9, {
        name: '雪峰龙骑长 沃尔夫',
        boss: 1,
        ai: 'hold',
        chargeTurn: 6,
        vul: 1,
        eq: ['might'],
        w: ['battle_axe', 'hand_axe'],
        s: [37, 13, 0, 9, 8, 4, 12, 3],
      }),
      E('wyvern', 2, 4, 7, { ai: 'guard', groupId: 'west_air' }),
      E('wyvern', 19, 4, 7, { ai: 'guard', groupId: 'east_air' }),
      E('archer', 7, 5, 6, { ai: 'guard', groupId: 'mid' }),
      E('soldier', 9, 5, 7, { groupId: 'mid' }),
      E('mage', 11, 5, 7, { ai: 'guard', groupId: 'mid' }),
      E('healer', 10, 3, 6, { name: '黯冠牧师', ai: 'healer' }),
      E('merc', 8, 8, 6, { groupId: 'front' }),
      E('fighter', 10, 8, 6, { groupId: 'front' }),
      E('raider', 16, 4, 6, { name: '雪谷劫贼', ai: 'raider' }),
      E('armor', 9, 2, 7, { ai: 'hold', groupId: 'top' }),
      E('archer', 12, 2, 7, { ai: 'guard', groupId: 'top' }),
    ],
    rf: [
      [4, [E('wyvern', 1, 7, 7, { groupId: 'rf4' }), E('wyvern', 20, 7, 7, { groupId: 'rf4' })]],
    ],
    chests: {
      '2,8': {
        label: '凛脊冻库·西',
        reward: { pts: 200, weapon: 'hunter_bow', book: 'keen' },
      },
      '16,1': {
        label: '凛脊冻库·东',
        reward: { pts: 220, weapon: 'battle_axe', book: 'swift' },
      },
    },
    versusTalk: [
      {
        pair: ['菲奥娜', '沃尔夫'],
        lines: [
          ['菲奥娜', '黯冠的飞龙竟敢盘踞凛脊峡谷！我姐姐的巡逻哨呢？', 'angry'],
          ['雪峰龙骑长 沃尔夫', '哈哈，早被我们压回关墙里了！一只迷路的小天马，也想飞过这座雪峰？', 'normal'],
        ],
      },
    ],
    intro: [
      ['菲奥娜', '凛脊峡谷两侧峭壁潜伏着飞龙奇袭队！请让里昂紧跟中路掩护制空，夺下峡谷宝箱并肃清拦截的黯冠先遣军。', 'normal'],
    ],
    bossTalk: ['雪山将是霜鸦骑团的冰棺！全翼俯冲！'],
    bossDie: '雷文大人……已经抵达关下了……',
    outro: [
      ['菲奥娜', '前方就是凛脊关的雪墙了……姐姐，我们回来了。', 'sad'],
    ],
  },

  /* ==================== 第 6 章《寒刃守关》（凛脊关）22×15 ==================== */
  {
    id: 'ch6',
    n: '第六章',
    t: '寒刃守关',
    region: '凛脊关',
    theme: 'snow',
    img: 'map_ch2',
    cols: 22,
    rows: 15,
    plv: 6,
    win: { t: 'survive', n: 10 },
    map: [
      'MMMMMMMMM...MMMMMMMMMM', // y=0
      'MMFF.....S.....FFMMMMM', // y=1
      'MF.....F.S..F...C...MM', // y=2 (C at 16,2)
      'M..###########.......M', // y=3
      'M..#SSSSSSSSS#..FF....', // y=4
      'M..#SS#####SS#........', // y=5
      'M..#SS#STS#SS.....F...', // y=6 (T at 8,6; east gate open at x=13)
      'M..#SS#SSS#SS#........', // y=7
      'M..#SS##.##SS#..FF....', // y=8 (south inner gate)
      'M..#SSSSSSSSS#........', // y=9
      'M..#####.#####.......M', // y=10 (south outer gate at x=8)
      'MF.....F.S....F.....MM', // y=11
      'MMFF.....S.....FFMMMMM', // y=12
      'MMMMM....S......MMMMMM', // y=13
      'MMMMMMMM...MMMMMMMMMMM', // y=14
    ],
    ps: [
      [8, 6],
      [7, 6],
      [9, 6],
      [11, 6],
      [8, 8],
      [5, 6],
      [6, 9],
      [10, 9],
      [8, 7],
    ],
    en: [
      E('merc', 17, 6, 10, {
        unitId: 'raven',
        name: '寒刃 雷文',
        part: 'sieg',
        boss: 1,
        ai: 'guard',
        chargeTurn: 4,
        vul: 2,
        eq: ['keen'],
        bossPassives: ['cold_edge'],
        w: ['steel_sword', 'silver_sword'],
        s: [36, 13, 1, 14, 13, 6, 9, 4],
      }),
      E('healer', 18, 6, 7, { name: '黯冠牧师', ai: 'healer' }),
      E('merc', 16, 5, 7, { groupId: 'east' }),
      E('soldier', 16, 7, 7, { groupId: 'east' }),
      E('archer', 18, 4, 7, { ai: 'guard', groupId: 'east' }),
      E('soldier', 9, 1, 7, { groupId: 'north' }),
      E('fighter', 10, 1, 7, { groupId: 'north' }),
      E('fighter', 8, 12, 7, { groupId: 'south' }),
      E('mage', 10, 12, 7, { ai: 'guard', groupId: 'south' }),
      E('wyvern', 19, 9, 8, { ai: 'guard', groupId: 'flank' }),
    ],
    rf: [
      [3, [E('soldier', 19, 5, 7, { groupId: 'rf3' }), E('fighter', 19, 7, 7, { groupId: 'rf3' })]],
      [5, [E('merc', 9, 0, 8, { groupId: 'rf5' }), E('archer', 10, 0, 7, { groupId: 'rf5' }), E('wyvern', 20, 3, 8)]],
      [7, [E('fighter', 8, 14, 8, { groupId: 'rf7' }), E('mage', 9, 14, 8, { groupId: 'rf7' }), E('armor', 19, 6, 8)]],
      [9, [E('merc', 20, 6, 8), E('wyvern', 20, 10, 8)]],
    ],
    chests: {
      '16,2': {
        label: '关外军械箱',
        reward: { pts: 240, weapon: 'silver_sword', book: 'swift' },
      },
    },
    talks: [
      {
        from: ['塞蕾娜', '菲奥娜'],
        target: '寒刃 雷文',
        recruit: true,
        flag: 'recruitedRaven',
        lines: [
          ['塞蕾娜', '寒刃雷文！我读过《冬歌镇封锁令》——你的剑法是当年冬歌外围守备军的制式！你根本不是替伊索尔德卖命的！', 'angry'],
          ['寒刃 雷文', '……啧。小姑娘，你知道得太多了。', 'surprised'],
          ['菲奥娜', '别再替毁灭北境的魔女当刀了！若你也在找十二年前下令屠镇的元凶，那就站到我们这边！', 'angry'],
          ['寒刃 雷文', '……老国王死了，格伦瓦尔德死了，可当年在议会里分掉冬歌银矿的那帮老狗还活得好好的。', 'sad'],
          ['寒刃 雷文', '行吧。这单买卖我毁约了——霜鸦的小团长，你的剑要是真敢劈向那座腐朽王座，老子就替你开路！', 'happy'],
          ['塞蕾娜', '一言为定！欢迎加入霜鸦骑团，雷文！', 'happy'],
        ],
      },
    ],
    versusTalk: [
      {
        pair: ['菲奥娜', '雷文'],
        lines: [
          ['菲奥娜', '站住，雇佣兵！想踏过凛脊双墙，先问过我的长枪！', 'angry'],
          ['寒刃 雷文', '芙蕾雅大公的妹妹么……收手吧小姑娘，我没兴趣对真正守关的人拔剑。', 'normal'],
        ],
      },
      {
        pair: ['塞蕾娜', '雷文'],
        lines: [
          ['寒刃 雷文', '巴尔德温的女儿……你手里拿着的，可是当年签署封锁令之人的剑。', 'sad'],
          ['塞蕾娜', '正因如此，我更要亲手讨还这笔债——不是替王冠，而是替冬歌镇！', 'angry'],
        ],
      },
    ],
    intro: [
      ['杜兰', '经典双层雪墙守城战！东、北、南三路均有增援，务必坚守 10 回合！塞蕾娜或菲奥娜靠近「寒刃 雷文」可进行战场「说得」招降。', 'normal'],
    ],
    bossTalk: ['十个回合？暴雪吞掉这座关墙，可不需要那么久。'],
    bossDie: '啧……是我小看你们了……冬歌的账，看来没机会算清了……',
    outro: [
      ['塞蕾娜', '凛脊关守住了——等等，雪幕之外，那是谁的身影？！', 'surprised'],
    ],
  },

  /* ==================== 第 7 章《裂痕与审判》（霜鸦夜营）20×14 ==================== */
  {
    id: 'ch7',
    n: '第七章',
    t: '裂痕与审判',
    region: '霜鸦夜营',
    theme: 'castle',
    img: 'map_ch4',
    cols: 20,
    rows: 14,
    plv: 7,
    win: { t: 'rout' },
    map: [
      '###SSSS######SSSS###', // y=0
      '#SSSSSS#....#SSSSSS#', // y=1
      '#SSPPSS##SS##SSPPSS#', // y=2
      '#SSSSSS..SS..SSSSSS#', // y=3
      '##S##SS..PP..SS##S##', // y=4
      '....SSS......SSS....', // y=5
      '..F.SS..SSSS..SS.F..', // y=6
      '....SS..STTS..SS....', // y=7 (Camp HQ at 9,7 & 10,7)
      '..F.SS..SSSS..SS.F..', // y=8
      '....SSS......SSS....', // y=9
      '##S##SS..PP..SS##S##', // y=10
      '#SSSSSS..SS..SSSSSS#', // y=11
      '#CSPPSS##SS##SSPPCS#', // y=12 (C at 1,12 and 17,12)
      '###SSSS######SSSS###', // y=13
    ],
    ps: [
      [9, 7],
      [10, 7],
      [8, 7],
      [11, 7],
      [9, 6],
      [10, 6],
      [9, 8],
      [10, 8],
      [8, 6],
    ],
    en: [
      E('merc', 9, 2, 11, {
        name: '暗杀团首领 鸦影',
        boss: 1,
        ai: 'charge',
        vul: 2,
        eq: ['keen', 'wind'],
        w: ['silver_sword'],
        s: [36, 13, 0, 14, 14, 7, 8, 5],
      }),
      E('merc', 3, 2, 8, { groupId: 'nw' }),
      E('archer', 5, 3, 8, { groupId: 'nw' }),
      E('mage', 15, 2, 8, { groupId: 'ne' }),
      E('merc', 16, 3, 8, { groupId: 'ne' }),
      E('fighter', 3, 11, 8, { groupId: 'sw' }),
      E('archer', 5, 10, 8, { groupId: 'sw' }),
      E('mage', 15, 11, 8, { groupId: 'se' }),
      E('merc', 14, 10, 8, { groupId: 'se' }),
      E('healer', 10, 1, 8, { name: '夜影司祭', ai: 'healer' }),
      E('raider', 2, 5, 8, { name: '夜袭盗贼', ai: 'raider' }),
      E('raider', 17, 5, 8, { name: '夜袭盗贼', ai: 'raider' }),
    ],
    rf: [
      [3, [E('merc', 9, 12, 8, { groupId: 'rf3' }), E('mage', 10, 12, 8, { groupId: 'rf3' })]],
    ],
    chests: {
      '1,12': {
        label: '营地密藏·西',
        reward: { pts: 240, weapon: 'arcane_staff', book: 'lucky' },
      },
      '17,12': {
        label: '营地密藏·东',
        reward: { pts: 240, weapon: 'heavy_spear', book: 'drain' },
      },
    },
    versusTalk: [
      {
        pair: ['尤利安', '鸦影'],
        lines: [
          ['暗杀团首领 鸦影', '伊索尔德大人吩咐过——若叛徒尤利安站在霜鸦那边，便先取他首级！', 'angry'],
          ['尤利安', '告诉导师，我已经做出了选择。这次我不会再逃了！', 'angry'],
        ],
      },
      {
        pair: ['加雷斯', '鸦影'],
        lines: [
          ['加雷斯', '趁夜摸进老子营地的鼠辈，正好拿你们来出出心头这口恶气！', 'angry'],
          ['暗杀团首领 鸦影', '蠢笨的斧手，你的破绽比夜空还宽！', 'normal'],
        ],
      },
    ],
    intro: [
      ['塞蕾娜', '暗杀团从四面潜入了营地！室内狭路骑兵受限，立刻依托中央双要塞稳住阵线，全歼夜袭敌军！', 'angry'],
    ],
    bossTalk: ['内讧的残部，正好一网打尽！'],
    bossDie: '你们的裂痕……才刚刚开始……',
    outro: [
      ['杜兰', '夜袭平息了……小姐，请让老朽在篝火前，把十二年前那件事全部说完吧。', 'sad'],
    ],
  },

  /* ==================== 第 8 章《沉沙古穹》（沉沙荒漠）22×16 ==================== */
  {
    id: 'ch8',
    n: '第八章',
    t: '沉沙古穹',
    region: '沉沙荒漠',
    theme: 'desert',
    img: 'map_ch3',
    cols: 22,
    rows: 16,
    plv: 8,
    win: { t: 'seize' },
    map: [
      'DDDDPPD###SGS###DPDDDD', // y=0 (G at 12,0)
      'DDDDDDD#SSSSSSS#DDDDDD', // y=1
      'DPD..DD#CPSSSPC#DD..PD', // y=2 (C at 8,2 and 14,2)
      'DDD.WW.##SSSSS##.DD.DD', // y=3
      'DD..WW..D..S..D...P.DD', // y=4
      'DDD.T..DDP.S.PDD..T.DD', // y=5 (T at 4,5 and 18,5)
      'DPDDDDDDDD.S.DDDDDD.DD', // y=6
      'DDD.FF.DDP.S.PDD.FF.DD', // y=7
      'DD..FF.DDD...DDD.F..DD', // y=8
      'DDDD...DPDDDDDPD..C.DD', // y=9 (C at 18,9)
      'DPDDDDDDDD...DDDDDDDDD', // y=10
      'DDD.WW..DD...DD..FF.DD', // y=11
      '....WW..D.....D.......', // y=12
      '..T....DPDDDDDPD...T..', // y=13
      '......DDDDDDDDDDD.....', // y=14
      '.....DDDDDDDDDDDDD....', // y=15
    ],
    ps: [
      [1, 13],
      [2, 13],
      [3, 13],
      [1, 14],
      [2, 14],
      [3, 14],
      [4, 14],
      [4, 13],
      [5, 14],
    ],
    en: [
      E('wyvern', 12, 0, 12, {
        unitId: 'zahad',
        name: '沙海龙将 扎哈德',
        part: 'hed',
        boss: 1,
        ai: 'hold',
        chargeTurn: 7,
        vul: 2,
        eq: ['might'],
        bossPassives: ['sky_shield'],
        w: ['battle_axe', 'hand_axe'],
        s: [42, 15, 1, 11, 10, 5, 14, 5],
      }),
      E('armor', 12, 3, 9, { ai: 'hold', vul: 1, eq: ['guard'], groupId: 'temple' }),
      E('healer', 11, 1, 9, { name: '沙海司祭', ai: 'healer' }),
      E('mage', 9, 1, 9, { ai: 'guard', groupId: 'temple' }),
      E('mage', 14, 1, 9, { ai: 'guard', groupId: 'temple' }),
      E('wyvern', 18, 2, 9, { ai: 'guard', groupId: 'sky' }),
      E('wyvern', 5, 2, 9, { ai: 'guard', groupId: 'sky' }),
      E('archer', 17, 5, 9, { ai: 'guard', groupId: 'east' }),
      E('merc', 15, 7, 9, { groupId: 'east' }),
      E('raider', 17, 11, 9, { name: '沙海盗墓贼', ai: 'raider' }),
      E('soldier', 9, 6, 9, { groupId: 'mid' }),
      E('archer', 11, 6, 9, { ai: 'guard', groupId: 'mid' }),
      E('fighter', 8, 9, 9, { groupId: 'front' }),
      E('soldier', 12, 9, 9, { groupId: 'front' }),
    ],
    chests: {
      '8,2': {
        label: '古穹秘室·西',
        reward: { pts: 260, weapon: 'elfire', book: 'drain' },
      },
      '14,2': {
        label: '古穹秘室·东',
        reward: { pts: 260, weapon: 'silver_bow', book: 'wind' },
      },
      '18,9': {
        label: '流沙遗匣',
        reward: { pts: 220, weapon: 'silver_axe', vul: 2 },
      },
    },
    talks: [
      {
        from: ['塞蕾娜'],
        target: '沙海龙将 扎哈德',
        recruit: true,
        flag: 'recruitedZahad',
        lines: [
          ['塞蕾娜', '扎哈德将军，请收下这卷《绿洲自治契约》！这是我与凛脊芙蕾雅大公联署的誓书——绿洲水源本就属于沉沙部族，不该靠毁灭北境换取！', 'angry'],
          ['沙海龙将 扎哈德', '……哦？王室的子孙，居然肯亲手签字把吞了三十年的水源吐出来？', 'surprised'],
          ['塞蕾娜', '我不再代表瓦尔德兰的旧王室。我只代表霜鸦骑团起誓——若王城不再是枷锁，沙海便不再需要借魔女的火求生！', 'normal'],
          ['沙海龙将 扎哈德', '哈哈哈！好一个敢斩断自己血统的丫头！比那帮只会画大饼的王都老爷痛快多了！', 'happy'],
          ['沙海龙将 扎哈德', '好！这卷契约我收下了！沙海飞龙就此停战——从现在起，我扎哈德替你撞开白曜王城的城门！', 'happy'],
        ],
      },
    ],
    versusTalk: [
      {
        pair: ['里昂', '扎哈德'],
        lines: [
          ['里昂', '糟了！他座下飞龙的「苍穹护盾」挡住了长弓的特效！', 'surprised'],
          ['沙海龙将 扎哈德', '想拿木箭射落沙海的巨翼？用魔法或者真本事来说话吧！', 'happy'],
        ],
      },
      {
        pair: ['菲奥娜', '扎哈德'],
        lines: [
          ['菲奥娜', '凛脊天马绝不输给沙海的烈风！', 'angry'],
          ['沙海龙将 扎哈德', '北境的小白马，敢单枪匹马飞进我的空域，有种！', 'happy'],
        ],
      },
    ],
    intro: [
      ['尤利安', '沙地会大幅拖慢步骑移动，请善用石道与绿洲推进，并抢在盗墓贼前开启 3 只宝箱。塞蕾娜若能携《绿洲自治契约》靠近「扎哈德」，可劝降招揽这位沙海龙将！', 'normal'],
    ],
    bossTalk: ['为了沉沙部族的水源，哪怕背上助纣为虐的骂名，我也绝不退让！'],
    bossDie: '沙海的孩子们……对不住……没能守住绿洲……',
    outro: [
      ['塞蕾娜', '古穹密道的石门开了……壁画上刻着的，究竟是怎样的秘密？', 'surprised'],
    ],
  },
];

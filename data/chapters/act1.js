/* Act I: Chapters 0–4 (Prologue through The Ford of Broken Tides)
 * Progressive Fire Emblem recruitment arc:
 *   ch0: Serena, Duran, Gareth (3 units)
 *   ch1: Leon starts as green ally defending north village (Talk to recruit)
 *   ch2: Julian & Cecilia start as green allies on SE bridge (Talk to recruit both)
 *   ch3: High-pressure 8-turn Convoy Captain pursuit to save Lina (`flags.savedLina`)
 *   ch4: Act I Climax vs Grunwald (`armor_wall`); Fiona arrives Turn 2 from west bank!
 */
const E = (c, x, y, lv, o = {}) => ({ c, x, y, lv, ...o });

export const ACT1_CHAPTERS = [
  /* ==================== 序章《断旗之夜》（白榆林道）20×14 ==================== */
  {
    id: 'ch0',
    n: '序章',
    t: '断旗之夜',
    region: '白榆林道',
    theme: 'grass',
    img: 'map_ch0',
    cols: 20,
    rows: 14,
    plv: 0,
    win: { t: 'rout' },
    map: [
      'MMMMFF...FF....FMMMM', // y=0
      'MMFF..V...FF....FMMM', // y=1 (V at 6,1)
      'MF.........FFF...MMM', // y=2
      'F..FF.......FF....MM', // y=3
      '....F..FF.........FM', // y=4
      '..FF....F...T..V...M', // y=5 (V at 15,5; T at 12,5)
      '.......FF..........F', // y=6
      '.FF.........FF....FF', // y=7
      '..F...F..T.....FF...', // y=8 (T at 9,8)
      '.....FF.........F...', // y=9
      'FF.........FF.......', // y=10
      'F...FF.........FF...', // y=11
      '.....F....FF......FF', // y=12
      'M..FF....F....FFF..M', // y=13
    ],
    ps: [
      [3, 11],
      [4, 12],
      [2, 12],
      [5, 11],
      [2, 13],
      [3, 13],
      [4, 11],
      [5, 12],
      [6, 11],
    ],
    en: [
      E('fighter', 7, 9, 1, { groupId: 'g1' }),
      E('archer', 8, 8, 1, { ai: 'guard', groupId: 'g1' }),
      E('soldier', 5, 7, 1, { ai: 'guard', groupId: 'g1' }),
      E('fighter', 11, 8, 2, { ai: 'guard', groupId: 'g2' }),
      E('fighter', 13, 6, 2, { ai: 'guard', groupId: 'g2' }),
      E('raider', 16, 2, 2, { name: '纵火盗贼', ai: 'raider' }),
      E('soldier', 8, 3, 2, { ai: 'guard', groupId: 'g3' }),
      E('fighter', 12, 5, 4, {
        unitId: 'balke',
        name: '匪首 巴尔克',
        boss: 1,
        ai: 'hold',
        chargeTurn: 4,
        vul: 1,
        eq: ['might'],
        w: ['iron_axe', 'hand_axe'],
        s: [29, 9, 0, 5, 5, 1, 5, 0],
      }),
    ],
    villages: {
      '6,1': {
        reward: { pts: 150, book: 'aim', vul: 2 },
        lines: [
          ['流民老者', '霜鸦的旗帜……三年了，竟然还有人举着这面断旗来救我们！', 'happy'],
          ['塞蕾娜', '快进地窖避难。只要我还握着剑，这林道里的匪徒就别想点着一把火。', 'normal'],
        ],
      },
      '15,5': {
        reward: { pts: 130, weapon: 'steel_sword' },
        lines: [
          ['铁匠遗孀', '这柄钢剑是我亡夫当年替旧军打的。拿去吧，姑娘——替那些被押走的孩子们讨个说法。', 'sad'],
          ['杜兰', '夫人放心，我们一定查清是谁在背后收购活人。', 'normal'],
        ],
      },
    },
    versusTalk: [
      {
        pair: ['塞蕾娜', '巴尔克'],
        lines: [
          ['巴尔克', '哟，银发的小娘们？扛着一面早该烧成灰的破旗，还真当自己是王都老爷了？', 'normal'],
          ['塞蕾娜', '以流民的性命换钱——你不配谈论任何旗帜。拔斧吧！', 'angry'],
        ],
      },
    ],
    intro: [
      ['杜兰', '北、东两处流民村都有纵火贼逼近。我们只有三人，务必善用林地回避与剑克斧的优势，护住村落并击破巴尔克。', 'normal'],
    ],
    bossTalk: ['哈！就凭你们三个丧家之犬，也想截老子的「灰税」？'],
    bossDie: '啧……断潮渡那边可不会放过你们……',
    outro: [
      ['加雷斯', '呼——勉强赶上了。巴尔克这厮嘴里提到的「灰税」，到底是什么鬼名堂？', 'angry'],
    ],
  },

  /* ==================== 第 1 章《灰税与孤村》（白榆北境）20×14 ==================== */
  {
    id: 'ch1',
    n: '第一章',
    t: '灰税与孤村',
    region: '白榆北境',
    theme: 'grass',
    img: 'map_ch0',
    cols: 20,
    rows: 14,
    plv: 1,
    win: { t: 'rout' },
    map: [
      'MMM..FF..V....FF.MMM', // y=0 (V at 9,0)
      'MM..F....S.....F..MM', // y=1
      'M..T....SSS.......FM', // y=2 (T at 3,2)
      '...F....S.S...FF...M', // y=3
      '....FF..S....F..T..M', // y=4 (T at 16,4)
      '..V.....S........V..', // y=5 (V at 2,5 and 17,5)
      '.......SSS...FF.....', // y=6
      '.FF.....S.......FF..', // y=7
      '....F...S...T.......', // y=8 (T at 12,8)
      '.......SSS.....F....', // y=9
      '..FF....S...FF......', // y=10
      '........S...........', // y=11
      '.F.....SSS.....F....', // y=12
      'MM....SSSSS.......MM', // y=13
    ],
    ps: [
      [8, 12],
      [9, 12],
      [7, 13],
      [10, 12],
      [8, 13],
      [9, 13],
      [10, 13],
      [6, 13],
      [11, 13],
    ],
    allies: [{ name: '里昂', x: 9, y: 1, lvBoost: 0 }],
    en: [
      E('raider', 1, 2, 3, { name: '纵火盗贼', ai: 'raider' }),
      E('raider', 18, 2, 3, { name: '纵火盗贼', ai: 'raider' }),
      E('fighter', 8, 4, 3, { groupId: 'north' }),
      E('soldier', 10, 4, 3, { groupId: 'north' }),
      E('fighter', 5, 7, 3, { groupId: 'west' }),
      E('archer', 4, 6, 3, { ai: 'guard', groupId: 'west' }),
      E('soldier', 12, 8, 3, { groupId: 'east' }),
      E('fighter', 14, 7, 3, { groupId: 'east' }),
      E('merc', 11, 5, 4, { groupId: 'mid' }),
      E('soldier', 16, 4, 5, {
        name: '征税官 哈根',
        boss: 1,
        ai: 'hold',
        chargeTurn: 5,
        vul: 1,
        w: ['steel_lance', 'javelin'],
        s: [31, 10, 0, 7, 6, 2, 8, 2],
      }),
    ],
    villages: {
      '9,0': {
        reward: { pts: 160, weapon: 'hunter_bow' },
        lines: [
          ['北村长老', '多亏里昂这孩子拼死守在村口，又盼来霜鸦骑团解围！这把猎弓赠予义士。', 'happy'],
          ['里昂', '长老，莉娜被押往西岸的征税队了吗？', 'surprised'],
          ['北村长老', '……往断潮峡道去了。孩子，一定要平安把她带回来啊。', 'sad'],
        ],
      },
      '2,5': {
        reward: { pts: 140, book: 'wind', vul: 2 },
        lines: [
          ['年轻农妇', '他们说只要交不够「灰税」就要拿活人顶账……谢谢你们赶走了这群恶狼！', 'sad'],
        ],
      },
      '17,5': {
        reward: { pts: 150, weapon: 'iron_lance' },
        lines: [
          ['村口铁匠', '那伙征税官烧完村子后，火炭居然发着妖异的苍蓝色——你们千万小心！', 'surprised'],
        ],
      },
    },
    talks: [
      {
        from: ['塞蕾娜', '杜兰'],
        target: '里昂',
        recruit: true,
        lines: [
          ['塞蕾娜', '前面的弓手！孤身挡在村口太危险了，退到我身后！', 'angry'],
          ['里昂', '你是……霜鸦骑团的人？我的妹妹莉娜刚才被征税队绑走了，我不能看着北村再被烧毁！', 'hurt'],
          ['塞蕾娜', '把弓箭借给我，里昂。清完这里的征税兵，我们一起去把莉娜夺回来！', 'normal'],
          ['里昂', '……一言为定！只要能救回莉娜，这条命我交给你指挥！', 'angry'],
        ],
      },
    ],
    versusTalk: [
      {
        pair: ['里昂', '哈根'],
        lines: [
          ['里昂', '征税官！把我妹妹莉娜藏到哪儿去了！', 'angry'],
          ['征税官 哈根', '啧，一个村姑罢了，早就装上押往王都的囚车了！乖乖领死吧！', 'normal'],
        ],
      },
    ],
    intro: [
      ['塞蕾娜', '两翼纵火贼正冲向三座孤村！杜兰走左侧疾驰封路，我与加雷斯北上与孤军苦战的猎手「里昂」汇合并说得他入队！', 'angry'],
    ],
    bossTalk: ['霜鸦余孽也敢妨碍黯冠征税？全员结阵，一个不留！'],
    bossDie: '囚车……早已出发……你们追不上的……',
    outro: [
      ['塞蕾娜', '三座村落保住了。杜兰，马上追踪西岸押运队的去向！', 'normal'],
    ],
  },

  /* ==================== 第 2 章《缄默修道院》（西岸石殿）20×14 ==================== */
  {
    id: 'ch2',
    n: '第二章',
    t: '缄默修道院',
    region: '西岸石殿',
    theme: 'castle',
    img: 'map_ch4',
    cols: 20,
    rows: 14,
    plv: 2,
    win: { t: 'boss' },
    map: [
      '##SSSS###GG###SSSS##', // y=0 (G at 9,0 and 10,0)
      '#SCS.S#SSSSSS#S.SCS#', // y=1 (C at 2,1 and 17,1)
      '#SSSSS#SPSSPS#SSSSS#', // y=2
      '##SS###SSSSSS###SS##', // y=3
      '#SSSSSS..SS..SSSSSS#', // y=4
      '#SP..SS..SS..SS..PS#', // y=5
      '###..##SS..SS##..###', // y=6
      'W....SS..PP..SS....W', // y=7
      'WW...SS......SS...WW', // y=8
      'WWW..BSSSSSSSSB..WWW', // y=9 (SE bridge around x=12..15)
      'WW...SS..FF..SS...WW', // y=10
      'W....SS..FF..SS....W', // y=11
      '.....SSSSSSSSSS.....', // y=12
      'M....SSSSSSSSSS....M', // y=13
    ],
    ps: [
      [5, 12],
      [6, 12],
      [7, 12],
      [8, 12],
      [5, 13],
      [6, 13],
      [7, 13],
      [8, 13],
      [9, 12],
    ],
    allies: [
      { name: '尤利安', x: 14, y: 9, lvBoost: 0 },
      { name: '塞西莉亚', x: 15, y: 10, lvBoost: 0 },
    ],
    en: [
      E('mage', 9, 1, 6, {
        name: '审判司铎 洛萨',
        boss: 1,
        ai: 'hold',
        chargeTurn: 7,
        vul: 1,
        w: ['thunder', 'fire'],
        s: [31, 0, 11, 8, 8, 4, 6, 10],
      }),
      E('healer', 10, 1, 4, { name: '黯冠牧师', ai: 'healer' }),
      E('raider', 4, 4, 4, { name: '盗经贼', ai: 'raider' }),
      E('raider', 15, 4, 4, { name: '盗经贼', ai: 'raider' }),
      E('soldier', 8, 4, 4, { groupId: 'hall' }),
      E('soldier', 11, 4, 4, { groupId: 'hall' }),
      E('mage', 9, 3, 4, { ai: 'guard', groupId: 'hall' }),
      E('archer', 6, 7, 4, { ai: 'guard', groupId: 'west' }),
      E('fighter', 5, 8, 4, { groupId: 'west' }),
      E('merc', 13, 7, 4, { groupId: 'east' }),
      E('soldier', 12, 6, 4, { groupId: 'east' }),
      E('healer', 12, 5, 4, { name: '修院牧师', ai: 'healer' }),
    ],
    chests: {
      '2,1': {
        label: '西侧藏经匣',
        reward: { pts: 180, weapon: 'holy_staff', book: 'regen' },
      },
      '17,1': {
        label: '东侧秘录匣',
        reward: { pts: 180, weapon: 'arcane_staff', book: 'guard' },
      },
    },
    talks: [
      {
        from: ['塞蕾娜', '杜兰', '加雷斯', '里昂'],
        target: '尤利安',
        recruit: true,
        recruitPair: ['尤利安', '塞西莉亚'],
        lines: [
          ['塞蕾娜', '石桥上的学者与修女！退向我方阵线，我们是霜鸦骑团！', 'angry'],
          ['尤利安', '霜鸦的断旗……真是意料之外的援兵。塞西莉亚，这回我们不必死在这里了。', 'surprised'],
          ['塞西莉亚', '初晓之光垂怜……骑士大人，我手中携带着王室修道院封存的「初晓圣印」残片，绝不能落入黯冠之手！', 'sad'],
          ['尤利安', '若你们正要北上调查「蚀魂古焰」，我的雷法与她的愈杖正是你们最缺的助力。', 'normal'],
          ['塞蕾娜', '欢迎并肩作战，尤利安、塞西莉亚！立刻收拢阵线，击溃殿内司铎！', 'happy'],
        ],
      },
      {
        from: ['塞蕾娜', '杜兰', '加雷斯', '里昂'],
        target: '塞西莉亚',
        recruit: true,
        recruitPair: ['尤利安', '塞西莉亚'],
        lines: [
          ['塞西莉亚', '啊……您是霜鸦骑团的塞蕾娜小姐！请救救尤利安先生，他为了护我突围已经耗尽魔力了！', 'surprised'],
          ['尤利安', '别说得我像个累赘，塞西莉亚。霜鸦的小团长，算我们两人入伙——先保住殿内两匣典籍！', 'normal'],
          ['塞蕾娜', '明白！两位请随我阵型推进！', 'happy'],
        ],
      },
    ],
    versusTalk: [
      {
        pair: ['尤利安', '洛萨'],
        lines: [
          ['审判司铎 洛萨', '哼，那不是当年从王都魔导院叛逃的学徒吗？伊索尔德大人正找你呢！', 'angry'],
          ['尤利安', '闭嘴。把你那套亵渎术式带进坟墓里去吧！', 'angry'],
        ],
      },
    ],
    intro: [
      ['杜兰', '尤利安与塞西莉亚正在东南廊桥遭敌围攻，尽快靠近任意一人对话合流！殿内有敌方牧师与盗经贼，切勿让两只藏经宝箱被窃。', 'normal'],
    ],
    bossTalk: ['把「初晓圣印」交出来！旧王朝的残渣休想踏进圣殿半步！'],
    bossDie: '魔导院的叛徒……你逃不掉的……',
    outro: [
      ['塞西莉亚', '圣印残片安然无恙……谢谢各位骑士的搭救。', 'happy'],
    ],
  },

  /* ==================== 第 3 章《薪柴押运线》（断潮峡道）22×14 ==================== */
  {
    id: 'ch3',
    n: '第三章',
    t: '薪柴押运线',
    region: '断潮峡道',
    theme: 'ford',
    img: 'map',
    cols: 22,
    rows: 14,
    plv: 3,
    win: { t: 'rout' },
    convoyLimit: 8,
    map: [
      'MMMMMM..MMM..MMMMMM..M', // y=0
      'MMM..F...M....F..MM...', // y=1
      'MM....F....FF........M', // y=2
      'M..FF....T.....F..T...', // y=3 (T at 9,3 and 18,3)
      '....SSSSSSSSSSSSSSSSSS', // y=4 (Eastward Canyon Road!)
      '...SSSSSSSSSSSSSSSSSSS', // y=5
      '..F..FF....PP....FF...', // y=6
      '.....F.....WW.....F...', // y=7
      '..T.......WWWW...T....', // y=8 (T at 2,8 and 17,8)
      '......FF..WWBWW.......', // y=9
      '.FF........WW.....FF..', // y=10
      '.....F..........F.....', // y=11
      'M.......FF.........F.M', // y=12
      'MMM...............MMMM', // y=13
    ],
    ps: [
      [1, 5],
      [2, 5],
      [1, 4],
      [2, 4],
      [3, 5],
      [3, 4],
      [2, 6],
      [3, 6],
      [4, 5],
    ],
    en: [
      E('convoy', 9, 4, 6, {
        name: '囚车押运队长',
        boss: 1,
        ai: 'escape',
        escortTarget: { x: 21, y: 4 },
        vul: 1,
        w: ['steel_lance', 'javelin'],
        s: [32, 10, 0, 7, 6, 3, 9, 3],
      }),
      E('soldier', 8, 5, 4, { groupId: 'escort' }),
      E('archer', 10, 5, 4, { groupId: 'escort' }),
      E('merc', 11, 4, 5, { groupId: 'escort' }),
      E('healer', 9, 3, 4, { name: '随行牧师', ai: 'healer' }),
      E('fighter', 6, 6, 4, { groupId: 'block1' }),
      E('soldier', 7, 5, 4, { groupId: 'block1' }),
      E('archer', 7, 7, 4, { ai: 'guard', groupId: 'block1' }),
      E('merc', 13, 6, 5, { ai: 'guard', groupId: 'block2' }),
      E('mage', 14, 5, 5, { ai: 'guard', groupId: 'block2' }),
      E('soldier', 16, 4, 5, { ai: 'guard', groupId: 'rear' }),
      E('archer', 17, 5, 5, { ai: 'guard', groupId: 'rear' }),
    ],
    rf: [
      [3, [E('fighter', 18, 3, 5, { groupId: 'rf3' }), E('archer', 17, 8, 5, { groupId: 'rf3' })]],
    ],
    versusTalk: [
      {
        pair: ['里昂', '囚车押运队长'],
        lines: [
          ['里昂', '停下囚车！把莉娜和白榆村的乡亲统统放出来！', 'angry'],
          ['囚车押运队长', '蠢货！这批「薪柴」是日蚀前送往白曜王城的头等货，拦路者格杀勿论！', 'angry'],
        ],
      },
    ],
    intro: [
      ['里昂', '囚车押运队长正沿官道向东疾驰！我们必须在 8 回合内（抵达东端出口前）击破押运队长，否则莉娜将被押入王城！', 'surprised'],
    ],
    bossTalk: ['休想截车！全速向断潮渡撤离！'],
    bossDie: '囚车钥匙……掉了……可恶……',
    outro: [
      ['塞蕾娜', '峡道内的押运兵全部肃清了。立刻检查囚车！', 'normal'],
    ],
  },

  /* ==================== 第 4 章《断潮渡的赎罪者》（断潮渡）22×15 ==================== */
  {
    id: 'ch4',
    n: '第四章',
    t: '断潮渡的赎罪者',
    region: '断潮渡',
    theme: 'ford',
    img: 'map',
    cols: 22,
    rows: 15,
    plv: 4,
    win: { t: 'boss' },
    map: [
      'MMMMFF......FFF#######', // y=0
      'MMMF...FF....FF#SSGSS#', // y=1 (G at 18,1)
      'MM....FFF......#CSCSS#', // y=2 (C at 16,2 and 18,2)
      'M......F.......##SSS##', // y=3
      '....FF..........##S##.', // y=4
      '..F.......T..........F', // y=5 (T at 10,5)
      '.......FF........FF...', // y=6
      'WWWWBWWWWWWWWWWBWWWWWW', // y=7 (Bridges at 4,7 and 15,7)
      '....F.......FF........', // y=8
      '..FF...T.........MM...', // y=9 (T at 7,9)
      '.................MMM.F', // y=10
      'M..........FF....MM...', // y=11
      'MM...FF...........F..F', // y=12
      'M..............FF.....', // y=13
      'M...FF...........FFF..', // y=14
    ],
    ps: [
      [3, 12],
      [4, 11],
      [2, 11],
      [5, 12],
      [2, 13],
      [3, 13],
      [5, 13],
      [4, 12],
      [6, 12],
    ],
    allyRf: [
      [
        2,
        [{ name: '菲奥娜', x: 1, y: 9, lvBoost: 0 }],
        [
          ['菲奥娜', '西岸的战火果然是断潮渡！霜鸦的旗帜还在——请让我从侧翼支援你们！', 'angry'],
          ['塞蕾娜', '天马骑士？！你是凛脊关的——', 'surprised'],
          ['菲奥娜', '我叫菲奥娜！姐姐不肯出兵，但我不能眼睁睁看着北境门户沦陷。从此刻起，我的长枪听您调遣！', 'happy'],
        ],
      ],
    ],
    en: [
      E('armor', 18, 1, 9, {
        unitId: 'grunwald',
        name: '断潮领主 格伦瓦尔德',
        cls: 'count',
        s: [38, 13, 1, 8, 6, 3, 12, 4],
        w: ['steel_lance', 'javelin'],
        ai: 'hold',
        chargeTurn: 4,
        boss: 1,
        vul: 2,
        eq: ['guard'],
        bossPassives: ['armor_wall'],
        look: { hair: '#b9b9b9', eye: '#a83a2a', armor: '#3a3434', style: 0, acc: 'scar' },
      }),
      E('armor', 18, 3, 6, { name: '断潮亲卫', ai: 'hold', chargeTurn: 4, vul: 1, eq: ['guard'], groupId: 'guard' }),
      E('healer', 17, 1, 6, { name: '黯冠牧师', ai: 'healer' }),
      E('merc', 11, 6, 5, { groupId: 'g1' }),
      E('soldier', 15, 6, 5, { groupId: 'g1' }),
      E('archer', 16, 5, 5, { ai: 'guard', groupId: 'g1' }),
      E('fighter', 4, 6, 5, { groupId: 'g2' }),
      E('archer', 7, 5, 5, { ai: 'guard', groupId: 'g2' }),
      E('wyvern', 5, 2, 6, { ai: 'guard', groupId: 'g2' }),
      E('mage', 12, 3, 5, { ai: 'guard', groupId: 'g3' }),
      E('soldier', 15, 8, 5),
      E('fighter', 7, 9, 5),
    ],
    chests: {
      '16,2': {
        label: '堡垒军械箱',
        reward: { pts: 220, weapon: 'silver_lance', book: 'guard' },
      },
      '18,2': {
        label: '领主密匣',
        reward: { pts: 180, weapon: 'steel_sword', vul: 2 },
      },
    },
    versusTalk: [
      {
        pair: ['塞蕾娜', '格伦瓦尔德'],
        lines: [
          ['塞蕾娜', '格伦瓦尔德！三年前打开王城大门、害死我父亲的债，我要亲手讨还！', 'angry'],
          ['格伦瓦尔德', '……你握剑的手势，像极了当年的巴尔德温。', 'sad'],
          ['格伦瓦尔德', '来吧！让我看看你能不能承受这柄剑背后真正的重量！', 'angry'],
        ],
      },
      {
        pair: ['杜兰', '格伦瓦尔德'],
        lines: [
          ['杜兰', '格伦瓦尔德……昔日一同举杯起誓的兄弟，你真要把霜鸦最后的火种也扼死在这里吗？', 'sad'],
          ['格伦瓦尔德', '别装糊涂了，杜兰！十二年前那张羊皮纸上签着谁的名字，你我心里比谁都清楚！', 'hurt'],
        ],
      },
      {
        pair: ['尤利安', '格伦瓦尔德'],
        lines: [
          ['尤利安', '断潮领主……你明知古焰会焚尽一切生灵，为何还要替导师运送薪柴？', 'angry'],
          ['格伦瓦尔德', '魔导院的小子……你见过那座被冰雪埋了十二年的空城吗？不把旧王室的债烧干，那场雪永远不会停！', 'angry'],
        ],
      },
    ],
    intro: [
      ['杜兰', '格伦瓦尔德身怀「重甲壁垒」，且第 4 回合便会携亲卫主动跨河出击！切勿在窄桥扎堆，用尤利安的雷法与重甲特攻合力破盾！', 'normal'],
    ],
    bossTalk: [
      '霜鸦的余烬们……竟真敢踏足我的渡口。',
      '巴尔德温的女儿，让我瞧瞧你是否敢直视父亲留下的遗产！',
    ],
    bossDie: '……好剑法。过来吧，姑娘……有样东西，你必须亲眼看一看……',
    outro: [
      ['塞蕾娜', '格伦瓦尔德倒下了……别放走他的亲卫，我还有话必须当面问他！', 'sad'],
    ],
  },
];

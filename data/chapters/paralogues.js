/* 3 Playable World Map Paralogues (外传 I / II / III) — 20×14 each
 *   gaiden_wintersong: Unlocks after Ch4 — Protect village/gravesite, earn `oath_frostscar`, `winter_cloak`, `flags.gotWintersongBell`
 *   gaiden_mine      : Unlocks after Ch6 / Raven recruited — Raid noble private mine, earn Raven's `frostfang`, `obsidian_oath`
 *   gaiden_archive   : Unlocks after Ch7 trusting Julian — Julian & Serena break through archive specters, earn `eclipse_tome`
 */
const E = (c, x, y, lv, o = {}) => ({ c, x, y, lv, ...o });

export const PARALOGUES = {
  /* ==================== 外传 I《冬歌镇的雪》20×14 ==================== */
  gaiden_wintersong: {
    id: 'gaiden_wintersong',
    isSide: true,
    sideId: 'gaiden_wintersong',
    minJoinCh: 4,
    n: '外传 I',
    t: '冬歌镇的雪',
    region: '冬歌镇废墟',
    theme: 'snow',
    img: 'map_ch2',
    cols: 20,
    rows: 14,
    plv: 5,
    win: { t: 'rout' },
    clearReward: {
      pts: 340,
      ore: 5,
      weapon: 'oath_frostscar',
      weaponTo: '塞蕾娜',
      skin: 'winter_cloak',
      flag: 'gotWintersongBell',
      label: '冬歌银铃 + 誓约剑·霜痕 + 皮肤「寒冬斗篷」+ 强化矿石 ×5',
    },
    map: [
      'MMMM..FF....FF..MMMM', // y=0
      'MM..R...R..R...R..MM', // y=1
      'M..R..##SSSS##..R..M', // y=2
      '..F...#SC..CS#...F..', // y=3 (C at 8,3 & 11,3)
      '.R....###SS###....R.', // y=4
      '...FF....SS....FF...', // y=5
      '..R..T...SS...T..R..', // y=6 (T at 5,6 & 14,6)
      '.....F...SS...F.....', // y=7
      '..V......SS......R..', // y=8 (V at 2,8 — Gravekeeper's cottage!)
      '....FF...SS...FF....', // y=9
      '..R......SS......F..', // y=10
      '.....F..SSSS..F.....', // y=11
      'M.......SSSS.......M', // y=12
      'MMM....SSSSSS....MMM', // y=13
    ],
    ps: [
      [8, 12],
      [9, 12],
      [10, 12],
      [11, 12],
      [8, 13],
      [9, 13],
      [10, 13],
      [11, 13],
      [7, 13],
    ],
    en: [
      E('mage', 9, 3, 8, {
        name: '焚证司祭 维克多',
        boss: 1,
        ai: 'hold',
        chargeTurn: 6,
        vul: 1,
        eq: ['keen'],
        w: ['thunder', 'elfire'],
        s: [35, 0, 13, 9, 9, 4, 7, 11],
      }),
      E('healer', 10, 3, 6, { name: '黯冠牧师', ai: 'healer' }),
      E('raider', 4, 4, 6, { name: '纵火残党', ai: 'raider' }),
      E('soldier', 8, 5, 6, { groupId: 'g1' }),
      E('soldier', 11, 5, 6, { groupId: 'g1' }),
      E('archer', 5, 6, 6, { ai: 'guard', groupId: 'west' }),
      E('fighter', 6, 7, 6, { groupId: 'west' }),
      E('merc', 14, 6, 6, { ai: 'guard', groupId: 'east' }),
      E('mage', 13, 7, 6, { ai: 'guard', groupId: 'east' }),
      E('wyvern', 16, 3, 7, { ai: 'guard', groupId: 'sky' }),
    ],
    villages: {
      '2,8': {
        reward: { pts: 200, book: 'regen', vul: 2 },
        lines: [
          ['守墓老人', '你们……是来替冬歌镇翻案的人吗？这串「冬歌银铃」是当年那逃出去的小丫头掉在雪沟里的……', 'sad'],
          ['塞蕾娜', '银铃上还刻着半阙童谣……老人家，请放心，我们一定会让这铃声重新响在破晓的王城里。', 'sad'],
        ],
      },
    },
    chests: {
      '8,3': {
        label: '冬歌圣堂遗匣·西',
        reward: { pts: 180, weapon: 'holy_staff' },
      },
      '11,3': {
        label: '冬歌圣堂遗匣·东',
        reward: { pts: 180, weapon: 'steel_lance', book: 'guard' },
      },
    },
    versusTalk: [
      {
        pair: ['杜兰', '维克多'],
        lines: [
          ['杜兰', '十二年前毁掉这座镇子还不够，如今连死者的墓碑也要烧个干净吗！', 'angry'],
          ['焚证司祭 维克多', '老骑士，知道得越少的人活得越久——你也一起埋进雪里吧！', 'angry'],
        ],
      },
    ],
    intro: [
      ['塞蕾娜', '纵火残党正扑向西侧守墓老人的茅屋！尽快派骑兵或飞兵抢先访问茅屋护住老人，再清剿祭坛上的古焰残党！', 'angry'],
    ],
    bossTalk: ['不许任何人带走冬歌镇的遗物！让风雪封住你们的嘴！'],
    bossDie: '灰烬之下……终究藏不住真相……',
    outro: [
      ['塞蕾娜', '我们在祭坛下取回了「誓约剑·霜痕」与「冬歌银铃」……愿这座雪镇的冤魂得以安息。', 'sad'],
    ],
  },

  /* ==================== 外传 II《无名雇佣兵》（黑铁旧矿场）20×14 ==================== */
  gaiden_mine: {
    id: 'gaiden_mine',
    isSide: true,
    sideId: 'gaiden_mine',
    minJoinCh: 6,
    includeRecruits: ['雷文'],
    n: '外传 II',
    t: '无名雇佣兵',
    region: '黑铁旧矿场',
    theme: 'ford',
    img: 'map',
    cols: 20,
    rows: 14,
    plv: 7,
    win: { t: 'boss' },
    clearReward: {
      pts: 380,
      ore: 6,
      seals: 1,
      weapon: 'frostfang',
      weaponTo: '雷文',
      skin: 'obsidian_oath',
      label: '雷文专属名刀「霜牙」+ 皮肤「誓约玄甲」+ 强化矿石 ×6 + 印章 ×1',
    },
    map: [
      'MMMMM##########MMMMM', // y=0
      'MMM..#SSCSSCSS#..MMM', // y=1 (C at 8,1 & 11,1)
      'MM..F#SSSSSSSS#F..MM', // y=2
      'M....###SSSS###....M', // y=3
      '...M...##SS##...M...', // y=4
      '..MM..T..SS..T..MM..', // y=5 (T at 6,5 & 13,5)
      '.....FF..SS..FF.....', // y=6
      '..M......SS......M..', // y=7
      '....F..TSSSSST..F...', // y=8 (T at 7,8 & 13,8)
      '........SSSS........', // y=9
      '..FF....SSSS....FF..', // y=10
      '........SSSS........', // y=11
      'M......SSSSSS......M', // y=12
      'MMM....SSSSSS....MMM', // y=13
    ],
    ps: [
      [8, 12],
      [9, 12],
      [10, 12],
      [11, 12],
      [8, 13],
      [9, 13],
      [10, 13],
      [11, 13],
      [7, 13],
    ],
    en: [
      E('armor', 9, 2, 11, {
        name: '矿场私兵长 莫德雷德',
        boss: 1,
        ai: 'hold',
        chargeTurn: 6,
        vul: 2,
        eq: ['guard'],
        bossPassives: ['armor_wall'],
        w: ['battle_axe', 'hand_axe'],
        s: [42, 14, 0, 9, 7, 4, 14, 4],
      }),
      E('healer', 10, 2, 8, { name: '矿场军医', ai: 'healer' }),
      E('armor', 9, 4, 8, { ai: 'hold', groupId: 'gate' }),
      E('armor', 10, 4, 8, { ai: 'hold', groupId: 'gate' }),
      E('archer', 6, 5, 8, { ai: 'guard', groupId: 'mid' }),
      E('mage', 13, 5, 8, { ai: 'guard', groupId: 'mid' }),
      E('merc', 8, 6, 8, { groupId: 'mid' }),
      E('soldier', 11, 6, 8, { groupId: 'mid' }),
      E('fighter', 7, 8, 8, { groupId: 'front' }),
      E('soldier', 13, 8, 8, { groupId: 'front' }),
      E('archer', 10, 8, 8, { ai: 'guard', groupId: 'front' }),
    ],
    chests: {
      '8,1': {
        label: '血税账簿密匣',
        reward: { pts: 240, weapon: 'steel_lance', book: 'might' },
      },
      '11,1': {
        label: '黑曜矿石库',
        reward: { pts: 240, weapon: 'silver_bow', book: 'keen' },
      },
    },
    versusTalk: [
      {
        pair: ['雷文', '莫德雷德'],
        lines: [
          ['雷文', '十二年前从冬歌镇运出来的黑银和血税账簿，全压在你脚底下了吧，莫德雷德？', 'angry'],
          ['矿场私兵长 莫德雷德', '你就是当年逃掉的那个外围小兵？哼，烧了账簿又怎样，贵族老爷照样高枕无忧！', 'angry'],
          ['雷文', '那就先拿你祭旗——顺便把那柄被你们抢走的北境名刀「霜牙」拿回来！', 'angry'],
        ],
      },
    ],
    intro: [
      ['雷文', '矿道狭窄且由重甲私兵死守正门。用破甲兵器与魔法逐层剥开防线，击破督军莫德雷德并烧毁血税账簿！', 'normal'],
    ],
    bossTalk: ['闯进大公私矿的匪徒，统统埋进黑铁坑道里吧！'],
    bossDie: '账簿……和黑银……全完了……',
    outro: [
      ['雷文', '血税账簿付之一炬，名刀「霜牙」也回到了我手里。——走吧，团长，还有更大的账要算。', 'happy'],
    ],
  },

  /* ==================== 外传 III《师徒的最后一课》（白曜旧书库）20×14 ==================== */
  gaiden_archive: {
    id: 'gaiden_archive',
    isSide: true,
    sideId: 'gaiden_archive',
    minJoinCh: 7,
    n: '外传 III',
    t: '师徒的最后一课',
    region: '白曜旧书库',
    theme: 'castle',
    img: 'map_ch4',
    cols: 20,
    rows: 14,
    plv: 8,
    win: { t: 'rout' },
    clearReward: {
      pts: 400,
      ore: 5,
      weapon: 'eclipse_tome',
      weaponTo: '尤利安',
      label: '尤利安专属暗典「蚀月残卷」+ 强化矿石 ×5',
    },
    map: [
      '###SSSS######SSSS###', // y=0
      '##SCSSS#SSSS#SSCS##M', // y=1 (C at 3,1 & 16,1)
      '#SSPPSS#SPPS#SSPPSS#', // y=2
      '#SSSSSS##SS##SSSSSS#', // y=3
      '##SS###..SS..###SS##', // y=4
      '#SSSSSS..PP..SSSSSS#', // y=5
      '#SP..SS..SS..SS..PS#', // y=6
      '#SS..SS.STTS.SS..SS#', // y=7 (T at 9,7 & 10,7)
      '#SSSSSS..SS..SSSSSS#', // y=8
      '##SS###..PP..###SS##', // y=9
      '#SSSSSS..SS..SSSSSS#', // y=10
      '#SSPPSS..SS..SSPPSS#', // y=11
      '##SSSSS.SSSS.SSSSS##', // y=12
      '###SSSSSSSSSSSSSS###', // y=13
    ],
    ps: [
      [9, 12],
      [10, 12],
      [8, 12],
      [11, 12],
      [9, 13],
      [10, 13],
      [8, 13],
      [11, 13],
      [7, 13],
    ],
    en: [
      E('mage', 9, 1, 12, {
        name: '古焰残灵·书库执念',
        boss: 1,
        ai: 'hold',
        chargeTurn: 6,
        vul: 1,
        eq: ['keen'],
        bossPassives: ['soul_ward'],
        w: ['elfire', 'thunder'],
        s: [42, 0, 15, 11, 11, 5, 9, 15],
      }),
      E('healer', 10, 1, 9, { name: '残灵司祭', ai: 'healer' }),
      E('mage', 4, 3, 9, { w: ['thunder'], ai: 'guard', groupId: 'west' }),
      E('merc', 5, 5, 9, { groupId: 'west' }),
      E('mage', 15, 3, 9, { w: ['thunder'], ai: 'guard', groupId: 'east' }),
      E('merc', 14, 5, 9, { groupId: 'east' }),
      E('armor', 9, 5, 9, { ai: 'guard', groupId: 'mid' }),
      E('armor', 10, 5, 9, { ai: 'guard', groupId: 'mid' }),
      E('archer', 6, 8, 9, { ai: 'guard', groupId: 'front' }),
      E('archer', 13, 8, 9, { ai: 'guard', groupId: 'front' }),
      E('mage', 9, 8, 9, { w: ['fire'], groupId: 'front' }),
    ],
    chests: {
      '3,1': {
        label: '魔导院禁书匣·西',
        reward: { pts: 260, weapon: 'shine', book: 'drain' },
      },
      '15,1': {
        label: '魔导院禁书匣·东',
        reward: { pts: 260, weapon: 'silver_sword', book: 'swift' },
      },
    },
    versusTalk: [
      {
        pair: ['尤利安', '古焰残灵·书库执念'],
        lines: [
          ['尤利安', '这股残灵里，还留着导师三年前尚未疯魔时的魔力印记……', 'sad'],
          ['尤利安', '我收下您留给我的最后一课了，导师——「蚀月残卷」的真正用法，不是毁灭，而是反制古焰！', 'angry'],
        ],
      },
    ],
    intro: [
      ['尤利安', '旧书库里徘徊着失控的古焰残灵，主灵身负「蚀魂结界」，需要物理伙伴与我协同清剿，夺回导师当年封存的「蚀月残卷」！', 'normal'],
    ],
    bossTalk: ['……怯懦的学徒，你终于敢推开这扇门了么……'],
    bossDie: '……去吧，尤利安……超越我所犯下的错……',
    outro: [
      ['尤利安', '「蚀月残卷」到手了。塞蕾娜，现在我们真的有胜算熄灭那团古焰了。', 'happy'],
    ],
  },
};

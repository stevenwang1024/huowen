/* Act III: Chapters 9–12 (Betrayal at Dawn, Blood Bridge Siege, Hall of Phantoms, Eclipse Altar Finale)
 *   ch9 : Pincer battle vs Old Royalist Restorers & Isolde's Vanguard (22×16)
 *   ch10: White-Sun Outer Wall Siege with twin Ballista Towers & Meteor Mage + CG4 dynamic campfire (24×16)
 *   ch11: Inner Palace Hall of Phantoms — Baldwin & Grunwald 3D Illusions (24×17)
 *   ch12: Finale《残冬破晓》24×18 — 4 Memory Crystals + 2-Phase Isolde + Dual Ending + CG5 + Epilogue Scroll!
 */
const E = (c, x, y, lv, o = {}) => ({ c, x, y, lv, ...o });

export const ACT3_CHAPTERS = [
  /* ==================== 第 9 章《背叛的黎明》（边境焦土）22×16 ==================== */
  {
    id: 'ch9',
    n: '第九章',
    t: '背叛的黎明',
    region: '边境焦土',
    theme: 'ford',
    img: 'map',
    cols: 22,
    rows: 16,
    plv: 9,
    win: { t: 'boss' },
    map: [
      'MM..R..FF....FF..R..MM', // y=0
      'M..T..R....T....R..T.M', // y=1 (T at 3,1; 11,1; 19,1)
      '.....F...SSSSS...F....', // y=2
      '..R.....SS...SS.....R.', // y=3
      '....FF..S..P..S..FF...', // y=4
      '.R......S.....S......R', // y=5
      '....T..SS..T..SS..T...', // y=6 (T at 4,6; 11,6; 18,6)
      'WWBWW...S.....S..WWBWW', // y=7
      '....R...SS...SS...R...', // y=8
      '..FF.....SSSSS.....FF.', // y=9
      '.....R.....S.....R....', // y=10
      '.T........SSS........T', // y=11
      '....FF....SSS....FF...', // y=12
      'M..R......SSS......R.M', // y=13
      'MM.......SSSSS......MM', // y=14
      'MMM......SSSSS.....MMM', // y=15
    ],
    ps: [
      [10, 13],
      [11, 13],
      [12, 13],
      [9, 14],
      [10, 14],
      [11, 14],
      [12, 14],
      [13, 14],
      [11, 12],
    ],
    en: [
      E('armor', 11, 1, 13, {
        name: '复辟大公 瓦尔特',
        cls: 'count',
        boss: 1,
        ai: 'hold',
        chargeTurn: 7,
        vul: 2,
        eq: ['guard'],
        bossPassives: ['armor_wall'],
        w: ['silver_lance', 'javelin'],
        s: [44, 15, 2, 11, 9, 5, 15, 7],
      }),
      E('healer', 10, 1, 10, { name: '王室牧师', ai: 'healer' }),
      E('armor', 10, 3, 10, { ai: 'guard', groupId: 'royal' }),
      E('armor', 12, 3, 10, { ai: 'guard', groupId: 'royal' }),
      E('soldier', 9, 5, 10, { groupId: 'royal' }),
      E('soldier', 13, 5, 10, { groupId: 'royal' }),
      E('archer', 11, 6, 10, { ai: 'guard', groupId: 'mid' }),
      E('merc', 10, 8, 10, { groupId: 'mid' }),
      E('merc', 12, 8, 10, { groupId: 'mid' }),
      // West pincer: Old Royalist knights
      E('soldier', 2, 6, 10, { groupId: 'west_pincer' }),
      E('archer', 4, 6, 10, { ai: 'guard', groupId: 'west_pincer' }),
      E('fighter', 3, 9, 10, { groupId: 'west_pincer' }),
      // East pincer: Isolde's vanguard mages
      E('mage', 18, 6, 10, { w: ['elfire'], groupId: 'east_pincer' }),
      E('mage', 19, 8, 10, { w: ['thunder'], groupId: 'east_pincer' }),
      E('wyvern', 19, 3, 11, { ai: 'guard', groupId: 'east_pincer' }),
    ],
    rf: [
      [4, [E('mage', 20, 11, 10, { w: ['thunder'], groupId: 'rf4' }), E('merc', 1, 11, 10, { groupId: 'rf4' })]],
    ],
    versusTalk: [
      {
        pair: ['塞蕾娜', '瓦尔特'],
        lines: [
          ['复辟大公 瓦尔特', '巴尔德温的孽女！竟敢私签沙海契约、包庇魔女余孽——待本公收复王城，第一个便以叛国罪绞死你！', 'angry'],
          ['塞蕾娜', '当年瓜分冬歌镇银矿的秃鹫，也配对我宣读叛国罪？', 'angry'],
          ['塞蕾娜', '今日起，我不再为瓦尔德兰的腐朽王冠挥剑——这一剑，专斩你们这群靠死人堆砌权位的蠹虫！', 'angry'],
        ],
      },
      {
        pair: ['雷文', '瓦尔特'],
        lines: [
          ['雷文', '瓦尔特大公……十二年前冬歌镇外那道「活口不留」的密令，背面盖的就是你的印吧？', 'angry'],
          ['复辟大公 瓦尔特', '区区无名佣兵，胡说八道些什么！来人，把他乱枪刺死！', 'surprised'],
        ],
      },
    ],
    intro: [
      ['杜兰', '西侧是旧王室复辟军，东侧是古焰先遣魔导团，我们正遭两面夹击！务必先清理一翼防线，再直捣北岸复辟大公瓦尔特！', 'angry'],
    ],
    bossTalk: ['一群不敬王统的叛逆！让皇家禁卫军教会你们什么叫秩序！'],
    bossDie: '不可能……王统……怎会断在你的手里……',
    outro: [
      ['塞蕾娜', '旧王朝的最后一面王旗倒下了。前方，便是白曜王城的外城血桥。', 'sad'],
    ],
  },

  /* ==================== 第 10 章《白曜外城·血桥》（白曜外城）24×16 ==================== */
  {
    id: 'ch10',
    n: '第十章',
    t: '白曜外城·血桥',
    region: '白曜外城',
    theme: 'castle',
    img: 'map_ch4',
    cols: 24,
    rows: 16,
    plv: 10,
    win: { t: 'seize' },
    map: [
      '###SSSS###SSGS###SSSS###', // y=0 (G at 12,0)
      '##SSSSS##SSSSSS##SSSSS##', // y=1
      '#CSPPSS..SSSSSS..SSPPCS#', // y=2 (C at 1,2 and 21,2)
      '#SSSSSS##SS##SS##SSSSSS#', // y=3
      '#####..####SS####..#####', // y=4 (Inner Gate)
      '....T..SS..SS..SS..T....', // y=5 (Twin Ballista Towers at 4,5 & 19,5)
      '..FF...SS..PP..SS...FF..', // y=6
      'WWWWWWBWWBWWWWBWWBWWWWWW', // y=7 (Moat & Four Blood Bridges!)
      'WWWWWWBWWBWWWWBWWBWWWWWW', // y=8
      '....F..SS..SS..SS..F....', // y=9
      '..T....SS..TT..SS....T..', // y=10
      '......SSSS....SSSS......', // y=11
      '.FF...SSSS....SSSS...FF.', // y=12
      '.....SSSSSSSSSSSSSS.....', // y=13
      'M....SSSSSSSSSSSSSS....M', // y=14
      'MM...SSSSSSSSSSSSSS...MM', // y=15
    ],
    ps: [
      [8, 14],
      [9, 14],
      [10, 14],
      [11, 14],
      [12, 14],
      [13, 14],
      [14, 14],
      [10, 15],
      [12, 15],
    ],
    en: [
      E('armor', 12, 0, 14, {
        name: '外城铁壁 巴洛斯',
        cls: 'count',
        boss: 1,
        ai: 'hold',
        vul: 2,
        eq: ['guard'],
        bossPassives: ['armor_wall'],
        w: ['silver_lance', 'javelin'],
        s: [46, 16, 2, 11, 9, 5, 16, 8],
      }),
      E('ballista', 4, 5, 11, { name: '西箭塔弩手', ai: 'hold', w: ['ballista'] }),
      E('ballista', 19, 5, 11, { name: '东箭塔弩手', ai: 'hold', w: ['ballista'] }),
      E('mage', 11, 2, 12, { name: '星陨魔导官', ai: 'hold', w: ['meteor', 'elfire'], groupId: 'inner' }),
      E('healer', 13, 1, 11, { name: '蚀魂司祭', ai: 'healer' }),
      E('armor', 11, 4, 11, { ai: 'hold', groupId: 'gate2' }),
      E('armor', 12, 4, 11, { ai: 'hold', groupId: 'gate2' }),
      E('merc', 7, 6, 11, { groupId: 'bridgeW' }),
      E('soldier', 9, 6, 11, { groupId: 'bridgeW' }),
      E('merc', 14, 6, 11, { groupId: 'bridgeE' }),
      E('soldier', 16, 6, 11, { groupId: 'bridgeE' }),
      E('wyvern', 2, 3, 11, { ai: 'guard', groupId: 'skyW' }),
      E('wyvern', 21, 3, 11, { ai: 'guard', groupId: 'skyE' }),
      E('archer', 7, 10, 10, { groupId: 'front' }),
      E('fighter', 11, 10, 10, { groupId: 'front' }),
      E('fighter', 12, 10, 10, { groupId: 'front' }),
      E('mage', 16, 10, 10, { w: ['thunder'], groupId: 'front' }),
    ],
    rf: [
      [4, [E('wyvern', 1, 6, 11, { groupId: 'rf4' }), E('wyvern', 22, 6, 11, { groupId: 'rf4' })]],
      [7, [E('merc', 11, 15, 11, { groupId: 'rf7' }), E('soldier', 12, 15, 11, { groupId: 'rf7' })]],
    ],
    chests: {
      '1,2': {
        label: '外城军需库·西',
        reward: { pts: 300, weapon: 'silver_axe', book: 'might' },
      },
      '21,2': {
        label: '外城军需库·东',
        reward: { pts: 300, weapon: 'shine', book: 'regen' },
      },
    },
    versusTalk: [
      {
        pair: ['菲奥娜', '西箭塔弩手'],
        lines: [
          ['菲奥娜', '休想再朝桥面齐射了！天马俯冲，先拆了这座箭塔！', 'angry'],
        ],
      },
    ],
    intro: [
      ['尤利安', '外城护城河后方架设着两座 4 格射程的守城箭塔与星陨魔导官！切忌让飞行单位盲目踏入箭塔射程，分兵突击拔除炮台并让塞蕾娜压制内城门王座！', 'angry'],
    ],
    bossTalk: ['白曜外城绝不放任何旧誓余孽入内！让护城河染红吧！'],
    bossDie: '内殿的门……已经为你们敞开了……',
    outro: [
      ['塞蕾娜', '外城攻破了……趁夜色暂歇片刻，明日日蚀正午，便杀入白曜内殿。', 'sad'],
    ],
  },

  /* ==================== 第 11 章《回廊中的旧日幻影》（白曜内殿）24×17 ==================== */
  {
    id: 'ch11',
    n: '第十一章',
    t: '回廊中的旧日幻影',
    region: '白曜内殿',
    theme: 'castle',
    img: 'map_ch4',
    cols: 24,
    rows: 17,
    plv: 11,
    win: { t: 'boss' },
    map: [
      '####SSS####GG####SSS####', // y=0 (G at 11,0 & 12,0)
      '###SSSS###SSSS###SSSS###', // y=1
      '##SSPSS#SSSSSSSS#SSPSS##', // y=2
      '#CS..SS#SSPPPPSS#SS..SC#', // y=3 (C at 1,3 and 22,3)
      '#SS..SS##SSSSSS##SS..SS#', // y=4
      '#SSSSSS..SSSSSS..SSSSSS#', // y=5
      '###SS##..##SS##..##SS###', // y=6
      '##SSSSS..SSSSSS..SSSSS##', // y=7
      '##SSPSS..SSPPSS..SSPSS##', // y=8
      '##SSSSS..SSSSSS..SSSSS##', // y=9
      '###SS######SS######SS###', // y=10
      '#SSSSSS..SSSSSS..SSSSSS#', // y=11
      '#SS..SS..STTTTS..SS..SS#', // y=12
      '#SSSSSS..SSSSSS..SSSSSS#', // y=13
      '##SSSSS..SSSSSS..SSSSS##', // y=14
      '###SSSSSSSSSSSSSSSSSS###', // y=15
      '####SSSSSSSSSSSSSSSS####', // y=16
    ],
    ps: [
      [10, 15],
      [11, 15],
      [12, 15],
      [13, 15],
      [9, 16],
      [10, 16],
      [11, 16],
      [12, 16],
      [13, 16],
    ],
    en: [
      E('armor', 11, 1, 15, {
        unitId: 'baldwin',
        name: '巴尔德温幻影',
        cls: 'lord',
        part: 'raymond',
        boss: 1,
        ai: 'hold',
        chargeTurn: 8,
        vul: 2,
        eq: ['keen', 'guard'],
        bossPassives: ['cold_edge'],
        w: ['oath_frostscar', 'silver_sword'],
        s: [48, 17, 4, 15, 13, 8, 14, 10],
      }),
      E('armor', 12, 5, 14, {
        unitId: 'grunwald',
        name: '格伦瓦尔德幻影',
        cls: 'count',
        part: 'vestal',
        ai: 'hold',
        chargeTurn: 5,
        vul: 1,
        eq: ['guard'],
        bossPassives: ['armor_wall'],
        w: ['silver_lance', 'javelin'],
        s: [44, 16, 2, 11, 9, 5, 16, 8],
      }),
      E('healer', 12, 1, 12, { name: '蚀魂司祭', ai: 'healer' }),
      E('healer', 11, 4, 12, { name: '蚀魂司祭', ai: 'healer' }),
      E('mage', 4, 5, 12, { w: ['elfire'], ai: 'guard', groupId: 'west_hall' }),
      E('merc', 5, 7, 12, { groupId: 'west_hall' }),
      E('armor', 4, 9, 12, { groupId: 'west_hall' }),
      E('mage', 19, 5, 12, { w: ['elfire'], ai: 'guard', groupId: 'east_hall' }),
      E('merc', 18, 7, 12, { groupId: 'east_hall' }),
      E('armor', 19, 9, 12, { groupId: 'east_hall' }),
      E('archer', 10, 9, 12, { w: ['silver_bow'], ai: 'guard', groupId: 'mid' }),
      E('archer', 13, 9, 12, { w: ['silver_bow'], ai: 'guard', groupId: 'mid' }),
      E('soldier', 11, 11, 11, { w: ['silver_lance'], groupId: 'front' }),
      E('soldier', 12, 11, 11, { w: ['silver_lance'], groupId: 'front' }),
      E('mage', 9, 7, 12, { w: ['thunder'], ai: 'guard', groupId: 'mid' }),
      E('mage', 14, 7, 12, { w: ['thunder'], ai: 'guard', groupId: 'mid' }),
    ],
    chests: {
      '1,3': {
        label: '王室圣匣·西',
        reward: { pts: 320, weapon: 'silver_sword', book: 'lucky' },
      },
      '22,3': {
        label: '王室圣匣·东',
        reward: { pts: 320, weapon: 'elfire', book: 'drain' },
      },
    },
    versusTalk: [
      {
        pair: ['塞蕾娜', '巴尔德温幻影'],
        lines: [
          ['巴尔德温幻影', '……塞蕾娜。连我也背负着冬歌镇的血债，你还要举起这柄誓约剑吗？', 'sad'],
          ['塞蕾娜', '父亲……我爱您，也恨您那日的沉默。', 'sad'],
          ['塞蕾娜', '但若连过去都不敢亲手斩断，瓦尔德兰便永远走不出那个冬天——请安息吧，父亲！', 'angry'],
        ],
      },
      {
        pair: ['杜兰', '巴尔德温幻影'],
        lines: [
          ['杜兰', '老团长……您教过我，骑士最怕的不是战死，而是装作看不见自己犯下的罪。', 'sad'],
          ['杜兰', '这一枪，敬您当年的断后，也斩断您留下的枷锁！', 'angry'],
        ],
      },
      {
        pair: ['塞蕾娜', '格伦瓦尔德幻影'],
        lines: [
          ['格伦瓦尔德幻影', '你已经看过封锁令了，丫头……现在明白我为何宁愿烧毁王城了吗？', 'hurt'],
          ['塞蕾娜', '明白。所以我绝不会走你的老路——毁灭不是赎罪，记住罪责并活下去才是！', 'angry'],
        ],
      },
    ],
    intro: [
      ['塞蕾娜', '伊索尔德用蚀魂古焰重塑了父亲与格伦瓦尔德的幻影……不必怜悯这些灰烬虚影，三路齐进，斩碎回廊里的旧日梦魇！', 'angry'],
    ],
    bossTalk: ['拔剑吧，女儿。若你连我的影子都跨不过去，便不配面对伊索尔德。'],
    bossDie: '……做得好，塞蕾娜。这一次，你真的超越我了……',
    outro: [
      ['塞蕾娜', '幻影散尽了……穿过这扇门，就是日蚀尖塔的王座。', 'normal'],
    ],
  },

  /* ==================== 第 12 章（终章）《残冬破晓》（日蚀祭坛）24×18 ==================== */
  {
    id: 'ch12',
    n: '终章',
    t: '残冬破晓',
    region: '日蚀祭坛',
    theme: 'castle',
    img: 'map_ch4',
    cols: 24,
    rows: 18,
    plv: 13,
    win: { t: 'boss' },
    isFinale: true,
    crystalMemories: [
      [
        ['伊索尔德', '……啊！刚才碎裂的是……冬歌镇面包房的炉火？姐姐递给我的那半块黑麦面包……还烫手呢……', 'surprised'],
        ['尤利安', '成功了！击碎一座记忆水晶，伊索尔德的「蚀魂结界」减弱了一层！', 'happy'],
      ],
      [
        ['伊索尔德', '别碰它！那是母亲在雪夜教我唱的《冬歌童谣》……我连曲调都快忘光了，为什么偏偏现在想起来……', 'hurt'],
        ['塞西莉亚', '古焰正在动摇……再击碎其余水晶，她的结界就会彻底瓦解！', 'sad'],
      ],
      [
        ['伊索尔德', '……那天冲进镇子的骑兵里，其实有个年轻士兵偷偷把披风盖在我身上，叫我往雪林里跑……', 'sad'],
        ['雷文', '……那件破披风，原来真救下了一个人么。', 'sad'],
      ],
      [
        ['伊索尔德', '全部……都碎了……十二年了，我竟然第一次重新记起所有人的脸……原来我不是为了恨才活下来的……', 'hurt'],
        ['塞蕾娜', '四座记忆水晶全部击碎，「蚀魂结界」已彻底崩解！全员协力，终结这场漫长的残冬吧！', 'angry'],
      ],
    ],
    phase2Lines: [
      ['伊索尔德', '不够……还不够！既然回忆回来只会让人痛不欲生，那就连我自己的灵魂一起烧成黑日吧！！', 'angry'],
      ['尤利安', '不好！导师强行燃尽了最后一道命火——「蚀日觉醒」发动了！全员注意她的远程陨星与强化法术！', 'surprised'],
      ['塞蕾娜', '绝不退后半步！初晓圣印已与霜痕共鸣——最后一击，送她走出冬歌镇的大雪！', 'angry'],
    ],
    map: [
      '####SSS####GG####SSS####', // y=0 (G at 11,0 & 12,0)
      '###SSSS###SSSS###SSSS###', // y=1
      '##SSPSS..SSSSSS..SSPSS##', // y=2 (North Crystals at 5,2 & 18,2)
      '#SSSSSS..SSPPSS..SSSSSS#', // y=3
      '#SS##SS..SSSSSS..SS##SS#', // y=4
      '#SS..SS..SSSSSS..SS..SS#', // y=5
      '###..##SS..SS..SS##..###', // y=6
      '##SSSSSSS..PP..SSSSSSS##', // y=7
      '#SSPPSSSS......SSSSPPSS#', // y=8 (Mid Crystals at 3,8 & 20,8)
      '#SSSSSSSS..TT..SSSSSSSS#', // y=9
      '##SS###SS......SS###SS##', // y=10
      '#SSSS..SS..PP..SS..SSSS#', // y=11
      '#SSCS..SS..SS..SS..SCSS#', // y=12 (C at 3,12 & 20,12)
      '#SSSS..SSSSSSSSSS..SSSS#', // y=13
      '##SSSS.SSSSSSSSSS.SSSS##', // y=14
      '###SSSSSSSSSSSSSSSSSS###', // y=15
      '####SSSSSSSSSSSSSSSS####', // y=16
      '#####SSSSSSSSSSSSSS#####', // y=17
    ],
    ps: [
      [10, 15],
      [11, 15],
      [12, 15],
      [13, 15],
      [9, 16],
      [10, 16],
      [11, 16],
      [12, 16],
      [13, 16],
    ],
    en: [
      E('mage', 11, 0, 17, {
        unitId: 'isolde',
        name: '蚀魂大魔女 伊索尔德',
        part: 'morgan',
        boss: 1,
        ai: 'hold',
        chargeTurn: 10,
        vul: 1,
        eq: ['keen'],
        bossPassives: ['soul_ward'],
        phase2Ready: true,
        w: ['elfire', 'thunder'],
        s: [56, 0, 18, 15, 13, 8, 12, 17],
      }),
      // 4 Attackable Memory Crystals around the Eclipse Altar!
      E('crystal', 5, 2, 14, { name: '记忆水晶·炉火', isCrystal: true, crystalIdx: 0, ai: 'hold' }),
      E('crystal', 18, 2, 14, { name: '记忆水晶·童谣', isCrystal: true, crystalIdx: 1, ai: 'hold' }),
      E('crystal', 3, 8, 14, { name: '记忆水晶·雪夜', isCrystal: true, crystalIdx: 2, ai: 'hold' }),
      E('crystal', 20, 8, 14, { name: '记忆水晶·故颜', isCrystal: true, crystalIdx: 3, ai: 'hold' }),
      // Altar Guardians
      E('healer', 10, 1, 13, { name: '蚀魂司祭', ai: 'healer' }),
      E('healer', 13, 1, 13, { name: '蚀魂司祭', ai: 'healer' }),
      E('armor', 11, 4, 13, { ai: 'hold', eq: ['guard'], groupId: 'throne' }),
      E('armor', 12, 4, 13, { ai: 'hold', eq: ['guard'], groupId: 'throne' }),
      E('mage', 7, 3, 13, { w: ['elfire'], ai: 'guard', groupId: 'nw_crys' }),
      E('merc', 6, 4, 13, { w: ['silver_sword'], groupId: 'nw_crys' }),
      E('mage', 16, 3, 13, { w: ['elfire'], ai: 'guard', groupId: 'ne_crys' }),
      E('merc', 17, 4, 13, { w: ['silver_sword'], groupId: 'ne_crys' }),
      E('wyvern', 5, 9, 13, { w: ['silver_axe'], ai: 'guard', groupId: 'sw_crys' }),
      E('archer', 7, 10, 13, { w: ['silver_bow'], ai: 'guard', groupId: 'sw_crys' }),
      E('wyvern', 18, 9, 13, { w: ['silver_axe'], ai: 'guard', groupId: 'se_crys' }),
      E('archer', 16, 10, 13, { w: ['silver_bow'], ai: 'guard', groupId: 'se_crys' }),
      E('soldier', 11, 9, 13, { w: ['silver_lance'], groupId: 'center' }),
      E('soldier', 12, 9, 13, { w: ['silver_lance'], groupId: 'center' }),
    ],
    rf: [
      [5, [E('mage', 2, 13, 13, { w: ['thunder'], groupId: 'rf5' }), E('mage', 21, 13, 13, { w: ['thunder'], groupId: 'rf5' })]],
    ],
    chests: {
      '3,12': {
        label: '祭坛圣匣·西',
        reward: { pts: 350, weapon: 'silver_lance', book: 'might' },
      },
      '20,12': {
        label: '祭坛圣匣·东',
        reward: { pts: 350, weapon: 'shine', book: 'lucky' },
      },
    },
    versusTalk: [
      {
        pair: ['塞蕾娜', '伊索尔德'],
        lines: [
          ['塞蕾娜', '伊索尔德！我已看过父亲签字的封锁令，也斩断了旧王室的法统——但以无辜者陪葬，绝不能抚平冬歌镇的痛！', 'angry'],
          ['伊索尔德', '……巴尔德温的女儿，你居然没有为他辩解。', 'surprised'],
          ['伊索尔德', '可惜太迟了！连我都快记不起家人的眉眼了——若是连复仇都放下，那十二年孤身活下来的我，又算什么？！', 'angry'],
        ],
      },
      {
        pair: ['尤利安', '伊索尔德'],
        lines: [
          ['尤利安', '导师！三年前我因恐惧逃走，是我一生的耻辱。但今天我站在这里，绝不是为了背叛您——', 'sad'],
          ['尤利安', '我是来阻止您把自己最后一点温暖也烧成灰烬的！', 'angry'],
          ['伊索尔德', '……好孩子。那就用我教过你的星雷，亲手替我画上句号吧。', 'sad'],
        ],
      },
      {
        pair: ['雷文', '伊索尔德'],
        lines: [
          ['雷文', '十二年前冬歌镇雪夜……我曾是个连刀都握不稳的外围哨兵。', 'sad'],
          ['伊索尔德', '……原来是你。可你我都回不去那个雪夜了。', 'hurt'],
        ],
      },
      {
        pair: ['塞西莉亚', '伊索尔德'],
        lines: [
          ['塞西莉亚', '伊索尔德大人，圣印的黎明不是为了审判您，而是为了接您回家。', 'sad'],
          ['伊索尔德', '修女……我的家，早在十二年前就已经烧干净了！', 'angry'],
        ],
      },
    ],
    intro: [
      ['尤利安', '祭坛四隅矗立着 4 座「记忆水晶」！每击碎一座都能削弱伊索尔德的「蚀魂结界」并唤醒她的记忆残片；全部 4 座击碎更关系到最终宿命！小心她血量过半后的第二阶段觉醒！', 'angry'],
    ],
    bossTalk: [
      '你们竟真的跨过了外城、斩碎了幻影，站到了黑日之下。',
      '来吧，霜鸦骑团！让我看看，究竟是你们的初晓斩断残冬，还是我的古焰焚尽这虚假的黎明！',
    ],
    bossDie: '……雪……停了么……原来童谣的最后一句……是这样唱的……',
    outro: [
      ['塞蕾娜', '蚀魂古焰开始失控了——快，趁结界崩解的瞬间，举起初晓圣印！', 'angry'],
    ],
  },
];

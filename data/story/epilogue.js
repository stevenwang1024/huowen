/* 《残冬之剑》终章全员后日谈（Epilogue Scroll）动态生成器
 * 依据角色存活状态、是否招募、最高 C/B/A 支援羁绊、关键旗标与双结局分支动态生成专属宿命尾声！
 */

export function buildEpilogueCards({ isTrueEnding, flags, fallen = [], recruited = [], getSupportRank }) {
  const isFallen = (name) => fallen.includes(name);
  const hasRecruit = (name) => recruited.includes(name);
  const rank = (a, b) => (getSupportRank ? getSupportRank(a, b) : 0);

  const cards = [];

  // 1. 塞蕾娜
  if (isTrueEnding) {
    const serenaTitle =
      rank('塞蕾娜', '尤利安') >= 3
        ? '破晓执剑人 · 塞蕾娜'
        : rank('塞蕾娜', '菲奥娜') >= 3
          ? '双翼护民官 · 塞蕾娜'
          : '残冬清算者 · 塞蕾娜';
    const serenaBody =
      rank('塞蕾娜', '尤利安') >= 3
        ? '战后，塞蕾娜正式宣布废除瓦尔德兰世袭王制，公开了《冬歌镇封锁令》与旧贵族议会全部档案。她与重建魔导院的尤利安携手奔走南北，于冬歌镇原址立起「不缄默之碑」。世人铭记她的不是王冠，而是她在寒冬尽头亲手点亮的晨光。'
        : '战后，塞蕾娜亲手折断旧王室权杖，建立北境联合议会，并在冬歌镇雪原上建起纪念碑与新镇。她辞去了终身执政的推举，只保留霜鸦骑团团长之职，一生巡行边境，践行「绝不再有第二个冬歌镇」的誓言。';
    cards.push({ name: '塞蕾娜', unitId: 'serena', title: serenaTitle, fate: '存续 · 新纪元执剑人', text: serenaBody });
  } else {
    cards.push({
      name: '塞蕾娜',
      unitId: 'serena',
      title: '独行守望者 · 塞蕾娜',
      fate: '存续 · 霜鸦独行',
      text: '蚀日退散后，塞蕾娜废除了腐朽的王制，却拒绝了任何官爵。她将逝去同伴的名字刻在霜痕剑鞘之上，解散旧旗后独自隐入北境雪原。每当风雪肆虐、流民无依，总有一道银发孤影提剑现身，却从未再向任何人报出姓名。',
    });
  }

  // 2. 杜兰
  if (isFallen('杜兰')) {
    cards.push({
      name: '杜兰',
      unitId: 'duran',
      title: '铁血副官 · 杜兰',
      fate: '阵亡 · 终偿旧誓',
      text: '这位陪伴巴尔德温与塞蕾娜两代团长的老骑士，最终长眠于前往破晓的征途之中。他生前念念不忘的愧疚，终于在最后一枪里得以安息。',
    });
  } else {
    const duranText =
      rank('杜兰', '塞蕾娜') >= 3
        ? '战后杜兰按约定替新霜鸦骑团训练了三届新兵，随后卸下伴随半生的重甲，移居冬歌镇纪念碑旁守墓。每逢霜降，塞蕾娜总会带一壶麦酒与白雏菊前来看望这位永远挺直脊梁的老副官。'
        : rank('雷文', '杜兰') >= 2 && hasRecruit('雷文')
          ? '战后杜兰卸甲归田，在断潮渡口开了一家不收过路费的渡船小驿，偶尔会与云游路过的雷文对饮到天明，谈论那些早已消散在雪里的旧友。'
          : '战后杜兰将霜鸦旧徽交托给年轻一代，独自迁往冬歌镇废墟旁结庐守墓，用余生替巴尔德温与旧骑士团偿还那笔沉默了十二年的债。';
    cards.push({ name: '杜兰', unitId: 'duran', title: '不朽盾卫 · 杜兰', fate: '存续 · 冬歌守墓人', text: duranText });
  }

  // 3. 加雷斯
  if (isFallen('加雷斯')) {
    cards.push({
      name: '加雷斯',
      unitId: 'gareth',
      title: '寒门狂斧 · 加雷斯',
      fate: '阵亡 · 碎甲不退',
      text: '出身贫民窟的烈性战士倒在了冲锋的最前列。直到最后一刻，他依然把最宽阔的后背留给了身后的同伴。',
    });
  } else {
    const garethText =
      rank('加雷斯', '尤利安') >= 3 && (isTrueEnding || !flags.trustedJulian)
        ? '新霜鸦骑团改制为北境民防军后，加雷斯破格出任副团长，同时还兼任尤利安新魔导院的武备教头——谁敢在学院里欺负寒门子弟，都得先掂量掂量他那柄重斧的分量。'
        : '战后加雷斯婉拒了王城勋爵，带着战利品回到南境贫民窟建起孤儿学堂与铁匠铺。每逢丰收节，他总爱向孩子们吹嘘自己当年如何一斧劈碎旧王室的镀金大门。';
    cards.push({ name: '加雷斯', unitId: 'gareth', title: '寒门副将 · 加雷斯', fate: '存续 · 新骑团副团长', text: garethText });
  }

  // 4. 里昂
  if (isFallen('里昂')) {
    cards.push({
      name: '里昂',
      unitId: 'leon',
      title: '白榆猎手 · 里昂',
      fate: '阵亡 · 断弦归林',
      text: '年轻的弓手倒在了离故乡遥远的战场上。白榆村的乡亲在他常去狩猎的老榆树下，为他立了一座挂满箭羽的木碑。',
    });
  } else if (flags && flags.savedLina) {
    const leonText =
      rank('里昂', '塞西莉亚') >= 3 && isTrueEnding
        ? '凯旋后，里昂回到重建的白榆村担任林境巡守长，与妹妹莉娜一起把榆蜜糖铺子开到了断潮渡。每逢初春，塞西莉亚总会从大圣堂来信，并如约赴南境看白榆新芽。'
        : '救回莉娜后，里昂将全部心血投入重建白榆北境的乡勇防线。他再也不允许任何征税官或匪徒踏进林道半步，成了南境百姓口中最可靠的「白榆神射」。';
    cards.push({ name: '里昂', unitId: 'leon', title: '白榆神射 · 里昂', fate: '存续 · 兄妹团圆', text: leonText });
  } else {
    cards.push({
      name: '里昂',
      unitId: 'leon',
      title: '孤狼游侠 · 里昂',
      fate: '存续 · 孤身巡猎',
      text: '未能救回莉娜的遗憾成了里昂一生无法愈合的伤口。战后他谢绝了一切封赏，背着长弓孤身深入大陆边缘猎杀古焰余孽，直到白发苍苍仍未曾回到白榆村。',
    });
  }

  // 5. 尤利安
  if (!isTrueEnding && flags && flags.trustedJulian) {
    cards.push({
      name: '尤利安',
      unitId: 'julian',
      title: '熄焰之徒 · 尤利安',
      fate: '献祭 · 永寂星尘',
      text: '在日蚀祭坛最后关头，尤利安独自踏入初晓圣印阵眼，以自身存在替塞蕾娜与众人挡下了反噬。古焰永熄，而他抄满批注的魔导笔记被后世奉为新魔导院的奠基之书。',
    });
  } else if (isFallen('尤利安')) {
    cards.push({
      name: '尤利安',
      unitId: 'julian',
      title: '缄默学者 · 尤利安',
      fate: '阵亡 · 星典永折',
      text: '这位背负着师门秘密的年轻魔导士最终倒在了血战之中，未能亲眼见证自己推演出的破晓。',
    });
  } else {
    const julianText = isTrueEnding
      ? '奇迹般活过圣印反噬后，尤利安在白曜旧书库原址重建了向平民开放的「初晓魔导院」，彻底废除了贵族垄断魔法的旧例。书院大门上刻着他亲笔写下的校训：「知识用于铭记，而非焚毁。」'
      : '未能彻底解开信任裂痕的尤利安，在战后悄然离开了瓦尔德兰。有人说在南方古穹见过一位白发早生的流浪学者，正逐字抄录各族失传的古史，以防悲剧再度被遗忘。';
    cards.push({ name: '尤利安', unitId: 'julian', title: '初晓大贤 · 尤利安', fate: '存续 · 魔导院院长', text: julianText });
  }

  // 6. 塞西莉亚
  if (!isTrueEnding && !(flags && flags.trustedJulian)) {
    cards.push({
      name: '塞西莉亚',
      unitId: 'cecilia',
      title: '圣印守灯人 · 塞西莉亚',
      fate: '献祭 · 化作晨曦',
      text: '背负着修院千年宿命的少女，在日蚀崩解之际微笑着举起初晓圣印，以生命熄灭了吞噬王国的黑火。她的祷词化作大圣堂世代传唱的《初晓安魂曲》。',
    });
  } else if (isFallen('塞西莉亚')) {
    cards.push({
      name: '塞西莉亚',
      unitId: 'cecilia',
      title: '圣印守灯人 · 塞西莉亚',
      fate: '阵亡 · 微光长明',
      text: '温柔的修女倒在了救死扶伤的战场之上，手中仍紧紧攥着那枚守护同伴的银色圣印。',
    });
  } else {
    const ceciliaText =
      rank('尤利安', '塞西莉亚') >= 3
        ? '破除活祭宿命后，塞西莉亚回到大圣堂改革教廷，不再封存禁书，而是与尤利安共同设立战后孤儿院与救济院，为所有在缄默之冬中失去亲人的孩子点亮真正的灯火。'
        : '战后塞西莉亚重返大圣堂担任大司祭，主持为冬歌镇、白榆村与王城所有不分阵营的亡魂举行安魂大典，被百姓尊称为「初晓圣女」。';
    cards.push({ name: '塞西莉亚', unitId: 'cecilia', title: '初晓大司祭 · 塞西莉亚', fate: '存续 · 圣堂守灯人', text: ceciliaText });
  }

  // 7. 菲奥娜
  if (isFallen('菲奥娜')) {
    cards.push({
      name: '菲奥娜',
      unitId: 'fiona',
      title: '凛脊飞翼 · 菲奥娜',
      fate: '阵亡 · 陨落雪峰',
      text: '年少的天马骑士化作凛脊云海间的一片雪羽。芙蕾雅大公在关墙最高处为妹妹竖起了面向南方的银枪碑。',
    });
  } else {
    const fionaText =
      rank('菲奥娜', '雷文') >= 3 && hasRecruit('雷文')
        ? '战后菲奥娜与姐姐芙蕾雅彻底冰释前嫌，废除了凛脊关孤立自保的旧律，出任北境空骑盟使。闲暇时，她常骑着天马追着那名总爱不告而别的黑衣剑客满大陆跑。'
        : '战后菲奥娜正式打破凛脊山脉百年的孤立铁律，成为连接北境雪岭与新联合议会的翼骑统领。正如她所承诺的，她真的载着塞蕾娜飞越了凛脊最美的云海。';
    cards.push({ name: '菲奥娜', unitId: 'fiona', title: '苍穹翼领 · 菲奥娜', fate: '存续 · 凛脊盟使', text: fionaText });
  }

  // 8. 雷文（仅招募时展示专属尾声，未招募则简述雪岭遗恨）
  if (hasRecruit('雷文') || (flags && flags.recruitedRaven)) {
    if (isFallen('雷文')) {
      cards.push({
        name: '雷文',
        unitId: 'raven',
        title: '寒刃剑圣 · 雷文',
        fate: '阵亡 · 寒刃折雪',
        text: '那名嘴上总说「赔本买卖」的无名雇佣兵，最终把自己的命押在了清算冬歌旧账的最后一战。',
      });
    } else {
      cards.push({
        name: '雷文',
        unitId: 'raven',
        title: '霜牙剑圣 · 雷文',
        fate: '存续 · 浪迹北境',
        text: '亲眼看到旧贵族议会垮台、血税账簿公之于众后，雷文把名刀「霜牙」收进旧鞘，在庆功宴当夜便悄悄翻墙离去，只在酒桌上留下一张字条：「酒钱记在团长账上，下个冬天再见。」',
      });
    }
  }

  // 9. 扎哈德（仅招募时展示专属尾声）
  if (hasRecruit('扎哈德') || (flags && flags.recruitedZahad)) {
    if (isFallen('扎哈德')) {
      cards.push({
        name: '扎哈德',
        unitId: 'zahad',
        title: '沙海龙将 · 扎哈德',
        fate: '阵亡 · 铁翼归沙',
        text: '沉沙部族的雄鹰陨落于白曜城下。战后塞蕾娜亲自将《绿洲自治契约》护送回沉沙绿洲，兑现了对他的承诺。',
      });
    } else {
      cards.push({
        name: '扎哈德',
        unitId: 'zahad',
        title: '绿洲龙王 · 扎哈德',
        fate: '存续 · 沉沙自治领主',
        text: '王城水闸拆除那日，清泉重新涌入干涸三十年的沉沙绿洲。扎哈德率飞龙部族与新联合议会缔结百年互市盟约，从此赤沙之上再无铁骑相向，唯有商队驼铃与翱翔的龙翼。',
      });
    }
  }

  return cards;
}

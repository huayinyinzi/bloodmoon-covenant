// 《血月圣契》卡牌数据与暗黑奇幻 SVG 卡面图腾生成器（100% 离线，零外部资源）
'use strict';

window.GAME_DATA = (() => {
  const FACTIONS = {
    undead: {
      id: 'undead',
      name: '亡灵',
      title: '亡灵议会',
      color: '#8b5cf6',
      accent: '#c4b5fd',
      bg: '#1c152b',
      desc: '依靠亡语召唤、牺牲换牌与墓地复活掌控持久战'
    },
    demon: {
      id: 'demon',
      name: '恶魔',
      title: '狱火魔契',
      color: '#e11d48',
      accent: '#fda4af',
      bg: '#2b1219',
      desc: '以自伤为代价换取超模高攻、冲锋爆发与全场灼烧'
    },
    holy: {
      id: 'holy',
      name: '圣光',
      title: '圣光教廷',
      color: '#d97706',
      accent: '#fde68a',
      bg: '#292011',
      desc: '凭借护盾、嘲讽防线与持续治疗稳守反击'
    },
    nature: {
      id: 'nature',
      name: '自然',
      title: '荒野古林',
      color: '#059669',
      accent: '#6ee7b7',
      bg: '#0f261e',
      desc: '通过回合成长、群体增益与林狼铺场滚雪球压制'
    },
    void: {
      id: 'void',
      name: '虚空',
      title: '虚空裂隙',
      color: '#0284c7',
      accent: '#7dd3fc',
      bg: '#0f1f2e',
      desc: '借助弃牌收益、随机奥弹与无视护盾的湮灭掌控变局'
    }
  };

  const KEYWORDS = {
    taunt: { name: '嘲讽', short: '嘲讽', icon: '🛡', desc: '敌方必须优先攻击具有嘲讽的随从' },
    charge: { name: '冲锋', short: '冲锋', icon: '⚡', desc: '上场当回合即可立即发起攻击' },
    deathrattle: { name: '亡语', short: '亡语', icon: '💀', desc: '阵亡时触发特殊效果' },
    lifesteal: { name: '吸血', short: '吸血', icon: '🩸', desc: '造成伤害时为己方英雄恢复等量生命' },
    shield: { name: '护盾', short: '护盾', icon: '✦', desc: '抵挡下一次受到的任意伤害' }
  };

  const TYPE_LABELS = {
    minion: '随从',
    spell: '法术',
    buff: '装备'
  };

  // 25 张不同卡牌（五大阵营 × 5 张：3随从 + 1法术 + 1装备/增益）
  const CARDS = [
    // ========== 亡灵 (Undead) ==========
    {
      id: 'u1',
      name: '墓穴骷髅',
      faction: 'undead',
      type: 'minion',
      cost: 1,
      attack: 2,
      health: 1,
      keywords: ['deathrattle'],
      text: '亡语：召唤1个1/1残骨傀儡。',
      art: 'skull'
    },
    {
      id: 'u2',
      name: '冥河收割者',
      faction: 'undead',
      type: 'minion',
      cost: 3,
      attack: 3,
      health: 3,
      keywords: ['lifesteal'],
      text: '吸血。友方随从阵亡时获+1/+1。',
      art: 'scythe'
    },
    {
      id: 'u3',
      name: '骸骨巨像',
      faction: 'undead',
      type: 'minion',
      cost: 5,
      attack: 4,
      health: 6,
      keywords: ['taunt', 'deathrattle'],
      text: '嘲讽。亡语：随机复活1名阵亡友方随从。',
      art: 'golem'
    },
    {
      id: 'u4',
      name: '灵魂献祭',
      faction: 'undead',
      type: 'spell',
      cost: 2,
      target: 'friendly_minion',
      keywords: [],
      text: '牺牲1名友方随从，抽2张牌并打敌方英雄3血。',
      art: 'ritual'
    },
    {
      id: 'u5',
      name: '死灵法典',
      faction: 'undead',
      type: 'buff',
      cost: 3,
      target: 'friendly_minion',
      keywords: ['deathrattle'],
      text: '友方随从+2/+2并获亡语：打所有敌方随从2血。',
      art: 'tome'
    },

    // ========== 恶魔 (Demon) ==========
    {
      id: 'd1',
      name: '血契小鬼',
      faction: 'demon',
      type: 'minion',
      cost: 1,
      attack: 3,
      health: 2,
      keywords: ['charge'],
      text: '冲锋。入场：对己方英雄造成2点伤害。',
      art: 'imp'
    },
    {
      id: 'd2',
      name: '深渊狂战魔',
      faction: 'demon',
      type: 'minion',
      cost: 3,
      attack: 5,
      health: 4,
      keywords: [],
      text: '入场：对己方英雄造成3点伤害。',
      art: 'berserker'
    },
    {
      id: 'd3',
      name: '狱火领主',
      faction: 'demon',
      type: 'minion',
      cost: 6,
      attack: 7,
      health: 6,
      keywords: ['lifesteal'],
      text: '吸血。入场：对所有其他角色造成2点伤害。',
      art: 'demonlord'
    },
    {
      id: 'd4',
      name: '地狱烈焰',
      faction: 'demon',
      type: 'spell',
      cost: 4,
      target: 'none',
      keywords: [],
      text: '对所有敌方单位造成3点伤害，己方英雄受2伤。',
      art: 'hellfire'
    },
    {
      id: 'd5',
      name: '魔血战刃',
      faction: 'demon',
      type: 'buff',
      cost: 2,
      target: 'friendly_minion',
      keywords: ['charge'],
      text: '友方随从+4/+0并获冲锋，己方英雄受2伤。',
      art: 'blade'
    },

    // ========== 圣光 (Holy) ==========
    {
      id: 'h1',
      name: '圣殿侍从',
      faction: 'holy',
      type: 'minion',
      cost: 1,
      attack: 1,
      health: 2,
      keywords: ['shield'],
      text: '护盾。',
      art: 'acolyte'
    },
    {
      id: 'h2',
      name: '晨曦牧师',
      faction: 'holy',
      type: 'minion',
      cost: 2,
      attack: 2,
      health: 3,
      keywords: [],
      text: '入场：为己方英雄恢复3点生命值。',
      art: 'priest'
    },
    {
      id: 'h3',
      name: '圣盾骑士',
      faction: 'holy',
      type: 'minion',
      cost: 4,
      attack: 3,
      health: 5,
      keywords: ['taunt', 'shield'],
      text: '嘲讽，护盾。',
      art: 'paladin'
    },
    {
      id: 'h4',
      name: '圣光裁决',
      faction: 'holy',
      type: 'spell',
      cost: 3,
      target: 'enemy_any',
      keywords: [],
      text: '对1个敌方目标造成3点伤害，己方英雄回3血。',
      art: 'smite'
    },
    {
      id: 'h5',
      name: '圣洁徽记',
      faction: 'holy',
      type: 'buff',
      cost: 2,
      target: 'friendly_minion',
      keywords: ['shield'],
      text: '使1名友方随从获得+1/+3与护盾。',
      art: 'crest'
    },

    // ========== 自然 (Nature) ==========
    {
      id: 'n1',
      name: '荆棘幼苗',
      faction: 'nature',
      type: 'minion',
      cost: 1,
      attack: 1,
      health: 3,
      keywords: ['taunt'],
      text: '嘲讽。回合结束时获得+1/+1。',
      art: 'sprout'
    },
    {
      id: 'n2',
      name: '林地猎手',
      faction: 'nature',
      type: 'minion',
      cost: 3,
      attack: 3,
      health: 2,
      keywords: ['charge'],
      text: '冲锋。入场：随机1名其他友方随从+1/+1。',
      art: 'hunter'
    },
    {
      id: 'n3',
      name: '古树守护者',
      faction: 'nature',
      type: 'minion',
      cost: 5,
      attack: 4,
      health: 7,
      keywords: ['taunt'],
      text: '嘲讽。回合结束：所有友方随从恢复2生命。',
      art: 'treant'
    },
    {
      id: 'n4',
      name: '野性呼唤',
      faction: 'nature',
      type: 'spell',
      cost: 3,
      target: 'none',
      keywords: [],
      text: '召唤2只2/2林狼，所有友方随从+1/+0。',
      art: 'wolves'
    },
    {
      id: 'n5',
      name: '生命藤甲',
      faction: 'nature',
      type: 'buff',
      cost: 2,
      target: 'friendly_minion',
      keywords: ['taunt'],
      text: '使1名友方随从获得+2/+3与嘲讽。',
      art: 'vine'
    },

    // ========== 虚空 (Void) ==========
    {
      id: 'v1',
      name: '虚空行者',
      faction: 'void',
      type: 'minion',
      cost: 2,
      attack: 2,
      health: 3,
      keywords: ['deathrattle'],
      text: '亡语：随机弃1张手牌，若成功则抽2张牌。',
      art: 'voidwalker'
    },
    {
      id: 'v2',
      name: '裂隙魔导师',
      faction: 'void',
      type: 'minion',
      cost: 4,
      attack: 4,
      health: 4,
      keywords: [],
      text: '入场：向随机敌方角色发射3枚1伤奥弹。',
      art: 'arcanist'
    },
    {
      id: 'v3',
      name: '混沌吞噬者',
      faction: 'void',
      type: 'minion',
      cost: 6,
      attack: 6,
      health: 5,
      keywords: ['charge', 'shield'],
      text: '冲锋，护盾。入场：随机弃1手牌，获+2/+2。',
      art: 'devourer'
    },
    {
      id: 'v4',
      name: '湮灭射线',
      faction: 'void',
      type: 'spell',
      cost: 4,
      target: 'enemy_minion',
      keywords: [],
      text: '消灭1名敌方随从(无视护盾)，随机弃1手牌。',
      art: 'obliterate'
    },
    {
      id: 'v5',
      name: '虚空之眼',
      faction: 'void',
      type: 'buff',
      cost: 2,
      target: 'friendly_minion',
      keywords: [],
      text: '友方随从+2/+1，抽1牌，随机打敌方1目标2血。',
      art: 'voideye'
    }
  ];

  // 衍生物（不计入 25 张主卡池）
  const TOKENS = {
    skeleton_token: {
      id: 'tok_skel',
      name: '残骨傀儡',
      faction: 'undead',
      type: 'minion',
      cost: 1,
      attack: 1,
      health: 1,
      keywords: [],
      text: '由亡语唤起的残骨。',
      art: 'skull'
    },
    wolf_token: {
      id: 'tok_wolf',
      name: '林狼',
      faction: 'nature',
      type: 'minion',
      cost: 2,
      attack: 2,
      health: 2,
      keywords: [],
      text: '响应野性呼唤而来的荒野猎群。',
      art: 'wolves'
    }
  };

  const CARD_MAP = {};
  CARDS.forEach(c => { CARD_MAP[c.id] = c; });

  // 预组牌库（默认「五盟圣契」包含全部 25 种卡 + 5 张低费核心卡 = 30 张）
  const DECK_PRESETS = [
    {
      id: 'all',
      name: '五盟圣契（全25卡）',
      desc: '涵盖全部五大阵营 25 种卡牌的均衡构筑',
      cards: [...CARDS.map(c => c.id), 'u1', 'd1', 'h1', 'n1', 'v1']
    },
    {
      id: 'undead_demon',
      name: '冥狱双契（亡灵+恶魔）',
      desc: '激进自伤爆发与亡语铺场复活的暗黑攻势',
      cards: [
        'u1','u1','u2','u2','u3','u3','u4','u4','u5','u5',
        'd1','d1','d2','d2','d3','d3','d4','d4','d5','d5',
        'v1','v4','v5','h2','n1','n2','u1','d1','u2','d2'
      ]
    },
    {
      id: 'holy_nature',
      name: '圣林壁垒（圣光+自然）',
      desc: '护盾嘲讽防线配合回合持续成长的稳健中速',
      cards: [
        'h1','h1','h2','h2','h3','h3','h4','h4','h5','h5',
        'n1','n1','n2','n2','n3','n3','n4','n4','n5','n5',
        'u2','u3','v2','v5','d3','h1','n1','h2','n4','h3'
      ]
    },
    {
      id: 'void_control',
      name: '裂隙秘术（虚空+法控）',
      desc: '弃牌过牌、奥弹清场与湮灭单解的节奏控制',
      cards: [
        'v1','v1','v2','v2','v3','v3','v4','v4','v5','v5',
        'u1','u4','u5','d1','d4','h2','h3','h4','n1','n4',
        'v1','v2','v4','v5','d3','u3','h1','n2','d5','h5'
      ]
    }
  ];

  // 生成暗黑奇幻风格内联 SVG 卡面图腾
  function getCardArtSVG(artKey, factionId) {
    const f = FACTIONS[factionId] || FACTIONS.undead;
    const c1 = f.color;
    const c2 = f.accent;
    const bg = f.bg;

    const motifs = {
      skull: `<circle cx="50" cy="40" r="18" fill="${c2}" opacity="0.9"/><rect x="40" y="52" width="20" height="10" rx="3" fill="${c2}" opacity="0.85"/><circle cx="43" cy="39" r="4" fill="#0b0812"/><circle cx="57" cy="39" r="4" fill="#0b0812"/><path d="M48 47 L50 43 L52 47 Z" fill="#0b0812"/><path d="M44 57 v5 M50 57 v5 M56 57 v5" stroke="#0b0812" stroke-width="2"/>`,
      scythe: `<path d="M30 70 L66 20" stroke="${c2}" stroke-width="4" stroke-linecap="round"/><path d="M64 21 C42 15, 22 28, 24 44 C34 34, 48 32, 60 32 Z" fill="${c1}" stroke="${c2}" stroke-width="1.5"/>`,
      golem: `<polygon points="50,14 74,30 68,66 32,66 26,30" fill="${c1}" opacity="0.85" stroke="${c2}" stroke-width="2"/><circle cx="41" cy="38" r="4" fill="#fff"/><circle cx="59" cy="38" r="4" fill="#fff"/><path d="M38 54 L62 54" stroke="${c2}" stroke-width="3"/>`,
      ritual: `<circle cx="50" cy="44" r="24" fill="none" stroke="${c2}" stroke-width="2" stroke-dasharray="4 3"/><polygon points="50,22 68,56 32,56" fill="none" stroke="${c1}" stroke-width="2.5"/><circle cx="50" cy="44" r="7" fill="${c2}"/>`,
      tome: `<rect x="28" y="20" width="44" height="48" rx="4" fill="${c1}" stroke="${c2}" stroke-width="2"/><path d="M36 20 v48" stroke="#0b0812" stroke-width="3"/><circle cx="54" cy="44" r="9" fill="none" stroke="${c2}" stroke-width="2"/><path d="M54 35 v18 M45 44 h18" stroke="${c2}" stroke-width="2"/>`,
      imp: `<path d="M32 24 L42 34 L58 34 L68 24 L64 46 L50 64 L36 46 Z" fill="${c1}" stroke="${c2}" stroke-width="2"/><polygon points="40,42 46,45 40,47" fill="#fde047"/><polygon points="60,42 54,45 60,47" fill="#fde047"/>`,
      berserker: `<path d="M26 22 C30 40, 42 40, 50 32 C58 40, 70 40, 74 22 L66 64 L34 64 Z" fill="${c1}" stroke="${c2}" stroke-width="2"/><path d="M38 44 L47 48 M62 44 L53 48" stroke="#fef08a" stroke-width="3"/>`,
      demonlord: `<path d="M22 18 Q36 32 50 24 Q64 32 78 18 L68 58 L50 70 L32 58 Z" fill="${c1}" stroke="${c2}" stroke-width="2"/><circle cx="42" cy="42" r="4" fill="#fef08a"/><circle cx="58" cy="42" r="4" fill="#fef08a"/><path d="M42 55 Q50 49 58 55" stroke="#fef08a" stroke-width="2" fill="none"/>`,
      hellfire: `<path d="M50 14 C68 34, 76 50, 50 68 C24 50, 32 34, 50 14 Z" fill="${c1}"/><path d="M50 28 C60 42, 62 52, 50 64 C38 52, 40 42, 50 28 Z" fill="#fb923c"/><path d="M50 42 C55 50, 55 56, 50 62 C45 56, 45 50, 50 42 Z" fill="#fef08a"/>`,
      blade: `<path d="M26 66 L70 18 L76 24 L36 68 Z" fill="${c2}" stroke="${c1}" stroke-width="2"/><path d="M22 56 L42 74" stroke="${c1}" stroke-width="5" stroke-linecap="round"/>`,
      acolyte: `<path d="M50 16 L72 28 V48 C72 60, 60 68, 50 72 C40 68, 28 60, 28 48 V28 Z" fill="${c1}" stroke="${c2}" stroke-width="2"/><path d="M50 28 v30 M38 42 h24" stroke="${c2}" stroke-width="3.5"/>`,
      priest: `<circle cx="50" cy="42" r="16" fill="${c2}" opacity="0.25"/><circle cx="50" cy="42" r="10" fill="${c2}"/><path d="M50 16 v12 M50 56 v12 M24 42 h12 M64 42 h12" stroke="${c2}" stroke-width="3" stroke-linecap="round"/>`,
      paladin: `<path d="M50 14 L76 26 V48 C76 62, 62 70, 50 74 C38 70, 24 62, 24 48 V26 Z" fill="${c1}" stroke="${c2}" stroke-width="2.5"/><polygon points="50,24 56,40 70,40 58,50 62,64 50,55 38,64 42,50 30,40 44,40" fill="${c2}"/>`,
      smite: `<polygon points="54,12 34,44 48,44 42,72 68,38 52,38" fill="${c2}" stroke="${c1}" stroke-width="2"/>`,
      crest: `<circle cx="50" cy="44" r="22" fill="none" stroke="${c2}" stroke-width="3"/><polygon points="50,22 66,44 50,66 34,44" fill="${c1}" stroke="${c2}" stroke-width="2"/>`,
      sprout: `<path d="M50 68 V34" stroke="${c2}" stroke-width="4" stroke-linecap="round"/><path d="M50 42 C30 36, 26 20, 44 22 C48 26, 50 34, 50 42 Z" fill="${c1}" stroke="${c2}" stroke-width="1.5"/><path d="M50 38 C70 32, 74 16, 56 18 C52 22, 50 30, 50 38 Z" fill="${c2}"/>`,
      hunter: `<path d="M28 62 Q40 24 72 22" fill="none" stroke="${c2}" stroke-width="3"/><path d="M28 62 L72 22" stroke="${c1}" stroke-width="2"/><polygon points="72,22 60,24 68,32" fill="${c2}"/>`,
      treant: `<path d="M36 68 L40 42 L26 26 L38 30 L50 16 L62 30 L74 26 L60 42 L64 68 Z" fill="${c1}" stroke="${c2}" stroke-width="2"/><circle cx="44" cy="44" r="3" fill="#fef08a"/><circle cx="56" cy="44" r="3" fill="#fef08a"/>`,
      wolves: `<polygon points="30,62 36,28 46,38 54,38 64,28 70,62 50,54" fill="${c1}" stroke="${c2}" stroke-width="2"/><circle cx="43" cy="46" r="2.5" fill="#fef08a"/><circle cx="57" cy="46" r="2.5" fill="#fef08a"/>`,
      vine: `<path d="M28 64 C28 32, 72 56, 72 24" fill="none" stroke="${c2}" stroke-width="4" stroke-linecap="round"/><circle cx="36" cy="46" r="6" fill="${c1}"/><circle cx="64" cy="38" r="6" fill="${c1}"/><circle cx="50" cy="42" r="7" fill="${c2}"/>`,
      voidwalker: `<circle cx="50" cy="44" r="22" fill="${c1}" opacity="0.5"/><circle cx="50" cy="44" r="14" fill="#07101c" stroke="${c2}" stroke-width="2"/><circle cx="45" cy="42" r="2.5" fill="${c2}"/><circle cx="55" cy="42" r="2.5" fill="${c2}"/>`,
      arcanist: `<polygon points="50,14 72,58 28,58" fill="${c1}" opacity="0.7" stroke="${c2}" stroke-width="2"/><circle cx="50" cy="38" r="7" fill="${c2}"/><circle cx="30" cy="28" r="4" fill="${c2}"/><circle cx="70" cy="28" r="4" fill="${c2}"/>`,
      devourer: `<circle cx="50" cy="44" r="24" fill="none" stroke="${c1}" stroke-width="4" stroke-dasharray="10 5"/><circle cx="50" cy="44" r="14" fill="${c1}" stroke="${c2}" stroke-width="2"/><circle cx="50" cy="44" r="6" fill="#050912"/>`,
      obliterate: `<path d="M18 68 L82 18" stroke="${c2}" stroke-width="6" stroke-linecap="round"/><path d="M18 68 L82 18" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="50" cy="43" r="14" fill="none" stroke="${c1}" stroke-width="2.5"/>`,
      voideye: `<path d="M18 44 Q50 16 82 44 Q50 72 18 44 Z" fill="${c1}" stroke="${c2}" stroke-width="2"/><circle cx="50" cy="44" r="10" fill="#07101c" stroke="${c2}" stroke-width="2"/><circle cx="50" cy="44" r="4" fill="${c2}"/>`
    };

    const body = motifs[artKey] || motifs.skull;
    return `<svg viewBox="0 0 100 84" class="card-svg-art" aria-hidden="true">
      <defs>
        <radialGradient id="g_${artKey}_${factionId}" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stop-color="${c1}" stop-opacity="0.48"/>
          <stop offset="100%" stop-color="${bg}" stop-opacity="0.98"/>
        </radialGradient>
      </defs>
      <rect width="100" height="84" fill="url(#g_${artKey}_${factionId})"/>
      <circle cx="50" cy="42" r="34" fill="none" stroke="${c2}" stroke-opacity="0.16" stroke-width="1"/>
      ${body}
    </svg>`;
  }

  return {
    FACTIONS,
    KEYWORDS,
    TYPE_LABELS,
    CARDS,
    TOKENS,
    CARD_MAP,
    DECK_PRESETS,
    getCardArtSVG
  };
})();

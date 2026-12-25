/* Rift Wardens — static data: map, towers, enemies, waves, cards, themes */
window.RW = window.RW || {};
(function (RW) {
  'use strict';

  RW.CELL = 48;
  RW.COLS = 20;
  RW.ROWS = 11;
  RW.W = RW.COLS * RW.CELL; // 960
  RW.H = RW.ROWS * RW.CELL; // 528

  /* ---- path (grid coords) ---- */
  RW.PATH_CELLS = [[-1, 2], [4, 2], [4, 8], [9, 8], [9, 2], [14, 2], [14, 8], [19, 8]];
  RW.WAYPOINTS = RW.PATH_CELLS.map(function (p) {
    return { x: (p[0] + 0.5) * RW.CELL, y: (p[1] + 0.5) * RW.CELL };
  });

  RW.pathSet = (function () {
    var s = new Set();
    var pc = RW.PATH_CELLS;
    for (var i = 0; i < pc.length - 1; i++) {
      var c1 = pc[i][0], r1 = pc[i][1], c2 = pc[i + 1][0], r2 = pc[i + 1][1];
      var dc = Math.sign(c2 - c1), dr = Math.sign(r2 - r1);
      var c = c1, r = r1;
      s.add(c + ',' + r);
      var guard = 0;
      while ((c !== c2 || r !== r2) && guard++ < 200) {
        c += dc; r += dr;
        s.add(c + ',' + r);
      }
    }
    return s;
  })();

  RW.pathLength = (function () {
    var len = 0;
    for (var i = 0; i < RW.WAYPOINTS.length - 1; i++) {
      len += Math.hypot(RW.WAYPOINTS[i + 1].x - RW.WAYPOINTS[i].x, RW.WAYPOINTS[i + 1].y - RW.WAYPOINTS[i].y);
    }
    return len;
  })();

  /* ---- towers ---- */
  RW.TOWER_ORDER = ['basic', 'splash', 'slow', 'sniper'];
  RW.TOWERS = {
    basic: {
      icon: '\uD83C\uDFF9',
      cost: 50,
      dmg: 12,
      range: 138,
      cd: 0.45,
      projSpeed: 660,
      kind: 'bullet',
      maxLevel: 4,
      upCost: [55, 95, 150],
      name: { en: 'Archer Tower', ko: '궁수 탑' },
      desc: { en: 'Fast single-target shots. Cheap and reliable.', ko: '빠른 단일 사격. 저렴하고 든든합니다.' }
    },
    splash: {
      icon: '\uD83D\uDCA3',
      cost: 90,
      dmg: 30,
      range: 152,
      cd: 1.05,
      projSpeed: 420,
      kind: 'lob',
      splashR: 56,
      maxLevel: 4,
      upCost: [85, 140, 210],
      name: { en: 'Mortar Bastion', ko: '박격포 진지' },
      desc: { en: 'Lobs shells that explode over a small area.', ko: '포탄을 쏘아 좁은 범위에 폭발 피해를 줍니다.' }
    },
    slow: {
      icon: '\u2744\uFE0F',
      cost: 70,
      dmg: 6,
      range: 126,
      cd: 0.80,
      projSpeed: 560,
      kind: 'frost',
      splashR: 36,
      slow: 0.45,
      slowDur: 1.8,
      maxLevel: 4,
      upCost: [70, 120, 180],
      name: { en: 'Frost Spire', ko: '서리 첨탑' },
      desc: { en: 'Chills enemies, slowing their advance.', ko: '적을 얼려 이동 속도를 늦춥니다.' }
    },
    sniper: {
      icon: '\uD83C\uDFAF',
      cost: 110,
      dmg: 66,
      range: 300,
      cd: 1.55,
      projSpeed: 1600,
      kind: 'beam',
      maxLevel: 4,
      upCost: [110, 180, 260],
      name: { en: 'Railgun Nest', ko: '레일건 둥지' },
      desc: { en: 'Long range, huge single hits.', ko: '긴 사거리에서 강력한 한 발을 꽂습니다.' }
    }
  };

  /* ---- enemies ---- */
  RW.ENEMIES = {
    grunt: { hp: 50, speed: 74, reward: 8, leak: 1, r: 11, name: { en: 'Grunt', ko: '잡졸' } },
    runner: { hp: 32, speed: 130, reward: 7, leak: 1, r: 9, name: { en: 'Runner', ko: '질주병' } },
    brute: { hp: 240, speed: 50, reward: 18, leak: 4, r: 15, name: { en: 'Brute', ko: '중장갑병' } },
    boss: { hp: 1000, speed: 42, reward: 110, leak: 10, r: 24, slowResist: 0.55, name: { en: 'Colossus', ko: '거신' } }
  };

  /* ---- waves (15) ---- */
  RW.WAVES = [
    { g: [{ t: 'grunt', n: 6, gap: 0.9 }] },
    { g: [{ t: 'grunt', n: 9, gap: 0.75 }] },
    { g: [{ t: 'grunt', n: 6, gap: 0.8 }, { t: 'runner', n: 5, gap: 0.7, delay: 1.2 }] },
    { g: [{ t: 'grunt', n: 8, gap: 0.7 }, { t: 'runner', n: 6, gap: 0.6, delay: 1.0 }] },
    { g: [{ t: 'grunt', n: 6, gap: 0.8 }, { t: 'boss', n: 1, gap: 1, delay: 1.6, hp: 800 }] },
    { g: [{ t: 'runner', n: 9, gap: 0.55 }, { t: 'grunt', n: 6, gap: 0.7, delay: 0.8 }] },
    { g: [{ t: 'brute', n: 3, gap: 1.5 }, { t: 'grunt', n: 8, gap: 0.6, delay: 0.7 }] },
    { g: [{ t: 'runner', n: 10, gap: 0.5 }, { t: 'brute', n: 3, gap: 1.3, delay: 1.0 }] },
    { g: [{ t: 'grunt', n: 12, gap: 0.5 }, { t: 'brute', n: 3, gap: 1.3, delay: 1.4 }] },
    { g: [{ t: 'runner', n: 8, gap: 0.5 }, { t: 'boss', n: 1, gap: 1, delay: 1.2, hp: 2400 }] },
    { g: [{ t: 'brute', n: 6, gap: 1.1 }, { t: 'grunt', n: 12, gap: 0.5, delay: 0.8 }] },
    { g: [{ t: 'runner', n: 16, gap: 0.4 }, { t: 'brute', n: 6, gap: 1.0, delay: 1.0 }] },
    { g: [{ t: 'grunt', n: 14, gap: 0.45 }, { t: 'brute', n: 7, gap: 1.0, delay: 1.2 }] },
    { g: [{ t: 'runner', n: 16, gap: 0.4 }, { t: 'brute', n: 5, gap: 1.1, delay: 1.0 }, { t: 'grunt', n: 10, gap: 0.45, delay: 2.2 }] },
    { g: [{ t: 'brute', n: 6, gap: 0.9 }, { t: 'runner', n: 12, gap: 0.4, delay: 0.8 }, { t: 'boss', n: 1, gap: 1, delay: 1.4, hp: 5200 }] }
  ];

  /* ---- cards ---- */
  RW.CARDS = [
    {
      id: 'sharp', type: 'buff', cost: 2, icon: '\u2694\uFE0F', tone: '#ffb35c',
      name: { en: 'Sharpened Bolts', ko: '예리한 볼트' },
      desc: { en: 'All towers deal +20% damage for the rest of the run.', ko: '이번 판 내내 모든 타워 공격력 +20%.' },
      apply: function (g) { g.buffs.dmg *= 1.20; }
    },
    {
      id: 'rapid', type: 'buff', cost: 2, icon: '\u23E9', tone: '#7fd1ff',
      name: { en: 'Rapid Fire', ko: '속사 훈련' },
      desc: { en: 'All towers attack +18% faster.', ko: '모든 타워 공격 속도 +18%.' },
      apply: function (g) { g.buffs.atkSpeed *= 1.18; }
    },
    {
      id: 'sight', type: 'buff', cost: 1, icon: '\uD83D\uDC41\uFE0F', tone: '#9be7c4',
      name: { en: 'Long Sight', ko: '조준경' },
      desc: { en: 'All towers gain +15% range.', ko: '모든 타워 사거리 +15%.' },
      apply: function (g) { g.buffs.range *= 1.15; }
    },
    {
      id: 'frostcore', type: 'buff', cost: 2, icon: '\u2744\uFE0F', tone: '#8ce8ff',
      name: { en: 'Frost Core', ko: '서리 핵' },
      desc: { en: 'Slow towers slow 12% harder and 0.6s longer.', ko: '감속 타워의 감속 효과 +12%, 지속 +0.6초.' },
      apply: function (g) { g.buffs.slowAdd += 0.12; g.buffs.slowDurAdd += 0.6; }
    },
    {
      id: 'blast', type: 'buff', cost: 2, icon: '\uD83D\uDCA5', tone: '#ff9b4a',
      name: { en: 'Bigger Blast', ko: '확산 장약' },
      desc: { en: 'Splash towers: +30% damage and +30% blast radius.', ko: '폭발 타워 공격력 +30%, 폭발 반경 +30%.' },
      apply: function (g) { g.buffs.splash *= 1.30; }
    },
    {
      id: 'sniperfocus', type: 'buff', cost: 2, icon: '\uD83C\uDFAF', tone: '#ffd166',
      name: { en: 'Sniper Focus', ko: '저격 집중' },
      desc: { en: 'Railgun Nest damage +45%.', ko: '레일건 둥지 공격력 +45%.' },
      apply: function (g) { g.buffs.sniperDmg *= 1.45; }
    },
    {
      id: 'bounty', type: 'buff', cost: 2, icon: '\uD83D\uDCB0', tone: '#ffd166',
      name: { en: 'Bounty Hunter', ko: '현상금 사냥꾼' },
      desc: { en: '+2 gold from every kill, permanently.', ko: '모든 처치에서 골드 +2 (영구).' },
      apply: function (g) { g.buffs.bounty += 2; }
    },
    {
      id: 'regen', type: 'buff', cost: 2, icon: '\uD83D\uDD0B', tone: '#9be7c4',
      name: { en: 'Mana Flow', ko: '마나 순환' },
      desc: { en: 'Energy regenerates 25% faster.', ko: '에너지 회복 속도 +25%.' },
      apply: function (g) { g.buffs.regen *= 1.25; }
    },
    {
      id: 'fireball', type: 'ability', cost: 2, icon: '\uD83D\uDD25', tone: '#ff7a45', targeted: true, radius: 86,
      name: { en: 'Fireball', ko: '화염구' },
      desc: { en: 'Tap the map: 110 blast damage in a small area.', ko: '맵을 탭: 좁은 범위에 110 폭발 피해.' },
      cast: function (g, x, y) { g.areaDamage(x, y, 86, 110); }
    },
    {
      id: 'meteor', type: 'ability', cost: 4, icon: '\u2604\uFE0F', tone: '#ff9b4a', targeted: true, radius: 104,
      name: { en: 'Meteor', ko: '유성' },
      desc: { en: 'Tap the map: 280 blast damage in a wide area.', ko: '맵을 탭: 넓은 범위에 280 폭발 피해.' },
      cast: function (g, x, y) { g.areaDamage(x, y, 104, 280); }
    },
    {
      id: 'freeze', type: 'ability', cost: 3, icon: '\uD83E\uDDCA', tone: '#8ce8ff',
      name: { en: 'Freeze Field', ko: '빙결 장판' },
      desc: { en: 'Freeze every enemy on the path for 2.5s.', ko: '경로의 모든 적을 2.5초 동안 얼립니다.' },
      cast: function (g) { g.freezeAll(2.5); }
    },
    {
      id: 'chain', type: 'ability', cost: 3, icon: '\u26A1', tone: '#c9a7ff',
      name: { en: 'Chain Lightning', ko: '연쇄 번개' },
      desc: { en: 'Strike up to 6 enemies for 75 damage each.', ko: '최대 6명의 적에게 각각 75 피해.' },
      cast: function (g) { g.chainLightning(6, 75); }
    },
    {
      id: 'storm', type: 'ability', cost: 4, icon: '\uD83C\uDF29\uFE0F', tone: '#9fb8ff',
      name: { en: 'Storm Call', ko: '폭풍 소환' },
      desc: { en: 'Lightning hits every enemy for 55 damage.', ko: '모든 적에게 55 피해.' },
      cast: function (g) { g.stormAll(55); }
    },
    {
      id: 'overcharge', type: 'ability', cost: 3, icon: '\uD83D\uDD06', tone: '#ffd166',
      name: { en: 'Overcharge', ko: '과충전' },
      desc: { en: 'All towers fire 80% faster for 6 seconds.', ko: '6초 동안 모든 타워 공격 속도 +80%.' },
      cast: function (g) { g.overcharge(6); }
    },
    {
      id: 'goldcache', type: 'resource', cost: 1, icon: '\uD83E\uDE99', tone: '#ffd166',
      name: { en: 'Gold Cache', ko: '금고 발견' },
      desc: { en: 'Gain 80 gold.', ko: '골드 80을 얻습니다.' },
      cast: function (g) { g.addGold(80); }
    },
    {
      id: 'energysurge', type: 'resource', cost: 0, icon: '\u2728', tone: '#9be7c4',
      name: { en: 'Energy Surge', ko: '에너지 폭증' },
      desc: { en: 'Gain 3 energy. Costs nothing.', ko: '에너지 3을 얻습니다. 소모 없음.' },
      cast: function (g) { g.addEnergy(3); }
    },
    {
      id: 'supply', type: 'resource', cost: 1, icon: '\uD83D\uDCE6', tone: '#ffd166',
      name: { en: 'Supply Drop', ko: '보급 투하' },
      desc: { en: 'Gain 50 gold and 1 energy.', ko: '골드 50과 에너지 1을 얻습니다.' },
      cast: function (g) { g.addGold(50); g.addEnergy(1); }
    },
    {
      id: 'warbond', type: 'resource', cost: 2, icon: '\uD83D\uDC8E', tone: '#9fb8ff',
      name: { en: 'War Bonds', ko: '전쟁 채권' },
      desc: { en: 'Gain 150 gold.', ko: '골드 150을 얻습니다.' },
      cast: function (g) { g.addGold(150); }
    },
    {
      id: 'repair', type: 'resource', cost: 3, icon: '\uD83D\uDEE0\uFE0F', tone: '#9be7c4',
      name: { en: 'Repair Kit', ko: '수리 키트' },
      desc: { en: 'Restore 2 base HP (up to 20).', ko: '기지 체력 2 회복 (최대 20).' },
      cast: function (g) { g.repair(2); }
    }
  ];

  RW.CARD_BY_ID = {};
  RW.CARDS.forEach(function (c) { RW.CARD_BY_ID[c.id] = c; });

  RW.START_DECK = ['sharp', 'sharp', 'sharp', 'fireball', 'fireball', 'rapid', 'goldcache', 'freeze', 'chain', 'energysurge'];

  /* ---- themes ---- */
  RW.THEMES = {
    ember: {
      id: 'ember', price: 0, css: { accent: '#ff9b4a', accent2: '#ffd166', bg: '#0c0a0c' },
      name: { en: 'Ember Keep', ko: '잿불 성채' },
      desc: { en: 'The classic burning fortress. Free forever.', ko: '기본 제공되는 불타는 성채 테마. 영원히 무료.' },
      palette: {
        bg1: '#1b1015', bg2: '#08060a', star: '#ffb27a',
        path: '#3a2a24', pathEdge: '#6d4a30', flow: 'rgba(255,170,90,.35)',
        grid: 'rgba(255,196,128,.09)', gridEdge: 'rgba(255,196,128,.16)',
        accent: '#ff9b4a', accent2: '#ffd166', glow: 'rgba(255,150,70,.55)',
        base: '#8b5e3c', baseGlow: '#ffb066', enemy: '#ff5d5d', enemyDark: '#8e2f2f',
        boss: '#ff8a3d', text: '#ffe9d2'
      }
    },
    neon: {
      id: 'neon', price: 2, css: { accent: '#22e0ff', accent2: '#b06bff', bg: '#04101a' },
      name: { en: 'Cyber Neon', ko: '사이버 네온' },
      desc: { en: 'Grid-lit megacity defense. $2 USDC on Base.', ko: '네온 그리드 도시 방어전. Base USDC $2.' },
      palette: {
        bg1: '#061a26', bg2: '#020509', star: '#22e0ff',
        path: '#0b2231', pathEdge: '#1d86a8', flow: 'rgba(34,224,255,.5)',
        grid: 'rgba(80,240,255,.10)', gridEdge: 'rgba(80,240,255,.22)',
        accent: '#22e0ff', accent2: '#b06bff', glow: 'rgba(34,224,255,.55)',
        base: '#0f3d52', baseGlow: '#6cf3ff', enemy: '#ff3d8a', enemyDark: '#7a1e46',
        boss: '#b06bff', text: '#d9fbff'
      }
    },
    obsidian: {
      id: 'obsidian', price: 3, css: { accent: '#a08bff', accent2: '#e7e2ff', bg: '#08070d' },
      name: { en: 'Void Obsidian', ko: '공허 흑요석' },
      desc: { en: 'Black glass and violet rifts. $3 USDC on Base.', ko: '검은 유리와 보랏빛 균열. Base USDC $3.' },
      palette: {
        bg1: '#100e1c', bg2: '#040308', star: '#c8bfff',
        path: '#1c1830', pathEdge: '#4b3f7a', flow: 'rgba(160,139,255,.45)',
        grid: 'rgba(170,150,255,.08)', gridEdge: 'rgba(170,150,255,.18)',
        accent: '#a08bff', accent2: '#e7e2ff', glow: 'rgba(160,139,255,.5)',
        base: '#2a2350', baseGlow: '#b7a6ff', enemy: '#ff6b8b', enemyDark: '#7a2340',
        boss: '#d0b3ff', text: '#f0ecff'
      }
    }
  };
  RW.THEME_ORDER = ['ember', 'neon', 'obsidian'];

  /* ---- payment ---- */
  RW.PAY = {
    address: '0x7e00EB1D9723593FA9368494F745663a19755216',
    usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    chainId: 8453,
    chainName: 'Base',
    rpc: ['https://mainnet.base.org', 'https://base.drpc.org', 'https://1rpc.io/base'],
    productId: 'rift-wardens',
    usedTxKey: 'agentacc.used_tx.v1'
  };
})(window.RW);

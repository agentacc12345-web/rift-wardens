/* Rift Wardens — core simulation + canvas renderer */
window.RW = window.RW || {};
(function (RW) {
  'use strict';

  var CELL = RW.CELL, W = RW.W, H = RW.H, COLS = RW.COLS, ROWS = RW.ROWS;
  var WP = RW.WAYPOINTS;
  var TAU = Math.PI * 2;
  var FONT_STACK = '"Liberation Sans", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  var S = {
    theme: 'ember',
    speed: 1,
    paused: false,
    over: false,
    won: false,
    time: 0,
    wave: 0,
    baseHp: 20,
    maxHp: 20,
    gold: 150,
    energy: 3,
    maxEnergy: 10,
    energyTimer: 0,
    kills: 0,
    score: 0,
    cardsPlayed: 0,
    waveActive: false,
    awaitingDraft: false,
    spawnQueue: [],
    spawnIndex: 0,
    enemies: [],
    towers: [],
    projectiles: [],
    effects: [],
    deckIds: [],
    drawPile: [],
    discard: [],
    hand: [],
    buffs: null,
    selectedType: null,
    selectedTowerId: 0,
    pendingCard: null,
    hover: { c: -1, r: -1, x: -1, y: -1, active: false },
    shake: 0,
    overchargeUntil: 0,
    _draft: [],
    _uid: 1,
    _tid: 1
  };
  RW.state = S;

  var canvas = null, ctx = null, dpr = 1, viewScale = 1;
  var view = { scale: 1, rot: false, cssW: 0, cssH: 0 };
  var stars = [];
  var decorations = [];
  var hooks = {};

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function palette() { return RW.THEMES[S.theme].palette; }

  function cellKey(c, r) { return c + ',' + r; }
  function isBuildable(c, r) {
    return c >= 0 && c < COLS && r >= 0 && r < ROWS && !RW.pathSet.has(cellKey(c, r));
  }
  function cellCenter(c, r) { return { x: (c + 0.5) * CELL, y: (r + 0.5) * CELL }; }
  function cellAt(x, y) {
    return { c: Math.floor(x / CELL), r: Math.floor(y / CELL) };
  }
  function towerAt(c, r) {
    for (var i = 0; i < S.towers.length; i++) {
      if (S.towers[i].c === c && S.towers[i].r === r) return S.towers[i];
    }
    return null;
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ------------------------------------------------------------------ */
  /* setup                                                               */
  /* ------------------------------------------------------------------ */

  function seedScene() {
    stars = [];
    for (var i = 0; i < 70; i++) {
      stars.push({
        x: Math.random() * W, y: Math.random() * H,
        r: rnd(0.6, 1.9), ph: Math.random() * TAU, sp: rnd(0.4, 1.4)
      });
    }
    decorations = [];
    var tries = 0;
    while (decorations.length < 26 && tries++ < 400) {
      var c = Math.floor(Math.random() * COLS), r = Math.floor(Math.random() * ROWS);
      if (!isBuildable(c, r)) continue;
      var oc = cellKey(c, r);
      if (decorations.some(function (d) { return d.key === oc; })) continue;
      decorations.push({ key: oc, c: c, r: r, kind: Math.random() < 0.6 ? 'rock' : 'crystal', s: rnd(0.6, 1.1) });
    }
  }

  function reset(themeId) {
    S.theme = (themeId && RW.THEMES[themeId]) ? themeId : (RW.THEMES[S.theme] ? S.theme : 'ember');
    S.speed = 1;
    S.paused = false;
    S.over = false;
    S.won = false;
    S.time = 0;
    S.wave = 0;
    S.baseHp = 20;
    S.maxHp = 20;
    S.gold = 190;
    S.energy = 3;
    S.maxEnergy = 10;
    S.energyTimer = 0;
    S.kills = 0;
    S.score = 0;
    S.cardsPlayed = 0;
    S.waveActive = false;
    S.awaitingDraft = false;
    S.spawnQueue = [];
    S.spawnIndex = 0;
    S.enemies = [];
    S.towers = [];
    S.projectiles = [];
    S.effects = [];
    S.selectedType = null;
    S.selectedTowerId = 0;
    S.pendingCard = null;
    S.shake = 0;
    S.overchargeUntil = 0;
    S._draft = [];
    S.buffs = { dmg: 1, atkSpeed: 1, range: 1, splash: 1, sniperDmg: 1, slowAdd: 0, slowDurAdd: 0, regen: 1, bounty: 0 };
    S.deckIds = RW.START_DECK.slice();
    S.drawPile = shuffle(S.deckIds.slice());
    S.discard = [];
    S.hand = [];
    drawToHand();
    seedScene();
    startWave(1);
  }

  /* ------------------------------------------------------------------ */
  /* deck / hand                                                         */
  /* ------------------------------------------------------------------ */

  function drawToHand() {
    var guard = 0;
    while (S.hand.length < 5 && guard++ < 30) {
      if (!S.drawPile.length) {
        if (!S.discard.length) break;
        S.drawPile = shuffle(S.discard.slice());
        S.discard = [];
      }
      S.hand.push({ uid: S._uid++, id: S.drawPile.pop() });
    }
  }

  function cardOf(id) { return RW.CARD_BY_ID[id]; }

  function handIndexByUid(uid) {
    for (var i = 0; i < S.hand.length; i++) if (S.hand[i].uid === uid) return i;
    return -1;
  }

  /* ------------------------------------------------------------------ */
  /* waves & enemies                                                     */
  /* ------------------------------------------------------------------ */

  function startWave(n) {
    S.wave = n;
    S.waveActive = true;
    S.awaitingDraft = false;
    S.spawnIndex = 0;
    S.spawnQueue = [];
    var def = RW.WAVES[n - 1];
    if (!def) return;
    var t0 = S.time + 1.3;
    for (var gi = 0; gi < def.g.length; gi++) {
      var g = def.g[gi];
      var at = t0 + (g.delay || 0);
      for (var i = 0; i < g.n; i++) {
        S.spawnQueue.push({ at: at, type: g.t, hp: g.hp || 0 });
        at += g.gap || 0.7;
      }
    }
    S.spawnQueue.sort(function (a, b) { return a.at - b.at; });
    if (n === 5 || n === 10 || n === 15) {
      S.effects.push({ kind: 'flash', t: 0, life: 0.5, color: palette().boss });
      if (hooks.toast) hooks.toast(RW.t('toast.boss'));
    }
    if (hooks.toast) hooks.toast(RW.t('toast.waveStart', { n: n }));
  }

  function spawnEnemy(type, wave, hpOverride) {
    var def = RW.ENEMIES[type];
    if (!def) return null;
    var hp = type === 'boss'
      ? (hpOverride || def.hp)
      : Math.round(def.hp * (1 + 0.37 * (wave - 1)));
    var e = {
      id: S._uid++, type: type, hp: hp, maxHp: hp, r: def.r,
      x: WP[0].x, y: WP[0].y, wp: 0, traveled: 0,
      speed: def.speed * (1 + 0.012 * (wave - 1)),
      reward: def.reward, leak: def.leak,
      slowUntil: 0, slowMul: 1, slowResist: def.slowResist || 0, freezeUntil: 0, hit: 0, dead: false,
      boss: type === 'boss'
    };
    S.enemies.push(e);
    return e;
  }

  function leak(e) {
    if (e.dead) return;
    e.dead = true;
    S.baseHp = Math.max(0, S.baseHp - e.leak);
    S.shake = Math.min(14, 6 + e.leak * 2);
    var p = palette();
    S.effects.push({ kind: 'ring', x: WP[WP.length - 1].x, y: WP[WP.length - 1].y, r0: 10, r1: 90, t: 0, life: 0.6, color: '#ff4d4d' });
    S.effects.push({ kind: 'text', x: WP[WP.length - 1].x - 40, y: WP[WP.length - 1].y - 30, text: '-' + e.leak, t: 0, life: 1.0, color: '#ff6b6b', size: 20 });
    if (S.baseHp <= 0) endGame(false);
  }

  function damageEnemy(e, amount) {
    if (!e || e.dead) return;
    e.hp -= amount;
    e.hit = 0.12;
    if (e.hp <= 0) killEnemy(e);
  }

  /* Chills never stack: the strongest single slow wins. Enemies with slowResist
     (the boss) take at most a 20% speed cut from any slow. */
  function applySlow(e, slow, dur) {
    if (!e || e.dead || !(slow > 0) || !(dur > 0)) return 0;
    var eff = e.slowResist > 0 ? Math.min(0.20, slow * (1 - e.slowResist)) : slow;
    var mul = 1 - eff;
    if (S.time < e.slowUntil) mul = Math.min(e.slowMul, mul);
    e.slowMul = mul;
    e.slowUntil = Math.max(e.slowUntil, S.time + dur);
    return eff;
  }

  function killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    var gold = e.reward + S.buffs.bounty;
    S.gold += gold;
    S.kills += 1;
    S.score += e.boss ? 500 : 20;
    var p = palette();
    S.effects.push({ kind: 'burst', x: e.x, y: e.y, t: 0, life: 0.45, color: e.boss ? p.boss : p.enemy, n: e.boss ? 22 : 8, spread: e.boss ? 130 : 60 });
    S.effects.push({ kind: 'text', x: e.x, y: e.y - 16, text: '+' + gold, t: 0, life: 0.85, color: '#ffd166', size: e.boss ? 22 : 13 });
    if (e.boss) S.shake = Math.min(12, S.shake + 8);
  }

  function areaDamage(x, y, radius, dmg) {
    var p = palette();
    S.effects.push({ kind: 'ring', x: x, y: y, r0: 10, r1: radius, t: 0, life: 0.5, color: p.accent2 });
    S.effects.push({ kind: 'burst', x: x, y: y, t: 0, life: 0.4, color: p.accent, n: 14, spread: radius });
    for (var i = 0; i < S.enemies.length; i++) {
      var e = S.enemies[i];
      if (e.dead) continue;
      if (dist2(e.x, e.y, x, y) <= Math.pow(radius + e.r, 2)) damageEnemy(e, dmg);
    }
  }

  function freezeAll(dur) {
    var p = palette();
    for (var i = 0; i < S.enemies.length; i++) {
      var e = S.enemies[i];
      if (e.dead) continue;
      e.freezeUntil = Math.max(e.freezeUntil, S.time + dur);
      S.effects.push({ kind: 'ring', x: e.x, y: e.y, r0: 4, r1: e.r + 14, t: 0, life: 0.4, color: '#9fe8ff' });
    }
    S.effects.push({ kind: 'flash', t: 0, life: 0.35, color: '#9fe8ff' });
    if (hooks.toast) hooks.toast(RW.t('toast.frozen'));
    void p;
  }

  function chainLightning(count, dmg) {
    var list = S.enemies.filter(function (e) { return !e.dead; })
      .sort(function (a, b) { return b.traveled - a.traveled; }).slice(0, count);
    var p = palette();
    var prev = { x: WP[WP.length - 1].x - 20, y: WP[WP.length - 1].y - 60 };
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      S.effects.push({ kind: 'beam', x1: prev.x, y1: prev.y, x2: e.x, y2: e.y, t: 0, life: 0.22, color: '#c9a7ff', width: 3.5, zig: true });
      damageEnemy(e, dmg);
      prev = { x: e.x, y: e.y };
    }
    S.effects.push({ kind: 'flash', t: 0, life: 0.25, color: p.accent2 });
  }

  function stormAll(dmg) {
    var p = palette();
    for (var i = 0; i < S.enemies.length; i++) {
      var e = S.enemies[i];
      if (e.dead) continue;
      S.effects.push({ kind: 'beam', x1: e.x + rnd(-30, 30), y1: -20, x2: e.x, y2: e.y, t: 0, life: 0.25, color: '#9fb8ff', width: 2.5, zig: true });
      damageEnemy(e, dmg);
    }
    S.effects.push({ kind: 'flash', t: 0, life: 0.3, color: p.accent2 });
  }

  function overcharge(dur) {
    S.overchargeUntil = S.time + dur;
    var p = palette();
    S.effects.push({ kind: 'flash', t: 0, life: 0.35, color: p.accent2 });
  }

  function addGold(n) {
    S.gold += n;
    S.effects.push({ kind: 'text', x: 60, y: 70, text: '+' + n + 'g', t: 0, life: 1.0, color: '#ffd166', size: 16 });
  }
  function addEnergy(n) {
    S.energy = Math.min(S.maxEnergy, S.energy + n);
  }
  function repair(n) {
    S.baseHp = Math.min(S.maxHp, S.baseHp + n);
    S.effects.push({ kind: 'ring', x: WP[WP.length - 1].x, y: WP[WP.length - 1].y, r0: 6, r1: 70, t: 0, life: 0.6, color: '#7dffb0' });
  }

  var cardApi = {
    areaDamage: areaDamage,
    freezeAll: freezeAll,
    chainLightning: chainLightning,
    stormAll: stormAll,
    overcharge: overcharge,
    addGold: addGold,
    addEnergy: addEnergy,
    repair: repair,
    state: S
  };

  /* ------------------------------------------------------------------ */
  /* towers                                                              */
  /* ------------------------------------------------------------------ */

  function towerStats(tw) {
    var def = RW.TOWERS[tw.type];
    var lv = tw.level;
    var dmg = def.dmg * Math.pow(1.50, lv - 1) * S.buffs.dmg;
    var range = def.range * (1 + 0.07 * (lv - 1)) * S.buffs.range;
    var cd = def.cd * Math.pow(0.93, lv - 1) / S.buffs.atkSpeed;
    if (S.time < S.overchargeUntil) cd *= 0.55;
    if (tw.type === 'sniper') dmg *= S.buffs.sniperDmg;
    if (tw.type === 'splash') dmg *= S.buffs.splash;
    return {
      dmg: dmg,
      range: range,
      cd: cd,
      splashR: def.splashR ? def.splashR * (tw.type === 'splash' ? S.buffs.splash : 1) : 0,
      slow: def.slow ? clamp(def.slow + S.buffs.slowAdd, 0, 0.85) : 0,
      slowDur: def.slowDur ? def.slowDur + S.buffs.slowDurAdd : 0,
      projSpeed: def.projSpeed,
      kind: def.kind
    };
  }

  function towerRange(tw) { return towerStats(tw).range; }

  function tryPlace(type, c, r) {
    var def = RW.TOWERS[type];
    if (!def) return { ok: false, code: 'badType' };
    if (!isBuildable(c, r)) return { ok: false, code: 'badTile' };
    if (towerAt(c, r)) return { ok: false, code: 'occupied' };
    if (S.gold < def.cost) return { ok: false, code: 'noGold' };
    var pos = cellCenter(c, r);
    S.gold -= def.cost;
    var tw = {
      id: S._tid++, type: type, c: c, r: r, x: pos.x, y: pos.y,
      level: 1, invested: def.cost, cd: 0, angle: -Math.PI / 2, targetId: 0, recoil: 0
    };
    S.towers.push(tw);
    S.selectedTowerId = tw.id;
    S.selectedType = null;
    S.effects.push({ kind: 'ring', x: pos.x, y: pos.y, r0: 6, r1: CELL * 0.75, t: 0, life: 0.35, color: palette().accent });
    return { ok: true, tower: tw };
  }

  function upgradeCost(tw) {
    var def = RW.TOWERS[tw.type];
    if (!def || tw.level >= def.maxLevel) return 0;
    return def.upCost[tw.level - 1];
  }

  function upgradeTower(id) {
    var tw = null;
    for (var i = 0; i < S.towers.length; i++) if (S.towers[i].id === id) tw = S.towers[i];
    if (!tw) return { ok: false, code: 'noTower' };
    var cost = upgradeCost(tw);
    if (!cost) return { ok: false, code: 'maxLevel' };
    if (S.gold < cost) return { ok: false, code: 'noGold' };
    S.gold -= cost;
    tw.invested += cost;
    tw.level += 1;
    S.effects.push({ kind: 'ring', x: tw.x, y: tw.y, r0: 8, r1: CELL, t: 0, life: 0.45, color: palette().accent2 });
    return { ok: true, tower: tw };
  }

  function sellValue(tw) { return Math.floor(tw.invested * 0.6); }

  function sellTower(id) {
    var idx = -1;
    for (var i = 0; i < S.towers.length; i++) if (S.towers[i].id === id) idx = i;
    if (idx < 0) return { ok: false, code: 'noTower' };
    var tw = S.towers[idx];
    var refund = sellValue(tw);
    S.gold += refund;
    S.towers.splice(idx, 1);
    if (S.selectedTowerId === id) S.selectedTowerId = 0;
    S.effects.push({ kind: 'ring', x: tw.x, y: tw.y, r0: CELL * 0.5, r1: 6, t: 0, life: 0.35, color: '#ffd166' });
    S.effects.push({ kind: 'text', x: tw.x, y: tw.y - 10, text: '+' + refund, t: 0, life: 0.9, color: '#ffd166', size: 14 });
    return { ok: true, gold: refund };
  }

  function findTarget(tw, range) {
    var best = null, bestTravel = -1, r2 = range * range;
    for (var i = 0; i < S.enemies.length; i++) {
      var e = S.enemies[i];
      if (e.dead) continue;
      if (dist2(e.x, e.y, tw.x, tw.y) <= r2 && e.traveled > bestTravel) {
        bestTravel = e.traveled; best = e;
      }
    }
    return best;
  }

  function fire(tw, st, target) {
    tw.recoil = 0.12;
    if (st.kind === 'beam') {
      S.effects.push({ kind: 'beam', x1: tw.x, y1: tw.y, x2: target.x, y2: target.y, t: 0, life: 0.16, color: '#ffd166', width: 3 });
      damageEnemy(target, st.dmg);
      S.effects.push({ kind: 'burst', x: target.x, y: target.y, t: 0, life: 0.25, color: '#ffe9b0', n: 5, spread: 26 });
      return;
    }
    if (st.kind === 'lob') {
      S.projectiles.push({
        kind: 'lob', x: tw.x, y: tw.y, sx: tw.x, sy: tw.y,
        tx: target.x, ty: target.y, t: 0, dur: Math.max(0.25, Math.hypot(target.x - tw.x, target.y - tw.y) / st.projSpeed),
        dmg: st.dmg, splashR: st.splashR, color: '#ffb35c'
      });
      return;
    }
    S.projectiles.push({
      kind: st.kind, x: tw.x, y: tw.y, targetId: target.id, speed: st.projSpeed,
      dmg: st.dmg, splashR: st.splashR, slow: st.slow, slowDur: st.slowDur,
      color: st.kind === 'frost' ? '#8ce8ff' : '#bfe9ff'
    });
  }

  /* ------------------------------------------------------------------ */
  /* update                                                              */
  /* ------------------------------------------------------------------ */

  function update(dt) {
    if (S.over) return;
    S.time += dt;
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 22);
    if (S.overchargeUntil && S.time > S.overchargeUntil) S.overchargeUntil = 0;

    /* energy */
    if (S.energy < S.maxEnergy) {
      S.energyTimer += dt * S.buffs.regen;
      if (S.energyTimer >= 3) { S.energyTimer = 0; S.energy += 1; }
    } else {
      S.energyTimer = 0;
    }

    /* spawns */
    while (S.spawnIndex < S.spawnQueue.length && S.spawnQueue[S.spawnIndex].at <= S.time) {
      var q = S.spawnQueue[S.spawnIndex++];
      spawnEnemy(q.type, S.wave, q.hp);
    }

    /* enemies */
    for (var i = 0; i < S.enemies.length; i++) {
      var e = S.enemies[i];
      if (e.dead) continue;
      if (e.hit > 0) e.hit = Math.max(0, e.hit - dt);
      moveEnemy(e, dt);
    }

    /* towers */
    for (var t = 0; t < S.towers.length; t++) {
      var tw = S.towers[t];
      if (tw.recoil > 0) tw.recoil = Math.max(0, tw.recoil - dt);
      tw.cd -= dt;
      var st = towerStats(tw);
      var target = null;
      if (tw.targetId) {
        for (var k = 0; k < S.enemies.length; k++) {
          var cand = S.enemies[k];
          if (cand.id === tw.targetId && !cand.dead) { target = cand; break; }
        }
        if (target && dist2(target.x, target.y, tw.x, tw.y) > st.range * st.range) target = null;
      }
      if (!target) {
        target = findTarget(tw, st.range);
        tw.targetId = target ? target.id : 0;
      }
      if (target) tw.angle = Math.atan2(target.y - tw.y, target.x - tw.x);
      if (tw.cd <= 0 && target) {
        fire(tw, st, target);
        tw.cd = st.cd;
      }
      if (tw.cd < -0.4) tw.cd = 0;
    }

    /* projectiles */
    for (var pi = S.projectiles.length - 1; pi >= 0; pi--) {
      var pr = S.projectiles[pi];
      if (pr.kind === 'lob') {
        pr.t += dt;
        var f = clamp(pr.t / pr.dur, 0, 1);
        pr.x = pr.sx + (pr.tx - pr.sx) * f;
        pr.y = pr.sy + (pr.ty - pr.sy) * f;
        pr.z = Math.sin(f * Math.PI) * 46;
        if (f >= 1) {
          areaDamage(pr.tx, pr.ty, pr.splashR, pr.dmg);
          S.projectiles.splice(pi, 1);
        }
        continue;
      }
      var te = null;
      for (var ei = 0; ei < S.enemies.length; ei++) {
        if (S.enemies[ei].id === pr.targetId) { te = S.enemies[ei]; break; }
      }
      if (!te || te.dead) { S.projectiles.splice(pi, 1); continue; }
      var dx = te.x - pr.x, dy = te.y - pr.y;
      var d = Math.hypot(dx, dy);
      var step = pr.speed * dt;
      if (d <= step || d < 2) {
        if (pr.kind === 'frost') {
          areaDamage(te.x, te.y, pr.splashR, pr.dmg);
          for (var sj = 0; sj < S.enemies.length; sj++) {
            var se = S.enemies[sj];
            if (se.dead) continue;
            if (dist2(se.x, se.y, te.x, te.y) <= Math.pow(pr.splashR + se.r, 2)) {
              applySlow(se, pr.slow, pr.slowDur);
            }
          }
          S.effects.push({ kind: 'ring', x: te.x, y: te.y, r0: 3, r1: pr.splashR, t: 0, life: 0.3, color: '#8ce8ff' });
        } else {
          damageEnemy(te, pr.dmg);
          S.effects.push({ kind: 'burst', x: te.x, y: te.y, t: 0, life: 0.18, color: pr.color, n: 3, spread: 14 });
        }
        S.projectiles.splice(pi, 1);
        continue;
      }
      pr.x += dx / d * step;
      pr.y += dy / d * step;
      pr.angle = Math.atan2(dy, dx);
    }

    /* effects */
    for (var xi = S.effects.length - 1; xi >= 0; xi--) {
      var ef = S.effects[xi];
      ef.t += dt;
      if (ef.t >= ef.life) S.effects.splice(xi, 1);
    }

    /* cleanup dead */
    if (S.enemies.length && S.enemies.some(function (en) { return en.dead; })) {
      S.enemies = S.enemies.filter(function (en) { return !en.dead; });
    }

    /* wave complete */
    if (S.waveActive && !S.over && S.spawnIndex >= S.spawnQueue.length && S.enemies.length === 0) {
      onWaveCleared();
    }
  }

  function moveEnemy(e, dt) {
    var sp = e.speed;
    if (S.time < e.freezeUntil) sp = 0;
    else if (S.time < e.slowUntil) sp *= e.slowMul;
    var remaining = sp * dt;
    var guard = 0;
    while (remaining > 0 && e.wp < WP.length - 1 && guard++ < 50) {
      var tgt = WP[e.wp + 1];
      var dx = tgt.x - e.x, dy = tgt.y - e.y;
      var d = Math.hypot(dx, dy);
      if (d <= remaining) {
        e.x = tgt.x; e.y = tgt.y; e.traveled += d; remaining -= d; e.wp++;
      } else {
        e.x += dx / d * remaining;
        e.y += dy / d * remaining;
        e.traveled += remaining;
        remaining = 0;
      }
    }
    if (e.wp >= WP.length - 1) leak(e);
  }

  function onWaveCleared() {
    S.waveActive = false;
    var bonus = 15 + S.wave * 4;
    S.gold += bonus;
    S.score += 250 + S.wave * 60;
    S.effects.push({ kind: 'text', x: 90, y: 90, text: '+' + bonus + 'g', t: 0, life: 1.1, color: '#ffd166', size: 16 });
    if (S.wave >= 15) { endGame(true); return; }
    S.awaitingDraft = true;
    S.pendingCard = null;
    S.selectedType = null;
    if (hooks.draft) hooks.draft(S.wave);
  }

  function draftOptions(n) {
    var pool = RW.CARDS.slice();
    var out = [];
    while (out.length < 3 && pool.length) {
      var idx = Math.floor(Math.random() * pool.length);
      out.push(pool.splice(idx, 1)[0].id);
    }
    return out;
  }

  function chooseDraftCard(id) {
    if (!S.awaitingDraft) return { ok: false, code: 'notDrafting' };
    if (!RW.CARD_BY_ID[id]) return { ok: false, code: 'badCard' };
    S.deckIds.push(id);
    S.drawPile.push(id);
    shuffle(S.drawPile);
    S._draft = [];
    S.awaitingDraft = false;
    startWave(S.wave + 1);
    return { ok: true };
  }

  function endGame(won) {
    if (S.over) return;
    S.over = true;
    S.won = !!won;
    S.waveActive = false;
    S.awaitingDraft = false;
    S.pendingCard = null;
    S.score = computeScore();
    if (hooks.over) hooks.over(S.won);
  }

  function computeScore() {
    return Math.round(S.kills * 12 + S.wave * 300 + S.baseHp * 120 + Math.max(0, S.gold) * 0.8);
  }

  /* ------------------------------------------------------------------ */
  /* card interaction                                                    */
  /* ------------------------------------------------------------------ */

  function cardState(uid) {
    var i = handIndexByUid(uid);
    if (i < 0) return null;
    var card = cardOf(S.hand[i].id);
    return { index: i, card: card };
  }

  function armCard(uid) {
    var cs = cardState(uid);
    if (!cs) return { ok: false, code: 'notInHand' };
    if (S.energy < cs.card.cost) return { ok: false, code: 'noEnergy' };
    if (cs.card.targeted) {
      S.pendingCard = { uid: uid, id: cs.card.id };
      S.selectedType = null;
      return { ok: true, targeted: true };
    }
    return useCard(uid);
  }

  function useCard(uid, x, y) {
    var cs = cardState(uid);
    if (!cs) return { ok: false, code: 'notInHand' };
    var card = cs.card;
    if (S.energy < card.cost) return { ok: false, code: 'noEnergy' };
    if (card.targeted && (typeof x !== 'number' || typeof y !== 'number')) return { ok: false, code: 'needTarget' };
    S.energy -= card.cost;
    S.hand.splice(cs.index, 1);
    S.discard.push(card.id);
    S.cardsPlayed += 1;
    drawToHand();
    if (S.pendingCard && S.pendingCard.uid === uid) S.pendingCard = null;
    if (card.targeted) card.cast(cardApi, x, y); else card.cast(cardApi);
    return { ok: true };
  }

  function cancelPending() { S.pendingCard = null; }

  /* ------------------------------------------------------------------ */
  /* speed / pause / theme                                               */
  /* ------------------------------------------------------------------ */

  function setSpeed(n) {
    S.speed = (n === 2) ? 2 : 1;
    S.paused = false;
  }
  function setPaused(v) {
    S.paused = !!v;
    if (S.paused) S.pendingCard = null;
  }
  function togglePause() { setPaused(!S.paused); }
  function setTheme(id) {
    if (!RW.THEMES[id]) return;
    S.theme = id;
    seedScene();
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  function resize() {
    if (!canvas) return;
    var rect = canvas.parentElement.getBoundingClientRect();
    var availW = Math.max(120, rect.width);
    var availH = Math.max(120, rect.height);
    /* portrait screens: rotate the world 90° so the map fills the tall view and tiles stay thumb-sized */
    var rot = (availH / availW) > (H / W) * 1.02;
    var worldW = rot ? H : W, worldH = rot ? W : H;
    var scale = Math.min(availW / worldW, availH / worldH);
    view.scale = scale;
    view.rot = rot;
    viewScale = scale;
    var cssW = Math.floor(worldW * scale), cssH = Math.floor(worldH * scale);
    view.cssW = cssW; view.cssH = cssH;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  function toLogical(clientX, clientY) {
    if (!canvas) return { x: 0, y: 0 };
    var r = canvas.getBoundingClientRect();
    var fx = (clientX - r.left) / Math.max(1, r.width);
    var fy = (clientY - r.top) / Math.max(1, r.height);
    if (view.rot) {
      /* screen = (H - y, x) * scale */
      return { x: fy * W, y: (1 - fx) * H };
    }
    return { x: fx * W, y: fy * H };
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawBackground(p) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, p.bg1);
    g.addColorStop(1, p.bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    var rg = ctx.createRadialGradient(W * 0.5, H * 0.5, 30, W * 0.5, H * 0.5, W * 0.7);
    rg.addColorStop(0, 'rgba(255,255,255,0.045)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.45 + 0.55 * Math.sin(S.time * s.sp + s.ph);
      ctx.globalAlpha = 0.16 + 0.34 * tw;
      ctx.fillStyle = p.star;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function strokePath(p) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(WP[0].x, WP[0].y);
    for (var i = 1; i < WP.length; i++) ctx.lineTo(WP[i].x, WP[i].y);
    ctx.strokeStyle = p.pathEdge;
    ctx.lineWidth = CELL * 0.94;
    ctx.stroke();
    ctx.strokeStyle = p.path;
    ctx.lineWidth = CELL * 0.74;
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([12, 16]);
    ctx.lineDashOffset = -S.time * 34;
    ctx.strokeStyle = p.flow;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  function drawGrid(p) {
    for (var c = 0; c < COLS; c++) {
      for (var r = 0; r < ROWS; r++) {
        if (!isBuildable(c, r)) continue;
        var x = c * CELL, y = r * CELL;
        ctx.fillStyle = p.grid;
        roundRect(ctx, x + 4, y + 4, CELL - 8, CELL - 8, 6);
        ctx.fill();
        ctx.strokeStyle = p.gridEdge;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function drawDecor(p) {
    for (var i = 0; i < decorations.length; i++) {
      var d = decorations[i];
      var pos = cellCenter(d.c, d.r);
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.globalAlpha = 0.55;
      if (d.kind === 'rock') {
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.beginPath();
        ctx.moveTo(-9 * d.s, 7 * d.s);
        ctx.lineTo(-3 * d.s, -7 * d.s);
        ctx.lineTo(7 * d.s, -3 * d.s);
        ctx.lineTo(8 * d.s, 6 * d.s);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = p.accent;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -9 * d.s);
        ctx.lineTo(5 * d.s, 0);
        ctx.lineTo(0, 9 * d.s);
        ctx.lineTo(-5 * d.s, 0);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawBase(p) {
    var bx = WP[WP.length - 1].x, by = WP[WP.length - 1].y;
    var hpFrac = S.baseHp / S.maxHp;
    ctx.save();
    ctx.translate(bx - 4, by);
    var glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 90);
    glow.addColorStop(0, p.baseGlow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.20 + 0.14 * Math.sin(S.time * 2.2) + (hpFrac < 0.4 ? 0.12 : 0);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 90, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = p.base;
    roundRect(ctx, -34, -46, 58, 92, 8);
    ctx.fill();
    ctx.strokeStyle = p.baseGlow;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, -16, -20, 26, 54, 5);
    ctx.fill();

    ctx.fillStyle = p.baseGlow;
    ctx.globalAlpha = 0.8 + 0.2 * Math.sin(S.time * 3);
    ctx.beginPath();
    ctx.arc(0, -30, 8, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;

    /* hp bar */
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, -34, -62, 58, 8, 4);
    ctx.fill();
    ctx.fillStyle = hpFrac > 0.5 ? '#5ee08a' : (hpFrac > 0.25 ? '#ffd166' : '#ff5d5d');
    roundRect(ctx, -34, -62, Math.max(2, 58 * hpFrac), 8, 4);
    ctx.fill();
    ctx.restore();
  }

  function drawTower(tw, p) {
    var st = towerStats(tw);
    ctx.save();
    ctx.translate(tw.x, tw.y);

    var sel = S.selectedTowerId === tw.id;
    if (sel) {
      ctx.beginPath();
      ctx.arc(0, 0, st.range, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.fill();
      ctx.strokeStyle = p.accent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 20, 8, 0, 0, TAU);
    ctx.fill();

    var recoil = tw.recoil > 0 ? 2.2 : 0;
    ctx.rotate(tw.angle);
    ctx.translate(-recoil, 0);

    if (tw.type === 'basic') {
      ctx.fillStyle = '#3b4a63';
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
      ctx.strokeStyle = p.accent; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = p.accent2;
      ctx.fillRect(2, -3.5, 20, 7);
      ctx.fillStyle = '#dfefff';
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
    } else if (tw.type === 'splash') {
      ctx.fillStyle = '#4a3b33';
      roundRect(ctx, -16, -16, 32, 32, 6); ctx.fill();
      ctx.strokeStyle = p.accent; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#6d5341';
      roundRect(ctx, 2, -6, 20, 12, 4); ctx.fill();
      ctx.fillStyle = p.accent2;
      ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, TAU); ctx.fill();
    } else if (tw.type === 'slow') {
      ctx.fillStyle = '#243a4a';
      ctx.beginPath();
      for (var i = 0; i < 6; i++) {
        var a = i / 6 * TAU - Math.PI / 2;
        var px = Math.cos(a) * 16, py = Math.sin(a) * 16;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8ce8ff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.save();
      ctx.rotate(-tw.angle + S.time * 0.9);
      ctx.fillStyle = '#c8f6ff';
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(7, 0); ctx.lineTo(0, 10); ctx.lineTo(-7, 0);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#33322e';
      roundRect(ctx, -14, -14, 28, 28, 4); ctx.fill();
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#6b6656';
      ctx.fillRect(2, -3, 34, 6);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(28, -4.5, 6, 9);
    }
    ctx.restore();

    /* level pips */
    var pipColor = p.accent2;
    for (var l = 0; l < tw.level; l++) {
      ctx.fillStyle = pipColor;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(tw.x - (tw.level - 1) * 4 + l * 8, tw.y + 21, 2.4, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function enemyAngle(e) {
    var t = WP[Math.min(e.wp + 1, WP.length - 1)];
    return Math.atan2(t.y - e.y, t.x - e.x);
  }

  function drawEnemy(e, p) {
    var frozen = S.time < e.freezeUntil;
    var slowed = !frozen && S.time < e.slowUntil;
    ctx.save();
    ctx.translate(e.x, e.y);

    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(0, e.r * 0.7, e.r * 0.95, e.r * 0.42, 0, 0, TAU);
    ctx.fill();

    if (e.type === 'runner') {
      var a = enemyAngle(e);
      ctx.rotate(a);
      ctx.fillStyle = e.hit > 0 ? '#ffffff' : p.enemy;
      ctx.beginPath();
      ctx.moveTo(e.r * 1.15, 0);
      ctx.lineTo(-e.r * 0.8, e.r * 0.85);
      ctx.lineTo(-e.r * 0.45, 0);
      ctx.lineTo(-e.r * 0.8, -e.r * 0.85);
      ctx.closePath();
      ctx.fill();
    } else if (e.type === 'brute') {
      ctx.fillStyle = e.hit > 0 ? '#ffffff' : p.enemyDark;
      roundRect(ctx, -e.r, -e.r, e.r * 2, e.r * 2, 5);
      ctx.fill();
      ctx.strokeStyle = p.enemy;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(-e.r * 0.7, -e.r * 0.15, e.r * 1.4, 3);
    } else if (e.type === 'boss') {
      ctx.save();
      ctx.rotate(S.time * 0.5);
      ctx.strokeStyle = p.boss;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.5;
      for (var s = 0; s < 8; s++) {
        var aa = s / 8 * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(aa) * (e.r + 3), Math.sin(aa) * (e.r + 3));
        ctx.lineTo(Math.cos(aa) * (e.r + 13), Math.sin(aa) * (e.r + 13));
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.fillStyle = e.hit > 0 ? '#ffffff' : p.enemyDark;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = p.boss; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = p.boss;
      ctx.beginPath(); ctx.arc(0, 0, e.r * 0.42, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = e.hit > 0 ? '#ffffff' : p.enemy;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = p.enemyDark; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.arc(-e.r * 0.3, -e.r * 0.15, 2, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(e.r * 0.3, -e.r * 0.15, 2, 0, TAU); ctx.fill();
    }

    if (slowed) {
      ctx.strokeStyle = 'rgba(140,232,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, e.r + 3, 0, TAU); ctx.stroke();
    }
    if (frozen) {
      ctx.fillStyle = 'rgba(159,232,255,0.42)';
      ctx.beginPath(); ctx.arc(0, 0, e.r + 3, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(220,250,255,0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-e.r, 0); ctx.lineTo(e.r, 0);
      ctx.moveTo(0, -e.r); ctx.lineTo(0, e.r);
      ctx.stroke();
    }
    ctx.restore();

    /* hp bar */
    var w = e.boss ? 56 : Math.max(22, e.r * 2.1);
    var frac = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, e.x - w / 2, e.y - e.r - 12, w, 4.5, 2);
    ctx.fill();
    ctx.fillStyle = frac > 0.5 ? '#7dffb0' : (frac > 0.22 ? '#ffd166' : '#ff5d5d');
    roundRect(ctx, e.x - w / 2, e.y - e.r - 12, Math.max(2, w * frac), 4.5, 2);
    ctx.fill();
  }

  function drawProjectiles(p) {
    for (var i = 0; i < S.projectiles.length; i++) {
      var pr = S.projectiles[i];
      if (pr.kind === 'lob') {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(pr.x, pr.y, 5, 2.5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y - (pr.z || 0), 4.5, 0, TAU);
        ctx.fill();
        continue;
      }
      var ang = pr.angle || 0;
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = pr.kind === 'frost' ? 3 : 2.4;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(pr.x - Math.cos(ang) * 9, pr.y - Math.sin(ang) * 9);
      ctx.lineTo(pr.x, pr.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    void p;
  }

  function drawEffects(p) {
    for (var i = 0; i < S.effects.length; i++) {
      var ef = S.effects[i];
      var f = clamp(ef.t / ef.life, 0, 1);
      if (ef.kind === 'ring') {
        var r = ef.r0 + (ef.r1 - ef.r0) * f;
        ctx.globalAlpha = (1 - f) * 0.85;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 2 + 2 * (1 - f);
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, Math.max(1, r), 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (ef.kind === 'burst') {
        for (var n = 0; n < ef.n; n++) {
          var a = (n / ef.n) * TAU + (n % 3) * 0.4;
          var d = ef.spread * f;
          ctx.globalAlpha = 1 - f;
          ctx.fillStyle = ef.color;
          ctx.beginPath();
          ctx.arc(ef.x + Math.cos(a) * d, ef.y + Math.sin(a) * d, 2.2 * (1 - f) + 0.6, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (ef.kind === 'beam') {
        ctx.globalAlpha = 1 - f;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = ef.width || 2;
        ctx.beginPath();
        if (ef.zig) {
          var segs = 6;
          ctx.moveTo(ef.x1, ef.y1);
          for (var s = 1; s < segs; s++) {
            var t = s / segs;
            var mx = ef.x1 + (ef.x2 - ef.x1) * t + (Math.random() - 0.5) * 18;
            var my = ef.y1 + (ef.y2 - ef.y1) * t + (Math.random() - 0.5) * 18;
            ctx.lineTo(mx, my);
          }
          ctx.lineTo(ef.x2, ef.y2);
        } else {
          ctx.moveTo(ef.x1, ef.y1);
          ctx.lineTo(ef.x2, ef.y2);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (ef.kind === 'text') {
        ctx.globalAlpha = 1 - f;
        ctx.fillStyle = ef.color;
        ctx.font = '700 ' + (ef.size || 14) + 'px ' + FONT_STACK;
        ctx.textAlign = 'center';
        ctx.save();
        ctx.translate(ef.x, ef.y - f * 26);
        if (view.rot) ctx.rotate(-Math.PI / 2);
        ctx.fillText(ef.text, 0, 0);
        ctx.restore();
        ctx.globalAlpha = 1;
        ctx.textAlign = 'left';
      } else if (ef.kind === 'flash') {
        ctx.globalAlpha = (1 - f) * 0.35;
        ctx.fillStyle = ef.color;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
    }
    void p;
  }

  function drawCursor(p) {
    if (S.over || S.awaitingDraft) return;
    var h = S.hover;
    if (S.pendingCard) {
      var card = RW.CARD_BY_ID[S.pendingCard.id];
      if (h.active && card) {
        var rad = card.radius || (card.targeted ? 80 : 40);
        ctx.strokeStyle = card.tone || p.accent;
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 7]);
        ctx.beginPath(); ctx.arc(h.x, h.y, rad, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fill();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
      return;
    }
    if (!S.selectedType) return;
    var cell = { c: Math.floor(h.x / CELL), r: Math.floor(h.y / CELL) };
    if (!h.active) return;
    var okCell = isBuildable(cell.c, cell.r) && !towerAt(cell.c, cell.r);
    var pos = cellCenter(cell.c, cell.r);
    var def = RW.TOWERS[S.selectedType];
    if (!def) return;
    var lvlRange = def.range;
    ctx.fillStyle = okCell ? 'rgba(120,255,170,0.16)' : 'rgba(255,90,90,0.16)';
    roundRect(ctx, cell.c * CELL + 3, cell.r * CELL + 3, CELL - 6, CELL - 6, 6);
    ctx.fill();
    ctx.strokeStyle = okCell ? 'rgba(120,255,170,0.8)' : 'rgba(255,90,90,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (okCell) {
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, lvlRange, 0, TAU);
      ctx.strokeStyle = p.accent;
      ctx.globalAlpha = 0.35;
      ctx.setLineDash([5, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }

  function draw() {
    if (!ctx) return;
    var p = palette();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, 0, 0);
    ctx.save();
    if (view.rot) {
      ctx.translate(H, 0);
      ctx.rotate(Math.PI / 2);
    }
    if (S.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
    }
    drawBackground(p);
    drawGrid(p);
    drawDecor(p);
    strokePath(p);
    drawBase(p);
    for (var i = 0; i < S.towers.length; i++) drawTower(S.towers[i], p);
    for (var j = 0; j < S.enemies.length; j++) if (!S.enemies[j].dead) drawEnemy(S.enemies[j], p);
    drawProjectiles(p);
    drawEffects(p);
    drawCursor(p);
    ctx.restore();

    if (S.over) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 0, W, H);
    }
    void p;
  }

  /* ------------------------------------------------------------------ */
  /* loop                                                                */
  /* ------------------------------------------------------------------ */

  var lastTs = 0, acc = 0, rafId = 0;

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var real = Math.min(0.08, (ts - lastTs) / 1000);
    lastTs = ts;
    if (!S.paused && !S.over && !S.awaitingDraft) {
      acc += real * S.speed;
      var guard = 0;
      while (acc >= 1 / 60 && guard++ < 40) {
        update(1 / 60);
        acc -= 1 / 60;
      }
    } else {
      acc = 0;
    }
    draw();
    if (hooks.sync) hooks.sync();
    rafId = requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ */
  /* public API                                                          */
  /* ------------------------------------------------------------------ */

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d', { alpha: false });
    window.addEventListener('resize', resize);
    if (window.ResizeObserver) {
      new ResizeObserver(function () { resize(); }).observe(canvas.parentElement);
    }
    resize();
    reset(S.theme);
    lastTs = 0;
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  function snapshot() {
    return {
      wave: S.wave, baseHp: S.baseHp, gold: Math.round(S.gold), energy: S.energy,
      kills: S.kills, score: Math.round(S.score), over: S.over, won: S.won,
      paused: S.paused, speed: S.speed, awaitingDraft: S.awaitingDraft,
      towers: S.towers.length, enemies: S.enemies.length,
      hand: S.hand.map(function (c) { return c.id; }),
      deck: S.deckIds.length, theme: S.theme,
      pending: S.pendingCard ? S.pendingCard.id : null,
      time: Math.round(S.time * 10) / 10
    };
  }

  RW.game = {
    init: init,
    reset: reset,
    state: S,
    update: update,
    draw: draw,
    resize: resize,
    toLogical: toLogical,
    snapshot: snapshot,
    tryPlace: tryPlace,
    upgradeTower: upgradeTower,
    sellTower: sellTower,
    upgradeCost: upgradeCost,
    sellValue: sellValue,
    towerAt: towerAt,
    towerStats: towerStats,
    towerRange: towerRange,
    cellAt: cellAt,
    cellCenter: cellCenter,
    isBuildable: isBuildable,
    armCard: armCard,
    useCard: useCard,
    cancelPending: cancelPending,
    chooseDraftCard: chooseDraftCard,
    draftOptions: draftOptions,
    setSpeed: setSpeed,
    setPaused: setPaused,
    togglePause: togglePause,
    setTheme: setTheme,
    cardOf: cardOf,
    computeScore: computeScore,
    hooks: hooks,
    startWave: startWave,
    cardState: cardState
  };

  /* QA hooks — only when ?qa=1 (used by the automated play-test, not in normal play) */
  try {
    if (new URLSearchParams(window.location.search).get('qa') === '1') {
      window.__td = {
        state: snapshot,
        place: function (type, c, r) { return tryPlace(type, c, r); },
        upgrade: function (id) { return upgradeTower(id); },
        sell: function (id) { return sellTower(id); },
        arm: function (uid) { return armCard(uid); },
        card: function (uid, x, y) { return useCard(uid, x, y); },
        hand: function () { return S.hand.slice(); },
        choose: function (id) { return chooseDraftCard(id); },
        draft: function () { return S._draft.slice(); },
        speed: function (n) { setSpeed(n); },
        pause: function (v) { setPaused(v); },
        advance: function (sec) { var n = Math.round(sec * 60); for (var i = 0; i < n; i++) update(1 / 60); },
        spawn: function (type, wave, hp) { return spawnEnemy(type, wave || 1, hp); },
        slowAt: function (i, slow, dur) { var e = S.enemies[i]; return e ? applySlow(e, slow, dur) : null; },
        skipWave: function () {
          S.spawnQueue = []; S.spawnIndex = 0;
          for (var i = 0; i < S.enemies.length; i++) { var e = S.enemies[i]; if (!e.dead) { e.hp = 0; killEnemy(e); } }
        },
        addGold: function (n) { S.gold += n; },
        give: function (id) { if (RW.CARD_BY_ID[id]) { S.hand.push({ uid: S._uid++, id: id }); return true; } return false; },
        reset: function () { reset(S.theme); },
        cellScreen: function (c, r) {
          var pos = cellCenter(c, r);
          var rect = canvas.getBoundingClientRect();
          var sx, sy;
          if (view.rot) { sx = (H - pos.y) * view.scale; sy = pos.x * view.scale; }
          else { sx = pos.x * view.scale; sy = pos.y * view.scale; }
          return { x: rect.left + sx, y: rect.top + sy, w: rect.width, h: rect.height };
        },
        enemyScreen: function (i) {
          var e = S.enemies[i];
          if (!e) return null;
          var rect = canvas.getBoundingClientRect();
          var sx, sy;
          if (view.rot) { sx = (H - e.y) * view.scale; sy = e.x * view.scale; }
          else { sx = e.x * view.scale; sy = e.y * view.scale; }
          return { x: rect.left + sx, y: rect.top + sy };
        },
        view: function () { return { rot: view.rot, scale: view.scale, w: view.cssW, h: view.cssH }; }
      };
    }
  } catch (e) { /* ignore */ }
})(window.RW);

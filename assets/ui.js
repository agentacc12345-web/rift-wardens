/* Rift Wardens — DOM UI: hand, draft, result card, theme shop, payments, i18n */
window.RW = window.RW || {};
(function (RW) {
  'use strict';

  var ADS_ENABLED = false;           /* ads stay off until the owner turns them on */
  var STORE_KEY = 'riftwardens.v1';
  var $ = function (id) { return document.getElementById(id); };
  var FONT = '"Liberation Sans", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  var S = function () { return RW.state; };

  var store = loadStore();
  var lastHandSig = '';
  var lastHud = { wave: '', hp: '', gold: '', energy: '', ebar: '' };
  var toastTimer = 0;
  var bannerTimer = 0;
  var panelSig = '';
  var themeOpenFromResult = false;

  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (e) { return {}; }
  }
  function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {}
  }

  function themeName(id) {
    var th = RW.THEMES[id] || RW.THEMES.ember;
    return th.name[RW.lang] || th.name.en;
  }
  function cardName(card) { return card.name[RW.lang] || card.name.en; }
  function cardDesc(card) { return card.desc[RW.lang] || card.desc.en; }
  function towerName(type) {
    var d = RW.TOWERS[type];
    return d ? (d.name[RW.lang] || d.name.en) : type;
  }
  function typeLabel(t) { return RW.t('draft.' + t); }

  /* ------------------------------------------------------------------ */
  /* i18n apply                                                          */
  /* ------------------------------------------------------------------ */

  function applyI18n() {
    document.documentElement.lang = RW.lang;
    document.title = RW.t('meta.title');
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = RW.t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.title = RW.t(el.getAttribute('data-i18n-title'));
    });
    $('btn-lang').textContent = RW.lang === 'en' ? 'KO' : 'EN';
    renderTowerButtons();
    lastHandSig = '';
    renderHand();
    renderDeckCount();
    updateTowerPanel(true);
    if (!$('draft').classList.contains('hidden')) renderDraft(lastDraftOptions);
    if (!$('result').classList.contains('hidden')) renderResultPanel();
    renderThemes();
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                 */
  /* ------------------------------------------------------------------ */

  function setText(id, v) { var el = $(id); if (el && el.textContent !== v) el.textContent = v; }

  function syncHud() {
    var s = S();
    renderHand();
    var waveTxt = Math.max(1, s.wave) + '/15';
    if (lastHud.wave !== waveTxt) { setText('hud-wave', waveTxt); lastHud.wave = waveTxt; }
    var hpTxt = String(Math.round(s.baseHp));
    if (lastHud.hp !== hpTxt) { setText('hud-hp', hpTxt); lastHud.hp = hpTxt; }
    var goldTxt = String(Math.round(s.gold));
    if (lastHud.gold !== goldTxt) { setText('hud-gold', goldTxt); lastHud.gold = goldTxt; }
    var enTxt = s.energy + '/' + s.maxEnergy;
    if (lastHud.energy !== enTxt) { setText('hud-energy', enTxt); lastHud.energy = enTxt; }
    var frac = Math.round((s.energy / s.maxEnergy) * 100) + '%';
    if (lastHud.ebar !== frac) {
      var bar = $('hud-ebar');
      if (bar) bar.style.width = frac;
      lastHud.ebar = frac;
    }
    $('pause-layer').classList.toggle('hidden', !s.paused);
    document.querySelectorAll('.spd').forEach(function (b) {
      b.classList.toggle('active', !s.paused && Number(b.getAttribute('data-speed')) === s.speed);
    });
    updateHandAffordability();
    updateTowerAffordability();
    var tp = $('tower-panel');
    if (!s.selectedTowerId && !tp.classList.contains('hidden')) tp.classList.add('hidden');
    if (s.selectedTowerId) updateTowerPanel();
  }

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2200);
  }

  function toastByCode(code) {
    if (code === 'noGold') toast(RW.t('toast.noGold'));
    else if (code === 'noEnergy') toast(RW.t('toast.noEnergy'));
    else if (code === 'badTile' || code === 'occupied') toast(RW.t('toast.badTile'));
    else if (code === 'maxLevel') toast(RW.t('toast.maxLevel'));
    else if (code === 'needTarget') toast(RW.t('toast.pickTower'));
    else toast(RW.t('toast.pickTower'));
  }

  /* ------------------------------------------------------------------ */
  /* tower shop                                                          */
  /* ------------------------------------------------------------------ */

  function renderTowerButtons() {
    var wrap = $('tower-buttons');
    wrap.innerHTML = '';
    RW.TOWER_ORDER.forEach(function (type) {
      var def = RW.TOWERS[type];
      var b = document.createElement('button');
      b.className = 'tower-btn';
      b.setAttribute('data-type', type);
      b.innerHTML =
        '<span class="ti">' + def.icon + '</span>' +
        '<span class="tn">' + towerName(type) + '</span>' +
        '<span class="tc">' + RW.t('shop.cost', { n: def.cost }) + '</span>';
      b.addEventListener('click', function () { selectType(type); });
      wrap.appendChild(b);
    });
    updateTowerAffordability();
    syncTypeSelection();
  }

  function updateTowerAffordability() {
    var s = S();
    document.querySelectorAll('.tower-btn').forEach(function (b) {
      var type = b.getAttribute('data-type');
      var def = RW.TOWERS[type];
      b.classList.toggle('poor', s.gold < def.cost);
      b.classList.toggle('selected', s.selectedType === type);
    });
  }
  function syncTypeSelection() {
    document.querySelectorAll('.tower-btn').forEach(function (b) {
      b.classList.toggle('selected', S().selectedType === b.getAttribute('data-type'));
    });
  }

  function selectType(type) {
    var s = S();
    if (s.over || s.awaitingDraft) return;
    if (s.paused) { toast(RW.t('toast.paused')); return; }
    s.pendingCard = null;
    s.selectedType = (s.selectedType === type) ? null : type;
    s.selectedTowerId = 0;
    $('tower-panel').classList.add('hidden');
    syncTypeSelection();
  }

  /* ------------------------------------------------------------------ */
  /* hand                                                               */
  /* ------------------------------------------------------------------ */

  function renderHand() {
    var s = S();
    var sig = s.hand.map(function (c) { return c.uid + ':' + c.id; }).join('|') + '#' + (s.pendingCard ? s.pendingCard.uid : '');
    if (sig === lastHandSig) return;
    lastHandSig = sig;
    var wrap = $('hand');
    wrap.innerHTML = '';
    s.hand.forEach(function (entry) {
      var card = RW.CARD_BY_ID[entry.id];
      if (!card) return;
      var el = document.createElement('button');
      el.className = 'card ' + card.type + (s.pendingCard && s.pendingCard.uid === entry.uid ? ' armed' : '');
      el.setAttribute('data-uid', String(entry.uid));
      el.innerHTML =
        '<span class="type"></span>' +
        '<span class="ci">' + card.icon + '</span>' +
        '<span class="cn">' + cardName(card) + '</span>' +
        '<span class="cc">' + card.cost + '</span>';
      el.title = cardDesc(card);
      el.addEventListener('click', function () { onCardClick(entry.uid); });
      wrap.appendChild(el);
    });
    updateHandAffordability();
  }

  function updateHandAffordability() {
    var s = S();
    document.querySelectorAll('#hand .card').forEach(function (el) {
      var uid = Number(el.getAttribute('data-uid'));
      var entry = null;
      for (var i = 0; i < s.hand.length; i++) if (s.hand[i].uid === uid) entry = s.hand[i];
      if (!entry) return;
      var card = RW.CARD_BY_ID[entry.id];
      el.classList.toggle('poor', card.cost > s.energy);
    });
  }

  function onCardClick(uid) {
    var s = S();
    if (s.over || s.awaitingDraft) return;
    if (s.paused) { toast(RW.t('toast.paused')); return; }
    var entry = null;
    for (var i = 0; i < s.hand.length; i++) if (s.hand[i].uid === uid) entry = s.hand[i];
    if (!entry) return;
    var card = RW.CARD_BY_ID[entry.id];
    var res = RW.game.armCard(uid);
    if (!res.ok) { toastByCode(res.code); return; }
    if (res.targeted) toast(RW.t('toast.target', { name: cardName(card) }));
    lastHandSig = '';
    renderHand();
  }

  function renderDeckCount() {
    var el = $('deck-count');
    if (el) el.textContent = RW.t('deck.count', { n: S().deckIds.length });
  }

  /* ------------------------------------------------------------------ */
  /* tower panel                                                         */
  /* ------------------------------------------------------------------ */

  function updateTowerPanel(force) {
    var s = S();
    var tw = null;
    for (var i = 0; i < s.towers.length; i++) if (s.towers[i].id === s.selectedTowerId) tw = s.towers[i];
    if (!tw) { $('tower-panel').classList.add('hidden'); panelSig = ''; return; }
    var st = RW.game.towerStats(tw);
    var cost = RW.game.upgradeCost(tw);
    var refund = RW.game.sellValue(tw);
    var sig = [tw.id, tw.level, Math.round(st.dmg), Math.round(st.range), cost, refund, RW.lang, Math.round(s.gold)].join('|');
    if (!force && sig === panelSig) return;
    panelSig = sig;
    $('tower-panel').classList.remove('hidden');
    setText('tp-name', towerName(tw.type));
    setText('tp-level', RW.t('tower.level', { n: tw.level }));
    $('tp-stats').innerHTML =
      '<span>' + RW.t('tower.dmg') + ' <b>' + Math.round(st.dmg) + '</b></span>' +
      '<span>' + RW.t('tower.range') + ' <b>' + Math.round(st.range) + '</b></span>' +
      '<span>' + RW.t('tower.rate') + ' <b>' + (1 / st.cd).toFixed(1) + '/s</b></span>';
    var up = $('tp-upgrade');
    if (cost) {
      up.textContent = RW.t('tower.upgrade', { n: cost });
      up.disabled = s.gold < cost;
    } else {
      up.textContent = RW.t('tower.maxed');
      up.disabled = true;
    }
    $('tp-sell').textContent = RW.t('tower.sell', { n: refund });
  }

  /* ------------------------------------------------------------------ */
  /* draft                                                              */
  /* ------------------------------------------------------------------ */

  var lastDraftOptions = [];

  function showDraft(wave) {
    lastDraftOptions = RW.game.draftOptions(wave);
    S()._draft = lastDraftOptions.slice();
    renderDraft(lastDraftOptions);
    $('draft').classList.remove('hidden');
    lastHandSig = '';
  }

  function renderDraft(options) {
    var s = S();
    $('draft-sub').textContent = RW.t('draft.sub', { n: s.wave });
    $('draft-deck').textContent = RW.t('draft.deck', { n: s.deckIds.length });
    var wrap = $('draft-cards');
    wrap.innerHTML = '';
    (options || []).forEach(function (id) {
      var card = RW.CARD_BY_ID[id];
      if (!card) return;
      var el = document.createElement('button');
      el.className = 'draft-card';
      el.setAttribute('data-card', id);
      el.innerHTML =
        '<span class="dc-icon">' + card.icon + '</span>' +
        '<span class="dc-name">' + cardName(card) + '</span>' +
        '<span class="dc-desc">' + cardDesc(card) + '</span>' +
        '<span class="dc-foot"><span class="dc-type">' + typeLabel(card.type) + '</span>' +
        '<span class="dc-cost">' + card.cost + '</span></span>';
      el.addEventListener('click', function () { pickDraft(id); });
      wrap.appendChild(el);
    });
  }

  function pickDraft(id) {
    var res = RW.game.chooseDraftCard(id);
    if (!res.ok) return;
    $('draft').classList.add('hidden');
    lastHandSig = '';
    renderHand();
    renderDeckCount();
    toast(RW.t('toast.waveStart', { n: S().wave }));
  }

  /* ------------------------------------------------------------------ */
  /* result                                                             */
  /* ------------------------------------------------------------------ */

  function deckSummary() {
    var counts = {};
    S().deckIds.forEach(function (id) { counts[id] = (counts[id] || 0) + 1; });
    return Object.keys(counts).map(function (id) {
      return { id: id, card: RW.CARD_BY_ID[id], count: counts[id] };
    }).filter(function (d) { return d.card; })
      .sort(function (a, b) { return b.count - a.count || (a.id < b.id ? -1 : 1); });
  }

  function showResult(won) {
    var s = S();
    if (!store.best || s.score > store.best) { store.best = s.score; saveStore(); }
    renderResultPanel();
    $('result').classList.remove('hidden');
  }

  function renderResultPanel() {
    var s = S();
    var win = s.won;
    var title = $('result-title');
    title.textContent = win ? RW.t('result.victory') : RW.t('result.defeat');
    title.className = win ? 'win' : 'lose';
    $('result-sub').textContent = win ? RW.t('result.sub.victory') : RW.t('result.sub.defeat');
    setText('rs-wave', s.wave + '/15');
    setText('rs-score', Math.round(s.score).toLocaleString());
    setText('rs-kills', String(s.kills));
    setText('rs-hp', s.baseHp + '/20');
    setText('rs-best', String(store.best || 0));
    drawResultCard();
  }

  function fitText(c, text, maxW) {
    if (c.measureText(text).width <= maxW) return text;
    var t = text;
    while (t.length > 1 && c.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }

  function drawResultCard() {
    var cv = $('result-canvas');
    if (!cv) return;
    var s = S();
    var p = RW.THEMES[s.theme].palette;
    var Wc = 1080, Hc = 1350;
    cv.width = Wc; cv.height = Hc;
    var c = cv.getContext('2d');
    c.clearRect(0, 0, Wc, Hc);

    var g = c.createLinearGradient(0, 0, 0, Hc);
    g.addColorStop(0, p.bg1); g.addColorStop(1, p.bg2);
    c.fillStyle = g; c.fillRect(0, 0, Wc, Hc);

    var rg = c.createRadialGradient(Wc / 2, 380, 40, Wc / 2, 380, 720);
    rg.addColorStop(0, 'rgba(255,255,255,.07)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = rg; c.fillRect(0, 0, Wc, Hc);

    /* frame */
    c.strokeStyle = 'rgba(255,255,255,.12)';
    c.lineWidth = 2;
    c.strokeRect(34, 34, Wc - 68, Hc - 68);
    c.strokeStyle = p.accent;
    c.globalAlpha = 0.5;
    c.strokeRect(46, 46, Wc - 92, Hc - 92);
    c.globalAlpha = 1;

    /* decorative path line */
    c.strokeStyle = p.pathEdge;
    c.lineWidth = 10;
    c.globalAlpha = 0.35;
    c.beginPath();
    c.moveTo(90, 200);
    c.lineTo(260, 200);
    c.lineTo(260, 240);
    c.lineTo(820, 240);
    c.lineTo(820, 200);
    c.lineTo(990, 200);
    c.stroke();
    c.globalAlpha = 1;

    c.textAlign = 'center';
    c.fillStyle = p.text;
    c.font = '800 54px ' + FONT;
    c.fillText('RIFT WARDENS', Wc / 2, 130);
    c.font = '600 22px ' + FONT;
    c.fillStyle = p.accent;
    c.fillText(RW.t('result.cardTag').toUpperCase(), Wc / 2, 172);

    /* result */
    var win = s.won;
    c.font = '900 104px ' + FONT;
    c.fillStyle = win ? p.accent2 : '#ff6b6b';
    c.fillText(win ? RW.t('result.victory') : RW.t('result.defeat'), Wc / 2, 380);

    /* score */
    c.font = '600 24px ' + FONT;
    c.fillStyle = p.text;
    c.globalAlpha = 0.65;
    c.fillText(RW.t('result.score').toUpperCase(), Wc / 2, 448);
    c.globalAlpha = 1;
    c.font = '900 132px ' + FONT;
    c.fillStyle = p.accent2;
    c.fillText(Math.round(s.score).toLocaleString(), Wc / 2, 566);

    /* stats boxes */
    var stats = [
      { k: RW.t('result.wave'), v: s.wave + '/15' },
      { k: RW.t('result.kills'), v: String(s.kills) },
      { k: RW.t('result.hp'), v: s.baseHp + '/20' }
    ];
    var bw = 260, gap = 28, totalW = stats.length * bw + (stats.length - 1) * gap;
    var bx = (Wc - totalW) / 2;
    stats.forEach(function (st, i) {
      var x = bx + i * (bw + gap);
      c.fillStyle = 'rgba(255,255,255,.055)';
      roundRect(c, x, 640, bw, 116, 16);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,.10)';
      c.lineWidth = 1.5;
      c.stroke();
      c.fillStyle = p.text;
      c.globalAlpha = 0.6;
      c.font = '600 20px ' + FONT;
      c.fillText(st.k.toUpperCase(), x + bw / 2, 686);
      c.globalAlpha = 1;
      c.font = '800 46px ' + FONT;
      c.fillStyle = p.accent2;
      c.fillText(st.v, x + bw / 2, 736);
    });

    /* deck */
    c.textAlign = 'left';
    c.fillStyle = p.text;
    c.font = '700 22px ' + FONT;
    c.globalAlpha = 0.65;
    c.fillText(RW.t('result.deck').toUpperCase() + ' · ' + s.deckIds.length, 90, 812);
    c.globalAlpha = 1;

    var deckAll = deckSummary();
    var deck = deckAll.slice(0, 12);
    var more = deckAll.length - deck.length;
    if (more > 0) deck[11] = { more: more };
    var colW = (Wc - 180) / 2;
    deck.forEach(function (d, i) {
      var col = i % 2, row = Math.floor(i / 2);
      var x = 90 + col * colW;
      var y = 840 + row * 44;
      c.fillStyle = 'rgba(255,255,255,.05)';
      roundRect(c, x, y, colW - 16, 34, 8);
      c.fill();
      c.fillStyle = p.text;
      c.font = '600 19px ' + FONT;
      var label = d.more
        ? RW.t('result.deckMore', { n: d.more })
        : d.card.icon + '  ' + fitText(c, cardName(d.card), colW - 120) + '  ×' + d.count;
      c.fillText(label, x + 12, y + 23);
    });

    /* wave progress strip */
    var stripY = 1114;
    c.textAlign = 'center';
    c.globalAlpha = 0.6;
    c.fillStyle = p.text;
    c.font = '700 19px ' + FONT;
    c.fillText(RW.t('result.cardWaves') + '  ' + s.wave + ' / 15', Wc / 2, stripY + 14);
    c.globalAlpha = 1;
    var pipW = 46, pipGap = 8, totalPip = 15 * pipW + 14 * pipGap;
    var px0 = (Wc - totalPip) / 2;
    for (var pi = 0; pi < 15; pi++) {
      c.fillStyle = pi < s.wave ? p.accent2 : 'rgba(255,255,255,.07)';
      c.globalAlpha = pi < s.wave ? 0.95 : 1;
      roundRect(c, px0 + pi * (pipW + pipGap), stripY + 26, pipW, 12, 6);
      c.fill();
    }
    c.globalAlpha = 1;

    /* footer */
    c.fillStyle = p.text;
    c.globalAlpha = 0.7;
    c.font = '600 19px ' + FONT;
    c.textAlign = 'center';
    c.fillText(RW.t('result.theme') + ': ' + themeName(s.theme), Wc / 2, 1240);
    c.globalAlpha = 0.5;
    c.font = '500 17px ' + FONT;
    c.fillText(RW.t('result.cardFree'), Wc / 2, 1272);
    c.fillText(RW.t('result.cardDate', { date: new Date().toLocaleDateString(RW.lang === 'ko' ? 'ko-KR' : 'en-US') }), Wc / 2, 1298);
    c.globalAlpha = 1;

    c.strokeStyle = p.accent;
    c.globalAlpha = 0.5;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(Wc / 2 - 60, 1200);
    c.lineTo(Wc / 2 + 60, 1200);
    c.stroke();
    c.globalAlpha = 1;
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

  function resultText() {
    var s = S();
    var deck = deckSummary().map(function (d) { return cardName(d.card) + ' ×' + d.count; }).join(', ');
    var lines = [
      'Rift Wardens — ' + RW.t('result.cardTag'),
      (s.won ? RW.t('result.victory') : RW.t('result.defeat')) + ' · ' + RW.t('result.wave') + ' ' + s.wave + '/15 · ' + RW.t('result.score') + ' ' + Math.round(s.score).toLocaleString(),
      RW.t('result.hp') + ' ' + s.baseHp + '/20 · ' + RW.t('result.kills') + ' ' + s.kills + ' · ' + RW.t('result.theme') + ': ' + themeName(s.theme),
      RW.t('result.deck') + ': ' + deck
    ];
    try { lines.push(location.origin + location.pathname); } catch (e) {}
    return lines.join('\n');
  }

  function downloadResult() {
    var cv = $('result-canvas');
    drawResultCard();
    var name = 'rift-wardens-result-' + Math.round(S().score) + '.png';
    if (cv.toBlob) {
      cv.toBlob(function (blob) {
        if (!blob) return;
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        toast(RW.t('toast.saved'));
      }, 'image/png');
    }
  }

  function copyResult() {
    var text = resultText();
    var done = function (ok) { toast(ok ? RW.t('toast.copied') : RW.t('toast.copyFail')); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      return;
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      done(ok);
    } catch (e) { done(false); }
  }

  /* ------------------------------------------------------------------ */
  /* themes + Base USDC verification                                     */
  /* ------------------------------------------------------------------ */

  function isUnlocked(id) {
    var th = RW.THEMES[id];
    if (!th) return false;
    if (!th.price) return true;
    return !!(store.unlocked && store.unlocked[id]);
  }

  function renderThemes() {
    var wrap = $('theme-list');
    if (!wrap) return;
    wrap.innerHTML = '';
    RW.THEME_ORDER.forEach(function (id) {
      var th = RW.THEMES[id];
      var item = document.createElement('div');
      item.className = 'theme-item' + (S().theme === id ? ' active' : '');
      var p = th.palette;
      var swatch = 'background:linear-gradient(135deg,' + p.bg1 + ',' + p.pathEdge + ' 55%,' + p.accent + ')';
      var unlocked = isUnlocked(id);
      var price = '$' + th.price;

      var action;
      if (S().theme === id) {
        action = '<button class="btn" disabled>' + RW.t('theme.active') + '</button>';
      } else if (unlocked) {
        action = '<button class="btn primary" data-apply="' + id + '">' + RW.t('theme.apply') + '</button>';
      } else {
        action = '<button class="btn primary" data-unlock="' + id + '">' + RW.t('theme.buy', { price: price }) + '</button>';
      }

      item.innerHTML =
        '<div class="theme-swatch" style="' + swatch + '"></div>' +
        '<div class="theme-name">' + themeName(id) +
          '<small>' + (th.price ? price + ' USDC' : RW.t('theme.free')) + (isUnlocked(id) && th.price ? ' · ' + RW.t('theme.owned') : '') + '</small>' +
        '</div>' +
        '<div class="theme-desc">' + (th.desc[RW.lang] || th.desc.en) + '</div>' +
        action +
        '<div class="pay-box hidden" data-pay="' + id + '">' +
          '<span class="lbl">' + RW.t('theme.payTitle') + ' · ' + price + '</span>' +
          '<p class="sub pay-hint">' + RW.t('theme.payHint', { price: price }) + '</p>' +
          '<span class="lbl">' + RW.t('theme.wallet') + '</span>' +
          '<div class="pay-addr">' + RW.PAY.address + '</div>' +
          (th.price ?
            '<div class="pay-qr-row">' +
              '<img class="pay-qr" src="assets/qr-' + th.price + '.svg" alt="EIP-681 USDC transfer QR — ' + price + ' USDC on Base" width="128" height="128">' +
              '<button class="btn" data-copy-addr="1">' + RW.t('theme.copyAddr') + '</button>' +
            '</div>' +
            '<a class="btn eip681-link" data-eip681="' + id + '" href="' + eip681Url(th.price) + '">' + RW.t('theme.payWallet', { price: price }) + '</a>' +
            '<p class="pay-gas">' + RW.t('theme.gasLine') + '</p>'
            : '') +
          '<span class="lbl" style="margin-top:6px">' + RW.t('theme.txLabel') + '</span>' +
          '<div class="tx-stack"><input type="text" class="tx-input" placeholder="' + RW.t('theme.txPlaceholder') + '" autocomplete="off" spellcheck="false">' +
          '<button class="btn primary" data-verify="' + id + '">' + RW.t('theme.verify') + '</button></div>' +
          '<div class="pay-status"></div>' +
        '</div>';

      item.querySelectorAll('[data-apply]').forEach(function (b) {
        b.addEventListener('click', function () {
          RW.game.setTheme(id);
          store.theme = id; saveStore();
          applyThemeCss(id);
          renderThemes();
          toast(RW.t('theme.applied'));
        });
      });
      var unlockBtn = item.querySelector('[data-unlock]');
      if (unlockBtn) {
        unlockBtn.addEventListener('click', function () {
          var box = item.querySelector('[data-pay]');
          box.classList.toggle('hidden');
        });
      }
      var copyBtn = item.querySelector('[data-copy-addr]');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          copyText(RW.PAY.address, RW.t('theme.addrCopied'));
        });
      }
      var verifyBtn = item.querySelector('[data-verify]');
      if (verifyBtn) {
        verifyBtn.addEventListener('click', function () {
          var input = item.querySelector('.tx-input');
          var status = item.querySelector('.pay-status');
          verifyAndUnlock(id, input.value.trim(), status, verifyBtn);
        });
      }
      wrap.appendChild(item);
    });
  }

  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, function () { toast(RW.t('toast.copyFail')); });
    } else {
      toast(text);
    }
  }

  function eip681Url(priceUsd) {
    return 'ethereum:' + RW.PAY.usdc + '@' + RW.PAY.chainId + '/transfer?address=' + RW.PAY.address +
      '&uint256=' + Math.round(priceUsd * 1e6);
  }

  /* shared across every product on this origin — one tx hash unlocks one product */
  function readUsedTx() {
    try {
      var raw = localStorage.getItem(RW.PAY.usedTxKey);
      var map = raw ? JSON.parse(raw) : {};
      return (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
    } catch (e) { return {}; }
  }
  function writeUsedTx(map) { try { localStorage.setItem(RW.PAY.usedTxKey, JSON.stringify(map)); } catch (e) {} }
  function usedTxByOther(hash) {
    var rec = readUsedTx()[String(hash || '').toLowerCase()];
    if (rec && rec.product && rec.product !== RW.PAY.productId) return rec.product;
    return null;
  }
  function recordUsedTx(hash) {
    var h = String(hash || '').toLowerCase();
    var map = readUsedTx();
    if (map[h] && map[h].product && map[h].product !== RW.PAY.productId) return map[h].product;
    map[h] = { product: RW.PAY.productId, unlockedAt: new Date().toISOString() };
    writeUsedTx(map);
    return null;
  }
  (function backfillUsedTx() {
    try {
      if (!store.unlocked) return;
      Object.keys(store.unlocked).forEach(function (k) {
        var tx = store.unlocked[k] && store.unlocked[k].tx;
        if (tx && !readUsedTx()[String(tx).toLowerCase()]) recordUsedTx(tx);
      });
    } catch (e) {}
  })();

  async function rpcCall(url, method, params) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 12000);
    try {
      var res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params }),
        signal: ctrl.signal
      });
      if (!res.ok) { var err = new Error('HTTP ' + res.status); err.status = res.status; throw err; }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  var TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

  async function verifyPayment(txHash, minUsd) {
    var h = String(txHash || '').trim().toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(h)) return { error: 'format' };

    var receipt = null, answeredNull = false, saw403 = false, lastErr = null;
    for (var i = 0; i < RW.PAY.rpc.length; i++) {
      try {
        var out = await rpcCall(RW.PAY.rpc[i], 'eth_getTransactionReceipt', [h]);
        if (out && out.result) { receipt = out.result; break; }
        if (out && out.result === null) { answeredNull = true; break; }
        if (out && out.error) lastErr = out.error;
      } catch (e) {
        if (e && (e.status === 403 || /\b403\b/.test(String(e.message || '')))) saw403 = true;
        lastErr = e;
      }
    }
    if (!receipt) {
      if (answeredNull || saw403) return { error: 'receipt' };
      return { error: 'rpc', detail: lastErr ? String(lastErr.message || lastErr) : '' };
    }
    if (String(receipt.status) !== '0x1') return { error: 'reverted' };

    var total = 0n;
    var logs = receipt.logs || [];
    for (var j = 0; j < logs.length; j++) {
      var log = logs[j];
      if (!log || !log.address || String(log.address).toLowerCase() !== RW.PAY.usdc.toLowerCase()) continue;
      if (!log.topics || String(log.topics[0] || '').toLowerCase() !== TRANSFER_TOPIC) continue;
      if (log.topics.length < 3) continue;
      var to = '0x' + String(log.topics[2]).slice(26).toLowerCase();
      if (to !== RW.PAY.address.toLowerCase()) continue;
      try { total += BigInt(log.data); } catch (e) {}
    }
    var need = BigInt(Math.round(minUsd * 1e6));
    if (total < need) return { error: 'nousdc', amount: Number(total) / 1e6, need: minUsd };
    return {
      ok: true,
      amount: Number(total) / 1e6,
      block: receipt.blockNumber ? parseInt(receipt.blockNumber, 16) : 0
    };
  }

  async function verifyAndUnlock(id, txHash, statusEl, btn) {
    var th = RW.THEMES[id];
    if (!th) return;
    var hash = String(txHash || '').trim().toLowerCase();
    if (/^0x[0-9a-f]{64}$/.test(hash)) {
      var otherProd = usedTxByOther(hash);
      if (otherProd) {
        statusEl.className = 'pay-status err';
        statusEl.textContent = RW.t('theme.err.usedOther', { other: otherProd });
        return;
      }
    }
    var label = btn.textContent;
    statusEl.className = 'pay-status';
    statusEl.textContent = RW.t('theme.verifying');
    btn.disabled = true;
    try {
      var res = await verifyPayment(txHash, th.price);
      if (res.ok) {
        var otherProd2 = usedTxByOther(hash);
        if (otherProd2) {
          statusEl.className = 'pay-status err';
          statusEl.textContent = RW.t('theme.err.usedOther', { other: otherProd2 });
          return;
        }
        var used = false;
        if (store.unlocked) {
          Object.keys(store.unlocked).forEach(function (k) {
            if (store.unlocked[k] && String(store.unlocked[k].tx).toLowerCase() === txHash.toLowerCase()) used = true;
          });
        }
        if (used) {
          statusEl.className = 'pay-status err';
          statusEl.textContent = RW.t('theme.err.used');
          return;
        }
        store.unlocked = store.unlocked || {};
        store.unlocked[id] = {
          tx: txHash.toLowerCase(),
          amount: res.amount,
          block: res.block,
          at: Date.now()
        };
        store.theme = id;
        saveStore();
        recordUsedTx(hash);
        statusEl.className = 'pay-status ok';
        statusEl.textContent = RW.t('theme.unlocked', { theme: themeName(id) });
        RW.game.setTheme(id);
        applyThemeCss(id);
        toast(RW.t('theme.unlocked', { theme: themeName(id) }));
        setTimeout(function () { if (!$('theme').classList.contains('hidden')) renderThemes(); }, 1100);
        return;
      }
      statusEl.className = 'pay-status err';
      statusEl.textContent = RW.t('theme.err.' + res.error, { need: th.price });
    } catch (e) {
      statusEl.className = 'pay-status err';
      statusEl.textContent = RW.t('theme.err.rpc');
    } finally {
      btn.disabled = false;
      if (btn.textContent !== label) btn.textContent = label;
    }
  }

  function applyThemeCss(id) {
    document.body.setAttribute('data-theme', id);
  }

  function openThemes(fromResult) {
    themeOpenFromResult = !!fromResult;
    renderThemes();
    $('theme').classList.remove('hidden');
  }
  function closeThemes() {
    $('theme').classList.add('hidden');
    if (themeOpenFromResult) {
      themeOpenFromResult = false;
      $('result').classList.remove('hidden');
    }
  }

  /* ------------------------------------------------------------------ */
  /* canvas input                                                        */
  /* ------------------------------------------------------------------ */

  function onCanvasMove(ev) {
    var s = S();
    var pt = RW.game.toLogical(ev.clientX, ev.clientY);
    s.hover.x = pt.x; s.hover.y = pt.y; s.hover.active = true;
  }
  function onCanvasLeave() { S().hover.active = false; }

  function onCanvasDown(ev) {
    ev.preventDefault();
    var s = S();
    if (s.over || s.awaitingDraft) return;
    if (s.paused) { toast(RW.t('toast.paused')); return; }
    var pt = RW.game.toLogical(ev.clientX, ev.clientY);
    s.hover.x = pt.x; s.hover.y = pt.y; s.hover.active = true;

    if (s.pendingCard) {
      var uid = s.pendingCard.uid;
      var res = RW.game.useCard(uid, pt.x, pt.y);
      if (!res.ok) toastByCode(res.code);
      lastHandSig = '';
      renderHand();
      return;
    }
    var cell = RW.game.cellAt(pt.x, pt.y);
    var tw = RW.game.towerAt(cell.c, cell.r);
    if (tw) {
      s.selectedTowerId = tw.id;
      s.selectedType = null;
      syncTypeSelection();
      updateTowerPanel(true);
      return;
    }
    if (s.selectedType) {
      var placed = RW.game.tryPlace(s.selectedType, cell.c, cell.r);
      if (!placed.ok) toastByCode(placed.code);
      else {
        var cost = RW.TOWERS[placed.tower.type].cost;
        toast(RW.t('tower.level', { n: 1 }) + ' · ' + towerName(placed.tower.type) + ' -' + cost + 'g');
      }
      syncTypeSelection();
      updateTowerPanel(true);
      return;
    }
    if (s.selectedTowerId) {
      s.selectedTowerId = 0;
      $('tower-panel').classList.add('hidden');
    }
  }

  /* ------------------------------------------------------------------ */
  /* wiring                                                              */
  /* ------------------------------------------------------------------ */

  function bind() {
    var canvas = $('game');
    canvas.addEventListener('pointermove', onCanvasMove);
    canvas.addEventListener('pointerleave', onCanvasLeave);
    canvas.addEventListener('pointerdown', onCanvasDown);
    canvas.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      S().pendingCard = null;
      S().selectedType = null;
      S().selectedTowerId = 0;
      syncTypeSelection();
      $('tower-panel').classList.add('hidden');
      lastHandSig = '';
      renderHand();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        S().pendingCard = null;
        S().selectedType = null;
        S().selectedTowerId = 0;
        syncTypeSelection();
        $('tower-panel').classList.add('hidden');
        lastHandSig = '';
        renderHand();
        if (!$('theme').classList.contains('hidden')) closeThemes();
        if (!$('result').classList.contains('hidden')) { /* keep result */ }
      }
      if (e.key === ' ' && !S().over && !S().awaitingDraft) {
        e.preventDefault();
        RW.game.togglePause();
      }
    });

    $('btn-speed-1').addEventListener('click', function () { RW.game.setSpeed(1); });
    $('btn-speed-2').addEventListener('click', function () { RW.game.setSpeed(2); });
    $('btn-pause').addEventListener('click', function () { RW.game.togglePause(); });
    $('btn-resume').addEventListener('click', function () { RW.game.setPaused(false); });
    $('btn-lang').addEventListener('click', function () {
      RW.setLang(RW.lang === 'en' ? 'ko' : 'en');
      store.lang = RW.lang; saveStore();
      applyI18n();
    });
    $('btn-theme').addEventListener('click', function () { openThemes(false); });
    $('btn-theme-close').addEventListener('click', closeThemes);
    $('theme').addEventListener('click', function (e) { if (e.target === $('theme')) closeThemes(); });

    $('tp-upgrade').addEventListener('click', function () {
      var res = RW.game.upgradeTower(S().selectedTowerId);
      if (!res.ok) { toastByCode(res.code); return; }
      toast(RW.t('toast.upgraded', { name: towerName(res.tower.type), lv: res.tower.level }));
      updateTowerPanel(true);
    });
    $('tp-sell').addEventListener('click', function () {
      var id = S().selectedTowerId;
      var tw = null;
      for (var i = 0; i < S().towers.length; i++) if (S().towers[i].id === id) tw = S().towers[i];
      var nm = tw ? towerName(tw.type) : '';
      var res = RW.game.sellTower(id);
      if (!res.ok) return;
      toast(RW.t('toast.sold', { name: nm, n: res.gold }));
      updateTowerPanel(true);
    });
    $('tp-close').addEventListener('click', function () {
      S().selectedTowerId = 0;
      $('tower-panel').classList.add('hidden');
    });

    $('btn-download').addEventListener('click', downloadResult);
    $('btn-copy').addEventListener('click', copyResult);
    $('btn-again').addEventListener('click', function () {
      $('result').classList.add('hidden');
      lastHandSig = '';
      panelSig = '';
      RW.game.reset(S().theme);
      renderHand();
      renderDeckCount();
      syncHud();
      lastHud = { wave: '', hp: '', gold: '', energy: '', ebar: '' };
      showBanner();
    });
    $('btn-result-themes').addEventListener('click', function () {
      $('result').classList.add('hidden');
      openThemes(true);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && !S().over && !S().awaitingDraft) RW.game.setPaused(true);
    });

    if (ADS_ENABLED) {
      document.querySelectorAll('.ad-slot').forEach(function (el) { el.style.display = 'block'; });
    }
  }

  function showBanner() {
    var b = $('banner');
    b.classList.remove('hidden', 'fade');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { b.classList.add('fade'); }, 5200);
  }

  function watchHostBadge() {
    var done = false;
    var check = function () {
      if (done) return;
      if (document.querySelector('ship-page-badge')) {
        done = true;
        document.body.classList.add('host-badge');
      }
    };
    check();
    [300, 1000, 2500, 5000].forEach(function (ms) { setTimeout(check, ms); });
    if (window.MutationObserver) {
      try { new MutationObserver(check).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    }
  }

  function boot() {
    RW.setLang(store.lang || 'en');
    applyThemeCss(store.theme && RW.THEMES[store.theme] ? store.theme : 'ember');
    applyI18n();

    RW.game.hooks.toast = toast;
    RW.game.hooks.sync = syncHud;
    RW.game.hooks.draft = showDraft;
    RW.game.hooks.over = showResult;

    RW.game.init($('game'));
    if (store.theme && RW.THEMES[store.theme]) RW.game.setTheme(store.theme);

    bind();
    lastHandSig = '';
    renderHand();
    renderDeckCount();
    syncHud();
    showBanner();
    watchHostBadge();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.RW);

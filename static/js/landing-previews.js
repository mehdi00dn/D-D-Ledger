// DL-186, DL-187, DL-188: the landing page previews.  Small working scenes from the product that fill the frames on the home page.  Demo data only: every control
// changes state in this page and nothing is saved, sent or read.  Without this script a preview still shows its first state (the markup carries it);
// the script only makes it respond.  Pieces are found by data-lp="name" and set up one at a time, so one that is missing from the page, or one that
// breaks, never stops the rest.
(function () {
  'use strict';

  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // The entrance: a frame that starts below the fold is armed (.lp-reveal hides its pieces) and then released (.is-in) the first time it is in view.
  // A frame that is already in view when the page loads is left alone, so nothing flashes and nothing can stay hidden.
  function reveal(root) {
    if (!('IntersectionObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var armed = false;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { root.classList.add('is-in'); io.disconnect(); }
        else if (!armed) { armed = true; root.classList.add('lp-reveal'); }
      });
    }, { threshold: 0.15 });
    io.observe(root);
  }

  // A tick on the meter: --p is the fill, 0 to 1.
  function paintMeter(meter, done, total) {
    if (meter) meter.style.setProperty('--p', total ? (done / total).toFixed(3) : '0');
  }

  var pieces = {};

  // -- 01: the campaign dashboard.  The portraits are a radio group: pick a hero and the card shows them.  The quests tick off and the count and the rule follow. --
  pieces.campaign = function (root) {
    var radios = $$('[role="radio"]', root);
    var cards = $$('[data-hero-card]', root);

    function pick(radio, focus) {
      radios.forEach(function (r) {
        var on = r === radio;
        r.setAttribute('aria-checked', on ? 'true' : 'false');
        r.tabIndex = on ? 0 : -1;
      });
      cards.forEach(function (c) {
        c.classList.toggle('is-off', c.id !== radio.getAttribute('aria-controls'));   // a CSS transition does the rest, so it can be interrupted
      });
      if (focus) radio.focus();
    }
    radios.forEach(function (r, i) {
      r.addEventListener('click', function () { pick(r); });
      r.addEventListener('keydown', function (e) {
        var j = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % radios.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + radios.length) % radios.length;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = radios.length - 1;
        if (j >= 0) { e.preventDefault(); pick(radios[j], true); }
      });
    });

    var quests = $$('.lp-quests', root)[0];
    var boxes = $$('.lp-step input[type="checkbox"]', root);
    var count = $$('[data-steps]', root)[0];
    var meter = $$('.lp-rule-fill', root)[0];
    function tally() {
      var done = boxes.filter(function (b) { return b.checked; }).length;
      if (count) count.textContent = done + ' / ' + boxes.length;
      paintMeter(meter, done, boxes.length);
      if (quests) quests.classList.toggle('is-complete', done === boxes.length && boxes.length > 0);
    }
    boxes.forEach(function (b) { b.addEventListener('change', tally); });
    tally();
  };

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // A roving radio/tab group: one stop in the tab order, arrows (and Home/End) move and pick.
  function roving(items, pick, visible) {
    items.forEach(function (item) {
      item.addEventListener('keydown', function (e) {
        var list = visible ? visible() : items;
        var i = list.indexOf(item), j = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % list.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + list.length) % list.length;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = list.length - 1;
        if (j >= 0 && list[j]) { e.preventDefault(); pick(list[j], true); }
      });
    });
  }

  function die(n) { return 1 + Math.floor(Math.random() * n); }
  function signed(n) { return n < 0 ? '\u2212' + (-n) : '+' + n; }

  // -- 02, part one: the character sheet.  Three tabs (shared by every sheet); an ability tile or an attack rolls into the dice tray at the bottom. --
  pieces.sheet = function (root) {
    var tabs = $$('.lp-tab', root);
    function setTab(name, focus) {
      root.setAttribute('data-tab', name);
      tabs.forEach(function (t) {
        var on = t.getAttribute('data-tab') === name;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        if (on && focus && t.offsetParent !== null) t.focus();
      });
    }
    tabs.forEach(function (t) { t.addEventListener('click', function () { setTab(t.getAttribute('data-tab')); }); });
    roving(tabs, function (t, focus) { setTab(t.getAttribute('data-tab'), focus); }, function () { return tabs.filter(function (t) { return t.offsetParent !== null; }); });

    function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }

    // The tray shows what was rolled: what, the sum as it was made, and the total.  The total tumbles through a few numbers first (not under reduced motion);
    // aria-busy keeps a screen reader from reading the tumble, it reads the landing.
    function land(tray, label, math, total, flag, tone) {
      var text = $$('.lp-roll-text', tray)[0];
      while (text.firstChild) text.removeChild(text.firstChild);
      var what = el('span', 'lp-roll-what', label);
      text.appendChild(what);
      if (flag) text.appendChild(el('span', 'lp-roll-flag', flag));
      text.appendChild(el('span', 'lp-roll-math', math));
      var tot = el('b', 'lp-roll-total', String(total));
      text.appendChild(tot);
      tray.classList.toggle('is-crit', tone === 'crit');
      tray.classList.toggle('is-fumble', tone === 'fumble');
      tray.classList.remove('is-landed');
      void tray.offsetWidth;
      tray.classList.add('is-landed');
      tray.setAttribute('aria-busy', 'false');
    }
    function roll(btn) {
      var tray = $$('.lp-roll', btn.closest('[data-sheet]'))[0];
      if (!tray) return;
      window.clearTimeout(tray._t);
      var kind = btn.getAttribute('data-roll'), label = btn.getAttribute('data-label');
      var result;
      if (kind === 'damage') {
        var m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(btn.getAttribute('data-dice') || '');
        if (!m) return;
        var n = parseInt(m[1], 10), sides = parseInt(m[2], 10), plus = m[3] ? parseInt(m[3], 10) : 0, dice = [], sum = 0, i;
        for (i = 0; i < n; i++) { var r = die(sides); dice.push(r); sum += r; }
        result = { math: dice.join(' + ') + (plus ? ' ' + signed(plus).replace(/^([+\u2212])/, '$1 ') : ''), total: sum + plus, flag: '', tone: '' };
      } else {
        var mod = parseInt(btn.getAttribute('data-mod'), 10) || 0, d20 = die(20);
        result = { math: d20 + ' ' + signed(mod).replace(/^([+\u2212])/, '$1 '), total: d20 + mod, flag: d20 === 20 ? 'Natural 20' : d20 === 1 ? 'Natural 1' : '', tone: d20 === 20 ? 'crit' : d20 === 1 ? 'fumble' : '' };
      }
      tray.classList.remove('is-rolling');
      void tray.offsetWidth;
      if (reduceMotion) { land(tray, label, result.math, result.total, result.flag, result.tone); return; }
      tray.classList.add('is-rolling');
      tray.setAttribute('aria-busy', 'true');
      var text = $$('.lp-roll-text', tray)[0];
      while (text.firstChild) text.removeChild(text.firstChild);
      text.appendChild(el('span', 'lp-roll-what', label));
      var tum = el('b', 'lp-roll-total', '\u00a0');
      text.appendChild(tum);
      tray.classList.remove('is-crit', 'is-fumble');
      var step = 0;
      (function tick() {
        if (step++ < 5) { tum.textContent = String(die(20)); tray._t = window.setTimeout(tick, 55); }
        else land(tray, label, result.math, result.total, result.flag, result.tone);
      })();
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-roll]') : null;
      if (b && root.contains(b)) roll(b);
    });
  };

  // -- 02, part two: the library.  Pick a card and it opens in the sheet above; filter by Player or NPC; the round button puts a character in the campaign. --
  pieces.shelf = function (root) {
    var stack = root.closest('.shot-stack');
    var sheetRoot = stack ? $$('[data-lp="sheet"]', stack)[0] : null;
    var sheets = sheetRoot ? $$('[data-sheet]', sheetRoot) : [];
    var cards = $$('.lp-card', root);
    var picks = $$('.lp-card-pick', root);
    var chips = $$('.lp-chip', root);
    var adds = $$('.lp-add', root);
    var countEl = $$('[data-shelf-count]', root)[0];
    var noteEl = $$('[data-shelf-note]', root)[0];
    var filter = 'all';

    function shown() { return picks.filter(function (p) { return !p.closest('.lp-card').hidden; }); }
    function pick(btn, focus) {
      picks.forEach(function (p) {
        var on = p === btn;
        p.setAttribute('aria-checked', on ? 'true' : 'false');
        p.tabIndex = on ? 0 : -1;
        p.closest('.lp-card').classList.toggle('is-picked', on);
      });
      var id = btn.getAttribute('data-for');
      sheets.forEach(function (s) { s.classList.toggle('is-off', s.id !== id); });
      if (focus) btn.focus();
    }
    picks.forEach(function (p) { p.addEventListener('click', function () { pick(p); }); });
    roving(picks, pick, shown);

    function setFilter(chip, focus) {
      filter = chip.getAttribute('data-filter');
      chips.forEach(function (c) { var on = c === chip; c.setAttribute('aria-checked', on ? 'true' : 'false'); c.tabIndex = on ? 0 : -1; });
      cards.forEach(function (c) {
        var hide = filter !== 'all' && c.getAttribute('data-kind') !== filter;
        var was = c.hidden;
        c.hidden = hide;
        c.classList.remove('is-showing');
        if (was && !hide) { void c.offsetWidth; c.classList.add('is-showing'); }
      });
      var list = shown();
      if (countEl) countEl.textContent = String(list.length);
      var current = picks.filter(function (p) { return p.getAttribute('aria-checked') === 'true'; })[0];
      if (list.length && (!current || current.closest('.lp-card').hidden)) pick(list[0]);
      if (focus) chip.focus();
    }
    chips.forEach(function (c) { c.addEventListener('click', function () { setFilter(c); }); });
    roving(chips, setFilter);

    function tally() {
      var n = adds.filter(function (a) { return a.getAttribute('aria-pressed') === 'true'; }).length;
      if (noteEl) noteEl.textContent = n + ' of ' + adds.length + (n === 1 ? ' is' : ' are') + ' in The Ashen Road';
    }
    adds.forEach(function (a) {
      a.addEventListener('click', function () {
        var on = a.getAttribute('aria-pressed') !== 'true';
        a.setAttribute('aria-pressed', on ? 'true' : 'false');
        a.setAttribute('aria-label', on ? a.getAttribute('data-name') + ' is in The Ashen Road' : 'Add ' + a.getAttribute('data-name') + ' to The Ashen Road');
        tally();
      });
    });
    tally();
  };

  // -- 03: the battle tracker.  Pick who you are acting on, then Damage or Heal (the bar and the number move, a rust trail shows what was lost, a number rises off the row);
  //    toggle conditions; Next turn moves the brass marker down the order and the track above it, and starts a new round when it wraps.  An NPC at 0 is down; a player at 0
  //    makes a death save at the start of their turn (three passes: stable, three fails: gone), takes a fail from damage, and is back up with any healing.  Everything is said in the log. --
  pieces.battle = function (root) {
    var rows = $$('.lp-who', root);
    var picks = $$('.lp-who-pick', root);
    var segs = $$('.lp-track li', root);
    var roundEl = $$('[data-round]', root)[0];
    var elapsedEl = $$('[data-elapsed]', root)[0];
    var targetEl = $$('[data-target]', root)[0];
    var statsEl = $$('[data-target-stats]', root)[0];
    var targetImg = $$('[data-target-img]', root)[0];
    var logEl = $$('[data-log]', root)[0];
    var logText = $$('[data-log-text]', root)[0];
    var amount = $$('[data-amount]', root)[0];
    var condBtns = $$('.lp-cond-btn', root);
    var round = parseInt(roundEl ? roundEl.textContent : '1', 10) || 1;
    var turn = Math.max(0, rows.map(function (r) { return r.classList.contains('is-turn'); }).indexOf(true));
    var sel = Math.max(0, picks.map(function (p) { return p.getAttribute('aria-checked') === 'true'; }).indexOf(true));
    var hero = rows.map(function (r) {
      var conds = {};
      $$('.lp-cond[data-cond]', r).forEach(function (c) { conds[c.getAttribute('data-cond')] = true; });
      var max = parseInt(r.getAttribute('data-max'), 10), hp = parseInt(r.getAttribute('data-hp'), 10);
      return { el: r, name: r.getAttribute('data-name'), ac: r.getAttribute('data-ac'), hp: hp, max: max, pc: r.getAttribute('data-pc') === '1', conds: conds, ok: 0, bad: 0, frac: max ? hp / max : 0 };
    });

    // icons are the app's own: the conditions from its sprite, the rest cloned from the inert <template> the page carries
    var condIcons = root.getAttribute('data-cond-icons') || '';
    var store = $$('template[data-battle-icons]', root)[0];
    var isCond = { prone: 1, poisoned: 1, frightened: 1, stunned: 1 };
    function icon(id) {
      if (isCond[id]) {
        var ns = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
        svg.setAttribute('class', 'lp-ico'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
        use.setAttribute('href', condIcons + '#' + id);
        svg.appendChild(use);
        return svg;
      }
      var src = store && store.content ? store.content.querySelector('[data-i="' + id + '"] svg') : null;
      return src ? src.cloneNode(true) : document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    }
    function chip(cls, id, label, cond) {
      var s = document.createElement('span');
      s.className = 'lp-cond' + (cls ? ' ' + cls : '');
      if (cond) s.setAttribute('data-cond', cond);
      if (id) s.appendChild(icon(id));
      s.appendChild(document.createTextNode(label));
      return s;
    }

    // what a combatant is: up, down (an NPC at 0), dying / stable / dead (a player at 0)
    function status(h) {
      if (h.hp > 0) return 'up';
      if (!h.pc) return 'down';
      if (h.bad >= 3) return 'dead';
      if (h.ok >= 3) return 'stable';
      return 'dying';
    }
    function skipped(h) { var s = status(h); return s === 'down' || s === 'dead' || s === 'stable'; }
    function condList(h) { return Object.keys(h.conds).filter(function (k) { return h.conds[k]; }); }

    // the log: one line, and it is the live region, so a screen reader hears it as it changes
    function say(msg, kind, id) {
      if (logText) logText.textContent = msg;
      if (!logEl) return;
      logEl.classList.remove('is-dmg', 'is-heal', 'is-new');
      if (kind) logEl.classList.add(kind);
      var old = $$('svg', logEl)[0];
      if (old && id) logEl.replaceChild(icon(id), old);
      void logEl.offsetWidth;
      logEl.classList.add('is-new');
    }

    function draw(i, instant) {
      var h = hero[i], r = h.el, frac = h.max ? h.hp / h.max : 0, st = status(h);
      var bar = $$('.lp-hp-bar i', r)[0], ghost = $$('.lp-hp-bar u', r)[0], num = $$('.lp-hp-num b', r)[0], box = $$('.lp-conds', r)[0];
      if (bar) bar.style.setProperty('--p', frac.toFixed(3));
      if (ghost) {
        window.clearTimeout(h.gt);
        if (instant || reduceMotion) ghost.style.setProperty('--g', frac.toFixed(3));
        else { ghost.style.setProperty('--g', Math.max(h.frac, frac).toFixed(3)); h.gt = window.setTimeout(function () { ghost.style.setProperty('--g', frac.toFixed(3)); }, 60); }
      }
      h.frac = frac;
      if (num) num.textContent = String(h.hp);
      r.setAttribute('data-hp', String(h.hp));
      r.classList.toggle('is-down', st !== 'up');
      r.classList.toggle('is-dead', st === 'dead');
      r.classList.toggle('is-saving', st === 'dying' || st === 'stable' || st === 'dead');
      r.classList.toggle('is-low', st === 'up' && frac <= 0.25);
      r.classList.toggle('is-hurt', st === 'up' && frac > 0.25 && frac <= 0.6);
      $$('.lp-pips--ok s', r).forEach(function (p, k) { p.classList.toggle('is-on', k < h.ok); });
      $$('.lp-pips--bad s', r).forEach(function (p, k) { p.classList.toggle('is-on', k < h.bad); });
      if (box) {
        while (box.firstChild) box.removeChild(box.firstChild);
        if (st === 'down') box.appendChild(chip('lp-cond--down', 'skull', 'Down'));
        else if (st === 'dying') box.appendChild(chip('lp-cond--down', 'skull', 'Dying'));
        else if (st === 'dead') box.appendChild(chip('lp-cond--down', 'skull', 'Dead'));
        else if (st === 'stable') box.appendChild(chip('lp-cond--stable', 'heal', 'Stable'));
        else if (h.hp * 2 <= h.max) box.appendChild(chip('lp-cond--blood', '', 'Bloodied'));
        condList(h).forEach(function (c) { box.appendChild(chip('', c.toLowerCase(), c, c)); });
      }
      var parts = [h.name, h.hp + ' of ' + h.max + ' hit points', 'armor class ' + h.ac];
      if (st === 'dying') parts.push('dying, ' + h.ok + ' death save passes, ' + h.bad + ' fails');
      else if (st !== 'up') parts.push(st);
      else if (h.hp * 2 <= h.max) parts.push('bloodied');
      if (condList(h).length) parts.push(condList(h).join(', '));
      picks[i].setAttribute('aria-label', parts.join(', '));
    }

    function drawControls() {
      var h = hero[sel];
      if (targetEl) targetEl.textContent = h.name;
      if (statsEl) statsEl.textContent = h.hp + ' of ' + h.max + ' hit points \u00b7 AC ' + h.ac;
      var img = $$('img', picks[sel])[0];
      if (targetImg && img) targetImg.src = img.getAttribute('src');
      condBtns.forEach(function (b) { b.setAttribute('aria-pressed', h.conds[b.getAttribute('data-cond')] ? 'true' : 'false'); });
    }

    function drawTrack() {
      segs.forEach(function (s, k) { s.classList.toggle('is-past', k < turn); s.classList.toggle('is-now', k === turn); });
    }

    function pick(btn, focus) {
      var i = picks.indexOf(btn);
      if (i < 0) return;
      sel = i;
      picks.forEach(function (p, k) { p.setAttribute('aria-checked', k === i ? 'true' : 'false'); p.tabIndex = k === i ? 0 : -1; });
      drawControls();
      if (focus) btn.focus();
    }
    picks.forEach(function (p) { p.addEventListener('click', function () { pick(p); }); });
    roving(picks, pick);

    function amountValue() {
      var n = parseInt(amount && amount.value, 10);
      if (isNaN(n) || n < 1) n = 1;
      if (n > 99) n = 99;
      return n;
    }
    if (amount) amount.addEventListener('change', function () { amount.value = String(amountValue()); });
    $$('.lp-step-btn', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var n = amountValue() + parseInt(b.getAttribute('data-step'), 10);
        if (amount) amount.value = String(Math.max(1, Math.min(99, n)));
      });
    });

    // a number that rises off the row: what was dealt or healed
    function rise(i, text, kind) {
      if (reduceMotion) return;
      var s = document.createElement('span');
      s.className = 'lp-delta lp-delta--' + kind;
      s.appendChild(icon(kind === 'dmg' ? 'damage' : 'heal'));
      s.appendChild(document.createTextNode(text));
      hero[i].el.appendChild(s);
      var gone = function () { if (s.parentNode) s.parentNode.removeChild(s); };
      s.addEventListener('animationend', gone);
      window.setTimeout(gone, 1100);
    }

    function apply(kind) {
      var h = hero[sel], n = amountValue(), was = h.hp, st = status(h);
      if (kind === 'damage') {
        if (st === 'dead') { say(h.name + ' is already dead.', '', 'skull'); return; }
        if (st === 'down') { say(h.name + ' is already down.', '', 'skull'); return; }
        if (st === 'dying' || st === 'stable') {            // damage on a player at 0 is a failed death save
          h.bad += 1; h.ok = st === 'stable' ? 0 : h.ok;
          draw(sel);
          rise(sel, '\u2212' + n, 'dmg');
          say(h.name + (status(h) === 'dead' ? ' takes ' + n + ' damage, fails a death save and dies.' : ' takes ' + n + ' damage at 0: a failed death save (' + h.bad + ' of 3).'), 'is-dmg', status(h) === 'dead' ? 'skull' : 'damage');
          return;
        }
        h.hp = Math.max(0, h.hp - n);
      } else {
        if (st === 'dead') { say(h.name + ' is beyond healing.', '', 'skull'); return; }
        h.hp = Math.min(h.max, h.hp + n);
        if (h.hp > 0) { h.ok = 0; h.bad = 0; }
      }
      var change = Math.abs(h.hp - was);
      draw(sel);
      drawControls();
      if (!change) { say(h.name + ' is already at full hit points.', '', 'heal'); return; }
      rise(sel, (kind === 'damage' ? '\u2212' : '+') + change, kind === 'damage' ? 'dmg' : 'heal');
      if (kind === 'damage') {
        var after = status(h);
        say(h.name + ' takes ' + change + ' damage' + (after === 'up' ? ': ' + h.hp + ' of ' + h.max + ' hit points left' + (h.hp * 2 <= h.max && was * 2 > h.max ? ', and is bloodied.' : '.') : after === 'down' ? ' and is down.' : ' and drops to 0.'), 'is-dmg', after === 'up' ? 'damage' : 'skull');
      } else {
        say(h.name + ' heals ' + change + (was <= 0 ? ' and is back on their feet: ' : ': ') + h.hp + ' of ' + h.max + ' hit points.', 'is-heal', 'heal');
      }
    }
    $$('[data-apply]', root).forEach(function (b) { b.addEventListener('click', function () { apply(b.getAttribute('data-apply')); drawControls(); }); });

    condBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        var name = b.getAttribute('data-cond'), h = hero[sel];
        h.conds[name] = !h.conds[name];
        draw(sel);
        drawControls();
        say(h.name + (h.conds[name] ? ' is ' : ' is no longer ') + name.toLowerCase() + '.', '', name.toLowerCase());
      });
    });

    // a player at 0 on their turn: the save is rolled for them, as in the app
    function deathSave(h) {
      var d = die(20), msg;
      if (d === 20) { h.hp = 1; h.ok = 0; h.bad = 0; msg = h.name + ' rolls a natural 20 on a death save and is back up with 1 hit point.'; }
      else if (d === 1) { h.bad += 2; msg = h.name + ' rolls a natural 1 on a death save: two fails (' + Math.min(h.bad, 3) + ' of 3).'; }
      else if (d >= 10) { h.ok += 1; msg = h.name + ' rolls ' + d + ' on a death save: a pass (' + h.ok + ' of 3).'; }
      else { h.bad += 1; msg = h.name + ' rolls ' + d + ' on a death save: a fail (' + h.bad + ' of 3).'; }
      var st = status(h);
      if (st === 'stable') msg += ' ' + h.name + ' is stable.';
      if (st === 'dead') msg += ' ' + h.name + ' has died.';
      return { msg: msg, icon: st === 'dead' ? 'skull' : st === 'stable' || h.hp > 0 ? 'heal' : 'skull', kind: d >= 10 ? 'is-heal' : 'is-dmg' };
    }

    function elapsed() { return round <= 1 ? 'Opening round' : ((round - 1) * 6) + ' seconds in'; }

    var next = $$('[data-next]', root)[0];
    if (next) next.addEventListener('click', function () {
      var i = turn, wrapped = false, guard = 0;
      do {
        i = (i + 1) % hero.length;
        if (i <= turn) wrapped = true;
        guard++;
      } while (skipped(hero[i]) && guard <= hero.length);
      if (skipped(hero[i])) { say('Nobody is left standing.', '', 'skull'); return; }
      rows[turn].classList.remove('is-turn'); rows[turn].removeAttribute('aria-current');
      turn = i;
      rows[turn].classList.add('is-turn'); rows[turn].setAttribute('aria-current', 'true');
      if (wrapped) {
        round += 1;
        if (roundEl) { roundEl.textContent = String(round); roundEl.classList.remove('is-new'); void roundEl.offsetWidth; roundEl.classList.add('is-new'); }
        if (elapsedEl) elapsedEl.textContent = elapsed();
      }
      drawTrack();
      var h = hero[turn], lead = wrapped ? 'Round ' + round + '. ' : '';
      if (status(h) === 'dying') {
        var res = deathSave(h);
        draw(turn); drawControls();
        say(lead + res.msg, res.kind, res.icon);
      } else {
        say(lead + h.name + '\u2019s turn.', '', 'next');
      }
    });

    hero.forEach(function (h, i) { draw(i, true); });
    drawControls();
    drawTrack();
  };

  $$('[data-lp]').forEach(function (root) {
    var make = pieces[root.getAttribute('data-lp')];
    if (!make) return;
    reveal(root);
    try { make(root); } catch (err) { if (window.console) console.error('landing preview:', err); }
  });
})();

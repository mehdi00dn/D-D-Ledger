// DL-186, DL-187, DL-188, DL-189, DL-191: the landing page previews.  Small working scenes from the product that fill the frames on the home page.  Demo data only: every control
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

  // -- 01 to 04, DL-191, DL-192, DL-194 and DL-195: the lean (the campaign card, the character frame, the battle tracker and the map).  With a mouse (and no reduced motion) the frame tips a few degrees toward the pointer, and the three floating layers (the party,
  //    the hero's card, the quests) slide against it by their height above it, which is what makes them look lifted.  The shadows they cast stay on the frame.
  //    The motion is one critically damped spring on the pointer's position (x and y, -1 to 1), so it eases in, never overshoots, and can be re-aimed at any moment without a jolt.
  //    Only transforms are written, and only to the stage and the layers.  The frame is "live" (3D transforms set, layers promoted) from the pointer's arrival until the spring has settled
  //    back at rest, then every inline style is removed again so the resting card is drawn flat and crisp.  Touch screens, no-hover devices and reduced motion never tilt. --
  function tilt(root) {
    var persp = $$('[data-persp]', root)[0], stage = $$('[data-tilt]', root)[0], sheen = $$('[data-sheen]', root)[0];
    if (!persp || !stage) return;

    var TURN_X = 7;          // degrees of left/right lean at the frame's edge
    var TURN_Y = 5;          // degrees of up/down lean
    var RESPONSE = 0.6;      // seconds for the lean to settle: longer is floatier
    var PERSPECTIVE = 2.4;   // the viewing distance, in frame widths: larger is flatter
    var SLIDE = 0.55;        // pixels a layer slides at full lean, for each percent of the frame's width it floats above it

    var layers = $$('[data-depth]', root).map(function (el) { return { el: el, d: parseFloat(el.getAttribute('data-depth')) || 0, z: 0, k: 1 }; });
    var s = { x: 0, y: 0 }, v = { x: 0, y: 0 }, t = { x: 0, y: 0 };       // where it is, how fast it is moving, where it is heading
    var omega = 2 * Math.PI / RESPONSE;
    var live = false, raf = 0, last = 0, w = 0, h = 0;

    function allowed() {
      return window.matchMedia('(hover: hover) and (pointer: fine)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    function clamp(n) { return n < -1 ? -1 : n > 1 ? 1 : n; }

    function engage() {
      w = persp.offsetWidth; h = persp.offsetHeight;
      var p = w * PERSPECTIVE;
      persp.style.perspective = p.toFixed(1) + 'px';
      layers.forEach(function (l) {
        l.z = l.d / 100 * w;
        l.k = 1 - l.z / p;     // each layer is shrunk about the vanishing point by exactly what the perspective will magnify it, so at rest it sits where the flat layout put it
        l.el.style.transformOrigin = (w / 2 - l.el.offsetLeft).toFixed(1) + 'px ' + (h / 2 - l.el.offsetTop).toFixed(1) + 'px';
      });
      root.classList.add('is-live');
      live = true;
    }
    function release() {
      persp.style.perspective = '';
      stage.style.transform = '';
      layers.forEach(function (l) { l.el.style.transform = ''; l.el.style.transformOrigin = ''; });
      root.classList.remove('is-live');
      live = false;
    }
    function apply() {
      stage.style.transform = 'rotateX(' + (-s.y * TURN_Y).toFixed(3) + 'deg) rotateY(' + (s.x * TURN_X).toFixed(3) + 'deg)';
      layers.forEach(function (l) {
        l.el.style.transform = 'translate3d(' + (s.x * l.d * SLIDE).toFixed(2) + 'px,' + (s.y * l.d * SLIDE).toFixed(2) + 'px,' + l.z.toFixed(1) + 'px) scale(' + l.k.toFixed(5) + ')';
      });
      if (sheen) sheen.style.transform = 'translate3d(' + (s.x * w * 0.42).toFixed(1) + 'px,' + (s.y * h * 0.35).toFixed(1) + 'px,0)';
    }
    function step(dt) {      // small fixed steps, so a slow frame cannot make the spring unstable
      var n = Math.max(1, Math.ceil(dt * 120)), dd = dt / n;
      for (var i = 0; i < n; i++) {
        v.x += (-omega * omega * (s.x - t.x) - 2 * omega * v.x) * dd; s.x += v.x * dd;
        v.y += (-omega * omega * (s.y - t.y) - 2 * omega * v.y) * dd; s.y += v.y * dd;
      }
    }
    function frame(now) {
      raf = 0;
      step(Math.min((now - last) / 1000, 0.05));
      last = now;
      var still = Math.abs(s.x - t.x) < 0.0004 && Math.abs(s.y - t.y) < 0.0004 && Math.abs(v.x) < 0.0004 && Math.abs(v.y) < 0.0004;
      if (!still) { apply(); raf = requestAnimationFrame(frame); return; }
      s.x = t.x; s.y = t.y; v.x = 0; v.y = 0;
      if (t.x === 0 && t.y === 0) release(); else apply();       // settled at rest: back to flat.  Settled while the pointer is still: hold the lean, and stop spending frames.
    }
    function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

    function aim(e) {
      if (e.pointerType === 'touch' || !allowed()) return;
      var r = root.getBoundingClientRect();     // the figure itself never moves, so this is steady while the stage leans
      var over = e.target && e.target.closest && e.target.closest('button, a, label');
      var zone = e.target && e.target.closest ? e.target.closest('[data-calm]') : null;      // a piece that works by pointer position (the map)
      var calm = zone ? (e.buttons ? 0 : parseFloat(zone.getAttribute('data-calm')) || 0.3) : over ? 0.35 : 1;   // over it the lean eases right off, and it levels out while a button is down, so what you drag, measure or brush is exact;  over a control it eases off, so the thing being aimed at barely moves under the pointer
      t.x = clamp((e.clientX - r.left) / r.width * 2 - 1) * calm;
      t.y = clamp((e.clientY - r.top) / r.height * 2 - 1) * calm;
      if (!live) engage();
      kick();
    }
    root.addEventListener('pointerenter', aim);
    root.addEventListener('pointermove', aim);
    root.addEventListener('pointerleave', function () { t.x = 0; t.y = 0; if (live) kick(); });
  }

  var pieces = {};

  // -- 00, DL-196: the hero.  Three small jobs, and the page reads the same without any of them: nothing loops while the hero is out of view (it adds .is-away, and the stylesheet pauses every animation),
  //    its layers ease against the pointer (the further a layer is meant to be from you, the less it moves), and the die can be rolled. --
  pieces.hero = function (root) {
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { root.classList.toggle('is-away', !e.isIntersecting); });
      }).observe(root);
    }

    // The die: a d20 for initiative, plus 3.  It tumbles through a few numbers and lands (at once under reduced motion); a natural 20 gets a flash.
    var rollBtn = $$('[data-hero-dice]', root)[0], dice = $$('[data-hero-dice-card]', root)[0], face = $$('[data-hero-face]', root)[0], total = $$('[data-hero-total]', root)[0], note = $$('[data-hero-note]', root)[0];
    var busy = false;
    if (rollBtn && dice && face && total) rollBtn.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      var roll = 1 + Math.floor(Math.random() * 20);
      function land() {
        face.textContent = roll;
        total.textContent = roll + 3;
        if (note) note.textContent = roll === 20 ? 'Natural 20!' : roll === 1 ? 'Natural 1.' : '';
        dice.classList.remove('is-rolling');
        dice.classList.add('is-landed');
        dice.classList.toggle('is-nat20', roll === 20);
        dice.classList.toggle('is-nat1', roll === 1);
        dice.removeAttribute('aria-busy');       // the caption is a live region, so the total is read once, when it lands, not on every number it tumbles through
        busy = false;
      }
      dice.classList.remove('is-landed', 'is-nat20', 'is-nat1');
      if (reduceMotion) { land(); return; }
      dice.setAttribute('aria-busy', 'true');
      dice.classList.add('is-rolling');
      var n = 0, timer = setInterval(function () {
        face.textContent = 1 + Math.floor(Math.random() * 20);
        if (++n >= 8) { clearInterval(timer); land(); }
      }, 55);
    });

    // The pointer: one critically damped spring (the same kind as the lean in the previews), so the layers ease in, never overshoot, and can be re-aimed at any moment.
    // Only transforms are written, only while the pointer is near, and they are cleared again once everything has settled.  Touch, no-hover devices and reduced motion do nothing.
    if (reduceMotion || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    var layers = $$('[data-par]', root).map(function (el) { return { el: el, k: parseFloat(el.getAttribute('data-par')) || 0 }; });
    var s = { x: 0, y: 0 }, v = { x: 0, y: 0 }, t = { x: 0, y: 0 };
    var omega = 2 * Math.PI / 0.7, raf = 0, last = 0, live = false;
    function clamp(n) { return n < -1 ? -1 : n > 1 ? 1 : n; }
    function apply() {
      layers.forEach(function (l) { l.el.style.transform = 'translate3d(' + (-s.x * l.k * 1.5).toFixed(2) + 'px,' + (-s.y * l.k).toFixed(2) + 'px,0)'; });
    }
    function frame(now) {
      raf = 0;
      var dt = Math.min((now - last) / 1000, 0.05), n = Math.max(1, Math.ceil(dt * 120)), dd = dt / n;
      last = now;
      for (var i = 0; i < n; i++) {
        v.x += (-omega * omega * (s.x - t.x) - 2 * omega * v.x) * dd; s.x += v.x * dd;
        v.y += (-omega * omega * (s.y - t.y) - 2 * omega * v.y) * dd; s.y += v.y * dd;
      }
      var still = Math.abs(s.x - t.x) < 0.0004 && Math.abs(s.y - t.y) < 0.0004 && Math.abs(v.x) < 0.0004 && Math.abs(v.y) < 0.0004;
      if (!still) { apply(); raf = requestAnimationFrame(frame); return; }
      s.x = t.x; s.y = t.y; v.x = 0; v.y = 0;
      if (t.x === 0 && t.y === 0) { layers.forEach(function (l) { l.el.style.transform = ''; }); live = false; } else apply();
    }
    function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    root.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' || root.classList.contains('is-away')) return;
      var r = root.getBoundingClientRect();
      t.x = clamp((e.clientX - r.left) / r.width * 2 - 1);
      t.y = clamp((e.clientY - r.top) / r.height * 2 - 1);
      live = true;
      kick();
    });
    root.addEventListener('pointerleave', function () { t.x = 0; t.y = 0; if (live) kick(); });
  };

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

    tilt(root);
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

  // -- 02, DL-192: the character frame.  Three tabs on its top edge (shared by every sheet); an ability tile or the attack rolls into the dice tray at the bottom of the sheet; the party along the bottom opens a
  //    character's sheet and art (click, arrow keys, or the arrows at the ends); the pill on a sheet puts that character in the campaign.  It leans with the mouse like section 01 (tilt, above). --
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

    // The party along the bottom (what used to be the library, IMG-04).  Picking a portrait brings its sheet and its art forward and fades the others (a class change, so a quick second click retargets it).
    var sheets = $$('[data-sheet]', root), figs = $$('.lp-fig', root), toks = $$('.lp-pm', root), navs = $$('.lp-nav', root), joins = $$('.lp-join', root);
    function pickTok(btn, focus) {
      var id = btn.getAttribute('data-for'), who = id.replace('lp-sheet-', '');
      toks.forEach(function (t) { var on = t === btn; t.setAttribute('aria-checked', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1; });
      sheets.forEach(function (sh) { sh.classList.toggle('is-off', sh.id !== id); });
      figs.forEach(function (f) { f.classList.toggle('is-off', f.getAttribute('data-for') !== id); });
      tabs.forEach(function (t) { t.setAttribute('aria-controls', 'lp-pane-' + who + '-' + t.getAttribute('data-tab')); });   // the tabs are shared, so they point at the open sheet's panels
      if (focus) btn.focus();
    }
    toks.forEach(function (t) { t.addEventListener('click', function () { pickTok(t); }); });
    roving(toks, pickTok);
    navs.forEach(function (n) {
      n.addEventListener('click', function () {
        var here = toks.filter(function (t) { return t.getAttribute('aria-checked') === 'true'; })[0];
        var dir = parseInt(n.getAttribute('data-step'), 10) || 1;
        pickTok(toks[(toks.indexOf(here) + dir + toks.length) % toks.length]);
      });
    });
    // A finger can swipe between characters.  The sheet follows it; a long or a quick enough swipe turns to the next one.
    var stack = $$('.lp-sheets', root)[0], swipe = null, swiped = false;
    function turn(dir) {
      var here = toks.filter(function (t) { return t.getAttribute('aria-checked') === 'true'; })[0];
      pickTok(toks[(toks.indexOf(here) + dir + toks.length) % toks.length]);
    }
    function glide(from, ms) {
      if (reduceMotion || !stack.animate) return;
      stack.animate([{ transform: 'translateX(' + from + 'px)', opacity: Math.abs(from) > 30 ? 0.4 : 1 }, { transform: 'none', opacity: 1 }],
                    { duration: ms, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    if (stack && window.PointerEvent) {
      stack.addEventListener('pointerdown', function (e) {
        swiped = false;
        if (e.pointerType === 'mouse' || !e.isPrimary) return;
        swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, on: false };
      });
      stack.addEventListener('pointermove', function (e) {
        if (!swipe || e.pointerId !== swipe.id) return;
        var dx = e.clientX - swipe.x;
        if (!swipe.on) {
          if (Math.abs(dx) < 10) return;
          if (Math.abs(dx) < Math.abs(e.clientY - swipe.y)) { swipe = null; return; }      // that is a scroll
          swipe.on = true; swiped = true;
          try { stack.setPointerCapture(e.pointerId); } catch (err) { /* the pointer has already gone */ }
        }
        swipe.dx = dx;
        if (!reduceMotion) stack.style.transform = 'translateX(' + (dx * 0.8) + 'px)';
      });
      var release = function (e) {
        if (!swipe || e.pointerId !== swipe.id) return;
        var s = swipe; swipe = null;
        if (!s.on) return;
        stack.style.transform = '';
        var fast = Math.abs(s.dx) / Math.max(1, e.timeStamp - s.t) > 0.3 && Math.abs(s.dx) > 24;
        if (e.type === 'pointerup' && (Math.abs(s.dx) > 70 || fast)) { var dir = s.dx < 0 ? 1 : -1; turn(dir); glide(dir * 60, 260); }
        else glide(s.dx * 0.8, 220);
      };
      stack.addEventListener('pointerup', release);
      stack.addEventListener('pointercancel', release);
      stack.addEventListener('click', function (e) { if (swiped) { e.preventDefault(); e.stopPropagation(); swiped = false; } }, true);   // a swipe is not a tap
    }

    joins.forEach(function (j) {
      j.addEventListener('click', function () {
        var on = j.getAttribute('aria-pressed') !== 'true', name = j.getAttribute('data-name');
        j.setAttribute('aria-pressed', on ? 'true' : 'false');
        j.setAttribute('aria-label', on ? name + ' is in The Ashen Road' : 'Add ' + name + ' to The Ashen Road');
        $$('.lp-join-text', j)[0].textContent = on ? 'In campaign' : 'Add to campaign';
        var sheet = j.closest('[data-sheet]');
        var tok = toks.filter(function (t) { return t.getAttribute('data-for') === sheet.id; })[0];
        if (tok) tok.closest('.lp-pm-item').setAttribute('data-in', on ? 'true' : 'false');      // the green tick on their portrait
      });
    });

    tilt(root);
  };

  // -- 03: the battle tracker (DL-194: floating pieces, no turn track any more; the brass turn row is the marker).  Pick who you are acting on, then Damage or Heal (the bar and the number move, a rust trail shows what was lost, a number rises off the row);
  //    toggle conditions; Next turn moves the brass marker down the order and the track above it, and starts a new round when it wraps.  An NPC at 0 is down; a player at 0
  //    makes a death save at the start of their turn (three passes: stable, three fails: gone), takes a fail from damage, and is back up with any healing.  Everything is said in the log. --
  pieces.battle = function (root) {
    var rows = $$('.lp-who', root);
    var picks = $$('.lp-who-pick', root);
    var segs = $$('.lp-medal-ring path', root);                           // the ring around the round number: one arc a combatant, lit up to whose turn it is
    var roundEl = $$('[data-round]', root)[0];
    var elapsedEl = $$('[data-elapsed]', root)[0];
    var targetEl = $$('[data-target]', root)[0];
    var hpEl = $$('[data-target-hp]', root)[0], acEl = $$('[data-target-ac]', root)[0];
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
      if (hpEl) hpEl.textContent = h.hp + ' of ' + h.max;
      if (acEl) acEl.textContent = h.ac;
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

    tilt(root);
  };

  // -- 04: the map.  The tutorial's map and grid (22 by 11 squares of 5 ft).  Move: drag a token (it follows the pointer and eases onto its square on release; the arrow keys move it one square);
  //    a click on a token opens a small menu: show its 30 ft range, hide it from players, lock it in place.  Measure: drag for a straight line read in squares and feet, to one decimal place, as the
  //    editor does.  Shape: pick one of four (rectangle, circle, cone, free draw) and a colour (the editor's eight) and draw it; the box shapes and the cone's point sit on the corners of the squares,
  //    and each says how big it is in squares and feet.  With the Move tool a click on a shape selects it (a dashed box and a Delete button; Delete or Backspace works too).  Reveal and Cover: paint the fog away or back.  The DM sees through the fog; in a player's view whatever is in it (or hidden) disappears.  The fog is a small canvas
  //    (16px a square) in the editor's own colour. --
  pieces.map = function (root) {
    var CW = 22, CH = 11, FEET = 5, PX = 16, SPEED = 6;
    var stage = $$('[data-stage]', root)[0];
    if (!stage) return;
    var canvas = $$('.lp-fog', root)[0];
    var ctx = canvas && canvas.getContext ? canvas.getContext('2d', { willReadFrequently: true }) : null;
    var ruler = $$('.lp-ruler', root)[0], trail = $$('.lp-trail', root)[0];
    var bubble = $$('.lp-bubble', root)[0], ghost = $$('.lp-ghost', root)[0], brush = $$('.lp-brush', root)[0], range = $$('.lp-range', root)[0];
    var menu = $$('.lp-menu', root)[0], menuTitle = $$('[data-menu-title]', root)[0], menuItems = $$('.lp-menu-item', root);
    var hint = $$('[data-hint]', root)[0];
    var readout = $$('[data-readout-text]', root)[0];
    var shapes = $$('.lp-shapes', root)[0], selBox = $$('.lp-sel', root)[0], delBtn = $$('.lp-del', root)[0], colors = $$('.lp-colors', root)[0], swatches = $$('.lp-sw', root), kinds = $$('.lp-shape-kind', root);
    var tools = $$('.lp-tool[data-tool]', root);
    var shapeBtn = tools.filter(function (t) { return t.getAttribute('data-tool') === 'shape'; })[0];
    var viewBtn = $$('[data-view-toggle]', root)[0];
    var tokens = $$('.lp-tok', root).map(function (el) { return { el: el, name: el.getAttribute('data-name'), x: parseFloat(el.getAttribute('data-x')), y: parseFloat(el.getAttribute('data-y')), hidden: false, locked: false }; });
    var tool = 'move', drag = null, frame = 0, suppress = false, menuTok = null, rangeTok = null, shapeColor = '#c9a24b', kind = 'rect', made = [], sel = null;
    var idle = { move: '', measure: 'Drag across the map to measure.',  reveal: 'Drag over the fog to reveal what is under it.', cover: 'Drag to cover the map with fog again.' };

    var draws = { rect: 'Rectangle: drag across the map to draw one.', circle: 'Circle: drag out from where it starts to set its size.', cone: 'Cone: press at its point and drag out for its reach and direction.', free: 'Free draw: drag across the map.' };
    function shapeIdle() { return draws[kind] + ' Delete takes the last one away.'; }
    function say(msg) { if (readout) readout.textContent = msg; }
    function quiet() { if (hint) hint.classList.add('is-gone'); }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    // On a narrow frame the CSS stands the map on end (a quarter turn anticlockwise) and keeps its first 16 columns, where the
    // camp is.  Everything here stays in the map's own squares; only the way to and from the screen turns.
    function upright() { return stage.offsetHeight > stage.offsetWidth; }
    var UP = 16;                                             // columns shown when upright
    function wide() { return upright() ? UP : CW; }          // the right-hand limit of what can be reached
    function screen(p) { return upright() ? { x: p.y / CH, y: (UP - p.x) / UP } : { x: p.x / CW, y: p.y / CH }; }     // as fractions of the stage
    function cells(e) {
      var r = stage.getBoundingClientRect();
      if (upright()) return { x: clamp((1 - (e.clientY - r.top) / r.height) * UP, 0, UP), y: clamp((e.clientX - r.left) / r.width * CH, 0, CH) };
      return { x: clamp((e.clientX - r.left) / r.width * CW, 0, CW), y: clamp((e.clientY - r.top) / r.height * CH, 0, CH) };
    }
    function centre(p) { return { x: clamp(Math.floor(p.x) + 0.5, 0.5, wide() - 0.5), y: clamp(Math.floor(p.y) + 0.5, 0.5, CH - 0.5) }; }
    function at(el, p) { var s = screen(p); el.style.left = (s.x * 100).toFixed(4) + '%'; el.style.top = (s.y * 100).toFixed(4) + '%'; }
    function reads(a, b) {                                   // the straight-line distance, in squares and feet, to one decimal place
      var len = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
      var n = Math.round(len * 10) / 10, ft = Math.round(len * FEET * 10) / 10;
      return { len: len, text: n + (n === 1 ? ' square' : ' squares') + ' \u00b7 ' + ft + ' ft' };
    }

    // ---- the fog ----
    function stamp(c, r, erase) {
      var x = c.x * PX, y = c.y * PX, rad = r * PX, g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      var col = erase ? '0,0,0' : '205,209,215';
      g.addColorStop(0, 'rgba(' + col + ',1)'); g.addColorStop(0.55, 'rgba(' + col + ',0.92)'); g.addColorStop(1, 'rgba(' + col + ',0)');
      ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
    function line(a, b, r, erase) {
      var d = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)), steps = Math.max(1, Math.ceil(d / (r * 0.3)));
      for (var i = 1; i <= steps; i++) stamp({ x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps }, r, erase);
    }
    function foggy(t) {
      if (!ctx) return false;
      var px = clamp(Math.round(t.x * PX), 0, canvas.width - 1), py = clamp(Math.round(t.y * PX), 0, canvas.height - 1);
      return ctx.getImageData(px, py, 1, 1).data[3] > 128;
    }
    function label(t) {
      var st = [];
      if (t.el.classList.contains('is-fogged')) st.push('in the fog');
      if (t.hidden) st.push('hidden from players');
      if (t.locked) st.push('locked');
      return t.name + ', token' + (st.length ? ', ' + st.join(', ') : '') + '. Drag it, use the arrow keys to move it one square, or press Enter for its options.';
    }
    function refresh() {
      frame = 0;
      tokens.forEach(function (t) { t.el.classList.toggle('is-fogged', foggy(t)); t.el.setAttribute('aria-label', label(t)); });
    }
    function later() { if (!frame) frame = window.requestAnimationFrame(refresh); }
    function paintFog() {
      if (!ctx) return;
      var seed = 20261129;
      function rand() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgb(205,209,215)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (var i = 0; i < 80; i++) {                        // a little smoke: soft lighter and darker patches, the same every time
        var x = rand() * canvas.width, y = rand() * canvas.height, r = 14 + rand() * 40, light = rand() > 0.45, a = 0.14 + rand() * 0.16;
        var g = ctx.createRadialGradient(x, y, 0, x, y, r);
        var c = light ? '255,255,255' : '140,150,166';
        g.addColorStop(0, 'rgba(' + c + ',' + a.toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + c + ',0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      [[13, 3.6, 8.4], [9.2, 4.2, 5.2], [16.8, 6.4, 6], [7.2, 1.8, 4.2], [19.4, 2.2, 5]].forEach(function (c) { stamp({ x: c[0], y: c[1] }, c[2], true); });
    }

    // ---- the measure ----
    function showLine(el, a, b) {
      el.setAttribute('x1', a.x); el.setAttribute('y1', a.y); el.setAttribute('x2', b.x); el.setAttribute('y2', b.y);
      el.classList.add('is-on');
    }
    function hideMeasure() {
      if (ruler) ruler.classList.remove('is-on');
      if (trail) trail.classList.remove('is-on');
      if (bubble) bubble.hidden = true;
      if (ghost) ghost.hidden = true;
    }
    function tag(a, b, text) {
      if (!bubble) return;
      bubble.hidden = false; bubble.textContent = text;
      at(bubble, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }

    // ---- the token menu: a few options, near the token ----
    function itemText(item, text) { var s = $$('span', item)[0]; if (s) s.textContent = text; }
    function closeMenu(back) {
      if (!menu || menu.hidden) return;
      menu.hidden = true;
      var t = menuTok; menuTok = null;
      if (back && t) t.el.focus();
    }
    function openMenu(t, byKey) {
      if (!menu) return;
      quiet();
      deselect();
      menuTok = t;
      if (menuTitle) menuTitle.textContent = t.name;
      menuItems.forEach(function (it) {
        var act = it.getAttribute('data-act'), on = act === 'range' ? rangeTok === t : act === 'hide' ? t.hidden : t.locked;
        it.setAttribute('aria-checked', on ? 'true' : 'false');
        itemText(it, act === 'range' ? (on ? 'Hide the range' : 'Show 30 ft range') : act === 'hide' ? (on ? 'Show to players' : 'Hide from players') : (on ? 'Unlock' : 'Lock in place'));
      });
      menu.hidden = false;
      var r = stage.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
      var sp = screen(t), px = sp.x * r.width, py = sp.y * r.height, above = py - h - 28 > 6;
      menu.style.left = clamp(px - w / 2, 8, Math.max(8, r.width - w - 8)).toFixed(1) + 'px';
      menu.style.top = (above ? py - h - 26 : Math.min(py + 26, r.height - h - 8)).toFixed(1) + 'px';
      if (byKey && menuItems[0]) menuItems[0].focus();
    }
    menuItems.forEach(function (it, i) {
      it.addEventListener('click', function () {
        var t = menuTok, act = it.getAttribute('data-act');
        if (!t) return;
        if (act === 'range') {
          rangeTok = rangeTok === t ? null : t;
          if (range) { range.hidden = !rangeTok; if (rangeTok) at(range, t); }
          say(rangeTok ? t.name + ' can move 30 ft: ' + SPEED + ' squares.' : 'The range is hidden.');
        } else if (act === 'hide') {
          t.hidden = !t.hidden;
          t.el.classList.toggle('is-dmonly', t.hidden);
          say(t.hidden ? t.name + ' is hidden from players.' : t.name + ' is shown to players.');
        } else {
          t.locked = !t.locked;
          t.el.classList.toggle('is-locked', t.locked);
          say(t.locked ? t.name + ' is locked in place.' : t.name + ' is unlocked.');
        }
        t.el.setAttribute('aria-label', label(t));
        closeMenu(true);
      });
      it.addEventListener('keydown', function (e) {
        var j = -1;
        if (e.key === 'ArrowDown') j = (i + 1) % menuItems.length;
        else if (e.key === 'ArrowUp') j = (i - 1 + menuItems.length) % menuItems.length;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = menuItems.length - 1;
        else if (e.key === 'Tab') { closeMenu(); return; }
        if (j >= 0) { e.preventDefault(); menuItems[j].focus(); }
      });
    });
    document.addEventListener('pointerdown', function (e) {
      if (!menu || menu.hidden) return;
      if (menu.contains(e.target) || (menuTok && menuTok.el.contains(e.target))) return;
      closeMenu();
    }, true);

    // ---- the colour choice, which opens under the tool bar while the shape tool is in hand ----
    function closeColors() {
      if (!colors || colors.hidden) return;
      var inside = colors.contains(document.activeElement);
      colors.hidden = true;
      if (shapeBtn) { shapeBtn.setAttribute('aria-expanded', 'false'); if (inside) shapeBtn.focus(); }        // focus does not fall to the page when what held it goes away
    }
    function openColors() {
      if (!colors || !shapeBtn) return;
      colors.hidden = false;
      shapeBtn.setAttribute('aria-expanded', 'true');
      var mid = shapeBtn.offsetLeft + shapeBtn.offsetWidth / 2, bar = colors.offsetParent ? colors.offsetParent.clientWidth : 0;
      var left = clamp(mid - colors.offsetWidth / 2, 6, Math.max(6, bar - colors.offsetWidth - 6));
      colors.style.left = left.toFixed(1) + 'px';
      colors.style.setProperty('--arrow', (mid - left).toFixed(1) + 'px');
    }
    function pickColor(sw, focus) {
      shapeColor = sw.getAttribute('data-color');
      swatches.forEach(function (s) { var on = s === sw; s.setAttribute('aria-checked', on ? 'true' : 'false'); s.tabIndex = on ? 0 : -1; });
      say(sw.getAttribute('aria-label') + '. ' + shapeIdle());
      if (focus) sw.focus();
    }
    function pickKind(k, focus) {
      kind = k.getAttribute('data-kind');
      kinds.forEach(function (x) { var on = x === k; x.setAttribute('aria-checked', on ? 'true' : 'false'); x.tabIndex = on ? 0 : -1; });
      say(shapeIdle());
      if (focus) k.focus();
    }
    kinds.forEach(function (k) { k.addEventListener('click', function () { pickKind(k); }); });
    roving(kinds, pickKind);
    swatches.forEach(function (s) { s.addEventListener('click', function () { pickColor(s); }); });
    roving(swatches, pickColor);

    // ---- tools and the player's view ----
    function setTool(name, focus) {
      tool = name;
      root.setAttribute('data-tool', name);
      tools.forEach(function (t) { var on = t.getAttribute('data-tool') === name; t.setAttribute('aria-checked', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
      if (name !== 'measure') hideMeasure();
      if (name !== 'move') deselect();
      if (brush && name !== 'reveal' && name !== 'cover') brush.hidden = true;
      closeMenu();
      if (name === 'shape') openColors(); else closeColors();
      say(name === 'shape' ? shapeIdle() : idle[name]);
      quiet();
    }
    tools.forEach(function (t) {
      t.addEventListener('click', function () {
        var name = t.getAttribute('data-tool');
        if (name === 'shape' && tool === 'shape') { if (colors.hidden) openColors(); else closeColors(); return; }       // the shape tool again: the colours come and go
        setTool(name);
      });
    });
    roving(tools, function (t, focus) { setTool(t.getAttribute('data-tool'), focus); });
    if (viewBtn) viewBtn.addEventListener('click', function () {
      var on = viewBtn.getAttribute('aria-pressed') !== 'true';
      viewBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      root.setAttribute('data-view', on ? 'player' : 'dm');
      closeMenu();
      closeColors();
      deselect();
      say(on ? 'A player\u2019s view: what is in the fog, or hidden, disappears.' : 'The DM\u2019s view: you see through the fog.');
      quiet();
    });

    // ---- tokens ----
    function moveTo(t, p) { t.x = p.x; t.y = p.y; at(t.el, p); if (rangeTok === t && range) at(range, p); }
    tokens.forEach(function (t) {
      var el = t.el;
      el.addEventListener('pointerdown', function (e) {
        if (tool !== 'move' || (e.button && e.button !== 0)) return;
        e.preventDefault();
        quiet();
        if (t.locked) return;
        closeMenu();
        var p = cells(e);
        drag = { kind: 'token', id: e.pointerId, t: t, from: { x: t.x, y: t.y }, dx: t.x - p.x, dy: t.y - p.y, sx: e.clientX, sy: e.clientY, moved: false };
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that is already gone */ }
      });
      el.addEventListener('pointermove', function (e) {
        if (!drag || drag.kind !== 'token' || drag.t !== t || drag.id !== e.pointerId) return;
        if (!drag.moved) {
          if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 5) return;           // a click is not a drag
          drag.moved = true;
          el.classList.add('is-drag');
        }
        var p = cells(e), free = { x: clamp(p.x + drag.dx, 0.5, wide() - 0.5), y: clamp(p.y + drag.dy, 0.5, CH - 0.5) };
        at(el, free);
        if (rangeTok === t && range) at(range, free);
        var to = centre(free);
        if (ghost) { ghost.hidden = false; at(ghost, to); }
        var m = reads(drag.from, to);
        if (m.len > 0.05) { if (trail) showLine(trail, drag.from, to); tag(drag.from, to, m.text); }
        else { if (trail) trail.classList.remove('is-on'); if (bubble) bubble.hidden = true; }
      });
      function drop(e) {
        if (!drag || drag.kind !== 'token' || drag.t !== t || drag.id !== e.pointerId) return;
        var d = drag;
        drag = null;
        try { el.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
        if (!d.moved) return;                                  // a click: the click handler opens the menu
        suppress = true;
        window.setTimeout(function () { suppress = false; }, 0);
        var p = cells(e), to = centre({ x: clamp(p.x + d.dx, 0.5, wide() - 0.5), y: clamp(p.y + d.dy, 0.5, CH - 0.5) }), m = reads(d.from, to);
        el.classList.remove('is-drag');
        moveTo(t, to);
        hideMeasure();
        say(m.len > 0.05 ? t.name + ' moved ' + m.text + '.' : idle.move);
        later();
      }
      el.addEventListener('pointerup', drop);
      el.addEventListener('pointercancel', drop);
      el.addEventListener('click', function (e) {
        if (suppress) { suppress = false; return; }
        if (menuTok === t && !menu.hidden) closeMenu(); else openMenu(t, e.detail === 0);
      });
      el.addEventListener('keydown', function (e) {
        var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!d) return;
        if (upright()) d = [-d[1], d[0]];                  // the arrows mean what they point at on screen
        e.preventDefault();
        quiet();
        closeMenu();
        if (t.locked) { say(t.name + ' is locked in place.'); return; }
        var to = { x: clamp(Math.floor(t.x) + 0.5 + d[0], 0.5, wide() - 0.5), y: clamp(Math.floor(t.y) + 0.5 + d[1], 0.5, CH - 0.5) };
        if (to.x === t.x && to.y === t.y) { say(t.name + ' is at the edge of the map.'); return; }
        moveTo(t, to);
        say(t.name + ' moved 1 square \u00b7 ' + FEET + ' ft.');
        later();
      });
    });

    // ---- the map itself: measure, reveal, cover ----
    stage.addEventListener('pointerdown', function (e) {
      if (tool === 'move' || (e.button && e.button !== 0)) return;
      e.preventDefault();
      quiet();
      var p = cells(e);
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that is already gone */ }
      if (tool === 'shape' && shapes) {
        closeColors();
        drag = startShape(p, e.pointerId);
      } else if (tool === 'measure') {
        var a = centre(p);
        drag = { kind: 'measure', id: e.pointerId, a: a };
        hideMeasure();
        if (ruler) showLine(ruler, a, a);
      } else if (ctx) {
        drag = { kind: tool, id: e.pointerId, last: p };
        stamp(p, 2.2, tool === 'reveal');
        later();
      }
    });
    stage.addEventListener('pointermove', function (e) {
      var p = cells(e);
      if (brush && (tool === 'reveal' || tool === 'cover')) { brush.hidden = false; at(brush, p); }
      if (!drag || drag.id !== e.pointerId) return;
      if (drag.kind === 'shape') {
        growShape(drag, p);
      } else if (drag.kind === 'measure') {
        var b = centre(p), m = reads(drag.a, b);
        if (ruler) showLine(ruler, drag.a, b);
        if (m.len > 0.05) { tag(drag.a, b, m.text); say(m.text); }
      } else if (drag.kind === 'reveal' || drag.kind === 'cover') {
        line(drag.last, p, 2.2, drag.kind === 'reveal');
        drag.last = p;
        later();
      }
    });
    // ---- selecting a shape (Move tool): a dashed box and a Delete button; Delete or Backspace works too, as in the editor ----
    function deselect() {
      sel = null;
      if (selBox) selBox.classList.remove('is-on');
      if (delBtn) delBtn.hidden = true;
    }
    function select(node) {
      if (!node || !selBox || !delBtn) return;
      sel = node;
      closeMenu();
      var b = node.getBBox(), pad = 0.12;
      selBox.setAttribute('x', b.x - pad); selBox.setAttribute('y', b.y - pad); selBox.setAttribute('width', b.width + pad * 2); selBox.setAttribute('height', b.height + pad * 2);
      selBox.classList.add('is-on');
      delBtn.hidden = false;
      var below = b.y < 1.6;
      delBtn.classList.toggle('is-below', below);
      at(delBtn, { x: clamp(b.x + b.width + pad, 3, CW), y: below ? b.y + b.height + pad : b.y - pad });
    }
    function removeShape(node) {
      if (!node) return;
      var i = made.indexOf(node);
      if (i >= 0) made.splice(i, 1);
      if (node === sel) deselect();
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    if (shapes) shapes.addEventListener('click', function (e) {
      if (tool !== 'move' || !e.target.closest) return;
      var node = e.target.closest('[data-shape]');
      if (node) { quiet(); select(node); try { node.focus({ preventScroll: true }); } catch (err) { /* not focusable here */ } }
    });
    if (delBtn) delBtn.addEventListener('click', function () {
      var node = sel;
      if (!node) return;
      var what = node.getAttribute('data-shape');
      removeShape(node);
      say({ rect: 'Rectangle', circle: 'Circle', cone: 'Cone', free: 'Free draw' }[what] + ' deleted.');
      if (tools[0]) tools[0].focus();
    });
    stage.addEventListener('pointerdown', function (e) {                // a press on bare map lets go of the selection
      if (sel && tool === 'move' && e.target.closest && !e.target.closest('[data-shape], .lp-del')) deselect();
    });

    // ---- shapes: the editor's four, drawn the way it draws them (a box from corner to corner, an oval in a box, a 60 degree wedge from its point, a freehand line) ----
    function ns(tag) { return document.createElementNS('http://www.w3.org/2000/svg', tag); }
    function corner(p) { return { x: Math.round(p.x), y: Math.round(p.y) }; }        // the nearest corner of the squares
    function n3(v) { return Math.round(v * 1000) / 1000; }
    function squares(n) { return n + (n === 1 ? ' square' : ' squares'); }
    function startShape(p, id) {
      var k = kind, el = ns(k === 'rect' ? 'rect' : k === 'circle' ? 'ellipse' : k === 'cone' ? 'path' : 'polyline');
      el.setAttribute('class', 'lp-s lp-s--' + k + ' is-new');
      el.setAttribute('stroke', shapeColor);
      el.setAttribute('fill', k === 'free' ? 'none' : shapeColor);
      var root_ = el, hit = null;
      if (k === 'free') { root_ = ns('g'); hit = ns('polyline'); hit.setAttribute('class', 'lp-hit'); root_.appendChild(hit); root_.appendChild(el); }
      root_.setAttribute('data-shape', k);
      shapes.appendChild(root_);
      var d = { kind: 'shape', shape: k, id: id, el: el, root: root_, hit: hit, s: k === 'free' ? p : (k === 'cone' ? corner(p) : corner(p)), pts: [p], w: 0, h: 0, side: 0, reach: 1 };
      growShape(d, p);
      return d;
    }
    function growShape(d, p) {
      var s = d.s, el = d.el;
      if (d.shape === 'rect') {
        var q = corner(p);
        d.w = Math.abs(q.x - s.x); d.h = Math.abs(q.y - s.y);
        el.setAttribute('x', Math.min(s.x, q.x)); el.setAttribute('y', Math.min(s.y, q.y)); el.setAttribute('width', d.w); el.setAttribute('height', d.h);
      } else if (d.shape === 'circle') {
        var c = corner(p), dx = c.x - s.x, dy = c.y - s.y;
        d.side = Math.max(Math.abs(dx), Math.abs(dy));
        el.setAttribute('cx', s.x + (dx < 0 ? -d.side : d.side) / 2); el.setAttribute('cy', s.y + (dy < 0 ? -d.side : d.side) / 2);
        el.setAttribute('rx', d.side / 2); el.setAttribute('ry', d.side / 2);
      } else if (d.shape === 'cone') {
        var ex = p.x - s.x, ey = p.y - s.y, a = Math.atan2(ey, ex), half = Math.PI / 6;
        d.reach = Math.max(1, Math.round(Math.sqrt(ex * ex + ey * ey) * 2) / 2);        // in half squares, and never less than one
        var x1 = n3(s.x + d.reach * Math.cos(a - half)), y1 = n3(s.y + d.reach * Math.sin(a - half)), x2 = n3(s.x + d.reach * Math.cos(a + half)), y2 = n3(s.y + d.reach * Math.sin(a + half));
        el.setAttribute('d', 'M ' + s.x + ' ' + s.y + ' L ' + x1 + ' ' + y1 + ' A ' + d.reach + ' ' + d.reach + ' 0 0 1 ' + x2 + ' ' + y2 + ' Z');
      } else {
        var last = d.pts[d.pts.length - 1];
        if ((p.x - last.x) * (p.x - last.x) + (p.y - last.y) * (p.y - last.y) > 0.0036) d.pts.push(p);
        var pts = d.pts.map(function (q2) { return n3(q2.x) + ',' + n3(q2.y); }).join(' ');
        el.setAttribute('points', pts);
        if (d.hit) d.hit.setAttribute('points', pts);
      }
    }
    function finishShape(d) {                                  // a bare click still makes something: a square, a one-square circle, a dot
      var msg;
      if (d.shape === 'rect') {
        if (!d.w || !d.h) { d.w = 1; d.h = 1; d.el.setAttribute('x', clamp(Math.floor(d.s.x), 0, CW - 1)); d.el.setAttribute('y', clamp(Math.floor(d.s.y), 0, CH - 1)); d.el.setAttribute('width', 1); d.el.setAttribute('height', 1); }
        msg = 'Rectangle: ' + d.w + ' \u00d7 ' + d.h + (d.w * d.h === 1 ? ' square' : ' squares') + ' \u00b7 ' + (d.w * FEET) + ' \u00d7 ' + (d.h * FEET) + ' ft.';
      } else if (d.shape === 'circle') {
        if (!d.side) { d.side = 1; d.el.setAttribute('cx', d.s.x + 0.5); d.el.setAttribute('cy', d.s.y + 0.5); d.el.setAttribute('rx', 0.5); d.el.setAttribute('ry', 0.5); }
        msg = 'Circle: ' + squares(d.side) + ' across \u00b7 ' + (d.side * FEET) + ' ft.';
      } else if (d.shape === 'cone') {
        msg = 'Cone: ' + squares(d.reach) + ' long \u00b7 ' + (d.reach * FEET) + ' ft, 60\u00b0 wide.';
      } else {
        if (d.pts.length < 2) {
          var dot = n3(d.pts[0].x) + ',' + n3(d.pts[0].y) + ' ' + n3(d.pts[0].x + 0.001) + ',' + n3(d.pts[0].y);
          d.el.setAttribute('points', dot); if (d.hit) d.hit.setAttribute('points', dot);
        }
        msg = 'Free draw: done.';
      }
      d.el.setAttribute('class', 'lp-s lp-s--' + d.shape);
      var what = { rect: 'Rectangle', circle: 'Circle', cone: 'Cone', free: 'Free draw' }[d.shape];
      d.root.setAttribute('role', 'button'); d.root.setAttribute('tabindex', '0');
      d.root.setAttribute('aria-label', what + '. Press Delete to remove it.');
      d.root.addEventListener('focus', function () { select(d.root); });
      made.push(d.root);
      if (made.length > 10) { var old = made.shift(); if (old === sel) deselect(); if (old.parentNode) old.parentNode.removeChild(old); }
      say(msg + ' Use Move to select it.');
    }
    function lift(e) {
      if (!drag || drag.kind === 'token' || drag.id !== e.pointerId) return;
      if (drag.kind === 'shape') finishShape(drag);
      if (drag.kind === 'reveal') say('Fog revealed. Switch to the player\u2019s view to see what they see.');
      if (drag.kind === 'cover') say('Fog covers the map again.');
      drag = null;
      later();
    }
    stage.addEventListener('pointerup', lift);
    stage.addEventListener('pointercancel', lift);
    stage.addEventListener('pointerleave', function () { if (brush && !drag) brush.hidden = true; });
    root.addEventListener('keydown', function (e) {
      if ((e.key === 'Delete' || e.key === 'Backspace') && (sel || (tool === 'shape' && made.length))) {
        e.preventDefault();
        var gone = sel || made[made.length - 1], kindName = { rect: 'Rectangle', circle: 'Circle', cone: 'Cone', free: 'Free draw' }[gone.getAttribute('data-shape')];
        removeShape(gone);
        say(kindName + ' deleted.');
        if (tool === 'move' && tools[0]) tools[0].focus();
        return;
      }
      if (e.key !== 'Escape') return;
      if (sel) { deselect(); say(idle[tool]); return; }
      if (menu && !menu.hidden) { closeMenu(true); return; }
      if (colors && !colors.hidden) { closeColors(); if (shapeBtn) shapeBtn.focus(); return; }
      hideMeasure(); say(idle[tool]);
    });

    paintFog();
    // put everything where it belongs for the way the map stands now, and again when that changes
    var stood = null;
    function place() {
      if (upright() === stood) return;
      stood = upright();
      closeMenu(); deselect(); hideMeasure();
      tokens.forEach(function (t) { t.x = Math.min(t.x, wide() - 0.5); at(t.el, t); });   // none left outside the crop
      if (rangeTok && range) at(range, rangeTok);
    }
    place();
    window.addEventListener('resize', place);
    refresh();

    tilt(root);
  };

  $$('[data-lp]').forEach(function (root) {
    var make = pieces[root.getAttribute('data-lp')];
    if (!make) return;
    reveal(root);
    try { make(root); } catch (err) { if (window.console) console.error('landing preview:', err); }
  });
})();

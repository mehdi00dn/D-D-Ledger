/* Account settings: one section at a time (the page shows everything if this script does not run), and the theme choice. */
(function () {
  'use strict';
  var nav = document.querySelector('.account-nav');
  if (nav) {
    var links = Array.prototype.slice.call(nav.querySelectorAll('[data-section-link]'));
    var parts = Array.prototype.slice.call(document.querySelectorAll('[data-section]'));
    var names = links.map(function (l) { return l.getAttribute('data-section-link'); });

    var show = function (name, remember) {
      parts.forEach(function (p) {
        p.hidden = p.getAttribute('data-section').split(' ').indexOf(name) < 0;
        p.classList.remove('acct-enter');
      });
      if (remember) {                                   // a switch by hand: the new section eases in
        void nav.offsetWidth;
        parts.forEach(function (p) { if (!p.hidden) p.classList.add('acct-enter'); });
      }
      links.forEach(function (l) {
        var on = l.getAttribute('data-section-link') === name;
        l.classList.toggle('active', on);
        if (on) l.setAttribute('aria-current', 'page'); else l.removeAttribute('aria-current');
      });
      if (remember) { try { sessionStorage.setItem('account-section', name); } catch (e) { /* private mode */ } }
    };

    var sectionOf = function (el) {
      var host = el && el.closest('[data-section]');
      return host ? host.getAttribute('data-section').split(' ')[0] : null;
    };

    var initial = function () {
      var hash = decodeURIComponent(location.hash.slice(1));
      if (names.indexOf(hash) >= 0) return { name: hash };
      var target = hash && document.getElementById(hash);                       // e.g. #email-panel, #showcase
      if (target && sectionOf(target)) return { name: sectionOf(target), scrollTo: target };
      if (document.querySelector('#email-error, #username-error, #password-error') || /[?&](pw|un|out|mail)=/.test(location.search)) return { name: 'security' };
      if (document.querySelector('#delete-error')) return { name: 'data' };
      try {
        var saved = sessionStorage.getItem('account-section');
        if (names.indexOf(saved) >= 0) return { name: saved };
      } catch (e) { /* ignore */ }
      return { name: 'profile' };
    };

    var start = initial();
    show(start.name, false);
    if (start.scrollTo) start.scrollTo.scrollIntoView({ block: 'start' });

    window.addEventListener('hashchange', function () {                  // a link to #data or #email-panel from this same page
      var hash = decodeURIComponent(location.hash.slice(1));
      var target = names.indexOf(hash) >= 0 ? null : (hash && document.getElementById(hash));
      var name = names.indexOf(hash) >= 0 ? hash : sectionOf(target);
      if (!name) return;
      show(name, true);
      if (target) target.scrollIntoView({ block: 'start' });
    });

    nav.addEventListener('click', function (e) {
      var link = e.target.closest('[data-section-link]');
      if (!link) return;
      e.preventDefault();
      var name = link.getAttribute('data-section-link');
      show(name, true);
      if (history.replaceState) history.replaceState(null, '', '#' + name);
    });
  }

  // Theme: dark, light, or follow the device.  The head script of every page reads the same key.
  var radios = document.querySelectorAll('input[name="theme_pref"]');
  if (radios.length) {
    var media = window.matchMedia('(prefers-color-scheme: light)');
    var apply = function (pref) {
      var theme = pref === 'system' ? (media.matches ? 'light' : 'dark') : pref;
      document.documentElement.setAttribute('data-theme', theme);
    };
    var stored = null;
    try { stored = (localStorage.getItem('oaken-theme') || localStorage.getItem('ledger-theme')); } catch (e) { /* ignore */ }
    var current = stored === 'light' || stored === 'dark' || stored === 'system' ? stored : (document.documentElement.getAttribute('data-theme') || 'dark');
    radios.forEach(function (r) { r.checked = r.value === current; });
    radios.forEach(function (r) {
      r.addEventListener('change', function () {
        try { localStorage.setItem('oaken-theme', r.value); } catch (e) { /* ignore */ }
        apply(r.value);
      });
    });
    var onDeviceChange = function () {
      var now = null;
      try { now = (localStorage.getItem('oaken-theme') || localStorage.getItem('ledger-theme')); } catch (e) { /* ignore */ }
      if (now === 'system') apply('system');
    };
    if (media.addEventListener) media.addEventListener('change', onDeviceChange);
  }
}());

/* Favourite classes: say how many are picked, and hold the rest once the limit is reached. */
(function () {
  'use strict';
  var count = document.querySelector('.class-count');
  if (!count) return;
  var max = parseInt(count.getAttribute('data-max'), 10);
  var boxes = Array.prototype.slice.call(document.querySelectorAll('input[name="favourite_classes"]'));
  var update = function () {
    var picked = boxes.filter(function (b) { return b.checked; }).length;
    count.textContent = '(' + picked + ' of ' + max + ' picked)';
    boxes.forEach(function (b) { b.disabled = !b.checked && picked >= max; });
  };
  boxes.forEach(function (b) { b.addEventListener('change', update); });
  update();
}());

/* Dropdowns: the settings' selects get the app's own list.  The real <select> stays in the form and holds the value. */
(function () {
  'use strict';
  Array.prototype.forEach.call(document.querySelectorAll('.account-layout select'), function (select, n) {
    var wrap = document.createElement('div'), button = document.createElement('button'), list = document.createElement('ul');
    var label = document.querySelector('label[for="' + select.id + '"]');
    var active = 0, typed = '', typedAt = 0;
    wrap.className = 'oak-select';
    button.type = 'button';
    button.id = 'oak-select-' + n;
    button.className = 'oak-select-button';
    button.setAttribute('role', 'combobox');
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', button.id + '-list');
    list.id = button.id + '-list';
    list.className = 'oak-select-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    var items = Array.prototype.map.call(select.options, function (option, i) {
      var li = document.createElement('li');
      li.id = button.id + '-' + i;
      li.setAttribute('role', 'option');
      li.textContent = option.textContent;
      li.addEventListener('mousedown', function (e) { e.preventDefault(); });      // keep the focus on the button
      li.addEventListener('mousemove', function () { mark(i); });
      li.addEventListener('click', function () { pick(i); });
      list.appendChild(li);
      return li;
    });
    var show = function () {
      button.textContent = select.selectedIndex >= 0 ? select.options[select.selectedIndex].textContent : '';
      items.forEach(function (li, i) { li.setAttribute('aria-selected', i === select.selectedIndex ? 'true' : 'false'); });
    };
    var mark = function (i) {
      active = Math.max(0, Math.min(items.length - 1, i));
      items.forEach(function (li, k) { li.classList.toggle('is-active', k === active); });
      button.setAttribute('aria-activedescendant', items[active].id);
      var li = items[active];
      if (li.offsetTop < list.scrollTop) list.scrollTop = li.offsetTop;
      else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
    };
    var open = function (byKey) {
      list.hidden = false;
      var box = button.getBoundingClientRect();
      wrap.classList.toggle('opens-up', window.innerHeight - box.bottom < list.offsetHeight + 16 && box.top > list.offsetHeight);
      wrap.classList.toggle('by-key', !!byKey);
      button.setAttribute('aria-expanded', 'true');
      mark(select.selectedIndex);
    };
    var close = function () {
      list.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      button.removeAttribute('aria-activedescendant');
    };
    var pick = function (i) {
      close();
      if (i === select.selectedIndex) return;
      select.selectedIndex = i;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    button.addEventListener('click', function () { if (list.hidden) open(false); else close(); });
    button.addEventListener('blur', close);
    button.addEventListener('keydown', function (e) {
      var key = e.key;
      if (list.hidden) {
        if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') { e.preventDefault(); open(true); }
        return;
      }
      if (key === 'Escape') { e.preventDefault(); close(); }
      else if (key === 'Enter' || key === ' ') { e.preventDefault(); pick(active); }
      else if (key === 'Tab') pick(active);
      else if (key === 'ArrowDown') { e.preventDefault(); mark(active + 1); }
      else if (key === 'ArrowUp') { e.preventDefault(); mark(active - 1); }
      else if (key === 'Home') { e.preventDefault(); mark(0); }
      else if (key === 'End') { e.preventDefault(); mark(items.length - 1); }
      else if (key.length === 1) {
        typed = Date.now() - typedAt > 600 ? key.toLowerCase() : typed + key.toLowerCase();
        typedAt = Date.now();
        items.some(function (li, i) { if (li.textContent.toLowerCase().indexOf(typed) !== 0) return false; mark(i); return true; });
      }
    });
    select.addEventListener('change', show);
    if (label) {
      label.id = label.id || button.id + '-label';
      button.setAttribute('aria-labelledby', label.id + ' ' + button.id);
      list.setAttribute('aria-labelledby', label.id);
      label.addEventListener('click', function (e) { e.preventDefault(); button.focus(); });
    }
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    wrap.appendChild(button);
    wrap.appendChild(list);
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    show();
  });
}());

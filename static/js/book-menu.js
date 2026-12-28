/* The "Book" lists: a menu grouped by what each book is for, saying what it holds.  The real <select> stays and holds the value. */
(function () {
  'use strict';
  function enhance(select, n) {
    if (select.dataset.bookMenu) return;
    select.dataset.bookMenu = '1';
    const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const wrap = make('div', 'book-menu'), button = make('button', 'book-menu-button'), list = make('div', 'book-menu-list');
    const label = select.closest('.book-pick');
    const options = [];
    let active = 0, typed = '', typedAt = 0;
    button.type = 'button';
    button.id = `book-menu-${n}`;
    button.setAttribute('role', 'combobox');
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', `${button.id}-list`);
    list.id = `${button.id}-list`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Book');
    list.hidden = true;
    const add = (option, parent) => {
      if (option.hidden) return;                                   // the "choose a book" placeholder
      const i = options.length, item = make('div', 'book-menu-item');
      item.id = `${button.id}-${i}`;
      item.setAttribute('role', 'option');
      item.append(make('span', 'book-menu-name', option.textContent));
      if (option.dataset.info) item.append(make('span', 'book-menu-info', option.dataset.info));
      item.addEventListener('mousemove', () => mark(i, false));
      item.addEventListener('click', (e) => { e.preventDefault(); pick(i); });
      parent.append(item);
      options.push({ option, item });
    };
    Array.from(select.children).forEach((child) => {
      if (child.tagName !== 'OPTGROUP') { add(child, list); return; }
      const group = make('div', 'book-menu-group');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', child.label);
      group.append(make('div', 'book-menu-heading', child.label));
      Array.from(child.children).forEach((o) => add(o, group));
      list.append(group);
    });
    function show() {
      const chosen = select.options[select.selectedIndex];
      button.textContent = chosen ? chosen.textContent : '';
      options.forEach((o) => o.item.setAttribute('aria-selected', o.option === chosen ? 'true' : 'false'));
    }
    function mark(i, scroll) {
      active = Math.max(0, Math.min(options.length - 1, i));
      options.forEach((o, k) => o.item.classList.toggle('is-active', k === active));
      button.setAttribute('aria-activedescendant', options[active].item.id);
      if (scroll) options[active].item.scrollIntoView({ block: 'nearest' });
    }
    function open(byKey) {
      list.hidden = false;
      wrap.classList.remove('opens-left');
      wrap.classList.toggle('by-key', !!byKey);
      if (list.getBoundingClientRect().right > document.documentElement.clientWidth - 8) wrap.classList.add('opens-left');
      button.setAttribute('aria-expanded', 'true');
      mark(Math.max(0, options.findIndex((o) => o.option.selected)), true);
    }
    function close() {
      list.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      button.removeAttribute('aria-activedescendant');
    }
    function pick(i) {
      close();
      if (options[i].option.selected) return;
      options[i].option.selected = true;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    button.addEventListener('click', () => { if (list.hidden) open(false); else close(); });
    list.addEventListener('mousedown', (e) => e.preventDefault());       // the focus stays on the button
    button.addEventListener('blur', close);
    button.addEventListener('keydown', (e) => {
      if (list.hidden) {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(true); }
        return;
      }
      const moves = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: options.length - 1 };
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); }
      else if (e.key === 'Tab') close();
      else if (e.key in moves) { e.preventDefault(); mark(moves[e.key], true); }
      else if (e.key.length === 1) {
        typed = Date.now() - typedAt > 600 ? e.key.toLowerCase() : typed + e.key.toLowerCase();
        typedAt = Date.now();
        const hit = options.findIndex((o) => o.option.textContent.toLowerCase().startsWith(typed));
        if (hit >= 0) mark(hit, true);
      }
    });
    select.addEventListener('change', show);
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.before(wrap);
    wrap.append(select, button, list);
    if (label) label.addEventListener('click', (e) => { if (!wrap.contains(e.target)) { e.preventDefault(); button.focus(); } });
    show();
    wrap.sync = show;                       // for scripts that set the value themselves
  }
  document.querySelectorAll('.book-pick select').forEach(enhance);
}());

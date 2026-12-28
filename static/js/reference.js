// Compendium page (the rules reference; the address stays /reference) (spells / monsters / items) and the monster search inside "New character".
(function () {
  'use strict';

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function debounce(fn, ms) {
    let t;
    return function () { clearTimeout(t); const a = arguments; t = setTimeout(() => fn.apply(null, a), ms); };
  }

  async function getJson(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
    let data = null;
    try { data = await r.json(); } catch (e) { /* not json */ }
    if (!r.ok) throw new Error((data && data.error) || 'The compendium is unavailable right now.');
    return data;
  }

  // Create the monster as an NPC and put it in the battle (DM only). Resolves to the new battle rows.
  async function addMonsterToBattle(ref, count, hp, edition) {
    const r = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/battle/add-monster`, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ref, count, hp, edition }),
    });
    let data = null;
    try { data = await r.json(); } catch (e) { /* not json */ }
    if (!r.ok) throw new Error((data && data.error) || 'Could not add it to the battle.');
    return data;
  }

  const editionQuery = (edition) => (edition ? `&edition=${encodeURIComponent(edition)}` : '');

  // A result list bound to one kind. onPick(entry) is called with the clicked {id, name, sub}.
  function bindSearch(opts) {
    const { base, input, list, onPick } = opts;
    const book = opts.book;                                    // a <select> of rulebooks and books beside the search box
    let kind = opts.kind;
    let seq = 0;

    async function run() {
      const mine = ++seq;
      list.replaceChildren(el('li', 'ref-empty', 'Loading…'));
      try {
        const rows = await getJson(`${base}search?kind=${kind}&q=${encodeURIComponent(input.value.trim())}${editionQuery(book ? book.value : opts.edition)}`);
        if (mine !== seq) return;
        list.replaceChildren();
        if (!rows.length) list.append(el('li', 'ref-empty', 'No matches.'));
        rows.forEach((row) => {
          const li = el('li');
          const b = el('button', 'ref-item');
          b.type = 'button';
          b.dataset.ref = row.id;
          b.append(el('span', 'ref-item-name', row.name));
          if (row.sub) b.append(el('span', 'ref-item-sub', row.sub));
          b.addEventListener('click', () => onPick(row, b));
          li.append(b);
          list.append(li);
        });
      } catch (e) {
        if (mine === seq) list.replaceChildren(el('li', 'ref-empty ref-error', e.message));
      }
    }

    input.addEventListener('input', debounce(run, 180));
    return { setKind(k) { kind = k; run(); }, run };
  }

  // Some entries carry markdown-style tables ("| Belt | Str. |", then "|---|---|", then one line per row, often each
  // separated by a blank line).  Lines like that become a real table; everything else stays a paragraph.  Text only, never HTML.
  const isRow = (t) => /^\|.*\|$/.test(t);
  const isRule = (t) => /^\|[\s:|-]+\|$/.test(t) && t.includes('-');
  const cells = (t) => t.slice(1, -1).split('|').map((c) => c.trim());

  // The API's text carries markdown marks ("**_Spells._**", "_italic_").  They become bold and italic elements: nodes only, never HTML.
  const MARK = /\*\*\*(.+?)\*\*\*|\*\*_(.+?)_\*\*|_\*\*(.+?)\*\*_|\*\*(.+?)\*\*|(?<![\w*])\*(?![\s*])([^*\n]+?)(?<![\s*])\*(?![\w*])|(?<!\w)_(?![\s_])([^_\n]+?)(?<![\s_])_(?!\w)/g;

  function rich(node, text) {
    let at = 0;
    for (const m of text.matchAll(MARK)) {
      if (m.index > at) node.append(text.slice(at, m.index));
      const both = m[1] || m[2] || m[3];
      if (both) { const b = el('b'); b.append(rich(el('i'), both)); node.append(b); }
      else if (m[4]) node.append(rich(el('b'), m[4]));
      else node.append(rich(el('i'), m[5] || m[6]));
      at = m.index + m[0].length;
    }
    if (at < text.length) node.append(text.slice(at));
    return node;
  }

  function buildTable(lines) {
    const rule = lines.findIndex(isRule);
    const head = rule > 0 ? lines.slice(0, rule) : [];
    const body = lines.filter((l, i) => i !== rule && !(rule > 0 && i < rule));
    const wrap = el('div', 'ref-table-wrap');
    const table = el('table', 'ref-table');
    if (head.length) {
      const tr = el('tr');
      cells(head[0]).forEach((c) => tr.append(rich(el('th'), c)));
      const thead = el('thead'); thead.append(tr); table.append(thead);
    }
    const tb = el('tbody');
    body.forEach((l) => { const tr = el('tr'); cells(l).forEach((c) => tr.append(rich(el('td'), c))); tb.append(tr); });
    table.append(tb); wrap.append(table);
    return wrap;
  }

  function renderBody(box, text) {
    // paragraphs are separated by blank lines; keep that for prose, but gather consecutive table lines into one table
    const blocks = text.split(/\n\n+/).map((b) => b.trim()).filter(Boolean);
    let run = [];
    const flush = () => { if (run.length) { box.append(buildTable(run)); run = []; } };
    blocks.forEach((b) => {
      // a table can also sit between lines of text in one block (a summoned creature's stat block), so go line by line
      let prose = [];
      const say = () => { if (prose.length) { box.append(rich(el('p', 'ref-text'), prose.join('\n'))); prose = []; } };
      b.split('\n').map((l) => l.trim()).filter(Boolean).forEach((l) => {
        if (isRow(l)) { say(); run.push(l); return; }
        flush();
        prose.push(l.replace(/^#{1,6}\s+(.*)$/, '**$1**'));
      });
      say();
    });
    flush();
  }

  function renderDetail(box, d) {
    box.replaceChildren();
    box.append(el('h2', 'ref-title', d.title));
    if (d.subtitle) box.append(el('p', 'ref-subtitle', d.subtitle));
    if (d.facts && d.facts.length) {
      const dl = el('dl', 'ref-facts');
      d.facts.forEach(([k, v]) => { dl.append(el('dt', null, k), el('dd', null, v)); });
      box.append(dl);
    }
    renderBody(box, d.body || '');
    // Monster notes are server-built html limited to b/ul/li/br and fully escaped; show them as plain structure.
    (d.notes || []).forEach((html) => {
      const div = el('div', 'ref-notes');
      const tpl = document.createElement('template');
      tpl.innerHTML = html;
      tpl.content.querySelectorAll('*').forEach((n) => {
        if (!['B', 'UL', 'LI', 'BR'].includes(n.tagName)) n.replaceWith(document.createTextNode(n.textContent));
      });
      div.append(tpl.content);
      box.append(div);
    });
  }

  // "Add to battle": how many, average or rolled HP, one button.
  function battleBar(row, edition) {
    const bar = el('div', 'ref-battle-bar');
    const count = el('input'); count.type = 'number'; count.min = '1'; count.max = '12'; count.value = '1'; count.setAttribute('aria-label', 'How many');
    const hp = el('select'); hp.setAttribute('aria-label', 'Hit points');
    [['average', 'Average HP'], ['rolled', 'Rolled HP']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; hp.append(o); });
    const btn = el('button', 'btn btn-primary btn-sm', 'Add to battle'); btn.type = 'button';
    const msg = el('span', 'hint-text'); msg.setAttribute('aria-live', 'polite');
    btn.addEventListener('click', async () => {
      btn.disabled = true; msg.classList.remove('ref-error'); msg.textContent = 'Adding…';
      try {
        const n = Math.max(1, Math.min(12, parseInt(count.value, 10) || 1));
        await addMonsterToBattle(row.id, n, hp.value, edition);
        msg.textContent = `Added ${n} to the battle.`;
      } catch (e) { msg.textContent = e.message; msg.classList.add('ref-error'); }
      btn.disabled = false;
    });
    bar.append(count, hp, btn, msg);
    return bar;
  }

  // ---- the Reference page ----
  const page = document.querySelector('[data-reference]');
  if (page) {
    const detail = page.querySelector('[data-ref-detail]');
    const tabs = page.querySelectorAll('.ref-tab');
    const input = page.querySelector('[data-ref-query]');
    let kind = (page.querySelector('.ref-tab.is-active') || tabs[0]).dataset.kind;
    const edition = page.dataset.edition || '';
    const bookList = document.querySelector('[data-ref-page-book]');
    if (bookList) bookList.addEventListener('change', () => { if (bookList.value) location.search = `?edition=${encodeURIComponent(bookList.value)}`; });
    // On a phone the result list only shows while the search box is in use: it would otherwise push the entry far down the page.
    const card = page.querySelector('.ref-list-card');
    const phone = window.matchMedia('(max-width: 860px)');
    let pressing = false, closeTimer = null;
    function closeList() { card.classList.remove('is-open'); }
    card.addEventListener('focusin', () => { clearTimeout(closeTimer); card.classList.add('is-open'); });
    card.addEventListener('focusout', () => {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => { if (!pressing && !card.contains(document.activeElement)) closeList(); }, 200);
    });
    card.addEventListener('pointerdown', () => { pressing = true; });
    document.addEventListener('pointerup', () => { setTimeout(() => { pressing = false; }, 0); });
    document.addEventListener('pointerdown', (e) => { if (!card.contains(e.target)) { input.blur(); closeList(); } });
    const search = bindSearch({
      base: page.dataset.base, kind, edition, input, list: page.querySelector('[data-ref-list]'),
      onPick: async (row, btn) => {
        if (phone.matches) { input.blur(); closeList(); detail.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
        page.querySelectorAll('.ref-item.is-active').forEach((n) => n.classList.remove('is-active'));
        btn.classList.add('is-active');
        detail.replaceChildren(el('p', 'hint-text', 'Loading…'));
        try {
          renderDetail(detail, await getJson(`${page.dataset.base}entry?kind=${kind}&ref=${encodeURIComponent(row.id)}${edition ? '&edition=' + edition : ''}`));
          if (kind === 'monsters' && page.dataset.dm === '1') detail.append(battleBar(row, edition));
        }
        catch (e) { detail.replaceChildren(el('p', 'hint-text ref-error', e.message)); }
      },
    });
    tabs.forEach((t) => t.addEventListener('click', () => {
      tabs.forEach((x) => x.classList.toggle('is-active', x === t));
      kind = t.dataset.kind;
      input.value = '';
      detail.replaceChildren(el('p', 'hint-text', 'Pick an entry to read it.'));
      search.setKind(kind);
    }));
    search.run();
  }

  // ---- "New character": search the monster manual and fill the form from a monster ----
  const picker = document.querySelector('[data-monster-picker]');
  if (picker) {
    const form = picker.closest('form');
    const status = picker.querySelector('[data-monster-status]');

    function setValue(name, value) {
      const f = form.elements[name];
      if (!f) return;
      f.value = value;
      f.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // The Attacks card: replace its rows with the monster's attack rolls (the card's own Add button supplies the row markup).
    function fillAttacks(attacks) {
      const list = form.querySelector('[data-attacks]');
      const tpl = form.querySelector('[data-attack-template]');
      if (!list || !tpl) return;
      list.innerHTML = '';
      attacks.forEach((a) => {
        const row = tpl.content.cloneNode(true);
        const set = (n, v) => { const i = row.querySelector('[name="' + n + '"]'); if (i) i.value = v; };
        set('attack_name', a.name); set('attack_bonus', a.attack_bonus); set('attack_damage', a.damage); set('attack_type', a.damage_type);
        list.appendChild(row);
        const dmg = list.querySelector('.atk-edit-row:last-child [name="attack_damage"]');
        if (dmg) dmg.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    function fill(c, notes, name) {
      ['name', 'level', 'max_hp', 'armor_class', 'speed', 'str_score', 'dex_score', 'con_score', 'int_score', 'wis_score', 'cha_score']
        .forEach((k) => setValue(k, c[k]));
      const npc = form.elements.is_npc;
      if (npc) { npc.checked = true; npc.dispatchEvent(new Event('change', { bubbles: true })); }
      fillAttacks(c.attacks || []);
      form.querySelectorAll('input[data-save]').forEach((cb) => {
        cb.checked = c.save_prof.includes(cb.dataset.save);
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      });
      form.querySelectorAll('input[type=radio][data-skill]').forEach((r) => {
        const want = String(c.skill_prof[r.dataset.skill] || '');
        if (r.value === want) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      });
      // Replace the note boxes with the stat block: reuse the existing boxes, add more as needed.
      const blocks = document.getElementById('note-blocks');
      const add = document.getElementById('add-note-btn');
      while (blocks.querySelectorAll('[data-note-block]').length < notes.length) add.click();
      const boxes = blocks.querySelectorAll('[data-note-block]');
      boxes.forEach((b, i) => {
        b.querySelector('.note-editor').innerHTML = notes[i] || '';
        // A monster's stat block is the DM's reference: hidden from Players until the DM unticks it.
        const hide = b.querySelector('[data-note-hidden]');
        if (hide) hide.checked = i < notes.length;
        if (i >= notes.length && boxes.length > 1) b.remove();
      });
      status.textContent = `Filled in from ${name}. Adjust anything before saving.`;
      status.classList.remove('ref-error');
    }

    const formBook = picker.querySelector('[data-ref-book]');
    const monsterSearch = bindSearch({
      base: picker.dataset.base, kind: 'monsters', book: formBook,
      input: picker.querySelector('[data-ref-query]'), list: picker.querySelector('[data-ref-list]'),
      onPick: async (row) => {
        status.textContent = 'Loading…';
        try {
          const d = await getJson(`${picker.dataset.base}entry?kind=monsters&ref=${encodeURIComponent(row.id)}${editionQuery(formBook && formBook.value)}`);
          fill(d.prefill, d.notes, d.title);
        } catch (e) { status.textContent = e.message; status.classList.add('ref-error'); }
      },
    });
    if (formBook) formBook.addEventListener('change', () => { picker.querySelector('[data-ref-list]').hidden = false; monsterSearch.run(); });
    picker.querySelector('[data-ref-query]').addEventListener('focus', () => {
      picker.querySelector('[data-ref-list]').hidden = false;
      monsterSearch.run();
    }, { once: true });
  }

  // ---- Battle > Add: the monster manual, one tap to bring a monster (or several) into the fight ----
  const battleBox = document.querySelector('[data-battle-monsters]');
  if (battleBox) {
    const status = battleBox.querySelector('[data-monster-status]');
    const countIn = battleBox.querySelector('[data-monster-count]');
    const hpIn = battleBox.querySelector('[data-monster-hp]');
    const battleBook = battleBox.querySelector('[data-ref-book]');
    const search = bindSearch({
      base: battleBox.dataset.base, kind: 'monsters', book: battleBook,
      input: battleBox.querySelector('[data-ref-query]'), list: battleBox.querySelector('[data-ref-list]'),
      onPick: async (row) => {
        const n = Math.max(1, Math.min(12, parseInt(countIn.value, 10) || 1));
        status.classList.remove('ref-error'); status.textContent = 'Adding…';
        try {
          const rows = await addMonsterToBattle(row.id, n, hpIn.value, battleBook && battleBook.value);
          document.dispatchEvent(new CustomEvent('battle:participants', { detail: rows }));
          status.textContent = `Added ${n > 1 ? n + ' x ' : ''}${row.name} to the battle.`;
        } catch (e) { status.textContent = e.message; status.classList.add('ref-error'); }
      },
    });
    if (battleBook) battleBook.addEventListener('change', () => search.run());
    battleBox.addEventListener('toggle', () => { if (battleBox.open) search.run(); });
  }
}());

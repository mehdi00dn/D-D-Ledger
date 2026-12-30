(function () {
  const initData = JSON.parse(document.getElementById('map-init-data').textContent);
  const mapId = initData.id;

  // A map change that was refused (no permission, locked object, session ended, no connection) must say so:
  // the change is on screen but not on the server, and the next sync would silently undo it.
  async function mapWrite(url, init) {
    try {
      const res = await fetch(url, init);
      if (!res.ok) await OakenApi.fail(res, "That change wasn't saved.");
      return res;
    } catch (err) {
      OakenApi.notify(OakenApi.networkMessage);
      throw err;
    }
  }

  const stageWrap = document.getElementById('map-stage-wrap');
  const stageInner = document.getElementById('map-stage-inner');
  const canvas = document.getElementById('map-canvas');
  const ctx = canvas.getContext('2d');
  const pinLayer = document.getElementById('map-pin-layer');
  const rulerCanvas = document.getElementById('ruler-canvas');
  const rctx = rulerCanvas.getContext('2d');

  const pinBubble = document.getElementById('pin-action-bubble');
  const pinViewBtn = document.getElementById('pin-view-btn');
  const pinPcNpcToggle = document.getElementById('pin-pc-npc-toggle');
  const pinRenameBtn = document.getElementById('pin-rename-btn');
  const pinResizeBtn = document.getElementById('pin-resize-btn');
  const pinRotateBtn = document.getElementById('pin-rotate-btn');
  const pinLockBtn = document.getElementById('pin-lock-btn');
  const pinDeleteBtn = document.getElementById('pin-delete-btn');
  const pinOwnerBtn = document.getElementById('pin-owner-btn');
  const pinOwnerMenu = document.getElementById('pin-owner-menu');
  const pinShapesWrap = document.getElementById('pin-shapes-wrap');
  const pinShapesBtn = document.getElementById('pin-shapes-btn');
  const pinShapesMenu = document.getElementById('pin-shapes-menu');
  const pinRenameBox = document.getElementById('pin-rename-box');
  const pinRenameInput = document.getElementById('pin-rename-input');

  const shapeBubble = document.getElementById('shape-action-bubble');
  const shapeResizeToggle = document.getElementById('shape-resize-toggle');
  const shapeRotateToggle = document.getElementById('shape-rotate-toggle');
  const shapeAngleToggle = document.getElementById('shape-angle-toggle');
  const shapeLockBtn = document.getElementById('shape-lock-btn');
  const shapeAttachBtn = document.getElementById('shape-attach-btn');
  const attachHint = document.getElementById('map-attach-hint');
  const shapeHideBtn = document.getElementById('shape-hide-btn');   // DM only: hide the selected shape from players
  const pinHideBtn = document.getElementById('pin-hide-btn');       // DM only: hide the selected token from players
  const newHiddenBtn = document.getElementById('new-hidden-toggle'); // DM only: everything new starts hidden
  let newObjectsHidden = false;
  const shapeDeleteBtn = document.getElementById('shape-delete-btn');

  const undoBtn = document.getElementById('undo-btn');
  const redoBtn = document.getElementById('redo-btn');

  let naturalWidth = initData.image_width || 1000;
  let naturalHeight = initData.image_height || 1000;
  let gridSize = initData.grid_size || 50;
  let gridOffsetX = initData.grid_offset_x || 0;
  let gridOffsetY = initData.grid_offset_y || 0;
  let gridColor = initData.grid_color || 'gray';
  let gridVisible = initData.grid_visible == null ? true : !!initData.grid_visible;
  let feetPerSquare = initData.feet_per_square || 5;     // how far one square is, for the ruler
  // While the mandatory first-time setup wizard is open, the grid must not
  // appear on the real (blurred) canvas behind it — only in the wizard's
  // own preview — regardless of the persisted/default grid_visible value.
  let suppressMainGrid = !initData.grid_setup_done;
  let linkedToBattle = !!initData.linked_to_battle;
  let lockedForPlayers = !!initData.locked_for_players;
  // A Player can't edit a map the DM has locked -- view/pan/zoom only.
  // The DM is never read-only on their own lock. Server-side enforcement
  // lives in app.py (map_edit_allowed); this just keeps the UI honest.
  const readOnly = () => lockedForPlayers && !window.IS_DM;
  // Token ownership: the DM moves everything; a Player only the tokens the DM attached to them (the server decides).
  const canMovePin = (pin) => !readOnly() && (window.IS_DM || !!pin.can_move);

  let bgImage = new Image();
  let bgLoaded = false;
  let attachMode = false;   // true while the next token click attaches the selected shapes to it (DL-159)
  let activeDrag = null;  // manipulating an existing shape or pin
  let drawings = [];   // shape objects: {id, kind, cx, cy, w, h, rotation, color, fill, fill_opacity, data, locked}
  let pins = [];        // {id, pin_type, x, y, scale, rotation, locked, ...}
  let currentTool = 'select';
  let ruler = null;           // {kind, a, b, dragging, until}: your own measurement, in natural image pixels
  const remoteMeasures = new Map();   // other people's measurements: user id -> {kind, a, b, until, name, liveAt}
  const measurePicker = document.getElementById('measure-picker');
  const measureShareBox = document.getElementById('measure-share');
  let rulerKind = 'ruler';
  try { if (measureShareBox && localStorage.getItem('oaken-map-share-measure') === '0') measureShareBox.checked = false; } catch (e) { /* storage is optional */ }
  let selectedShapeId = null;      // the single selected shape, only meaningful when selectedShapeIds.size === 1
  let selectedShapeIds = new Set(); // multi-select (Ctrl/Cmd+click)
  let selectedPinId = null;
  let shapeHandleMode = null; // null | 'resize' | 'rotate'
  let hoveredLockedShapeId = null; // shape under the cursor that's locked (shows the unlock icon)
  let syncPoll = null;   // live-refresh scheduler (see poller.js)

  const UNLOCK_ICON_PATH = 'M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z M8 11V7a4 4 0 0 1 7.75-1.5';
  const UNLOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z"/><path d="M8 11V7a4 4 0 0 1 7.75-1.5"/></svg>';

  const MARKER_NAMES = { paw: 'animal', skull: 'monster' };
  const PROP_ICON_SRC = {
    paw: '/static/icons/pins/paw.webp',
    skull: '/static/icons/pins/skull.webp',
    sword: '/static/icons/pins/sword.webp',
    hand: '/static/icons/pins/hand.webp',
    axe: '/static/icons/pins/axe.webp',
  };
  const USER_FALLBACK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c1.2-4 4-6 7.5-6s6.3 2 7.5 6"/></svg>';

  // Escapes text for BOTH element content and quoted attribute values (the old textContent/innerHTML trick left " and '
  // alone, so a name like  " onmouseover="...  could break out of an attribute).
  function escapeHtml(str) {
    return (str == null ? '' : String(str)).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  // Colours end up inside data-bg / data-bc attributes (applied by dyn-style.js): only hex colours and var(--token) get through.
  function safeColor(value, fallback) {
    return typeof value === 'string' && (/^#[0-9a-fA-F]{3,8}$/.test(value) || /^var\(--[a-z-]+\)$/.test(value)) ? value : fallback;
  }

  // ---------------------------------------------------------------------
  // Canvas setup: internal resolution matches the image's natural pixels,
  // so every drawing operation and stored coordinate uses that same space.
  // ---------------------------------------------------------------------
  canvas.width = naturalWidth;
  canvas.height = naturalHeight;

  // ---------------------------------------------------------------------
  // The canvas world.  Coordinates stay "map pixels, origin at the map's top left", but pictures placed beside the map (kind 'image')
  // make the canvas bigger than the map: `world` is the box that holds the map and every picture (left and top can be negative).
  // The grid, drawings, tokens, measuring and pointers all work anywhere inside it.  With no pictures the world is exactly the map.
  // ---------------------------------------------------------------------
  const IMAGE_REACH = 1.5;                         // a picture may reach 1.5 map sizes past an edge (the server keeps the same limit)
  const WORLD_MAX_PIXELS = 16000000;               // phones refuse a canvas much bigger than this; a larger world is drawn a little softer
  let world = { x0: 0, y0: 0, x1: naturalWidth, y1: naturalHeight };
  let worldScale = 1;                              // canvas pixels per map pixel
  let worldTimer = 0;

  function imageHalfExtent(d) {                    // half width and half height of the box a (turned) picture takes up
    const r = toRad(d.rotation || 0);
    return { x: (Math.abs(d.w * Math.cos(r)) + Math.abs(d.h * Math.sin(r))) / 2, y: (Math.abs(d.w * Math.sin(r)) + Math.abs(d.h * Math.cos(r))) / 2 };
  }
  // Keep a picture within reach of the map (the server clamps the same way).
  function limitImage(d) {
    const side = 2 * Math.max(naturalWidth, naturalHeight);
    d.w = Math.min(Math.max(d.w, 6), side); d.h = Math.min(Math.max(d.h, 6), side);
    const half = imageHalfExtent(d);
    const fit = (c, h, size) => { const lo = -IMAGE_REACH * size + h, hi = (1 + IMAGE_REACH) * size - h; return lo > hi ? (lo + hi) / 2 : Math.min(Math.max(c, lo), hi); };
    d.cx = fit(d.cx, half.x, naturalWidth); d.cy = fit(d.cy, half.y, naturalHeight);
  }
  const isPicture = (d) => !!d && d.kind === 'image';

  function computeWorld(slack) {
    const w = { x0: 0, y0: 0, x1: naturalWidth, y1: naturalHeight };
    drawings.forEach((raw) => {
      if (!isPicture(raw)) return;
      const d = live ? live.shapeView(raw) : raw;
      // Room round each picture for its handles (the turn handle sits well out from the edge), so they can always be grabbed.
      const half = imageHalfExtent(d), pad = Math.max(30, naturalWidth / 25) + Math.max(14, naturalWidth / 80) + (slack ? Math.max(naturalWidth, naturalHeight) * 0.1 : 0);
      w.x0 = Math.min(w.x0, d.cx - half.x - pad); w.y0 = Math.min(w.y0, d.cy - half.y - pad);
      w.x1 = Math.max(w.x1, d.cx + half.x + pad); w.y1 = Math.max(w.y1, d.cy + half.y + pad);
    });
    return w;
  }
  const sameWorld = (a, b) => Math.abs(a.x0 - b.x0) < 0.5 && Math.abs(a.y0 - b.y0) < 0.5 && Math.abs(a.x1 - b.x1) < 0.5 && Math.abs(a.y1 - b.y1) < 0.5;

  // Size and place the canvas and the measuring canvas to cover the world.  A map with no pictures keeps the plain stylesheet layout.
  function layoutWorld() {
    const ww = world.x1 - world.x0, wh = world.y1 - world.y0;
    const plain = world.x0 === 0 && world.y0 === 0 && ww === naturalWidth && wh === naturalHeight;
    worldScale = plain ? 1 : Math.min(1, Math.sqrt(Math.max(naturalWidth * naturalHeight, WORLD_MAX_PIXELS) / (ww * wh)));
    const px = Math.max(1, Math.round(ww * worldScale)), py = Math.max(1, Math.round(wh * worldScale));
    if (canvas.width !== px) canvas.width = px;
    if (canvas.height !== py) canvas.height = py;
    [canvas, rulerCanvas].forEach((el) => {
      ['left', 'top', 'right', 'bottom', 'width', 'height'].forEach((k) => el.style.removeProperty(k));
      el.classList.toggle('on-world', !plain);
      if (plain) return;
      el.style.left = `${(world.x0 / naturalWidth) * 100}%`;
      el.style.top = `${(world.y0 / naturalHeight) * 100}%`;
      el.style.right = 'auto'; el.style.bottom = 'auto';
      el.style.width = `${(ww / naturalWidth) * 100}%`;
      el.style.height = `${(wh / naturalHeight) * 100}%`;
    });
  }
  // While something is being dragged the world only grows (with some room to spare, so the canvas is not rebuilt on every mouse move);
  // when the hand lets go it is tightened around the map and the pictures again.
  function syncWorld() {
    const dragging = !!activeDrag;
    const next = computeWorld(dragging);
    if (dragging) {
      next.x0 = Math.min(next.x0, world.x0); next.y0 = Math.min(next.y0, world.y0);
      next.x1 = Math.max(next.x1, world.x1); next.y1 = Math.max(next.y1, world.y1);
      clearTimeout(worldTimer); worldTimer = setTimeout(() => { worldTimer = 0; redraw(); }, 300);
    }
    if (sameWorld(next, world)) return false;
    world = next;
    layoutWorld();
    return true;
  }
  function worldBounds() { return { x0: world.x0, y0: world.y0, x1: world.x1, y1: world.y1 }; }
  rulerCanvas.width = 1;       // drawRuler() sizes it to the screen (a full-size canvas for a big map is too much for a phone)
  rulerCanvas.height = 1;
  bgImage.onload = () => { bgLoaded = true; redraw(); };
  // The picture comes from the fog-aware route (a Player's copy has fogged areas painted out).
  const mapImageUrl = (v) => initData.image_url + (v ? '?v=' + v : '');
  bgImage.src = mapImageUrl(initData.fog_version);

  // ---- Fog of war (see map-fog.js) ----
  const fogOptions = document.getElementById('fog-options-group');
  const fogBrushInput = document.getElementById('fog-brush-size');
  const fogToggle = document.getElementById('setup-fog-toggle');
  let live = null;      // other people's movements, shown as they happen (map-live.js)
  const fog = window.MapFog ? window.MapFog.create({
    mapId, campaignId: window.CAMPAIGN_ID, isDM: !!window.IS_DM,
    naturalWidth, naturalHeight, initialVersion: initData.fog_version || 0,
    layerEl: document.getElementById('map-fog-layer'),
    ringEl: document.getElementById('fog-brush-ring'),
    eventPos: (e) => eventPos(e),
    pushCommand: (cmd) => pushCommand(cmd),
    onChange: (active) => { if (fogToggle) fogToggle.checked = active; },
    onRefresh: () => markFoggedPins(),
    live: { fogMoved: (...a) => live && live.fogMoved(...a), fogEnded: () => live && live.fogEnded() },
    reloadImage: (v) => {
      const next = new Image();
      next.onload = () => { bgImage = next; bgLoaded = true; redraw(); };
      next.src = mapImageUrl(v);
    },
  }) : null;
  if (fog) fog.init(initData.fog_active);
  if (fog && fogToggle) {
    fogToggle.addEventListener('change', () => { if (fogToggle.checked) fog.fillAll(); else fog.clearAll(); });
  }
  const isFogTool = (t) => t === 'fog-add' || t === 'fog-erase';
  const inPictureFog = (x, y) => drawings.some((d) => isPicture(d) && window.MapPictureFog.pointFogged(d, x, y));

  // ---- the fog brush on pictures (map-picture-fog.js): one stroke covers or clears whatever pictures it passes over ----
  let picStroke = null;                                 // {before: Map(picture -> fog), last}
  const fogCopy = (d) => (d.data.fog ? { ...d.data.fog } : null);
  async function savePictureFog(d, value) {
    if (value) d.data.fog = { ...value }; else delete d.data.fog;
    redraw();
    await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings/${d.id}/fog`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value || { cols: 1, rows: 1, mask: 'AA==' }),
    });
  }
  function commitPictureFog(before) {                   // saves every changed picture as one undo step
    const changes = [...before].map(([d, was]) => ({ d, was, now: fogCopy(d) }));
    changes.forEach((c) => savePictureFog(c.d, c.now));
    if (changes.length) pushCommand({
      label: 'picture-fog',
      undo: async () => { for (const c of changes) await savePictureFog(c.d, c.was); },
      redo: async () => { for (const c of changes) await savePictureFog(c.d, c.now); },
    });
  }
  function picDab(pos) {
    const brush = parseInt(fogBrushInput.value, 10) || 100, value = currentTool === 'fog-erase' ? 0 : 1;
    const from = picStroke.last || pos, steps = Math.max(1, Math.ceil(Math.hypot(pos.x - from.x, pos.y - from.y) / (brush / 4)));
    drawings.filter(isPicture).forEach((d) => {
      const was = fogCopy(d);
      let changed = false;
      for (let i = 1; i <= steps; i++) {
        if (window.MapPictureFog.dab(d, from.x + (pos.x - from.x) * i / steps, from.y + (pos.y - from.y) * i / steps, brush, value)) changed = true;
      }
      if (changed && !picStroke.before.has(d)) picStroke.before.set(d, was);
    });
    picStroke.last = pos;
    redraw();
  }
  function endPictureStroke() {
    if (!picStroke) return;
    const { before } = picStroke;
    picStroke = null;
    commitPictureFog(before);
  }

  // Players: a token under fog can be seen through it but not clicked.
  function markFoggedPins() {
    if (!fog || window.IS_DM) return;
    document.querySelectorAll('.map-pin').forEach((el) => {
      const x = parseFloat(el.dataset.x), y = parseFloat(el.dataset.y);
      el.classList.toggle('pin-in-fog', isFinite(x) && isFinite(y) && (fog.pointFogged(x, y) || inPictureFog(x, y)));
    });
  }
  if (fogBrushInput) {
    const brushLabel = document.getElementById('fog-brush-value');
    fogBrushInput.addEventListener('input', () => {
      brushLabel.textContent = fogBrushInput.value + 'px';
      if (fog) fog.setBrush(fogBrushInput.value);
    });
  }

  function getNaturalPos(clientX, clientY) {
    const rect = stageInner.getBoundingClientRect();
    const fracX = (clientX - rect.left) / rect.width;
    const fracY = (clientY - rect.top) / rect.height;
    return { x: fracX * naturalWidth, y: fracY * naturalHeight };
  }

  function eventPos(e) {
    const t = e.touches ? e.touches[0] : e;
    return getNaturalPos(t.clientX, t.clientY);
  }

  // ---------------------------------------------------------------------
  // Undo / redo — a generic command stack. Every mutating action (add,
  // delete, move, resize, rotate, recolor, clear) pushes a command with its
  // own undo()/redo() implementation so Ctrl+Z / Ctrl+Shift+Z works uniformly.
  // ---------------------------------------------------------------------
  const undoStack = [];
  const redoStack = [];

  function pushCommand(cmd) {
    undoStack.push(cmd);
    redoStack.length = 0;
    if (undoStack.length > 60) undoStack.shift();
    updateHistoryButtons();
  }
  async function undo() {
    const cmd = undoStack.pop();
    if (!cmd) return;
    await cmd.undo();
    redoStack.push(cmd);
    updateHistoryButtons();
  }
  async function redo() {
    const cmd = redoStack.pop();
    if (!cmd) return;
    await cmd.redo();
    undoStack.push(cmd);
    updateHistoryButtons();
  }
  function updateHistoryButtons() {
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
  }
  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedShapeIds.size > 0) {
        e.preventDefault();
        [...selectedShapeIds].forEach((id) => {
          const d = drawings.find((s) => s.id === id);
          if (d) deleteShape(d);
        });
      } else if (selectedPinId != null) {
        e.preventDefault();
        const p = pins.find((x) => x.id === selectedPinId);
        if (p && canMovePin(p)) deletePinObj(p);
      }
    }
  });

  // ---------------------------------------------------------------------
  // Shape geometry: every shape is a rotated bounding box (cx, cy, w, h,
  // rotation) in natural-image pixel space. Kind-specific geometry that
  // lives inside that box (line endpoints, pen points) is stored in `data`
  // as fractions of w/h, so resizing/rotating the box carries it along.
  // ---------------------------------------------------------------------
  function toRad(deg) { return ((deg || 0) * Math.PI) / 180; }

  function localOffsetToNatural(d, lx, ly) {
    const rad = toRad(d.rotation);
    const cos = Math.cos(rad), sin = Math.sin(rad);
    return { x: d.cx + (lx * cos - ly * sin), y: d.cy + (lx * sin + ly * cos) };
  }

  function naturalToLocalOffset(d, x, y) {
    const dx = x - d.cx, dy = y - d.cy;
    const rad = toRad(-d.rotation);
    const cos = Math.cos(rad), sin = Math.sin(rad);
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  }

  function unitAxes(rotationDeg) {
    const rad = toRad(rotationDeg);
    return { u: { x: Math.cos(rad), y: Math.sin(rad) }, v: { x: -Math.sin(rad), y: Math.cos(rad) } };
  }

  function getShapeCorners(d) {
    if (d.kind === 'angle') {
      // The vertex (cx, cy) is one edge of the box, not its center — the
      // wedge reaches from the vertex out to radius w, spanning ±half the
      // sweep vertically. A generic center-based box would badly misfit it.
      const sweep = (((d.data && d.data.sweepDeg) || 60) * Math.PI) / 180;
      const yMax = d.w * Math.sin(sweep / 2);
      const r = d.w;
      return [
        localOffsetToNatural(d, 0, -yMax),
        localOffsetToNatural(d, r, -yMax),
        localOffsetToNatural(d, r, yMax),
        localOffsetToNatural(d, 0, yMax),
      ];
    }
    const hw = d.w / 2, hh = d.h / 2;
    return [
      localOffsetToNatural(d, -hw, -hh),
      localOffsetToNatural(d, hw, -hh),
      localOffsetToNatural(d, hw, hh),
      localOffsetToNatural(d, -hw, hh),
    ];
  }

  function getRotateHandlePos(d) {
    if (d.kind === 'angle') {
      const sweep = (((d.data && d.data.sweepDeg) || 60) * Math.PI) / 180;
      const yMax = d.w * Math.sin(sweep / 2);
      const dist = yMax + Math.max(30, naturalWidth / 25);
      return localOffsetToNatural(d, d.w / 2, -dist);
    }
    const dist = d.h / 2 + Math.max(30, naturalWidth / 25);
    return localOffsetToNatural(d, 0, -dist);
  }

  function getAngleHandlePositions(d) {
    const sweep = (((d.data && d.data.sweepDeg) || 60) * Math.PI) / 180;
    const half = sweep / 2;
    const r = d.w;
    return [
      localOffsetToNatural(d, r * Math.cos(-half), r * Math.sin(-half)),
      localOffsetToNatural(d, r * Math.cos(half), r * Math.sin(half)),
    ];
  }

  function distToSegment(p, a, b) {
    const abx = b.x - a.x, aby = b.y - a.y;
    const t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / Math.max(1e-6, abx * abx + aby * aby);
    const tc = Math.max(0, Math.min(1, t));
    const cx = a.x + abx * tc, cy = a.y + aby * tc;
    return Math.hypot(p.x - cx, p.y - cy);
  }

  // Drawings from the top down, then the pictures: a picture is the bottom layer of the canvas, so a line drawn on it is picked first.
  function topFirst() {
    const above = [], below = [];
    for (let i = drawings.length - 1; i >= 0; i--) (isPicture(drawings[i]) ? below : above).push(drawings[i]);
    return above.concat(below);
  }

  function hitTestShape(d, pos) {
    const local = naturalToLocalOffset(d, pos.x, pos.y);
    const lx = local.x, ly = local.y;
    const hw = d.w / 2, hh = d.h / 2;
    const pad = Math.max(6, naturalWidth / 300);
    const hasFill = (d.fill_opacity || 0) > 0.001;
    if (d.kind === 'image') return lx >= -hw && lx <= hw && ly >= -hh && ly <= hh;
    if (d.kind === 'rect') {
      if (hasFill) return lx >= -hw - pad && lx <= hw + pad && ly >= -hh - pad && ly <= hh + pad;
      const nearVert = Math.abs(Math.abs(lx) - hw) < pad && ly >= -hh - pad && ly <= hh + pad;
      const nearHoriz = Math.abs(Math.abs(ly) - hh) < pad && lx >= -hw - pad && lx <= hw + pad;
      return nearVert || nearHoriz;
    }
    if (d.kind === 'oval') {
      if (hw < 0.01 || hh < 0.01) return false;
      const nx = lx / hw, ny = ly / hh;
      const r = Math.hypot(nx, ny);
      if (hasFill) return r <= 1 + pad / Math.max(hw, 1);
      return Math.abs(r - 1) < pad / Math.max(Math.min(hw, hh), 1);
    }
    if (d.kind === 'line') {
      const g = d.data || {};
      const p1 = { x: (g.x1n || 0) * d.w, y: (g.y1n || 0) * d.h };
      const p2 = { x: (g.x2n || 0) * d.w, y: (g.y2n || 0) * d.h };
      return distToSegment({ x: lx, y: ly }, p1, p2) < pad;
    }
    if (d.kind === 'pen') {
      const pts = (d.data && d.data.points) || [];
      for (let i = 1; i < pts.length; i++) {
        const p1 = { x: pts[i - 1][0] * d.w, y: pts[i - 1][1] * d.h };
        const p2 = { x: pts[i][0] * d.w, y: pts[i][1] * d.h };
        if (distToSegment({ x: lx, y: ly }, p1, p2) < pad) return true;
      }
      return false;
    }
    if (d.kind === 'angle') {
      const r = d.w;
      const sweep = (((d.data && d.data.sweepDeg) || 60) * Math.PI) / 180;
      const dist = Math.hypot(lx, ly);
      if (dist > r + pad) return false;
      const angle = Math.atan2(ly, lx);
      const half = sweep / 2;
      if (hasFill) return Math.abs(angle) <= half + 0.02;
      const nearEdge = Math.abs(angle - half) < 0.05 || Math.abs(angle + half) < 0.05;
      const nearArc = Math.abs(dist - r) < pad;
      return nearEdge || nearArc;
    }
    return false;
  }

  function hitTestResizeHandle(d, pos) {
    const corners = getShapeCorners(d);
    const hs = Math.max(12, naturalWidth / 90);
    for (let i = 0; i < 4; i++) {
      if (Math.hypot(pos.x - corners[i].x, pos.y - corners[i].y) < hs) return i;
    }
    return null;
  }

  function hitTestRotateHandle(d, pos) {
    const rp = getRotateHandlePos(d);
    const hs = Math.max(14, naturalWidth / 80);
    return Math.hypot(pos.x - rp.x, pos.y - rp.y) < hs;
  }

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------
  // `area` (optional) is the part of the canvas to draw lines over, in the same coordinates as the offsets; the default is 0..w by 0..h.
  function drawGridOnto(targetCtx, w, h, size, offX, offY, color, visible, area) {
    if (!visible || !size || size < 2) return;
    targetCtx.save();
    const a = area || { x0: 0, y0: 0, x1: w, y1: h };
    const startX = a.x0 + ((((offX - a.x0) % size) + size) % size);
    const startY = a.y0 + ((((offY - a.y0) % size) + size) % size);
    const outerWidth = Math.max(1, w / 700);
    const innerWidth = Math.max(0.5, w / 1400);

    function strokeLines(strokeColor, width) {
      targetCtx.strokeStyle = strokeColor;
      targetCtx.lineWidth = width;
      for (let x = startX; x < a.x1; x += size) {
        targetCtx.beginPath(); targetCtx.moveTo(x, a.y0); targetCtx.lineTo(x, a.y1); targetCtx.stroke();
      }
      for (let y = startY; y < a.y1; y += size) {
        targetCtx.beginPath(); targetCtx.moveTo(a.x0, y); targetCtx.lineTo(a.x1, y); targetCtx.stroke();
      }
    }

    if (color === 'white') {
      strokeLines('rgba(255,255,255,0.7)', outerWidth);
    } else if (color === 'black') {
      strokeLines('rgba(0,0,0,0.7)', outerWidth);
    } else {
      // 'gray' (default): a two-tone dark+light pass gives the lines
      // contrast against both light and dark map art.
      strokeLines('rgba(0,0,0,0.45)', outerWidth);
      strokeLines('rgba(255,255,255,0.55)', innerWidth);
    }
    targetCtx.restore();
  }

  function drawGrid() {
    if (suppressMainGrid) return;
    drawGridOnto(ctx, naturalWidth, naturalHeight, gridSize, gridOffsetX, gridOffsetY, gridColor, gridVisible, world);   // over the whole canvas, pictures included
  }

  // ---- Measuring: the ruler and the cone / sphere / line / cube templates (DL-153) ----
  // The ruler shows the real distance: a diagonal is longer than a straight run of the same squares (3 across and 2 down reads 3.6 squares,
  // 18 ft, not 3).  It is the straight-line length between the two ends, in squares and in feet, to one decimal place (DL-180 part 15).
  // Templates use the same square-to-feet maths: a cone is as wide at its far end as it is long, a sphere is measured from
  // its centre, a line is one square wide, and a cube grows from its corner towards where you drag.
  const MEASURE_NAMES = { cone: 'Cone', sphere: 'Sphere', line: 'Line', cube: 'Cube' };
  const MEASURE_HOLD_MS = 8000, MEASURE_FADE_MS = 1500;
  const MEASURE_OWN = '#f0d58a', MEASURE_OTHERS = '#8ec9ff';
  function measureInfo(kind, a, b) {
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), len = Math.hypot(dx, dy);
    const sq = (px) => (gridSize > 0 ? Math.round(px / gridSize) : 0);
    if (kind === 'ruler') {
      const exact = gridSize > 0 ? len / gridSize : 0;
      const n = Math.round(exact * 10) / 10, ft = Math.round(exact * feetPerSquare * 10) / 10;
      return { squares: Math.floor(exact + 1e-9), text: `${n} ${n === 1 ? 'square' : 'squares'} · ${ft} ft` };
    }
    const n = kind === 'cube' ? sq(Math.max(dx, dy)) : sq(len), ft = n * feetPerSquare;
    const text = kind === 'sphere' ? `Sphere · ${ft} ft radius`
      : kind === 'line' ? `Line · ${ft} ft × ${feetPerSquare} ft`
      : `${MEASURE_NAMES[kind] || 'Measure'} · ${ft} ft`;
    return { squares: n, text };
  }
  function rulerReading() { return measureInfo(ruler.kind || 'ruler', ruler.a, ruler.b); }

  // Builds the outline of a template in map pixels, and returns where its label should hang.
  function measurePath(c, kind, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1e-6;
    const nx = -dy / len, ny = dx / len;
    c.beginPath();
    if (kind === 'cone') {
      const h = len / 2;
      c.moveTo(a.x, a.y); c.lineTo(b.x + nx * h, b.y + ny * h); c.lineTo(b.x - nx * h, b.y - ny * h); c.closePath();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    if (kind === 'sphere') { c.arc(a.x, a.y, len, 0, Math.PI * 2); return { x: a.x, y: a.y }; }
    if (kind === 'line') {
      const h = (gridSize > 0 ? gridSize : 20) / 2;
      c.moveTo(a.x + nx * h, a.y + ny * h); c.lineTo(b.x + nx * h, b.y + ny * h);
      c.lineTo(b.x - nx * h, b.y - ny * h); c.lineTo(a.x - nx * h, a.y - ny * h); c.closePath();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    const side = Math.max(Math.abs(dx), Math.abs(dy));          // cube
    const x0 = dx >= 0 ? a.x : a.x - side, y0 = dy >= 0 ? a.y : a.y - side;
    c.rect(x0, y0, side, side);
    return { x: x0 + side / 2, y: y0 + side / 2 };
  }

  // One measurement, drawn in screen-sized units (`unit` = one screen pixel in map pixels) so it stays small and sharp at any zoom.
  function drawMeasure(m, colour, alpha, unit, label) {
    const a = m.a, b = m.b, kind = m.kind || 'ruler';
    const { text, squares } = measureInfo(kind, a, b);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    rctx.save();
    rctx.globalAlpha = alpha;
    rctx.lineCap = 'round'; rctx.lineJoin = 'round';
    let anchor = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (kind !== 'ruler') {
      anchor = measurePath(rctx, kind, a, b);
      rctx.globalAlpha = alpha * 0.22; rctx.fillStyle = colour; rctx.fill();
      rctx.globalAlpha = alpha;
      rctx.strokeStyle = 'rgba(14,16,24,0.7)'; rctx.lineWidth = 4 * unit; rctx.stroke();
      rctx.strokeStyle = colour; rctx.lineWidth = 2 * unit; rctx.stroke();
    } else {
      rctx.shadowColor = 'rgba(0,0,0,0.55)'; rctx.shadowBlur = 4 * unit;
      rctx.beginPath(); rctx.moveTo(a.x, a.y); rctx.lineTo(b.x, b.y);
      rctx.strokeStyle = 'rgba(14,16,24,0.7)'; rctx.lineWidth = 4 * unit; rctx.stroke();       // a dark edge keeps it readable on a pale map
      rctx.shadowBlur = 0;
      rctx.strokeStyle = colour; rctx.lineWidth = 2 * unit; rctx.stroke();
      if (len > 0 && squares >= 1 && squares <= 60) {                // a small tick at every whole square along the line
        const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
        rctx.lineWidth = 1.25 * unit;
        for (let i = 1; i <= squares; i++) {
          const t = (i * gridSize) / len, tx = a.x + (b.x - a.x) * t, ty = a.y + (b.y - a.y) * t, h = 3.5 * unit;
          if (t >= 1) break;
          rctx.beginPath(); rctx.moveTo(tx - nx * h, ty - ny * h); rctx.lineTo(tx + nx * h, ty + ny * h); rctx.stroke();
        }
      }
    }
    [a, b].forEach((p, i) => {                                      // hollow end rings (a template only marks where it starts)
      if (kind !== 'ruler' && i === 1) return;
      rctx.beginPath(); rctx.arc(p.x, p.y, 4.5 * unit, 0, Math.PI * 2);
      rctx.fillStyle = 'rgba(14,16,24,0.88)'; rctx.fill();
      rctx.strokeStyle = colour; rctx.lineWidth = 2 * unit; rctx.stroke();
    });
    if (len > 14 * unit) {
      const full = label ? `${label} · ${text}` : text;
      const size = 12 * unit;
      rctx.font = `500 ${size}px Lato, "Segoe UI", sans-serif`;
      rctx.textAlign = 'center'; rctx.textBaseline = 'middle';
      const w = rctx.measureText(full).width + 16 * unit, h = size + 10 * unit;
      const mx = Math.min(Math.max(anchor.x, world.x0 + w / 2 + 2 * unit), world.x1 - w / 2 - 2 * unit);
      const my = Math.min(Math.max(anchor.y - 18 * unit, world.y0 + h / 2 + 2 * unit), world.y1 - h / 2 - 2 * unit);
      rctx.beginPath();
      if (rctx.roundRect) rctx.roundRect(mx - w / 2, my - h / 2, w, h, h / 2); else rctx.rect(mx - w / 2, my - h / 2, w, h);
      rctx.fillStyle = 'rgba(14,16,24,0.92)'; rctx.fill();
      rctx.strokeStyle = colour; rctx.lineWidth = 1 * unit; rctx.stroke();
      rctx.fillStyle = '#f6efdc'; rctx.fillText(full, mx, my + 0.5 * unit);
    }
    rctx.restore();
  }

  function fadeAlpha(until) {                                       // 1 while held, then a short fade, then 0
    const left = until - Date.now();
    return left >= MEASURE_FADE_MS ? 1 : Math.max(0, left / MEASURE_FADE_MS);
  }

  // The measuring canvas sits above the tokens, the fog and the shapes, so nothing can cover a line or its label.
  // It is as sharp as the screen (not as the map picture).
  function drawRuler() {
    const readout = document.getElementById('ruler-readout');
    const rect = rulerCanvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    // The canvas covers the whole zoomed map, so at 6x zoom on a 3x screen it would be 6000+ pixels wide.  Phones refuse a canvas over about
    // 16 million pixels (iOS Safari draws nothing at all), which is why the ruler vanished when you zoomed in.  Keep it under 8 million pixels
    // and 4096 on a side; the line and its label are drawn in screen-sized units, so they only get a little softer.
    const scale = Math.min(dpr, 4096 / Math.max(rect.width, 1), 4096 / Math.max(rect.height, 1), Math.sqrt(8000000 / Math.max(rect.width * rect.height, 1)));
    const px = Math.max(1, Math.round(rect.width * scale)), py = Math.max(1, Math.round(rect.height * scale));
    if (rulerCanvas.width !== px || rulerCanvas.height !== py) { rulerCanvas.width = px; rulerCanvas.height = py; }
    rctx.setTransform(1, 0, 0, 1, 0, 0);
    rctx.clearRect(0, 0, rulerCanvas.width, rulerCanvas.height);
    if (ruler && ruler.until && Date.now() >= ruler.until) ruler = null;      // a finished template has faded away
    if (readout) readout.textContent = ruler ? rulerReading().text : '';
    if (!ruler && !remoteMeasures.size) return;
    const worldW = world.x1 - world.x0;
    const k = px / worldW;                                         // natural map pixels -> canvas pixels
    const unit = rect.width > 0 ? worldW / rect.width : 1;         // one unit = one screen pixel, in map pixels
    rctx.setTransform(k, 0, 0, k, -world.x0 * k, -world.y0 * k);
    remoteMeasures.forEach((m) => { const al = fadeAlpha(m.until); if (al > 0) drawMeasure(m, MEASURE_OTHERS, al, unit, m.name); });
    if (ruler) drawMeasure(ruler, MEASURE_OWN, ruler.until ? fadeAlpha(ruler.until) : 1, unit, '');
  }

  // Other people's measurements: from the live channel (smooth) or from the saved refresh (the safety net).
  let measureTimer = 0;
  function pruneRemoteMeasures() {
    const t = Date.now();
    remoteMeasures.forEach((m, id) => { if (m.until <= t) remoteMeasures.delete(id); });
  }
  function keepMeasuresFading() {
    if (measureTimer) return;
    measureTimer = setInterval(() => {
      pruneRemoteMeasures();
      drawRuler();
      if (!remoteMeasures.size && !(ruler && ruler.until)) { clearInterval(measureTimer); measureTimer = 0; }
    }, 100);
  }
  function numOr(v, d) { v = Number(v); return Number.isFinite(v) ? v : d; }
  function setRemoteMeasure(userId, kind, a, b, ttlMs, name, viaLive) {
    if (!['ruler', 'cone', 'sphere', 'line', 'cube'].includes(kind)) return;
    const id = String(userId);
    if (id === String(window.USER_ID)) return;
    const old = remoteMeasures.get(id);
    if (!viaLive && old && old.liveAt && Date.now() - old.liveAt < 2500) { old.name = name || old.name; return; }   // live is fresher than the saved copy
    remoteMeasures.set(id, {
      kind, a: { x: numOr(a.x, 0), y: numOr(a.y, 0) }, b: { x: numOr(b.x, 0), y: numOr(b.y, 0) },
      until: Date.now() + Math.max(0, Math.min(MEASURE_HOLD_MS + 2000, numOr(ttlMs, 0))),
      name: name || (old && old.name) || '', liveAt: viaLive ? Date.now() : (old ? old.liveAt : 0),
    });
    keepMeasuresFading(); drawRuler();
  }
  function applyServerMeasures(list) {
    const seen = new Set();
    (Array.isArray(list) ? list : []).forEach((m) => {
      seen.add(String(m.user_id));
      setRemoteMeasure(m.user_id, m.kind, { x: m.ax, y: m.ay }, { x: m.bx, y: m.by }, m.ttl_ms, String(m.name || '').slice(0, 40), false);
    });
    remoteMeasures.forEach((m, id) => { if (!seen.has(id) && !(m.liveAt && Date.now() - m.liveAt < 2500)) remoteMeasures.delete(id); });
    drawRuler();
  }

  // Sharing what you measure: a few small messages a second while you drag, and one when you let go.
  const measureApi = `/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/measure`;
  let measureSentAt = 0, measureSaveTimer = 0, measureBeat = 0;
  function sharedOn() { return !!(measureShareBox && measureShareBox.checked); }
  function postMeasure(done) {
    if (!ruler || !sharedOn()) return;
    fetch(measureApi, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: ruler.kind || 'ruler', a: ruler.a, b: ruler.b, done: !!done }) }).catch(() => {});
  }
  function shareMeasureMoving() {
    if (!ruler || !sharedOn()) return;
    if (live) live.measure({ kind: ruler.kind || 'ruler', a: ruler.a, b: ruler.b, end: 0 });
    const wait = 400 - (Date.now() - measureSentAt);
    if (wait <= 0) { measureSentAt = Date.now(); postMeasure(false); }
    else if (!measureSaveTimer) measureSaveTimer = setTimeout(() => { measureSaveTimer = 0; measureSentAt = Date.now(); postMeasure(false); }, wait);
  }
  function shareMeasureDone() {
    clearTimeout(measureSaveTimer); measureSaveTimer = 0;
    if (!ruler || !sharedOn()) return;
    if (live) live.measure({ kind: ruler.kind || 'ruler', a: ruler.a, b: ruler.b, end: 1 });
    postMeasure(true);
    clearInterval(measureBeat); measureBeat = 0;
    if ((ruler.kind || 'ruler') === 'ruler') measureBeat = setInterval(() => { if (ruler && !ruler.dragging) postMeasure(true); else { clearInterval(measureBeat); measureBeat = 0; } }, 6000);   // a held ruler stays up for the table
  }
  function clearOwnMeasure() {
    const had = !!ruler;
    ruler = null;
    clearTimeout(measureSaveTimer); measureSaveTimer = 0;
    clearInterval(measureBeat); measureBeat = 0;
    if (had && sharedOn()) {
      fetch(`${measureApi}/clear`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
      if (live) live.measure({ end: 2 });
    }
    redraw();
  }

  // Pictures placed on the map: one Image per file, kept for the life of the page and drawn once it has loaded.
  const shapeImages = new Map();
  function mapImageFor(d) {
    if (!d.url) return null;
    let img = shapeImages.get(d.url);
    if (!img) {
      img = new Image();
      img.decoding = 'async';
      img.onload = () => redraw();
      img.src = d.url;
      shapeImages.set(d.url, img);
    }
    return img;
  }

  function drawShape(d) {
    ctx.save();
    ctx.translate(d.cx, d.cy);
    ctx.rotate(toRad(d.rotation));
    // A DM-only shape is drawn faint with a dashed edge, so the DM can tell it is hidden at a glance.
    const base = d.dm_only && !isPicture(d) ? 0.5 : 1;
    ctx.globalAlpha = base;
    if (d.dm_only && !isPicture(d)) ctx.setLineDash([Math.max(6, naturalWidth / 160), Math.max(5, naturalWidth / 200)]);
    ctx.strokeStyle = d.color;
    ctx.fillStyle = d.color;
    ctx.lineWidth = Math.max(2, naturalWidth / 450);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const w = d.w, h = d.h;

    const hasFill = (d.fill_opacity || 0) > 0.001;
    if (d.kind === 'image') {
      const img = mapImageFor(d);
      const covered = window.MapPictureFog.cover(d);
      if (img && img.complete && img.naturalWidth) {
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        if (covered) {                                   // the DM sees through the fog; a Player does not
          ctx.globalAlpha = window.IS_DM ? 0.62 : 1;
          ctx.drawImage(covered, -w / 2, -h / 2, w, h);
          ctx.globalAlpha = base;
        }
      } else {                                           // still loading: a dashed frame holds the place
        ctx.setLineDash([Math.max(6, naturalWidth / 160), Math.max(5, naturalWidth / 200)]);
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
    } else if (d.kind === 'rect') {
      if (hasFill) { ctx.globalAlpha = d.fill_opacity * base; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.globalAlpha = base; }
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    } else if (d.kind === 'oval') {
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(0.01, Math.abs(w / 2)), Math.max(0.01, Math.abs(h / 2)), 0, 0, Math.PI * 2);
      if (hasFill) { ctx.globalAlpha = d.fill_opacity * base; ctx.fill(); ctx.globalAlpha = base; }
      ctx.stroke();
    } else if (d.kind === 'line') {
      const g = d.data || {};
      ctx.beginPath();
      ctx.moveTo((g.x1n || 0) * w, (g.y1n || 0) * h);
      ctx.lineTo((g.x2n || 0) * w, (g.y2n || 0) * h);
      ctx.stroke();
    } else if (d.kind === 'pen') {
      const pts = (d.data && d.data.points) || [];
      if (pts.length > 1) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * w, pts[i][1] * h);
        ctx.stroke();
      }
    } else if (d.kind === 'angle') {
      const r = w;
      const sweep = (((d.data && d.data.sweepDeg) || 60) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, Math.max(0.01, r), -sweep / 2, sweep / 2);
      ctx.closePath();
      if (hasFill) { ctx.globalAlpha = d.fill_opacity * base; ctx.fill(); ctx.globalAlpha = base; }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShapeOutline(d) {
    const corners = getShapeCorners(d);
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.stroke();
    return corners;
  }

  function drawSelectionOverlay() {
    if (selectedShapeIds.size === 0) return;
    ctx.save();
    ctx.strokeStyle = '#4d9eff';
    ctx.lineWidth = Math.max(1.5, naturalWidth / 900);
    ctx.setLineDash([naturalWidth / 150, naturalWidth / 220]);

    let primaryCorners = null;
    selectedShapeIds.forEach((id) => {
      const d = drawings.find((s) => s.id === id);
      if (!d) return;
      const corners = drawShapeOutline(d);
      if (id === selectedShapeId) primaryCorners = { d, corners };
    });
    ctx.setLineDash([]);

    // A dotted line from each selected shape to the token it follows.
    ctx.strokeStyle = '#d4a847';
    ctx.setLineDash([naturalWidth / 400, naturalWidth / 300]);
    selectedShapeIds.forEach((id) => {
      const d = drawings.find((s) => s.id === id);
      const pin = d && d.attached_pin_id ? pins.find((q) => q.id === d.attached_pin_id) : null;
      if (!pin) return;
      ctx.beginPath(); ctx.moveTo(d.cx, d.cy); ctx.lineTo(pin.x, pin.y); ctx.stroke();
    });
    ctx.setLineDash([]);

    // Resize/rotate handles only make sense for a single selected shape.
    if (primaryCorners) {
      const { d, corners } = primaryCorners;
      if (shapeHandleMode === 'resize') {
        const hs = Math.max(9, naturalWidth / 130);
        ctx.fillStyle = '#4d9eff';
        corners.forEach((c) => ctx.fillRect(c.x - hs / 2, c.y - hs / 2, hs, hs));
      }
      if (shapeHandleMode === 'rotate') {
        const top = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };
        const rp = getRotateHandlePos(d);
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(rp.x, rp.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, Math.max(8, naturalWidth / 140), 0, Math.PI * 2);
        ctx.fillStyle = '#4d9eff';
        ctx.fill();
      }
      if (shapeHandleMode === 'angle-adjust' && d.kind === 'angle') {
        const handles = getAngleHandlePositions(d);
        const hs = Math.max(9, naturalWidth / 130);
        ctx.fillStyle = '#4d9eff';
        handles.forEach((p) => {
          ctx.beginPath();
          ctx.arc(p.x, p.y, hs / 2, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }
    ctx.restore();
  }

  function lockIconRadius() {                                   // never smaller than a fingertip can hit on screen
    return Math.max(15, naturalWidth / 55, 18 * naturalWidth / (pinLayer.getBoundingClientRect().width || naturalWidth));
  }

  function drawLockHoverIcon() {
    if (hoveredLockedShapeId == null) return;
    const d = drawings.find((s) => s.id === hoveredLockedShapeId);
    if (!d) return;
    const r = lockIconRadius();
    ctx.save();
    ctx.translate(d.cx, d.cy);
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#14161d';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    const scale = (r * 1.1) / 24;
    ctx.translate(-12 * scale, -12 * scale);
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#f2f2f2';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(new Path2D(UNLOCK_ICON_PATH));
    ctx.restore();
  }

  let previewShape = null; // the shape currently being drawn, shown live

  function renderAngleLabels() {
    const layer = document.getElementById('angle-labels-layer');
    if (!layer) return;
    const angleShapes = drawings.filter((d) => d.kind === 'angle');
    if (previewShape && previewShape.kind === 'angle') angleShapes.push(previewShape);
    if (live) live.drafts().forEach((d) => { if (d.kind === 'angle') angleShapes.push(d); });
    layer.innerHTML = angleShapes.map((d) => {
      const sweepDeg = Math.round((d.data && d.data.sweepDeg) || 60);
      const labelPos = localOffsetToNatural(d, d.w * 0.45, 0);
      const leftPct = (labelPos.x / naturalWidth) * 100;
      const topPct = (labelPos.y / naturalHeight) * 100;
      return `<div class="angle-degree-label" data-left="${leftPct.toFixed(3)}" data-top="${topPct.toFixed(3)}">${sweepDeg}\u00b0</div>`;
    }).join('');
  }

  function redraw() {
    syncWorld();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(worldScale, 0, 0, worldScale, -world.x0 * worldScale, -world.y0 * worldScale);      // everything below is in map pixels
    if (bgLoaded) ctx.drawImage(bgImage, 0, 0, naturalWidth, naturalHeight);
    drawings.forEach((d) => { if (isPicture(d)) drawShape(live ? live.shapeView(d) : d); });      // pictures are part of the canvas: under the grid and the drawings
    drawGrid();
    drawings.forEach((d) => { if (!isPicture(d)) drawShape(live ? live.shapeView(d) : d); });
    if (live) live.drafts().forEach(drawShape);                 // other people's shapes while they are still drawing them
    if (previewShape) drawShape(previewShape);
    drawSelectionOverlay();
    drawLockHoverIcon();
    renderAngleLabels();
    drawRuler();
  }

  // ---------------------------------------------------------------------
  // Data loading
  // ---------------------------------------------------------------------
  async function loadDrawings() {
    const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings`);
    drawings = await res.json();
    drawings.forEach((d) => { if (isPicture(d)) { d.dm_only = false; d.attached_pin_id = null; } });      // pictures can be locked, but not hidden or attached
    redraw();
    if (!viewFitted) { viewFitted = true; fitView(); }
  }

  async function loadPins() {
    if (activeDrag && (activeDrag.type === 'move-pin' || activeDrag.type === 'resize-pin' || activeDrag.type === 'rotate-pin')) return;
    const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins`);
    pins = await res.json();
    renderPins();
  }

  // ---------------------------------------------------------------------
  // Pins
  // ---------------------------------------------------------------------
  // How hurt an NPC token looks (the server sends only the state): drops clustered on the lower right of its rim.
  const BLOOD = { wounded: [1, 'Wounded'], bloodied: [2, 'Bloodied'], critical: [3, 'Critically bloodied'], defeated: [0, 'Defeated'] };
  const DROP_SVG = '<svg viewBox="180 40 666 940" aria-hidden="true"><path d="M513 64.22s296.83 418.95 296.83 598.5c0 163.83-133.01 296.83-296.83 296.83S216.17 826.54 216.17 662.72C216.17 483.17 513 64.22 513 64.22z"/></svg>';
  function bloodMarkup(state) {
    if (!BLOOD[state]) return '';
    const [drops, name] = BLOOD[state];
    const inner = drops ? DROP_SVG.repeat(drops) : '<img src="/static/icons/pins/skull.webp" alt="">';
    return `<span class="pin-blood pin-blood--${drops}" role="img" aria-label="${name}" title="${name}">${inner}</span>`;
  }

  function pinMarkup(p) {
    const isChar = p.pin_type === 'character';
    const scale = p.scale || 1;
    const wPct = (gridSize * scale / naturalWidth) * 100;
    const hPct = (gridSize * scale / naturalHeight) * 100;
    const leftPct = (p.x / naturalWidth) * 100;
    const topPct = (p.y / naturalHeight) * 100;
    const borderColor = isChar ? safeColor(p.group_color, '#c9a24b') : '#c9a24b';
    const dead = (isChar && p.is_dead) || p.blood === 'defeated';
    const avatarInner = isChar
      ? (p.avatar_path ? `<img src="/uploads/${escapeHtml(p.avatar_path)}" alt="">` : USER_FALLBACK_ICON)
      : `<img src="${PROP_ICON_SRC[p.icon_key] || PROP_ICON_SRC.paw}" alt="" class="prop-icon-img">`;
    const label = isChar ? classIconHtml(p.class_key) + escapeHtml(p.char_name || '') : escapeHtml(p.custom_name || MARKER_NAMES[p.icon_key] || p.icon_key || 'Marker');
    const mine = canMovePin(p);
    const ownerTip = p.owner_name ? `Assigned to ${p.owner_name}` : (window.IS_DM ? 'Not assigned: only you can move it' : '');
    const unlockOverlay = (p.locked && mine) ? `<button type="button" class="pin-unlock-icon" data-unlock-pin="${p.id}" title="Unlock">${UNLOCK_SVG}</button>` : '';
    // The label sits on `.map-pin` itself (never rotated); only the inner
    // `.map-pin-visual` circle spins, so names stay upright and in place.
    return `
      <div class="map-pin${mine ? '' : ' pin-not-yours'}${p.dm_only ? ' is-dm-only' : ''}" data-pin-id="${p.id}" data-pin-type="${escapeHtml(p.pin_type)}" data-locked="${!!p.locked}" title="${escapeHtml(ownerTip)}"
           data-character-id="${escapeHtml(p.character_id || '')}" data-x="${p.x}" data-y="${p.y}"
           data-left="${Number(leftPct).toFixed(3)}" data-top="${Number(topPct).toFixed(3)}" data-width="${Number(wPct).toFixed(3)}" data-height="${Number(hPct).toFixed(3)}">
        <div class="map-pin-visual ${dead ? 'is-dead' : ''}" data-bc="${borderColor}" data-rot="${Number(p.rotation || 0).toFixed(2)}">
          <div class="map-pin-avatar">${avatarInner}</div>
        </div>
        ${bloodMarkup(p.blood)}
        <span class="map-pin-label">${label}${p.owner_name && window.IS_DM ? `<small class="pin-owner-chip">${escapeHtml(p.owner_name)}</small>` : ''}</span>
        ${unlockOverlay}
      </div>`;
  }

  function renderPins() {
    pinLayer.innerHTML = pins.map(pinMarkup).join('');
    if (window.oakenApplyDataStyles) window.oakenApplyDataStyles(pinLayer);
    if (typeof renderRoster === 'function') renderRoster();
    markFoggedPins();
    if (selectedPinId) positionPinBubble(selectedPinId);
  }

  // Chess-piece-style snapping: the pin's CENTER locks to the nearest grid
  // cell's center rather than forcing the whole pin inside one cell, so a
  // large creature's marker can still visually cover several cells.
  function snapPointToGridCenter(x, y) {
    if (!snapToGrid || !gridSize || gridSize < 2) return { x, y };
    const cellX = Math.round((x - gridOffsetX - gridSize / 2) / gridSize);
    const cellY = Math.round((y - gridOffsetY - gridSize / 2) / gridSize);
    return { x: gridOffsetX + gridSize / 2 + cellX * gridSize, y: gridOffsetY + gridSize / 2 + cellY * gridSize };
  }

  // Pictures follow the grid too (when "snap to grid" is on): the corner of a picture meets a grid line.
  function snapToGridLines(p) {
    if (!snapToGrid || !gridSize || gridSize < 2) return p;
    return { x: gridOffsetX + Math.round((p.x - gridOffsetX) / gridSize) * gridSize, y: gridOffsetY + Math.round((p.y - gridOffsetY) / gridSize) * gridSize };
  }
  function snapPictureCorner(d) {                       // the top left of the box the picture takes up
    if (!snapToGrid || !gridSize || gridSize < 2) return;
    const half = imageHalfExtent(d);
    const c = snapToGridLines({ x: d.cx - half.x, y: d.cy - half.y });
    d.cx = c.x + half.x; d.cy = c.y + half.y;
  }

  function applyPinStyle(pin, el) {
    const scale = pin.scale || 1;
    const wPct = (gridSize * scale / naturalWidth) * 100;
    const hPct = (gridSize * scale / naturalHeight) * 100;
    const leftPct = (pin.x / naturalWidth) * 100;
    const topPct = (pin.y / naturalHeight) * 100;
    el.style.left = `${leftPct}%`;
    el.style.top = `${topPct}%`;
    el.style.width = `${wPct}%`;
    el.style.height = `${hPct}%`;
    const visual = el.querySelector('.map-pin-visual');
    if (visual) visual.style.transform = `rotate(${pin.rotation || 0}deg)`;
  }

  // ---- Bubble size follows what is on screen ----
  // The token menu and the shape bubble used to be a fixed size, so on a narrow phone (tiny map) they swamped the
  // tokens and sideways (bigger map) they looked small.  Both now scale with how big one grid cell really is on
  // screen, which already includes the zoom; the bubble docked on a phone also follows the screen width.
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function cellOnScreen() {
    const w = stageWrap.getBoundingClientRect().width;
    return naturalWidth && gridSize ? gridSize * (w / naturalWidth) * zoomLevel : 40;
  }
  function stageBubbleScale() { return clamp(cellOnScreen() / 36, 0.8, 1.25); }   // 1 = a cell of 36 screen px
  function dockedBubbleScale() {
    const zoomNudge = clamp(1 + (zoomLevel - 1) * 0.12, 0.92, 1.1);
    return clamp(window.innerWidth / 430, 0.9, 1.2) * zoomNudge;
  }
  function applyBubbleScale() {
    const local = stageBubbleScale() / zoomLevel;                    // the stage itself is scaled by the zoom
    pinBubble.style.setProperty('--k', local.toFixed(3));
    shapeBubble.style.setProperty('--k', (shapeBubble.classList.contains('is-docked') ? dockedBubbleScale() : local).toFixed(3));
    return local;
  }

  function positionPinBubble(pinId) {
    const el = pinLayer.querySelector(`[data-pin-id="${pinId}"]`);
    const pin = pins.find((p) => p.id === pinId);
    if (!el || !pin) { pinBubble.hidden = true; return; }
    // Positioned in stageInner's own (untransformed) pixel space, computed
    // straight from the pin's data — not from the pin element's rendered
    // rect, which would already include the zoom transform and double it.
    const wrapRect = stageWrap.getBoundingClientRect();
    const leftPx = (pin.x / naturalWidth) * wrapRect.width;
    const topPx = (pin.y / naturalHeight) * wrapRect.height;
    const halfHeightPx = ((gridSize * (pin.scale || 1)) / naturalHeight) * wrapRect.height / 2;
    pinBubble.style.left = `${leftPx}px`;
    pinBubble.style.top = `${topPx}px`;
    pinBubble.hidden = false;
    syncHideButton(pinHideBtn, pin.dm_only);
    // Players can open an NPC pin's details too -- the detail endpoint
    // returns notes only for them (stats are withheld server-side).
    pinViewBtn.style.display = (pin.pin_type === 'character') ? '' : 'none';
    pinDeleteBtn.style.display = (pin.pin_type === 'character' && !window.IS_DM) ? 'none' : '';
    pinRenameBtn.style.display = pin.pin_type === 'character' ? 'none' : '';
    // A token this person may not move is view-only: no resize / rotate / lock / delete / rename.
    if (!canMovePin(pin)) {
      [pinRenameBtn, pinResizeBtn, pinRotateBtn, pinLockBtn, pinDeleteBtn].forEach((b) => { b.style.display = 'none'; });
    } else {
      [pinResizeBtn, pinRotateBtn, pinLockBtn].forEach((b) => { b.style.display = ''; });
    }
    if (pinShapesWrap) {
      const n = drawings.filter((d) => d.attached_pin_id === pin.id).length;
      pinShapesWrap.hidden = !(n && canMovePin(pin) && !readOnly());
      pinShapesBtn.title = n === 1 ? '1 shape is attached to this token' : `${n} shapes are attached to this token`;
      closeShapesMenu();
    }
    if (pinOwnerBtn) {
      pinOwnerBtn.classList.toggle('has-owner', pin.owner_user_id != null);
      pinOwnerBtn.title = pin.owner_name ? `Assigned to ${pin.owner_name}` : 'Assign to a player';
      closeOwnerMenu();
    }
    if (pinPcNpcToggle) {
      const isFamiliar = pin.pin_type === 'prop' && !!pin.participant_id;
      pinPcNpcToggle.style.display = isFamiliar ? '' : 'none';
      if (isFamiliar) {
        pinPcNpcToggle.textContent = pin.is_npc ? 'NPC' : 'PC';
        pinPcNpcToggle.setAttribute('aria-label', pin.is_npc ? 'Character type: NPC. Switch to PC' : 'Character type: PC. Switch to NPC');
        pinPcNpcToggle.title = pin.is_npc
          ? 'Currently an NPC (stats hidden from players) — click to make it a PC'
          : 'Currently a PC (stats visible to players) — click to make it an NPC';
      }
    }
    layoutPinRadial(leftPx, topPx, halfHeightPx, wrapRect.width, wrapRect.height, applyBubbleScale());
  }

  // Fan the visible buttons out on an arc around the token.  The arc opens towards whichever side has room
  // (above, below, right, left -- in that order of preference) so no button is ever pushed off the map.
  // The part of the map that is actually on screen (zoom, pan, page scroll and the phone bars all taken into account),
  // in the stage's own pixels -- the token menu fans out inside THIS, not just inside the whole map.
  function visibleStageBox(stageW, stageH) {
    const r = stageWrap.getBoundingClientRect();
    let sTop = 0, sBottom = window.innerHeight;
    const nav = document.querySelector('.sidebar-nav'), bar = document.querySelector('.sidebar');
    if (nav && getComputedStyle(nav).position === 'fixed') { const t = nav.getBoundingClientRect().top; if (t > 0) sBottom = Math.min(sBottom, t); }
    if (bar) { const br = bar.getBoundingClientRect(); if (br.width > window.innerWidth * 0.9) sTop = Math.max(0, br.bottom); }
    const lx = (sx) => (sx - r.left - panX) / zoomLevel;
    const ly = (sy) => (sy - r.top - panY) / zoomLevel;
    const box = { x0: Math.max(0, lx(0)), x1: Math.min(stageW, lx(window.innerWidth)), y0: Math.max(0, ly(sTop)), y1: Math.min(stageH, ly(sBottom)) };
    return (box.x1 - box.x0 > 60 && box.y1 - box.y0 > 60) ? box : { x0: 0, x1: stageW, y0: 0, y1: stageH };
  }

  function layoutPinRadial(cx, cy, halfPx, stageW, stageH, k = 1) {
    const vis = visibleStageBox(stageW, stageH);
    const items = Array.from(pinBubble.children).filter((c) => c.style.display !== 'none' && !c.hidden);
    const n = items.length;
    if (!n) return;
    const BTN = 36 * k, GAP = 6 * k, PAD = BTN / 2 + 4;
    const baseSpan = Math.min(Math.PI * 1.35, Math.max(Math.PI * 0.5, (n - 1) * 0.5));
    const baseR = Math.max(halfPx + 26 * k, ((n - 1) * (BTN + GAP)) / baseSpan);
    const Q = Math.PI / 2, D = Math.PI / 4;
    // [name, centre angle, reversed?, span, radius].  reversed arcs run the other way round so the order always
    // reads left-to-right (above/below) or top-to-bottom (right/left).  Tight spots (a corner) fall back to
    // a quarter circle on a wider radius, which fits where a wide arc cannot.
    const tightR = Math.max(baseR, ((n - 1) * (BTN + GAP)) / Q);
    // A full ring round the token is the most compact shape of all, so it comes before the wide quarter-circle fallbacks.
    const ringSpan = n > 1 ? (Math.PI * 2 * (n - 1)) / n : 0, ringR = Math.max(halfPx + BTN * 0.85, (n * (BTN + GAP)) / (Math.PI * 2));
    const ring = (start) => ['ring', start + ringSpan / 2, false, ringSpan, ringR];
    const cands = [
      ['top', -Q, false, baseSpan, baseR], ['bottom', Q, true, baseSpan, baseR],
      ['right', 0, false, baseSpan, baseR], ['left', Math.PI, true, baseSpan, baseR],
      ring(-Q), ring(0), ring(Q), ring(Math.PI),
      ['top', -Q, false, Q, tightR], ['bottom', Q, true, Q, tightR], ['right', 0, false, Q, tightR], ['left', Math.PI, true, Q, tightR],
      ['top-right', -D, false, Q, tightR], ['bottom-right', D, false, Q, tightR],
      ['bottom-left', Math.PI - D, true, Q, tightR], ['top-left', -Math.PI + D, true, Q, tightR],
    ];
    const angle = (c, i) => {
      const t = n === 1 ? 0.5 : i / (n - 1);
      return c[2] ? c[1] + c[3] / 2 - c[3] * t : c[1] - c[3] / 2 + c[3] * t;
    };
    let best = null;
    for (const c of cands) {
      let outside = 0;
      for (let i = 0; i < n; i++) {
        const a = angle(c, i);
        const x = cx + Math.cos(a) * c[4], y = cy + Math.sin(a) * c[4];
        if (x < vis.x0 + PAD || x > vis.x1 - PAD || y < vis.y0 + PAD || y > vis.y1 - PAD) outside += 1;
      }
      if (!best || outside < best.outside) best = { c, outside };
      if (outside === 0) break;
    }
    const c = best.c;
    pinBubble.dataset.side = c[0];
    items.forEach((el, i) => {
      const a = angle(c, i);
      el.style.setProperty('--x', `${(Math.cos(a) * c[4]).toFixed(1)}px`);
      el.style.setProperty('--y', `${(Math.sin(a) * c[4]).toFixed(1)}px`);
      el.style.setProperty('--i', String(i));
    });
  }

  // Open the owner list above the button when it fits inside the map, otherwise below it (or whichever side
  // has more room), and slide it sideways if it would poke out of the map.
  function placeMenu(btnEl, menu) {
    const stage = stageWrap.getBoundingClientRect();
    const btn = btnEl.getBoundingClientRect();
    const top = Math.max(stage.top, 0), bottom = Math.min(stage.bottom, window.innerHeight);
    const left = Math.max(stage.left, 0), right = Math.min(stage.right, window.innerWidth);
    menu.style.maxHeight = '';
    menu.style.setProperty('--shift', '0px');
    const need = menu.offsetHeight + 12;
    const roomAbove = btn.top - top, roomBelow = bottom - btn.bottom;
    const up = roomAbove >= need || (roomBelow < need && roomAbove >= roomBelow);
    menu.dataset.dir = up ? 'up' : 'down';
    const room = (up ? roomAbove : roomBelow) - 12;
    if (room < menu.offsetHeight) menu.style.maxHeight = `${Math.max(80, room)}px`;
    const m = menu.getBoundingClientRect();
    let shift = 0;
    if (m.left < left + 6) shift = left + 6 - m.left;
    else if (m.right > right - 6) shift = right - 6 - m.right;
    menu.style.setProperty('--shift', `${shift}px`);
  }

  function placeOwnerMenu() { placeMenu(pinOwnerBtn, pinOwnerMenu); }

  function closeOwnerMenu() {
    if (!pinOwnerMenu) return;
    pinOwnerMenu.hidden = true;
    pinOwnerBtn.setAttribute('aria-expanded', 'false');
  }

  function positionPinRenameBox(pinId) {
    const pin = pins.find((p) => p.id === pinId);
    if (!pin) { pinRenameBox.hidden = true; return; }
    const wrapRect = stageWrap.getBoundingClientRect();
    const leftPx = (pin.x / naturalWidth) * wrapRect.width;
    const topPx = (pin.y / naturalHeight) * wrapRect.height;
    const halfHeightPx = ((gridSize * (pin.scale || 1)) / naturalHeight) * wrapRect.height / 2;
    pinRenameBox.style.left = `${leftPx}px`;
    pinRenameBox.style.top = `${topPx + halfHeightPx + 8}px`;
  }

  let renamingPinId = null;
  function openPinRename(pinId) {
    const pin = pins.find((p) => p.id === pinId);
    if (!pin || pin.pin_type === 'character') return;
    renamingPinId = pinId;
    pinBubble.hidden = true;
    positionPinRenameBox(pinId);
    pinRenameBox.hidden = false;
    pinRenameInput.value = pin.custom_name || '';
    pinRenameInput.focus();
    pinRenameInput.select();
  }
  async function commitPinRename() {
    const pinId = renamingPinId;
    renamingPinId = null;
    pinRenameBox.hidden = true;
    if (pinId == null) return;
    const pin = pins.find((p) => p.id === pinId);
    if (!pin) return;
    const before = { custom_name: pin.custom_name || null };
    const newName = pinRenameInput.value.trim();
    const after = { custom_name: newName || null };
    if (before.custom_name === after.custom_name) return;
    pin.custom_name = after.custom_name;
    renderPins();
    await persistPinFields(pin, after);
    pushCommand({
      label: 'rename-pin',
      undo: async () => { pin.custom_name = before.custom_name; renderPins(); await persistPinFields(pin, before); },
      redo: async () => { pin.custom_name = after.custom_name; renderPins(); await persistPinFields(pin, after); },
    });
  }
  pinRenameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); pinRenameInput.blur(); }
    if (e.key === 'Escape') { e.preventDefault(); renamingPinId = null; pinRenameBox.hidden = true; }
  });
  pinRenameInput.addEventListener('blur', commitPinRename);
  pinRenameBtn.addEventListener('click', () => {
    if (selectedPinId != null) openPinRename(selectedPinId);
  });

  // On a phone the shape's action bubble is docked at the bottom centre of the screen instead of floating beside
  // the shape: it can never be cut off by the screen edge, hidden under a finger, or thrown off by zoom and pan.
  const phoneBubbleQuery = window.matchMedia ? window.matchMedia('(max-width: 1024px), (pointer: coarse) and (max-width: 1400px), (max-height: 500px) and (orientation: landscape)') : null;
  const bubbleHome = shapeBubble.parentNode;
  function dockShapeBubble(on) {
    const host = on ? document.getElementById('map-content-area') : bubbleHome;
    if (shapeBubble.parentNode !== host) host.appendChild(shapeBubble);     // out of the zoomed stage, so "fixed" means the screen
    shapeBubble.classList.toggle('is-docked', on);
    if (on) { shapeBubble.style.left = ''; shapeBubble.style.top = ''; shapeBubble.style.transform = ''; }
  }
  if (phoneBubbleQuery) {
    dockShapeBubble(phoneBubbleQuery.matches);
    const onChange = () => { dockShapeBubble(phoneBubbleQuery.matches); positionShapeBubble(); };
    if (phoneBubbleQuery.addEventListener) phoneBubbleQuery.addEventListener('change', onChange);
  }

  function positionShapeBubble() {
    const d = drawings.find((s) => s.id === selectedShapeId);
    if (!d) { shapeBubble.hidden = true; return; }
    shapeBubble.classList.toggle('is-picture', isPicture(d));      // a picture only has: size, turn, remove
    syncHideButton(shapeHideBtn, selectedShapeIds.size > 1 ? [...selectedShapeIds].every((id) => (drawings.find((x) => x.id === id) || {}).dm_only) : d.dm_only);
    syncAttachButton();
    const fogButton = document.getElementById('shape-fog-btn');
    if (fogButton) {
      const covered = isPicture(d) && !!d.data.fog;
      fogButton.classList.toggle('is-on', covered);
      fogButton.title = covered ? 'Clear the fog from this picture' : 'Cover this picture with fog';
      fogButton.setAttribute('aria-label', fogButton.title);
    }
    applyBubbleScale();
    if (shapeBubble.classList.contains('is-docked')) { shapeBubble.hidden = false; return; }
    const wrapRect = stageWrap.getBoundingClientRect();
    // Angle shapes' adjust handles sit out at the full reach (radius w),
    // well beyond the shape's own small nominal bounding box — use a
    // bounding circle of that radius instead so the bubble never overlaps
    // them, regardless of rotation.
    const rawCorners = d.kind === 'angle'
      ? [{ x: d.cx - d.w, y: d.cy - d.w }, { x: d.cx + d.w, y: d.cy - d.w },
         { x: d.cx + d.w, y: d.cy + d.w }, { x: d.cx - d.w, y: d.cy + d.w }]
      : getShapeCorners(d);
    const corners = rawCorners.map((c) => ({
      x: (c.x / naturalWidth) * wrapRect.width,
      y: (c.y / naturalHeight) * wrapRect.height,
    }));
    const minX = Math.min(...corners.map((c) => c.x));
    const maxX = Math.max(...corners.map((c) => c.x));
    const minY = Math.min(...corners.map((c) => c.y));
    const maxY = Math.max(...corners.map((c) => c.y));
    const midY = (minY + maxY) / 2;
    // Place the bubble to the side of the shape (never above it), so it can
    // never overlap the on-canvas resize corners or the rotate handle, which
    // both sit near the top of the shape's bounding box.
    shapeBubble.hidden = false;
    const bubbleRect = shapeBubble.getBoundingClientRect();
    const bubbleW = bubbleRect.width || 118;
    const gutter = 18;
    let left = maxX + gutter;
    let translateX = '0%';
    if (left + bubbleW > wrapRect.width) {
      left = minX - gutter;
      translateX = '-100%';
    }
    shapeBubble.style.left = `${left}px`;
    shapeBubble.style.top = `${midY}px`;
    shapeBubble.style.transform = `translate(${translateX}, -50%) scale(${shapeBubble.style.getPropertyValue('--k') || 1})`;
    shapeBubble.style.transformOrigin = translateX === '0%' ? '0% 50%' : '100% 50%';
  }

  // ---- Selection ----
  function updateAngleToggleVisibility() {
    const d = drawings.find((s) => s.id === selectedShapeId);
    shapeAngleToggle.hidden = !(d && d.kind === 'angle');
    if (shapeAngleToggle.hidden) shapeAngleToggle.classList.remove('active');
  }

  function selectShape(id) {
    exitAttachMode();
    selectedShapeIds = new Set([id]);
    selectedShapeId = id;
    shapeHandleMode = null;
    shapeResizeToggle.classList.remove('active');
    shapeRotateToggle.classList.remove('active');
    deselectPin();
    positionShapeBubble();
    updateAngleToggleVisibility();
    redraw();
    updateStylePanelVisibility();
  }
  function deselectShape() {
    exitAttachMode();
    if (selectedShapeIds.size === 0) return;
    selectedShapeIds = new Set();
    selectedShapeId = null;
    shapeHandleMode = null;
    shapeResizeToggle.classList.remove('active');
    shapeRotateToggle.classList.remove('active');
    shapeBubble.hidden = true;
    redraw();
    updateStylePanelVisibility();
  }
  // Ctrl/Cmd+click: add or remove a shape from the current multi-selection.
  function toggleShapeSelection(id) {
    if (selectedShapeIds.has(id)) selectedShapeIds.delete(id);
    else selectedShapeIds.add(id);
    if (selectedShapeIds.size === 0) {
      deselectShape();
    } else if (selectedShapeIds.size === 1) {
      selectedShapeId = [...selectedShapeIds][0];
      shapeHandleMode = null;
      shapeResizeToggle.classList.remove('active');
      shapeRotateToggle.classList.remove('active');
      deselectPin();
      positionShapeBubble();
      updateAngleToggleVisibility();
      redraw();
    } else {
      // Multiple shapes selected: hide the per-shape bubble (resize/rotate/
      // lock/delete for a single object don't make sense for a group).
      selectedShapeId = null;
      shapeHandleMode = null;
      shapeBubble.hidden = true;
      deselectPin();
      redraw();
    }
    updateStylePanelVisibility();
  }
  function selectPin(pinId) {
    selectedPinId = pinId;
    deselectShape();
    positionPinBubble(pinId);
  }
  function deselectPin() {
    if (selectedPinId == null) return;
    selectedPinId = null;
    pinBubble.hidden = true;
    if (renamingPinId != null) { renamingPinId = null; pinRenameBox.hidden = true; }
  }

  shapeResizeToggle.addEventListener('click', () => {
    shapeHandleMode = shapeHandleMode === 'resize' ? null : 'resize';
    shapeResizeToggle.classList.toggle('active', shapeHandleMode === 'resize');
    shapeRotateToggle.classList.remove('active');
    shapeAngleToggle.classList.remove('active');
    redraw();
  });
  shapeRotateToggle.addEventListener('click', () => {
    shapeHandleMode = shapeHandleMode === 'rotate' ? null : 'rotate';
    shapeRotateToggle.classList.toggle('active', shapeHandleMode === 'rotate');
    shapeResizeToggle.classList.remove('active');
    shapeAngleToggle.classList.remove('active');
    redraw();
  });
  shapeAngleToggle.addEventListener('click', () => {
    shapeHandleMode = shapeHandleMode === 'angle-adjust' ? null : 'angle-adjust';
    shapeAngleToggle.classList.toggle('active', shapeHandleMode === 'angle-adjust');
    shapeResizeToggle.classList.remove('active');
    shapeRotateToggle.classList.remove('active');
    redraw();
  });
  // Hold-and-drag straight from the buttons themselves (same gesture as the
  // pin buttons), on top of the click-to-toggle-handles behavior above.
  shapeResizeToggle.addEventListener('mousedown', (e) => {
    if (selectedShapeId == null) return;
    const d = drawings.find((s) => s.id === selectedShapeId);
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = eventPos(e);
    const startDist = Math.max(1, Math.hypot(pos.x - d.cx, pos.y - d.cy));
    const before = { cx: d.cx, cy: d.cy, w: d.w, h: d.h, rotation: d.rotation };
    activeDrag = { type: 'resize-shape-uniform', d, startDist, startW: d.w, startH: d.h, before };
  });
  shapeRotateToggle.addEventListener('mousedown', (e) => {
    if (selectedShapeId == null) return;
    const d = drawings.find((s) => s.id === selectedShapeId);
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = eventPos(e);
    const before = { cx: d.cx, cy: d.cy, w: d.w, h: d.h, rotation: d.rotation };
    const startAngle = Math.atan2(pos.y - d.cy, pos.x - d.cx) * (180 / Math.PI);
    activeDrag = { type: 'rotate-shape', d, before, startAngle, startRotation: d.rotation || 0 };
  });
  shapeDeleteBtn.addEventListener('click', () => {
    if (selectedShapeIds.size > 1) {
      [...selectedShapeIds].forEach((id) => {
        const d = drawings.find((s) => s.id === id);
        if (d) deleteShape(d);
      });
      return;
    }
    const d = drawings.find((s) => s.id === selectedShapeId);
    if (d) deleteShape(d);
  });
  const shapeFogBtn = document.getElementById('shape-fog-btn');   // DM only: cover or clear a whole picture
  if (shapeFogBtn) shapeFogBtn.addEventListener('click', () => {
    const before = new Map();
    const picked = (selectedShapeIds.size ? [...selectedShapeIds] : [selectedShapeId]).map((id) => drawings.find((s) => s.id === id)).filter(isPicture);
    const clear = picked.every((d) => d.data.fog);
    picked.forEach((d) => { before.set(d, fogCopy(d)); if (clear) delete d.data.fog; else window.MapPictureFog.fill(d); });
    commitPictureFog(before);
    positionShapeBubble();
  });
  shapeLockBtn.addEventListener('click', async () => {
    const ids = selectedShapeIds.size ? [...selectedShapeIds] : (selectedShapeId != null ? [selectedShapeId] : []);
    for (const id of ids) {
      const d = drawings.find((s) => s.id === id);
      if (!d) continue;
      await lockShape(d);
    }
    deselectShape();
  });
  async function lockShape(d) {
    const before = { locked: false };
    const after = { locked: true };
    d.locked = true;
    await persistShapeFields(d, after);
    pushCommand({
      label: 'lock-shape',
      undo: async () => { d.locked = false; await persistShapeFields(d, before); redraw(); },
      redo: async () => { d.locked = true; await persistShapeFields(d, after); redraw(); },
    });
  }
  async function unlockShape(d) {
    const before = { locked: true };
    const after = { locked: false };
    d.locked = false;
    redraw();
    await persistShapeFields(d, after);
    pushCommand({
      label: 'unlock-shape',
      undo: async () => { d.locked = true; await persistShapeFields(d, before); redraw(); },
      redo: async () => { d.locked = false; await persistShapeFields(d, after); redraw(); },
    });
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('.map-pin') || e.target.closest('#pin-action-bubble')) return;
    deselectPin();
  });

  // ---------------------------------------------------------------------
  // Persistence + undo/redo command factories
  // ---------------------------------------------------------------------
  function serializeShapeForCreate(d) {
    return { kind: d.kind, data: d.data, cx: d.cx, cy: d.cy, w: d.w, h: d.h, rotation: d.rotation, color: d.color, fill: d.fill, fill_opacity: d.fill_opacity, locked: !!d.locked, dm_only: !!d.dm_only, attached_pin_id: d.attached_pin_id || null };
  }
  async function persistShapeFields(d, fields) {
    await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings/${d.id}/update`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields),
    });
  }
  function makeShapeTransformCommand(d, before, after) {
    return {
      label: 'transform-shape',
      undo: async () => { Object.assign(d, before); await persistShapeFields(d, before); redraw(); positionShapeBubble(); },
      redo: async () => { Object.assign(d, after); await persistShapeFields(d, after); redraw(); positionShapeBubble(); },
    };
  }
  async function finalizeNewShape(shapeToSave) {
    if (shapeToSave.kind === 'pen') {
      if (!shapeToSave.data.points || shapeToSave.data.points.length < 2) return;
    } else if (shapeToSave.kind !== 'angle' && Math.hypot(shapeToSave.w, shapeToSave.h) < 4) {
      return;
    }
    if (window.IS_DM && newObjectsHidden) shapeToSave.dm_only = true;
    const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(serializeShapeForCreate(shapeToSave)),
    });
    const json = await res.json();
    const shape = { ...shapeToSave, id: json.id };
    drawings.push(shape);
    redraw();
    pushCommand(makeAddShapeCommand(shape));
    // Done drawing: back to the Select tool with the new shape selected, so it can be moved, restyled or removed at once.
    const selectBtn = document.querySelector('.map-tool-btn[data-tool="select"]');
    if (selectBtn) selectBtn.click();
    selectShape(shape.id);
  }

  function makeAddShapeCommand(d) {
    return {
      label: 'add-shape',
      undo: async () => {
        await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings/${d.id}/delete`, { method: 'POST' });
        const idx = drawings.findIndex((s) => s.id === d.id);
        if (idx >= 0) drawings.splice(idx, 1);
        if (selectedShapeId === d.id) deselectShape();
        redraw();
      },
      redo: async () => {
        const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(serializeShapeForCreate(d)),
        });
        const json = await res.json();
        d.id = json.id;
        drawings.push(d);
        redraw();
      },
    };
  }
  function makeDeleteShapeCommand(d, index) {
    return {
      label: 'delete-shape',
      undo: async () => {
        const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(serializeShapeForCreate(d)),
        });
        const json = await res.json();
        d.id = json.id;
        drawings.splice(Math.min(index, drawings.length), 0, d);
        redraw();
      },
      redo: async () => {
        await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings/${d.id}/delete`, { method: 'POST' });
        const idx = drawings.findIndex((s) => s.id === d.id);
        if (idx >= 0) drawings.splice(idx, 1);
        if (selectedShapeId === d.id) deselectShape();
        redraw();
      },
    };
  }
  // A picture's file goes with it, so there is nothing for Undo to bring back: ask first instead.
  const askDelete = (message) => (window.confirmAction ? window.confirmAction(message) : Promise.resolve(window.confirm(message)));

  async function deleteShape(d) {
    if (isPicture(d) && !(await askDelete('Delete this picture? This cannot be undone.'))) return;
    const index = drawings.findIndex((s) => s.id === d.id);
    await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings/${d.id}/delete`, { method: 'POST' });
    drawings.splice(index, 1);
    if (selectedShapeId === d.id) deselectShape();
    redraw();
    if (!isPicture(d)) pushCommand(makeDeleteShapeCommand(d, index));
  }

  function serializePinForCreate(p) {
    return { pin_type: p.pin_type, icon_key: p.icon_key, character_id: p.character_id || null, custom_name: p.pin_type === 'prop' ? (p.custom_name || null) : null, x: p.x, y: p.y, scale: p.scale || 1, rotation: p.rotation || 0, locked: !!p.locked, dm_only: !!p.dm_only };
  }
  async function persistPinFields(p, fields) {
    await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins/${p.id}/update`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields),
    });
  }
  function makePinTransformCommand(p, before, after) {
    return {
      label: 'transform-pin',
      undo: async () => { const ox = p.x, oy = p.y; Object.assign(p, before); shiftAttached(p.id, p.x - ox, p.y - oy); renderPins(); await persistPinFields(p, before); },
      redo: async () => { const ox = p.x, oy = p.y; Object.assign(p, after); shiftAttached(p.id, p.x - ox, p.y - oy); renderPins(); await persistPinFields(p, after); },
    };
  }
  function makeAddPinCommand(p) {
    return {
      label: 'add-pin',
      undo: async () => {
        await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins/${p.id}/delete`, { method: 'POST' });
        const idx = pins.findIndex((x) => x.id === p.id);
        if (idx >= 0) pins.splice(idx, 1);
        if (selectedPinId === p.id) deselectPin();
        renderPins();
      },
      redo: async () => {
        const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(serializePinForCreate(p)),
        });
        const json = await res.json();
        p.id = json.id;
        pins.push(p);
        renderPins();
      },
    };
  }
  function makeDeletePinCommand(p, index) {
    return {
      label: 'delete-pin',
      undo: async () => {
        const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(serializePinForCreate(p)),
        });
        const json = await res.json();
        p.id = json.id;
        pins.splice(Math.min(index, pins.length), 0, p);
        renderPins();
      },
      redo: async () => {
        await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins/${p.id}/delete`, { method: 'POST' });
        const idx = pins.findIndex((x) => x.id === p.id);
        if (idx >= 0) pins.splice(idx, 1);
        if (selectedPinId === p.id) deselectPin();
        renderPins();
      },
    };
  }
  async function deletePinObj(pin) {
    if (pin.pin_type === 'character') {
      if (!window.IS_DM) return;                              // taking a character off the map is the DM's call
      if (linkedToBattle && pin.participant_id) {
        const ok = await window.confirmAction(`Remove ${pin.char_name || 'this character'} from the map and the battle?`);
        if (!ok) return;
      }
    }
    const index = pins.findIndex((p) => p.id === pin.id);
    await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins/${pin.id}/delete`, { method: 'POST' });
    pins.splice(index, 1);
    if (selectedPinId === pin.id) deselectPin();
    renderPins();
    pushCommand(makeDeletePinCommand(pin, index));
  }

  // Live color change on a selected shape (color swatches already exist in
  // the toolbar for setting the *next* drawing's color — reuse them here).
  // Live fill-opacity change on a selected shape (0 = no visible fill).
  const fillOpacityInput = document.getElementById('fill-opacity');
  let fillOpacityBefore = null;
  fillOpacityInput.addEventListener('pointerdown', () => {
    if (selectedShapeId == null) return;
    const d = drawings.find((s) => s.id === selectedShapeId);
    fillOpacityBefore = d ? d.fill_opacity : null;
  });
  fillOpacityInput.addEventListener('input', () => {
    if (selectedShapeId == null) return;
    const d = drawings.find((s) => s.id === selectedShapeId);
    if (!d) return;
    d.fill_opacity = getFillOpacity();
    redraw();
  });
  fillOpacityInput.addEventListener('change', async () => {
    if (selectedShapeId == null || fillOpacityBefore == null) return;
    const d = drawings.find((s) => s.id === selectedShapeId);
    if (!d) return;
    const before = { fill_opacity: fillOpacityBefore };
    const after = { fill_opacity: d.fill_opacity };
    fillOpacityBefore = null;
    if (before.fill_opacity === after.fill_opacity) return;
    await persistShapeFields(d, after);
    pushCommand({
      label: 'fill-opacity-shape',
      undo: async () => { d.fill_opacity = before.fill_opacity; await persistShapeFields(d, before); redraw(); },
      redo: async () => { d.fill_opacity = after.fill_opacity; await persistShapeFields(d, after); redraw(); },
    });
  });

  document.querySelectorAll('.color-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      const flyoutSwatch = document.getElementById('colors-flyout-swatch');
      if (flyoutSwatch) flyoutSwatch.style.background = sw.dataset.color;
      const colorsFlyout = document.getElementById('colors-flyout');
      if (colorsFlyout) colorsFlyout.classList.remove('open');
      if (selectedShapeId == null) return;
      const d = drawings.find((s) => s.id === selectedShapeId);
      if (!d) return;
      const before = { color: d.color };
      const after = { color: sw.dataset.color };
      d.color = after.color;
      redraw();
      persistShapeFields(d, after);
      pushCommand({
        label: 'recolor-shape',
        undo: async () => { d.color = before.color; await persistShapeFields(d, before); redraw(); },
        redo: async () => { d.color = after.color; await persistShapeFields(d, after); redraw(); },
      });
    });
  });

  // ---- Pin drag (move) ----
  async function unlockPin(pin) {
    const before = { locked: true };
    const after = { locked: false };
    pin.locked = false;
    renderPins();
    await persistPinFields(pin, after);
    pushCommand({
      label: 'unlock-pin',
      undo: async () => { pin.locked = true; await persistPinFields(pin, before); renderPins(); },
      redo: async () => { pin.locked = false; await persistPinFields(pin, after); renderPins(); },
    });
  }
  async function lockPin(pin) {
    const before = { locked: false };
    const after = { locked: true };
    pin.locked = true;
    await persistPinFields(pin, after);
    pushCommand({
      label: 'lock-pin',
      undo: async () => { pin.locked = false; await persistPinFields(pin, before); renderPins(); },
      redo: async () => { pin.locked = true; await persistPinFields(pin, after); renderPins(); },
    });
  }

  // ---- Attach a shape to a token (DL-159): no alignment, the shape keeps its place and then follows the token ----
  function selectedShapes() {
    const ids = selectedShapeIds.size ? [...selectedShapeIds] : (selectedShapeId != null ? [selectedShapeId] : []);
    return ids.map((id) => drawings.find((s) => s.id === id)).filter(Boolean);
  }
  function shiftAttached(pinId, dx, dy) {
    if (!dx && !dy) return;
    let any = false;
    drawings.forEach((d) => { if (d.attached_pin_id === pinId) { d.cx += dx; d.cy += dy; any = true; } });
    if (any) { redraw(); positionShapeBubble(); }
  }
  function syncAttachButton() {
    if (!shapeAttachBtn) return;
    const picked = selectedShapes();
    const on = picked.length > 0 && picked.every((d) => d.attached_pin_id);
    shapeAttachBtn.classList.toggle('is-on', on || attachMode);
    shapeAttachBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    shapeAttachBtn.title = attachMode ? 'Cancel: click a token, or press Esc' : on ? 'Detach from the token' : 'Attach to a token: the shape then moves with it';
  }
  function exitAttachMode() {
    if (!attachMode) return;
    attachMode = false;
    document.body.classList.remove('is-attaching');
    if (attachHint) attachHint.hidden = true;
    syncAttachButton();
  }
  async function setAttached(list, pinId) {
    const before = list.map((d) => ({ d, id: d.attached_pin_id || null }));
    for (const d of list) { d.attached_pin_id = pinId; await persistShapeFields(d, { attached_pin_id: pinId }); }
    pushCommand({
      label: 'attach-shape',
      undo: async () => { for (const b of before) { b.d.attached_pin_id = b.id; await persistShapeFields(b.d, { attached_pin_id: b.id }); } redraw(); syncAttachButton(); },
      redo: async () => { for (const b of before) { b.d.attached_pin_id = pinId; await persistShapeFields(b.d, { attached_pin_id: pinId }); } redraw(); syncAttachButton(); },
    });
    redraw();
  }
  async function attachSelectedTo(pin) {
    const list = selectedShapes();
    exitAttachMode();
    if (!list.length) return;
    try { await setAttached(list, pin.id); } catch (err) { for (const d of list) d.attached_pin_id = null; redraw(); }
    syncAttachButton();
  }
  if (shapeAttachBtn) shapeAttachBtn.addEventListener('click', async () => {
    if (readOnly()) return;
    const list = selectedShapes();
    if (!list.length) return;
    if (attachMode) { exitAttachMode(); return; }
    if (list.every((d) => d.attached_pin_id)) {                      // already attached: this click lets go
      await setAttached(list, null);
      syncAttachButton();
      return;
    }
    attachMode = true;
    document.body.classList.add('is-attaching');
    if (attachHint) attachHint.hidden = false;
    syncAttachButton();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && attachMode) { e.preventDefault(); exitAttachMode(); } });

  pinLayer.addEventListener('mousedown', (e) => {
    const unlockBtn = e.target.closest('.pin-unlock-icon');
    if (unlockBtn) {
      e.preventDefault();
      e.stopPropagation();
      if (readOnly()) return;
      const pinId = Number(unlockBtn.dataset.unlockPin);
      const pin = pins.find((p) => p.id === pinId);
      if (pin && canMovePin(pin)) unlockPin(pin);
      return;
    }
    const el = e.target.closest('.map-pin');
    if (!el) return;
    const pin = pins.find((p) => String(p.id) === el.dataset.pinId);
    if (!pin) return;
    if (attachMode) { e.preventDefault(); e.stopPropagation(); attachSelectedTo(pin); return; }
    // A Player on a locked map can still click a pin to view it (subject
    // to the server's own NPC-detail redaction) -- just not drag/erase it.
    if (readOnly() || !canMovePin(pin)) { e.preventDefault(); selectPin(pin.id); return; }
    if (pin.locked) return; // locked pins can't be selected, dragged, or erased
    if (currentTool === 'eraser') { e.preventDefault(); deletePinObj(pin); return; }
    if (currentTool !== 'select') return;
    const pos = eventPos(e);
    activeDrag = { type: 'move-pin', pin, el, startPos: pos, startX: pin.x, startY: pin.y, lastX: pin.x, lastY: pin.y, moved: false };
    e.preventDefault();
  });

  pinResizeBtn.addEventListener('mousedown', (e) => {
    if (!selectedPinId) return;
    const pin = pins.find((p) => p.id === selectedPinId);
    const el = pinLayer.querySelector(`[data-pin-id="${selectedPinId}"]`);
    if (!pin || !el) return;
    const rect = el.getBoundingClientRect();
    const centerClientX = rect.left + rect.width / 2;
    const centerClientY = rect.top + rect.height / 2;
    const startDist = Math.max(1, Math.hypot(e.clientX - centerClientX, e.clientY - centerClientY));
    activeDrag = { type: 'resize-pin', pin, el, centerClientX, centerClientY, startDist, startScale: pin.scale || 1 };
    e.preventDefault();
    e.stopPropagation();
  });

  pinRotateBtn.addEventListener('mousedown', (e) => {
    if (!selectedPinId) return;
    const pin = pins.find((p) => p.id === selectedPinId);
    const el = pinLayer.querySelector(`[data-pin-id="${selectedPinId}"]`);
    if (!pin || !el) return;
    const rect = el.getBoundingClientRect();
    const centerClientX = rect.left + rect.width / 2;
    const centerClientY = rect.top + rect.height / 2;
    const startAngle = Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX) * (180 / Math.PI);
    activeDrag = { type: 'rotate-pin', pin, el, centerClientX, centerClientY, startAngle, startRotation: pin.rotation || 0 };
    e.preventDefault();
    e.stopPropagation();
  });

  // ---- Hide from players (DM only).  The server never sends a hidden object to a Player; this just flips the flag.
  const HIDE_TITLE = { on: 'Hidden from players. Click to show', off: 'Hide from players' };
  function syncHideButton(btn, hidden) {
    if (!btn) return;
    btn.classList.toggle('is-on', !!hidden);
    btn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
    btn.title = hidden ? HIDE_TITLE.on : HIDE_TITLE.off;
  }
  async function setShapeHidden(d, hidden) {
    const before = { dm_only: !!d.dm_only }, after = { dm_only: !!hidden };
    d.dm_only = !!hidden;
    redraw();
    await persistShapeFields(d, after);
    pushCommand({
      label: 'hide-shape',
      undo: async () => { d.dm_only = before.dm_only; await persistShapeFields(d, before); redraw(); syncHideButton(shapeHideBtn, d.dm_only); },
      redo: async () => { d.dm_only = after.dm_only; await persistShapeFields(d, after); redraw(); syncHideButton(shapeHideBtn, d.dm_only); },
    });
  }
  async function setPinHidden(p, hidden) {
    const before = { dm_only: !!p.dm_only }, after = { dm_only: !!hidden };
    p.dm_only = !!hidden;
    renderPins();
    await persistPinFields(p, after);
    pushCommand({
      label: 'hide-pin',
      undo: async () => { p.dm_only = before.dm_only; await persistPinFields(p, before); renderPins(); syncHideButton(pinHideBtn, p.dm_only); },
      redo: async () => { p.dm_only = after.dm_only; await persistPinFields(p, after); renderPins(); syncHideButton(pinHideBtn, p.dm_only); },
    });
  }
  if (shapeHideBtn) shapeHideBtn.addEventListener('click', async () => {
    const ids = selectedShapeIds.size ? [...selectedShapeIds] : (selectedShapeId != null ? [selectedShapeId] : []);
    const picked = ids.map((id) => drawings.find((s) => s.id === id)).filter(Boolean);
    if (!picked.length) return;
    const hide = !picked.every((d) => d.dm_only);               // a mixed selection hides everything first
    for (const d of picked) if (!!d.dm_only !== hide) await setShapeHidden(d, hide);
    syncHideButton(shapeHideBtn, hide);
  });
  if (pinHideBtn) pinHideBtn.addEventListener('click', async () => {
    const pin = pins.find((p) => p.id === selectedPinId);
    if (!pin) return;
    await setPinHidden(pin, !pin.dm_only);
    syncHideButton(pinHideBtn, pin.dm_only);
  });
  if (newHiddenBtn) newHiddenBtn.addEventListener('click', () => {
    newObjectsHidden = !newObjectsHidden;
    newHiddenBtn.classList.toggle('is-on', newObjectsHidden);
    newHiddenBtn.setAttribute('aria-pressed', newObjectsHidden ? 'true' : 'false');
    newHiddenBtn.title = newObjectsHidden ? 'New drawings and tokens start hidden from players. Click to turn off' : 'New drawings and tokens are visible to players. Click to start them hidden';
  });

  pinLockBtn.addEventListener('click', async () => {
    const pin = pins.find((p) => p.id === selectedPinId);
    if (!pin) return;
    await lockPin(pin);
    deselectPin();
    renderPins();
  });

  pinDeleteBtn.addEventListener('click', () => {
    const pin = pins.find((p) => p.id === selectedPinId);
    if (pin) deletePinObj(pin);
  });

  pinViewBtn.addEventListener('click', () => {
    if (!selectedPinId) return;
    const pin = pins.find((p) => p.id === selectedPinId);
    if (pin && pin.character_id) openDetailModal(pin.character_id, pin.participant_id);
  });

  if (pinOwnerBtn) {
    const members = Array.isArray(initData.members) ? initData.members : [];
    function renderOwnerMenu() {
      const pin = pins.find((p) => p.id === selectedPinId);
      const cur = pin && pin.owner_user_id != null ? Number(pin.owner_user_id) : null;
      const opts = [{ id: null, name: 'Unassigned (DM only)' }, ...members.map((m) => ({ id: Number(m.id), name: m.username }))];
      pinOwnerMenu.innerHTML = opts.map((o) =>
        `<button type="button" role="menuitemradio" class="pin-owner-opt${o.id === cur ? ' is-current' : ''}" aria-checked="${o.id === cur}" data-owner="${o.id == null ? '' : o.id}">${escapeHtml(o.name)}</button>`).join('');
    }
    pinOwnerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!pinOwnerMenu.hidden) { closeOwnerMenu(); return; }
      renderOwnerMenu();
      pinOwnerMenu.hidden = false;
      placeOwnerMenu();
      pinOwnerBtn.setAttribute('aria-expanded', 'true');
    });
    pinOwnerMenu.addEventListener('click', async (e) => {
      e.stopPropagation();
      const opt = e.target.closest('.pin-owner-opt');
      if (!opt) return;
      const pin = pins.find((p) => p.id === selectedPinId);
      if (!pin) return;
      const ownerId = opt.dataset.owner === '' ? null : Number(opt.dataset.owner);
      closeOwnerMenu();
      const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins/${pin.id}/update`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner_user_id: ownerId }),
      });
      if (!res.ok) { OakenApi.fail(res, "Couldn't change who controls that token."); return; }
      pin.owner_user_id = ownerId;
      const m = members.find((x) => Number(x.id) === ownerId);
      pin.owner_name = m ? m.username : null;
      pinOwnerBtn.classList.toggle('has-owner', ownerId != null);
      pinOwnerBtn.title = pin.owner_name ? `Assigned to ${pin.owner_name}` : 'Assign to a player';
      renderPins();
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('#pin-owner-wrap')) closeOwnerMenu(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOwnerMenu(); });
  }

  // Shapes attached to the selected token: a shape whose centre sits behind its token cannot be clicked on the map, so this
  // menu is where it is unlocked, locked, selected (to resize or restyle it) or let go of.
  const SHAPE_NAMES = { rect: 'Rectangle', oval: 'Oval', circle: 'Circle', line: 'Line', angle: 'Cone', polygon: 'Polygon' };
  function closeShapesMenu() {
    if (!pinShapesMenu) return;
    pinShapesMenu.hidden = true;
    pinShapesBtn.setAttribute('aria-expanded', 'false');
  }
  if (pinShapesBtn) {
    function renderShapesMenu() {
      const list = drawings.filter((d) => d.attached_pin_id === selectedPinId);
      pinShapesMenu.innerHTML = list.length ? list.map((d, i) =>
        `<div class="pin-shape-row" data-shape="${d.id}"><span class="pin-shape-name">${escapeHtml(SHAPE_NAMES[d.kind] || 'Shape')} ${i + 1}${d.locked ? ' (locked)' : ''}</span>` +
        `<button type="button" class="pin-owner-opt" data-act="lock">${d.locked ? 'Unlock' : 'Lock'}</button>` +
        (d.locked ? '' : '<button type="button" class="pin-owner-opt" data-act="select">Select</button>') +
        '<button type="button" class="pin-owner-opt" data-act="detach">Detach</button></div>').join('')
        : '<span class="pin-shape-name">No shapes attached.</span>';
    }
    pinShapesBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!pinShapesMenu.hidden) { closeShapesMenu(); return; }
      renderShapesMenu();
      pinShapesMenu.hidden = false;
      placeMenu(pinShapesBtn, pinShapesMenu);
      pinShapesBtn.setAttribute('aria-expanded', 'true');
    });
    pinShapesMenu.addEventListener('click', async (e) => {
      e.stopPropagation();
      const btn = e.target.closest('[data-act]');
      const row = e.target.closest('[data-shape]');
      if (!btn || !row) return;
      const d = drawings.find((s) => s.id === Number(row.dataset.shape));
      if (!d) return;
      const pinId = selectedPinId;
      if (btn.dataset.act === 'lock') { if (d.locked) await unlockShape(d); else await lockShape(d); redraw(); }
      else if (btn.dataset.act === 'detach') { await setAttached([d], null); syncAttachButton(); }
      else if (btn.dataset.act === 'select') { closeShapesMenu(); selectShape(d.id); return; }
      if (selectedPinId === pinId) { positionPinBubble(pinId); renderShapesMenu(); pinShapesMenu.hidden = !drawings.some((s) => s.attached_pin_id === pinId); if (!pinShapesMenu.hidden) { placeMenu(pinShapesBtn, pinShapesMenu); } }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('#pin-shapes-wrap')) closeShapesMenu(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeShapesMenu(); });
  }

  if (pinPcNpcToggle) {
    pinPcNpcToggle.addEventListener('click', async () => {
      const pin = pins.find((p) => p.id === selectedPinId);
      if (!pin) return;
      const nextIsNpc = !pin.is_npc;
      await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins/${pin.id}/update`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_npc: nextIsNpc }),
      });
      pin.is_npc = nextIsNpc;
      positionPinBubble(pin.id);
    });
  }

  // ---------------------------------------------------------------------
  // Detail modal (mirrors the battle screen's character viewer)
  // ---------------------------------------------------------------------
  const detailModal = document.getElementById('detail-modal');

  function openDetailModal(characterId, participantId) { return window.CharPeek.open(characterId, participantId); }
  document.getElementById('close-detail-modal').addEventListener('click', () => { detailModal.hidden = true; });
  detailModal.addEventListener('click', (e) => { if (e.target === detailModal) detailModal.hidden = true; });

  // ---------------------------------------------------------------------
  // Toolbar
  // ---------------------------------------------------------------------
  const COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);       // a finger, not a mouse and keyboard
  const PLACE_HINT_HTML = COARSE
    ? 'Placing <strong id="place-hint-name"></strong> &middot; tap the map to drop &middot; pick <strong>Select</strong> to stop'
    : 'Placing <strong id="place-hint-name"></strong> &middot; click the map to drop &middot; <strong>Esc</strong> to stop';
  if (COARSE && attachHint) attachHint.textContent = 'Tap the token to attach the shape to. Tap the link button again to cancel.';
  const MODIFIER_HINT_KEY = 'oaken-map-modifier-hint-dismissed';
  const modifierHintEl = document.getElementById('modifier-hint');
  let modifierHintTimer = null;

  function hideModifierHint() {
    modifierHintEl.hidden = true;
    clearTimeout(modifierHintTimer);
  }
  function dismissModifierHintForGood() {
    hideModifierHint();
    try { localStorage.setItem(MODIFIER_HINT_KEY, '1'); } catch (err) { /* ignore */ }
  }
  function showModifierHintIfNeeded() {
    if (COARSE) return;                                      // Shift and Alt do not exist on a touch screen
    let alreadySeen = false;
    try { alreadySeen = !!localStorage.getItem(MODIFIER_HINT_KEY); } catch (err) { /* ignore */ }
    if (alreadySeen) return;
    modifierHintEl.hidden = false;
    clearTimeout(modifierHintTimer);
    modifierHintTimer = setTimeout(hideModifierHint, 6000);
  }
  // The hint disappears the moment the user actually uses Shift/Alt, so it
  // never nags again once they've learned the shortcut.
  document.addEventListener('keydown', (e) => {
    if (!modifierHintEl.hidden && (e.key === 'Shift' || e.key === 'Alt')) {
      dismissModifierHintForGood();
    }
  });

  // Zoom/pan hint: shown once on load, dismissed after a timeout or the
  // first time the person actually zooms or pans.
  const NAV_HINT_KEY = 'oaken-map-nav-hint-dismissed';
  const navHintEl = document.getElementById('nav-hint');
  let navHintTimer = null;
  function hideNavHint() {
    navHintEl.hidden = true;
    clearTimeout(navHintTimer);
  }
  function dismissNavHintForGood() {
    hideNavHint();
    try { localStorage.setItem(NAV_HINT_KEY, '1'); } catch (err) { /* ignore */ }
  }
  function showNavHintIfNeeded() {
    if (suppressMainGrid) return; // wait until the setup wizard is done
    let alreadySeen = false;
    try { alreadySeen = !!localStorage.getItem(NAV_HINT_KEY); } catch (err) { /* ignore */ }
    if (alreadySeen) return;
    navHintEl.hidden = false;
    navHintTimer = setTimeout(hideNavHint, 7000);
  }
  showNavHintIfNeeded();

  // "Hold Space to pan" toolbar hint disappears for good the first time
  // it's actually used.
  const SPACE_HINT_KEY = 'oaken-map-space-hint-dismissed';
  const holdSpaceHintEl = document.getElementById('hold-space-hint');
  if (holdSpaceHintEl) {
    let spaceHintSeen = false;
    try { spaceHintSeen = !!localStorage.getItem(SPACE_HINT_KEY); } catch (err) { /* ignore */ }
    if (spaceHintSeen) holdSpaceHintEl.hidden = true;
  }
  function dismissSpaceHint() {
    if (holdSpaceHintEl) holdSpaceHintEl.hidden = true;
    try { localStorage.setItem(SPACE_HINT_KEY, '1'); } catch (err) { /* ignore */ }
  }

  const SHAPE_TOOLS = ['line', 'rect', 'oval', 'pen', 'angle'];
  const styleGroup = document.getElementById('shape-style-group');
  function updateStylePanelVisibility() {
    // A picture has no colour or fill, so selecting only pictures does not open the style panel.
    const show = SHAPE_TOOLS.includes(currentTool) || [...selectedShapeIds].some((id) => !isPicture(drawings.find((s) => s.id === id)));
    styleGroup.hidden = !show;
  }

  document.querySelectorAll('.map-tool-btn[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.tool === 'ruler' && currentTool === 'ruler') { closeMeasure(); return; }
      document.querySelectorAll('.map-tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentTool = btn.dataset.tool;
      stopPlacingCharacter();
      deselectPin();
      deselectShape();
      canvas.classList.toggle('tool-eraser', currentTool === 'eraser');
      pinLayer.classList.toggle('draw-mode', SHAPE_TOOLS.includes(currentTool) || currentTool === 'ruler' || isFogTool(currentTool));
      if (measurePicker) measurePicker.hidden = currentTool !== 'ruler';
      if (currentTool !== 'ruler' && ruler) clearOwnMeasure();
      if (fogOptions) fogOptions.hidden = !isFogTool(currentTool);
      canvas.classList.toggle('tool-fog', isFogTool(currentTool));
      if (fog && isFogTool(currentTool)) fog.setMode(currentTool === 'fog-erase' ? 'erase' : 'paint');
      if (fog && !isFogTool(currentTool)) fog.showRing(false);
      angleDrawState = null;
      previewShape = null;
      if (['line', 'rect', 'oval'].includes(currentTool)) {
        showModifierHintIfNeeded();
      } else {
        hideModifierHint();
      }
      // If the chosen tool lives inside a flyout, mirror its icon onto the
      // flyout's own trigger button so the toolbar shows what's active.
      const flyout = btn.closest('.tool-flyout');
      document.querySelectorAll('.tool-flyout').forEach((f) => f.classList.remove('open'));
      document.querySelectorAll('.flyout-trigger').forEach((t) => t.classList.remove('active'));
      if (flyout) {
        const trigger = flyout.querySelector('.flyout-trigger');
        trigger.classList.add('active');
        trigger.innerHTML = btn.innerHTML;
      }
      updateStylePanelVisibility();
    });
  });

  function closeMeasure() { document.querySelector('.map-tool-btn[data-tool="select"]').click(); }
  const measureClose = document.getElementById('measure-close');
  if (measureClose) measureClose.addEventListener('click', closeMeasure);

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
    const tool = { v: 'select', e: 'eraser' }[e.key.toLowerCase()];
    if (!tool) return;
    const toolBtn = document.querySelector(`.map-tool-btn[data-tool="${tool}"]`);
    if (toolBtn) {
      e.preventDefault();
      toolBtn.click();
    }
  });

  // Flyout open/close: hover already reveals it via CSS, but click support
  // keeps it open for touch/trackpad users and while picking a tool.
  document.querySelectorAll('[data-flyout-trigger]').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const flyout = trigger.closest('.tool-flyout');
      const isOpen = flyout.classList.contains('open');
      document.querySelectorAll('.tool-flyout').forEach((f) => f.classList.remove('open'));
      if (!isOpen) flyout.classList.add('open');
    });
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('.tool-flyout')) return;
    document.querySelectorAll('.tool-flyout').forEach((f) => f.classList.remove('open'));
  });

  // ---- Add image: a picture is added to the canvas, beside the map ----
  const MAP_IMAGE_MAX_SIDE = 1600, MAP_IMAGE_SEND_LIMIT = 3 * 1024 * 1024;     // the server keeps 1600 px; Vercel takes ~4.5 MB a request
  async function fitForUpload(file) {
    if (file.type === 'image/gif' || (file.size <= MAP_IMAGE_SEND_LIMIT && !/^image\/(png|jpeg|webp)$/.test(file.type))) return file;
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch (e) { return file; }
    const scale = Math.min(1, MAP_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= MAP_IMAGE_SEND_LIMIT) { bitmap.close && bitmap.close(); return file; }
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bitmap.width * scale));
    c.height = Math.max(1, Math.round(bitmap.height * scale));
    c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
    bitmap.close && bitmap.close();
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/webp', 0.9));
    return blob || file;
  }

  const addImageBtn = document.getElementById('map-add-image-btn');
  const addImageInput = document.getElementById('map-image-input');
  if (addImageBtn && addImageInput) {
    if (readOnly()) addImageBtn.hidden = true;
    addImageBtn.addEventListener('click', () => { if (!readOnly()) addImageInput.click(); });
    addImageInput.addEventListener('change', async () => {
      const file = addImageInput.files && addImageInput.files[0];
      addImageInput.value = '';
      if (!file) return;
      addImageBtn.disabled = true;
      try {
        const body = new FormData();
        body.append('image', await fitForUpload(file), file.name);
        const res = await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/images`, { method: 'POST', body });
        const shape = await res.json();                       // the server puts it beside what is already on the canvas
        drawings.push(shape);
        redraw();
        fitView();                                            // so the new picture is on screen
        const selectBtn = document.querySelector('.map-tool-btn[data-tool="select"]');
        if (selectBtn) selectBtn.click();
        selectShape(shape.id);
      } catch (err) {
        /* mapWrite already told the person why */
      } finally {
        addImageBtn.disabled = false;
      }
    });
  }

  function getColor() { return document.getElementById('map-color-input').value; }
  function getFillOpacity() { return parseInt(document.getElementById('fill-opacity').value, 10) / 100; }

  document.getElementById('clear-drawings-btn').addEventListener('click', async () => {
    if (!drawings.length) return;
    const ok = await askDelete(drawings.some(isPicture)
      ? 'Clear all drawings and pictures on this map? Pictures cannot be brought back.' : 'Clear all drawings on this map?');
    if (!ok) return;
    const snapshot = drawings.filter((d) => !isPicture(d)).map((d) => ({ ...d }));
    await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings/clear`, { method: 'POST' });
    drawings = [];
    deselectShape();
    redraw();
    pushCommand({
      label: 'clear-drawings',
      undo: async () => {
        const restored = [];
        for (const s of snapshot) {
          const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(serializeShapeForCreate(s)),
          });
          const json = await res.json();
          restored.push({ ...s, id: json.id });
        }
        drawings = drawings.concat(restored);
        snapshot.splice(0, snapshot.length, ...restored);
        redraw();
      },
      redo: async () => {                                  // only what Undo brought back, never a picture added since
        for (const s of snapshot) await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/drawings/${s.id}/delete`, { method: 'POST' });
        const gone = new Set(snapshot.map((s) => s.id));
        drawings = drawings.filter((d) => !gone.has(d.id));
        deselectShape();
        redraw();
      },
    });
  });

  const linkBattleCheckbox = document.getElementById('link-battle-checkbox');
  if (linkBattleCheckbox) {
    linkBattleCheckbox.addEventListener('change', async (e) => {
      linkedToBattle = e.target.checked;
      await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/settings`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linked_to_battle: linkedToBattle }),
      });
      await loadPins();
      setupPolling();
    });
  }

  const lockMapCheckbox = document.getElementById('lock-map-checkbox');
  if (lockMapCheckbox) {
    lockMapCheckbox.addEventListener('change', async (e) => {
      lockedForPlayers = e.target.checked;
      await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/settings`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locked_for_players: lockedForPlayers }),
      });
    });
  }

  // Live refresh is ONE visibility-aware poller (state + drawings + pins in a single
  // request). Callers that used to restart the pin timer now just ask for a refresh.
  function setupPolling() {
    if (syncPoll) syncPoll.poke();
  }

  function applyMapLockVisuals() {
    contentArea.classList.toggle('map-readonly', readOnly());
    if (lockedBanner) lockedBanner.hidden = !lockedForPlayers;
  }

  // Every open map tab refreshes through ONE request to /sync (grid/lock state, drawings and,
  // while linked to the battle, pins) so grid settings, the lock, the battle-link toggle,
  // shapes and pins all take effect live. It runs through the shared OakenPoll scheduler:
  // paused while the tab is hidden, slower while nothing changes, instant on activity.
  // Skipped while this tab's own grid-settings dialog is open so it can't clobber an
  // in-progress edit, and shapes/pins are left alone mid-drag or mid-draw.
  // Server data is compared with what is ON SCREEN, so a local edit that never reached
  // the server is still corrected (the client edits optimistically and relies on this).
  function applyMapState(s) {
    let gridChanged = false;
    if (fog) fog.onState(s);

    const nowLocked = !!s.locked_for_players;
    if (nowLocked !== lockedForPlayers) {
      lockedForPlayers = nowLocked;
      applyMapLockVisuals();
      if (lockMapCheckbox) lockMapCheckbox.checked = lockedForPlayers;
    }

    const nowLinked = !!s.linked_to_battle;
    if (nowLinked !== linkedToBattle) {
      linkedToBattle = nowLinked;
      if (linkBattleCheckbox) linkBattleCheckbox.checked = linkedToBattle;
    }

    if (s.grid_size !== gridSize) { gridSize = s.grid_size; gridChanged = true; }
    if (s.grid_color !== gridColor) { gridColor = s.grid_color; gridChanged = true; }
    if (!!s.grid_visible !== gridVisible) { gridVisible = !!s.grid_visible; gridChanged = true; }
    if (s.grid_offset_x !== gridOffsetX) { gridOffsetX = s.grid_offset_x; gridChanged = true; }
    if (s.grid_offset_y !== gridOffsetY) { gridOffsetY = s.grid_offset_y; gridChanged = true; }
    if (!!s.snap_to_grid !== snapToGrid) { snapToGrid = !!s.snap_to_grid; }
    if (s.feet_per_square && s.feet_per_square !== feetPerSquare) { feetPerSquare = s.feet_per_square; gridChanged = true; }
    if (gridChanged) { renderPins(); redraw(); }
  }

  let lastSyncSig = '';
  syncPoll = OakenPoll.every(async () => {
    if (!setupOverlay.hidden) return 'skip';
    const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/sync`);
    if (!res.ok) return false;
    const d = await res.json();
    const sig = JSON.stringify(d);
    const serverChanged = sig !== lastSyncSig;
    lastSyncSig = sig;

    applyMapState(d.state);
    applyServerMeasures(d.measures);

    if (!(activeDrag || previewShape || picStroke) && JSON.stringify(d.drawings) !== JSON.stringify(drawings)) {
      drawings = d.drawings;
      if (live) live.savedStateArrived();
      redraw();
      markFoggedPins();
    }
    const draggingPin = activeDrag && (activeDrag.type === 'move-pin' || activeDrag.type === 'resize-pin' || activeDrag.type === 'rotate-pin');
    if (d.pins && !draggingPin && JSON.stringify(d.pins) !== JSON.stringify(pins)) {
      pins = d.pins;
      renderPins();
    }
    return serverChanged;
  }, { base: 3000, max: 12000 });

  // Real-time: a ping from the server means "something changed" -> refresh right now.  Polling above stays as the safety net.
  // Right-click and hold: your cursor becomes a small dot that everyone on the map sees live (map-pointer.js; sent over the live channel, never saved).
  const pointerUi = window.MapPointer ? window.MapPointer.create({
    stage: stageWrap, inner: stageInner,
    natural: () => ({ w: naturalWidth, h: naturalHeight }),
    bounds: worldBounds,                                  // a dot can go anywhere on the canvas, pictures included
    toNatural: (cx, cy) => getNaturalPos(cx, cy),
    send: (m) => { if (live) live.pointer(m); },
    myId: () => window.USER_ID,
  }) : null;

  if (window.OAKEN_REALTIME && window.OakenRealtime) {
    if (window.MapLive) {
      live = window.MapLive.create({
        mapId, fog, userId: window.USER_ID,
        pins: () => pins, drawings: () => drawings,
        attachedShapes: (pinId) => drawings.filter((d) => d.attached_pin_id === pinId && !d.dm_only),
        pinEl: (id) => pinLayer.querySelector(`[data-pin-id="${Number(id)}"]`),
        stylePin: (id, el, p) => {
          applyPinStyle(p, el);
          el.dataset.x = p.x; el.dataset.y = p.y;
          if (fog && !window.IS_DM) el.classList.toggle('pin-in-fog', fog.pointFogged(p.x, p.y));
        },
        restorePin: () => renderPins(),
        draggingPin: (id) => !!(activeDrag && activeDrag.pin && activeDrag.pin.id === id),
        draggingShape: (id) => !!(activeDrag && ((activeDrag.d && activeDrag.d.id === id) || (activeDrag.ids && activeDrag.ids.includes(id)))),
        safeColor, finalizePenShape,
        measure: (msg) => {
          if (msg.end === 2) { remoteMeasures.delete(String(msg.w)); drawRuler(); return; }
          if (!msg.a || !msg.b) return;
          setRemoteMeasure(msg.w, msg.kind, msg.a, msg.b, msg.end ? MEASURE_HOLD_MS : 5000, '', true);
        },
        redraw: () => redraw(),
        pointer: (from, m) => { if (pointerUi) pointerUi.receive(from, m); },
      });
    }
    const conn = OakenRealtime.connect(window.OAKEN_REALTIME, (p) => { if (p.s !== 'dice') syncPoll.poke(); }, live ? (m) => live.receive(m) : null);
    if (live) live.attach(conn);
  }

  // What this person is moving or drawing is sent to everyone else as it happens (see map-live.js).  These two
  // listeners only OBSERVE the gesture handlers above/below -- they never change what a gesture does.
  window.addEventListener('mousemove', () => {
    if (!live) return;
    if (activeDrag) live.dragMoved(activeDrag);
    else if (drawState && previewShape && !newObjectsHidden) live.draftMoved(previewShape, drawState.tool, drawState.points);
    else if (angleDrawState && previewShape && !newObjectsHidden) live.draftMoved(previewShape, 'angle');
  });
  window.addEventListener('mouseup', () => {                    // capture phase: runs before the handler that finishes the gesture
    if (!live) return;
    if (activeDrag) live.dragEnded(activeDrag);
    if (live.drafting()) live.draftEnded();
  }, true);

  // ---------------------------------------------------------------------
  // Shape geometry helpers for the draw tools (shift = from-center, alt = 1:1 lock)
  // ---------------------------------------------------------------------
  function computeBoxGeometry(start, current, shiftKey, altKey) {
    let w = current.x - start.x;
    let h = current.y - start.y;
    if (altKey) {
      const mag = Math.max(Math.abs(w), Math.abs(h));
      w = (w < 0 ? -1 : 1) * mag;
      h = (h < 0 ? -1 : 1) * mag;
    }
    if (shiftKey) {
      const width = Math.abs(w) * 2;
      const height = Math.abs(h) * 2;
      return { cx: start.x, cy: start.y, w: width, h: height };
    }
    const x = Math.min(start.x, start.x + w), y = Math.min(start.y, start.y + h);
    const ww = Math.abs(w), hh = Math.abs(h);
    return { cx: x + ww / 2, cy: y + hh / 2, w: ww, h: hh };
  }

  function computeLineGeometry(start, current, shiftKey, altKey) {
    let x2 = current.x, y2 = current.y;
    if (altKey) {
      const dx = x2 - start.x, dy = y2 - start.y;
      const dist = Math.hypot(dx, dy);
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      x2 = start.x + Math.cos(angle) * dist;
      y2 = start.y + Math.sin(angle) * dist;
    }
    let x1 = start.x, y1 = start.y;
    if (shiftKey) {
      x1 = start.x - (x2 - start.x);
      y1 = start.y - (y2 - start.y);
    }
    const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
    const w = Math.max(1e-3, maxX - minX), h = Math.max(1e-3, maxY - minY);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    return { cx, cy, w, h, data: { x1n: (x1 - cx) / w, y1n: (y1 - cy) / h, x2n: (x2 - cx) / w, y2n: (y2 - cy) / h } };
  }

  function finalizePenShape(points) {
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const w = Math.max(1e-3, maxX - minX), h = Math.max(1e-3, maxY - minY);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const norm = points.map(([x, y]) => [(x - cx) / w, (y - cy) / h]);
    return { cx, cy, w, h, data: { points: norm } };
  }

  // ---------------------------------------------------------------------
  // Canvas interactions
  // ---------------------------------------------------------------------
  window.addEventListener('mouseup', () => {                                                        // a ruler stays up until the next drag, Esc or another tool; a template fades by itself
    if (!(ruler && ruler.dragging)) return;
    ruler.dragging = false;
    if (ruler.kind !== 'ruler') { ruler.until = Date.now() + MEASURE_HOLD_MS; keepMeasuresFading(); }
    shareMeasureDone();
  });
  if (measurePicker) {
    measurePicker.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-measure-kind]');
      if (!btn) return;
      rulerKind = btn.dataset.measureKind;
      measurePicker.querySelectorAll('[data-measure-kind]').forEach((b) => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
      if (ruler) clearOwnMeasure();
    });
  }
  if (measureShareBox) {
    measureShareBox.addEventListener('change', () => {
      try { localStorage.setItem('oaken-map-share-measure', measureShareBox.checked ? '1' : '0'); } catch (e) { /* storage is optional */ }
      if (!measureShareBox.checked) {                                                                // switching sharing off takes your line off everyone else's screen
        const mine = ruler; ruler = null;
        fetch(`${measureApi}/clear`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
        if (live) live.measure({ end: 2 });
        ruler = mine; redraw();
      }
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ruler && !e.target.closest('input, textarea, select')) clearOwnMeasure();
  });
  let drawState = null;   // creating a brand-new shape, or moving the grid
  let angleDrawState = null; // {vertex} while placing an angle/cone shape (click, then click again)

  canvas.addEventListener('mousedown', (e) => {
    if (currentTool === 'ruler') {                       // measuring changes nothing, so it works on a locked map too
      if (e.button !== 0) return;
      const p = eventPos(e);
      if (ruler) clearOwnMeasure();
      ruler = { kind: rulerKind, a: p, b: p, dragging: true };
      shareMeasureMoving();
      redraw();
      return;
    }
    if (readOnly()) return;
    if (isFogTool(currentTool)) {
      if (fog && window.IS_DM && e.button === 0) {
        const at = eventPos(e);
        picStroke = { before: new Map(), last: null };
        // a stroke that starts on a picture leaves the map underneath it alone
        if (!drawings.some((d) => isPicture(d) && window.MapPictureFog.contains(d, at.x, at.y))) fog.begin(e);
        picDab(at);
      }
      return;
    }
    const pos = eventPos(e);

    if (currentTool === 'select') {
      // Clicking the hover-unlock icon on a locked shape takes priority.
      if (hoveredLockedShapeId != null) {
        const locked = drawings.find((s) => s.id === hoveredLockedShapeId);
        if (locked && Math.hypot(pos.x - locked.cx, pos.y - locked.cy) < lockIconRadius()) {
          unlockShape(locked);
          hoveredLockedShapeId = null;
          return;
        }
      }
      if (selectedShapeId != null && shapeHandleMode === 'resize') {
        const d = drawings.find((s) => s.id === selectedShapeId);
        if (d) {
          const corner = hitTestResizeHandle(d, pos);
          if (corner != null) {
            const before = { cx: d.cx, cy: d.cy, w: d.w, h: d.h, rotation: d.rotation };
            if (d.kind === 'angle') {
              // The vertex must stay put — just scale the reach (radius)
              // by distance from it, rather than the generic opposite-
              // corner anchor math, which assumes a center-based box.
              const startDist = Math.max(1, Math.hypot(pos.x - d.cx, pos.y - d.cy));
              activeDrag = { type: 'resize-angle-radius', d, startDist, startW: d.w, before };
              return;
            }
            const corners = getShapeCorners(d);
            const anchor = corners[(corner + 2) % 4];
            const axes = unitAxes(d.rotation);
            activeDrag = { type: 'resize-shape', d, anchor, axes, before };
            return;
          }
        }
      }
      if (selectedShapeId != null && shapeHandleMode === 'rotate') {
        const d = drawings.find((s) => s.id === selectedShapeId);
        if (d && hitTestRotateHandle(d, pos)) {
          const before = { cx: d.cx, cy: d.cy, w: d.w, h: d.h, rotation: d.rotation };
          const startAngle = Math.atan2(pos.y - d.cy, pos.x - d.cx) * (180 / Math.PI);
          activeDrag = { type: 'rotate-shape', d, before, startAngle, startRotation: d.rotation || 0 };
          return;
        }
      }
      if (selectedShapeId != null && shapeHandleMode === 'angle-adjust') {
        const d = drawings.find((s) => s.id === selectedShapeId);
        if (d && d.kind === 'angle') {
          const handles = getAngleHandlePositions(d);
          const hs = Math.max(14, naturalWidth / 80);
          const hitIdx = handles.findIndex((p) => Math.hypot(pos.x - p.x, pos.y - p.y) < hs);
          if (hitIdx !== -1) {
            const before = { data: { ...d.data } };
            activeDrag = { type: 'adjust-angle-sweep', d, before };
            return;
          }
        }
      }
      const multiKey = e.ctrlKey || e.metaKey;
      for (const cand of topFirst()) {
        if (cand.locked) continue;
        if (hitTestShape(cand, pos)) {
          if (multiKey) {
            toggleShapeSelection(cand.id);
          } else if (!selectedShapeIds.has(cand.id)) {
            selectShape(cand.id);
          }
          beginGroupMoveDrag(pos);
          return;
        }
      }
      if (!multiKey) deselectShape();
      return;
    }

    if (currentTool === 'eraser') {
      for (const cand of topFirst()) {
        if (cand.locked) continue;
        if (hitTestShape(cand, pos)) { deleteShape(cand); return; }
      }
      return;
    }

    if (currentTool === 'place-character') {
      if (placingChar && e.button === 0) placeCharacter(pos);
      return;
    }
    if (currentTool.startsWith('prop-')) {
      const iconKey = currentTool.replace('prop-', '');
      placeProp(pos, iconKey);
      return;
    }
    if (currentTool === 'angle') {
      if (!angleDrawState) {
        angleDrawState = { vertex: pos };
      } else {
        const vertex = angleDrawState.vertex;
        angleDrawState = null;
        previewShape = null;
        const dist = Math.max(20, Math.hypot(pos.x - vertex.x, pos.y - vertex.y));
        const rotation = Math.atan2(pos.y - vertex.y, pos.x - vertex.x) * (180 / Math.PI);
        finalizeNewShape({
          kind: 'angle', cx: vertex.x, cy: vertex.y, w: dist, h: dist, rotation,
          data: { sweepDeg: 60 }, color: getColor(), fill: true, fill_opacity: getFillOpacity(),
        });
      }
      return;
    }
    if (['line', 'rect', 'oval'].includes(currentTool)) {
      drawState = { tool: currentTool, start: pos };
    } else if (currentTool === 'pen') {
      drawState = { tool: 'pen', points: [[pos.x, pos.y]] };
    }
  });

  function beginGroupMoveDrag(pos) {
    const ids = [...selectedShapeIds];
    const starts = new Map();
    ids.forEach((id) => {
      const d = drawings.find((s) => s.id === id);
      if (d) starts.set(id, { cx: d.cx, cy: d.cy });
    });
    activeDrag = { type: 'group-move-shapes', ids, starts, startPos: pos, moved: false };
  }

  canvas.addEventListener('mousemove', (e) => {
    if (currentTool === 'ruler') {
      if (ruler && ruler.dragging) { ruler.b = eventPos(e); shareMeasureMoving(); redraw(); }
      return;
    }
    if (isFogTool(currentTool)) { if (fog && window.IS_DM) { fog.move(e); if (picStroke) picDab(eventPos(e)); } return; }
    // Hover detection for the "click to unlock" icon (select tool only).
    if (currentTool === 'select' && !drawState && !activeDrag) {
      const pos = eventPos(e);
      let hit = null;
      for (let i = drawings.length - 1; i >= 0; i--) {
        if (drawings[i].locked && hitTestShape(drawings[i], pos)) { hit = drawings[i].id; break; }
      }
      if (hit !== hoveredLockedShapeId) { hoveredLockedShapeId = hit; redraw(); }
    }

    if (currentTool === 'angle' && angleDrawState) {
      const pos = eventPos(e);
      const vertex = angleDrawState.vertex;
      const dist = Math.max(20, Math.hypot(pos.x - vertex.x, pos.y - vertex.y));
      const rotation = Math.atan2(pos.y - vertex.y, pos.x - vertex.x) * (180 / Math.PI);
      previewShape = {
        kind: 'angle', cx: vertex.x, cy: vertex.y, w: dist, h: dist, rotation,
        data: { sweepDeg: 60 }, color: getColor(), fill: true, fill_opacity: getFillOpacity(),
      };
      redraw();
      return;
    }

    if (!drawState) return;
    const pos = eventPos(e);

    if (drawState.tool === 'pen') {
      const pts = drawState.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(pos.x - last[0], pos.y - last[1]) > 2) pts.push([pos.x, pos.y]);
      if (pts.length > 1) {
        const g = finalizePenShape(pts);
        previewShape = { kind: 'pen', cx: g.cx, cy: g.cy, w: g.w, h: g.h, rotation: 0, data: g.data, color: getColor(), fill: false, fill_opacity: 1 };
      }
      redraw();
      return;
    }
    if (drawState.tool === 'line') {
      const g = computeLineGeometry(drawState.start, pos, e.shiftKey, e.altKey);
      previewShape = { kind: 'line', cx: g.cx, cy: g.cy, w: g.w, h: g.h, rotation: 0, data: g.data, color: getColor(), fill: false, fill_opacity: 1 };
      redraw();
    } else if (drawState.tool === 'rect' || drawState.tool === 'oval') {
      const g = computeBoxGeometry(drawState.start, pos, e.shiftKey, e.altKey);
      previewShape = { kind: drawState.tool, cx: g.cx, cy: g.cy, w: g.w, h: g.h, rotation: 0, data: {}, color: getColor(), fill: true, fill_opacity: getFillOpacity() };
      redraw();
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!activeDrag) return;

    if (activeDrag.type === 'group-move-shapes') {
      const pos = eventPos(e);
      const dx = pos.x - activeDrag.startPos.x, dy = pos.y - activeDrag.startPos.y;
      if (Math.hypot(dx, dy) > 1) activeDrag.moved = true;
      activeDrag.ids.forEach((id) => {
        const d = drawings.find((s) => s.id === id);
        const start = activeDrag.starts.get(id);
        if (d && start) { d.cx = start.cx + dx; d.cy = start.cy + dy; }
      });
      if (activeDrag.ids.length === 1) {
        const d = drawings.find((s) => s.id === activeDrag.ids[0]);
        if (isPicture(d)) { snapPictureCorner(d); limitImage(d); }
      }
      redraw();
      if (selectedShapeId != null) positionShapeBubble();
      return;
    }
    if (activeDrag.type === 'resize-shape-uniform') {
      const pos = eventPos(e);
      const d = activeDrag.d;
      const dist = Math.max(1, Math.hypot(pos.x - d.cx, pos.y - d.cy));
      const ratio = dist / activeDrag.startDist;
      d.w = Math.max(6, activeDrag.startW * ratio);
      d.h = Math.max(6, activeDrag.startH * ratio);
      if (isPicture(d)) limitImage(d);
      redraw();
      positionShapeBubble();
      return;
    }
    if (activeDrag.type === 'resize-angle-radius') {
      const pos = eventPos(e);
      const d = activeDrag.d;
      const dist = Math.max(1, Math.hypot(pos.x - d.cx, pos.y - d.cy));
      const ratio = dist / activeDrag.startDist;
      d.w = Math.max(20, activeDrag.startW * ratio);
      d.h = d.w;
      redraw();
      positionShapeBubble();
      return;
    }
    if (activeDrag.type === 'resize-shape') {
      const pos = eventPos(e);
      const d = activeDrag.d;
      const axes = activeDrag.axes;
      let target = pos;
      if (isPicture(d) && Math.abs(((d.rotation || 0) % 360)) < 0.01) target = snapToGridLines(pos);   // an upright picture's corner meets the grid
      const vec = { x: target.x - activeDrag.anchor.x, y: target.y - activeDrag.anchor.y };
      let du = vec.x * axes.u.x + vec.y * axes.u.y;
      let dv = vec.x * axes.v.x + vec.y * axes.v.y;
      if (isPicture(d)) {
        // A picture keeps its proportions: the corner follows whichever side moved further.
        const b = activeDrag.before;
        const s = Math.max(Math.abs(du) / Math.max(1, b.w), Math.abs(dv) / Math.max(1, b.h));
        du = (du < 0 ? -1 : 1) * s * b.w;
        dv = (dv < 0 ? -1 : 1) * s * b.h;
      } else if (e.altKey) {
        // Lock to a 1:1 aspect ratio, using whichever axis moved further.
        const mag = Math.max(Math.abs(du), Math.abs(dv));
        du = (du < 0 ? -1 : 1) * mag;
        dv = (dv < 0 ? -1 : 1) * mag;
      }
      if (e.shiftKey) {
        // Resize symmetrically from the shape's original center instead of
        // from the opposite corner.
        d.w = Math.max(6, Math.abs(du) * 2);
        d.h = Math.max(6, Math.abs(dv) * 2);
        d.cx = activeDrag.before.cx;
        d.cy = activeDrag.before.cy;
      } else {
        // Reconstruct the (possibly alt-adjusted) dragged-corner position so
        // the center is derived from the same du/dv used for w/h, not the
        // raw mouse position.
        const effX = activeDrag.anchor.x + axes.u.x * du + axes.v.x * dv;
        const effY = activeDrag.anchor.y + axes.u.y * du + axes.v.y * dv;
        d.w = Math.max(6, Math.abs(du));
        d.h = Math.max(6, Math.abs(dv));
        d.cx = (activeDrag.anchor.x + effX) / 2;
        d.cy = (activeDrag.anchor.y + effY) / 2;
      }
      if (isPicture(d)) limitImage(d);
      redraw();
      positionShapeBubble();
      return;
    }
    if (activeDrag.type === 'rotate-shape') {
      const pos = eventPos(e);
      const d = activeDrag.d;
      const angleNow = Math.atan2(pos.y - d.cy, pos.x - d.cx) * (180 / Math.PI);
      d.rotation = activeDrag.startRotation + (angleNow - activeDrag.startAngle);
      if (isPicture(d)) limitImage(d);
      redraw();
      positionShapeBubble();
      return;
    }
    if (activeDrag.type === 'adjust-angle-sweep') {
      const pos = eventPos(e);
      const d = activeDrag.d;
      const local = naturalToLocalOffset(d, pos.x, pos.y);
      const angle = Math.atan2(local.y, local.x) * (180 / Math.PI);
      const newSweep = Math.max(5, Math.min(170, Math.abs(angle) * 2));
      d.data = { ...d.data, sweepDeg: newSweep };
      redraw();
      positionShapeBubble();
      return;
    }
    if (activeDrag.type === 'move-pin') {
      const pos = eventPos(e);
      const pin = pins.find((p) => p.id === activeDrag.pin.id);
      if (!pin) return;
      const dx = pos.x - activeDrag.startPos.x, dy = pos.y - activeDrag.startPos.y;
      if (!activeDrag.moved && Math.hypot(dx, dy) <= 3) return;
      activeDrag.moved = true;
      activeDrag.el.classList.remove('is-settling');
      activeDrag.el.classList.add('is-drag');
      pin.x = activeDrag.startX + dx;
      pin.y = activeDrag.startY + dy;
      applyPinStyle(pin, activeDrag.el);
      if (selectedPinId === pin.id) positionPinBubble(pin.id);
      shiftAttached(pin.id, pin.x - activeDrag.lastX, pin.y - activeDrag.lastY);          // attached shapes travel with the token
      activeDrag.lastX = pin.x; activeDrag.lastY = pin.y;
      return;
    }
    if (activeDrag.type === 'resize-pin') {
      const dist = Math.max(1, Math.hypot(e.clientX - activeDrag.centerClientX, e.clientY - activeDrag.centerClientY));
      let newScale = activeDrag.startScale * (dist / activeDrag.startDist);
      newScale = Math.max(0.3, Math.min(5, newScale));
      const pin = pins.find((p) => p.id === activeDrag.pin.id);
      if (!pin) return;
      pin.scale = newScale;
      applyPinStyle(pin, activeDrag.el);
      positionPinBubble(pin.id);
      return;
    }
    if (activeDrag.type === 'rotate-pin') {
      const angleNow = Math.atan2(e.clientY - activeDrag.centerClientY, e.clientX - activeDrag.centerClientX) * (180 / Math.PI);
      const pin = pins.find((p) => p.id === activeDrag.pin.id);
      if (!pin) return;
      pin.rotation = activeDrag.startRotation + (angleNow - activeDrag.startAngle);
      applyPinStyle(pin, activeDrag.el);
      positionPinBubble(pin.id);
      return;
    }
  });

  window.addEventListener('mouseup', async (e) => {
    if (picStroke) { endPictureStroke(); if (fog) fog.end(); return; }
    if (fog && fog.isPainting()) { fog.end(); return; }
    if (activeDrag) {
      const drag = activeDrag;
      activeDrag = null;

      if (drag.type === 'group-move-shapes') {
        if (drag.moved) {
          const commands = [];
          for (const id of drag.ids) {
            const d = drawings.find((s) => s.id === id);
            const start = drag.starts.get(id);
            if (!d || !start) continue;
            const before = { cx: start.cx, cy: start.cy, w: d.w, h: d.h, rotation: d.rotation };
            const after = { cx: d.cx, cy: d.cy, w: d.w, h: d.h, rotation: d.rotation };
            commands.push({ d, before, after });
            await persistShapeFields(d, after);
          }
          pushCommand({
            label: 'group-move-shapes',
            undo: async () => { for (const c of commands) { Object.assign(c.d, c.before); await persistShapeFields(c.d, c.before); } redraw(); positionShapeBubble(); },
            redo: async () => { for (const c of commands) { Object.assign(c.d, c.after); await persistShapeFields(c.d, c.after); } redraw(); positionShapeBubble(); },
          });
        }
        return;
      }
      if (drag.type === 'resize-shape' || drag.type === 'rotate-shape' || drag.type === 'resize-shape-uniform' || drag.type === 'resize-angle-radius') {
        const d = drag.d;
        const after = { cx: d.cx, cy: d.cy, w: d.w, h: d.h, rotation: d.rotation };
        pushCommand(makeShapeTransformCommand(d, drag.before, after));
        await persistShapeFields(d, after);
        return;
      }
      if (drag.type === 'adjust-angle-sweep') {
        const d = drag.d;
        const before = drag.before;
        const after = { data: { ...d.data } };
        pushCommand({
          label: 'adjust-angle-sweep',
          undo: async () => { d.data = { ...before.data }; await persistShapeFields(d, before); redraw(); positionShapeBubble(); },
          redo: async () => { d.data = { ...after.data }; await persistShapeFields(d, after); redraw(); positionShapeBubble(); },
        });
        await persistShapeFields(d, after);
        return;
      }
      if (drag.type === 'move-pin') {
        const pin = pins.find((p) => p.id === drag.pin.id);
        const wasClick = !drag.moved;
        drag.el.classList.remove('is-drag');
        if (pin && drag.moved) {
          drag.el.classList.add('is-settling');
          setTimeout(() => drag.el.classList.remove('is-settling'), 220);
          const snapped = snapPointToGridCenter(pin.x, pin.y);
          pin.x = snapped.x; pin.y = snapped.y;
          applyPinStyle(pin, drag.el);
          if (selectedPinId === pin.id) positionPinBubble(pin.id);
          shiftAttached(pin.id, pin.x - drag.lastX, pin.y - drag.lastY);
          const before = { x: drag.startX, y: drag.startY };
          const after = { x: pin.x, y: pin.y };
          pushCommand(makePinTransformCommand(pin, before, after));
          await persistPinFields(pin, after);
        }
        if (wasClick) selectPin(drag.pin.id);
        return;
      }
      if (drag.type === 'resize-pin') {
        const pin = pins.find((p) => p.id === drag.pin.id);
        if (pin) {
          const before = { scale: drag.startScale };
          const after = { scale: pin.scale };
          pushCommand(makePinTransformCommand(pin, before, after));
          await persistPinFields(pin, after);
        }
        return;
      }
      if (drag.type === 'rotate-pin') {
        const pin = pins.find((p) => p.id === drag.pin.id);
        if (pin) {
          const before = { rotation: drag.startRotation };
          const after = { rotation: pin.rotation };
          pushCommand(makePinTransformCommand(pin, before, after));
          await persistPinFields(pin, after);
        }
        return;
      }
      return;
    }

    if (!drawState) return;
    const state = drawState;
    drawState = null;

    if (!previewShape) return;
    const shapeToSave = previewShape;
    previewShape = null;
    redraw();
    await finalizeNewShape(shapeToSave);
  });

  // ---------------------------------------------------------------------
  // DM "Characters" tool: pick someone from the roster, then click the map to drop them. Works whether or not the
  // map is linked to the battle (when linked, the server adds them to the battle too).
  // ---------------------------------------------------------------------
  const rosterEl = document.getElementById('map-roster-data');
  const ROSTER = rosterEl ? JSON.parse(rosterEl.textContent || '[]') : [];
  const rosterList = document.getElementById('roster-list');
  const rosterSearch = document.getElementById('roster-search');
  const placeHint = document.getElementById('place-hint');
  const placeHintName = document.getElementById('place-hint-name');
  const charactersTrigger = document.getElementById('characters-trigger');
  let placingChar = null;

  function renderRoster() {
    if (!rosterList) return;
    const needle = (rosterSearch.value || '').trim().toLowerCase();
    const onMap = {};
    pins.forEach((p) => { if (p.pin_type === 'character') onMap[p.character_id] = (onMap[p.character_id] || 0) + 1; });
    const shown = ROSTER.filter((c) => !needle || c.name.toLowerCase().includes(needle));
    if (!ROSTER.length) { rosterList.innerHTML = '<p class="roster-empty">No characters yet. Create one first.</p>'; return; }
    if (!shown.length) { rosterList.innerHTML = '<p class="roster-empty">No character matches that name.</p>'; return; }
    rosterList.innerHTML = shown.map((c) => `
      <button type="button" draggable="true" class="roster-item${placingChar && placingChar.id === c.id ? ' is-picked' : ''}" data-roster-id="${Number(c.id)}">
        <span class="roster-avatar" data-bc="${safeColor(c.group_color, 'var(--hairline-strong)')}">${c.avatar_path ? `<img src="/uploads/${escapeHtml(c.avatar_path)}" alt="">` : USER_FALLBACK_ICON}</span>
        <span class="roster-name">${classIconHtml(c.class_key)}${escapeHtml(c.name)}</span>
        <span class="roster-meta">${c.is_npc ? '<span class="roster-tag">NPC</span>' : ''}${onMap[c.id] ? `<span class="roster-count" title="Already on this map">&times;${onMap[c.id]}</span>` : ''}</span>
      </button>`).join('');
  }

  function updatePlaceHint() {
    if (!placeHint) return;
    placeHint.hidden = !placingChar;
    if (COARSE && placeHint.dataset.touchText !== '1') { placeHint.innerHTML = PLACE_HINT_HTML; placeHint.dataset.touchText = '1'; }
    const nameEl = document.getElementById('place-hint-name');
    if (placingChar && nameEl) nameEl.textContent = placingChar.name;
    canvas.classList.toggle('tool-place', !!placingChar);
    renderRoster();
  }
  let placeFlashTimer = null;
  function flashPlaceHint(message) {                           // a short-lived message in the same hint pill
    if (!placeHint) return;
    placeHint.textContent = message;
    placeHint.hidden = false;
    clearTimeout(placeFlashTimer);
    placeFlashTimer = setTimeout(() => {
      placeHint.innerHTML = PLACE_HINT_HTML;
      updatePlaceHint();
    }, 3500);
  }
  function stopPlacingCharacter() {
    if (!placingChar) return;
    placingChar = null;
    updatePlaceHint();
  }
  function startPlacingCharacter(character) {
    placingChar = character;
    document.querySelectorAll('.map-tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
    currentTool = 'place-character';
    deselectPin(); deselectShape();
    canvas.classList.remove('tool-eraser', 'tool-fog');
    pinLayer.classList.add('draw-mode');                      // tokens under the cursor must not swallow the drop click
    if (fogOptions) fogOptions.hidden = true;
    if (fog) fog.showRing(false);
    angleDrawState = null; previewShape = null;
    hideModifierHint();
    document.querySelectorAll('.tool-flyout').forEach((f) => f.classList.remove('open'));
    document.querySelectorAll('.flyout-trigger').forEach((t) => t.classList.remove('active'));
    if (charactersTrigger) charactersTrigger.classList.add('active');
    updateStylePanelVisibility();
    updatePlaceHint();
  }

  async function placeCharacter(pos, character = placingChar) {
    if (!character) return;
    const snapped = snapPointToGridCenter(pos.x, pos.y);
    const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin_type: 'character', character_id: character.id, x: snapped.x, y: snapped.y, scale: 1.0, rotation: 0, dm_only: window.IS_DM && newObjectsHidden }),
    });
    if (!res.ok) { flashPlaceHint(await OakenApi.message(res, "Couldn't place that character. Please try again.")); return; }
    const json = await res.json();
    await loadPins();                                         // the server numbers duplicates and links the battle row
    const pin = pins.find((p) => p.id === json.id);
    if (pin) pushCommand(makeAddPinCommand(pin));
  }

  // The panel opens upward from the toolbar (downward when the toolbar is pinned to the top), so size the list to the
  // room that is actually there; on a short window it scrolls instead of running off the screen.
  const ROSTER_CHROME = 140;                                  // search box + footnote + padding around the list
  function fitRosterMenu() {
    const flyout = document.getElementById('characters-flyout');
    const toolbarEl = document.getElementById('map-toolbar');
    if (!flyout || !toolbarEl) return;
    const r = toolbarEl.getBoundingClientRect();
    const above = r.top, below = window.innerHeight - r.bottom;
    const pinned = toolbarEl.classList.contains('is-pinned');          // pinned to the very top: it already opens downward
    const down = pinned || below >= 220 || below >= above;              // opens downward by default; upward only if that is clearly roomier
    flyout.classList.toggle('flip-down', down && !pinned);
    const room = down ? below : above;
    const listMax = Math.max(72, Math.min(280, room - ROSTER_CHROME - 24));
    rosterList.style.maxHeight = `${listMax}px`;
    flyout.classList.toggle('roster-compact', room - 24 < 260);   // very short windows drop the footnote too
  }

  if (rosterList) {
    const rosterFlyout = document.getElementById('characters-flyout');
    ['mouseenter', 'click', 'focusin'].forEach((ev) => rosterFlyout.addEventListener(ev, fitRosterMenu));
    window.addEventListener('resize', fitRosterMenu);
    rosterSearch.addEventListener('input', renderRoster);
    // Wheel over the panel belongs to the list, never to the page/map behind it (scroll chaining at the list's ends
    // used to push the page instead).
    rosterFlyout.querySelector('.tool-flyout-menu').addEventListener('wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const unit = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? rosterList.clientHeight : 1);
      rosterList.scrollTop += e.deltaY * unit;
    }, { passive: false });
    // Drag a character straight from the list onto the map (no need to pick first).
    rosterList.addEventListener('dragstart', (e) => {
      const item = e.target.closest('[data-roster-id]');
      if (!item) return;
      e.dataTransfer.setData('application/x-oaken-character', item.dataset.rosterId);
      e.dataTransfer.setData('text/plain', item.textContent.trim());
      e.dataTransfer.effectAllowed = 'copy';
      // Keep the panel "open" (so the dragged row stays rendered) but see-through, so the map underneath is a clear target.
      // (deferred: changing the dragged row's surroundings inside dragstart itself makes Chrome cancel the drag)
      setTimeout(() => rosterFlyout.classList.add('open', 'roster-dragging'), 0);
    });
    rosterList.addEventListener('dragend', () => rosterFlyout.classList.remove('open', 'roster-dragging'));
    const isRosterDrag = (e) => Array.from(e.dataTransfer ? e.dataTransfer.types : []).includes('application/x-oaken-character');
    stageWrap.addEventListener('dragover', (e) => {
      if (!isRosterDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    stageWrap.addEventListener('drop', (e) => {
      if (!isRosterDrag(e)) return;
      e.preventDefault();
      rosterFlyout.classList.remove('open', 'roster-dragging');
      const character = ROSTER.find((c) => c.id === Number(e.dataTransfer.getData('application/x-oaken-character')));
      if (character) placeCharacter(eventPos(e), character);
    });
    rosterList.addEventListener('click', (e) => {
      const item = e.target.closest('[data-roster-id]');
      if (!item) return;
      const character = ROSTER.find((c) => c.id === Number(item.dataset.rosterId));
      if (character) startPlacingCharacter(character);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || currentTool !== 'place-character') return;
      const selectBtn = document.querySelector('.map-tool-btn[data-tool="select"]');
      if (selectBtn) selectBtn.click();
    });
    renderRoster();
  }

  async function placeProp(pos, iconKey) {
    const snapped = snapPointToGridCenter(pos.x, pos.y);
    const res = await fetch(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/pins`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin_type: 'prop', icon_key: iconKey, x: snapped.x, y: snapped.y, scale: 1.0, rotation: 0, dm_only: window.IS_DM && newObjectsHidden }),
    });
    const json = await res.json();
    const pin = { id: json.id, pin_type: 'prop', icon_key: iconKey, x: snapped.x, y: snapped.y, scale: 1.0, rotation: 0, locked: false, custom_name: null, dm_only: window.IS_DM && newObjectsHidden };
    pins.push(pin);
    renderPins();
    pushCommand(makeAddPinCommand(pin));
    // Drop back into select mode and prompt straight away for a name.
    const selectBtn = document.querySelector('.map-tool-btn[data-tool="select"]');
    if (selectBtn) selectBtn.click();
    selectPin(pin.id);
    openPinRename(pin.id);
  }

  // ---------------------------------------------------------------------
  // Grid/canvas settings lightbox. Shown mandatorily once per map on first
  // open; reopenable afterward (non-mandatory) from the toolbar's Grid
  // Settings button — same component both times, not two separate UIs.
  // ---------------------------------------------------------------------
  const setupOverlay = document.getElementById('map-setup-overlay');
  const contentArea = document.getElementById('map-content-area');
  const lockedBanner = document.getElementById('map-locked-banner');
  const setupVisibleCheckbox = document.getElementById('setup-grid-visible');
  const setupSizeSlider = document.getElementById('setup-grid-size');
  const setupSizeValue = document.getElementById('setup-grid-size-value');
  const setupSnapCheckbox = document.getElementById('setup-snap-grid');
  const setupConfirmBtn = document.getElementById('setup-confirm-btn');
  const setupCloseBtn = document.getElementById('setup-close-btn');
  const setupTitle = document.getElementById('setup-title');
  const previewCanvas = document.getElementById('setup-preview-canvas');
  const previewCtx = previewCanvas.getContext('2d');
  const setupFeetInput = document.getElementById('setup-feet-per-square');
  let snapToGrid = !!initData.snap_to_grid;
  let gridSettingsBefore = null; // snapshot for cancel/revert when reopened

  function syncSetupControlsFromState() {
    gridSize = Math.max(25, Math.min(100, gridSize || 50));
    setupSizeSlider.value = gridSize;
    setupSizeValue.textContent = `${gridSize}px`;
    setupSizeSlider.disabled = !gridVisible;
    setupVisibleCheckbox.checked = gridVisible;
    setupSnapCheckbox.checked = snapToGrid;
    if (setupFeetInput) setupFeetInput.value = feetPerSquare;
    document.querySelectorAll('.grid-color-swatch').forEach((sw) => {
      sw.classList.toggle('active', sw.dataset.gridColor === gridColor);
    });
  }

  // A small, crisp (never blurred) preview of the actual map + grid,
  // rendered at a downscaled resolution inside the lightbox itself.
  function drawSetupPreview() {
    const maxW = 900, maxH = 640;
    let w = naturalWidth, h = naturalHeight;
    const scale = Math.min(maxW / w, maxH / h, 1);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
    previewCanvas.width = w;
    previewCanvas.height = h;
    previewCtx.clearRect(0, 0, w, h);
    if (bgLoaded) previewCtx.drawImage(bgImage, 0, 0, w, h);
    drawGridOnto(previewCtx, w, h, gridSize * scale, gridOffsetX * scale, gridOffsetY * scale, gridColor, gridVisible);
  }

  function openGridSettings(mandatory) {
    gridSettingsBefore = { gridSize, gridColor, gridVisible, gridOffsetX, gridOffsetY, snapToGrid, feetPerSquare };
    setupOverlay.hidden = false;
    if (fog && fogToggle) fogToggle.checked = fog.hasFog();
    contentArea.classList.add('blurred');
    setupCloseBtn.hidden = !!mandatory;
    setupTitle.textContent = mandatory ? 'Set up your grid' : 'Grid & canvas settings';
    if (mandatory) suppressMainGrid = true;
    syncSetupControlsFromState();
    drawSetupPreview();
    redraw();
  }

  function closeGridSettings(reverted) {
    if (reverted && gridSettingsBefore) {
      gridSize = gridSettingsBefore.gridSize;
      gridColor = gridSettingsBefore.gridColor;
      gridVisible = gridSettingsBefore.gridVisible;
      gridOffsetX = gridSettingsBefore.gridOffsetX;
      gridOffsetY = gridSettingsBefore.gridOffsetY;
      snapToGrid = gridSettingsBefore.snapToGrid;
      feetPerSquare = gridSettingsBefore.feetPerSquare;
    }
    suppressMainGrid = false;
    setupOverlay.hidden = true;
    contentArea.classList.remove('blurred');
    renderPins();
    redraw();
  }

  setupVisibleCheckbox.addEventListener('change', () => {
    gridVisible = setupVisibleCheckbox.checked;
    setupSizeSlider.disabled = !gridVisible;
    drawSetupPreview();
    redraw();
  });
  setupSizeSlider.addEventListener('input', () => {
    gridSize = parseInt(setupSizeSlider.value, 10);
    setupSizeValue.textContent = `${gridSize}px`;
    drawSetupPreview();
    redraw();
  });
  setupSnapCheckbox.addEventListener('change', () => {
    snapToGrid = setupSnapCheckbox.checked;
  });
  if (setupFeetInput) setupFeetInput.addEventListener('input', () => {
    const v = parseInt(setupFeetInput.value, 10);
    if (v >= 1 && v <= 100) { feetPerSquare = v; redraw(); }
  });
  document.querySelectorAll('.grid-color-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      gridColor = sw.dataset.gridColor;
      document.querySelectorAll('.grid-color-swatch').forEach((b) => b.classList.remove('active'));
      sw.classList.add('active');
      drawSetupPreview();
      redraw();
    });
  });

  // Hold and drag on the preview to move the grid without leaving the
  // lightbox — dragging in preview-pixel space is converted back to
  // natural-image pixels since the preview is downscaled.
  // Pointer events so a finger works as well as a mouse; the canvas is letterboxed
  // (object-fit: contain) on phones, so the drag scale uses the drawn image width, not the element's.
  let previewDrag = null;
  function previewDrawnWidth() {
    const rect = previewCanvas.getBoundingClientRect();
    const ratio = previewCanvas.width / previewCanvas.height;
    return Math.max(1, Math.min(rect.width, rect.height * ratio));
  }
  previewCanvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    previewDrag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, origOffsetX: gridOffsetX, origOffsetY: gridOffsetY };
    try { previewCanvas.setPointerCapture(e.pointerId); } catch (_) { /* not capturable: window listeners still work */ }
    e.preventDefault();
  });
  window.addEventListener('pointermove', (e) => {
    if (!previewDrag || e.pointerId !== previewDrag.id) return;
    const scale = naturalWidth / previewDrawnWidth();
    gridOffsetX = previewDrag.origOffsetX + (e.clientX - previewDrag.startX) * scale;
    gridOffsetY = previewDrag.origOffsetY + (e.clientY - previewDrag.startY) * scale;
    drawSetupPreview();
    redraw();
  });
  const endPreviewDrag = (e) => { if (previewDrag && e.pointerId === previewDrag.id) previewDrag = null; };
  window.addEventListener('pointerup', endPreviewDrag);
  window.addEventListener('pointercancel', endPreviewDrag);

  // The image may still be loading when the overlay first appears.
  const prevOnLoad = bgImage.onload;
  bgImage.onload = () => { if (prevOnLoad) prevOnLoad(); drawSetupPreview(); };

  setupCloseBtn.addEventListener('click', () => closeGridSettings(true));

  setupConfirmBtn.addEventListener('click', async () => {
    await mapWrite(`/campaigns/${window.CAMPAIGN_ID}/api/maps/${mapId}/settings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grid_size: gridSize, grid_color: gridColor, grid_visible: gridVisible, grid_setup_done: true,
        grid_offset_x: Math.round(gridOffsetX), grid_offset_y: Math.round(gridOffsetY), snap_to_grid: snapToGrid,
        feet_per_square: feetPerSquare,
      }),
    });
    closeGridSettings(false);
    showNavHintIfNeeded();
  });

  document.getElementById('grid-settings-btn').addEventListener('click', () => openGridSettings(false));

  if (!initData.grid_setup_done) openGridSettings(true);

  // ---------------------------------------------------------------------
  // Zoom (mouse wheel + trackpad pinch, centered on the cursor) and
  // Space+drag panning. The grid is baked into the canvas raster, so it
  // scales along with everything else automatically — no separate logic
  // needed to keep it "infinite"; it simply covers whatever of the map is
  // visible at any zoom/pan position.
  // ---------------------------------------------------------------------
  const ZOOM_MIN = 0.25, ZOOM_MAX = 6;
  let zoomLevel = 1;
  let panX = 0, panY = 0;
  const zoomLevelLabel = document.getElementById('zoom-level-label');
  const zoomResetBtn = document.getElementById('zoom-reset-btn');

  function applyZoomTransform() {
    stageInner.style.transform = `translate(${panX}px, ${panY}px) scale(${zoomLevel})`;
    stageInner.style.setProperty('--oaken-zoom-inv', String(1 / zoomLevel));
    if (zoomLevelLabel) zoomLevelLabel.textContent = `${Math.round(zoomLevel * 100)}%`;
    if (ruler) drawRuler();                                        // its size follows the zoom
    applyBubbleScale();
    if (selectedPinId != null) positionPinBubble(selectedPinId);
    if (selectedShapeId != null) positionShapeBubble();
  }

  window.addEventListener('resize', () => {
    applyBubbleScale();
    if (selectedPinId != null) positionPinBubble(selectedPinId);
    if (selectedShapeId != null) positionShapeBubble();
  });

  stageWrap.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return; // plain scroll is left alone; Ctrl/Cmd+wheel (or trackpad pinch) zooms
    e.preventDefault();
    dismissNavHintForGood();
    const rect = stageWrap.getBoundingClientRect();
    const vx = e.clientX - rect.left, vy = e.clientY - rect.top;
    const zoomFactor = Math.exp(-e.deltaY * 0.0018);
    const newZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoomLevel * zoomFactor));
    const factor = newZoom / zoomLevel;
    panX = vx - (vx - panX) * factor;
    panY = vy - (vy - panY) * factor;
    zoomLevel = newZoom;
    applyZoomTransform();
  }, { passive: false });

  // The whole canvas on screen: the map alone is the plain 100% view; with pictures beside it the view pulls back to hold them all.
  let viewFitted = false;
  function fitView() {
    const ww = world.x1 - world.x0, wh = world.y1 - world.y0;
    const beside = ww > naturalWidth || wh > naturalHeight || world.x0 < 0 || world.y0 < 0;
    const z = Math.max(ZOOM_MIN, Math.min(1, (beside ? 0.94 : 1) * Math.min(naturalWidth / ww, naturalHeight / wh)));   // a little room round the edge, so a corner is easy to grab
    const box = stageWrap.getBoundingClientRect();
    const left = (world.x0 / naturalWidth) * box.width, top = (world.y0 / naturalHeight) * box.height;
    const widthPx = (ww / naturalWidth) * box.width, heightPx = (wh / naturalHeight) * box.height;
    zoomLevel = z;
    panX = (box.width - widthPx * z) / 2 - left * z;
    panY = (box.height - heightPx * z) / 2 - top * z;
    applyZoomTransform();
  }

  zoomResetBtn.addEventListener('click', () => {
    fitView();
  });

  // Hold Space to pan by dragging, regardless of the active tool — a
  // temporary override, like Figma/Photoshop's spacebar-pan.
  let spaceHeld = false;
  let panDrag = null;
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      e.preventDefault();
      if (!spaceHeld) { spaceHeld = true; stageWrap.classList.add('panning'); dismissNavHintForGood(); dismissSpaceHint(); }
    }
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spaceHeld = false;
      stageWrap.classList.remove('panning', 'panning-active');
    }
  });
  stageWrap.addEventListener('mousedown', (e) => {
    if (!spaceHeld) return;
    e.preventDefault();
    e.stopPropagation();
    panDrag = { startX: e.clientX, startY: e.clientY, origPanX: panX, origPanY: panY };
    stageWrap.classList.add('panning-active');
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!panDrag) return;
    panX = panDrag.origPanX + (e.clientX - panDrag.startX);
    panY = panDrag.origPanY + (e.clientY - panDrag.startY);
    applyZoomTransform();
  });
  window.addEventListener('mouseup', () => {
    if (!panDrag) return;
    panDrag = null;
    stageWrap.classList.remove('panning-active');
  });

  // ---------------------------------------------------------------------
  // Touch.  The whole editor speaks mouse events, so one finger is turned into them: a tap already produces
  // mouse events by itself, and once a finger has really moved (more than a few pixels) it acts as a mouse
  // drag from where it first touched (draw, move a token).  Two fingers pinch-zoom and pan.
  // ---------------------------------------------------------------------
  const TOUCH_SLOP = 8;
  let touchMode = null;                  // null | 'maybe' | 'mouse' | 'pinch' | 'scroll'
  // A finger on empty map with the select tool grabs nothing, so it scrolls the page instead (the map can fill the screen).
  function fingerGrabsSomething(x, y, target) {
    if (readOnly()) return false;
    if (target && target.closest && target.closest('.map-pin')) return true;
    const pos = getNaturalPos(x, y);
    for (let i = drawings.length - 1; i >= 0; i--) {
      const d = drawings[i];
      if (selectedShapeIds.has(d.id) && (hitTestResizeHandle(d, pos) !== null || hitTestRotateHandle(d, pos))) return true;
      if (!d.locked && hitTestShape(d, pos)) return true;
    }
    return false;
  }
  let touchStart = null, pinch = null;

  function fireMouse(type, x, y, target) {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1 });
    (target || document.body).dispatchEvent(ev);
  }
  function touchTarget(x, y, fallback) { return document.elementFromPoint(x, y) || fallback; }
  function endMouseDrag(x, y) {
    fireMouse('mouseup', x, y, touchTarget(x, y, touchStart && touchStart.target));
  }
  function pinchMetrics(ts) {
    const a = ts[0], b = ts[1];
    return { dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
  }

  stageWrap.addEventListener('touchstart', (e) => {
    if (e.touches.length >= 2) {
      if (touchMode === 'mouse' && touchStart) endMouseDrag(touchStart.lastX, touchStart.lastY);   // a second finger ends the drag
      touchMode = 'pinch';
      pinch = pinchMetrics(e.touches);
      dismissNavHintForGood();
      return;
    }
    if (e.target.closest && e.target.closest('#pin-resize-btn, #pin-rotate-btn, #shape-resize-toggle, #shape-rotate-toggle')) return;   // their own handler above owns this finger
    const t = e.touches[0];
    touchMode = (currentTool === 'select' && !fingerGrabsSomething(t.clientX, t.clientY, e.target)) ? 'scroll-maybe' : 'maybe';
    touchStart = { x: t.clientX, y: t.clientY, lastX: t.clientX, lastY: t.clientY, target: e.target };
  }, { passive: true });

  // The four hold-and-drag buttons (token resize / rotate, shape resize / rotate) sit outside the map, so the
  // handler above never sees them; they listen for mousedown.  A finger that goes down on one and moves becomes that
  // mouse drag too (a tap still clicks it, which toggles the handles).
  [pinResizeBtn, pinRotateBtn, shapeResizeToggle, shapeRotateToggle].forEach((btn) => {
    btn.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchMode = 'maybe';
      touchStart = { x: t.clientX, y: t.clientY, lastX: t.clientX, lastY: t.clientY, target: btn };
    }, { passive: true });
  });

  window.addEventListener('touchmove', (e) => {
    if (!touchMode) return;
    if (touchMode === 'pinch' && e.touches.length >= 2) {
      e.preventDefault();
      const m = pinchMetrics(e.touches);
      // Fitted to the screen there is nothing to pan, so two fingers moving together scroll the page.
      if (zoomLevel <= 1.01 && Math.abs(m.dist / pinch.dist - 1) < 0.04) {
        window.scrollBy(0, pinch.y - m.y);
        pinch.y = m.y; pinch.x = m.x;
        return;
      }
      const rect = stageWrap.getBoundingClientRect();
      const newZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoomLevel * (m.dist / pinch.dist)));
      const factor = newZoom / zoomLevel;
      const vx = pinch.x - rect.left, vy = pinch.y - rect.top;
      panX = vx - (vx - panX) * factor + (m.x - pinch.x);        // zoom about the fingers, and follow them
      panY = vy - (vy - panY) * factor + (m.y - pinch.y);
      zoomLevel = newZoom;
      pinch = m;
      applyZoomTransform();
      return;
    }
    if (e.touches.length !== 1 || !touchStart) return;
    const t = e.touches[0];
    if (touchMode === 'scroll-maybe' || touchMode === 'scroll') {
      touchMode = 'scroll';
      e.preventDefault();
      window.scrollBy(touchStart.lastX - t.clientX, touchStart.lastY - t.clientY);
      touchStart.lastX = t.clientX; touchStart.lastY = t.clientY;
      return;
    }
    if (touchMode === 'maybe') {
      if (Math.hypot(t.clientX - touchStart.x, t.clientY - touchStart.y) < TOUCH_SLOP) return;
      touchMode = 'mouse';
      fireMouse('mousedown', touchStart.x, touchStart.y, touchStart.target);
    }
    if (touchMode === 'mouse') {
      e.preventDefault();
      touchStart.lastX = t.clientX; touchStart.lastY = t.clientY;
      fireMouse('mousemove', t.clientX, t.clientY, touchTarget(t.clientX, t.clientY, touchStart.target));
    }
  }, { passive: false });

  function touchFinished(e) {
    if (!touchMode) return;
    if (fog && isFogTool(currentTool)) setTimeout(() => fog.showRing(false), 0);        // the brush ring follows a mouse; a lifted finger leaves it behind
    if (touchMode === 'scroll') e.preventDefault();
    if (touchMode === 'mouse' && touchStart) { e.preventDefault(); endMouseDrag(touchStart.lastX, touchStart.lastY); }
    if (e.touches.length === 0) { touchMode = null; touchStart = null; pinch = null; }
    else if (touchMode === 'pinch' && e.touches.length === 1) { touchMode = null; touchStart = null; pinch = null; }   // lifted one of two fingers: stop, do not draw
  }
  window.addEventListener('touchend', touchFinished, { passive: false });
  window.addEventListener('touchcancel', touchFinished, { passive: false });

  // On a touch screen the keyboard hints make no sense: say what works instead.
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
    if (navHintEl) navHintEl.innerHTML = '<strong>Drag empty map</strong> to scroll &middot; <strong>pinch</strong> to zoom &middot; <strong>two fingers</strong> to pan';
    if (holdSpaceHintEl) holdSpaceHintEl.hidden = true;
  }

  // ---------------------------------------------------------------------
  // Sticky toolbar: detaches with a shadow once it hits the top of the
  // viewport on scroll, and returns to its normal in-flow look once
  // scrolled back up. Positioning is handled by CSS (position: sticky);
  // this just toggles the "pinned" look at the exact moment it sticks.
  // ---------------------------------------------------------------------
  const mapToolbar = document.getElementById('map-toolbar');
  const toolbarSentinel = document.getElementById('map-toolbar-sentinel');
  // On a phone the toolbar is a dock at the bottom and grows when its tray (or the shape style row) opens; the token and
  // shape buttons, hints and dice button sit above it, so they follow its real height instead of a fixed one.
  if (mapToolbar && 'ResizeObserver' in window && phoneBubbleQuery) {
    const syncDockHeight = () => {
      if (phoneBubbleQuery.matches) document.documentElement.style.setProperty('--dock-h', `${Math.ceil(mapToolbar.getBoundingClientRect().height)}px`);
      else document.documentElement.style.removeProperty('--dock-h');
    };
    new ResizeObserver(syncDockHeight).observe(mapToolbar);
    phoneBubbleQuery.addEventListener('change', syncDockHeight);
    syncDockHeight();
  }
  if (mapToolbar && toolbarSentinel && 'IntersectionObserver' in window) {
    const toolbarPinObserver = new IntersectionObserver(
      ([entry]) => mapToolbar.classList.toggle('is-pinned', !entry.isIntersecting),
      { threshold: 0 }
    );
    toolbarPinObserver.observe(toolbarSentinel);
  }

  // ---------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------
  updateHistoryButtons();
  (async function init() {
    await loadDrawings();
    await loadPins();
    setupPolling();
  })();
})();

/* Fog on a picture placed beside the map.

   Each picture carries its own mask in data.fog = {cols, rows, mask: base64 packed bits}, laid over the picture, so the fog
   moves, turns and resizes with it.  The server does the real hiding (a Player's copy of the picture has those parts painted
   out); this draws the cover and lets the DM's fog brush paint it.  Loaded before map.js. */
(function () {
  const SIDE = 160;                                   // cells along a picture's longer edge
  const decoded = new WeakMap(), covers = new Map();

  function unpack(fog) {
    const cells = new Uint8Array(fog.cols * fog.rows), bin = atob(fog.mask), row = (fog.cols + 7) >> 3;
    for (let y = 0; y < fog.rows; y++) {
      for (let x = 0; x < fog.cols; x++) if (bin.charCodeAt(y * row + (x >> 3)) & (0x80 >> (x & 7))) cells[y * fog.cols + x] = 1;
    }
    return cells;
  }
  function pack(cols, rows, cells) {
    const row = (cols + 7) >> 3, bytes = new Uint8Array(row * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (cells[y * cols + x]) bytes[y * row + (x >> 3)] |= 0x80 >> (x & 7);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function cellsOf(fog) {
    let c = decoded.get(fog);
    if (!c) { c = unpack(fog); decoded.set(fog, c); }
    return c;
  }
  // the mask as fog-coloured pixels, one per cell; drawn stretched over the picture, which softens its edge
  function cover(d) {
    const fog = d.data && d.data.fog;
    if (!fog) return null;
    let hit = covers.get(d.id);
    if (hit && hit.fog === fog && hit.mask === fog.mask) return hit.canvas;
    const cells = cellsOf(fog), canvas = document.createElement('canvas');
    canvas.width = fog.cols; canvas.height = fog.rows;
    const c = canvas.getContext('2d'), img = c.createImageData(fog.cols, fog.rows);
    for (let i = 0; i < cells.length; i++) if (cells[i]) img.data.set([205, 209, 215, 255], i * 4);
    c.putImageData(img, 0, 0);
    covers.set(d.id, { fog, mask: fog.mask, canvas });
    return canvas;
  }
  function local(d, x, y) {                           // a map point in the picture's own, unturned frame, from its centre
    const r = -(d.rotation || 0) * Math.PI / 180, dx = x - d.cx, dy = y - d.cy;
    return { x: dx * Math.cos(r) - dy * Math.sin(r), y: dx * Math.sin(r) + dy * Math.cos(r) };
  }
  const contains = (d, x, y) => { const p = local(d, x, y); return Math.abs(p.x) <= d.w / 2 && Math.abs(p.y) <= d.h / 2; };
  function pointFogged(d, x, y) {
    const fog = d.data && d.data.fog;
    if (!fog || !contains(d, x, y)) return false;
    const p = local(d, x, y);
    const cx = Math.min(fog.cols - 1, Math.floor((p.x / d.w + 0.5) * fog.cols));
    const cy = Math.min(fog.rows - 1, Math.floor((p.y / d.h + 0.5) * fog.rows));
    return cellsOf(fog)[cy * fog.cols + cx] === 1;
  }
  function blank(d) {
    const long = Math.max(d.w, d.h) || 1;
    const cols = Math.max(1, Math.round(SIDE * d.w / long)), rows = Math.max(1, Math.round(SIDE * d.h / long));
    return { cols, rows, mask: pack(cols, rows, new Uint8Array(cols * rows)) };
  }
  function setCells(d, fog, cells) {                  // an all-clear mask means no fog at all
    if (!cells.some(Boolean)) { delete d.data.fog; return; }
    const next = { cols: fog.cols, rows: fog.rows, mask: pack(fog.cols, fog.rows, cells) };
    decoded.set(next, cells);
    d.data.fog = next;
  }
  // one round dab of the brush; true if it changed anything
  function dab(d, x, y, diameter, value) {
    const fog = d.data.fog || blank(d), cells = cellsOf(fog).slice(), p = local(d, x, y), r = diameter / 2;
    const cw = d.w / fog.cols, ch = d.h / fog.rows, px = p.x + d.w / 2, py = p.y + d.h / 2;
    let changed = false;
    for (let cy = Math.max(0, Math.floor((py - r) / ch)); cy <= Math.min(fog.rows - 1, Math.floor((py + r) / ch)); cy++) {
      for (let cx = Math.max(0, Math.floor((px - r) / cw)); cx <= Math.min(fog.cols - 1, Math.floor((px + r) / cw)); cx++) {
        const dx = (cx + 0.5) * cw - px, dy = (cy + 0.5) * ch - py, i = cy * fog.cols + cx;
        if (dx * dx + dy * dy <= r * r && cells[i] !== value) { cells[i] = value; changed = true; }
      }
    }
    if (changed) setCells(d, fog, cells);
    return changed;
  }
  function fill(d) { const fog = blank(d); setCells(d, fog, new Uint8Array(fog.cols * fog.rows).fill(1)); }

  window.MapPictureFog = { cover, contains, pointFogged, dab, fill };
}());

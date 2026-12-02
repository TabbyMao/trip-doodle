/* A tiny slippy map: raster tiles (street / satellite), an "art" SVG layer in world coordinates,
   and an overlay SVG redrawn in screen coordinates (pins, routes). No external libraries. */
const LAYERS = {
  street: {
    max: 20,
    url: (z, x, y) => `https://${'abcd'[(x + y) % 4]}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}${devicePixelRatio > 1 ? '@2x' : ''}.png`,
    attr: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>'
  },
  sat: {
    max: 19,
    url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
    attr: 'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community'
  },
  art: { max: 19, url: null, attr: 'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · hand-drawn style by Trip Doodle' }
};

class MapView {
  constructor(el) {
    this.el = el;
    this.lat = 40.75; this.lng = -73.95; this.z = 11;
    this.layer = 'street';
    this.levels = new Map();           // z0 -> {div, tiles: Map}
    this.artSvg = this.mk('svg'); this.artSvg.setAttribute('class', 'artsvg');
    this.artG = document.createElementNS('http://www.w3.org/2000/svg', 'g'); this.artSvg.appendChild(this.artG);
    this.art = null;                   // {zRef, ox, oy, zMin, zMax}
    this.over = this.mk('svg');
    el.append(this.artSvg, this.over);
    this.onOverlay = () => ''; this.onClick = () => {}; this.onDrag = null; this.onDragEnd = null; this.onView = () => {};
    this.bind();
    this.ro = new ResizeObserver(() => this.req()); this.ro.observe(el);
  }
  mk(tag) { return document.createElementNS('http://www.w3.org/2000/svg', tag); }
  get W() { return this.el.clientWidth; } get H() { return this.el.clientHeight; }
  maxZ() { return this.layer === 'art' && this.art ? this.art.zMax : LAYERS[this.layer].max; }
  minZ() { return this.layer === 'art' && this.art ? this.art.zMin : 2; }
  clampZ() { this.z = Math.max(this.minZ(), Math.min(this.maxZ(), this.z)); }
  project(lat, lng) { return [U.wx(lng, this.z) - U.wx(this.lng, this.z) + this.W / 2, U.wy(lat, this.z) - U.wy(this.lat, this.z) + this.H / 2]; }
  unproject(x, y) { return { lat: U.lat(U.wy(this.lat, this.z) + y - this.H / 2, this.z), lng: U.lng(U.wx(this.lng, this.z) + x - this.W / 2, this.z) }; }
  setView(lat, lng, z) { this.lat = lat; this.lng = lng; if (z != null) this.z = z; this.clampZ(); this.req(); }
  fit(pts, pad = 70, maxZ = 16) {
    pts = pts.filter(U.hasXY); if (!pts.length) return;
    if (pts.length === 1) { this.setView(pts[0].lat, pts[0].lng, Math.min(maxZ, 15)); return; }
    const xs = pts.map(p => U.wx(p.lng, 0)), ys = pts.map(p => U.wy(p.lat, 0));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const W = Math.max(200, this.W - pad * 2), H = Math.max(160, this.H - pad * 2 - 40);
    const z = Math.log2(Math.min(W / Math.max(1e-9, x1 - x0), H / Math.max(1e-9, y1 - y0)));
    this.lng = U.lng((x0 + x1) / 2, 0); this.lat = U.lat((y0 + y1) / 2 - 18 / 2 ** z, 0);
    this.z = Math.min(maxZ, z); this.clampZ(); this.req();
  }
  setLayer(l) { this.layer = l; this.el.classList.toggle('art', l === 'art'); this.clampZ(); this.req(); }
  req() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); }); }
  render() {
    const W = this.W, H = this.H; if (!W || !H) return;
    this.artSvg.setAttribute('viewBox', `0 0 ${W} ${H}`); this.over.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (this.layer !== 'art') this.renderTiles(W, H);
    if (this.art) {
      const s = 2 ** (this.z - this.art.zRef), cx = U.wx(this.lng, this.art.zRef) - this.art.ox, cy = U.wy(this.lat, this.art.zRef) - this.art.oy;
      this.artG.setAttribute('transform', `translate(${(W / 2 - cx * s).toFixed(2)} ${(H / 2 - cy * s).toFixed(2)}) scale(${s.toFixed(5)})`);
    }
    this.artSvg.style.display = this.layer === 'art' ? '' : 'none';
    this.over.innerHTML = this.onOverlay(this);
    this.onView(this);
  }
  renderTiles(W, H) {
    const L = LAYERS[this.layer], z0 = Math.max(0, Math.min(L.max, Math.round(this.z))), s = 2 ** (this.z - z0), n = 2 ** z0;
    const cx = U.wx(this.lng, z0), cy = U.wy(this.lat, z0);
    const key = this.layer + z0;
    let lv = this.levels.get(key);
    if (!lv) { const div = document.createElement('div'); div.className = 'tiles'; this.el.prepend(div); lv = { div, tiles: new Map(), z0, layer: this.layer }; this.levels.set(key, lv); }
    const ox = Math.floor(cx / 256) * 256, oy = Math.floor(cy / 256) * 256;
    lv.ox = ox; lv.oy = oy;
    const tx0 = Math.floor((cx - W / 2 / s) / 256), tx1 = Math.floor((cx + W / 2 / s) / 256), ty0 = Math.max(0, Math.floor((cy - H / 2 / s) / 256)), ty1 = Math.min(n - 1, Math.floor((cy + H / 2 / s) / 256));
    const want = new Set();
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const k = tx + '/' + ty; want.add(k);
      let img = lv.tiles.get(k);
      if (!img) { img = new Image(); img.decoding = 'async'; img.alt = ''; img.onload = () => { img.dataset.ok = 1; this.cleanup(); }; img.onerror = () => { img.dataset.ok = 1; img.style.visibility = 'hidden'; this.cleanup(); }; img.src = L.url(z0, ((tx % n) + n) % n, ty); lv.div.appendChild(img); lv.tiles.set(k, img); }
      img.style.left = (tx * 256 - ox) + 'px'; img.style.top = (ty * 256 - oy) + 'px';
    }
    for (const [k, img] of lv.tiles) if (!want.has(k)) { img.remove(); lv.tiles.delete(k); }
    this.cur = lv;
    for (const v of this.levels.values()) {
      const sv = 2 ** (this.z - v.z0), vx = U.wx(this.lng, v.z0) - v.ox, vy = U.wy(this.lat, v.z0) - v.oy;
      v.div.style.transform = `translate(${(W / 2 - vx * sv).toFixed(2)}px,${(H / 2 - vy * sv).toFixed(2)}px) scale(${sv.toFixed(5)})`;
      v.div.style.zIndex = v === lv ? 1 : 0;
    }
    this.cleanup();
  }
  cleanup() {
    const lv = this.cur; if (!lv) return;
    const done = [...lv.tiles.values()].every(i => i.dataset.ok);
    for (const [k, v] of this.levels) if (v !== lv && (done || v.layer !== lv.layer || Math.abs(v.z0 - lv.z0) > 2)) { v.div.remove(); this.levels.delete(k); }
  }
  zoomAt(f, x, y) {
    const before = this.unproject(x, y); this.z += Math.log2(f); this.clampZ();
    const after = this.unproject(x, y);
    this.lng += before.lng - after.lng; this.lat = U.lat(U.wy(this.lat, this.z) + U.wy(before.lat, this.z) - U.wy(after.lat, this.z), this.z);
    this.req();
  }
  bind() {
    const el = this.el, P = new Map(); let moved = 0, pinch = 0, dragId = null, downT = null;
    const pos = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.addEventListener('pointerdown', e => {
      if (e.target.closest('button,a,select,input')) return;
      el.setPointerCapture(e.pointerId); P.set(e.pointerId, pos(e)); moved = 0; downT = e.target;
      const d = e.target.closest && e.target.closest('[data-drag]');
      dragId = d && this.onDrag && P.size === 1 ? d.dataset.drag : null;
      if (P.size === 2) { const [a, b] = [...P.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); dragId = null; }
      el.classList.add('drag');
    });
    el.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; const o = P.get(e.pointerId), p = pos(e), dx = p[0] - o[0], dy = p[1] - o[1]; P.set(e.pointerId, p);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; moved += 10; return; }
      moved += Math.abs(dx) + Math.abs(dy);
      if (dragId && moved > 4) { const ll = this.unproject(p[0], p[1] + 2); this.onDrag(dragId, ll); this.req(); return; }
      this.lng = U.lng(U.wx(this.lng, this.z) - dx, this.z); this.lat = U.lat(U.wy(this.lat, this.z) - dy, this.z); this.req();
    });
    const up = e => {
      if (!P.has(e.pointerId)) return; P.delete(e.pointerId); if (P.size < 2) pinch = 0; if (!P.size) el.classList.remove('drag');
      if (dragId && moved > 4) { this.onDragEnd && this.onDragEnd(dragId); dragId = null; return; }
      dragId = null;
      if (e.type === 'pointerup' && moved < 6) { const p = pos(e); this.onClick(this.unproject(p[0], p[1]), document.elementFromPoint(e.clientX, e.clientY) || downT); }
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); const p = pos(e); this.zoomAt(Math.exp(-e.deltaY * .002), p[0], p[1]); }, { passive: false });
  }
}

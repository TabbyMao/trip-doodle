/* Hand-drawn "scenic area" map for one day: fetch OpenStreetMap features from Overpass,
   draw them as an illustrated map (parks with trees, water with waves, peach roads,
   2.5D little buildings) in world-pixel coordinates at zoom zRef. */
const ART = {
  endpoints: ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'],
  mem: new Map(),

  query(b, span) {
    const bb = `(${b.s.toFixed(5)},${b.w.toFixed(5)},${b.n.toFixed(5)},${b.e.toFixed(5)})`;
    const roads = span > 9 ? 'motorway|trunk|primary|secondary'
      : span > 3.5 ? 'motorway|trunk|primary|secondary|tertiary|residential|unclassified|pedestrian'
      : 'motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|service|footway|path|cycleway|steps|track';
    const parts = [
      `way["highway"~"^(${roads})$"]${bb};`,
      `way["natural"~"^(water|wood|scrub|beach|sand|grassland|heath|wetland|bay)$"]${bb};`, `relation["natural"~"^(water|wood|bay)$"]${bb};`,
      `way["waterway"~"^(river|canal|stream|riverbank)$"]${bb};`, `relation["waterway"="riverbank"]${bb};`,
      `way["natural"="coastline"]${bb};`,
      `way["leisure"~"^(park|garden|golf_course|pitch|playground|nature_reserve|common|recreation_ground)$"]${bb};`, `relation["leisure"~"^(park|garden|nature_reserve)$"]${bb};`,
      `way["landuse"~"^(grass|forest|meadow|recreation_ground|cemetery|village_green|reservoir|basin|orchard|farmland)$"]${bb};`, `relation["landuse"~"^(forest|grass|reservoir)$"]${bb};`,
      `way["railway"~"^(rail|light_rail)$"]["tunnel"!="yes"]${bb};`,
      `way["landuse"~"^(residential|commercial|retail|industrial|railway|construction)$"]${bb};`,
      `way["amenity"~"^(parking|school|university|hospital)$"]${bb};`,
      `way["leisure"~"^(pitch|track|stadium|playground|swimming_pool|marina)$"]${bb};`,
      `way["place"="square"]${bb};`, `way["highway"="pedestrian"]["area"="yes"]${bb};`, `way["man_made"~"^(pier|bridge)$"]${bb};`
    ];
    if (span <= 4.8) parts.push(`way["building"]${bb};`, `relation["building"]${bb};`);
    if (span <= 4) parts.push(`node["natural"="tree"]${bb};`, `way["natural"="tree_row"]${bb};`);
    return `[out:json][timeout:40];(${parts.join('')});out geom qt;`;
  },

  async idb() {
    if (this._db !== undefined) return this._db;
    this._db = await new Promise(res => { try { const r = indexedDB.open('tripdoodle', 1); r.onupgradeneeded = () => r.result.createObjectStore('osm'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch (e) { res(null); } });
    return this._db;
  },
  async cacheGet(k) { const db = await this.idb(); if (!db) return null; return new Promise(res => { try { const q = db.transaction('osm').objectStore('osm').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } }); },
  async cachePut(k, v) { const db = await this.idb(); if (!db) return; try { db.transaction('osm', 'readwrite').objectStore('osm').put(v, k); } catch (e) {} },

  async fetch(b, span) {
    const q = this.query(b, span);
    if (this.mem.has(q)) return this.mem.get(q);
    const c = await this.cacheGet(q); if (c) { this.mem.set(q, c); return c; }
    let lastErr;
    for (const ep of this.endpoints) {
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 45000);
        const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
        clearTimeout(to);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(); this.mem.set(q, j); this.cachePut(q, j); return j;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('overpass');
  },

  /* bbox around the day's stops, padded */
  bbox(pts) {
    let s = Math.min(...pts.map(p => p.lat)), n = Math.max(...pts.map(p => p.lat)), w = Math.min(...pts.map(p => p.lng)), e = Math.max(...pts.map(p => p.lng));
    const padLat = Math.max((n - s) * .1, .0025), padLng = Math.max((e - w) * .1, .0035 / Math.cos(s * Math.PI / 180));
    s -= padLat; n += padLat; w -= padLng; e += padLng;
    const span = U.km({ lat: s, lng: w }, { lat: n, lng: e });
    return { s, w, n, e, span };
  },

  /* join way fragments into closed rings */
  rings(ways) {
    const segs = ways.map(w => w.slice()), out = [];
    const same = (a, b) => Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lon - b.lon) < 1e-7;
    while (segs.length) {
      let r = segs.shift(), guard = 0;
      while (!same(r[0], r[r.length - 1]) && guard++ < 500) {
        const i = segs.findIndex(s => same(s[0], r[r.length - 1]) || same(s[s.length - 1], r[r.length - 1]));
        if (i < 0) break;
        const s = segs.splice(i, 1)[0]; r = r.concat(same(s[0], r[r.length - 1]) ? s.slice(1) : s.slice().reverse().slice(1));
      }
      out.push(r);
    }
    return out;
  },

  zref(view, b) {
    const W = view.W || 800, H = view.H || 600;
    const fitZ = Math.log2(Math.min((W - 80) / Math.max(1e-9, U.wx(b.e, 0) - U.wx(b.w, 0)), (H - 80) / Math.max(1e-9, U.wy(b.s, 0) - U.wy(b.n, 0))));
    return Math.max(10, Math.min(18, Math.round(fitZ)));
  },

  /* Satellite → cartoon: load Esri imagery for the bbox one zoom level finer, average it down,
     classify each pixel (water / greenery / roofs / pavement / sand), smooth the regions,
     paint them in the pastel palette and ink the region borders. Returns a blob URL or null. */
  async satBase(b, zRef) {
    const zt = Math.min(19, zRef + 1), k = 2 ** (zt - zRef);
    const ox = U.wx(b.w, zt), oy = U.wy(b.n, zt), BW = Math.ceil(U.wx(b.e, zt) - ox), BH = Math.ceil(U.wy(b.s, zt) - oy);
    if (BW * BH > 9e6) return null;
    const big = document.createElement('canvas'); big.width = BW; big.height = BH;
    const bx = big.getContext('2d');
    const tx0 = Math.floor(ox / 256), tx1 = Math.floor((ox + BW) / 256), ty0 = Math.floor(oy / 256), ty1 = Math.floor((oy + BH) / 256);
    const jobs = [];
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push(new Promise(res => {
      const im = new Image(); im.crossOrigin = 'anonymous'; const to = setTimeout(() => res(false), 20000);
      im.onload = () => { clearTimeout(to); bx.drawImage(im, tx * 256 - ox, ty * 256 - oy); res(true); };
      im.onerror = () => { clearTimeout(to); res(false); };
      im.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zt}/${ty}/${tx}`;
    }));
    const ok = (await Promise.all(jobs)).filter(Boolean).length;
    if (ok < jobs.length * .6) return null;
    const W = Math.ceil(BW / k), H = Math.ceil(BH / k);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'high'; cx.drawImage(big, 0, 0, W, H);
    let img; try { img = cx.getImageData(0, 0, W, H); } catch (e) { return null; }
    const d = img.data, n = W * H, cls = new Uint8Array(n);
    // 0 water 1 grass 2 trees 3 roof-bright 4 sand 5 dark-paved 6 mid-paved 7 light-paved
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const r = d[j], g = d[j + 1], bl = d[j + 2], l = .3 * r + .59 * g + .11 * bl;
      let c;
      if ((bl > r + 14 && bl >= g - 4 && l < 118) || (l < 48 && bl >= r + 2 && bl >= g - 8)) c = 0;
      else if (g > r + 4 && g > bl + 1) c = l < 72 ? 2 : 1;
      else if (l > 178) c = 3;
      else if (r > g && g > bl && r - bl > 38 && l > 115) c = 4;
      else c = l < 92 ? 5 : l < 138 ? 6 : 7;
      cls[i] = c;
    }
    // majority smoothing, twice
    const tmp = new Uint8Array(n), cnt = new Uint8Array(8);
    for (let pass = 0; pass < 2; pass++) {
      const src = pass ? tmp : cls, dst = pass ? cls : tmp;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        cnt.fill(0);
        for (let dy = -1; dy <= 1; dy++) { const yy = Math.min(H - 1, Math.max(0, y + dy)); for (let dx = -1; dx <= 1; dx++) { const xx = Math.min(W - 1, Math.max(0, x + dx)); cnt[src[yy * W + xx]]++; } }
        let best = src[y * W + x], bc = cnt[best]; for (let c = 0; c < 8; c++) if (cnt[c] > bc) { bc = cnt[c]; best = c; }
        dst[y * W + x] = best;
      }
    }
    const PAL = [[166, 220, 242], [198, 232, 161], [150, 205, 120], [252, 246, 234], [247, 230, 181], [214, 201, 186], [233, 222, 204], [245, 237, 224]];
    const EDGE = [[110, 186, 226], [150, 200, 115], [104, 168, 92], [196, 176, 160], [222, 196, 130], [176, 160, 144], [196, 182, 164], [206, 192, 172]];
    const hard = (a, c) => a !== c && !((a >= 5 && c >= 5) || (a === 1 && c === 2) || (a === 2 && c === 1));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, c = cls[i], j = i * 4;
      const e = (x + 1 < W && hard(c, cls[i + 1])) || (y + 1 < H && hard(c, cls[i + W])) || (x > 0 && hard(c, cls[i - 1])) || (y > 0 && hard(c, cls[i - W]));
      const col = e ? EDGE[c] : PAL[c];
      // keep a little of the real texture so it reads like a painting, not flat fills
      const l = .3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2], t = e ? 0 : (l - 120) * .08;
      d[j] = Math.max(0, Math.min(255, col[0] + t)); d[j + 1] = Math.max(0, Math.min(255, col[1] + t)); d[j + 2] = Math.max(0, Math.min(255, col[2] + t)); d[j + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    if (!blob) return null;
    if (this._lastUrl) URL.revokeObjectURL(this._lastUrl);
    this._lastUrl = URL.createObjectURL(blob);
    return { url: this._lastUrl, w: W, h: H };
  },

  build(view, b, data, seed, sat) {
    const zRef = this.zref(view, b);
    const ox = U.wx(b.w, zRef), oy = U.wy(b.n, zRef), bw = U.wx(b.e, zRef) - ox, bh = U.wy(b.s, zRef) - oy;
    const P = g => g.map(c => [U.wx(c.lon, zRef) - ox, U.wy(c.lat, zRef) - oy]);
    const f = Math.max(.5, Math.min(1.4, 2 ** (zRef - 15.5)));
    const r = U.rng(seed);
    const jit = (pts, a) => pts.map(p => [p[0] + (r() - .5) * a, p[1] + (r() - .5) * a]);
    const poly = (pts, a = f) => { const s = U.simplify(pts, .9); if (s.length < 3) return ''; return U.smooth(jit(s, a)) + 'Z'; };
    const line = (pts, tol = .8) => { const s = U.simplify(pts, tol); return s.length < 2 ? '' : 'M' + s.map(U.f2).join('L'); };

    const L = { green: [], wood: [], sand: [], water: [], waterLine: [], coast: [], roads: {}, bridges: [], rail: [], bld: [], names: [], tint: [], pave: [], pitch: [], play: [], treePts: [], treeRows: [] };
    const addArea = (bucket, rings, tags) => { for (const g of rings) { if (g.length < 4) continue; const p = P(g); bucket.push(p); if (tags && tags.name) L.names.push({ p, name: tags.name, kind: bucket === L.water ? 'water' : 'green' }); } };
    for (const el of data.elements || []) {
      const t = el.tags || {};
      if (el.type === 'node') { if (t.natural === 'tree') L.treePts.push([U.wx(el.lon, zRef) - ox, U.wy(el.lat, zRef) - oy]); continue; }
      let rings;
      if (el.type === 'way') { if (!el.geometry) continue; rings = [el.geometry]; }
      else if (el.type === 'relation') { rings = this.rings((el.members || []).filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry)); }
      else continue;
      const closed = el.type === 'relation' || rings.every(g => g.length > 3 && Math.abs(g[0].lat - g[g.length - 1].lat) < 1e-7 && Math.abs(g[0].lon - g[g.length - 1].lon) < 1e-7);
      if (t.building) { for (const g of rings) if (g.length > 3) L.bld.push({ p: P(g), k: t.building, a: t.amenity }); continue; }
      if (t.natural === 'tree_row') { L.treeRows.push(P(el.geometry)); continue; }
      if (t.highway && !(t.area === 'yes')) {
        if (t.tunnel && t.tunnel !== 'no') continue; if (t.covered === 'yes' && +(t.layer || 0) < 0) continue;
        const k = t.highway, o = { p: P(el.geometry), name: t.name, k };
        if (t.bridge && t.bridge !== 'no') L.bridges.push(o); else (L.roads[k] = L.roads[k] || []).push(o); continue; }
      if (t.man_made === 'pier' || t.man_made === 'bridge') { if (closed) addArea(L.pave, rings); else L.bridges.push({ p: P(el.geometry), k: 'footway' }); continue; }
      if (!closed && !(t.waterway || t.natural === 'coastline' || t.railway)) continue;
      if (t.landuse && /residential|commercial|retail|industrial|railway|construction/.test(t.landuse)) { addArea(L.tint, rings); L.tint[L.tint.length - 1] && (L.tint[L.tint.length - 1].k = t.landuse); continue; }
      if (t.amenity === 'parking' || t.place === 'square' || t.highway === 'pedestrian') { addArea(L.pave, rings); continue; }
      if (t.amenity) { addArea(L.tint, rings); if (L.tint.length) L.tint[L.tint.length - 1].k = 'civic'; continue; }
      if (/pitch|track|stadium/.test(t.leisure || '')) { addArea(L.pitch, rings); continue; }
      if (/playground|swimming_pool|marina/.test(t.leisure || '')) { (t.leisure === 'playground' ? addArea(L.play, rings) : addArea(L.water, rings)); continue; }
      if (t.railway) { L.rail.push(P(el.geometry)); continue; }
      if (t.natural === 'coastline') { L.coast.push(P(el.geometry)); continue; }
      if (t.waterway && t.waterway !== 'riverbank' && el.type === 'way' && !closed) { L.waterLine.push({ p: P(el.geometry), w: t.waterway === 'river' ? 9 : t.waterway === 'canal' ? 6 : 3, name: t.name }); continue; }
      if (!closed) continue;
      if (t.natural === 'water' || t.natural === 'bay' || t.waterway === 'riverbank' || t.landuse === 'reservoir' || t.landuse === 'basin') addArea(L.water, rings, t);
      else if (t.natural === 'beach' || t.natural === 'sand') addArea(L.sand, rings, t);
      else if (t.natural === 'wood' || t.landuse === 'forest' || t.landuse === 'orchard') addArea(L.wood, rings, t);
      else addArea(L.green, rings, t);
    }

    const ink = '#3b2f33';
    let h = `<defs>
      <clipPath id="sheet"><path d="${U.wline([[0, 0], [bw, 0], [bw, bh], [0, bh], [0, 0]], 'sheet' + seed, 3 * f, 40 * f)}"/></clipPath>
      <filter id="soft" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="0" dy="${4 * f}" stdDeviation="${4 * f}" flood-color="#6b5a4a" flood-opacity=".25"/></filter>
      <g id="tr1"><ellipse cx="1" cy="1" rx="6" ry="2.2" fill="#000" opacity=".13"/><rect x="-1.1" y="-5" width="2.2" height="6" rx="1" fill="#9b6b45"/><circle cy="-9" r="7" fill="#7ccf6b" stroke="#4e9a49" stroke-width="1.2"/><circle cx="-2.4" cy="-11.4" r="2.4" fill="#a8e690"/></g>
      <g id="tr2"><ellipse cx="1" cy="1" rx="5.5" ry="2" fill="#000" opacity=".13"/><rect x="-1" y="-4" width="2" height="5" fill="#9b6b45"/><path d="M0,-20L6,-9H3L7.5,-3H-7.5L-3,-9H-6Z" fill="#5fbf7a" stroke="#3f8f57" stroke-width="1.2" stroke-linejoin="round"/></g>
      <g id="tr3"><ellipse cx="1" cy="1" rx="8" ry="2.4" fill="#000" opacity=".13"/><circle cx="-4" cy="-4" r="5" fill="#9bd96f" stroke="#5c9f45" stroke-width="1.1"/><circle cx="4" cy="-4.5" r="5" fill="#9bd96f" stroke="#5c9f45" stroke-width="1.1"/><circle cy="-8" r="5.5" fill="#b5e584" stroke="#5c9f45" stroke-width="1.1"/></g>
      <g id="tr4"><ellipse cx="1" cy="1" rx="6" ry="2.2" fill="#000" opacity=".13"/><rect x="-1.1" y="-5" width="2.2" height="6" rx="1" fill="#9b6b45"/><circle cy="-9" r="6.5" fill="#f6b7c8" stroke="#d987a0" stroke-width="1.2"/><circle cx="-2" cy="-11" r="2" fill="#fde0e8"/></g>
      <path id="wv" d="M-9,0q2.25-3.2 4.5,0t4.5,0 4.5,0 4.5,0" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>
    </defs>`;
    // table + sheet
    h += `<rect x="${-bw}" y="${-bh}" width="${bw * 3}" height="${bh * 3}" fill="#f3efe2"/>`;
    h += `<path d="${U.wline([[0, 0], [bw, 0], [bw, bh], [0, bh], [0, 0]], 'sheet' + seed, 3 * f, 40 * f)}" fill="#eef4d9" filter="url(#soft)"/>`;
    h += `<g clip-path="url(#sheet)">`;
    // paper dots
    const dots = []; for (let i = 0; i < Math.min(900, bw * bh / (2600 * f * f)); i++) dots.push(`M${(r() * bw).toFixed(0)},${(r() * bh).toFixed(0)}h.01`);
    if (sat) h += `<image href="${sat.url}" x="0" y="0" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" preserveAspectRatio="none"/>`;
    else h += `<path d="${dots.join('')}" stroke="#d9e3bd" stroke-width="${2.2 * f}" stroke-linecap="round"/>`;
    const sorted = a => a.sort((x, y) => U.area(y) - U.area(x));
    if (!sat) {
    // neighbourhood tints, plazas, pitches
    const TINT = { residential: '#f6efdb', commercial: '#f9e5dc', retail: '#fbe0d8', industrial: '#ebe5f0', railway: '#ece6de', construction: '#efe6cf', civic: '#f7e8c9' };
    h += L.tint.map(p => `<path d="${poly(p, .5 * f)}" fill="${TINT[p.k] || '#f6efdb'}" stroke="#e7dcc4" stroke-width="${.8 * f}"/>`).join('');
    h += sorted(L.green).map(p => `<path d="${poly(p)}" fill="#c6e8a1" stroke="#9fd07a" stroke-width="${1.4 * f}" stroke-linejoin="round"/>`).join('');
    h += sorted(L.wood).map(p => `<path d="${poly(p)}" fill="#addd8e" stroke="#86c06c" stroke-width="${1.4 * f}" stroke-linejoin="round"/>`).join('');
    h += L.pave.map(p => `<path d="${poly(p, .3 * f)}" fill="#efe3d0" stroke="#dccab0" stroke-width="${.9 * f}" stroke-linejoin="round"/>`).join('');
    h += L.pitch.map(p => `<path d="${poly(p, .3 * f)}" fill="#9fd67b" stroke="#ffffff" stroke-width="${1.6 * f}" stroke-linejoin="round"/>`).join('');
    h += L.play.map(p => `<path d="${poly(p, .3 * f)}" fill="#fbe3ae" stroke="#e8c57a" stroke-width="${1 * f}"/>`).join('');
    h += L.sand.map(p => `<path d="${poly(p)}" fill="#f7e6b5" stroke="#e8cf8a" stroke-width="${1.2 * f}"/>`).join('');
    }
    // roads
    const RS = { motorway: [9, '#f6c9a2', '#d99c6f'], trunk: [8, '#f6c9a2', '#d99c6f'], primary: [7, '#fbdcb7', '#dcae82'], secondary: [6, '#fde7c8', '#dcb78f'], tertiary: [5, '#ffffff', '#d8c3a6'], residential: [3.6, '#ffffff', '#ddccb3'], unclassified: [3.6, '#ffffff', '#ddccb3'], living_street: [3, '#ffffff', '#ddccb3'], pedestrian: [3, '#f8e3d8', '#e2bba9'], service: [2.2, '#ffffff', '#e2d4bf'], track: [1.8, '#ecd9b6', null], footway: [1.5, '#e8b7a5', null], path: [1.5, '#e8b7a5', null], cycleway: [1.5, '#e8b7a5', null], steps: [1.5, '#e8b7a5', null] };
    const order = ['footway', 'path', 'cycleway', 'steps', 'track', 'service', 'living_street', 'pedestrian', 'unclassified', 'residential', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
    const scale = (b.span > 9 ? 1.5 : 1) * (sat ? .75 : 1);
    let cas = '', fil = '';
    for (const k of order) {
      const s = RS[k], list = L.roads[k]; if (!list) continue; if (sat && !s[2]) continue;
      const d = list.map(o => line(o.p, .6)).join('');
      if (!d) continue;
      if (s[2]) cas += `<path d="${d}" fill="none" stroke="${s[2]}" stroke-width="${(s[0] * scale + 2) * f}" stroke-linecap="round" stroke-linejoin="round"/>`;
      fil += `<path d="${d}" fill="none" stroke="${s[1]}" stroke-width="${s[0] * scale * f}" stroke-linecap="round" stroke-linejoin="round"${s[2] ? '' : ` stroke-dasharray="${3 * f} ${2.4 * f}"`}/>`;
    }
    h += cas + fil;
    if (L.rail.length) { const d = L.rail.map(p => line(p)).join(''); h += `<path d="${d}" fill="none" stroke="#b9aea3" stroke-width="${3 * f}"/><path d="${d}" fill="none" stroke="#ffffff" stroke-width="${1.6 * f}" stroke-dasharray="${5 * f} ${5 * f}"/>`; }
    // water
    h += L.coast.map(p => `<path d="${line(p)}" fill="none" stroke="#a6dcf2" stroke-width="${16 * f}" stroke-linecap="round" stroke-linejoin="round"/><path d="${line(p)}" fill="none" stroke="#7cc3e6" stroke-width="${2 * f}"/>`).join('');
    h += L.waterLine.map(o => `<path d="${line(o.p)}" fill="none" stroke="#7cc3e6" stroke-width="${(o.w + 2.4) * f}" stroke-linecap="round" stroke-linejoin="round"/><path d="${line(o.p)}" fill="none" stroke="#a6dcf2" stroke-width="${o.w * f}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    h += sorted(L.water).map(p => { const d = poly(p, .6 * f); return `<path d="${d}" fill="#a6dcf2" stroke="#7cc3e6" stroke-width="${2.2 * f}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#d2f0fb" stroke-width="${1.2 * f}" transform="translate(${1.6 * f} ${2 * f})" opacity=".9"/>`; }).join('');
    // waves
    let waves = '';
    for (const p of L.water) { const a = U.area(p), n = Math.min(14, Math.floor(a / (2200 * f * f))); waves += this.scatter(p, n, r, (x, y) => `<use href="#wv" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(f * (.8 + r() * .5)).toFixed(2)})"/>`); }
    h += waves;
    if (L.bridges.length) {
      const bw2 = o => (RS[o.k] || RS.residential)[0] * scale;
      h += L.bridges.map(o => `<path d="${line(o.p, .6)}" fill="none" stroke="#8d7b6e" stroke-width="${(bw2(o) + 4) * f}" stroke-linecap="butt" stroke-linejoin="round" opacity=".55"/>`).join('');
      h += L.bridges.map(o => `<path d="${line(o.p, .6)}" fill="none" stroke="${(RS[o.k] || RS.residential)[1] === '#e8b7a5' ? '#f3d9cc' : (RS[o.k] || RS.residential)[1]}" stroke-width="${bw2(o) * f}" stroke-linecap="butt" stroke-linejoin="round"/>`).join('');
    }
    // trees in greens
    let trees = '', tc = 0;
    const plant = (p, dens, kinds) => { const a = U.area(p), n = Math.min(70, Math.floor(a / (dens * f * f))); trees += this.scatter(p, n, r, (x, y) => { if (tc++ > 2200) return ''; const k = kinds[Math.floor(r() * kinds.length)]; return `<use href="#${k}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(f * (.75 + r() * .45)).toFixed(2)})"/>`; }); };
    for (const p of L.wood) plant(p, sat ? 700 : 260, ['tr2', 'tr1', 'tr2', 'tr3']);
    for (const p of L.green) plant(p, sat ? 1500 : 650, ['tr1', 'tr3', 'tr1', 'tr4', 'tr2']);
    const rows = []; for (const p of L.treeRows) for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), n = Math.floor(d / (9 * f)); for (let j = 0; j < n; j++) rows.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * j / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * j / n]); }
    const real = L.treePts.concat(rows).filter(q => q[0] > 0 && q[1] > 0 && q[0] < bw && q[1] < bh).sort((x, y) => x[1] - y[1]);
    const stepT = Math.max(1, Math.ceil(real.length / 2500));
    for (let i = 0; i < real.length; i += stepT) { const [x, y] = real[i]; trees += `<use href="#${r() < .8 ? 'tr1' : 'tr3'}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(f * (.5 + r() * .25)).toFixed(2)})"/>`; }
    // buildings (2.5D)
    const ROOF = [['#f7dccb', '#d9b49c'], ['#f4c9cc', '#d69ca1'], ['#ebe0cf', '#c9b79e'], ['#d8e4f2', '#a9bcd3'], ['#f7e4b3', '#d8bf7e'], ['#e3d6f0', '#b9a5d3']];
    const blds = L.bld.map(o => ({ p: U.simplify(o.p, .5), a: U.area(o.p), k: o.k })).filter(o => o.a > 6 && o.p.length > 3).sort((x, y) => y.a - x.a).slice(0, 4500);
    blds.sort((x, y) => Math.max(...x.p.map(q => q[1])) - Math.max(...y.p.map(q => q[1])));
    let bh2 = '';
    for (const o of (sat ? [] : blds)) {
      const hh = Math.max(1.6, Math.min(7, Math.sqrt(o.a) / 5)) * f, c = /church|cathedral|temple|mosque|shrine|chapel/.test(o.k) ? ['#e9a7a0', '#c27b74'] : /school|university|college|hospital|civic|public/.test(o.k) ? ['#f5d38c', '#cfa95c'] : /industrial|warehouse|garage/.test(o.k) ? ['#d7d9e0', '#a9acb8'] : ROOF[Math.floor(r() * ROOF.length)], pts = jit(o.p, .35 * f);
      const top = 'M' + pts.map(q => (q[0]).toFixed(1) + ',' + (q[1] - hh).toFixed(1)).join('L') + 'Z', base = 'M' + pts.map(U.f2).join('L') + 'Z';
      bh2 += `<path d="${base}" fill="${c[1]}" stroke="${c[1]}" stroke-width="${.8 * f}" stroke-linejoin="round"/><path d="${top}" fill="${c[0]}" stroke="#8d7b6e" stroke-width="${.7 * f}" stroke-linejoin="round"/>`;
    }
    h += bh2 + trees;
    // names of parks / water
    const named = L.names.filter(o => o.name).map(o => ({ ...o, a: U.area(o.p) })).filter(o => o.a > 9000 * f * f).sort((x, y) => y.a - x.a);
    const seen = new Set(), nb = [];
    for (const o of named) {
      if (seen.has(o.name) || nb.length > 14) continue;
      const cx = o.p.reduce((s, q) => s + q[0], 0) / o.p.length, cy = o.p.reduce((s, q) => s + q[1], 0) / o.p.length;
      if (!U.inPoly(cx, cy, o.p)) continue;
      const fs = 13 * f, w = U.tw(o.name, fs);
      if (nb.some(q => Math.abs(q[0] - cx) < (w + q[2]) / 2 + 6 && Math.abs(q[1] - cy) < fs * 1.6)) continue;
      seen.add(o.name); nb.push([cx, cy, w]);
      h += `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" font-size="${fs.toFixed(1)}" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700" fill="${o.kind === 'water' ? '#2f7fae' : '#3f7d3a'}" stroke="#fffdf7" stroke-width="${3 * f}" paint-order="stroke" stroke-linejoin="round" opacity=".9">${U.esc(o.name)}</text>`;
    }
    // road names along roads
    const rn = new Map();
    for (const k of ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'pedestrian']) for (const o of L.roads[k] || []) {
      if (!o.name) continue; const s = U.simplify(o.p, 2); let len = 0; for (let i = 1; i < s.length; i++) len += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
      const prev = rn.get(o.name); if (!prev || len > prev.len) rn.set(o.name, { s, len, k });
    }
    let defs = '', txt = '', ri = 0;
    for (const [name, o] of [...rn].sort((a, b) => b[1].len - a[1].len).slice(0, 36)) {
      const fs = (o.k === 'residential' || o.k === 'pedestrian' ? 9.5 : 11) * f;
      if (o.len < U.tw(name, fs) * 1.6 + 30 * f) continue;
      let s = o.s; if (s[0][0] > s[s.length - 1][0]) s = s.slice().reverse();
      const id = 'rn' + (ri++);
      defs += `<path id="${id}" d="${'M' + s.map(U.f2).join('L')}"/>`;
      txt += `<text font-size="${fs.toFixed(1)}" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700" fill="#4a3a30" stroke="#fffdf7" stroke-width="${2.6 * f}" paint-order="stroke" stroke-linejoin="round" dy="${(fs * .35).toFixed(1)}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${U.esc(name)}</textPath></text>`;
    }
    h += `<defs>${defs}</defs>${txt}</g>`;
    // sheet outline
    h += `<path d="${U.wline([[0, 0], [bw, 0], [bw, bh], [0, bh], [0, 0]], 'sheet' + seed, 3 * f, 40 * f)}" fill="none" stroke="${ink}" stroke-width="${2.4 * f}" stroke-linejoin="round"/>`;
    view.artG.innerHTML = h;
    view.art = { zRef, ox, oy, zMin: zRef - 1.5, zMax: Math.min(19, zRef + 2.5), b };
    return { zRef, counts: { roads: Object.values(L.roads).reduce((s, a) => s + a.length, 0), green: L.green.length + L.wood.length, water: L.water.length, buildings: blds.length } };
  },

  scatter(p, n, r, fn) {
    if (n <= 0) return '';
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    const pts = []; let tries = 0;
    while (pts.length < n && tries++ < n * 8) { const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0); if (U.inPoly(x, y, p)) pts.push([x, y]); }
    pts.sort((a, b) => a[1] - b[1]);
    return pts.map(q => fn(q[0], q[1])).join('');
  }
};

/* ---------- fast doodle map: satellite → soft cartoon blocks, no street data ---------- */
ART.quickSat = async function (b, zRef) {
  const zt = Math.min(18, zRef);
  const ox = U.wx(b.w, zt), oy = U.wy(b.n, zt), BW = Math.ceil(U.wx(b.e, zt) - ox), BH = Math.ceil(U.wy(b.s, zt) - oy);
  if (BW * BH > 6e6) return null;
  const big = document.createElement('canvas'); big.width = BW; big.height = BH;
  const bx = big.getContext('2d');
  const tx0 = Math.floor(ox / 256), tx1 = Math.floor((ox + BW) / 256), ty0 = Math.floor(oy / 256), ty1 = Math.floor((oy + BH) / 256);
  const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push(new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous'; const to = setTimeout(() => res(false), 12000);
    im.onload = () => { clearTimeout(to); bx.drawImage(im, tx * 256 - ox, ty * 256 - oy); res(true); };
    im.onerror = () => { clearTimeout(to); res(false); };
    im.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zt}/${ty}/${tx}`;
  }));
  const ok = (await Promise.all(jobs)).filter(Boolean).length;
  if (ok < jobs.length * .6) return null;
  // work at 1/3 size: big soft shapes, fast
  const q = 3, W = Math.max(2, Math.ceil(BW / q)), H = Math.max(2, Math.ceil(BH / q));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'high'; cx.drawImage(big, 0, 0, W, H);
  let img; try { img = cx.getImageData(0, 0, W, H); } catch (e) { return null; }
  const d = img.data, n = W * H, cls = new Uint8Array(n);
  // 0 water 1 green 2 sand 3 town-light 4 town
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = d[j], g = d[j + 1], bl = d[j + 2], l = .3 * r + .59 * g + .11 * bl;
    cls[i] = ((bl > r + 14 && bl >= g - 4 && l < 118) || (l < 48 && bl >= r + 2 && bl >= g - 8)) ? 0
      : (g > r + 3 && g > bl) ? 1
      : (r > g && g > bl && r - bl > 45 && l > 155) ? 2
      : l > 128 ? 3 : 4;
  }
  const smooth = (src, dst, R) => {
    const cnt = new Uint16Array(5);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      cnt.fill(0);
      for (let dy = -R; dy <= R; dy++) { const yy = Math.min(H - 1, Math.max(0, y + dy)) * W; for (let dx = -R; dx <= R; dx++) cnt[src[yy + Math.min(W - 1, Math.max(0, x + dx))]]++; }
      let best = src[y * W + x], bc = cnt[best]; for (let c = 0; c < 5; c++) if (cnt[c] > bc) { bc = cnt[c]; best = c; }
      dst[y * W + x] = best;
    }
  };
  const tmp = new Uint8Array(n); smooth(cls, tmp, 3); smooth(tmp, cls, 2);
  const PAL = [[163, 216, 232], [199, 228, 165], [243, 230, 191], [230, 241, 210], [230, 241, 210]];
  const EDGE = [[100, 179, 204], [169, 211, 132], null, null, null];
  const major = c => c <= 1 ? c : 3;
  const trees = [], waves = [], town = [], rr = U.rng('q' + b.w + b.n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, c = cls[i], j = i * 4, mc = major(c);
    const e = EDGE[c] && ((x + 1 < W && major(cls[i + 1]) !== mc) || (y + 1 < H && major(cls[i + W]) !== mc) || (x > 0 && major(cls[i - 1]) !== mc) || (y > 0 && major(cls[i - W]) !== mc));
    const col = e ? EDGE[c] : PAL[c];
    d[j] = col[0]; d[j + 1] = col[1]; d[j + 2] = col[2]; d[j + 3] = 255;
    if (!e && c === 1 && rr() < .012) trees.push([x * q * (zRef === zt ? 1 : 1), y * q]);
    if (!e && c === 0 && rr() < .004) waves.push([x * q, y * q]);
    if (c >= 3 && rr() < .003) town.push([x * q, y * q]);
  }
  cx.putImageData(img, 0, 0);
  const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
  if (!blob) return null;
  if (this._lastUrl) URL.revokeObjectURL(this._lastUrl);
  this._lastUrl = URL.createObjectURL(blob);
  const k = 2 ** (zRef - zt);
  const thin = (pts, minD, max) => { const out = []; for (const p of pts) { if (out.length >= max) break; if (out.every(o => Math.abs(o[0] - p[0]) + Math.abs(o[1] - p[1]) > minD)) out.push(p); } return out.map(p => [p[0] * k, p[1] * k]); };
  return { url: this._lastUrl, trees: thin(trees, 26, 140), waves: thin(waves, 60, 40), town: thin(town, 110, 14) };
};

ART.quick = function (view, b, seed, sat) {
  const zRef = this.zref(view, b);
  const ox = U.wx(b.w, zRef), oy = U.wy(b.n, zRef), bw = U.wx(b.e, zRef) - ox, bh = U.wy(b.s, zRef) - oy;
  const f = Math.max(.6, Math.min(1.3, 2 ** (zRef - 15.5)));
  const edge = U.wline([[0, 0], [bw, 0], [bw, bh], [0, bh], [0, 0]], 'sheet' + seed, 3 * f, 40 * f);
  let h = `<defs><clipPath id="sheet"><path d="${edge}"/></clipPath>
    <filter id="soft" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="0" dy="${4 * f}" stdDeviation="${4 * f}" flood-color="#6b5a4a" flood-opacity=".25"/></filter>
    <g id="tr1"><ellipse cx="1" cy="1" rx="6" ry="2.2" fill="#000" opacity=".13"/><rect x="-1.1" y="-5" width="2.2" height="6" rx="1" fill="#9b6b45"/><circle cy="-9" r="7" fill="#7ccf6b" stroke="#4e9a49" stroke-width="1.2"/><circle cx="-2.4" cy="-11.4" r="2.4" fill="#a8e690"/></g>
    <g id="tr3"><ellipse cx="1" cy="1" rx="8" ry="2.4" fill="#000" opacity=".13"/><circle cx="-4" cy="-4" r="5" fill="#9bd96f" stroke="#5c9f45" stroke-width="1.1"/><circle cx="4" cy="-4.5" r="5" fill="#9bd96f" stroke="#5c9f45" stroke-width="1.1"/><circle cy="-8" r="5.5" fill="#b5e584" stroke="#5c9f45" stroke-width="1.1"/></g>
    <g id="tr4"><ellipse cx="1" cy="1" rx="6" ry="2.2" fill="#000" opacity=".13"/><rect x="-1.1" y="-5" width="2.2" height="6" rx="1" fill="#9b6b45"/><circle cy="-9" r="6.5" fill="#f6b7c8" stroke="#d987a0" stroke-width="1.2"/></g>
    <path id="wv" d="M-9,0q2.25-3.2 4.5,0t4.5,0 4.5,0 4.5,0" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>
    <filter id="wash" x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation="${(1.6 * 2 ** (zRef - Math.min(18, zRef))).toFixed(1)}"/><feComponentTransfer><feFuncA type="discrete" tableValues="1"/></feComponentTransfer></filter></defs>`;
  h += `<rect x="${-bw}" y="${-bh}" width="${bw * 3}" height="${bh * 3}" fill="#f3efe2"/><path d="${edge}" fill="#e6f1d2" filter="url(#soft)"/><g clip-path="url(#sheet)">`;
  if (sat) {
    h += `<image href="${sat.url}" x="0" y="0" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" preserveAspectRatio="none" filter="url(#wash)"/><g id="artRoads"></g>`;
    const r = U.rng(seed), kinds = ['tr1', 'tr3', 'tr1', 'tr4'];
    h += sat.waves.map(([x, y]) => `<use href="#wv" transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${(f * 1.1).toFixed(2)})"/>`).join('');
    // decorations: a few willows, a gazebo and a playground on greens, small houses in town
    const sprite = (name, x, y, w) => `<image href="assets/b/${name}.webp" x="${(x - w / 2).toFixed(0)}" y="${(y - w).toFixed(0)}" width="${w.toFixed(0)}" height="${w.toFixed(0)}" preserveAspectRatio="xMidYMax meet"/>`;
    const items = [];
    sat.trees.forEach((p, i) => {
      const k = i % 9 === 4 ? 'willow' : (r() < .45 ? 'pine' : 'roundtree'), w = (k === 'willow' ? 30 : 20) * f * (.85 + r() * .35);
      items.push({ y: p[1], s: sprite(k, p[0], p[1], w) });
    });
    const greenDeco = ['gazebo', 'flowerbed', 'playground', 'pond', 'flowerbed'];
    sat.trees.filter((p, i) => i % 9 === 7).slice(0, 5).forEach((p, i) => items.push({ y: p[1] + 1, s: sprite(greenDeco[i], p[0] + 14 * f, p[1], (greenDeco[i] === 'flowerbed' ? 30 : 40) * f) }));
    const houses = ['house', 'cottage', 'townhouses', 'house', 'apartment', 'school', 'house', 'townhouses'];
    sat.town.forEach((p, i) => items.push({ y: p[1], s: sprite(houses[i % houses.length], p[0], p[1], (houses[i % houses.length] === 'school' ? 44 : 34) * f) }));
    h += items.sort((a, c) => a.y - c.y).map(o => o.s).join('');
  }
  if (!sat) h += `<g id="artRoads"></g>`;
  h += `</g><path d="${edge}" fill="none" stroke="#2b2225" stroke-width="${2.4 * f}" stroke-linejoin="round"/>`;
  view.artG.innerHTML = h;
  view.art = { zRef, ox, oy, zMin: zRef - 1.5, zMax: Math.min(19, zRef + 2), b };
};

/* main roads only, drawn white with a soft border, trees lined along them */
ART.fetchRoads = async function (b) {
  const kinds = b.span > 12 ? 'motorway|trunk|primary' : b.span > 3.2 ? 'motorway|trunk|primary|secondary|tertiary' : 'motorway|trunk|primary|secondary|tertiary|residential|unclassified|pedestrian';
  const bb = `(${b.s.toFixed(5)},${b.w.toFixed(5)},${b.n.toFixed(5)},${b.e.toFixed(5)})`;
  const q = `[out:json][timeout:20];(way["highway"~"^(${kinds})$"]["tunnel"!="yes"]${bb};way["waterway"~"^(river|canal)$"]${bb};);out geom qt;`;
  if (this.mem.has(q)) return this.mem.get(q);
  const c = await this.cacheGet(q); if (c) { this.mem.set(q, c); return c; }
  for (const ep of this.endpoints) {
    try {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      clearTimeout(to); if (!r.ok) continue;
      const j = await r.json(); this.mem.set(q, j); this.cachePut(q, j); return j;
    } catch (e) {}
  }
  return null;
};
ART.drawRoads = function (view, data) {
  const g = view.artG.querySelector('#artRoads'); if (!g || !view.art || !data) return;
  const { zRef, ox, oy } = view.art, f = Math.max(.6, Math.min(1.3, 2 ** (zRef - 15.5)));
  const P = geo => geo.map(c => [U.wx(c.lon, zRef) - ox, U.wy(c.lat, zRef) - oy]);
  const W = { motorway: 8, trunk: 8, primary: 7, secondary: 6, tertiary: 5, residential: 3.4, unclassified: 3.4, pedestrian: 3 };
  const order = ['pedestrian', 'unclassified', 'residential', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
  const by = {}, named = new Map(), rivers = [];
  for (const el of data.elements || []) {
    if (!el.geometry) continue; const t = el.tags || {}, pts = U.simplify(P(el.geometry), .8);
    if (t.waterway) { rivers.push(pts); continue; }
    (by[t.highway] = by[t.highway] || []).push(pts);
    if (t.name && W[t.highway] >= 5) { let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); const pr = named.get(t.name); if (!pr || len > pr.len) named.set(t.name, { pts, len, k: t.highway }); }
  }
  const d = a => a.filter(p => p.length > 1).map(p => 'M' + p.map(U.f2).join('L')).join('');
  let h = rivers.length ? `<path d="${d(rivers)}" fill="none" stroke="#64b3cc" stroke-width="${9 * f}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d(rivers)}" fill="none" stroke="#a3d8e8" stroke-width="${6 * f}" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  for (const k of order) if (by[k]) h += `<path d="${d(by[k])}" fill="none" stroke="#cfd9bd" stroke-width="${(W[k] + 2.4) * f}" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (const k of order) if (by[k]) h += `<path d="${d(by[k])}" fill="none" stroke="#ffffff" stroke-width="${W[k] * f}" stroke-linecap="round" stroke-linejoin="round"/>`;
  // trees lined along the bigger roads
  const r = U.rng('rows'), trees = [], step = 46 * f;
  for (const k of ['primary', 'secondary', 'trunk']) for (const p of by[k] || []) {
    let acc = r() * step;
    for (let i = 1; i < p.length && trees.length < 90; i++) {
      const [x1, y1] = p[i - 1], [x2, y2] = p[i], L = Math.hypot(x2 - x1, y2 - y1); if (!L) continue;
      const nx = -(y2 - y1) / L, ny = (x2 - x1) / L;
      for (; acc < L; acc += step) { const u = acc / L, side = trees.length % 2 ? 1 : -1, off = (W[k] / 2 + 6) * f * side; trees.push([x1 + (x2 - x1) * u + nx * off, y1 + (y2 - y1) * u + ny * off]); }
      acc -= L;
    }
  }
  const tw = 15 * f;
  h += trees.sort((a, c) => a[1] - c[1]).map(([x, y]) => `<image href="assets/b/roundtree.webp" x="${(x - tw / 2).toFixed(0)}" y="${(y - tw).toFixed(0)}" width="${tw.toFixed(0)}" height="${tw.toFixed(0)}"/>`).join('');
  // a few road names
  let defs = '', txt = '', i = 0;
  for (const [name, o] of [...named].sort((a, c) => c[1].len - a[1].len).slice(0, 14)) {
    const fs = 10.5 * f; if (o.len < U.tw(name, fs) * 1.5 + 30 * f) continue;
    let pts = o.pts; if (pts[0][0] > pts[pts.length - 1][0]) pts = pts.slice().reverse();
    defs += `<path id="rd${i}" d="${'M' + pts.map(U.f2).join('L')}"/>`;
    txt += `<text font-size="${fs.toFixed(1)}" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700" fill="#7b8a6a" dy="${(fs * .35).toFixed(1)}"><textPath href="#rd${i++}" startOffset="50%" text-anchor="middle">${U.esc(name)}</textPath></text>`;
  }
  g.innerHTML = h + `<defs>${defs}</defs>` + txt;
};

/* little illustrated landmarks for stops (screen space, base at 0,0) */
const LANDMARK = {
  museum: `<ellipse cx="0" cy="2" rx="25" ry="5" fill="#000" opacity=".14"/><path d="M-23,0h46v-5h-46z" fill="#eadfcd" stroke="#3b2f33" stroke-width="1.6" stroke-linejoin="round"/><rect x="-19" y="-24" width="38" height="19" fill="#fffaf0" stroke="#3b2f33" stroke-width="1.6"/><path d="M-13,-22v15M-6.5,-22v15M0,-22v15M6.5,-22v15M13,-22v15" stroke="#c9b49a" stroke-width="3"/><path d="M-24,-24L0,-38L24,-24Z" fill="#7cc3ea" stroke="#3b2f33" stroke-width="1.6" stroke-linejoin="round"/><circle cy="-29" r="2.5" fill="#fffaf0" stroke="#3b2f33" stroke-width="1.2"/>`,
  food: `<ellipse cx="0" cy="2" rx="23" ry="5" fill="#000" opacity=".14"/><rect x="-19" y="-24" width="38" height="24" rx="2" fill="#fff4e0" stroke="#3b2f33" stroke-width="1.6"/><rect x="-4" y="-13" width="8" height="13" fill="#c98a5b" stroke="#3b2f33" stroke-width="1.3"/><rect x="-15" y="-12" width="8" height="7" fill="#bfe6f5" stroke="#3b2f33" stroke-width="1.2"/><rect x="7" y="-12" width="8" height="7" fill="#bfe6f5" stroke="#3b2f33" stroke-width="1.2"/><path d="M-22,-24h44l-2,8q-3.7,4-7.3,0q-3.7,4-7.3,0q-3.7,4-7.4,0q-3.7,4-7.3,0q-3.7,4-7.3,0q-3.7,4-7.4,0z" fill="#ff8a5c" stroke="#3b2f33" stroke-width="1.6" stroke-linejoin="round"/><path d="M-12.6,-24v8M-1.8,-24v8M9,-24v8" stroke="#fff" stroke-width="3.4"/><path d="M-10,-34h20v7h-20z" fill="#fff" stroke="#3b2f33" stroke-width="1.4"/><path d="M-5,-30.5h10" stroke="#ff8a5c" stroke-width="2" stroke-linecap="round"/>`,
  shop: `<ellipse cx="0" cy="2" rx="27" ry="5" fill="#000" opacity=".14"/><rect x="-24" y="-26" width="48" height="26" rx="2" fill="#f4ecff" stroke="#3b2f33" stroke-width="1.6"/><rect x="-24" y="-30" width="48" height="6" fill="#a874ff" stroke="#3b2f33" stroke-width="1.6"/><rect x="-6" y="-14" width="12" height="14" fill="#bfe6f5" stroke="#3b2f33" stroke-width="1.3"/><path d="M0,-14v14" stroke="#3b2f33" stroke-width="1"/><rect x="-20" y="-20" width="10" height="8" fill="#bfe6f5" stroke="#3b2f33" stroke-width="1.2"/><rect x="10" y="-20" width="10" height="8" fill="#bfe6f5" stroke="#3b2f33" stroke-width="1.2"/><path d="M-7,-42h14l-1.5,10h-11z" fill="#ffd166" stroke="#3b2f33" stroke-width="1.4" stroke-linejoin="round"/><path d="M-3,-42v-2a3,3 0 0 1 6,0v2" fill="none" stroke="#3b2f33" stroke-width="1.4"/>`,
  sight: `<ellipse cx="0" cy="2" rx="25" ry="5" fill="#000" opacity=".14"/><path d="M-20,0h40v-4h-40z" fill="#d9cbb5" stroke="#3b2f33" stroke-width="1.5"/><rect x="-15" y="-24" width="4.5" height="20" fill="#e2574c" stroke="#3b2f33" stroke-width="1.4"/><rect x="10.5" y="-24" width="4.5" height="20" fill="#e2574c" stroke="#3b2f33" stroke-width="1.4"/><path d="M-12,-21h24" stroke="#3b2f33" stroke-width="1.2"/><path d="M-25,-23q4,-1 6,-6l3,-6h32l3,6q2,5 6,6q-25,-3 -50,0z" fill="#3fae8f" stroke="#3b2f33" stroke-width="1.6" stroke-linejoin="round"/><path d="M-12,-35q12,-9 24,0" fill="#3fae8f" stroke="#3b2f33" stroke-width="1.6"/><circle cy="-41" r="2.3" fill="#ffd166" stroke="#3b2f33" stroke-width="1.2"/>`,
  hotel: `<ellipse cx="0" cy="2" rx="23" ry="5" fill="#000" opacity=".14"/><rect x="-17" y="-22" width="34" height="22" fill="#ffe7a8" stroke="#3b2f33" stroke-width="1.6"/><path d="M-22,-21L0,-38L22,-21Z" fill="#f08a6c" stroke="#3b2f33" stroke-width="1.6" stroke-linejoin="round"/><rect x="9" y="-37" width="5" height="9" fill="#c98a5b" stroke="#3b2f33" stroke-width="1.3"/><rect x="-4" y="-12" width="8" height="12" rx="3" fill="#c98a5b" stroke="#3b2f33" stroke-width="1.3"/><rect x="-14" y="-17" width="7" height="7" fill="#bfe6f5" stroke="#3b2f33" stroke-width="1.2"/><rect x="7" y="-17" width="7" height="7" fill="#bfe6f5" stroke="#3b2f33" stroke-width="1.2"/><path d="M-2,-27a2,2 0 0 1 4,0c0,2-2,3-2,3s-2,-1-2,-3" fill="#ff6f9c"/>`,
  other: `<ellipse cx="0" cy="2" rx="16" ry="4" fill="#000" opacity=".14"/><path d="M0,0v-36" stroke="#9b6b45" stroke-width="3" stroke-linecap="round"/><path d="M1,-36l18,6-18,6z" fill="#ff6f9c" stroke="#3b2f33" stroke-width="1.5" stroke-linejoin="round"/><rect x="-14" y="-20" width="26" height="9" rx="2" fill="#fff4e0" stroke="#3b2f33" stroke-width="1.4"/>`
};

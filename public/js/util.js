/* shared helpers */
const U = {};
U.$ = s => document.querySelector(s);
U.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
U.id6 = () => Math.random().toString(36).slice(2, 9);
U.pad = n => String(n).padStart(2, '0');
U.toMin = s => { const [h, m] = String(s || '09:00').split(':').map(Number); return h * 60 + (m || 0); };
U.fmt = m => { m = Math.round(m); const d = Math.floor(m / 1440); m -= d * 1440; return U.pad(Math.floor(m / 60)) + ':' + U.pad(m % 60) + (d ? '⁺¹' : ''); };
U.hasXY = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);
U.localISO = d => d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate());
U.km = (a, b) => { const R = 6371, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lng - a.lng) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
U.sleep = ms => new Promise(r => setTimeout(r, ms));

/* language: 'zh' or 'en'. U.t('中文 {0}', x) returns the English entry from U.EN when lang is en */
U.lang = (() => { try { const l = localStorage.getItem('tdlang'); if (l) return l; } catch (e) {} return /^zh/i.test(navigator.language || '') ? 'zh' : 'en'; })();
U.EN = {};
U.t = (zh, ...a) => { let s = U.lang === 'en' ? (U.EN[zh] ?? zh) : zh; a.forEach((v, i) => { s = s.split('{' + i + '}').join(v); }); return s; };
const cat = (zh, c) => ({ zh, c, get n() { return U.t(zh); } });
U.CATS = {food:cat('吃','#ff8a5c'),shop:cat('逛','#a874ff'),sight:cat('景','#36b37e'),museum:cat('馆','#3aa6e0'),hotel:cat('住','#efa52a'),other:cat('其他','#9aa0a6')};
U.STAY = {food:75,shop:90,sight:120,museum:150,hotel:0,other:60};
U.DAYC = ['#ff6f9c','#3aa6e0','#ff9f43','#36b37e','#9b7bff','#d9a400','#ef5b5b'];
U.dayColor = i => U.DAYC[i % U.DAYC.length];

/* Web Mercator: world pixels at zoom z (256px tiles) */
U.wx = (lng, z) => (lng + 180) / 360 * 256 * 2 ** z;
U.wy = (lat, z) => { const s = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };
U.lng = (x, z) => x / (256 * 2 ** z) * 360 - 180;
U.lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / (256 * 2 ** z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };

/* seeded random + hand-drawn paths */
U.rng = seed => { let a = 7; for (const ch of String(seed)) a = (a * 31 + ch.charCodeAt(0)) | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
U.f2 = p => p[0].toFixed(1) + ',' + p[1].toFixed(1);
U.smooth = o => { if (o.length < 3) return 'M' + o.map(U.f2).join('L'); let d = 'M' + U.f2(o[0]); for (let i = 1; i < o.length - 1; i++) d += 'Q' + U.f2(o[i]) + ' ' + U.f2([(o[i][0] + o[i + 1][0]) / 2, (o[i][1] + o[i + 1][1]) / 2]); return d + 'L' + U.f2(o[o.length - 1]); };
U.wline = (pts, seed, amp = 1.4, step = 16) => { const r = U.rng(seed), o = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, n = Math.max(1, Math.round(L / step)); for (let j = 0; j < n; j++) { const t = j / n, q = (r() - .5) * 2 * amp; o.push([a[0] + dx * t - dy / L * q, a[1] + dy * t + dx / L * q]); } } o.push(pts[pts.length - 1]); return U.smooth(o); };
U.wcircle = (cx, cy, R, seed, j = .07) => { const r = U.rng(seed), o = [], a0 = r() * 6.28, n = 16; for (let i = 0; i <= n + 1; i++) { const a = a0 + i / n * 6.6, rr = R * (1 + (r() - .5) * j); o.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } return U.smooth(o); };
U.pinPath = (x, y, seed) => { const r = U.rng(seed), cy = y - 24, R = 13, o = [[x, y]]; for (let a = 125; a <= 415; a += 18) { const rr = R * (1 + (r() - .5) * .08), t = a * Math.PI / 180; o.push([x + Math.cos(t) * rr, cy + Math.sin(t) * rr]); } o.push([x, y]); return U.smooth(o) + 'Z'; };
U.GLYPH = {food:'M-4,-6v4.5a2,2 0 0 0 4,0v-4.5M-2,-1.5v8M3.5,-6c-2,1.5-2,5.5,0,6.5v6',shop:'M-5,-2h10l-1,8h-8zM-2.5,-2v-1.5a2.5,2.5 0 0 1 5,0v1.5',sight:'M-6.5,5.5l4.5-8 3,4.5 2-3 3.5,6.5z',museum:'M-6.5,-2.5l6.5-4 6.5,4zM-4.5,-1v5.5M-1.5,-1v5.5M1.5,-1v5.5M4.5,-1v5.5M-6.5,5.5h13',hotel:'M-6.5,0l6.5-6 6.5,6M-4.5,-1.5v7h9v-7M-1.2,5.5v-3.5h2.4v3.5',other:'M0,-6l1.8,4 4.2,.4-3.2,2.8 1,4.2-3.8-2.2-3.8,2.2 1-4.2-3.2-2.8 4.2-.4z'};
U.STAR = 'M0,-9l2.6,5.6 6.1,.7-4.5,4.2 1.2,6-5.4-3-5.4,3 1.2-6-4.5-4.2 6.1-.7z';
U.MI = {walk:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="13" cy="4" r="2"/><path d="M11 21l2-6-3-3 1-5 4 3h3M9 12l-3 2M13 15l3 6"/></svg>',transit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l2-4M16 21l-2-4"/></svg>',drive:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 16v-4l2-5h14l2 5v4zM3 12h18"/><circle cx="7.5" cy="16.5" r="2"/><circle cx="16.5" cy="16.5" r="2"/></svg>'};
U.dist = km => U.lang === 'en' ? (km * 0.621371).toFixed(1) + ' mi' : km.toFixed(1) + ' km';
U.MN = { get walk() { return U.t('步行'); }, get transit() { return U.t('公交/地铁'); }, get drive() { return U.t('开车'); } };
U.GM = {walk:'walking',transit:'transit',drive:'driving'};
U.gmRoute = (a, b, m) => `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=${U.GM[m]}`;
U.meas = document.createElement('canvas').getContext('2d');
U.tw = (s, px) => { U.meas.font = '700 ' + px + 'px Gaegu, "Xiaolai SC", sans-serif'; return U.meas.measureText(s).width; };

/* Douglas-Peucker */
U.simplify = (pts, tol) => {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]], t2 = tol * tol;
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1e-9;
    for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((pts[i][0] - x1) * dx + (pts[i][1] - y1) * dy) / L)); const ex = x1 + t * dx - pts[i][0], ey = y1 + t * dy - pts[i][1], d = ex * ex + ey * ey; if (d > md) { md = d; mi = i; } }
    if (md > t2 && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
};
U.inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if (((P[i][1] > y) !== (P[j][1] > y)) && (x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0])) c = !c; } return c; };
U.area = P => { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]); return Math.abs(s / 2); };

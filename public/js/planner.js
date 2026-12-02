/* Legs (real routes from the free FOSSGIS OSRM servers, cached) + itinerary planning */
const LEGS = {
  map: {},
  load() { try { this.map = JSON.parse(localStorage.getItem('tdlegs') || '{}'); } catch (e) { this.map = {}; } },
  save() {
    const ks = Object.keys(this.map);
    if (ks.length > 400) ks.sort((a, b) => this.map[a].t - this.map[b].t).slice(0, ks.length - 400).forEach(k => delete this.map[k]);
    try { localStorage.setItem('tdlegs', JSON.stringify(this.map)); } catch (e) {}
  },
  key(a, b, mode) { return mode + '|' + a.lat.toFixed(5) + ',' + a.lng.toFixed(5) + '|' + b.lat.toFixed(5) + ',' + b.lng.toFixed(5); },
  est(a, b, mode) {
    const d = U.km(a, b) * 1.3; let m, min;
    if (d <= 1.2 || (mode === 'walk' && d <= 2.5)) { m = 'walk'; min = d / 4.5 * 60; }
    else if (mode === 'drive') { m = 'drive'; min = 6 + d / (d > 15 ? 55 : 25) * 60; }
    else { m = 'transit'; min = 8 + d / (d > 25 ? 35 : 18) * 60; }
    return { km: d, min: Math.max(3, Math.round(min / 5) * 5), m, est: true };
  },
  get(a, b, mode) { return this.map[this.key(a, b, mode)] || this.est(a, b, mode); },
  async fetch(a, b, mode) {
    const k = this.key(a, b, mode); if (this.map[k]) return this.map[k];
    const e = this.est(a, b, mode), prof = e.m === 'walk' ? 'foot' : 'car';
    const url = `https://routing.openstreetmap.de/routed-${prof}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
    const r = await fetch(url); if (!r.ok) throw new Error('route ' + r.status);
    const j = await r.json(); const rt = j.routes && j.routes[0]; if (!rt) throw new Error('no route');
    const km = rt.distance / 1000; let min;
    if (e.m === 'walk') min = rt.duration / 60;
    else if (e.m === 'drive') min = rt.duration / 60 * 1.25 + 5;
    else min = 10 + km / (km > 25 ? 35 : 18) * 60;
    const g = U.simplify((rt.geometry.coordinates || []).map(c => [c[0], c[1]]), .00004).map(c => [+c[1].toFixed(5), +c[0].toFixed(5)]);
    const v = { km, min: Math.max(2, Math.round(min / 5) * 5), m: e.m, g, transitEst: e.m === 'transit', t: Date.now() };
    this.map[k] = v; return v;
  }
};
LEGS.load();

const PLAN = {
  base(t) { return t.places.find(p => p.cat === 'hotel' && U.hasXY(p)); },
  sched(t, ids, est) {
    const byId = Object.fromEntries(t.places.map(p => [p.id, p])), base = this.base(t), L = est ? LEGS.est.bind(LEGS) : LEGS.get.bind(LEGS);
    let now = U.toMin(t.dayStart), prev = base, out = [], travel = 0, dist = 0;
    for (const id of ids) {
      const p = byId[id]; if (!p || !U.hasXY(p)) continue;
      const l = prev ? L(prev, p, t.mode) : null; if (l) { now += l.min; travel += l.min; dist += l.km; }
      out.push({ p, prev, legIn: l, start: now, end: now + (+p.stay || 0) }); now += (+p.stay || 0); prev = p;
    }
    const back = base && prev && prev !== base ? L(prev, base, t.mode) : null;
    if (back) { dist += back.km; travel += back.min; }
    return { stops: out, back, base, end: now + (back ? back.min : 0), travel, dist };
  },
  order(t, ids) {
    if (ids.length < 2) return [...ids];
    const byId = Object.fromEntries(t.places.map(p => [p.id, p])), base = this.base(t), km = U.km;
    const pts = ids.map(id => byId[id]).filter(U.hasXY);
    let start = base;
    if (!start) { const c = { lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length }; start = pts.reduce((a, b) => km(c, b) > km(c, a) ? b : a); }
    let rest = pts.filter(p => p !== start), seq = base ? [] : [start], at = start;
    while (rest.length) { let bi = 0; rest.forEach((p, i) => { if (km(at, p) < km(at, rest[bi])) bi = i; }); at = rest[bi]; seq.push(at); rest.splice(bi, 1); }
    const full = s => base ? [base, ...s, base] : s, len = a => a.reduce((s, p, i) => i ? s + km(a[i - 1], p) : 0, 0);
    for (let imp = true, n = 0; imp && n < 50; n++) {
      imp = false;
      for (let i = base ? 0 : 1; i < seq.length - 1; i++) for (let j = i + 1; j < seq.length; j++) {
        const nx = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)];
        if (len(full(nx)) < len(full(seq)) - 1e-6) { seq = nx; imp = true; }
      }
    }
    let res = seq.map(p => p.id);
    const cost = o => { const s = this.sched(t, o, true); let pen = 0; for (const x of s.stops) if (x.p.cat === 'food') { const d = Math.min(Math.abs(x.start - 735), Math.abs(x.start - 1110)); if (d > 45) pen += (d - 45) * .6; } return s.travel + pen; };
    for (const f of res.filter(id => byId[id].cat === 'food')) {
      const wo = res.filter(id => id !== f); let best = res, bc = cost(res);
      for (let k = 0; k <= wo.length; k++) { const o = [...wo.slice(0, k), f, ...wo.slice(k)]; const c = cost(o); if (c < bc - 1) { bc = c; best = o; } }
      res = best;
    }
    return res;
  },
  /* seed-and-grow: each day starts at the farthest unassigned place and pulls in its neighbours */
  make(t) {
    const N = Math.max(1, +t.days || 1), cap = U.toMin(t.dayEnd) - U.toMin(t.dayStart), km = U.km;
    const base = this.base(t), P = t.places.filter(p => U.hasXY(p) && p.cat !== 'hotel');
    const D = Array.from({ length: N }, () => []), fixed = new Set();
    for (const p of P) if (p.day > 0 && p.day <= N) { D[p.day - 1].push(p); fixed.add(p.id); }
    let rest = P.filter(p => !fixed.has(p.id));
    const fits = d => this.sched(t, this.order(t, d.map(p => p.id)), true).end - U.toMin(t.dayStart) <= cap;
    const near = (d, p) => Math.min(...d.map(q => km(q, p)));
    const idx = [...D.keys()].sort((a, b) => D[b].length - D[a].length);
    for (const i of idx) {
      const d = D[i];
      if (!d.length && rest.length) {
        const ref = base || { lat: rest.reduce((s, p) => s + p.lat, 0) / rest.length, lng: rest.reduce((s, p) => s + p.lng, 0) / rest.length };
        const seed = rest.reduce((a, b) => km(ref, b) > km(ref, a) ? b : a); d.push(seed); rest = rest.filter(p => p !== seed);
      }
      const left = N - idx.indexOf(i) - 1, share = Math.ceil((rest.length + d.length) / (left + 1)) + 1;
      while (rest.length && d.length && d.length < share + 3) {
        const cand = [...rest].sort((a, b) => near(d, a) - near(d, b)).slice(0, 3);
        const ok = cand.find(p => fits([...d, p])); if (!ok) break;
        if (left > 0 && d.length >= share && near(d, ok) > 6) break;
        d.push(ok); rest = rest.filter(p => p !== ok);
      }
    }
    const dropped = [];
    rest.sort((a, b) => b.must - a.must);
    for (const p of rest) {
      const o2 = [...D.keys()].sort((a, b) => (D[a].length ? near(D[a], p) : 99) - (D[b].length ? near(D[b], p) : 99));
      let i = o2.find(i => fits([...D[i], p]));
      if (i === undefined && p.must) {
        for (const j of o2) {
          const nm = D[j].filter(q => !q.must && !fixed.has(q.id));
          const sw = nm.find(q => fits([...D[j].filter(x => x !== q), p]));
          if (sw) { D[j] = D[j].filter(x => x !== sw); dropped.push(sw.id); i = j; break; }
        }
        if (i === undefined) i = o2[0];
      }
      if (i === undefined) dropped.push(p.id); else D[i].push(p);
    }
    t.plan = { days: D.map(d => this.order(t, d.map(p => p.id))), dropped };
  },
  /* all legs used by the current plan */
  pairs(t, onlyDay) {
    if (!t.plan) return [];
    const byId = Object.fromEntries(t.places.map(p => [p.id, p])), base = this.base(t), out = [];
    t.plan.days.forEach((ids, di) => {
      if (di >= t.days || (onlyDay != null && onlyDay >= 0 && di !== onlyDay)) return;
      const seq = [...(base ? [base] : []), ...ids.map(id => byId[id]).filter(U.hasXY), ...(base ? [base] : [])];
      for (let i = 1; i < seq.length; i++) if (seq[i] !== seq[i - 1]) out.push([seq[i - 1], seq[i]]);
    });
    return out;
  }
};

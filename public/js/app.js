/* App: state, panel UI, overlay drawing, search, route + hand-drawn map loading */
(() => {
const { $, esc, CATS, STAY } = U;
const WK = () => U.lang === 'en' ? ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'] : [...'日一二三四五六'].map(c => '周' + c);
const MODES = { get walk() { return U.t('步行优先'); }, get transit() { return U.t('公交地铁'); }, get drive() { return U.t('开车'); } };
const KEY = 'tripdoodle2';

/* ---------- state ---------- */
function demo() {
  const P = (name, address, lat, lng, cat, must, remark) => ({ id: U.id6(), name: U.t(name), address, lat, lng, cat, must: !!must, stay: STAY[cat], day: 0, remark: remark ? U.t(remark) : '' });
  const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  return { id: U.id6(), name: U.t('纽约 + 长岛 3 日（示例）'), start: U.localISO(d), days: 3, dayStart: '09:30', dayEnd: '21:00', mode: 'transit', plan: null, places: [
    P('Flushing 住处', 'Flushing, Queens, NY', 40.7590, -73.8303, 'hotel', 0, '每天从这里出发、晚上回来'),
    P('大都会艺术博物馆', '1000 5th Ave, New York, NY', 40.7794, -73.9632, 'museum', 1, '埃及馆丹铎神庙、屋顶花园'),
    P('中央公园 Bethesda Terrace', 'Central Park, New York, NY', 40.7740, -73.9708, 'sight', 0, '喷泉和拱廊拍照'),
    P('MoMA', '11 W 53rd St, New York, NY', 40.7614, -73.9776, 'museum', 0, '星月夜、睡莲'),
    P("Katz's Delicatessen", '205 E Houston St, New York, NY', 40.7223, -73.9874, 'food', 1, 'Pastrami 三明治，一份两人分'),
    P('Chelsea Market', '75 9th Ave, New York, NY', 40.7424, -74.0061, 'food', 0, '龙虾卷、tacos'),
    P('High Line', 'New York, NY', 40.7480, -74.0048, 'sight', 0, '从 Gansevoort St 走到 Hudson Yards'),
    P('布鲁克林大桥', 'Brooklyn Bridge, New York, NY', 40.7061, -73.9969, 'sight', 1, '从曼哈顿走去布鲁克林，傍晚光最好'),
    P('DUMBO', 'Washington St, Brooklyn, NY', 40.7033, -73.9894, 'sight', 0, 'Washington St 拍桥洞'),
    P('New World Mall 美食广场', '136-20 Roosevelt Ave, Flushing, NY', 40.7579, -73.8297, 'food', 0, '地下美食城，拉面、凉皮'),
    P('Roosevelt Field Mall', '630 Old Country Rd, Garden City, NY', 40.7380, -73.6133, 'shop', 0, ''),
    P('Jones Beach', 'Wantagh, NY', 40.5944, -73.5101, 'sight', 0, '冬天风大，看海就好'),
    P('Tanger Outlets Deer Park', '152 The Arches Cir, Deer Park, NY', 40.7666, -73.3005, 'shop', 0, '')] };
}
const S = { trips: [], cur: null, tab: 'plan', sel: null, dayF: -1, results: [], q: '', pick: false };
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.trips && s.trips.length) { S.trips = s.trips; S.cur = s.cur; } } catch (e) {}
if (!S.trips.length) { const t = demo(); S.trips = [t]; S.cur = t.id; }
const cur = () => S.trips.find(t => t.id === S.cur) || S.trips[0];
function save() { try { localStorage.setItem(KEY, JSON.stringify({ trips: S.trips, cur: S.cur })); $('#sync').textContent = U.t('已保存在这台设备 ✓'); } catch (e) { $('#sync').textContent = U.t('保存失败（存储满了？）'); } }
const byIdOf = t => Object.fromEntries(t.places.map(p => [p.id, p]));
function dayDate(t, i) { const [y, m, d] = (t.start || U.localISO(new Date())).split('-').map(Number); const x = new Date(y, m - 1, d + i); const w = WK()[x.getDay()], md = (x.getMonth() + 1) + '/' + x.getDate(); return U.lang === 'en' ? w + ' ' + md : md + ' ' + w; }

/* ---------- building icons for the doodle map ---------- */
const ICONS = ['inn', 'cafe', 'bakery', 'icecream', 'grocer', 'florist', 'toyshop', 'bookstore', 'townhouses', 'cinema', 'hall', 'townhall', 'library', 'observatory', 'aquarium', 'greenhouse', 'gazebo', 'playground', 'tennis', 'chapel', 'clocktower', 'station', 'busstop', 'bikeshed', 'postoffice', 'cottage', 'house', 'apartment', 'dorm', 'school', 'bridge', 'pond', 'stadium', 'parking', 'office', 'clinic', 'firestation', 'pottery', 'barn', 'mill', 'warehouse', 'waterworks'];
const ICON_ZH = { inn: '民宿', cafe: '咖啡馆', grocer: '小店', townhouses: '街屋', hall: '会堂', townhall: '博物馆', observatory: '天文台', aquarium: '水族馆', chapel: '教堂', station: '车站', cottage: '海边小屋', apartment: '公寓', office: '写字楼', clinic: '诊所', firestation: '消防站', pottery: '工坊', barn: '农场', mill: '老工厂', warehouse: '仓库', waterworks: '水塔', toyshop: '玩具店', florist: '花店', cinema: '电影院', icecream: '冰淇淋店', postoffice: '邮局', bookstore: '书店', bikeshed: '单车棚', library: '图书馆', greenhouse: '温室花房', clocktower: '钟楼', tennis: '网球场', dorm: '宿舍楼', bakery: '面包店', playground: '游乐场', busstop: '公交站', gazebo: '公园凉亭', house: '红顶小屋', school: '学校', bridge: '小桥', pond: '池塘', stadium: '运动场', parking: '停车场' };
const ICON_EN = { inn: 'Inn', cafe: 'Café', grocer: 'Shop', townhouses: 'Townhouses', hall: 'Hall', townhall: 'Museum', observatory: 'Observatory', aquarium: 'Aquarium', chapel: 'Chapel', station: 'Station', cottage: 'Cottage', apartment: 'Apartment', office: 'Office', clinic: 'Clinic', firestation: 'Fire station', pottery: 'Workshop', barn: 'Farm', mill: 'Old mill', warehouse: 'Warehouse', waterworks: 'Water tower', toyshop: 'Toy shop', florist: 'Flower shop', cinema: 'Cinema', icecream: 'Ice cream', postoffice: 'Post office', bookstore: 'Bookstore', bikeshed: 'Bike shed', library: 'Library', greenhouse: 'Greenhouse', clocktower: 'Clock tower', tennis: 'Tennis court', dorm: 'Dorm', bakery: 'Bakery', playground: 'Playground', busstop: 'Bus stop', gazebo: 'Park gazebo', house: 'Red-roof house', school: 'School', bridge: 'Bridge', pond: 'Pond', stadium: 'Sports field', parking: 'Parking' };
const iconName = k => (U.lang === 'en' ? ICON_EN : ICON_ZH)[k];
const ICON_RULES = [[/aquarium|水族/i, 'aquarium'], [/observ|planetar|天文/i, 'observatory'], [/food court|food hall|market|grocer|deli|超市|市场|美食/i, 'grocer'], [/ice ?cream|gelato|冰淇淋|雪糕/i, 'icecream'], [/bakery|bagel|boulangerie|面包|烘焙/i, 'bakery'], [/caf[eé]|coffee|\btea\b|咖啡|甜品|奶茶/i, 'cafe'], [/mall|outlet|plaza|shopping|商场|奥特莱斯/i, 'townhouses'], [/toy|lego|玩具|乐高/i, 'toyshop'], [/flower|florist|花店|鲜花/i, 'florist'], [/book|书店|书屋/i, 'bookstore'], [/costco|ikea|warehouse|仓/i, 'warehouse'], [/cinema|movie|theat(er|re)|imax|电影|剧院/i, 'cinema'], [/post office|usps|邮局/i, 'postoffice'], [/library|图书馆/i, 'library'], [/botanic|greenhouse|conservatory|植物园|温室|花房/i, 'greenhouse'], [/clock ?tower|钟楼/i, 'clocktower'], [/tennis|badminton|网球|羽毛球/i, 'tennis'], [/stadium|arena|ballpark|sports (field|complex|center)|athletic|体育场|运动场/i, 'stadium'], [/playground|游乐场|儿童乐园/i, 'playground'], [/bus stop|bus terminal|公交站|巴士/i, 'busstop'], [/bike|bicycle|citi ?bike|单车|自行车/i, 'bikeshed'], [/parking|garage|停车/i, 'parking'], [/bridge|桥/i, 'bridge'], [/beach|lake|pond|reservoir|bay|海滩|沙滩|湖|池塘|水库/i, 'pond'], [/dorm|宿舍/i, 'dorm'], [/school|academy|小学|中学|学校/i, 'school'], [/university|college|campus|大学|学院/i, 'clocktower'], [/church|chapel|cathedral|教堂/i, 'chapel'], [/museum|gallery|moma|\bmet\b|博物|美术|艺术馆/i, 'townhall'], [/station|train|subway|terminal|车站|地铁/i, 'station'], [/hotel|\binn\b|hostel|motel|airbnb|stay|住处|酒店|民宿/i, 'inn'], [/clinic|hospital|pharmacy|医院|诊所|药/i, 'clinic'], [/fire station|消防/i, 'firestation'], [/pottery|ceramic|studio|workshop|陶|工坊/i, 'pottery'], [/factory|mill|工厂/i, 'mill'], [/farm|barn|orchard|农场|果园/i, 'barn'], [/cottage|lighthouse|小屋/i, 'cottage'], [/park|garden|terrace|square|公园|花园|广场/i, 'gazebo'], [/office|tower|building|大厦|公司/i, 'office'], [/apartment|residence|公寓/i, 'apartment'], [/hall|center|centre|community|中心|会堂/i, 'hall'], [/water ?works|water tower|水塔/i, 'waterworks']];
const CAT_ICON = { food: 'cafe', shop: 'townhouses', sight: 'gazebo', museum: 'townhall', hotel: 'inn', other: 'townhouses' };
const CAT_ALLOWED = { food: ['cafe', 'bakery', 'icecream', 'grocer'], shop: ['townhouses', 'grocer', 'florist', 'toyshop', 'bookstore', 'warehouse', 'bakery', 'icecream', 'cafe', 'cinema'], museum: ['townhall', 'library', 'observatory', 'aquarium', 'greenhouse', 'clocktower', 'hall', 'mill', 'pottery', 'chapel'], hotel: ['inn', 'apartment', 'dorm', 'house', 'cottage'] };
const iconFor = p => { if (p.icon && ICONS.includes(p.icon)) return p.icon; const ok = CAT_ALLOWED[p.cat]; const hit = ICON_RULES.find(([re, k]) => re.test(p.name || '') && (!ok || ok.includes(k))); return hit ? hit[1] : (CAT_ICON[p.cat] || 'townhouses'); };

/* ---------- map ---------- */
const view = new MapView($('#map'));
const status = (msg, html) => { const el = $('#mapStatus'); if (!msg) { el.hidden = true; return; } el.hidden = false; if (html) el.innerHTML = msg; else el.textContent = msg; };
const setAttr = () => { $('#attr').innerHTML = LAYERS[view.layer].attr + (view.layer !== 'art' ? '' : '') + U.t(' · 路线 © ') + '<a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">FOSSGIS OSRM</a>'; };

function curve(a, b, sg) {
  const dx = b[0] - a[0], dy = b[1] - a[1], c = [(a[0] + b[0]) / 2 - dy * .14 * sg, (a[1] + b[1]) / 2 + dx * .14 * sg], o = [];
  for (let j = 0; j <= 16; j++) { const u = j / 16; o.push([(1 - u) ** 2 * a[0] + 2 * (1 - u) * u * c[0] + u * u * b[0], (1 - u) ** 2 * a[1] + 2 * (1 - u) * u * c[1] + u * u * b[1]]); }
  return o;
}
function midOf(pts) {
  let tot = 0; for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  let acc = 0; for (let i = 1; i < pts.length; i++) { const s = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (acc + s >= tot / 2) { const u = (tot / 2 - acc) / (s || 1); return { p: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u], a: Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]) * 57.3, len: tot }; } acc += s; }
  return { p: pts[0], a: 0, len: tot };
}
view.onOverlay = v => {
  const t = cur(), W = v.W, H = v.H, art = v.layer === 'art', byId = byIdOf(t), base = PLAN.base(t);
  const inDay = {}, orderN = {};
  if (t.plan) t.plan.days.forEach((ids, di) => { if (di >= t.days) return; ids.filter(id => U.hasXY(byId[id])).forEach((id, i) => { inDay[id] = di; orderN[id] = i + 1; }); });
  let h = '', labels = '';
  // routes
  if (t.plan) t.plan.days.forEach((ids0, di) => {
    if (di >= t.days || (S.dayF >= 0 && S.dayF !== di)) return;
    const seq = [...(base ? [base] : []), ...ids0.map(id => byId[id]).filter(U.hasXY), ...(base ? [base] : [])];
    if (seq.length < 2) return; const col = U.dayColor(di);
    for (let i = 1; i < seq.length; i++) {
      if (seq[i] === seq[i - 1]) continue;
      const lg = LEGS.get(seq[i - 1], seq[i], t.mode);
      let pts = lg.g && lg.g.length > 1 ? lg.g.map(c => v.project(c[0], c[1])) : curve(v.project(seq[i - 1].lat, seq[i - 1].lng), v.project(seq[i].lat, seq[i].lng), (i + di) % 2 ? 1 : -1);
      pts = U.simplify(pts, .8); if (pts.length < 2) continue;
      const d = 'M' + pts.map(U.f2).join('L'), m = midOf(pts); if (m.len < 8) continue;
      h += `<path d="${d}" fill="none" stroke="#2b2225" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/><path d="${d}" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path class="route" d="${d}" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="14 6"/><g transform="translate(${m.p[0].toFixed(1)},${m.p[1].toFixed(1)}) rotate(${m.a.toFixed(0)})"><circle r="9" fill="${col}" stroke="#2b2225" stroke-width="2"/><path d="M-3,-4L2,0L-3,4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>`;
      if (S.dayF === di && m.len > 90) { const s = `${U.dist(lg.km)} · ${lg.min}${U.lang === 'en' ? 'min' : '分'}${lg.est || lg.transitEst ? '≈' : ''}`, w = U.tw(s, 12) + 14; labels += `<g transform="translate(${m.p[0].toFixed(1)},${(m.p[1] + 22).toFixed(1)})"><rect x="${-w / 2}" y="-10" width="${w}" height="20" rx="9" fill="#fffdf7" stroke="${col}" stroke-width="2.4"/><text text-anchor="middle" y="4.5" font-size="12" fill="#3b2f33" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700">${esc(s)}</text></g>`; }
    }
  });
  h += labels;
  const pl = t.places.filter(U.hasXY), boxes = [];
  const sortedPins = pl.map(p => ({ p, q: v.project(p.lat, p.lng) })).sort((a, b) => a.q[1] - b.q[1]);
  let pins = '', txt = '';
  // full names; long ones wrap onto two lines instead of being cut
  const wrap = (name, fs) => {
    if (U.tw(name, fs) <= 260) return [name];
    const mid = name.length / 2; let cut = -1;
    for (let i = 0; i < name.length; i++) if (name[i] === ' ' && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i;
    if (cut < 0) cut = Math.ceil(mid);
    return [name.slice(0, cut).trim(), name.slice(cut).trim()];
  };
  const placeLabel = (name, x, y, opts, fs, plaque, force) => {
    const ls = wrap(name, fs), w = Math.max(...ls.map(l => U.tw(l, fs))) + (plaque ? 34 : 4), hgt = fs * 1.22 * ls.length + 9;
    const box = ([lx, ly, an]) => { let bx = an === 'start' ? lx : an === 'end' ? lx - w : lx - w / 2; bx = Math.max(6, Math.min(W - 6 - w, bx)); const by = Math.max(4, Math.min(H - 4 - hgt, ly - fs - 2)); return [bx, by, bx + w, by + hgt]; };
    for (const o of opts) {
      const bb = box(o);
      if (boxes.some(q => !(bb[2] < q[0] || bb[0] > q[2] || bb[3] < q[1] || bb[1] > q[3]))) continue;
      boxes.push(bb); return { bb, w, ls };
    }
    if (!force) return null;
    const bb = box(opts[0]); boxes.push(bb); return { bb, w, ls };
  };
  const tint = (hex, k) => { const n = parseInt((hex || '#888888').slice(1), 16), m = c => Math.round(c + (255 - c) * k); return `rgb(${m(n >> 16 & 255)},${m(n >> 8 & 255)},${m(n & 255)})`; };
  const plaque = (L, name, fs, border) => {
    const [bx, by, bx2, by2] = L.bb, w = bx2 - bx, hh = by2 - by, col = border || '#e0a400', r = Math.min(hh / 2, 16), tx = bx + 14 + (w - 14) / 2;
    return `<g pointer-events="none"><rect x="${(bx + 2).toFixed(1)}" y="${(by + 3).toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}" rx="${r}" fill="#2b2225" opacity=".16"/>` +
      `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}" rx="${r}" fill="${tint(col, .82)}" stroke="#ffffff" stroke-width="5"/>` +
      `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}" rx="${r}" fill="none" stroke="${tint(col, .25)}" stroke-width="1.6" stroke-dasharray="5 2.5"/>` +
      `<circle cx="${(bx + 12).toFixed(1)}" cy="${(by + hh / 2).toFixed(1)}" r="4.2" fill="${col}"/>` +
      `<text text-anchor="middle" font-size="${fs}" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700" fill="#3a2a22">${L.ls.map((l, i) => `<tspan x="${tx.toFixed(1)}" y="${(by + 4 + fs * (1.0 + i * 1.22)).toFixed(1)}">${esc(l)}</tspan>`).join('')}</text></g>`;
  };
  if (!art) {
    for (const { p, q } of sortedPins) {
      const [x, y] = q; if (x < -40 || x > W + 40 || y < -10 || y > H + 50) continue;
      const di = inDay[p.id], dim = S.dayF >= 0 && di !== S.dayF && p.cat !== 'hotel', col = (CATS[p.cat] || CATS.other).c, sel = S.sel === p.id, ring = di !== undefined ? U.dayColor(di) : '#3b2f33';
      pins += `<g class="pin" data-id="${esc(p.id)}" data-drag="${esc(p.id)}" opacity="${dim ? .35 : 1}" style="cursor:pointer"><ellipse cx="${x}" cy="${y + 1}" rx="9" ry="3.5" fill="#3b2f33" opacity=".22"/>` +
        (sel ? `<path d="${U.wcircle(x, y - 24, 21, p.id + 's', .1)}" fill="none" stroke="#ff6f9c" stroke-width="2.6"/>` : '') +
        `<path d="${U.pinPath(x, y, p.id)}" fill="${col}" stroke="${ring}" stroke-width="${di !== undefined ? 3 : 2}" stroke-linejoin="round"/>` +
        (orderN[p.id] && S.dayF >= 0 ? `<text x="${x}" y="${y - 19}" text-anchor="middle" font-size="15" fill="#fff" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700">${orderN[p.id]}</text>` : `<path d="${U.GLYPH[p.cat] || U.GLYPH.other}" transform="translate(${x},${y - 24})" fill="${p.cat === 'sight' || p.cat === 'other' ? '#fff' : 'none'}" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`) +
        (p.must ? `<path d="${U.STAR}" transform="translate(${x + 12},${y - 36}) scale(.85) rotate(12)" fill="#ffd166" stroke="#3b2f33" stroke-width="1.6" stroke-linejoin="round"/>` : '') +
        `<rect x="${x - 18}" y="${y - 44}" width="36" height="46" fill="transparent"/></g>`;
      if (!dim) boxes.push([x - 14, y - 40, x + 14, y + 2]);
    }
    for (const { p, q } of sortedPins) {
      const [x, y] = q; if (x < -40 || x > W + 40 || y < -10 || y > H + 50) continue;
      const di = inDay[p.id]; if (S.dayF >= 0 && di !== S.dayF && p.cat !== 'hotel') continue;
      const name = p.name, fs = 17;
      const L = placeLabel(name, x, y, [[x + 18, y - 14, 'start'], [x - 18, y - 14, 'end'], [x, y + 22, 'middle'], [x, y - 44, 'middle'], [x + 18, y + 14, 'start'], [x - 18, y + 14, 'end'], [x + 18, y - 40, 'start'], [x - 18, y - 40, 'end']], fs, true, true);
      txt += plaque(L, name, fs, di !== undefined ? U.dayColor(di) : '#2b2225');
    }
  } else if (v.art) {
    const sc = Math.max(.75, Math.min(1.3, .95 * 2 ** ((v.z - v.art.zRef) * .5)));
    const ids = S.dayF >= 0 && t.plan ? (t.plan.days[S.dayF] || []) : [];
    const list = [...(base ? [{ p: base, n: 0 }] : []), ...ids.map(id => byId[id]).filter(U.hasXY).map(p => ({ p, n: orderN[p.id] }))]
      .map(o => ({ ...o, q: v.project(o.p.lat, o.p.lng) })).sort((a, b) => a.q[1] - b.q[1]);
    const col = U.dayColor(Math.max(0, S.dayF));
    for (const { p, n, q } of list) {
      const [x, y] = q; if (x < -60 || x > W + 60 || y < -20 || y > H + 80) continue;
      const S0 = 78 * sc, ic = iconFor(p);
      pins += `<g class="lm" data-id="${esc(p.id)}" style="cursor:pointer" transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><ellipse cx="0" cy="0" rx="${(S0 * .42).toFixed(1)}" ry="${(S0 * .1).toFixed(1)}" fill="#2b2225" opacity=".18"/><image href="assets/b/${ic}.webp" x="${(-S0 / 2).toFixed(1)}" y="${(-S0).toFixed(1)}" width="${S0.toFixed(1)}" height="${S0.toFixed(1)}" preserveAspectRatio="xMidYMax meet"/>` +
        (n ? `<circle cx="${(-S0 / 2 + 6).toFixed(1)}" cy="${(-S0 * .8).toFixed(1)}" r="12" fill="${col}" stroke="#2b2225" stroke-width="2"/><text x="${(-S0 / 2 + 6).toFixed(1)}" y="${(-S0 * .8 + 5.5).toFixed(1)}" text-anchor="middle" font-size="16" fill="#fff" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700">${n}</text>` : '') +
        (p.must ? `<path d="${U.STAR}" transform="translate(${(S0 / 2 - 4).toFixed(1)},${(-S0 * .82).toFixed(1)}) scale(1.05) rotate(12)" fill="#ffd166" stroke="#2b2225" stroke-width="1.6" stroke-linejoin="round"/>` : '') +
        (S.sel === p.id ? `<path d="${U.wcircle(0, -S0 * .45, S0 * .62, p.id + 'a', .1)}" fill="none" stroke="#ec2f74" stroke-width="3"/>` : '') +
        `<rect x="${(-S0 / 2).toFixed(1)}" y="${(-S0).toFixed(1)}" width="${S0.toFixed(1)}" height="${S0.toFixed(1)}" fill="transparent"/></g>`;
      boxes.push([x - S0 / 2, y - S0 * .85, x + S0 / 2, y + 2]);
    }
    for (const { p, q } of list) {
      const [x, y] = q; const name = p.name;
      const S0 = 78 * sc, L = placeLabel(name, x, y, [[x, y + 24, 'middle'], [x + S0 / 2 + 4, y - S0 * .35, 'start'], [x - S0 / 2 - 4, y - S0 * .35, 'end'], [x, y - S0 - 8, 'middle']], 17, true, true);
      if (L) txt += plaque(L, name, 17, U.dayColor(Math.max(0, S.dayF)));
    }
  }
  h += pins + txt;
  // compass + scale bar
  const cx = 36, cy = H - 84;
  h += `<g transform="translate(${cx},${cy})" pointer-events="none"><path d="${U.wcircle(0, 0, 22, 'cmp', .08)}" fill="#fffdf7" stroke="#3b2f33" stroke-width="2"/><path d="M0,-17L4.5,0L0,17L-4.5,0Z" fill="#ffd166" stroke="#3b2f33" stroke-width="1.5" stroke-linejoin="round"/><path d="M0,-17L4.5,0H-4.5Z" fill="#ff6f9c" stroke="#3b2f33" stroke-width="1.5" stroke-linejoin="round"/><text y="-26" text-anchor="middle" font-size="13" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700" fill="#3b2f33" stroke="#fffdf7" stroke-width="3" paint-order="stroke">N</text></g>`;
  const mpp = 156543.03 * Math.cos(v.lat * Math.PI / 180) / 2 ** v.z, en = U.lang === 'en';
  const NICE = en ? [50, 100, 200, 500, 1000, 2000, 0.5, 1, 2, 5, 10, 20, 50, 100].map((n, i) => i < 6 ? { m: n * 0.3048, t: n + ' ft' } : { m: n * 1609.344, t: n + ' mi' })
    : [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000].map(n => ({ m: n, t: n < 1000 ? n + ' m' : n / 1000 + ' km' }));
  const nb = NICE.find(n => n.m / mpp >= 70) || NICE[NICE.length - 1], sw = nb.m / mpp, sx = 14, sy = H - 28;
  h += `<g pointer-events="none"><rect x="${sx - 6}" y="${sy - 14}" width="${sw + 64}" height="26" rx="8" fill="#fffdf7" opacity=".85"/><path d="${U.wline([[sx, sy], [sx + sw, sy]], 'sc', .8, 14)}" stroke="#3b2f33" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M${sx},${sy - 5}v10M${sx + sw},${sy - 5}v10" stroke="#3b2f33" stroke-width="2" stroke-linecap="round"/><text x="${sx + sw + 8}" y="${sy + 5}" font-size="13" font-family="Gaegu, Xiaolai SC, Xiaolai, sans-serif" font-weight="700" fill="#3b2f33">${nb.t}</text></g>`;
  return h;
};
view.onView = () => placePop();
view.onClick = (ll, target) => {
  if (S.pick) { S.pick = false; $('#map').classList.remove('pick'); addAt(ll); return; }
  const g = target && target.closest && target.closest('.pin,.lm');
  S.sel = g ? g.dataset.id : null; view.req();
  if (g) focusCard(g.dataset.id);
};
view.onDrag = (id, ll) => { const p = cur().places.find(x => x.id === id); if (!p) return; p.lat = +ll.lat.toFixed(6); p.lng = +ll.lng.toFixed(6); p.approx = false; S.sel = id; };
view.onDragEnd = () => { save(); renderPanel(); ensureLegs(); };

function placePop() {
  const pop = $('#pop'), t = cur(), p = t.places.find(x => x.id === S.sel);
  if (!p || !U.hasXY(p)) { pop.hidden = true; return; }
  const [x, y] = view.project(p.lat, p.lng);
  if (x < 0 || y < 0 || x > view.W || y > view.H) { pop.hidden = true; return; }
  const c = CATS[p.cat] || CATS.other;
  pop.hidden = false; pop.style.left = Math.min(Math.max(x, 140), view.W - 140) + 'px'; pop.style.top = (y - (view.layer === 'art' ? 10 : 0)) + 'px';
  const html = `<button class="x" aria-label="${U.t('关闭')}">×</button><b>${p.must ? '<span class="mstar">★</span> ' : ''}${esc(p.name)}</b><span class="cat" style="background:${c.c}">${c.n}</span> <span style="font-size:13px;color:var(--soft)">${esc(p.address || '')}</span>${p.remark ? `<p>${esc(p.remark)}</p>` : ''}<a style="display:block;margin-top:6px" href="https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}" target="_blank" rel="noopener">${U.t('在 Google Maps 打开 ↗')}</a>${view.layer !== 'art' ? `<p style="color:var(--soft);font-size:12px;margin:4px 0 0">${U.t('位置不对？直接拖动 pin')}</p>` : ''}`;
  if (pop.dataset.h !== html) { pop.innerHTML = html; pop.dataset.h = html; }
}
$('#pop').addEventListener('click', e => { if (e.target.closest('.x')) { S.sel = null; view.req(); } });

function renderChips() {
  const t = cur();
  $('#chips').innerHTML = t.plan ? `<button class="chip" data-d="-1" aria-pressed="${S.dayF < 0}">${U.t('全部')}</button>` + Array.from({ length: t.days }, (_, i) => `<button class="chip" data-d="${i}" style="--c:${U.dayColor(i)}" aria-pressed="${S.dayF === i}">${U.t('第{0}天', i + 1)}</button>`).join('') : '';
  document.querySelectorAll('#layers button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.l === view.layer)); if (b.dataset.l === 'art') b.disabled = !t.plan; });
  setAttr();
}
$('#chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; showDay(+b.dataset.d, view.layer === 'art' && +b.dataset.d >= 0 ? 'art' : null); });
$('#layers').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const l = b.dataset.l;
  if (l === 'art') { showDay(S.dayF >= 0 ? S.dayF : 0, 'art'); return; }
  artToken++; status(''); view.setLayer(l); renderChips(); fitDay();
});
$('#zin').onclick = () => view.zoomAt(1.6, view.W / 2, view.H / 2);
$('#zout').onclick = () => view.zoomAt(1 / 1.6, view.W / 2, view.H / 2);
$('#zfit').onclick = () => { if (view.layer === 'art' && view.art) { const b = view.art.b; view.fit([{ lat: b.n, lng: b.w }, { lat: b.s, lng: b.e }], 10, 19); } else fitDay(); };

function dayPts(d) {
  const t = cur(), byId = byIdOf(t), base = PLAN.base(t);
  const ids = t.plan && d >= 0 ? t.plan.days[d] || [] : null;
  const pts = ids ? ids.map(id => byId[id]).filter(U.hasXY) : t.places.filter(U.hasXY);
  if (ids && base && (!pts.length || Math.min(...pts.map(p => U.km(p, base))) < 3)) pts.push(base);
  return pts;
}
function fitDay() { const pts = dayPts(S.dayF); if (pts.length) view.fit(pts, 60, 17); else view.setView(40.75, -73.95, 11); }

let artToken = 0;
async function showDay(d, layer) {
  S.dayF = d; renderChips(); renderPanelSoon();
  if (layer !== 'art' || d < 0) { if (view.layer === 'art') { view.setLayer('street'); renderChips(); } artToken++; status(''); fitDay(); ensureLegs(d); return; }
  const t = cur(), pts = dayPts(d); ensureLegs(d);
  if (!pts.length) { status(U.t('这天还没有地点')); view.setLayer('street'); renderChips(); fitDay(); return; }
  const my = ++artToken; let b = ART.bbox(pts);
  view.setLayer('art'); renderChips();
  view.artG.innerHTML = ''; view.art = null;
  view.fit(pts, 60, 18);
  status(U.t('正在画第 {0} 天的手绘地图…', d + 1) + (b.span > 9 ? U.t('（范围大，只画主路和大片绿地水面）') : ''));
  try {
    let zr = ART.zref(view, b);
    for (let it = 0; it < 2; it++) { // leave room for the building illustrations and labels at the sheet edge
      const px = 2 ** zr * 256, mx = 64 / px * 360, top = 110, bot = 46;
      const yN = U.wy(b.n, zr) - top, yS = U.wy(b.s, zr) + bot;
      b = { ...b, w: b.w - mx, e: b.e + mx, n: U.lat(yN, zr), s: U.lat(yS, zr) };
      const z2 = ART.zref(view, b); if (z2 === zr) break; zr = z2;
    }
    const roadsP = null; const sat = await ART.quickSat(b, zr).catch(() => null);
    if (my !== artToken) return;
    ART.quick(view, b, t.id + ':' + d, sat);
    ART.fetchRoads(b).then(rd => { if (my === artToken && rd) ART.drawRoads(view, rd); });
    if (!sat) { view.fit([{ lat: b.n, lng: b.w }, { lat: b.s, lng: b.e }], 10, 19); status(`${U.t('地图数据服务这会儿有点忙，没画出来。')} <button class="mini" id="retryArt">${U.t('再试一次')}</button>`, true); const rb = $('#retryArt'); if (rb) rb.onclick = () => showDay(d, 'art'); return; }
    view.fit([{ lat: b.n, lng: b.w }, { lat: b.s, lng: b.e }], 10, 19);
    status('');
  } catch (e) {
    if (my !== artToken) return;
    status(`${U.t('地图数据服务这会儿有点忙，没画出来。')} <button class="mini" id="retryArt">${U.t('再试一次')}</button>`, true);
    const rb = $('#retryArt'); if (rb) rb.onclick = () => showDay(d, 'art');
  }
}

/* ---------- routes ---------- */
let legRun = 0;
async function ensureLegs(day) {
  const t = cur(), my = ++legRun;
  const todo = PLAN.pairs(t, day).filter(([a, b]) => !LEGS.map[LEGS.key(a, b, t.mode)]);
  let n = 0, fails = 0;
  for (const [a, b] of todo) {
    if (my !== legRun) return;
    try { await LEGS.fetch(a, b, t.mode); n++; if (n % 3 === 0) { LEGS.save(); renderPanelSoon(); view.req(); } }
    catch (e) { if (++fails > 2) break; }
    await U.sleep(250);
  }
  if (n) { LEGS.save(); renderPanelSoon(); view.req(); }
}

/* ---------- search ---------- */
function catFrom(k, v) {
  v = String(v || ''); k = String(k || '');
  if (/restaurant|cafe|fast_food|food_court|bar|pub|bakery|ice_cream|biergarten|deli|confectionery|tea|coffee/.test(v)) return 'food';
  if (/hotel|hostel|guest_house|motel|apartment/.test(v)) return 'hotel';
  if (/museum|gallery|arts_centre/.test(v)) return 'museum';
  if (k === 'shop' || /mall|department_store|marketplace|supermarket|outlet/.test(v)) return 'shop';
  if (/tourism|leisure|historic|natural/.test(k) || /attraction|viewpoint|park|zoo|theme_park|garden|beach|monument|memorial|castle|temple|place_of_worship/.test(v)) return 'sight';
  return 'other';
}
async function search(q) {
  const c = view.unproject(view.W / 2, view.H / 2);
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=7&lat=${c.lat.toFixed(4)}&lon=${c.lng.toFixed(4)}`);
    if (!r.ok) throw 0; const j = await r.json();
    return (j.features || []).map(f => { const p = f.properties || {}, g = f.geometry.coordinates; return { name: p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || q, address: [[p.housenumber, p.street].filter(Boolean).join(' '), p.city || p.district, p.state, p.country].filter(Boolean).join(', '), lat: g[1], lng: g[0], cat: catFrom(p.osm_key, p.osm_value) }; });
  } catch (e) {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=7&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error('search'); const j = await r.json();
    return j.map(x => ({ name: x.name || x.display_name.split(',')[0], address: x.display_name, lat: +x.lat, lng: +x.lon, cat: catFrom(x.category, x.type) }));
  }
}
async function reverse(ll) {
  try { const r = await fetch(`https://photon.komoot.io/reverse?lat=${ll.lat}&lon=${ll.lng}`); const j = await r.json(); const p = (j.features && j.features[0] && j.features[0].properties) || {}; return { name: p.name || [p.housenumber, p.street].filter(Boolean).join(' '), address: [[p.housenumber, p.street].filter(Boolean).join(' '), p.city, p.state].filter(Boolean).join(', '), cat: catFrom(p.osm_key, p.osm_value) }; }
  catch (e) { return {}; }
}
function parseXY(line) {
  const m = line.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || line.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || line.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
  if (!m) return null; const lat = +m[1], lng = +m[2]; if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  let name = line.split('|')[0].trim(); if (/^https?:/.test(name) || name.includes(m[0])) { const q = line.match(/\/place\/([^/@]+)/); name = q ? decodeURIComponent(q[1].replace(/\+/g, ' ')) : U.t('新地点'); }
  return { name, lat, lng, cat: 'other' };
}
const newPlace = o => ({ id: U.id6(), name: String(o.name || U.t('新地点')).slice(0, 80), address: String(o.address || '').slice(0, 200), lat: o.lat, lng: o.lng, cat: CATS[o.cat] ? o.cat : 'other', must: false, stay: STAY[o.cat] || 60, day: 0, remark: '', approx: !!o.approx });
function addPlace(o) {
  const t = cur(), p = newPlace(o); t.places.push(p); S.sel = p.id; save();
  const [x, y] = view.project(p.lat, p.lng); if (view.layer === 'art') { view.setLayer('street'); artToken++; }
  if (x < 30 || y < 30 || x > view.W - 30 || y > view.H - 30) view.setView(p.lat, p.lng, Math.max(view.z, 14));
  renderAll(); return p;
}
async function addAt(ll) { status(U.t('正在查这里是什么地方…')); const r = await reverse(ll); status(''); addPlace({ name: r.name || U.t('新地点'), address: r.address, lat: ll.lat, lng: ll.lng, cat: r.cat }); }

/* ---------- panel ---------- */
const panel = $('#panel');
let panelTimer = 0; function renderPanelSoon() { clearTimeout(panelTimer); panelTimer = setTimeout(renderPanel, 60); }
function renderAll() { renderPanel(); renderChips(); view.req(); }
function renderPanel() {
  const t = cur();
  $('#tripSel').innerHTML = S.trips.map(x => `<option value="${esc(x.id)}"${x.id === t.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  const tabs = [['plan', U.t('行程')], ['places', U.t('地点 {0}', t.places.length)], ['set', U.t('设置')]];
  const keepScroll = panel.scrollTop, focusId = document.activeElement && document.activeElement.id;
  let h = `<div class="tabs" role="tablist">${tabs.map(([k, n]) => `<button class="tab" role="tab" data-act="tab" data-k="${k}" aria-selected="${S.tab === k}">${n}</button>`).join('')}</div>`;
  h += S.tab === 'places' ? placesHTML(t) : S.tab === 'set' ? setHTML(t) : planHTML(t);
  panel.innerHTML = h; panel.scrollTop = keepScroll;
  if (focusId === 'sq') { const i = $('#sq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}
const catSel = v => Object.entries(CATS).map(([k, c]) => `<option value="${k}"${k === v ? ' selected' : ''}>${c.n}</option>`).join('');
function placesHTML(t) {
  let h = `<div class="card hb"><form id="sForm"><label for="sq">${U.t('搜索地点')}</label><div class="row" style="margin-top:0"><input type="search" id="sq" value="${esc(S.q)}" placeholder="${U.t('店名、地址、景点…（会优先找地图中心附近）')}" style="flex:3"><button class="btn pri hb" style="flex:1">${U.t('搜索')}</button></div></form>
  <ul class="results">${S.results.map((r, i) => `<li><div>${esc(r.name)}<small>${esc(r.address)}</small></div><span class="cat" style="background:${CATS[r.cat].c}">${CATS[r.cat].n}</span><button class="mini" data-act="addres" data-i="${i}">${U.t('加上')}</button></li>`).join('')}</ul>
  <p class="hint" id="addMsg">${esc(S.msg || U.t('找不到的话：在地图上点选，或者贴 Google Maps 链接。'))}</p>
  <div class="row"><button class="mini" data-act="pick">${S.pick ? U.t('请在地图上点一下…（再点取消）') : U.t('在地图上点一下添加')}</button></div>
  <details style="margin-top:8px"><summary class="lbl" style="cursor:pointer">${U.t('一次贴很多个')}</summary><textarea id="addTxt" placeholder="${U.t('一行一个：店名或地址&#10;也可以：住处 | 40.7590, -73.8303&#10;或者 Google Maps 链接')}"></textarea><div class="row"><button class="btn hb" data-act="batch">${U.t('逐个搜索并加上')}</button></div></details></div>`;
  if (!t.places.length) return h + `<p class="empty">${U.t('还没有地点～ 先搜几个想去的地方吧')}</p>`;
  h += '<ul class="plist">' + t.places.map(p => { const c = CATS[p.cat] || CATS.other; return `<li class="pc hb${S.sel === p.id ? ' sel' : ''}" id="pc-${esc(p.id)}" data-id="${esc(p.id)}" style="border-left-color:${c.c}">
   <div class="pt"><input aria-label="${U.t('名称')}" data-f="name" value="${esc(p.name)}"><button class="star" data-act="must" aria-pressed="${p.must}" aria-label="${U.t('标为必去')}" title="${U.t('必去')}"><svg viewBox="-12 -12 24 24"><path d="${U.STAR}" fill="${p.must ? '#ffd166' : 'none'}" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg></button></div>
   <div class="addr">${esc(p.address || '')}${p.approx ? ` <span class="badge">${U.t('位置可能不准，拖 pin 调整')}</span>` : ''}${!U.hasXY(p) ? ` <span class="badge">${U.t('缺坐标')}</span>` : ''}</div>
   <div class="row"><select aria-label="${U.t('分类')}" data-f="cat">${catSel(p.cat)}</select>${p.cat === 'hotel' ? `<span class="hint" style="flex:2">${U.t('每天从这里出发')}</span>` : `<select aria-label="${U.t('停留时长')}" data-f="stay">${[20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300].map(m => `<option value="${m}"${+p.stay === m ? ' selected' : ''}>${m >= 60 ? U.t('停留 {0} 小时', m / 60) : U.t('停留 {0} 分', m)}</option>`).join('')}</select><select aria-label="${U.t('安排在哪天')}" data-f="day"><option value="0">${U.t('自动排')}</option>${Array.from({ length: t.days }, (_, i) => `<option value="${i + 1}"${+p.day === i + 1 ? ' selected' : ''}>${U.t('固定第{0}天', i + 1)}</option>`).join('')}</select>`}</div>
   <div class="row"><label style="flex:none;margin:0">${U.t('手绘图标')}</label><select aria-label="${U.t('手绘图标')}" data-f="icon"><option value="">${U.t('自动')} · ${iconName(iconFor({ ...p, icon: '' }))}</option>${ICONS.map(k => `<option value="${k}"${p.icon === k ? ' selected' : ''}>${iconName(k)}</option>`).join('')}</select><img src="assets/b/${iconFor(p)}.webp" alt="" width="44" height="44" style="flex:none;object-fit:contain"></div>
   <textarea aria-label="${U.t('备注')}" data-f="remark" placeholder="${U.t('备注：推荐菜、想体验的项目、营业时间…')}">${esc(p.remark || '')}</textarea>
   <div class="row"><button class="mini" data-act="see">${U.t('在地图上看')}</button><button class="mini warn" data-act="del">${U.t('删除')}</button>
   <details style="flex:1 1 100%;font-size:14px"><summary style="cursor:pointer;color:var(--soft)">${U.t('坐标')}</summary><div class="row"><input type="number" step="any" aria-label="${U.t('纬度')}" data-f="lat" value="${U.hasXY(p) ? p.lat : ''}" placeholder="${U.t('纬度 lat')}"><input type="number" step="any" aria-label="${U.t('经度')}" data-f="lng" value="${U.hasXY(p) ? p.lng : ''}" placeholder="${U.t('经度 lng')}"></div></details></div></li>`; }).join('') + '</ul>';
  return h;
}
function setHTML(t) {
  return `<div class="card hb"><label for="sName">${U.t('行程名字')}</label><input type="text" id="sName" data-s="name" value="${esc(t.name)}">
  <div class="row"><div><label for="sStart">${U.t('出发日期')}</label><input type="date" id="sStart" data-s="start" value="${esc(t.start)}"></div><div><label for="sDays">${U.t('玩几天')}</label><input type="number" id="sDays" min="1" max="14" data-s="days" value="${t.days}"></div></div>
  <div class="row"><div><label for="sA">${U.t('每天几点出门')}</label><input type="time" id="sA" data-s="dayStart" value="${esc(t.dayStart)}"></div><div><label for="sB">${U.t('几点前回')}</label><input type="time" id="sB" data-s="dayEnd" value="${esc(t.dayEnd)}"></div></div>
  <div class="row"><div><label for="sM">${U.t('主要交通')}</label><select id="sM" data-s="mode">${Object.entries(MODES).map(([k, n]) => `<option value="${k}"${t.mode === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div></div>
  <p class="hint">${U.t('分类设成「住」的地点会当作每天的出发点和终点。公交地铁没有免费的实时查询，时间是按路程估算的，标了 ≈。')}</p></div>
  <div class="card hb"><div class="lbl">${U.t('备份 / 换电脑')}</div><p class="hint" style="margin-top:0">${U.t('行程只存在这个浏览器里。换设备前先导出，再在新设备导入。')}</p>
  <div class="row"><button class="btn hb" data-act="export">${U.t('导出这个行程')}</button><label class="btn hb" style="display:flex;align-items:center;justify-content:center;margin:0">${U.t('导入')}<input type="file" id="imp" accept=".json,application/json" hidden></label></div></div>
  <div class="row"><button class="btn hb" data-act="dup">${U.t('复制这个行程')}</button><button class="btn hb" data-act="deltrip" style="color:#d6455d">${S.confirmDel ? U.t('再点一次确认删除') : U.t('删除这个行程')}</button></div>`;
}
function legHTML(l, a, b, tag) { return `<li class="leg">${U.MI[l.m]}${tag ? tag + ' · ' : ''}${U.MN[l.m]} ${l.est || l.transitEst ? U.t('约') : ''}${U.t('{0} 分钟', l.min)} · ${U.dist(l.km)} · <a href="${U.gmRoute(a, b, l.m)}" target="_blank" rel="noopener">${U.t('路线 ↗')}</a></li>`; }
function planHTML(t) {
  const byId = byIdOf(t);
  let h = `<div class="row" style="margin:0 0 12px"><button class="btn pri hb" data-act="gen">${t.plan ? U.t('重新自动排') : U.t('自动生成行程')}</button><button class="btn hb" data-act="copy">${U.t('复制文字版')}</button></div>`;
  if (S.confirmGen) h += `<p class="hint err">${U.t('你手动调整过顺序，重新排会覆盖。')}<button class="mini warn" data-act="gen2">${U.t('确定重新排')}</button></p>`;
  if (!t.plan) return h + `<p class="empty">${t.places.length ? U.t('点「自动生成行程」，按远近把地点分到每一天') : U.t('先去「地点」里搜几个想去的地方')}</p>`;
  const end = U.toMin(t.dayEnd), seen = new Set();
  for (let di = 0; di < t.days; di++) {
    const ids = (t.plan.days[di] || []).filter(id => byId[id]); ids.forEach(id => seen.add(id));
    const s = PLAN.sched(t, ids), col = U.dayColor(di);
    h += `<section class="day hb" style="--dc:${col}"><h3><span class="dtag">${U.t('第 {0} 天', di + 1)}</span>${dayDate(t, di)}<button class="mini see" data-act="art" data-d="${di}">${U.t('看手绘图')}</button><small style="flex-basis:100%">${U.t('{0} 站 · 路上约 {1} 小时 · {2}', ids.length, Math.round(s.travel / 6) / 10, U.dist(s.dist))}</small></h3>`;
    if (!ids.length) h += `<p class="hint">${U.t('这天空着，可以休息或把地点移过来')}</p>`;
    h += '<ol class="stops">';
    s.stops.forEach((x, i) => {
      const p = x.p, c = CATS[p.cat] || CATS.other;
      if (x.legIn) h += legHTML(x.legIn, x.prev, p, i === 0 && s.base ? U.t('从住处出发') : '');
      h += `<li class="stop"><div class="tm">${U.fmt(x.start)}<br><small>${U.fmt(x.end)}</small></div><div class="sb"><b>${p.must ? '<span class="mstar">★</span> ' : ''}${esc(p.name)}</b> <span class="cat" style="background:${c.c}">${c.n}</span>${x.end > end ? ` <span class="badge">${U.t('超时')}</span>` : ''}${p.cat === 'food' && Math.min(Math.abs(x.start - 735), Math.abs(x.start - 1110)) > 75 ? ` <span class="badge">${U.t('不在饭点')}</span>` : ''}${p.remark ? `<p>${esc(p.remark)}</p>` : ''}
      <div class="ops"><button class="mini" data-act="up" data-d="${di}" data-i="${i}" aria-label="${U.t('往前')}">↑</button><button class="mini" data-act="down" data-d="${di}" data-i="${i}" aria-label="${U.t('往后')}">↓</button><select aria-label="${U.t('移到别的天')}" data-mv="${esc(p.id)}"><option>${U.t('移到…')}</option>${Array.from({ length: t.days }, (_, k) => k === di ? '' : `<option value="${k}">${U.t('第{0}天', k + 1)}</option>`).join('')}<option value="-1">${U.t('先不去')}</option></select><button class="mini" data-act="see" data-id="${esc(p.id)}">${U.t('地图')}</button></div></div></li>`;
    });
    if (s.back) h += legHTML(s.back, s.stops[s.stops.length - 1].p, s.base, U.t('回住处'));
    h += '</ol>';
    if (s.end > end) h += `<p class="over">${U.t('这天大概 {0} 才结束，比计划晚 {1} 分钟，可以挪一站去别天。', U.fmt(s.end), Math.round(s.end - end))}</p>`;
    h += '</section>';
  }
  const drop = (t.plan.dropped || []).filter(id => byId[id] && !seen.has(id)); drop.forEach(id => seen.add(id));
  const fresh = t.places.filter(p => p.cat !== 'hotel' && !seen.has(p.id));
  const extra = (lst, title) => lst.length ? `<div class="card hb"><div class="lbl">${title}</div>${lst.map(p => `<div class="row" style="margin-top:4px"><span style="flex:2">${p.must ? '<span class="mstar">★</span> ' : ''}${esc(p.name)}${U.hasXY(p) ? '' : ` <span class="badge">${U.t('缺坐标')}</span>`}</span>${U.hasXY(p) ? `<select aria-label="${U.t('加到哪天')}" data-mv="${esc(p.id)}"><option>${U.t('加到…')}</option>${Array.from({ length: t.days }, (_, k) => `<option value="${k}">${U.t('第{0}天', k + 1)}</option>`).join('')}</select>` : ''}</div>`).join('')}</div>` : '';
  h += extra(drop.map(id => byId[id]), U.t('时间不够，先没排（都不是必去）'));
  h += extra(fresh, U.t('新加的 / 没排进去的地点'));
  return h;
}
function focusCard(id) { if (S.tab !== 'places') return; document.querySelectorAll('.pc.sel').forEach(e => e.classList.remove('sel')); const el = document.getElementById('pc-' + id); if (el) { el.classList.add('sel'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
function seeOnMap(id) { S.sel = id; const p = cur().places.find(x => x.id === id); if (U.hasXY(p)) view.setView(p.lat, p.lng, Math.max(view.z, view.layer === 'art' ? view.z : 15)); view.req(); if (innerWidth <= 900) $('#mapBox').scrollIntoView({ behavior: 'smooth' }); }
function planText(t) {
  const byId = byIdOf(t); let o = t.name + '\n';
  for (let di = 0; di < t.days; di++) { const s = PLAN.sched(t, (t.plan ? t.plan.days[di] || [] : []).filter(id => byId[id])); o += `\n${U.t('第{0}天', di + 1)} ${dayDate(t, di)}\n`; s.stops.forEach(x => { if (x.legIn) o += `   ↓ ${U.MN[x.legIn.m]} ${x.legIn.min}${U.t('分钟')} ${U.dist(x.legIn.km)}\n`; o += `${U.fmt(x.start)}-${U.fmt(x.end)} ${x.p.must ? '★' : ''}${x.p.name}${x.p.remark ? '｜' + x.p.remark.replace(/\n/g, ' ') : ''}\n`; }); }
  return o;
}
function doGen(t) { PLAN.make(t); t.manual = false; S.confirmGen = false; save(); renderAll(); showDay(-1); ensureLegs(); }

panel.addEventListener('submit', async e => {
  e.preventDefault(); const q = $('#sq').value.trim(); S.q = q; if (!q) return;
  const xy = parseXY(q); if (xy) { addPlace(xy); S.q = ''; renderPanel(); return; }
  S.msg = U.t('搜索中…'); renderPanel();
  try { S.results = await search(q); S.msg = S.results.length ? U.t('点「加上」放到地图上，之后可以拖 pin 调整。') : U.t('没找到，换个说法（加上城市名），或者在地图上点选。'); }
  catch (err) { S.results = []; S.msg = U.t('搜索服务这会儿没响应，稍后再试，或者在地图上点选。'); }
  renderPanel();
});
panel.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const t = cur(), a = b.dataset.act, li = b.closest('.pc'), pid = li && li.dataset.id, p = pid && t.places.find(x => x.id === pid);
  if (a !== 'deltrip') S.confirmDel = false;
  if (a === 'tab') { S.tab = b.dataset.k; S.confirmGen = false; renderPanel(); return; }
  if (a === 'addres') { const r = S.results[+b.dataset.i]; if (r) { addPlace(r); S.results.splice(+b.dataset.i, 1); S.msg = U.t('加上了「{0}」', r.name); renderPanel(); } return; }
  if (a === 'pick') { S.pick = !S.pick; $('#map').classList.toggle('pick', S.pick); if (view.layer === 'art') { view.setLayer('street'); artToken++; renderChips(); } renderPanel(); if (S.pick && innerWidth <= 900) $('#mapBox').scrollIntoView({ behavior: 'smooth' }); return; }
  if (a === 'batch') {
    const ta = $('#addTxt'), lines = ta.value.split('\n').map(s => s.trim()).filter(Boolean), left = []; if (!lines.length) return;
    b.disabled = true; let n = 0;
    for (const [i, l] of lines.entries()) {
      b.textContent = U.t('搜索中 {0}/{1}…', i + 1, lines.length);
      const xy = parseXY(l); if (xy) { t.places.push(newPlace(xy)); n++; continue; }
      try { const r = await search(l); if (r[0]) { t.places.push(newPlace({ ...r[0], approx: true })); n++; } else left.push(l); } catch (err) { left.push(l); }
      await U.sleep(350);
    }
    save(); S.msg = U.t('加了 {0} 个', n) + (left.length ? U.t('，{0} 个没找到（留在框里）', left.length) : '') + U.t('。自动搜到的位置可能不准，在地图上看一眼。');
    renderAll(); view.fit(t.places.filter(U.hasXY), 60, 16); const ta2 = $('#addTxt'); if (ta2) { ta2.value = left.join('\n'); ta2.closest('details').open = true; } return;
  }
  if (a === 'must' && p) { p.must = !p.must; save(); renderAll(); return; }
  if (a === 'del' && p) { if (b.dataset.sure) { t.places = t.places.filter(x => x !== p); if (S.sel === pid) S.sel = null; save(); renderAll(); } else { b.dataset.sure = 1; b.textContent = U.t('确定删除？'); } return; }
  if (a === 'see') { seeOnMap(pid || b.dataset.id); return; }
  if (a === 'art') { showDay(+b.dataset.d, 'art'); if (innerWidth <= 900) $('#mapBox').scrollIntoView({ behavior: 'smooth' }); return; }
  if (a === 'gen') { if (t.manual && t.plan) { S.confirmGen = true; renderPanel(); return; } doGen(t); return; }
  if (a === 'gen2') { doGen(t); return; }
  if (a === 'copy') { try { await navigator.clipboard.writeText(planText(t)); b.textContent = U.t('已复制 ✓'); } catch (_) { b.textContent = U.t('复制失败'); } return; }
  if (a === 'up' || a === 'down') { const d = +b.dataset.d, i = +b.dataset.i, arr = t.plan.days[d].filter(id => t.places.some(x => x.id === id && U.hasXY(x))), j = a === 'up' ? i - 1 : i + 1; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; t.plan.days[d] = arr; t.manual = true; save(); renderAll(); ensureLegs(d); return; }
  if (a === 'export') { const blob = new Blob([JSON.stringify({ app: 'trip-doodle', v: 1, trip: t }, null, 1)], { type: 'application/json' }); const u = URL.createObjectURL(blob), x = document.createElement('a'); x.href = u; x.download = (t.name || 'trip').replace(/[\\/:*?"<>|]/g, '_') + '.json'; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); return; }
  if (a === 'dup') { const c = JSON.parse(JSON.stringify(t)); c.id = U.id6(); c.name = t.name + U.t(' 副本'); S.trips.push(c); S.cur = c.id; save(); renderAll(); fitDay(); return; }
  if (a === 'deltrip') { if (!S.confirmDel) { S.confirmDel = true; renderPanel(); return; } S.confirmDel = false; S.trips = S.trips.filter(x => x !== t); if (!S.trips.length) S.trips = [demo()]; S.cur = S.trips[0].id; S.tab = 'plan'; S.dayF = -1; save(); renderAll(); fitDay(); return; }
});
panel.addEventListener('change', e => {
  const el = e.target, t = cur();
  if (el.id === 'imp') {
    const f = el.files[0]; if (!f) return; f.text().then(txt => {
      try { const j = JSON.parse(txt), tr = j.trip || j; if (!tr || !Array.isArray(tr.places)) throw 0; tr.id = U.id6(); tr.places = tr.places.filter(p => p && typeof p === 'object').map(p => ({ ...newPlace(p), ...p, id: String(p.id || U.id6()) })); S.trips.push(tr); S.cur = tr.id; S.dayF = -1; save(); renderAll(); fitDay(); }
      catch (err) { alert(U.t('这个文件不是导出的行程')); }
    }); return;
  }
  if (el.dataset.mv) {
    const id = el.dataset.mv, to = +el.value; if (!t.plan || isNaN(to)) return;
    t.plan.days = t.plan.days.map(d => d.filter(x => x !== id)); t.plan.dropped = (t.plan.dropped || []).filter(x => x !== id);
    if (to < 0) t.plan.dropped.push(id); else { while (t.plan.days.length <= to) t.plan.days.push([]); t.plan.days[to] = PLAN.order(t, [...t.plan.days[to], id]); }
    t.manual = true; save(); renderAll(); ensureLegs(); return;
  }
  if (el.dataset.s) {
    const k = el.dataset.s; let v = el.value; if (k === 'days') v = Math.min(14, Math.max(1, parseInt(v) || 1)); t[k] = v;
    if (k === 'days' && t.plan) { while (t.plan.days.length < v) t.plan.days.push([]); if (t.plan.days.length > v) { const extra = t.plan.days.splice(v).flat(); t.plan.dropped = [...(t.plan.dropped || []), ...extra]; } if (S.dayF >= v) S.dayF = -1; }
    save(); renderAll(); if (k === 'mode') ensureLegs(); return;
  }
  const li = el.closest('.pc'); if (!li || !el.dataset.f) return; const p = t.places.find(x => x.id === li.dataset.id); if (!p) return; const f = el.dataset.f;
  if (f === 'cat') { p.cat = el.value; if (p.cat !== 'hotel' && !p.stay) p.stay = STAY[p.cat]; }
  else if (f === 'stay' || f === 'day') p[f] = +el.value;
  else if (f === 'lat' || f === 'lng') { const v = parseFloat(el.value); p[f] = Number.isFinite(v) ? v : undefined; p.approx = false; }
  else if (f === 'name') { p.name = el.value; }
  else if (f === 'icon') { p.icon = el.value; }
  else return;
  save(); renderAll();
});
let typing = 0;
panel.addEventListener('input', e => {
  const el = e.target, li = el.closest('.pc'), t = cur();
  if (el.id === 'sq') { S.q = el.value; return; }
  if (el.dataset.s === 'name') { t.name = el.value; clearTimeout(typing); typing = setTimeout(() => { save(); const o = $('#tripSel').selectedOptions[0]; if (o) o.textContent = el.value; }, 400); return; }
  if (!li || el.dataset.f !== 'remark') return; const p = t.places.find(x => x.id === li.dataset.id); if (!p) return; p.remark = el.value;
  clearTimeout(typing); typing = setTimeout(save, 500);
});
$('#tripSel').addEventListener('change', e => { S.cur = e.target.value; S.sel = null; S.dayF = -1; S.results = []; if (view.layer === 'art') view.setLayer('street'); save(); renderAll(); fitDay(); ensureLegs(); });
$('#newTrip').addEventListener('click', () => {
  const c = view.unproject(view.W / 2, view.H / 2);
  const t = { id: U.id6(), name: U.t('新的旅行'), start: U.localISO(new Date()), days: 3, dayStart: '09:30', dayEnd: '21:00', mode: 'transit', places: [], plan: null };
  S.trips.push(t); S.cur = t.id; S.tab = 'places'; S.sel = null; S.dayF = -1; S.results = []; if (view.layer === 'art') view.setLayer('street'); save(); renderAll();
  view.setView(c.lat, c.lng, Math.min(view.z, 12));
  setTimeout(() => { const n = $('#sq'); if (n) n.focus(); }, 50);
});

/* ---------- language ---------- */
function applyStatic() {
  document.documentElement.lang = U.lang === 'en' ? 'en' : 'zh-CN';
  document.title = U.lang === 'en' ? 'Trip Doodle' : '出游小地图 · Trip Doodle';
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = U.t(el.dataset.t); });
  document.querySelectorAll('[data-ta]').forEach(el => { el.setAttribute('aria-label', U.t(el.dataset.ta)); });
  $('#lang').textContent = U.lang === 'en' ? '中文' : 'EN';
  $('#lang').setAttribute('aria-label', U.lang === 'en' ? '切换到中文' : 'Switch to English');
}
$('#lang').addEventListener('click', () => {
  U.lang = U.lang === 'en' ? 'zh' : 'en'; try { localStorage.setItem('tdlang', U.lang); } catch (e) {}
  S.msg = ''; applyStatic(); renderAll();
});
applyStatic();

/* ---------- start ---------- */
const t0 = cur(); if (!t0.plan && t0.places.length) PLAN.make(t0);
renderAll();
requestAnimationFrame(() => { fitDay(); ensureLegs(); });
if (document.fonts) document.fonts.ready.then(() => view.req());
})();

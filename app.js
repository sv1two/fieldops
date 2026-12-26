/* FIELDOPS for a phone. MIT licence. Look after OpenX6X00's Field Ops; no code or pictures taken from it.
 * Nothing is sent anywhere: the page only reads public spot lists and NOAA's solar figures. SOTA's API is never contacted. */
'use strict';
const $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const PI = Math.PI, D = PI / 180, pad = (n, w = 2) => String(n).padStart(w, '0');

/* name: colour, two caption lines, contacts needed, 1 = counts different stations */
const PROG = {
  SOTA: ['#fbbf24', 'Summits', 'On The Air', 4, 0], POTA: ['#34d399', 'Parks', 'On The Air', 10, 0], WWBOTA: ['#b57bf5', 'Bunkers', 'On The Air', 25, 0],
  HOTA: ['#f472b6', 'History', 'On The Air', 5, 1], WWFF: ['#4f8bf5', 'Nature', 'On The Air', 44, 0], TOTA: ['#fb923c', 'Towers', 'On The Air', 13, 0],
  WCA: ['#cbd5e1', 'World Castle', 'Award', 50, 0], MOTA: ['#3fb3c8', 'Mills', 'On The Air', 4, 1], LH: ['#f87171', 'Lighthouses', 'On The Air', 4, 1],
  TILES: ['#98c95c', 'Tiles', 'On The Air', 1, 0], LLOTA: ['#8ab0fa', 'Lakes and', 'Lagoons', 10, 0], XOTA: ['#ff9100', 'Your own', 'places', 1, 0],
};
const HOME = [['LOG', '#e5a823', 'Activation', 'log'], ...Object.entries(PROG).filter(([k]) => k !== 'XOTA').map(([k, v]) => [k, ...v]),
  ['NOTA', '#e2e8f0', 'Nearest', 'of all'], ['XOTA', ...PROG.XOTA], ['BANDS', '#4f8bf5', 'Propagation', 'estimate'], ['SPOTS', '#34d399', 'Live spots', 'online'], ['PLAN', '#e5a823', 'Band plan', 'Region 1'], ['SET', '#94a3b8', 'Position', 'and setup']];
const MODES = ['SSB', 'CW', 'FM', 'AM', 'FT8', 'FT4', 'JS8', 'RTTY', 'DV'];

/* ---------------------------------------------------------------- state, kept in this browser */
let S = {call: '', lat: null, lon: null, src: '', act: null, f: 14285, mode: 'SSB', sfi: 0, log: [], own: []};
try { S = {...S, ...JSON.parse(localStorage.getItem('fieldops') || '{}')}; } catch {}
let saveFailed = false;
const save = () => { try { localStorage.setItem('fieldops', JSON.stringify(S)); saveFailed = false; } catch { saveFailed = true; } };
let REFS = [], refsInfo = '', sel = {}, tab = {band: '', prog: '', plan: '20m'}, sun = {}, spots = [], feeds = {}, spotAt = 0, view = '', gpsMsg = '';
const hasPos = () => S.lat !== null && S.lon !== null;

/* ---------------------------------------------------------------- position */
function grid(la, lo) {
  const o = Math.min(lo + 180, 359.99999), a = Math.min(la + 90, 179.99999), A = (n, b) => String.fromCharCode(b + Math.floor(n));
  return A(o / 20, 65) + A(a / 10, 65) + Math.floor(o % 20 / 2) + Math.floor(a % 10) + A(o % 2 * 12, 97) + A(a % 1 * 24, 97);
}
function fromGrid(g) {
  g = g.trim().toUpperCase(); if (!/^[A-R]{2}\d\d([A-X]{2})?$/.test(g)) return null;
  const c = i => g.charCodeAt(i) - 65; let lo = c(0) * 20 + +g[2] * 2 - 180, la = c(1) * 10 + +g[3] - 90;
  return g[4] ? {lat: la + (c(5) + .5) / 24, lon: lo + (c(4) + .5) / 12} : {lat: la + .5, lon: lo + 1};
}
function km(a, o, b, p) { const h = Math.sin((b - a) * D / 2) ** 2 + Math.cos(a * D) * Math.cos(b * D) * Math.sin((p - o) * D / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); }
function way(a, o, b, p) {
  const d = (p - o) * D, x = Math.atan2(Math.sin(d) * Math.cos(b * D), Math.cos(a * D) * Math.sin(b * D) - Math.sin(a * D) * Math.cos(b * D) * Math.cos(d)) / D;
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((x + 360) / 45) % 8];
}
function gps() {
  if (!navigator.geolocation || !isSecureContext) { gpsMsg = 'GPS needs the page to come from an https address. Type your locator instead.'; return draw(); }
  gpsMsg = 'Waiting for GPS...'; draw();
  navigator.geolocation.getCurrentPosition(p => { S.lat = p.coords.latitude; S.lon = p.coords.longitude; S.src = 'GPS'; gpsMsg = `GPS position, about ${Math.round(p.coords.accuracy)} m`; save(); draw(); },
    e => { gpsMsg = e.code === 1 ? 'The browser was not allowed to use GPS.' : 'No GPS position. Try again in the open.'; draw(); }, {enableHighAccuracy: true, timeout: 30000, maximumAge: 10000});
}

/* ---------------------------------------------------------------- reference lists: programme,reference,name,latitude,longitude */
function parse(t) {
  const out = [];
  for (const l of t.split(/\r?\n/)) {
    const f = l.split(','), p = (f[0] || '').replace(/^\ufeff/, '').trim().toUpperCase(), a = parseFloat(f[3]), o = parseFloat(f[4]);
    if (PROG[p] && f[1] && Math.abs(a) <= 90 && Math.abs(o) <= 180) out.push({p, id: f[1].trim(), name: (f[2] || '').trim(), lat: a, lon: o});
  }
  return out;
}
const idb = (mode, fn) => new Promise((ok, no) => {
  const q = indexedDB.open('fieldops', 1); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onerror = () => no(q.error);
  q.onsuccess = () => { const t = q.result.transaction('f', mode), r = fn(t.objectStore('f')); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); };
});
async function loadRefs() {
  let t = ''; try { t = await idb('readonly', s => s.get('refs')) || ''; } catch {}
  if (!t) try { const r = await fetch('REFS.CSV'); if (r.ok) t = await r.text(); } catch {}
  REFS = parse(t); refsInfo = REFS.length ? REFS.length + ' places loaded' : ''; draw();
}
async function importRefs(file) {
  const t = await file.text(), r = parse(t); if (!r.length) { refsInfo = 'No places found in that file.'; return draw(); }
  if (r.every(x => x.p === 'XOTA')) { S.own = r; save(); refsInfo = r.length + ' own places loaded'; return draw(); }
  REFS = r; refsInfo = r.length + ' places loaded';
  try { await idb('readwrite', s => s.put(t, 'refs')); } catch { refsInfo += ', but this browser would not keep them'; } draw();
}
function squares() {
  const x = (S.lon + 180) * 12, y = (S.lat + 90) * 24, cx = Math.floor(x), cy = Math.floor(y), kx = 9.26 * Math.cos(S.lat * D), ky = 4.63, out = [];
  for (const [n, dx, dy] of [['here', 0, 0], ['north', 0, 1], ['north-east', 1, 1], ['east', 1, 0], ['south-east', 1, -1], ['south', 0, -1], ['south-west', -1, -1], ['west', -1, 0], ['north-west', -1, 1]]) {
    if (cy + dy < 0 || cy + dy >= 4320) continue;
    const ex = dx < 0 ? x - cx : dx > 0 ? cx + 1 - x : 0, ey = dy < 0 ? y - cy : dy > 0 ? cy + 1 - y : 0;
    const la = (cy + dy + .5) / 24 - 90, lo = ((cx + dx + 4320) % 4320 + .5) / 12 - 180;
    out.push({p: 'TILES', id: grid(la, lo), name: n, lat: la, lon: lo, km: Math.hypot(ex * kx, ey * ky)});
  }
  return out.sort((a, b) => a.km - b.km);
}
function near(p, n = 40) {                                   /* p: a programme or '' for all */
  if (!hasPos()) return []; if (p === 'TILES') return squares();
  const best = [];
  for (const r of p === 'XOTA' ? S.own : p ? REFS : REFS.concat(S.own)) {
    if (p && r.p !== p) continue; const d = km(S.lat, S.lon, r.lat, r.lon); if (d < 1000) best.push({...r, km: d, way: way(S.lat, S.lon, r.lat, r.lon)});
  }
  return best.sort((a, b) => a.km - b.km).slice(0, n);
}

/* ---------------------------------------------------------------- band plan, IARU Region 1 */
const bandOf = f => BANDS.find(b => f >= b[1] && f <= b[2]);
const HUE = {cw: '#4f8bf5', dig: '#e5a823', ssb: '#34d399', bcn: '#f87171', other: '#94a3b8'};
const kind = s => s[2] === 1 ? 'bcn' : /^(CW|Narrow|Weak)/.test(s[3]) ? 'cw' : /^(Digi|Data)/.test(s[3]) ? 'dig' : /^(All|SSB|FM|AM)/.test(s[3]) ? 'ssb' : 'other';
function verdict(f, mode) {                                  /* f in kHz; returns [good, text] */
  let lo = f, hi = f, need = 0; const lsb = f < 10000 && !(f > 5000 && f < 5500), dig = /FT8|FT4|JS8/.test(mode);
  if (mode === 'SSB') { if (lsb) lo -= 2.8; else hi += 2.8; need = 2700; }
  else if (mode === 'CW') { lo -= .075; hi += .075; need = 100; }
  else if (mode === 'RTTY') { lo -= .17; hi += .17; }
  else if (mode === 'AM' || mode === 'DV') { lo -= 3; hi += 3; need = 6000; }
  else if (mode === 'FM') { lo -= 8; hi += 8; need = f < 30000 ? 6000 : 12000; }
  const e = 1e-6, a = R1.find(s => lo >= s[0] - e && lo < s[1] - e), b = R1.find(s => hi > lo ? hi > s[0] + e && hi <= s[1] + e : hi >= s[0] - e && hi < s[1] - e);
  if (!a || !b) return [0, 'Outside the Region 1 plan'];
  let bw = 0;
  for (const s of R1) { if (s !== a && s !== b && !(s[0] < hi - e && s[1] > lo + e)) continue; if (s[2] === 1) return [0, 'Keep clear: ' + s[3]]; if (s[2] && (!bw || s[2] < bw)) bw = s[2]; }
  if (mode === 'AM' && bw >= 2700) need = 0;
  if (bw && need > bw) return [0, `${mode} is too wide here (${bw} Hz at most)`];
  if ((dig || mode === 'RTTY') && bw && bw <= 200) return [2, 'Check: 200 Hz at most here'];
  return [1, 'Fits the Region 1 plan'];
}

/* ---------------------------------------------------------------- propagation, the same rough model as the radio app */
function sunAt(t) {
  const d0 = Date.UTC(t.getUTCFullYear(), 0, 0), day = Math.floor((t - d0) / 864e5), h = t.getUTCHours() + t.getUTCMinutes() / 60, b = 2 * PI * (day - 81) / 364;
  const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b), dec = -23.44 * D * Math.cos(2 * PI * (day + 10) / 365.25);
  const cz = x => Math.sin(S.lat * D) * Math.sin(dec) + Math.cos(S.lat * D) * Math.cos(dec) * Math.cos((x + S.lon / 15 + eot / 60 - 12) * 15 * D);
  return {h, cz, dec, noon: 12 - S.lon / 15 - eot / 60};
}
function propagation(t = new Date()) {
  const u = sunAt(t), c1 = u.cz(u.h - 1), c = u.cz(u.h), flux = sun.sfi || S.sfi || 100, k = sun.kp > 0 ? sun.kp : 2;
  const day = 7 + .045 * (flux - 70), nt = 3 + .015 * (flux - 70); let fo = nt + (c1 > 0 ? (day - nt) * c1 ** .25 * (1 - .25 * (1 - c1)) : 0);
  if (k > 3) fo *= 1 - .05 * (k - 3);
  const muf = 3.2 * fo, luf = c > 0 ? 3 + 5.5 * Math.sqrt(c) : 1.5, x = (Math.sin(-.833 * D) - Math.sin(S.lat * D) * Math.sin(u.dec)) / (Math.cos(S.lat * D) * Math.cos(u.dec));
  const hm = z => { const m = (Math.round(z * 60) % 1440 + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }, w = Math.acos(Math.max(-1, Math.min(1, x))) / D / 15;
  return {muf, flux, light: c > .05 ? 'day' : c < -.1 ? 'night' : 'grey line', sun: x >= 1 ? 'Sun stays down today' : x <= -1 ? 'Sun stays up today' : `Sun ${hm(u.noon - w)} to ${hm(u.noon + w)} UTC`,
    rate: f => f > muf ? 'SHUT' : f > .85 * muf ? 'EDGE' : f < .55 * luf ? 'POOR' : f < luf ? 'NEAR' : 'GOOD'};
}
async function getSun() {
  const j = async p => (await fetch('https://services.swpc.noaa.gov/products/' + p)).json();
  try { const a = [].concat(await j('summary/10cm-flux.json')).pop(), k = (await j('noaa-planetary-k-index.json')).pop(); const s = +(a.flux ?? a.Flux), q = +(k.Kp ?? k[1]); if (s >= 50 && s < 500) { sun = {sfi: s, kp: q >= 0 && q <= 9 ? q : -1}; S.sfi = s; save(); } } catch {}
  if (view === 'BANDS') draw();
}

/* ---------------------------------------------------------------- live spots */
const FEED = {
  POTA: () => 'https://api.pota.app/spot/activator', WWFF: () => 'https://spots.wwff.co/static/spots.json', WWBOTA: () => 'https://api.wwbota.org/spots/?age=1',
  HOTA: () => 'https://cqhota.app/api/v1/spots?since=' + new Date(Date.now() - 36e5).toISOString().slice(0, 19) + 'Z',
};
function readSpot(p, x) {
  let f = parseFloat(x.frequency_khz ?? x.freq_khz ?? x.frequency ?? x.freq); if (f < 1000) f = Math.round(f * 1e6) / 1000;
  const when = String(x.spotTime ?? x.spot_time_formatted ?? x.time ?? x.created_at ?? ''), t = Date.parse(when.slice(0, 19).replace(' ', 'T') + 'Z'), age = Math.max(0, Math.round((Date.now() - t) / 6e4));
  const ref = x.reference ?? x.references?.[0]?.reference, call = x.activator ?? x.callsign ?? x.call;
  if (!f || !ref || !call || age > 60 || x.invalid || x.type === 'QRT' || x.ended) return null;
  return {p, call: String(call), ref: String(ref), f, mode: String(x.mode || '').toUpperCase(), age: isNaN(age) ? null : age};
}
async function getSpots() {
  spotAt = Date.now();
  await Promise.all(Object.keys(FEED).map(async p => {
    try { const r = await fetch(FEED[p]()); if (!r.ok) throw 0; let j = await r.json(); j = Array.isArray(j) ? j : j.spots || j.data || []; spots = spots.filter(s => s.p !== p).concat(j.map(x => readSpot(p, x)).filter(Boolean)); feeds[p] = 1; } catch { feeds[p] = -1; }
    if (view === 'SPOTS') draw();
  }));
}

/* ---------------------------------------------------------------- log */
const utc = t => { const d = new Date(t).toISOString(); return {date: d.slice(0, 10), time: d.slice(11, 16), adate: d.slice(0, 10).replace(/-/g, ''), atime: d.slice(11, 19).replace(/:/g, '')}; };
const key = q => utc(q.t).date + ' ' + (q.ref ? q.p + ' ' + q.ref : 'no reference');
function count(a) { const d = utc(Date.now()).date, l = S.log.filter(q => q.p === a.p && q.ref === a.id && utc(q.t).date === d); return PROG[a.p][4] ? new Set(l.map(q => q.call)).size : l.length; }
function adif(list) {
  const f = (k, v) => { v = String(v ?? '').normalize('NFKD').replace(/[^\x20-\x7e]/g, ''); return v ? `<${k}:${v.length}>${v} ` : ''; };
  const M = {FT4: ['MFSK', 'FT4'], JS8: ['MFSK', 'JS8'], DV: ['DIGITALVOICE', 'DSTAR']}, own = {SOTA: 'MY_SOTA_REF', POTA: 'MY_POTA_REF', WWFF: 'MY_WWFF_REF'}, his = {SOTA: 'SOTA_REF', POTA: 'POTA_REF', WWFF: 'WWFF_REF'};
  return 'FIELDOPS log\r\n<ADIF_VER:5>3.1.4 <PROGRAMID:8>FIELDOPS <EOH>\r\n' + list.map(q => {
    const u = utc(q.t), [m, s] = M[q.mode] || [q.mode, ''], b = bandOf(q.f);
    return f('CALL', q.call) + f('QSO_DATE', u.adate) + f('TIME_ON', u.atime) + f('BAND', b && b[0].toUpperCase()) + f('FREQ', +(q.f / 1000).toFixed(6)) + f('MODE', m) + f('SUBMODE', s) + f('RST_SENT', q.s) + f('RST_RCVD', q.r)
      + f('STATION_CALLSIGN', q.my) + f('OPERATOR', (q.my || '').split('/').sort((a, b) => b.length - a.length)[0]) + f('MY_GRIDSQUARE', q.grid)
      + (q.ref ? f('MY_SIG', q.p) + f('MY_SIG_INFO', q.ref) + (own[q.p] ? f(own[q.p], q.ref) : '') : '') + (q.hp && q.hr ? f('SIG', q.hp) + f('SIG_INFO', q.hr) + (his[q.hp] ? f(his[q.hp], q.hr) : '') : '') + f('COMMENT', q.note) + '<EOR>\r\n';
  }).join('');
}
async function send(name, text) {
  const file = new File([text], name, {type: 'text/plain'});
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files: [file]})) try { return await navigator.share({files: [file]}); } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}

/* ---------------------------------------------------------------- dialogs */
function ask(title, body, acts, submit) {
  dlg.innerHTML = `<form><h2>${esc(title)}</h2>${body}<p id="err" role="alert"></p><div class="acts">${acts}</div></form>`;
  const form = dlg.firstChild; form.onsubmit = e => { e.preventDefault(); const m = submit?.(Object.fromEntries(new FormData(form)), e.submitter?.value); if (m) $('#err').textContent = m; else dlg.close(); };
  dlg.showModal(); $('#d-x').onclick = () => dlg.close();
}
const inp = (n, l, v = '', x = '') => `<label>${l}<input id="d-${n}" name="${n}" value="${esc(v)}" autocomplete="off" ${x}></label>`;
const opt = (n, l, list, v) => `<label>${l}<select id="d-${n}" name="${n}">${list.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
const X = '<button class="act" type="button" id="d-x">Cancel</button>', OK = t => `<button class="act go" value="ok">${t}</button>`, CAPS = 'autocapitalize="characters" spellcheck="false"';
const rst = m => /SSB|FM|AM|DV/.test(m) ? '59' : /CW|RTTY/.test(m) ? '599' : '';
function logQso(q = null, pre = {}) {
  const v = q || {f: pre.f ?? S.f, mode: pre.mode ?? S.mode, call: pre.call, hp: pre.hp ?? S.act?.p, hr: pre.hr}, i = q ? S.log.indexOf(q) : -1;
  ask(q ? 'Change contact' : 'Log QSO', '<div class="f"><div class="wide">' + inp('call', 'Their callsign', v.call, CAPS + ' required') + '</div>' + inp('f', 'Frequency, kHz', v.f, 'inputmode="decimal" required') + opt('mode', 'Mode', MODES, v.mode)
    + inp('s', 'RST sent', v.s ?? rst(v.mode), 'inputmode="text"') + inp('r', 'RST received', v.r ?? rst(v.mode)) + opt('hp', 'Their programme', ['', ...Object.keys(PROG)], v.hr ? v.hp : pre.hp || S.act?.p || '') + inp('hr', 'Their reference, if any', v.hr, CAPS) + '<div class="wide">' + inp('note', 'Note', v.note) + '</div></div>',
    X + (q ? '<button class="act del" value="del" formnovalidate>Delete</button>' : '') + OK('Save'), (d, how) => {
      if (how === 'del') { S.log.splice(i, 1); save(); draw(); return; }
      const f = parseFloat(d.f.replace(',', '.')), call = d.call.trim().toUpperCase();
      if (!/^[A-Z0-9/]{3,}$/.test(call) || !/\d/.test(call)) return 'Check the callsign.';
      if (!bandOf(f)) return 'That frequency is not in an amateur band. Use kHz, for example 14285.';
      const n = {call, f, mode: d.mode, s: d.s.trim(), r: d.r.trim(), hp: d.hr.trim() ? d.hp : '', hr: d.hr.trim().toUpperCase(), note: d.note.trim()};
      if (q) Object.assign(q, n); else S.log.push({t: Date.now(), my: S.call, grid: hasPos() ? grid(S.lat, S.lon) : '', p: S.act?.p || '', ref: S.act?.id || '', ...n});
      S.f = f; S.mode = d.mode; save(); draw(); if (saveFailed) return 'This browser would not save the log. Export it now.';
    });
  const m = $('#d-mode'); let was = v.mode; m.onchange = () => { for (const k of ['#d-s', '#d-r']) if ($(k).value === rst(was)) $(k).value = rst(m.value); was = m.value; };
}
function setRef(p) {
  ask(p + ' reference', inp('id', p === 'TILES' ? 'Locator, six characters' : 'Reference', sel[p]?.id, CAPS + ' required'), X + OK('Use it'), d => {
    const id = d.id.trim().toUpperCase().slice(0, 20); if (!id) return 'Type a reference.';
    const r = (p === 'XOTA' ? S.own : REFS).find(r => r.p === p && r.id.toUpperCase() === id); if (p === 'TILES' && !fromGrid(id)) return 'A locator looks like KM17ux.';
    const g = p === 'TILES' && fromGrid(id); sel[p] = g ? {p, id: grid(g.lat, g.lon), name: '', ...g} : r ? {...r, ...(hasPos() ? {km: km(S.lat, S.lon, r.lat, r.lon), way: way(S.lat, S.lon, r.lat, r.lon)} : {})} : {p, id, name: 'not in your list'}; draw();
  });
}
function addPlace() {
  ask('Add a place here', inp('id', 'Short name', '', CAPS + ' maxlength="12" required') + inp('name', 'Description') + `<p class="dim">At ${S.lat.toFixed(4)}, ${S.lon.toFixed(4)}</p>`, X + OK('Add'), d => {
    const id = d.id.trim().toUpperCase().replace(/,/g, ' '); if (!id) return 'Give it a name.'; if (S.own.some(o => o.id === id)) return 'You already have a place with that name.';
    S.own.push({p: 'XOTA', id, name: d.name.trim().replace(/,/g, ' '), lat: S.lat, lon: S.lon}); save(); draw();
  });
}
function exportLog() {
  const g = {}; for (const q of S.log) (g[key(q)] ||= []).push(q); const k = Object.keys(g).reverse();
  ask('Save ADIF', opt('w', 'Which contacts', [...k.map(x => `${x} (${g[x].length})`), `Everything (${S.log.length})`]), X + OK('Save'), d => {
    const i = $('#d-w').selectedIndex, l = k[i] ? g[k[i]] : S.log; send(`${(l[0].my || 'LOG')}@${k[i] ? (l[0].ref || 'LOG') + '-' + utc(l[0].t).adate : 'ALL'}.adi`.replace(/[^\w@.-]/g, '-'), adif(l));
  });
}

/* ---------------------------------------------------------------- views: [title, icon, html, hint, buttons] */
const go = v => { location.hash = v; }, back = ['Back', () => go('')], blank = ['', null];
const noPos = '<div class="none"><p>No position yet.</p><p>Use GPS or type your locator under Position and setup.</p><button class="act go" data-go="SET">Set position</button></div>';
function vHome() {
  return ['FIELD OPERATIONS', '', '<div class="home">' + HOME.map(([k, c, a, b]) => `<button class="tile${S.act?.p === k ? ' sel' : ''}" style="--c:${c}" data-go="${k}">${icon(k)}<strong>${k === 'SET' ? 'SETUP' : k}</strong><span>${a}<br>${b}</span></button>`).join('') + '</div>',
    S.act ? `Active: ${S.act.p} ${S.act.id}` : 'Choose a programme to start', [['FIELD OPS', () => go(''), 1], ['Log\nQSO', () => logQso()], ['Spots', () => go('SPOTS')], ['Bands', () => go('BANDS')], ['Log', () => go('LOG')]]];
}
function vProg(p) {
  const nota = p === 'NOTA', list = near(nota ? '' : p), on = S.act && (nota || S.act.p === p) ? S.act : null, cur = sel[p] && (on === null || sel[p].id !== on.id) ? sel[p] : on || list[0], c = PROG[cur?.p || p]?.[0] || '#e2e8f0', active = on && cur && on.id === cur.id && on.p === cur.p;
  const need = cur && PROG[cur.p], n = active ? count(on) : 0;
  const left = `<div class="box" style="--c:${c}"><div class="ref">${icon(cur?.p || p)}<div><h2>${esc(cur?.id || p)}</h2><p>${esc(cur ? cur.name : PROG[p] ? PROG[p][1] + ' ' + PROG[p][2] : 'Nearest of all')}</p></div></div>`
    + (cur ? `<p style="margin-top:12px">${cur.km !== undefined ? cur.km.toFixed(1) + ' km ' + (cur.way || '') : ''}</p>` + (cur.lat !== undefined ? `<p>${cur.lat.toFixed(4)}, ${cur.lon.toFixed(4)}</p>` : '') : '')
    + `<p class="dim">${hasPos() ? 'Position from ' + (S.src === 'GPS' ? 'GPS' : 'locator') : 'No position'}</p>`
    + `<p class="dim" style="margin-top:14px;font-size:13px">STATUS</p><p class="st${active ? ' on' : ''}"><i></i>${active ? 'ACTIVE' : 'NOT ACTIVE'}</p>`
    + (need ? `<p>${n} of ${need[3]} ${need[4] ? 'stations' : need[3] > 1 ? 'QSOs' : 'QSO'} today</p><div class="track" style="--b:${n >= need[3] ? 'var(--ok)' : 'var(--warn)'}"><i style="width:${Math.min(100, n / need[3] * 100)}%"></i></div>` : '') + '</div>';
  const g = nota ? '76px 1fr 84px' : '98px 52px 1fr', empty = !hasPos() ? noPos : p === 'XOTA' ? '<div class="none"><p>No places of your own yet.</p><p>Tap Add here to save this spot.</p></div>'
    : `<div class="none"><p>${REFS.length ? 'Nothing within 1000 km in your list.' : 'No reference list yet.'}</p>${REFS.length ? '' : '<p>Make REFS.CSV on your PC with Get-FieldLists.ps1, then load it under Position and setup. You can still type a reference with Ref...</p>'}</div>`;
  const right = `<div style="--g:${g};--c:${c}">` + (list.length ? `<div class="head">${nota ? '<span>FOR</span><span>REFERENCE</span><span>KM</span>' : `<span>${p === 'TILES' ? 'TILE' : 'REF'}</span><span>KM</span><span>NAME</span>`}</div>` : '') + '<div class="list">' + (list.length ? list.map((r, i) => {
    const s = cur && r.id === cur.id && r.p === cur.p ? ' sel' : '', d = r.km.toFixed(1) + (r.way && nota ? ' ' + r.way : ''); return `<button class="row${s}" data-i="${i}">` + (nota ? `<span${s ? '' : ` style="color:${PROG[r.p][0]}"`}>${r.p}</span><span>${esc(r.id)}</span><span>${d}</span>` : `<span>${esc(r.id)}</span><span>${d}</span><span>${esc(r.name)}</span>`) + '</button>';
  }).join('') : empty) + '</div></div>';
  after = () => main.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { sel[p] = list[+b.dataset.i]; const y = main.scrollTop; draw(); main.scrollTop = y; });
  const start = active ? ['Stop', () => { S.act = null; save(); draw(); }, 1] : ['Start', cur && (() => { S.act = {p: cur.p, id: cur.id, name: cur.name, km: cur.km, way: cur.way, lat: cur.lat, lon: cur.lon}; sel[p] = null; save(); draw(); })];
  return [nota ? 'NEAREST OF ALL' : p + ' MODE', p, `<div class="two">${left}${right}</div>`, p === 'TILES' ? 'km: to the edge of each square' : 'Tap a place, then Start', [start, ['Log\nQSO', () => logQso()], p === 'XOTA' ? ['Add\nhere', hasPos() && addPlace] : FEED[p] ? ['Spots', () => { tab.prog = p; go('SPOTS'); }] : ['Spots', null], nota ? blank : ['Ref...', () => setRef(p)], back]];
}
function vLog() {
  const l = S.log.map((q, i) => [q, i]).reverse().slice(0, 300), g = '28px 48px 1fr 44px 44px';
  after = () => main.querySelectorAll('[data-i]').forEach(b => b.onclick = () => logQso(S.log[+b.dataset.i]));
  const day = utc(Date.now()).date;
  return ['LOGBOOK', 'LOG', `<div style="--g:${g}"><div class="head"><span>N</span><span>TIME</span><span>CALL</span><span>BAND</span><span>MODE</span></div><div class="list">` + (l.map(([q, i]) => `<button class="row" data-i="${i}"><span class="dim">${i + 1}</span><span>${utc(q.t).time}</span><span>${esc(q.call)}${q.hr ? `<br><small style="color:${PROG[q.hp]?.[0] || 'var(--info)'}">${esc(q.hr)}</small>` : ''}</span><span>${bandOf(q.f)?.[0] || ''}</span><span>${esc(q.mode)}</span></button>`).join('')
    || '<div class="none"><p>No contacts yet.</p><p>Tap Log QSO after each contact. The time is set when you save.</p></div>') + '</div></div>',
    `${S.log.length} QSOs, ${S.log.filter(q => utc(q.t).date === day).length} today. ${S.act ? S.act.p + ' ' + S.act.id : 'No activation'}`, [['LOG', () => {}, 1], ['Log\nQSO', () => logQso()], ['Save\nADIF', S.log.length ? exportLog : null], S.act ? [`<b>${S.act.p}</b>${esc(S.act.id)}`, () => go(S.act.p), 0, 1] : blank, back]];
}
const HF = [['80m', 3600], ['60m', 5360], ['40m', 7100], ['30m', 10120], ['20m', 14200], ['17m', 18100], ['15m', 21200], ['12m', 24900], ['10m', 28400]];
const RATE = {GOOD: [90, 'var(--ok)'], NEAR: [55, 'var(--warn)'], EDGE: [40, 'var(--warn)'], POOR: [20, 'var(--err)'], SHUT: [0, 'var(--dim)']};
function vBands() {
  if (!hasPos()) return ['BANDS', 'BANDS', noPos, '', [blank, blank, blank, blank, back]];
  const p = propagation(), n = b => spots.filter(s => bandOf(s.f)?.[0] === b).length;
  return ['BANDS', 'BANDS', `<div class="box"><p class="gold">MUF about ${p.muf.toFixed(0)} MHz, ${p.light}</p><p class="dim">Solar flux ${sun.sfi || S.sfi || '100 (assumed)'}${sun.sfi ? '' : S.sfi ? ' (saved)' : ''}, Kp ${sun.kp >= 0 ? sun.kp.toFixed(1) : 'unknown'}. ${p.sun}.</p><div class="bands" style="margin-top:12px">`
    + HF.map(([b, f]) => { const r = p.rate(f / 1000), [w, c] = RATE[r], k = n(b); return `<div class="band"><span>${b}</span><div class="track" style="--b:${c}"><i style="width:${w}%"></i></div><small style="color:${c}">${r}</small><small class="dim">${spotAt ? k + (k === 1 ? ' spot' : ' spots') : ''}</small></div>`; }).join('')
    + '</div></div><p class="dim" style="font-size:13px;padding:0 6px">GOOD: worth trying first. NEAR: short distances. EDGE: may close soon. POOR: absorbed by day. SHUT: above the MUF.</p>', 'A rough model. Listen first.', [['BANDS', () => {}, 1], ['Update', () => { getSun(); getSpots(); }], ['Spots', () => go('SPOTS')], ['Band\nplan', () => go('PLAN')], back]];
}
function vSpots() {
  if (Date.now() - spotAt > 12e4) getSpots();
  const l = spots.filter(s => (!tab.prog || s.p === tab.prog) && (!tab.band || bandOf(s.f)?.[0] === tab.band)).sort((a, b) => (a.age ?? 99) - (b.age ?? 99)).slice(0, 200), bs = BANDS.filter(b => spots.some(s => bandOf(s.f) === b)).map(b => b[0]);
  const ch = (k, list) => `<div class="chips">` + ['', ...list].map(v => `<button data-${k}="${v}" class="${tab[k] === v ? 'on' : ''}">${v || 'All'}</button>`).join('') + '</div>', ok = Object.values(feeds).filter(x => x > 0).length, bad = Object.keys(feeds).filter(k => feeds[k] < 0), wait = Object.keys(feeds).length < 4;
  after = () => { for (const k of ['prog', 'band']) main.querySelectorAll(`[data-${k}]`).forEach(b => b.onclick = () => { tab[k] = b.dataset[k]; draw(); });
    main.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const s = l[+b.dataset.i]; logQso(null, {call: s.call, f: s.f, mode: MODES.includes(s.mode) ? s.mode : 'SSB', hp: s.p, hr: s.ref}); }); };
  return ['LIVE SPOTS', 'SPOTS', ch('prog', Object.keys(FEED)) + ch('band', bs) + `<div style="--g:62px 36px 1fr 76px 24px"><div class="head"><span>KHZ</span><span>MODE</span><span>CALL</span><span>REF</span><span>MIN</span></div><div class="list">` + (l.map((s, i) => `<button class="row" data-i="${i}"><span>${Math.round(s.f * 10) / 10}</span><span>${esc(s.mode)}</span><span>${esc(s.call)}</span><span style="color:${PROG[s.p][0]}">${esc(s.ref)}</span><span class="dim">${s.age ?? ''}</span></button>`).join('')
    || `<div class="none"><p>${wait ? 'Loading...' : ok ? 'No spots here right now.' : 'No connection. Spots need the internet.'}</p></div>`) + '</div></div>', `${l.length} spots. Tap one to log it.${bad.length ? ' No answer: ' + bad.join(', ') + '.' : ''}`, [['SPOTS', () => {}, 1], ['Update', getSpots], ['Bands', () => go('BANDS')], ['Log', () => go('LOG')], back]];
}
function vPlan() {
  const b = BANDS.find(b => b[0] === tab.plan), segs = R1.filter(s => s[0] >= b[1] && s[0] < b[2]), lo = segs[0][0], hi = segs.at(-1)[1], inn = S.f >= lo && S.f <= hi, [g, t] = verdict(S.f, S.mode), num = x => x >= 50000 ? (x / 1000).toFixed(3) : +x.toFixed(1);
  after = () => { main.querySelectorAll('[data-b]').forEach(e => e.onclick = () => { tab.plan = e.dataset.b; const s = R1.filter(s => s[0] >= BANDS.find(x => x[0] === tab.plan)[1]); S.f = (s.find(x => kind(x) === 'ssb') || s[0])[0] + 3; save(); draw(); });
    const set = () => { const f = parseFloat($('#pf').value.replace(',', '.')); if (f > 0) { S.f = f; const n = bandOf(f); if (n) tab.plan = n[0]; } S.mode = $('#pm').value; save(); draw(); }; $('#pf').onchange = $('#pm').onchange = set; };
  return ['BAND PLAN', 'PLAN', '<div class="chips">' + BANDS.map(x => `<button data-b="${x[0]}" class="${x === b ? 'on' : ''}">${x[0]}</button>`).join('') + `</div><div class="box"><div class="f"><label>Frequency, kHz<input id="pf" inputmode="decimal" value="${S.f}"></label><label>Mode<select id="pm">${MODES.map(m => `<option${m === S.mode ? ' selected' : ''}>${m}</option>`).join('')}</select></label></div><p class="verdict" style="margin-top:10px;--v:${['var(--err)', 'var(--ok)', 'var(--warn)'][g]}">${t}</p><div class="strip">`
    + segs.map(s => `<i style="flex:${s[1] - s[0]} 0 0;--b:${HUE[kind(s)]}"></i>`).join('') + (inn ? `<u style="left:${(S.f - lo) / (hi - lo) * 100}%"></u>` : '') + '</div></div><div class="list" style="margin-top:10px;--g:14px 10.6em 1fr;--c:#3a2e0c">' + segs.map(s => `<div class="row${S.f >= s[0] && S.f < s[1] ? ' sel" style="color:var(--goldtx)' : ''}"><i class="key" style="--b:${HUE[kind(s)]}"></i><span>${num(s[0])}-${num(s[1])}</span><span>${s[3]}</span></div>`).join('') + '</div>',
    'IARU Region 1. Advice only: check your licence.', [['PLAN', () => {}, 1], ['Bands', () => go('BANDS')], ['Spots', () => { tab.band = tab.plan; go('SPOTS'); }], ['Log\nQSO', () => logQso()], back]];
}
function vSet() {
  after = () => { $('#s-call').onchange = e => { S.call = e.target.value.trim().toUpperCase(); save(); draw(); }; $('#s-grid').onchange = e => { const g = fromGrid(e.target.value); if (g) { S.lat = g.lat; S.lon = g.lon; S.src = 'QTH'; gpsMsg = 'Position set from your locator'; save(); } else gpsMsg = 'A locator looks like KM17ux'; draw(); };
    $('#s-file').onchange = e => e.target.files[0] && importRefs(e.target.files[0]); $('#s-gps').onclick = gps; };
  return ['SETUP', 'SET', `<div class="two"><div class="box"><div class="f"><label class="wide">Your callsign<input id="s-call" value="${esc(S.call)}" ${CAPS} autocomplete="off" placeholder="SV0ABC/P"></label><label>Locator<input id="s-grid" value="${hasPos() ? grid(S.lat, S.lon) : ''}" autocomplete="off" spellcheck="false" placeholder="KM17ux"></label><div style="align-self:end"><button class="act go" id="s-gps" style="width:100%">Use GPS</button></div></div><p class="dim" style="margin-top:10px">${esc(gpsMsg || (hasPos() ? S.lat.toFixed(4) + ', ' + S.lon.toFixed(4) : 'No position yet'))}</p></div>`
    + `<div class="box"><label>Reference list, REFS.CSV<input id="s-file" type="file" accept=".csv,text/csv,text/plain"></label><p class="dim" style="margin-top:10px">${esc(refsInfo || 'No list loaded. Get-FieldLists.ps1 makes one on your PC.')}</p><p class="dim">${S.own.length} of your own places</p></div></div>`,
    'Everything stays on this phone. Save your log as ADIF often.', [['SETUP', () => {}, 1], blank, blank, ['Log', () => go('LOG')], back]];
}
let after = null;
function draw() {
  after = null; const h = location.hash.slice(1), r = view = PROG[h] || ['NOTA', 'LOG', 'BANDS', 'SPOTS', 'PLAN', 'SET'].includes(h) ? h : '';
  const [title, ic, html, hint, btns] = r === '' ? vHome() : r === 'LOG' ? vLog() : r === 'BANDS' ? vBands() : r === 'SPOTS' ? vSpots() : r === 'PLAN' ? vPlan() : r === 'SET' ? vSet() : vProg(r);
  $('#title').textContent = title; $('#hi').innerHTML = ic ? icon(ic) : ''; main.innerHTML = html; $('#hint').textContent = saveFailed ? 'This browser is not saving. Export your log.' : hint;
  $('#pos span').textContent = hasPos() ? S.src : 'NO POS'; $('#pos i').style.background = !hasPos() ? 'var(--err)' : S.src === 'GPS' ? 'var(--ok)' : 'var(--warn)';
  $('#nav').innerHTML = btns.map(([t, f, on, raw], i) => `<button data-n="${i}" class="${on ? 'on' : ''}" ${f ? '' : 'disabled'}>${raw ? t : esc(t).replace(/\n/g, '<br>')}</button>`).join('');
  $('#nav').querySelectorAll('button').forEach((b, i) => { b.onclick = btns[i][1] || null; });
  main.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => go(b.dataset.go); }); after?.();
  main.querySelectorAll('.chips .on').forEach(b => { b.parentNode.scrollLeft = b.offsetLeft - b.parentNode.offsetLeft - 60; });
}
const clock = () => { $('#clock').innerHTML = new Date().toISOString().slice(11, 16) + '<small>Z</small>'; };
addEventListener('hashchange', () => { draw(); main.scrollTop = 0; }); $('#pos').onclick = () => go('SET');
clock(); setInterval(clock, 5000); draw(); loadRefs(); getSun();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});

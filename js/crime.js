/* Knock Map: Crime pins. Drop a pin where a break-in, theft or vandalism happened (from the news, a police release, an owner,
   or what you saw). The map shows them, each business shows what happened near it, and each pin lists the prospects and customers
   within a quarter mile so you can work the area while it's fresh.
   Stored in state.crimes[id] = { id, t, day, type, where: 'biz'|'home'|'unk', lat, lon, addr, zip, city, source, notes, status, updatedAt } */
'use strict';

const CRIME_TYPES = [
  { k: 'burglary', label: 'Break-in / burglary', letter: 'B' },
  { k: 'theft', label: 'Theft / shoplifting', letter: 'T' },
  { k: 'robbery', label: 'Robbery', letter: 'R' },
  { k: 'vandal', label: 'Vandalism / graffiti', letter: 'V' },
  { k: 'vehicle', label: 'Vehicle theft / break-in', letter: 'C' },
  { k: 'other', label: 'Other', letter: '!' },
];
const CT = Object.fromEntries(CRIME_TYPES.map(c => [c.k, c]));
const CRIME_COLOR = '#be123c';
const CRIME_MILES = 0.25;
let currentCrime = null;
const crimeMarkers = new Map();

function crimeAgeDays(c) { const [y, m, d] = (c.day || todayStr()).split('-').map(Number); return Math.floor((Date.now() - new Date(y, m - 1, d).getTime()) / 864e5); }
function liveCrimes(days) { return Object.values(state.crimes || {}).filter(c => c.status !== 'gone' && c.lat != null && (days == null || crimeAgeDays(c) <= days)); }
function crimeNear(lat, lon, days, miles) {
  return liveCrimes(days == null ? 365 : days).map(c => ({ c, d: dist(lat, lon, c.lat, c.lon) })).filter(x => x.d <= (miles || CRIME_MILES)).sort((a, b) => a.d - b.d);
}
function crimeAgo(c) { const d = crimeAgeDays(c); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 45 ? d + ' days ago' : Math.round(d / 30) + ' months ago'; }
function crimeTitle(c) { return (CT[c.type] || CT.other).label; }

// ---------- adding ----------
function crimeTypeModal() {
  showModal(`<h3>What happened?</h3>
   ${CRIME_TYPES.map(t => `<button class="btn block" data-ctype-new="${t.k}" style="justify-content:flex-start;padding:13px"><span class="pill" style="--c:${CRIME_COLOR};margin-right:8px">${t.letter}</span>${t.label}</button>`).join('')}
   <button class="btn block ghost" id="ctCancel">Cancel</button>`);
  $('#modalBody').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'ctCancel') { hideModal(); $('#modalBody').onclick = null; return; }
    if (b.dataset.ctypeNew) { hideModal(); $('#modalBody').onclick = null; addCrimeHere(b.dataset.ctypeNew); }
  };
}
function addCrimeHere(type) {
  const at = me ? { lat: me.lat, lon: me.lon } : (() => { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; })();
  const id = 'x' + Date.now().toString(36), z = zipOf(at.lat, at.lon);
  state.crimes = state.crimes || {};
  state.crimes[id] = { id, t: Date.now(), day: todayStr(), type, where: 'unk', lat: +at.lat.toFixed(6), lon: +at.lon.toFixed(6), addr: '', zip: z ? z.zip : '', city: z ? z.city : '', source: '', notes: '', status: 'active', updatedAt: Date.now() };
  state.updatedAt = Date.now(); commit();
  switchView('map'); map.setView([at.lat, at.lon], Math.max(map.getZoom(), 17));
  openCrime(id);
  toast('Crime pin dropped' + (me ? ' where you are' : ' at the map center (no GPS). Use Move pin to place it.'));
  crimeAddress(id);
}
async function crimeAddress(id) {
  const c = state.crimes[id]; if (!c || c.addr) return;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&lat=${c.lat}&lon=${c.lon}`, { headers: { Accept: 'application/json' } });
    const a = (await r.json()).address || {}, street = [a.house_number, a.road].filter(Boolean).join(' ');
    if (street && state.crimes[id] && !state.crimes[id].addr) { state.crimes[id].addr = street; state.crimes[id].updatedAt = state.updatedAt = Date.now(); commit(); if (currentCrime === id) openCrime(id); }
  } catch (e) { /* no address is fine */ }
}

// ---------- automatic feed ----------
// A daily scheduled sweep writes crime-feed.json into the private data repo. New items become pins here;
// anything already in state.crimes (including removed ones, status 'gone') is never re-added.
let crimeFeedInfo = null;
async function loadCrimeFeed(force) {
  if (!syncReady()) return;
  if (!force && settings.crimeFeedAt && Date.now() - settings.crimeFeedAt < 3600e3) { crimeFeedInfo = crimeFeedInfo || settings.crimeFeedInfo || null; if (crimeFeedInfo) return; }
  try {
    const r = await gh('crime-feed.json'); if (r.status === 404) { crimeFeedInfo = { none: true }; return; }
    if (!r.ok) return;
    const j = await r.json();
    const raw = await gh('crime-feed.json', { headers: { Accept: 'application/vnd.github.raw+json' } });
    const feed = JSON.parse(j.content ? b64ToUtf8(j.content) : await raw.text());
    state.crimes = state.crimes || {};
    let added = 0;
    for (const it of feed.items || []) {
      if (!it.id || state.crimes[it.id]) continue;
      const z = it.lat != null ? zipOf(it.lat, it.lon) : null;
      state.crimes[it.id] = { id: it.id, t: Date.now(), day: it.day || todayStr(), type: CT[it.type] ? it.type : 'other', where: it.where || 'unk',
        lat: it.lat != null ? +it.lat : null, lon: it.lon != null ? +it.lon : null, addr: it.addr || '', zip: it.zip || (z ? z.zip : ''), city: it.city || (z ? z.city : ''),
        source: it.source || '', notes: [it.headline, it.notes].filter(Boolean).join(' — '), auto: true, status: 'active', updatedAt: Date.now() };
      added++;
    }
    crimeFeedInfo = { sweepAt: feed.sweepAt, count: (feed.items || []).length, added };
    settings.crimeFeedAt = Date.now(); settings.crimeFeedInfo = crimeFeedInfo; saveLocalSoon && saveLocalSoon();
    if (added) { state.updatedAt = Date.now(); await commit(); }
    geocodeCrimes();
  } catch (e) { console.warn('crime feed', e); }
}
let crimeGeo = false;
async function geocodeCrimes() {
  if (crimeGeo) return; crimeGeo = true;
  try {
    for (const c of Object.values(state.crimes || {})) {
      if (c.lat != null || c.geoFail || c.status === 'gone' || !c.addr) continue;
      let hit; try { hit = await geocodeAddress({ addr: c.addr, city: c.city, zip: c.zip }); } catch (e) { break; }
      // news pins: a road-only guess or a spot outside the territory is worse than no pin
      if (!hit || (c.auto && (hit.approx || !zipOf(hit.lat, hit.lon)))) c.geoFail = true; else { c.lat = +hit.lat.toFixed(6); c.lon = +hit.lon.toFixed(6); const z = zipOf(c.lat, c.lon); if (z && !c.zip) c.zip = z.zip; }
      c.updatedAt = state.updatedAt = Date.now(); await commit();
      await new Promise(z => setTimeout(z, 1100));
    }
  } finally { crimeGeo = false; }
}
function crimeCardHtml() {
  const n = liveCrimes(30).length, f = crimeFeedInfo;
  const st = !syncReady() ? 'Turn on sync so the daily sweep can reach this app.' : f && f.none ? 'No sweep has run yet.' : f && f.sweepAt ? 'Last sweep ' + new Date(f.sweepAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.' : 'Checking…';
  return `<div class="card"><h3>Crime reports</h3>
   <p class="small">Found automatically once a day from police releases and local news, then added as pins with a source link. ${n} news and hand-added pins in the last 30 days. ${st} Delete any pin that is wrong.</p>
   ${typeof cityControlsHtml === 'function' ? `<p class="small"><b>Peoria</b> comes straight from city police data. <span class="city-status">${cityStatus()}</span> Other areas only show crimes found in news and police releases, so an empty area does not mean no crime.</p>${cityControlsHtml()}` : ''}
   <div class="row" style="margin-top:10px"><button class="btn" id="crimeRefresh">Check now</button> <button class="btn ghost" id="crimeManual">Add one by hand</button></div></div>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('#crimeRefresh')) { toast('Checking…'); if (typeof loadCityCrime === 'function') loadCityCrime(true); loadCrimeFeed(true).then(() => { const f = crimeFeedInfo; toast(!f ? 'Could not reach the feed. Is sync on?' : f.none ? 'No sweep has run yet. The first one is running now, check back in 15 minutes.' : f.added ? f.added + ' new crime pins added' : 'Up to date, nothing new'); renderSettings(); }); }
  else if (e.target.closest('#crimeManual')) crimeTypeModal();
});

// ---------- map pins ----------
function drawCrimes() {
  const show = filters.crime && !filters.planOnly ? liveCrimes(365) : [];
  const ids = new Set(show.map(c => c.id));
  for (const [id, m] of crimeMarkers) if (!ids.has(id)) { map.removeLayer(m); crimeMarkers.delete(id); }
  for (const c of show) {
    const old = crimeAgeDays(c) > 30, sel = currentCrime === c.id;
    const html = `<div class="crime-pin${old ? ' old' : ''}${sel ? ' sel' : ''}"><span>${(CT[c.type] || CT.other).letter}</span></div>`;
    const icon = L.divIcon({ className: '', html, iconSize: [24, 24], iconAnchor: [12, 12] });
    let m = crimeMarkers.get(c.id);
    if (!m) { m = L.marker([c.lat, c.lon], { icon, zIndexOffset: 600 }).addTo(map); m.on('click', () => openCrime(c.id)); crimeMarkers.set(c.id, m); }
    else { m.setLatLng([c.lat, c.lon]); m.setIcon(icon); }
  }
}

// ---------- the crime sheet ----------
function nearbyBiz(c) {
  const out = { prospects: [], customers: [] };
  for (const b of allBiz()) {
    const d = dist(c.lat, c.lon, b.lat, b.lon); if (d > CRIME_MILES) continue;
    if (isKeyAcct(b.id)) continue;
    if (custByBiz.has(b.id)) { out.customers.push({ b, d }); continue; }
    const st = statusOf(b.id); if (st === 'sold' || st === 'dead') continue;
    out.prospects.push({ b, d });
  }
  out.prospects.sort((x, y) => x.d - y.d); out.customers.sort((x, y) => x.d - y.d);
  return out;
}
function openCrime(id) {
  const c = (state.crimes || {})[id]; if (!c) return;
  current = null; currentPermit = null; currentLease = null; currentCrime = id;
  const nav = 'https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lon, today = todayStr();
  const nb = nearbyBiz(c);
  const row = ({ b, d }) => `<button class="futrow" data-xbiz="${b.id}"><span style="flex:1;text-align:left"><b>${esc(b.name)}</b><br><span class="small">${esc(b.cat)}${custByBiz.has(b.id) ? ' · Bay Alarm customer' : ' · ' + S[statusOf(b.id)].label}</span></span><span class="small">${fmtMi(d)}</span></button>`;
  const list = (arr, max) => arr.slice(0, max).map(row).join('') + (arr.length > max ? `<div class="small">+ ${arr.length - max} more</div>` : '');
  $('#sheetBody').innerHTML = `<div class="sh-title"><h3>${esc(crimeTitle(c))}${c.addr ? ': ' + esc(c.addr) : ''}</h3><button class="closex" data-xact="close" aria-label="Close">${ICON('x')}</button></div>
   <div class="meta"><span class="pill" style="--c:${CRIME_COLOR}">${esc(crimeTitle(c))}</span> ${fmtDate(c.day)} (${crimeAgo(c)})${c.zip ? ' · ' + esc(c.zip) + ' ' + esc(c.city || '') : ''}</div>
   <div class="actions"><a href="${nav}" target="_blank" rel="noopener">${ICON('nav')}Directions</a>${/^https?:/.test(c.source || '') ? `<a href="${esc(c.source)}" target="_blank" rel="noopener">${ICON('globe')}Source</a>` : ''}</div>
   ${c.auto && c.notes ? `<p><b>What happened:</b> ${esc(c.notes)}</p>` : ''}
   <div class="field"><label>Type</label><div class="chips" id="xType">${CRIME_TYPES.map(t => `<button class="chip ${c.type === t.k ? 'on' : ''}" data-xtype="${t.k}">${t.label}</button>`).join('')}</div></div>
   <div class="field"><label>Where it happened</label><div class="chips" id="xWhere">${[['biz', 'A business'], ['home', 'A home'], ['unk', 'Not sure']].map(([k, l]) => `<button class="chip ${c.where === k ? 'on' : ''}" data-xwhere="${k}">${l}</button>`).join('')}</div></div>
   <div class="two"><div class="field"><label>Date it happened</label><input data-xf="day" type="date" value="${esc(c.day)}" max="${today}"></div>
   <div class="field"><label>Address</label><input data-xf="addr" value="${esc(c.addr || '')}" placeholder="Street address"></div></div>
   <div class="field"><label>Where you heard it</label><input data-xf="source" value="${esc(c.source || '')}" placeholder="Owner next door, news link, police release…"></div>
   <div class="field"><label>Notes</label><textarea data-xf="notes" placeholder="What was taken or damaged, how they got in, what the owner said…">${esc(c.notes || '')}</textarea></div>
   <div class="sec-label"><span>Prospects within ¼ mile (${nb.prospects.length})</span></div>
   ${nb.prospects.length ? list(nb.prospects, 10) : '<div class="small">No prospects on the map this close.</div>'}
   ${nb.customers.length ? `<div class="sec-label"><span>Your customers within ¼ mile (${nb.customers.length})</span></div>${list(nb.customers, 6)}<div class="small">Good time for a wellness check.</div>` : ''}
   <div class="two" style="margin-top:12px"><button class="btn" data-xact="move">Move pin</button><button class="btn danger" data-xact="gone">Remove</button></div>`;
  $('#sheet').classList.remove('hidden'); drawMarkers();
}
function crimeSave(c) { c.updatedAt = state.updatedAt = Date.now(); commit(); }
$('#sheet').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || !currentCrime) return;
  const id = currentCrime, c = state.crimes[id]; if (!c) return;
  if (t.dataset.xact === 'close') { currentCrime = null; $('#sheet').classList.add('hidden'); drawMarkers(); return; }
  if (t.dataset.xact === 'gone') { c.status = 'gone'; crimeSave(c); currentCrime = null; $('#sheet').classList.add('hidden'); toast('Removed'); return; }
  if (t.dataset.xact === 'move') { currentCrime = null; $('#sheet').classList.add('hidden'); startPlace('crime:' + id); return; }
  if (t.dataset.xtype) { c.type = t.dataset.xtype; crimeSave(c); openCrime(id); return; }
  if (t.dataset.xwhere) { c.where = t.dataset.xwhere; crimeSave(c); openCrime(id); return; }
  if (t.dataset.xbiz) { currentCrime = null; switchView('map'); openBiz(t.dataset.xbiz, { fly: true }); return; }
});
$('#sheet').addEventListener('change', e => {
  const el = e.target; if (!currentCrime || !el.dataset.xf) return;
  const c = state.crimes[currentCrime]; if (!c) return;
  c[el.dataset.xf] = el.value.trim(); if (el.dataset.xf === 'day' && !c.day) c.day = todayStr();
  crimeSave(c); if (el.dataset.xf === 'day') openCrime(c.id);
});

// ---------- on each business: what happened near it ----------
function crimeBoxHtml(id) {
  const b = bizIndex.get(id); if (!b) return '';
  const near = crimeNear(b.lat, b.lon, 365), city = typeof cityNear === 'function' ? cityNear(b.lat, b.lon) : [];
  const cityLine = city.length ? `<div class="small">${city.length} Peoria police report${city.length === 1 ? '' : 's'} within ¼ mile, last ${cityDays() === 30 ? '30 days' : '6 months'}.</div>` : '';
  if (!near.length) return city.length ? `<div class="fu-box crime"><div class="lbl">Crime nearby</div>${cityLine}</div>` : '';
  const biz = near.filter(x => x.c.where === 'biz').length, recent = near.slice().sort((a, b2) => crimeAgeDays(a.c) - crimeAgeDays(b2.c));
  return `<div class="fu-box crime"><div class="lbl" style="display:flex;justify-content:space-between"><span>Crime nearby</span><span>${near.length} in 12 months</span></div>
   <div class="small">Within ¼ mile${biz ? ' · ' + biz + ' at businesses' : ''}. Most recent ${crimeAgo(recent[0].c)}.</div>${cityLine}
   ${recent.slice(0, 3).map(({ c, d }) => `<button class="futrow" data-xopen="${c.id}"><span style="flex:1;text-align:left"><b>${esc(crimeTitle(c))}</b>${c.addr ? '<br><span class="small">' + esc(c.addr) + '</span>' : ''}</span><span class="small" style="text-align:right">${crimeAgo(c)}<br>${fmtMi(d)}</span></button>`).join('')}</div>`;
}
$('#sheet').addEventListener('click', e => {
  const t = e.target.closest('[data-xopen]'); if (!t || currentCrime) return;
  const c = state.crimes[t.dataset.xopen]; if (!c) return;
  current = null; switchView('map'); map.setView([c.lat, c.lon], Math.max(map.getZoom(), 17)); openCrime(c.id);
});

// ---------- Plan tab ----------
function crimePlanHtml() {
  const list = liveCrimes(30).sort((a, b) => crimeAgeDays(a) - crimeAgeDays(b)); if (!list.length) return '';
  const all = allBiz().filter(b => !custByBiz.has(b.id) && !isKeyAcct(b.id) && !['sold', 'dead'].includes(statusOf(b.id)));
  return `<h2 class="sec warn">Recent crime to work (last 30 days, ${list.length})</h2>` + list.slice(0, 15).map(c => {
    const n = all.filter(b => dist(c.lat, c.lon, b.lat, b.lon) <= CRIME_MILES).length;
    return `<div class="item" data-crime="${c.id}"><span class="pin" style="background:${CRIME_COLOR};border-radius:3px"></span>
    <div class="main"><div class="nm">${esc(crimeTitle(c))}${c.addr ? ': ' + esc(c.addr) : ''}</div><div class="sub">${n} prospect${n === 1 ? '' : 's'} within ¼ mile${c.where === 'biz' ? ' · at a business' : ''}</div></div>
    <div class="right">${crimeAgo(c)}</div></div>`;
  }).join('');
}
$('#follow').addEventListener('click', e => {
  const it = e.target.closest('[data-crime]'); if (!it) return;
  const c = state.crimes[it.dataset.crime]; if (!c) return;
  switchView('map'); map.setView([c.lat, c.lon], 17); openCrime(c.id);
});

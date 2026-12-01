/* Knock Map: City police data. Peoria publishes its police cases as an open map layer. We read it live when the app opens:
   nothing is copied into your saved data, so there is nothing to sync and nothing to bog down. */
'use strict';

const PEORIA_URL = 'https://gis.peoriaaz.gov/arcgis/rest/services/PD/PD_Layers/MapServer/33/query';
const CITY_PROPERTY = { 'BURGLARY': 'burglary', 'BURGLARY VEHICLE': 'vehicle', 'STOLEN VEHICLE': 'vehicle', 'THEFT FROM VEHICLE': 'vehicle',
  'THEFT': 'theft', 'SHOPLIFTING': 'theft', 'ROBBERY': 'robbery', 'CRIMINAL DAMAGE': 'vandal', 'GRAFFITI': 'vandal', 'ARSON': 'vandal', 'FIRE ARSON INCENDIARY': 'vandal' };
// published in the same layer, but not crimes
const CITY_SKIP = ['ACCIDENT', 'AGENCY ASSIST', 'ANIMAL BITE', 'ANIMAL COMPLAINT', 'CHECK WELFARE', 'INJURED/SICK PERSON', 'MISSING PERSON', 'RUNAWAY', 'SEX OFFENDER NOTIFICATION'];
let cityRows = [], cityState = 'idle', cityLoadedKey = '', cityLoadedAt = 0;
const cityLayer = L.layerGroup();
let cityDrawn = '';

const cityDays = () => settings.cityDays === 183 ? 183 : 30;
const cityAll = () => settings.cityTypes === 'all';

function cityParse(f) {
  const a = f.attributes || {}, g = f.geometry || {}, kind = String(a.OCC_INC_TYPE || '').trim();
  if (!kind || CITY_SKIP.includes(kind) || !isFinite(g.x) || !isFinite(g.y) || !g.x || !g.y) return null;
  return { id: 'peo' + a.OBJECTID, day: String(a.FROM_DATETIME || '').slice(0, 10), kind, type: CITY_PROPERTY[kind] || 'other', lat: +g.y, lon: +g.x, addr: String(a.BLOCK || ''), city: 'Peoria', caseNo: String(a.CASE_NUM || '') };
}
async function cityPage(where, offset) {
  const q = new URLSearchParams({ where, outFields: 'OBJECTID,CASE_NUM,FROM_DATETIME,OCC_INC_TYPE,BLOCK', outSR: '4326', orderByFields: 'FROM_DATETIME DESC,OBJECTID DESC', resultOffset: offset, resultRecordCount: 1000, f: 'json' });
  let d;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
  try { const r = await fetch(PEORIA_URL + '?' + q, { signal: stop.signal }); d = await r.json(); }
  catch (e) { if (stop.signal.aborted) throw e; d = await jsonp(PEORIA_URL + '?' + q, 20000); }
  finally { clearTimeout(timer); }
  if (!d || d.error || !Array.isArray(d.features)) throw new Error('bad reply');
  return d;
}
async function loadCityCrime(force) {
  const key = cityDays() + '|' + cityAll();
  if (cityState === 'loading') return cityShowStatus();
  if (!force && key === cityLoadedKey && Date.now() - cityLoadedAt < 6 * 3600e3) { cityState = 'ok'; return cityShowStatus(); }
  cityState = 'loading'; cityShowStatus();
  try {
    let where = `FROM_DATETIME >= '${addDays(-cityDays())} 00:00:00'`;
    if (!cityAll()) where += ` AND OCC_INC_TYPE IN (${Object.keys(CITY_PROPERTY).map(k => `'${k}'`).join(',')})`;
    const out = [];
    for (let off = 0, page = 0; page < 20; page++) {
      const d = await cityPage(where, off);
      for (const f of d.features) { const c = cityParse(f); if (c) out.push(c); }
      off += d.features.length;
      if (!d.exceededTransferLimit || !d.features.length) break;
    }
    cityRows = out; cityLoadedKey = key; cityLoadedAt = Date.now(); cityState = 'ok';
  } catch (e) { console.warn('city crime', e); cityState = 'error'; }
  drawMarkers();
  cityShowStatus();
  if (cityState === 'ok' && key !== cityDays() + '|' + cityAll()) loadCityCrime(); // setting changed while loading
}
// only the status line changes, so anything being typed elsewhere in Settings is left alone
function cityShowStatus() { document.querySelectorAll('.city-status').forEach(el => { el.textContent = cityStatus(); }); }
function cityLive() { const key = cityDays() + '|' + cityAll(); return key === cityLoadedKey ? cityRows : []; }
const cityLabel = k => k.charAt(0) + k.slice(1).toLowerCase();
function cityNear(lat, lon) { return cityLive().map(c => ({ c, d: dist(lat, lon, c.lat, c.lon) })).filter(x => x.d <= CRIME_MILES); }

// ---------- map: only what's on screen, grouped until you zoom in ----------
function drawCityCrime() {
  if (!map) return;
  if (!map.hasLayer(cityLayer)) { cityLayer.addTo(map); map.on('moveend', drawCityCrime); }
  if (!filters.crime || filters.planOnly) { cityLayer.clearLayers(); cityDrawn = ''; return; }
  const z = map.getZoom(), view = map.getBounds().pad(0.1), cells = new Map(), size = z >= 17 ? 22 : 64;
  for (const c of cityLive()) {
    if (!view.contains([c.lat, c.lon])) continue;
    const p = map.project([c.lat, c.lon], z), k = Math.floor(p.x / size) + ':' + Math.floor(p.y / size);
    if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c);
  }
  const sig = z + '|' + cityLoadedKey + '|' + cityLoadedAt + '|' + [...cells.values()].map(l => l[0].id + 'x' + l.length).join();
  if (sig === cityDrawn) return;
  cityDrawn = sig; cityLayer.clearLayers();
  for (const list of cells.values()) {
    const one = list.length === 1;
    const lat = list.reduce((s, c) => s + c.lat, 0) / list.length, lon = list.reduce((s, c) => s + c.lon, 0) / list.length;
    const html = one ? `<div class="city-pin"><span>${CT[list[0].type].letter}</span></div>` : `<div class="city-group">${list.length}</div>`;
    L.marker([lat, lon], { icon: L.divIcon({ className: '', html, iconSize: [26, 26], iconAnchor: [-3, 29] }), zIndexOffset: 500 }).addTo(cityLayer) // sits above and right of the spot, so a business there stays visible
      .on('click', e => { const under = z >= 16 && bizUnder(e.originalEvent); if (under) openBiz(under); else if (one) openCityCrime(list[0]); else if (z < 17) map.setView([lat, lon], z + 2); else openCityList(list); });
  }
}
// zoomed in close, a tap that lands on a business dot goes to the business
function bizUnder(ev) {
  const at = map.mouseEventToContainerPoint(ev);
  for (const [id, m] of markers) if (map.latLngToContainerPoint(m.getLatLng()).distanceTo(at) <= 12) return id;
  return null;
}
let cityList = null;
function cityShowSheet(html) {
  current = null; currentPermit = null; currentLease = null; currentCrime = null;
  $('#sheetBody').innerHTML = html; $('#sheet').classList.remove('hidden'); $('#sheet').scrollTop = 0; $('#sheetBody').scrollTop = 0;
  drawMarkers(); // drop the highlight on whatever was open before
}
function openCityList(list) {
  cityList = list;
  cityShowSheet(`<div class="sh-title"><h3>${list.length} police reports here</h3><button class="closex" data-cityclose aria-label="Close">${ICON('x')}</button></div>` +
    list.slice().sort((a, b) => b.day.localeCompare(a.day)).map(c => `<button class="futrow" data-city="${esc(c.id)}"><span style="flex:1;text-align:left"><b>${esc(cityLabel(c.kind))}</b><br><span class="small">${esc(c.addr)}</span></span><span class="small">${crimeAgo(c)}</span></button>`).join(''));
}
// "8345 W Thunderbird Rd" and "8300 W THUNDERBIRD RD" are the same block
function blockKey(addr) {
  const m = String(addr || '').toUpperCase().split(',')[0].match(/^\s*(\d+)\s+(?:([NSEW])\.?\s+)?(.+)$/); if (!m) return '';
  const street = m[3].replace(/\s+(STE|SUITE|UNIT|BLDG|#).*$/, '').replace(/\b(ROAD|RD|AVENUE|AVE|STREET|ST|BOULEVARD|BLVD|DRIVE|DR|PARKWAY|PKWY|LANE|LN|WAY|PLACE|PL|COURT|CT)\b\.?/g, '').trim();
  return Math.floor(+m[1] / 100) + '|' + (m[2] || '') + '|' + street;
}
function bizOnBlock(c) { const k = blockKey(c.addr); return k ? allBiz().filter(b => blockKey(b.addr) === k && dist(c.lat, c.lon, b.lat, b.lon) < 1) : []; }
function openCityCrime(c, fromList) {
  if (!fromList) cityList = null;
  const onBlock = bizOnBlock(c), nb = nearbyBiz(c), nav = 'https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lon;
  const row = ({ b, d }) => `<button class="futrow" data-xbizc="${esc(b.id)}"><span style="flex:1;text-align:left"><b>${esc(b.name)}</b><br><span class="small">${esc(b.cat)}</span></span><span class="small">${fmtMi(d)}</span></button>`;
  cityShowSheet(`${fromList ? '<button class="btn ghost" data-cityback>‹ Back to list</button>' : ''}<div class="sh-title"><h3>${esc(cityLabel(c.kind))}</h3><button class="closex" data-cityclose aria-label="Close">${ICON('x')}</button></div>
   <div class="meta">${fmtDate(c.day)} (${crimeAgo(c)})<br>${esc(c.addr)} · Peoria police data, block only</div>
   <div class="actions"><a href="${nav}" target="_blank" rel="noopener">${ICON('nav')}Directions</a><a href="https://www.google.com/search?q=${encodeURIComponent(`Peoria AZ ${cityLabel(c.kind)} ${c.addr} ${fmtDate(c.day)}`)}" target="_blank" rel="noopener">${ICON('search')}News</a></div>
   <p class="small">Peoria publishes only the type, date and block, not what happened.${c.caseNo ? ` Case number <b>${esc(c.caseNo)}</b>.` : ''}</p>
   ${onBlock.length ? `<div class="sec-label"><span>Businesses on this block (${onBlock.length})</span></div><div class="small">The report doesn't say which one, or whether it was any of them.</div>${onBlock.slice(0, 12).map(b => row({ b, d: dist(c.lat, c.lon, b.lat, b.lon) })).join('')}` : ''}
   <div class="sec-label"><span>Prospects within ¼ mile (${nb.prospects.length})</span></div>
   ${nb.prospects.slice(0, 10).map(row).join('') || '<div class="small">No prospects on the map this close.</div>'}
   ${nb.customers.length ? `<div class="sec-label"><span>Your customers within ¼ mile (${nb.customers.length})</span></div>${nb.customers.slice(0, 6).map(row).join('')}` : ''}`);
}
$('#sheet').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.hasAttribute('data-cityclose')) $('#sheet').classList.add('hidden');
  else if (t.dataset.city) { const c = cityLive().find(x => x.id === t.dataset.city); if (c) openCityCrime(c, !!cityList); }
  else if (t.hasAttribute('data-cityback') && cityList) openCityList(cityList);
  else if (t.dataset.xbizc) { switchView('map'); openBiz(t.dataset.xbizc, { fly: true }); }
});

// coming back to the app: refresh if it's stale or the last try failed
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadCityCrime(cityState === 'error'); });
window.addEventListener('online', () => loadCityCrime(cityState === 'error'));

// ---------- the two choices ----------
function cityControlsHtml() {
  const chip = (key, val, label, on) => `<button class="chip ${on ? 'on' : ''}" data-cityset="${key}" data-val="${val}">${label}</button>`;
  return `<div class="chips">${chip('cityDays', 30, 'Last 30 days', cityDays() === 30)}${chip('cityDays', 183, 'Last 6 months', cityDays() === 183)}</div>
   <div class="chips" style="margin-top:6px">${chip('cityTypes', 'property', 'Property crime', !cityAll())}${chip('cityTypes', 'all', 'All crime', cityAll())}</div>`;
}
function cityStatus() {
  return cityState === 'error' ? 'Could not reach Peoria police data just now.' : cityState === 'loading' ? 'Loading Peoria police data…' : cityState === 'ok' ? `${cityLive().length} Peoria police reports loaded.` : '';
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-cityset]'); if (!t) return;
  settings[t.dataset.cityset] = t.dataset.cityset === 'cityDays' ? +t.dataset.val : t.dataset.val; saveLocalSoon();
  t.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === t));
  loadCityCrime(); drawCityCrime();
});

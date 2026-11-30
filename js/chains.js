/* Knock Map: Chains and corporate-run businesses are treated as key accounts (hands off, hidden from the map by default).
   A business counts as a chain when:
     1. its name matches a well-known national / regional chain (fast food, c-stores, banks, big box, hotels, ...), or
     2. the same name shows up at 3 or more different spots in the loaded territory (more than 2 branches).
   Customers are never auto-marked here (their key flag comes from the customer list or the toggle).
   Overrides: per business (r.keyAccount true/false) or per chain (state.prefs.chainOverride[key] === false = treat as prospect). */
'use strict';

// Matched when the cleaned name equals the brand or starts with it plus a space ("Subway 4412" -> "subway").
const CHAIN_BRANDS = [
  // fast food, coffee, quick service, dessert
  "mcdonalds", "burger king", "wendys", "taco bell", "kfc", "popeyes", "subway", "jack in the box", "carls jr", "hardees", "sonic drive in", "chick fil a",
  "in n out", "five guys", "whataburger", "del taco", "panda express", "chipotle", "jersey mikes", "jimmy johns", "firehouse subs", "little caesars", "dominos",
  "papa johns", "pizza hut", "papa murphys", "dairy queen", "arbys", "culvers", "raising canes", "wingstop", "zaxbys", "buffalo wild wings", "panera", "qdoba",
  "el pollo loco", "filibertos", "rubios", "cafe rio", "habit burger", "the habit", "mod pizza", "blaze pizza", "starbucks", "dunkin", "dutch bros", "scooters coffee",
  "black rock coffee", "mcalisters", "jasons deli", "einstein bros", "brueggers", "auntie annes", "cinnabon", "baskin robbins", "cold stone", "sweetfrog",
  "nothing bundt cakes", "smoothie king", "tropical smoothie", "jamba", "7 brew", "krispy kreme", "taco time", "teriyaki madness", "sbarro", "round table pizza",
  "marcos pizza", "hungry howies", "jets pizza", "cicis", "peter piper pizza", "chuck e cheese", "church's chicken", "churchs texas chicken", "long john silvers",
  "captain ds", "bojangles", "wienerschnitzel", "freddys frozen custard", "shake shack", "smashburger", "jack's urban eats", "dickeys barbecue", "dickey's barbecue pit",
  "pita jungle", "paradise bakery", "great american cookies", "wetzels pretzels", "pretzelmaker", "tilted kilt", "taco bueno", "taco cabana", "moes southwest grill",
  "which wich", "potbelly", "quiznos", "blimpie", "schlotzskys", "port of subs", "chicken salad chick", "swig", "bahama bucks", "kona ice", "rita's italian ice", "ritas italian ice",
  // sit-down chains
  "golden corral", "ihop", "dennys", "waffle house", "cracker barrel", "applebees", "chilis", "olive garden", "red lobster", "texas roadhouse", "outback steakhouse",
  "longhorn steakhouse", "red robin", "hooters", "bjs restaurant", "cheesecake factory", "p f changs", "village inn", "perkins", "cocos bakery", "black bear diner",
  "cheddars", "famous daves", "dave & busters", "dave and busters", "yard house", "cabo wabo", "total wine", "bevmo", "twin peaks", "fogo de chao", "mimis cafe", "lonestar steakhouse",
  // convenience stores and gas
  "circle k", "7 eleven", "quiktrip", "maverik", "chevron", "arco", "am pm", "ampm", "exxon", "texaco", "phillips 66", "valero", "speedway", "loves travel stop", "loves country store",
  "pilot travel center", "flying j", "ta travel center", "petro stopping center", "costco gas", "sams club fuel", "fuel express", "united dairy farmers",
  // grocery, big box, general retail
  "walmart", "costco", "sams club", "frys food", "frys", "safeway", "albertsons", "bashas", "sprouts", "trader joes", "whole foods", "food 4 less", "smart & final", "smart and final",
  "home depot", "the home depot", "lowes", "harbor freight", "tractor supply", "ross dress for less", "tj maxx", "marshalls", "burlington", "kohls", "jcpenney", "macys", "dillards",
  "nordstrom", "dollar tree", "dollar general", "family dollar", "five below", "big lots", "ollies bargain outlet", "michaels", "joann", "hobby lobby", "petsmart", "petco", "best buy",
  "gamestop", "staples", "office depot", "officemax", "the ups store", "fedex office", "fedex", "united parcel service", "bed bath & beyond", "ulta beauty", "sally beauty", "99 cents only",
  "dicks sporting goods", "academy sports", "sportsmans warehouse", "bass pro shops", "cabelas", "guitar center", "big 5 sporting goods", "ashley furniture", "ashley homestore",
  "mattress firm", "sleep number", "rooms to go", "american furniture warehouse", "floor & decor", "lumber liquidators", "ll flooring", "sherwin williams", "sherwin-williams",
  "dunn edwards", "ace hardware", "true value", "menards", "northern tool", "harbor freight tools", "goodwill", "savers", "plato's closet", "platos closet", "once upon a child", "gnc",
  "vitamin shoppe", "verizon", "at&t", "att store", "t mobile", "tmobile", "metro by t mobile", "cricket wireless", "boost mobile", "xfinity", "comcast", "cox communications", "cox store",
  "centurylink", "lumen", "apple store", "samsung", "walgreens", "cvs", "rite aid", "dollar shave", "autozone", "oreilly auto parts", "advance auto parts", "napa auto parts", "pep boys",
  "discount tire", "les schwab", "big o tires", "tire pros", "jiffy lube", "valvoline", "take 5 oil change", "safelite", "midas", "meineke", "firestone", "goodyear", "mavis", "monro",
  "grease monkey", "econo lube", "christian brothers automotive", "maaco", "caliber collision", "abra auto body", "service king", "mister car wash", "danny's family car wash", "tommys express",
  "carmax", "carvana", "autonation", "camping world", "enterprise rent a car", "hertz", "avis car rental", "budget car rental", "penske truck rental", "ryder", "u haul", "uhaul",
  // salons, fitness, services
  "great clips", "sport clips", "supercuts", "fantastic sams", "regis salon", "european wax center", "massage envy", "hand & stone", "hand and stone", "anytime fitness", "planet fitness",
  "la fitness", "24 hour fitness", "orangetheory", "crunch fitness", "life time", "lifetime fitness", "retro fitness", "snap fitness", "f45", "club pilates", "cyclebar", "golds gym", "ymca",
  "the joint chiropractic", "chiropractic one", "hair cuttery", "ulta", "h&r block", "hr block", "jackson hewitt", "liberty tax", "turbotax", "western union", "moneygram", "check into cash",
  "advance america", "speedy cash", "title max", "titlemax", "loanmax", "mariner finance", "regional finance", "lendmark", "world finance", "oportun", "ace cash express", "cash america",
  "ez pawn", "first cash", "waste management", "republic services", "aps", "srp", "southwest gas", "cintas", "unifirst", "aramark", "sysco", "us foods", "ferguson", "grainger", "fastenal",
  "sunbelt rentals", "united rentals", "herc rentals", "home depot tool rental", "public storage", "extra space storage", "cubesmart", "life storage", "storagemart", "national storage",
  "storage west", "u store it", "stor-it", "iron guard", "sentry self storage",
  // banks, credit unions, insurance
  "bank of america", "wells fargo", "us bank", "citibank", "pnc bank", "td bank", "capital one", "bbva", "key bank", "keybank", "fifth third", "huntington bank", "truist", "western alliance",
  "desert financial", "vantage west", "arizona federal", "navy federal", "first interstate", "bmo", "national bank of arizona", "bell bank", "alliance bank of arizona", "credit union west",
  // health, dental, vision, vet, labs
  "banner health", "banner urgent care", "banner", "honorhealth", "dignity health", "abrazo", "mayo clinic", "concentra", "fastmed", "nextcare", "carenow", "american family care",
  "us renal care", "davita", "fresenius", "kaiser permanente", "optum", "aspen dental", "western dental", "pearle vision", "lenscrafters", "americas best", "eyemart", "visionworks",
  "banfield", "vca", "bluepearl", "pet supplies plus", "labcorp", "quest diagnostics", "tenet", "heartland dental", "smile direct", "affordable dentures", "kool smiles", "pacific dental",
  // hotels
  "courtyard by marriott", "courtyard", "fairfield inn", "residence inn", "springhill suites", "towneplace suites", "sheraton", "westin", "hilton", "hampton inn", "homewood suites",
  "doubletree", "embassy suites", "holiday inn", "staybridge suites", "candlewood suites", "crowne plaza", "best western", "comfort inn", "comfort suites", "quality inn", "sleep inn",
  "econo lodge", "clarion", "days inn", "super 8", "motel 6", "studio 6", "la quinta", "wyndham", "ramada", "travelodge", "howard johnson", "red roof", "extended stay", "americas best value inn",
  "microtel", "baymont", "hawthorn suites", "tru by hilton", "home2 suites", "cambria hotel", "wingate", "red lion", "hyatt", "ihg", "marriott", "four points", "aloft", "element by westin",
  "drury inn", "townplace", "my place hotel", "suburban extended stay", "woodspring suites", "sonesta", "country inn & suites", "radisson", "la quinta inn",
  // childcare / education chains
  "kindercare", "primrose school", "the learning experience", "goddard school", "la petite academy", "kumon", "sylvan learning", "mathnasium", "code ninjas", "the little gym",
];

// Too short or too common as a plain word: only matches the exact name, or the name plus generic words ("Chase Bank", "Shell Station").
const CHAIN_STRICT = ["chase", "target", "shell", "sonic", "cox", "ross", "76", "qt", "budget", "pilot", "ups", "aps", "srp", "lumen", "samsung", "banner", "hilton", "hyatt",
  "marriott", "ihg", "wyndham", "courtyard", "clarion", "midas", "monro", "mavis", "firestone", "goodyear", "michaels", "joann", "savers", "goodwill", "hertz", "avis", "ryder",
  "optum", "tenet", "vca", "bmo", "ymca", "gnc", "cvs", "kfc", "arco", "dunkin", "swig", "ferguson", "grainger", "fastenal", "cintas", "unifirst", "aramark", "sysco", "tmobile"];
const GENERIC_TAIL = new Set(['bank', 'branch', 'atm', 'store', 'restaurant', 'drive', 'thru', 'pharmacy', 'express', 'fuel', 'gas', 'station', 'market', 'inc', 'llc', 'co', 'corp', 'the',
  'and', 'auto', 'service', 'services', 'mobile', 'center', 'centre', 'food', 'mart', 'travel', 'stop', 'plaza', 'am', 'pm', 'optical', 'medical', 'hospital', 'clinic', 'boswell', 'desert', 'estrella', 'thunderbird', 'webb', 'del', 'ironwood', 'gateway', 'baywood', 'behavioral', 'imaging', 'rental', 'rent', 'a', 'car', 'truck', 'health', 'urgent', 'care', 'hotel', 'hotels', 'suites', 'inn']);
// Names that repeat only because they are generic words, not because they are one company
const GENERIC_NAMES = new Set(['storage', 'self storage', 'mini storage', 'barber shop', 'barbershop', 'nail salon', 'nails', 'hair salon', 'beauty salon', 'dental office', 'car wash', 'laundromat',
  'pizza', 'restaurant', 'tire shop', 'auto repair', 'dollar store', 'smoke shop', 'vape shop', 'liquor store', 'liquor', 'thrift store', 'pawn shop', 'cell phone repair', 'tax service',
  'tax services', 'insurance', 'real estate', 'mobile home park', 'rv park', 'rv storage', 'office', 'offices', 'suite', 'suites', 'retail', 'warehouse', 'plaza', 'shopping center']);
const FREQ_SKIP_CATS = new Set(['Church', 'School / Childcare', 'Other']);
const CHAIN_MIN_SITES = 3;

// Franchise brands where the local owner (franchisee, hotel owner, dealer) usually makes the security call.
// These stay on the map as prospects. Everything else on the chain list is corporate-run and hidden.
const FRANCHISE_BRANDS = [
  // hotels (owned by investors or management companies, not the brand)
  "courtyard by marriott", "courtyard", "fairfield inn", "residence inn", "springhill suites", "towneplace suites", "townplace", "sheraton", "westin", "hilton", "hampton inn",
  "homewood suites", "doubletree", "embassy suites", "holiday inn", "staybridge suites", "candlewood suites", "crowne plaza", "best western", "comfort inn", "comfort suites",
  "quality inn", "sleep inn", "econo lodge", "clarion", "days inn", "super 8", "la quinta", "la quinta inn", "wyndham", "ramada", "travelodge", "howard johnson", "microtel",
  "baymont", "hawthorn suites", "tru by hilton", "home2 suites", "cambria hotel", "wingate", "hyatt", "ihg", "marriott", "four points", "aloft", "element by westin",
  "sonesta", "country inn & suites", "radisson", "americas best value inn", "red lion", "my place hotel",
  // quick service and dessert
  "subway", "dunkin", "jersey mikes", "jimmy johns", "firehouse subs", "little caesars", "dominos", "papa johns", "pizza hut", "papa murphys", "dairy queen", "sonic", "sonic drive in",
  "wingstop", "culvers", "taco bell", "kfc", "burger king", "popeyes", "wendys", "mcdonalds", "five guys", "baskin robbins", "cold stone", "wienerschnitzel", "einstein bros",
  "auntie annes", "cinnabon", "smoothie king", "tropical smoothie", "jamba", "marcos pizza", "hungry howies", "jets pizza", "round table pizza", "cicis", "blimpie", "quiznos",
  "which wich", "schlotzskys", "port of subs", "mcalisters", "jasons deli", "nothing bundt cakes", "sweetfrog", "kona ice", "bahama bucks", "ritas italian ice", "rita's italian ice",
  "freddys frozen custard", "wetzels pretzels", "pretzelmaker", "dickeys barbecue", "dickey's barbecue pit", "carls jr", "hardees",
  // gas stations (many are independent dealers)
  "chevron", "shell", "arco", "valero", "exxon", "texaco", "am pm", "ampm",
  // auto and hardware (franchise or owner-run co-ops)
  "jiffy lube", "midas", "meineke", "maaco", "christian brothers automotive", "big o tires", "tire pros", "napa auto parts", "ace hardware", "true value",
  // fitness, personal care, education, shipping
  "anytime fitness", "planet fitness", "orangetheory", "snap fitness", "retro fitness", "f45", "club pilates", "massage envy", "hand & stone", "hand and stone", "european wax center",
  "great clips", "sport clips", "fantastic sams", "the joint chiropractic", "the ups store", "kumon", "mathnasium", "primrose school", "goddard school", "the learning experience",
  "sylvan learning", "code ninjas", "the little gym", "cyclebar",
];
const FRANCHISE_SET = new Set(FRANCHISE_BRANDS.map(cleanName));

function cleanName(s) {
  s = String(s || '').toLowerCase().replace(/[’'`]/g, '');
  s = s.replace(/\s[-–—|]\s.*$/, '').replace(/\(.*?\)/g, ' ');
  s = s.replace(/#\s*\d+/g, ' ').replace(/\b(store|unit|no)\.?\s*\d+\b/g, ' ');
  s = s.replace(/&/g, ' & ').replace(/[^a-z0-9& ]+/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}
const BRAND_CLEAN = [...new Set([...CHAIN_BRANDS, ...CHAIN_STRICT].map(cleanName))];
const BRAND_SET = new Set(BRAND_CLEAN);
const STRICT_SET = new Set(CHAIN_STRICT.map(cleanName));
// brands grouped by first word, so a name is only compared against the few brands that could match it
const BRAND_BY_WORD = new Map();
for (const b of BRAND_CLEAN) { const w = b.split(' ')[0]; if (!BRAND_BY_WORD.has(w)) BRAND_BY_WORD.set(w, []); BRAND_BY_WORD.get(w).push(b); }
function brandOf(n) {
  if (!n) return '';
  if (BRAND_SET.has(n) && !STRICT_SET.has(n)) return n;
  // longest brand first so "courtyard by marriott" wins over "courtyard"
  let best = '';
  for (const b of (BRAND_BY_WORD.get(n.split(' ')[0]) || [])) {
    if (b.length <= best.length) continue;
    if (n === b) { best = b; continue; }
    if (!n.startsWith(b + ' ')) continue;
    if (STRICT_SET.has(b)) { const rest = n.slice(b.length + 1).split(' '); if (!rest.every(w => GENERIC_TAIL.has(w))) continue; }
    best = b;
  }
  return best;
}
function titleCaseName(s) { return s.replace(/\b([a-z])/g, m => m.toUpperCase()); }

let chainSig = '', chainKeyOf = new Map(), chainInfo = new Map(); // id -> chain key; key -> { name, count, known }
// The index is rebuilt only after the business list changes (reindex() calls resetChains), never per lookup.
function resetChains() { chainSig = ''; }
function buildChains() {
  if (chainSig) return;
  const list = allBiz();
  chainSig = 'ok'; chainKeyOf = new Map(); chainInfo = new Map();
  const freq = new Map(); // cleaned name -> { spots:Set, ids:[], names:{} }
  for (const b of list) {
    if (custByBiz.has(b.id)) continue;
    const n = cleanName(b.name); if (!n) continue;
    const br = brandOf(n);
    if (br) { chainKeyOf.set(b.id, br); const i = chainInfo.get(br) || { name: titleCaseName(br), count: 0, known: true, franchise: FRANCHISE_SET.has(br) }; i.count++; chainInfo.set(br, i); continue; }
    if (FREQ_SKIP_CATS.has(b.cat) || GENERIC_NAMES.has(n) || (n.length < 6 && n.split(' ').length < 2)) continue;
    const f = freq.get(n) || { spots: new Set(), ids: [], names: {} };
    f.spots.add(b.lat.toFixed(3) + ',' + b.lon.toFixed(3)); f.ids.push(b.id); f.names[b.name] = (f.names[b.name] || 0) + 1; freq.set(n, f);
  }
  for (const [n, f] of freq) {
    if (f.spots.size < CHAIN_MIN_SITES) continue;
    for (const id of f.ids) chainKeyOf.set(id, n);
    const top = Object.entries(f.names).sort((a, b) => b[1] - a[1])[0][0];
    chainInfo.set(n, { name: top, count: f.spots.size, known: false, franchise: false });
  }
}
function chainKeyFor(id) { buildChains(); return chainKeyOf.get(id) || ''; }
// Default: corporate-run chains and same-name groups are hidden, franchise brands are prospects.
// state.prefs.chainOverride[key]: true = hide it, false = prospect it (beats the default).
function chainHidden(key) {
  const ov = ((state.prefs || {}).chainOverride || {})[key]; if (ov != null) return !!ov;
  const i = chainInfo.get(key); return !(i && i.franchise);
}
function chainTreatedAsProspect(key) { return !chainHidden(key); }
// auto-detected chain that is hidden
function autoChain(id) { const k = chainKeyFor(id); return !!k && chainHidden(k); }
function isFranchiseBiz(id) { const k = chainKeyFor(id), i = k && chainInfo.get(k); return !!(i && i.franchise); }
function chainLabel(id) { const k = chainKeyFor(id), i = k && chainInfo.get(k); return i ? i.name + ' · ' + i.count + ' location' + (i.count === 1 ? '' : 's') : ''; }

// ---------- Settings: review what got marked ----------
function chainCounts() {
  buildChains(); let hidden = 0, total = 0;
  for (const b of allBiz()) { if (custByBiz.has(b.id)) continue; total++; if (isKeyAcct(b.id)) hidden++; }
  return { hidden, total, chains: chainInfo.size };
}
function chainCardHtml() {
  const c = chainCounts();
  return `<div class="card"><h3>Chains &amp; key accounts</h3>
    <p class="small">Corporate-run chains and anything with 3 or more locations under the same name are marked as key accounts and hidden from the map, Nearby and day plans. Franchise brands where the owner decides (hotels, most fast food, gas stations, gyms) stay on the map as prospects. Turn the <b>Key accounts</b> chip in Filters on to see the hidden ones.</p>
    <p class="small"><b>${c.hidden.toLocaleString()}</b> of ${c.total.toLocaleString()} businesses are hidden · ${c.chains} chains found</p>
    <button class="btn block" id="chainReview">Review chains</button></div>`;
}
function chainReviewModal(q) {
  buildChains();
  const rows = [...chainInfo.entries()].map(([key, i]) => ({ key, ...i, prospect: chainTreatedAsProspect(key) }))
    .filter(r => !q || r.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  showModal(`<h3>Chains found (${chainInfo.size})</h3>
    <p class="small">Franchise brands start as <b>Prospect</b> and corporate chains start as <b>Hidden</b>. Tap one to switch it. Locations of a chain you switch to Prospect come back on the map.</p>
    <div class="field"><input id="chainQ" type="search" placeholder="Search chains" value="${esc(q || '')}"></div>
    <div id="chainList" style="max-height:55vh;overflow:auto">${rows.slice(0, 300).map((r, i) => `<div class="brow" style="margin:4px 0;align-items:center"><span style="flex:1;min-width:0"><b>${esc(r.name)}</b><br><span class="small">${r.count} location${r.count === 1 ? '' : 's'}${r.known ? (r.franchise ? ' · franchise' : ' · corporate') : ' · same name'}</span></span>
      <button class="chip ${r.prospect ? 'on' : ''}" data-chainkey="${i}">${r.prospect ? 'Prospect' : 'Hidden'}</button></div>`).join('') || '<div class="small">No chains match.</div>'}</div>
    ${rows.length > 300 ? '<p class="small">Showing the 300 biggest. Search to find others.</p>' : ''}
    <button class="btn block ghost" id="chainDone">Done</button>`);
  const shown = rows.slice(0, 300);
  $('#chainDone').onclick = hideModal;
  $('#chainQ').oninput = e => { clearTimeout(chainQT); const v = e.target.value; chainQT = setTimeout(() => chainReviewModal(v), 250); };
  $('#chainList').onclick = e => {
    const b = e.target.closest('[data-chainkey]'); if (!b) return;
    const r = shown[+b.dataset.chainkey]; const ov = { ...((state.prefs || {}).chainOverride || {}) };
    const nowHidden = r.prospect, dflt = !r.franchise; // r.prospect is the state before this tap
    if (nowHidden === dflt) delete ov[r.key]; else ov[r.key] = nowHidden;
    state.prefs = { ...(state.prefs || {}), chainOverride: ov, at: Date.now() }; state.updatedAt = Date.now();
    r.prospect = !r.prospect; b.classList.toggle('on', r.prospect); b.textContent = r.prospect ? 'Prospect' : 'Hidden';
    commit();
  };
}
let chainQT;
$('#settings').addEventListener('click', e => { if (e.target.id === 'chainReview') chainReviewModal(''); });

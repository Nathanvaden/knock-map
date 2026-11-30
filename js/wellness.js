/* Knock Map: Wellness checks on existing Bay Alarm customers.
   Customers don't get the door-knock workflow. They get a check-in log instead:
   when you checked on them, whether they had concerns, and whether the concern got handled.
   Stored on the business record as r.checks = [{ id, t, s: 'ok' | 'concern', note, resolved, resolvedAt }]
   and r.checkDue = 'YYYY-MM-DD' (when to look in on them next). */
'use strict';

const WELL_COLOR = { ok: '#16a34a', concern: '#f59e0b', never: '#9aa5b4' };
const WELL_FRESH_DAYS = 180; // a check-in newer than this turns the pin green

function checksOf(id) { const r = rec(id); return ((r && r.checks) || []).slice().sort((a, b) => a.t - b.t); }
function lastCheck(id) { const cs = checksOf(id); return cs.length ? cs[cs.length - 1] : null; }
function openConcerns(id) { return checksOf(id).filter(c => c.s === 'concern' && !c.resolved); }
function daysSince(t) { return Math.floor((Date.now() - t) / 864e5); }
function agoText(t) { const d = daysSince(t); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 60 ? d + ' days ago' : d < 365 ? Math.round(d / 30) + ' months ago' : (Math.round(d / 36.5) / 10) + ' years ago'; }

// Key accounts belong to the enterprise team: no check-ins, no pitching, not in any plan.
// The Bay Alarm import marks some as KEY; a toggle on the record (r.keyAccount) overrides that either way.
function isKeyAcct(id) {
  const r = rec(id); if (r && r.keyAccount != null) return !!r.keyAccount; // your own toggle always wins
  const c = custByBiz.get(id); if (c) return c.kind === 'KEY';
  return autoChain(id); // chains, franchises, 3+ locations
}
function keyToggleHtml(id) {
  const k = isKeyAcct(id);
  return `<div class="fu-box" style="display:flex;justify-content:space-between;align-items:center;gap:10px;${k ? 'background:#f1f5f9;border-color:#cbd5e1' : ''}">
    <div><div class="lbl" style="margin:0">Key account</div><div class="small">${k ? (custByBiz.has(id) ? 'Enterprise team handles this one. Hands off.' : 'Chain / corporate. Hands off.' + (chainKeyFor(id) && !(rec(id) || {}).keyAccount ? ' (' + esc(chainLabel(id)) + ')' : '')) : (isFranchiseBiz(id) ? 'Franchise (' + esc(chainLabel(id)) + '). The owner may decide, so ask who owns it.' : 'Turn on if the enterprise team or corporate owns it.')}</div></div>
    <button class="btn ${k ? 'primary' : ''}" data-well="key" style="min-width:64px">${k ? 'On' : 'Off'}</button></div>`;
}

// 'concern' (open concern), 'ok' (checked recently), 'stale' (checked a while ago) or 'never'
function wellState(id) {
  if (openConcerns(id).length) return 'concern';
  const l = lastCheck(id);
  if (!l) return 'never';
  return daysSince(l.t) <= WELL_FRESH_DAYS ? 'ok' : 'stale';
}
// pin fill for customers that haven't had a sales visit logged
function wellnessFill(id) { if (isKeyAcct(id)) return '#64748b'; const s = wellState(id); return s === 'concern' ? '#f59e0b' : s === 'ok' ? '#86efac' : null; }

function wellPill(id) {
  const s = wellState(id), l = lastCheck(id), n = openConcerns(id).length;
  if (s === 'concern') return `<span class="pill" style="--c:${WELL_COLOR.concern}">${n} open concern${n === 1 ? '' : 's'}</span>`;
  if (!l) return `<span class="pill" style="--c:${WELL_COLOR.never}">Never checked</span>`;
  return `<span class="pill" style="--c:${s === 'ok' ? WELL_COLOR.ok : WELL_COLOR.never}">Checked ${agoText(l.t)}</span>`;
}

// ---------- the Check-in tab on a customer's sheet ----------
function wellnessTabHtml(id, r) {
  if (isKeyAcct(id)) return '<div class="empty"><b>Key account</b>The enterprise team handles this customer, so there is nothing to log here. Switch Key account off above if that changes.</div>';
  const cs = checksOf(id).reverse(), open = cs.filter(c => c.s === 'concern' && !c.resolved), today = todayStr();
  const due = r.checkDue || '';
  let h = `<div class="sec-label"><span>Log a check-in</span></div>
  <div class="field" style="margin:4px 0 8px"><label>Date</label><input type="date" id="wcDate" value="${today}" max="${today}"></div>
  <div class="field" style="margin:4px 0 8px"><label>Notes</label><textarea id="wcNote" rows="3" placeholder="Who you talked to, how they're doing, anything they brought up (equipment, service, billing, a problem)…"></textarea></div>
  <div class="two">
    <button class="btn" data-well="ok" style="color:#fff;background:${WELL_COLOR.ok};border-color:${WELL_COLOR.ok}">All good</button>
    <button class="btn" data-well="concern" style="color:#fff;background:${WELL_COLOR.concern};border-color:${WELL_COLOR.concern}">Had concerns</button>
  </div>
  <div class="small" style="margin-top:6px">A note is required when they had concerns, so you can remember what to follow up on.</div>
  <div class="fu-box"><div class="lbl">Next check-in${due ? ': <b>' + fmtDate(due) + '</b>' : ''}</div>
   <div class="chips">
    ${[['1 month', 30], ['3 months', 90], ['6 months', 180], ['1 year', 365]].map(([l, n]) => `<button class="chip" data-well="due" data-days="${n}">${l}</button>`).join('')}
    <input type="date" id="wcDue" class="chip" value="${esc(due)}" style="padding:5px 8px">
    ${due ? '<button class="chip" data-well="due" data-days="clear">Clear</button>' : ''}
   </div></div>`;
  if (open.length) h += `<div class="fu-box" style="background:#fffbeb;border-color:#fde68a"><div class="lbl">Open concerns (${open.length})</div>
    ${open.map(c => `<div style="margin:8px 0"><div class="small">${fmtWhen(c.t)}</div><div style="white-space:pre-wrap">${esc(c.note)}</div>
      <button class="chip" data-well="resolve" data-cid="${c.id}" style="margin-top:6px">Mark resolved</button></div>`).join('')}</div>`;
  h += `<div class="hist"><h2 class="sec" style="margin-left:0">Check-in history (${cs.length})</h2>
   ${cs.length ? cs.map(c => `<div class="hrow"><div class="when">${fmtWhen(c.t)}</div><div class="what">
      <span class="pill" style="--c:${c.s === 'ok' ? WELL_COLOR.ok : WELL_COLOR.concern}">${c.s === 'ok' ? 'No concerns' : c.resolved ? 'Concern · resolved' : 'Concern'}</span>
      ${c.note ? '<div style="white-space:pre-wrap">' + esc(c.note) + '</div>' : ''}
      ${c.s === 'concern' && c.resolved ? `<div class="small">Resolved ${fmtWhen(c.resolvedAt)} <button class="chip" data-well="reopen" data-cid="${c.id}">Reopen</button></div>` : ''}</div>
      <button class="del" data-well="del" data-cid="${c.id}" aria-label="Delete">✕</button></div>`).join('') : '<div class="small">No check-ins yet.</div>'}
  </div>`;
  return h;
}

function logWellness(id, kind) {
  const note = ($('#wcNote').value || '').trim(), day = $('#wcDate').value || todayStr();
  if (kind === 'concern' && !note) { toast('What was the concern? Add a quick note.'); $('#wcNote').focus(); return; }
  const r = touch(id); r.checks = r.checks || [];
  const t = day === todayStr() ? Date.now() : new Date(day + 'T12:00').getTime();
  const c = { id: 'w' + Date.now().toString(36), t, s: kind, note };
  if (kind === 'concern') c.resolved = false;
  const prevDue = r.checkDue || '';
  r.checks.push(c);
  if (r.checkDue && r.checkDue <= day) r.checkDue = ''; // that check-in is done
  lastUndo = () => { const rr = touch(id); rr.checks = (rr.checks || []).filter(x => x.id !== c.id); rr.checkDue = prevDue; };
  commit(); renderSheet({ tab: 'checkin' });
  toast(kind === 'ok' ? 'Logged: no concerns' : 'Logged: had concerns', true);
}

$('#sheet').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || !current || !t.dataset.well) return;
  const id = current, w = t.dataset.well;
  if (w === 'key') { const r = touch(id); r.keyAccount = !isKeyAcct(id); commit(); renderSheet(); toast(r.keyAccount ? 'Marked as a key account. Hands off.' : 'Key account turned off'); return; }
  if (w === 'ok' || w === 'concern') return logWellness(id, w);
  if (w === 'due') {
    const r = touch(id); r.checkDue = t.dataset.days === 'clear' ? '' : addDays(+t.dataset.days);
    commit(); renderSheet({ tab: 'checkin' }); if (r.checkDue) toast('Next check-in: ' + fmtDate(r.checkDue)); return;
  }
  const r = touch(id), c = (r.checks || []).find(x => x.id === t.dataset.cid); if (!c) return;
  if (w === 'resolve') { c.resolved = true; c.resolvedAt = Date.now(); toast('Marked resolved'); }
  if (w === 'reopen') { c.resolved = false; delete c.resolvedAt; }
  if (w === 'del') r.checks = r.checks.filter(x => x !== c);
  commit(); renderSheet({ tab: 'checkin' });
});
$('#sheet').addEventListener('change', e => {
  if (e.target.id !== 'wcDue' || !current) return;
  const r = touch(current); r.checkDue = e.target.value; commit(); renderSheet({ tab: 'checkin' });
});

// ---------- Plan tab: customers who need a look ----------
function wellnessPlanHtml() {
  const today = todayStr(), concerns = [], due = [];
  for (const id in state.records) {
    const b = bizIndex.get(id); if (!b || !custByBiz.has(id) || isKeyAcct(id)) continue;
    const oc = openConcerns(id); if (oc.length) concerns.push({ b, oc });
    const r = state.records[id]; if (r.checkDue && r.checkDue <= today) due.push({ b, r });
  }
  concerns.sort((a, b) => a.oc[0].t - b.oc[0].t);
  due.sort((a, b) => a.r.checkDue.localeCompare(b.r.checkDue));
  const custs = Object.values(state.customers || {}).filter(c => c.bizId && bizIndex.has(c.bizId) && !isKeyAcct(c.bizId));
  const never = custs.filter(c => !lastCheck(c.bizId)).length;
  let h = '';
  if (concerns.length) h += `<h2 class="sec warn">Customer concerns to follow up (${concerns.length})</h2>` + concerns.map(({ b, oc }) => `<div class="item" data-id="${b.id}"><span class="pin" style="background:${WELL_COLOR.concern}"></span>
    <div class="main"><div class="nm">${esc(b.name)}</div><div class="sub">${esc(oc[oc.length - 1].note)}</div></div>
    <div class="right">${agoText(oc[0].t)}</div></div>`).join('');
  if (due.length) h += `<h2 class="sec ${due.some(x => x.r.checkDue < today) ? 'warn' : ''}">Customer check-ins due (${due.length})</h2>` + due.map(({ b, r }) => {
    const l = lastCheck(b.id);
    return `<div class="item" data-id="${b.id}"><span class="pin" style="background:${WELL_COLOR.never}"></span>
    <div class="main"><div class="nm">${esc(b.name)}</div><div class="sub">${l ? 'Last checked ' + agoText(l.t) : 'Never checked'}</div></div>
    <div class="right">${fmtDate(r.checkDue)}</div></div>`;
  }).join('');
  if (custs.length && !concerns.length && !due.length) h += `<div class="small" style="margin:12px 16px">Customer check-ins: nothing due. ${never ? never + ' of ' + custs.length + ' customers have never been checked.' : 'Every customer has been checked at least once.'}</div>`;
  return h;
}

// ---------- Daily log (for HubSpot) ----------
function wellnessLines(r, day) {
  return (r.checks || []).filter(c => ymd(new Date(c.t)) === day).map(c =>
    `Wellness check: ${c.s === 'ok' ? 'no concerns' : 'CONCERN' + (c.resolved ? ' (resolved)' : '')}${c.note ? ' - ' + c.note : ''}`);
}

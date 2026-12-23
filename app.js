'use strict';

/* Taximan: works out change for whoever sits in the front seat.
   Everything is saved in this browser (localStorage). Nothing is sent anywhere. */

const KEY = 'taximan:v1';
const DENOMS = [200, 100, 50, 20, 10, 5, 2, 1]; // South African notes and coins, in rand
const CHOICES = [5, 10, 20, 50, 100, 200];     // notes the user can mark as "common"
const MAX_ROUTES = 40;

let state = load();
let tab = 'collect';
let chartRoute = null;
let chartPeople = 1;
let owing = false;        // the "who is owed" note box is open
let otherOpen = false;    // the custom amount box is open
let clearArmed = 0;       // time the "New trip" button was first tapped
let incoming = null;      // fares from a shared link, waiting for the user to accept

/* ---------- storage ---------- */

function fresh() {
  return { routes: [], common: [10, 20, 50, 100, 200], trip: newTrip(), draft: { counts: {}, paid: [] } };
}

function newTrip() {
  return { started: Date.now(), entries: [] };
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (!raw || !Array.isArray(raw.routes)) return fresh();
    const base = fresh();
    return {
      routes: raw.routes.filter(r => r && r.name && r.fare > 0).slice(0, MAX_ROUTES),
      common: Array.isArray(raw.common) && raw.common.length ? raw.common : base.common,
      trip: raw.trip && Array.isArray(raw.trip.entries) ? raw.trip : base.trip,
      draft: raw.draft && raw.draft.counts ? raw.draft : base.draft,
    };
  } catch {
    return fresh();
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    toast('Could not save on this phone. Is private browsing on?');
  }
}

/* ---------- money ---------- */

const rand = n => 'R' + (Math.round(n * 100) / 100).toLocaleString('en-ZA', { maximumFractionDigits: 2 });
const sum = list => list.reduce((a, b) => a + b, 0);

function breakdown(amount) {
  const parts = [];
  let left = Math.round(amount);
  for (const d of DENOMS) {
    const n = Math.floor(left / d);
    if (n) { parts.push([d, n]); left -= n * d; }
  }
  return parts;
}

function draftItems() {
  return state.routes
    .filter(r => state.draft.counts[r.id] > 0)
    .map(r => ({ id: r.id, name: r.name, fare: r.fare, n: state.draft.counts[r.id] }));
}

function draftTotals() {
  const items = draftItems();
  const due = sum(items.map(i => i.fare * i.n));
  const seats = sum(items.map(i => i.n));
  const paid = sum(state.draft.paid);
  return { items, due, seats, paid, change: paid - due };
}

function tripTotals() {
  const e = state.trip.entries;
  const seats = sum(e.flatMap(x => x.items.map(i => i.n)));
  const due = sum(e.map(x => x.due));
  const paidIn = sum(e.map(x => x.paid));
  const given = sum(e.filter(x => !x.owed || x.settled).map(x => x.change));
  const owed = e.filter(x => x.owed && !x.settled);
  return { seats, due, paidIn, cash: paidIn - given, owed, owedTotal: sum(owed.map(x => x.change)) };
}

/* ---------- small helpers ---------- */

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = name => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const uid = () => Math.random().toString(36).slice(2, 9);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const clock = t => new Date(t).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' });

function cleanFare(v) {
  const n = Math.round(parseFloat(String(v).replace(',', '.')) * 100) / 100;
  return Number.isFinite(n) && n > 0 && n < 10000 ? n : null;
}

function cleanName(v) {
  return String(v || '').trim().replace(/\s+/g, ' ').slice(0, 28);
}

let toastTimer;
function toast(text, action) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(text)}</span>` + (action ? `<button data-do="${action.op}">${esc(action.label)}</button>` : '');
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2600);
}

/* ---------- views ---------- */

function render() {
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  renderStrip();
  const views = { collect: collectView, chart: chartView, trip: tripView, routes: routesView };
  document.getElementById('view').innerHTML = views[tab]();
}

function renderStrip() {
  const t = tripTotals();
  const last = state.trip.entries.length;
  document.getElementById('trip-strip').innerHTML = last
    ? `<button class="strip-stat" data-do="tab" data-tab="trip"><b>${t.seats}</b><span class="strip-word"> seats</span> · <b>${rand(t.due)}</b>${t.owed.length ? ` · <span class="owed-dot">${t.owed.length} owed</span>` : ''}</button>
       <button class="ghost small" data-do="undo" aria-label="Undo last payment">${icon('undo')}<span>Undo</span></button>`
    : `<span class="strip-hint">New trip</span>`;
}

function emptyRoutes(where) {
  return `<section class="card empty">
    <h2>Where does this taxi go?</h2>
    <p>Add each stop people pay for and its fare. They're saved on this phone, so you only do it once.</p>
    <p class="muted">New here? <button class="help-link" data-do="help">See how it works</button></p>
    ${addForm(where)}
  </section>`;
}

function addForm(where) {
  return `<form class="add-form" data-form="add-route" data-where="${where}">
    <label class="field grow"><span>Destination</span><input name="name" maxlength="28" placeholder="e.g. Mabopane" autocomplete="off" required></label>
    <label class="field fare"><span>Fare (R)</span><input name="fare" inputmode="decimal" placeholder="18" autocomplete="off" required></label>
    <button class="primary" type="submit">${icon('plus')}<span>Add</span></button>
  </form>`;
}

function collectView() {
  if (!state.routes.length) return emptyRoutes('collect');
  const d = draftTotals();
  const tiles = state.routes.map(r => {
    const n = state.draft.counts[r.id] || 0;
    return `<div class="dest${n ? ' on' : ''}">
      <button class="dest-main" data-do="inc" data-id="${r.id}" aria-label="Add one ${esc(r.name)}, ${rand(r.fare)}${n ? `, ${n} selected` : ''}">
        <span class="dest-name">${esc(r.name)}</span>
        <span class="dest-fare">${rand(r.fare)}</span>
        ${n ? `<span class="dest-count">×${n}</span>` : ''}
      </button>
      ${n ? `<button class="dest-dec" data-do="dec" data-id="${r.id}" aria-label="One less ${esc(r.name)}">${icon('minus')}</button>` : ''}
    </div>`;
  }).join('');

  return `<p class="hint">${d.seats ? 'Tap again for more seats on the same money.' : 'Tap where they\'re going. Tap twice for two people.'}</p>
    <section class="dest-grid">${tiles}${state.routes.length < MAX_ROUTES ? `<button class="dest-add" data-do="tab" data-tab="routes">${icon('plus')}<span>Add destination</span></button>` : ''}</section>
    ${d.seats ? moneyPanel(d) : ''}`;
}

function moneyPanel(d) {
  const notes = [...state.common].sort((a, b) => a - b);
  const paidList = state.draft.paid.length
    ? `<div class="paid-list">${state.draft.paid.map((p, i) => `<button class="chip on" data-do="unpay" data-i="${i}" aria-label="Remove ${rand(p)}">${rand(p)} ${icon('x')}</button>`).join('')}</div>`
    : '';
  return `<section class="card money" aria-labelledby="due-h">
    <div class="due-row">
      <div><span class="label" id="due-h">${plural(d.seats, 'seat', 'seats')}</span><div class="due">${rand(d.due)}</div></div>
      <button class="ghost small" data-do="clear-draft">${icon('x')}<span>Clear</span></button>
    </div>
    <div class="label">They gave</div>
    <div class="note-row">
      ${notes.map(n => `<button class="note" data-do="pay" data-v="${n}">${rand(n)}</button>`).join('')}
      <button class="note other" data-do="other">Other</button>
    </div>
    ${otherOpen ? `<form class="add-form" data-form="pay-other">
      <label class="field grow"><span>Amount (R)</span><input name="amount" inputmode="decimal" autocomplete="off" required autofocus></label>
      <button class="primary" type="submit">Add</button></form>` : ''}
    ${paidList}
    ${result(d)}
  </section>`;
}

function result(d) {
  if (!d.paid) {
    return `<button class="primary wide" data-do="exact">${icon('check')}<span>Paid exactly ${rand(d.due)}</span></button>`;
  }
  if (d.change < 0) {
    return `<div class="result short" aria-live="polite"><span class="label">Short</span><div class="big">${rand(-d.change)}</div>
      <p>Ask for ${rand(-d.change)} more.</p></div>`;
  }
  const parts = breakdown(d.change);
  return `<div class="result" aria-live="polite">
      <span class="label">${d.change ? 'Give back' : 'Exact money'}</span>
      <div class="big">${d.change ? rand(d.change) : 'No change'}</div>
      ${parts.length ? `<div class="breakdown">${parts.map(([v, n]) => `<span class="piece${v >= 10 ? ' note-piece' : ''}">${n > 1 ? `${n} × ` : ''}${rand(v)}</span>`).join('<span class="plus">+</span>')}</div>` : ''}
    </div>
    ${owing ? `<form class="add-form" data-form="owe">
        <label class="field grow"><span>Who is it? (so you remember)</span><input name="note" maxlength="40" placeholder="e.g. back row, grey hoodie" autocomplete="off" autofocus></label>
        <button class="primary" type="submit">Save</button></form>`
      : `<div class="actions">
        <button class="primary grow" data-do="record">${icon('check')}<span>${d.change ? 'Change given' : 'Done'}</span></button>
        ${d.change ? `<button class="secondary" data-do="owe">Owe them later</button>` : ''}
      </div>`}`;
}

function chartView() {
  if (!state.routes.length) return emptyRoutes('chart');
  const route = state.routes.find(r => r.id === chartRoute) || state.routes[0];
  chartRoute = route.id;
  const due = route.fare * chartPeople;
  const amounts = [...new Set([...state.common, ...CHOICES])].sort((a, b) => a - b).filter(a => a >= due);
  const rows = amounts.map(a => {
    const parts = breakdown(a - due);
    return `<tr><th scope="row">${rand(a)}</th><td class="chg">${a === due ? 'Exact' : rand(a - due)}</td>
      <td class="how">${parts.map(([v, n]) => `${n > 1 ? n + '×' : ''}${rand(v)}`).join(' + ')}</td></tr>`;
  }).join('');
  return `<p class="hint">Change for common notes, ready before the money comes.</p>
    <div class="chip-row" role="tablist">${state.routes.map(r => `<button class="chip${r.id === route.id ? ' on' : ''}" role="tab" aria-selected="${r.id === route.id}" data-do="chart-route" data-id="${r.id}">${esc(r.name)}</button>`).join('')}</div>
    <section class="card">
      <div class="due-row">
        <div><span class="label">${esc(route.name)} · ${rand(route.fare)} each</span><div class="due">${rand(due)}</div></div>
        <div class="stepper" aria-label="People">
          <button data-do="people" data-v="-1" aria-label="One person less" ${chartPeople <= 1 ? 'disabled' : ''}>${icon('minus')}</button>
          <span><b>${chartPeople}</b> ${chartPeople === 1 ? 'person' : 'people'}</span>
          <button data-do="people" data-v="1" aria-label="One more person" ${chartPeople >= 15 ? 'disabled' : ''}>${icon('plus')}</button>
        </div>
      </div>
      ${rows ? `<table class="chart"><thead><tr><th>They give</th><th>Change</th><th>As</th></tr></thead><tbody>${rows}</tbody></table>`
        : `<p class="muted">That's more than R200. Use Collect for this one.</p>`}
    </section>`;
}

function tripView() {
  const t = tripTotals();
  const entries = [...state.trip.entries].reverse();
  const confirm = Date.now() - clearArmed < 4000;
  return `<section class="stats">
      <div class="stat"><span class="label">Passengers</span><b>${t.seats}</b></div>
      <div class="stat"><span class="label">Fares</span><b>${rand(t.due)}</b></div>
      <div class="stat"><span class="label">Cash in hand</span><b>${rand(t.cash)}</b></div>
      <div class="stat${t.owedTotal ? ' warn' : ''}"><span class="label">Still owed</span><b>${rand(t.owedTotal)}</b></div>
    </section>
    <section class="card driver">
      ${icon('hand')}
      <div><span class="label">Hand the driver</span><div class="due">${rand(t.due)}</div>
      ${t.owedTotal ? `<p>Keep ${rand(t.owedTotal)} back for the change you still owe.</p>` : `<p>${t.seats ? 'Everyone has their change.' : 'Nothing collected yet.'}</p>`}</div>
    </section>
    ${t.owed.length ? `<h2 class="section-h">Still owed</h2><section class="list">${t.owed.map(e => `
      <div class="row owed"><div class="grow"><b>${rand(e.change)}</b> <span class="muted">${esc(e.note || 'No note')} · ${clock(e.t)}</span></div>
      <button class="secondary small" data-do="settle" data-id="${e.id}">${icon('check')}<span>Gave it</span></button></div>`).join('')}</section>` : ''}
    <h2 class="section-h">Payments</h2>
    ${entries.length ? `<section class="list">${entries.map(e => `
      <div class="row"><div class="grow">
        <div>${e.items.map(i => `${i.n > 1 ? i.n + '× ' : ''}${esc(i.name)}`).join(', ')}</div>
        <div class="muted">${clock(e.t)} · paid ${rand(e.paid)} · ${e.change ? `change ${rand(e.change)}${e.owed ? (e.settled ? ' (given later)' : ' (owed)') : ''}` : 'exact'}</div>
      </div><b>${rand(e.due)}</b>
      <button class="icon-btn" data-do="remove" data-id="${e.id}" aria-label="Delete this payment">${icon('x')}</button></div>`).join('')}</section>`
      : `<p class="muted pad">Payments you record on Collect show up here.</p>`}
    <button class="${confirm ? 'danger' : 'secondary'} wide" data-do="new-trip">${confirm ? 'Tap again to clear this trip' : 'Start a new trip'}</button>`;
}

function routesView() {
  const list = state.routes.map((r, i) => `<div class="row route">
      <input class="name-in" data-edit="name" data-id="${r.id}" value="${esc(r.name)}" maxlength="28" aria-label="Destination name">
      <label class="fare-in"><span>R</span><input data-edit="fare" data-id="${r.id}" value="${r.fare}" inputmode="decimal" aria-label="Fare for ${esc(r.name)}"></label>
      <button class="icon-btn" data-do="move" data-id="${r.id}" data-v="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
      <button class="icon-btn" data-do="move" data-id="${r.id}" data-v="1" aria-label="Move down" ${i === state.routes.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
      <button class="icon-btn" data-do="delete-route" data-id="${r.id}" aria-label="Delete ${esc(r.name)}">${icon('x')}</button>
    </div>`).join('');
  return `${incoming ? importCard() : ''}
    <section class="card">
      <h2>Destinations</h2>
      ${state.routes.length ? `<div class="list flat">${list}</div>` : '<p class="muted">None yet. Add the first one below.</p>'}
      ${state.routes.length < MAX_ROUTES ? addForm('routes') : ''}
    </section>
    ${state.routes.length ? `<section class="card">
      <h2>Fares went up?</h2>
      <p class="muted">Change every fare at once.</p>
      <div class="note-row">
        <button class="secondary" data-do="bump" data-v="-1">−R1</button>
        <button class="secondary" data-do="bump" data-v="1">+R1</button>
        <button class="secondary" data-do="bump" data-v="2">+R2</button>
        <button class="secondary" data-do="bump" data-v="5">+R5</button>
      </div>
    </section>` : ''}
    <section class="card">
      <h2>Notes people pay with</h2>
      <p class="muted">These become the quick buttons on Collect.</p>
      <div class="note-row">${CHOICES.map(c => `<button class="chip${state.common.includes(c) ? ' on' : ''}" data-do="common" data-v="${c}" aria-pressed="${state.common.includes(c)}">${rand(c)}</button>`).join('')}</div>
    </section>
    ${state.routes.length ? `<section class="card">
      <h2>Share these fares</h2>
      <p class="muted">Send a link to someone on the same route. Opening it gives them your destinations and fares. It's also a handy backup.</p>
      <button class="secondary" data-do="share">${icon('share')}<span>Share link</span></button>
    </section>` : ''}`;
}

function importCard() {
  return `<section class="card import">
    <h2>Fares from a shared link</h2>
    <p>${incoming.routes.map(r => `${esc(r.name)} ${rand(r.fare)}`).join(' · ')}</p>
    <div class="actions">
      ${state.routes.length ? `<button class="primary" data-do="import" data-v="merge">Add to mine</button>
        <button class="secondary" data-do="import" data-v="replace">Replace mine</button>`
        : `<button class="primary" data-do="import" data-v="replace">Use these</button>`}
      <button class="ghost" data-do="import" data-v="ignore">Ignore</button>
    </div>
  </section>`;
}

/* ---------- share links ---------- */

function shareLink() {
  const data = { r: state.routes.map(r => [r.name, r.fare]), c: state.common };
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.origin + location.pathname + '#r=' + b64;
}

function readShareLink() {
  const m = location.hash.match(/^#r=([\w-]+)$/);
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    const routes = (data.r || []).slice(0, MAX_ROUTES)
      .map(([name, fare]) => ({ id: uid(), name: cleanName(name), fare: cleanFare(fare) }))
      .filter(r => r.name && r.fare);
    const common = (data.c || []).filter(c => CHOICES.includes(c));
    return routes.length ? { routes, common } : null;
  } catch {
    return null;
  }
}

function dropHash() {
  history.replaceState(null, '', location.pathname + location.search);
}

/* ---------- actions ---------- */

const actions = {
  tab(el) { tab = el.dataset.tab; owing = false; otherOpen = false; },
  help() { const d = document.getElementById('help'); if (!d.open) d.showModal(); },
  'help-close'() { closeHelp(); },
  inc(el) { const id = el.dataset.id; state.draft.counts[id] = Math.min((state.draft.counts[id] || 0) + 1, 20); owing = false; },
  dec(el) { const id = el.dataset.id; state.draft.counts[id] = Math.max((state.draft.counts[id] || 0) - 1, 0); owing = false; },
  pay(el) { state.draft.paid.push(Number(el.dataset.v)); otherOpen = false; owing = false; },
  unpay(el) { state.draft.paid.splice(Number(el.dataset.i), 1); owing = false; },
  other() { otherOpen = !otherOpen; },
  'clear-draft'() { state.draft = { counts: {}, paid: [] }; owing = false; otherOpen = false; },
  exact() { const d = draftTotals(); state.draft.paid = [d.due]; record(false, ''); },
  record() { record(false, ''); },
  owe() { owing = true; },
  undo() {
    const last = state.trip.entries.pop();
    if (!last) return;
    const counts = {};
    for (const i of last.items) {
      const r = state.routes.find(x => x.id === i.id);
      if (r) counts[r.id] = i.n;
    }
    state.draft = { counts, paid: [...last.paidList || [last.paid]] };
    tab = 'collect';
    toast('Last payment undone. Fix it and record again.');
  },
  settle(el) { const e = state.trip.entries.find(x => x.id === el.dataset.id); if (e) { e.settled = true; toast(`Marked ${rand(e.change)} as given`); } },
  remove(el) { state.trip.entries = state.trip.entries.filter(x => x.id !== el.dataset.id); toast('Payment deleted'); },
  'new-trip'() {
    if (Date.now() - clearArmed < 4000) {
      state.trip = newTrip();
      state.draft = { counts: {}, paid: [] };
      clearArmed = 0;
      tab = 'collect';
      toast('New trip started');
    } else {
      clearArmed = Date.now();
      setTimeout(() => { if (tab === 'trip') render(); }, 4100);
    }
  },
  'chart-route'(el) { chartRoute = el.dataset.id; },
  people(el) { chartPeople = Math.min(15, Math.max(1, chartPeople + Number(el.dataset.v))); },
  move(el) {
    const i = state.routes.findIndex(r => r.id === el.dataset.id);
    const j = i + Number(el.dataset.v);
    if (i < 0 || j < 0 || j >= state.routes.length) return;
    [state.routes[i], state.routes[j]] = [state.routes[j], state.routes[i]];
  },
  'delete-route'(el) {
    const r = state.routes.find(x => x.id === el.dataset.id);
    state.routes = state.routes.filter(x => x.id !== el.dataset.id);
    delete state.draft.counts[el.dataset.id];
    if (r) { lastDeleted = r; toast(`${r.name} deleted`, { op: 'restore-route', label: 'Undo' }); }
  },
  'restore-route'() {
    if (lastDeleted && state.routes.length < MAX_ROUTES) state.routes.push(lastDeleted);
    lastDeleted = null;
    document.getElementById('toast').classList.remove('show');
  },
  bump(el) {
    const v = Number(el.dataset.v);
    if (v < 0 && state.routes.some(r => r.fare + v <= 0)) { toast('A fare would drop to R0'); return; }
    state.routes.forEach(r => { r.fare = Math.round((r.fare + v) * 100) / 100; });
    toast(`Every fare ${v > 0 ? 'up' : 'down'} by ${rand(Math.abs(v))}`);
  },
  common(el) {
    const v = Number(el.dataset.v);
    if (state.common.includes(v)) {
      if (state.common.length === 1) { toast('Keep at least one'); return; }
      state.common = state.common.filter(c => c !== v);
    } else {
      state.common.push(v);
    }
  },
  async share() {
    const url = shareLink();
    try {
      if (navigator.share) { await navigator.share({ title: 'Taximan fares', url }); return; }
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      prompt('Copy this link', url);
    }
  },
  import(el) {
    const how = el.dataset.v;
    if (how !== 'ignore' && incoming) {
      if (how === 'replace') {
        state.routes = incoming.routes;
        state.draft = { counts: {}, paid: [] };
      } else {
        const have = new Set(state.routes.map(r => r.name.toLowerCase()));
        state.routes.push(...incoming.routes.filter(r => !have.has(r.name.toLowerCase())));
        state.routes = state.routes.slice(0, MAX_ROUTES);
      }
      if (incoming.common.length) state.common = incoming.common;
      toast(`${plural(incoming.routes.length, 'destination', 'destinations')} loaded`);
    }
    incoming = null;
    dropHash();
  },
};

let lastDeleted = null;
const HELP_SEEN = 'taximan:help-seen';

function closeHelp() {
  const d = document.getElementById('help');
  if (d.open) d.close();
  try { localStorage.setItem(HELP_SEEN, '1'); } catch {}
}

function record(owed, note) {
  const d = draftTotals();
  if (!d.seats || d.change < 0) return;
  state.trip.entries.push({
    id: uid(), t: Date.now(),
    items: d.items, due: d.due, paid: d.paid, paidList: [...state.draft.paid],
    change: d.change, owed, note: cleanName(note), settled: false,
  });
  state.draft = { counts: {}, paid: [] };
  owing = false;
  otherOpen = false;
  if (navigator.vibrate) navigator.vibrate(15);
  toast(owed ? `Saved. You owe ${rand(d.change)}` : `Recorded ${rand(d.due)}`, { op: 'undo', label: 'Undo' });
}

const forms = {
  'add-route'(form) {
    const name = cleanName(form.name.value);
    const fare = cleanFare(form.fare.value);
    if (!name || !fare) { toast('Give it a name and a fare'); return false; }
    if (state.routes.some(r => r.name.toLowerCase() === name.toLowerCase())) { toast(`${name} is already there`); return false; }
    state.routes.push({ id: uid(), name, fare });
    toast(`${name} added`);
    return true;
  },
  'pay-other'(form) {
    const v = cleanFare(form.amount.value);
    if (!v) { toast('Enter an amount'); return false; }
    state.draft.paid.push(v);
    otherOpen = false;
    return true;
  },
  owe(form) {
    record(true, form.note.value);
    return true;
  },
};

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-do], .tabs button');
  if (!el) return;
  const op = el.dataset.do || 'tab';
  if (!actions[op]) return;
  await actions[op](el);
  save();
  render();
  if (op === 'tab') { window.scrollTo(0, 0); document.getElementById('view').focus({ preventScroll: true }); }
  if (op === 'pay' || op === 'unpay') {
    const card = document.querySelector('#view .money');
    if (card) card.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }
  const auto = document.querySelector('#view [autofocus]');
  if (auto) auto.focus();
});

document.addEventListener('submit', e => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const done = forms[form.dataset.form](form);
  save();
  render();
  if (done && form.dataset.form === 'add-route') {
    const again = document.querySelector('[data-form="add-route"] input[name="name"]');
    if (again && form.dataset.where === 'routes') again.focus();
  }
});

document.addEventListener('change', e => {
  const el = e.target.closest('[data-edit]');
  if (!el) return;
  const r = state.routes.find(x => x.id === el.dataset.id);
  if (!r) return;
  if (el.dataset.edit === 'name') {
    const name = cleanName(el.value);
    if (name) r.name = name; else el.value = r.name;
  } else {
    const fare = cleanFare(el.value);
    if (fare) r.fare = fare; else { el.value = r.fare; toast('That fare doesn\'t look right'); }
  }
  save();
  renderStrip();
});

window.addEventListener('hashchange', () => {
  incoming = readShareLink();
  if (incoming) { tab = 'routes'; render(); }
});

window.addEventListener('storage', e => { if (e.key === KEY) { state = load(); render(); } });

incoming = readShareLink();
if (incoming) tab = 'routes';
render();

const helpBox = document.getElementById('help');
helpBox.addEventListener('close', closeHelp);
helpBox.addEventListener('click', e => { // tap outside the box to close
  const r = helpBox.getBoundingClientRect();
  if (e.target === helpBox && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) closeHelp();
});
try { if (!localStorage.getItem(HELP_SEEN) && !incoming) helpBox.showModal(); } catch {}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

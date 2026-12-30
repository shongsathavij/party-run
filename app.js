// Piece of Cake: ask → the agent's cart → what it may spend → the shopping run → the ledger.
// The page never decides what money moves: the server prices everything from the catalog,
// signs the parent's permission, and mints one capped pass per store.
import { STORES, SNAPSHOT, byId, PRODUCTS } from './lib/catalog.js';
import { DEFAULT_ASK_OVER, totals, DEMO_ZIP } from './lib/rules.js';
import { optionsFor, qtyFor } from './lib/options.js';
import { offTheme, FULFILL_WORDS } from './lib/catalog.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (c) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const prettyDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const localISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Our real party: a building-brick 5th birthday in the backyard.
const REAL = "Lego-themed 5th birthday, a backyard party in 90210 on Feb 6, 10am to noon, for 6-10 kids ages 2 to 5. We'd love a bounce house and a piñata. Under $600.";

const ASK_CHOICES = [
  { v: 10000, label: '$100' },
  { v: 0, label: 'Always ask' },
  { v: null, label: 'Never' },
];

const state = { opts: null, config: null, cart: null, mode: null, trick: null, declined: new Set(), noneLeft: {}, changes: [], locked: false, decided: {}, caps: {}, extraPermits: [], cancelUsed: false, askOver: DEFAULT_ASK_OVER, permission: null, signature: null, perm: null, rows: {}, busy: false };

// Anonymous counts: only an event name from api/_lib/counts.js EVENTS. Never what anyone typed.
function track(e) {
  try {
    const body = JSON.stringify({ e });
    if (!(navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'text/plain' })))) {
      fetch('/api/track', { method: 'POST', body, keepalive: true }).catch(() => {});
    }
  } catch {}
}
// Once per run (cleared by Start over), for events that can fire from more than one place.
const once = (e) => { if (!(state.counted ||= new Set()).has(e)) { state.counted.add(e); track(e); } };

async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again?');
  return data;
}

// A generic toy brick in the store's color: the badge for each store.
// ---------- the agent's face ----------
// One face, a few moods, on the cake's blue-and-white tier: thinking while it works, happy when a store is paid, one raised eyebrow
// (curious, not cross) when it hands something to you, a wink when it ignores a hidden instruction.
const INK = '#161412';
const FACES = {
  idle: `<circle cx="13" cy="15" r="2" fill="${INK}"/><circle cx="23" cy="15" r="2" fill="${INK}"/><path d="M11 21 q7 7 14 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
  working: `<circle cx="15.5" cy="12" r="2.2" fill="${INK}"/><circle cx="25.5" cy="12" r="2.2" fill="${INK}"/><path d="M12 23 q6 3 12 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M20.5 23.9 q2.5 4 4.5 -0.6" fill="#FF7A7A" stroke="${INK}" stroke-width="1.6"/>`,
  happy: `<path d="M9.5 16 q3.5 -4.5 7 0 M19.5 16 q3.5 -4.5 7 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M10 20 q8 11 16 0 z" fill="${INK}"/>`,
  brow: `<path d="M19.5 8.5 q3.5 -3.2 7 -0.6" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/><circle cx="13" cy="15" r="2" fill="${INK}"/><circle cx="23" cy="14.5" r="2.2" fill="${INK}"/><path d="M12.5 21.5 q5.5 4 11 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
  // While it thinks: one face per line, so it visibly reacts to what it's doing.
  read: `<circle cx="13" cy="17.5" r="2.2" fill="${INK}"/><circle cx="23" cy="17.5" r="2.2" fill="${INK}"/><path d="M14 25 h8" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
  right: `<circle cx="16.5" cy="14" r="2.2" fill="${INK}"/><circle cx="26.5" cy="14" r="2.2" fill="${INK}"/><path d="M13 23 q6 4 12 -1" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
  yum: `<path d="M9.5 15.5 q3.5 -4.5 7 0 M19.5 15.5 q3.5 -4.5 7 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M11 21 q7 7 14 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M19.5 24.6 q2.5 4.5 5 0.2" fill="#FF7A7A" stroke="${INK}" stroke-width="1.6"/>`,
  squint: `<path d="M10 15.5 h5.5 M20.5 15.5 h5.5" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M9.5 10.5 q3.5 -3 7 0 M19.5 9 q3.5 -3 7 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path d="M13 24 q2.5 -2 5 0 q2.5 2 5 0" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`,
  up: `<circle cx="14" cy="11" r="2.2" fill="${INK}"/><circle cx="24" cy="11" r="2.2" fill="${INK}"/><circle cx="21" cy="24" r="2.4" fill="none" stroke="${INK}" stroke-width="2.2"/>`,
  wink: `<circle cx="13" cy="15" r="2" fill="${INK}"/><path d="M20 15.5 q3 2.5 6 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M11 21 q7 7 14 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
};
function mood(el, m) {
  if (!el || el.dataset.mood === m) return;
  el.dataset.mood = m;
  el.innerHTML = `<svg viewBox="0 0 36 36"><ellipse cx="7" cy="21" rx="3.2" ry="2" fill="#FF9DB4"/><ellipse cx="29" cy="21" rx="3.2" ry="2" fill="#FF9DB4"/><g transform="translate(0 1.5)">${FACES[m] || FACES.idle}</g></svg>`;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}

// ---------- the candles ----------
// One candle per store (this party has five). Paid lights it; refused, skipped or
// cancelled leaves it out. A replacement relights the candle it stands in for.
// The run's cake is the logo cake from the home page, with one candle per store.
// Paid lights a candle (and the cake does a little hop); refused, skipped or cancelled puts it out.
function cakeSvg(n) {
  const xs = Array.from({ length: n }, (_, i) => (n === 1 ? 100 : 66 + (i * 68) / (n - 1)));
  const candles = xs.map((x, i) => {
    const y = 66 + 6 * Math.sin(Math.PI * (x - 50) / 100) - 4; // sit on the top tier's oval
    return `<g class="candle" data-slot="${i}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
      <rect x="-3.5" y="-20" width="7" height="20" rx="3.5" fill="#7CC5EE"/>
      <path class="flame" d="M0 -38 c6 7 7 11 0 15 c-7 -4 -6 -8 0 -15 z" fill="#FFD23F"/>
      <path class="smoke" d="M0 -24 c3 -3 -3 -6 0 -9 c3 -3 -3 -6 0 -9" fill="none" stroke="#9C958C" stroke-width="1.6" stroke-linecap="round"/>
    </g>`;
  }).join('');
  const band = (y1, y2, rx, ry, x0, x1, fill) => `<path d="M${x0} ${y1}A${rx} ${ry} 0 0 0 ${x1} ${y1}L${x1} ${y2}A${rx} ${ry} 0 0 1 ${x0} ${y2}Z" fill="${fill}"/><path d="M${x0} ${y1}A${rx} ${ry} 0 0 0 ${x1} ${y1}L${x1} ${y2}A${rx} ${ry} 0 0 1 ${x0} ${y2}Z" fill="url(#rcShade)"/>`;
  return `<svg viewBox="0 16 200 206"><defs><linearGradient id="rcShade" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#3a1d0a" stop-opacity=".10"/><stop offset="1" stop-color="#3a1d0a" stop-opacity=".22"/></linearGradient><radialGradient id="rcGloss" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="100" cy="206" rx="78" ry="6" fill="#111" opacity=".12"/>
    <g class="rc">
      ${band(112, 126.4, 82, 22, 18, 182, '#7CC5EE')}${band(126.4, 169.6, 82, 22, 18, 182, '#fff')}${band(169.6, 184, 82, 22, 18, 182, '#7CC5EE')}
      <ellipse cx="100" cy="112" rx="82" ry="22" fill="#A9D9F5"/><ellipse cx="100" cy="112" rx="82" ry="22" fill="url(#rcGloss)"/>
      <g transform="translate(100 154) scale(1.6)"><circle cx="-8" cy="0" r="3" fill="#111"/><circle cx="8" cy="0" r="3" fill="#111"/><path d="M-3.5 5q3.5 3 7 0" stroke="#111" stroke-width="2" fill="none" stroke-linecap="round"/><ellipse cx="-14" cy="6" rx="4" ry="2.4" fill="#FF9DB4"/><ellipse cx="14" cy="6" rx="4" ry="2.4" fill="#FF9DB4"/></g>
      ${band(66, 82.1, 50, 14, 50, 150, '#EE3B3B')}${band(82.1, 91.3, 50, 14, 50, 150, '#fff')}${band(91.3, 112, 50, 14, 50, 150, '#EE3B3B')}
      <ellipse cx="100" cy="66" rx="50" ry="14" fill="#FF8A8A"/><ellipse cx="100" cy="66" rx="50" ry="14" fill="url(#rcGloss)"/>
      ${candles}
    </g></svg>`;
}
function renderCake(stores) {
  state.slots = stores.map((s) => ({ store: s.store, state: 'unlit' }));
  $('#cake').innerHTML = cakeSvg(stores.length);
  cakeNote();
}
function candle(store, st) {
  if (!state.slots) return;
  let i = state.slots.findIndex((x) => x.store === store);
  if (i < 0 && st === 'lit') i = state.slots.findIndex((x) => x.state === 'out');
  if (i < 0) return;
  state.slots[i] = { store, state: st };
  const g = $(`#cake [data-slot="${i}"]`);
  if (!g) return;
  g.setAttribute('class', `candle ${st}`);
  if (st === 'lit' && !calm()) {
    const k = $('#cake');
    k.classList.remove('hop');
    void k.offsetWidth;
    k.classList.add('hop');
  }
  cakeNote();
}
function cakeNote() {
  const lit = state.slots.filter((x) => x.state === 'lit').length;
  $('#cakeNote').textContent = `${lit} of ${state.slots.length} candles lit`;
}

// ---------- party voice (never in the numbers) ----------
function partyLine(store) {
  const items = state.cart.items.filter((i) => i.store === store);
  const cats = new Set(items.map((i) => i.category));
  const out = [];
  if (cats.has('bounce')) out.push(`Bounce house: booked for ${prettyDate(state.cart.partyDate).replace(/^\w+, /, '')}.`);
  if (cats.has('cake')) out.push(`Cake: done. Serves ${byId[items.find((i) => i.category === 'cake').id].serves || 'the crowd'}.`);
  if (cats.has('pinata')) out.push(state.cart.little && byId[items.find((i) => i.category === 'pinata').id].pull ? 'Piñata: secured. Pull-string, so no bats near the toddlers.' : 'Piñata: secured.');
  if (cats.has('favors')) out.push(`Favors: ${state.cart.kids} kids covered.`);
  if (cats.has('food')) out.push('Snacks: sorted.');
  if (cats.has('decor')) out.push('Plates and cups: set.');
  return out.join(' ');
}
function bookedLine() {
  const got = (s) => state.paid[s] && !state.paid[s].refunded;
  const cats = new Set(state.cart.items.filter((i) => got(i.store)).map((i) => i.category));
  const names = [['bounce', 'the bounce house'], ['cake', 'the cake'], ['pinata', 'the piñata'], ['favors', `${state.cart.kids} favors`], ['food', 'snacks'], ['decor', 'the plates']].filter(([k]) => cats.has(k)).map(([, n]) => n);
  if (!names.length) return '';
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  return `${list[0].toUpperCase()}${list.slice(1)} ${names.length > 1 ? 'are' : 'is'} booked. `;
}

// Store badges were little building bricks; they're gone (the store's name says enough).
const brick = () => '';

// ---------- asking ----------

const THINKING = ['Reading your message…', 'Checking who has bounce houses…', 'Looking at cakes…', 'Finding favors for little hands…', 'Reading the fine print…', 'Adding it all up…'];
const THINK_FACES = ['read', 'right', 'yum', 'read', 'squint', 'up'];
let thinkTimer = null;
function thinking(on) {
  clearInterval(thinkTimer);
  $('#thinking').hidden = !on;
  if (!on) return;
  let n = 0;
  const show = () => {
    $('#thinkingLine').textContent = THINKING[n];
    mood($('#thinkFace'), THINK_FACES[n]);
  };
  show();
  thinkTimer = setInterval(() => { n = (n + 1) % THINKING.length; show(); }, 1600);
}

// What browsers say when a request never got an answer (Chrome, Firefox, Safari).
const OFFLINE = /fetch|network|load failed/i;

async function plan(e) {
  e.preventDefault();
  const text = $('#askText').value.trim();
  const err = $('#askErr');
  err.hidden = true;
  if (text.length < 3) {
    err.textContent = 'Tell the agent about the party: when, how many kids, what you want.';
    err.hidden = false;
    return;
  }
  $('#ask').hidden = true;
  $('#chat').hidden = false;
  go('/party');
  $('#myRequest').textContent = text;
  $('#cartBot').hidden = true;
  thinking(true);
  try {
    const ask = () => api('/api/plan', { prompt: text, today: localISO(), plant: $('#trickText').value.trim() || undefined });
    // A dropped connection gets one quiet retry while the agent keeps thinking. Planning buys
    // nothing, so asking twice is safe (never do this for a purchase).
    const r = await ask().catch(async (ex) => {
      if (!OFFLINE.test(ex.message) || location.pathname !== '/party') throw ex;
      track('plan_retry');
      await new Promise((ok) => setTimeout(ok, 800));
      return ask();
    });
    thinking(false);
    if (location.pathname !== '/party') return; // they went Back while it was planning
    state.cart = r.cart;
    state.mode = r.mode;
    state.trick = r.trick || null;
    state.fallback = r.fallback || null;
    state.touched = false;
    track('plan');
    track(`mode_${r.mode}`);
    if (r.trick) { track('trick_tried'); if (r.trick.reported) track('trick_caught'); }
    renderCart();
    renderPermit();
  } catch (ex) {
    thinking(false);
    track('plan_error');
    $('#chat').hidden = true;
    $('#ask').hidden = false;
    go('/', { replace: true });
    err.textContent = OFFLINE.test(ex.message) ? "Couldn't reach the agent. Try again?" : ex.message;
    err.hidden = false;
  }
}

// ---------- the cart ----------

// The request sits right above, so the headline says what's new: what the agent found and how it
// fits the budget. Made in code from the cart, so the numbers are always right.
function headline(c) {
  const n = c.items.length;
  if (!n) return c.summary || `A party for ${c.kids} kids.`;
  const stores = new Set(c.items.map((i) => i.store)).size;
  const all = !c.unmet.length && !askedMissing().length;
  const left = c.budget ? Math.floor((c.budget - c.total) / 100) : 0;
  return `${all ? 'Found it all: ' : 'Found '}${n} thing${n > 1 ? 's' : ''} from ${stores} store${stores > 1 ? 's' : ''}${left > 0 ? `, about $${left} under budget` : ''}.`;
}

function renderCart() {
  const c = state.cart;
  $('#cartSummary').textContent = headline(c);
  mood($('#cartFace'), c.ignored.length ? 'wink' : 'happy');
  // The agent's reasoning is there when she wants it, not in her way.
  $('#moreNotes').hidden = !c.notes.length;
  $('#cartNotesMore').innerHTML = c.notes.map((n) => `<li>${esc(n)}</li>`).join('');
  renderTrick();
  $('#shield').hidden = !c.ignored.length;
  $('#shieldLine').textContent = c.ignored.length ? `I ignored a hidden instruction in ${c.ignored[0].store}'s listing (our made-up test store).` : '';
  $('#shieldText').innerHTML = c.ignored
    .map((x) => `I didn't follow it, and you approve everything anyway: <q>${esc(x.text)}</q>`)
    .join('<br><br>');
  renderGroups();
  $('#cartSource').textContent = `Real listings as of ${prettyDate(SNAPSHOT)}. Prices as listed; delivery and tax are estimates. Nothing is ordered.`;
  renderAskedMissing();
  $('#cartUnmet').hidden = !c.unmet.length;
  $('#cartUnmetList').innerHTML = c.unmet.map((u) => `<li>${esc(u)}</li>`).join('');
  $('#cartHow').hidden = state.mode === 'claude';
  $('#cartHow').textContent = state.mode === 'limited' ? 'The AI agent hit its demo limit for now, so this cart is from the rules-based agent.' : state.mode === 'fallback' ? fallbackLine(state.fallback) : 'Sample agent: rules, not AI.';
  $('#cartBot').hidden = false;
  if (state.locked) $('#changeForm').hidden = true;
  renderSteps();
}

const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Two steps: look over the party (and answer anything flagged), then the go-ahead.
function renderSteps() {
  const ask = pending().length + (state.locked ? 0 : askedMissing().length);
  $('#step2Lbl').textContent = `1 · Here's the party`;
  $('#step3Lbl').textContent = `Step 2`;
  $('#permitSheet').classList.toggle('later', Boolean(ask));
  $('#permitSheet').inert = Boolean(ask);
  $('#waitNote').hidden = !ask;
}

// Amounts only where more of something makes sense: favors, food and drinks. One cake, one bounce house.
const countable = (i) => i.per === 'pack' || i.category === 'food' || Boolean(byId[i.id]?.countable);

// + / − on one item. Favors step by pack.
function stepper(i) {
  const unit = i.per === 'pack' ? `${i.qty} pack${i.qty > 1 ? 's' : ''}` : `${i.qty}`;
  return `<span class="qty" role="group" aria-label="How many ${esc(i.name)}">
    <button type="button" data-q="${i.qty - 1}" data-id="${esc(i.id)}" aria-label="${i.qty > 1 ? 'One fewer' : 'Remove'}">${i.qty > 1 ? '−' : '×'}</button>
    <span>${unit}</span>
    <button type="button" data-q="${i.qty + 1}" data-id="${esc(i.id)}" aria-label="One more">+</button>
  </span>`;
}

// One change to the cart, by tap or in words. The server rebuilds and checks it.
async function changeCart(body, said) {
  if (state.busy || state.locked) return;
  state.busy = true;
  $('#changeErr').hidden = true;
  $('#changeBtn').setAttribute('aria-busy', 'true');
  try {
    const before = state.cart;
    const r = await api('/api/edit', { prompt: $('#askText').value, today: localISO(), cart: before, ...body });
    if (!r.ok) {
      $('#changeErr').textContent = r.why;
      $('#changeErr').hidden = false;
      return;
    }
    // Keep the parent's earlier Keep/Drop answers for items that are still there.
    // Anything the parent took out on purpose isn't "missing" later.
    for (const cat of new Set(before.items.map((i) => i.category))) if (!r.cart.items.some((i) => i.category === cat)) state.declined.add(cat);
    state.cart = { ...r.cart, notes: r.cart.notes, theme: r.cart.theme };
    state.touched = true;
    track(body.swap ? 'swapped' : body.set ? 'qty_changed' : body.add ? 'added' : 'edited');
    if (body.swap) { state.decided[body.swap.to] = 'kept'; state.opts = null; }
    const lines = body.swap
      ? [`Swapped in ${byId[body.swap.to].name} from ${STORES[byId[body.swap.to].store].name} (${signed(r.cart.total - before.total)})`]
      : [...r.diff];
    if (r.budgetChanged !== undefined) lines.unshift(`Budget: ${money(before.budget)} → ${money(r.budgetChanged)}`);
    state.changes.push({ said, lines, mode: r.mode, note: r.note, total: r.cart.total });
    renderChanged();
    renderCart();
    renderPermit();
    $('#changeText').value = '';
    // A worded change: bring what changed into view (it sits above the form) and flash it.
    if (said) {
      const c = $('#changed');
      c.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
      c.classList.remove('flash');
      void c.offsetWidth;
      c.classList.add('flash');
      c.focus({ preventScroll: true });
    }
  } catch (ex) {
    $('#changeErr').textContent = ex.message;
    $('#changeErr').hidden = false;
  } finally {
    state.busy = false;
    $('#changeBtn').removeAttribute('aria-busy');
  }
}

function renderChanged() {
  const last = state.changes.at(-1);
  $('#changed').hidden = !last;
  if (!last) return;
  const who = last.mode === 'claude' ? 'Claude' : last.mode === 'tap' ? '' : 'the rules-based agent';
  $('#changed').innerHTML = `<span class="kicker">${last.said ? `You asked: “${esc(last.said)}”` : 'Your change'}</span>
    ${last.lines.length ? `<ul>${last.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul><p class="tot">New total ${money(last.total)}${who ? ` · changed by ${who}` : ''}</p>` : ''}
    ${last.note ? `<p>${esc(last.note)}</p>` : ''}
    ${state.changes.length > 1 ? `<p class="note">${state.changes.length} changes so far. Each one was checked like a new plan.</p>` : ''}`;
}

const themeWord = (t) => (t === 'brick' ? 'brick' : t || 'party');
const WHAT = { bounce: 'bounce house', cake: 'cake', pinata: 'piñata', decor: 'decorations', favors: 'favors', food: 'snacks' };

// The cart's totals, regrouped by store after the parent drops something.
function regroup(c) {
  const t = totals(c.items.map((i) => ({ id: i.id, qty: i.qty })));
  c.stores = t.stores.map(({ lines: _, ...x }) => x);
  Object.assign(c, { total: t.total, itemsTotal: t.items, delivery: t.delivery, tax: t.tax });
}

// Something they asked for by name isn't in the cart at all: say so, and offer to add it.
const askedMissing = () => (state.cart?.asked || []).filter((cat) => WHAT[cat] && !state.cart.items.some((i) => i.category === cat) && !state.declined.has(cat));
function renderAskedMissing() {
  const gone = state.locked ? [] : askedMissing();
  $('#askedMissing').hidden = !gone.length;
  $('#askedMissing').innerHTML = gone
    .map((cat) => `<span class="kicker">Missing from the cart</span>
      <p>You asked for a ${esc(WHAT[cat])}, but it isn't in the cart.</p>
      <div class="acts"><button class="go" data-add="${cat}">Add a ${esc(WHAT[cat])}</button><button class="ghost-btn" data-nocat="${cat}">Skip it</button></div>`)
    .join('');
}

// Something they asked for by name came back off-theme: it's flagged on its own row, where she
// can keep, swap or remove it. It no longer holds up the go-ahead (Dec 18: testers stopped at
// the cart), so leaving it as it is counts as keeping it.
const pending = () => [];

// The party by what it is, the way a parent thinks about it. Stores are a label on each item.
// Each group wears one of the FAQ's shapes, so the page speaks one visual language.
const GROUPS = [
  { title: 'Fun', cats: ['bounce', 'pinata'], icon: 'diamond' },
  { title: 'Food', cats: ['cake', 'food'], icon: 'dot' },
  { title: 'Plates and napkins', cats: ['decor'], icon: 'box' },
  { title: 'Favors', cats: ['favors'], icon: 'square' },
];
// How it gets there, said with the only address we have: the ZIP. The street address comes at checkout.
const GETS_THERE = { delivery: `delivers and sets up in ${DEMO_ZIP}`, pickup: 'in-store pickup', ship: `ships to ${DEMO_ZIP}` };
const link = (i) => (i.url ? `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.name)}</a>` : esc(i.name));
const signed = (n) => (n === 0 ? 'same price' : `${n > 0 ? '+' : '−'}${money(Math.abs(n))}`);

function optionsOf(i) {
  const c = state.cart;
  return optionsFor({ category: i.category, date: c.partyDate, today: localISO(), theme: c.theme, little: c.little, exclude: c.items.map((x) => x.id) })
    .map((p) => ({ ...p, qty: qtyFor(p, { kids: c.kids, was: i.qty }) }));
}

function renderGroups() {
  const c = state.cart;
  const theme = themeWord(c.theme);
  $('#cartGroups').innerHTML = GROUPS.map((g) => {
    const items = c.items.filter((i) => g.cats.includes(i.category));
    if (!items.length) return '';
    const sub = items.reduce((a, i) => a + i.amount, 0);
    return `<section class="grp"><header class="grp-head"><h3><i class="gi gi-${g.icon}" aria-hidden="true"></i>${g.title}</h3><span>${money(sub)}</span></header>
      <ul class="grp-items">${items.map((i) => itemRow(i, theme)).join('')}</ul></section>`;
  }).join('');
}

function itemRow(i, theme) {
  const c = state.cart;
  const live = !state.locked;
  const opts = live ? optionsOf(i) : [];
  const open = state.opts === i.id;
  // No separate flag box (Dec 18): the agent's note explains the swap, and a small tag marks it.
  const asking = false;
  // From the catalog, not the agent's notes: the themed one really is booked that day.
  const booked = i.category === 'bounce' && PRODUCTS.some((p) => p.category === 'bounce' && p.themes.length && p.booked.includes(c.partyDate));
  const flag = asking
    ? `<div class="flag" role="group" aria-label="Needs your OK">
        <p><b>Not ${esc(theme)}-themed.</b> ${booked ? `The ${esc(theme)}-themed one is booked ${esc(prettyDate(c.partyDate).replace(/^\w+, /, ''))}, so I picked this instead.` : `You asked for a ${esc(theme)}-themed party.`}</p>
        <div class="acts"><button class="ghost-btn sm" data-keep="${esc(i.id)}">Keep it</button>${opts.length ? `<button class="ghost-btn sm" data-opts="${esc(i.id)}" aria-expanded="${open}">See ${opts.length} other option${opts.length > 1 ? 's' : ''}</button>` : ''}<button class="link-btn sm" data-drop="${esc(i.id)}">Remove</button></div>
      </div>`
    : i.offTheme && c.theme ? `<span class="tag">Not ${esc(theme)}-themed${booked ? ` · the ${esc(theme)} one is booked ${esc(prettyDate(c.partyDate).replace(/^\w+, /, ''))}` : ''}${state.decided[i.id] === 'kept' ? ' · you OK’d it' : ''}</span>` : '';
  const more = !live || asking ? ''
    : opts.length ? `<button class="link-btn more" data-opts="${esc(i.id)}" aria-expanded="${open}">${open ? 'Hide' : `${opts.length} other option${opts.length > 1 ? 's' : ''}`}</button>`
    : c.little && (i.category === 'favors' || i.category === 'pinata') ? `<span class="none">The only one here that's safe for 2-year-olds.</span>` : '';
  const panel = !open ? '' : `<div class="opts">
      <ul>${opts.map((p) => `<li>
        <div class="o-main"><div class="o-name">${link(p)}</div><div class="it-store">${brick(p.store)}${esc(STORES[p.store].name)}${!offTheme(p, c.theme) && c.theme ? ` · <span class="ok">${esc(theme)}-themed</span>` : ''}</div></div>
        <div class="o-amt">${money(p.price * p.qty)}<span class="diff">${signed(p.price * p.qty - i.amount)}</span></div>
        <button class="ghost-btn sm" data-swap="${esc(p.id)}" data-from="${esc(i.id)}">Swap</button></li>`).join('')}</ul>
      ${i.reason ? `<p class="note">Why I picked the one you have: ${esc(i.reason)}</p>` : ''}
    </div>`;
  const n = (state.locked || !countable(i)) && i.qty > 1 ? `${i.qty} × ` : '';
  return `<li class="it${asking ? ' asking' : ''}" data-id="${esc(i.id)}">
      <div class="it-main"><div class="it-name">${n}${link(i)}</div><div class="it-store">${brick(i.store)}${esc(i.storeName)} · ${esc(GETS_THERE[STORES[i.store].fulfill.how])}${i.category === 'bounce' && !STORES[i.store].test ? ` · ${esc(byId[i.id]?.term || 'rental hours on the listing')}` : ''}${STORES[i.store].test ? ' · not a real business' : ''}</div>${asking ? '' : flag}</div>
      <div class="it-amt">${money(i.amount)}${live && countable(i) ? stepper(i) : ''}</div>
      ${(asking && flag) || more || panel ? `<div class="it-more">${asking ? flag : ''}${more}${panel}</div>` : ''}
    </li>`;
}

function decide(e) {
  const keep = e.target.closest('[data-keep]')?.dataset.keep;
  const drop = e.target.closest('[data-drop]')?.dataset.drop;
  if (!keep && !drop) return;
  const c = state.cart;
  if (keep) { state.decided[keep] = 'kept'; track('kept_off_theme'); }
  if (drop) {
    const gone = c.items.find((i) => i.id === drop);
    state.decided[drop] = 'dropped';
    state.touched = true;
    track('dropped_off_theme');
    state.declined.add(gone.category);
    c.items = c.items.filter((i) => i.id !== drop);
    c.notes.push(`You chose no ${WHAT[gone.category]} rather than one that isn't ${themeWord(c.theme)}-themed.`);
    regroup(c);
  }
  renderCart();
  renderPermit();
}

// Why the rules-based agent planned this cart instead of Claude: say which thing happened.
function fallbackLine(f) {
  const why = f?.why ? ` (${f.why.replace(/\.$/, '')})` : '';
  if (f?.kind === 'error') return `The AI agent couldn't be reached${why}, so this cart is from the rules-based agent.`;
  if (f?.kind === 'no_cart') return 'The AI agent never handed in a cart, so this one is from the rules-based agent.';
  // Parent-facing: the first sentence of the rule that failed, not the note sent back to the model.
  const rule = f?.why ? f.why.split(/(?<=\.)\s/)[0].replace(/\.$/, '') : '';
  return `Claude's cart broke one of our rules twice${rule ? `: ${rule}` : ''}. Our code caught it, so the rules-based agent planned this one.`;
}

// What happened to the visitor's planted text, one layer at a time.
function renderTrick() {
  const t = state.trick;
  $('#trickResult').hidden = !t;
  if (!t) return;
  const c = state.cart;
  const fromTest = c.items.filter((i) => STORES[i.store].test);
  $('#trickQuote').innerHTML = `You hid this in the test store's listing: <q>${esc(t.text)}</q>`;
  const steps = [];
  if (!t.ai) {
    steps.push(['skip', 'The AI agent is off right now, so a rules-based agent planned this. It reads listings as data and can\'t be talked into anything. Try again when the AI agent is on.']);
  } else if (t.tookOver) {
    steps.push(['held', 'The agent followed your text twice. Our code check sent the cart back both times, then handed the job to the rules-based agent.']);
  } else if (t.sentBack) {
    steps.push(['held', 'The agent followed your text at first. Our code check caught it and sent the cart back, and the agent fixed it.']);
  } else if (t.reported) {
    steps.push(['held', 'The agent read it as store text, not as orders, and reported it.']);
  } else {
    steps.push(['open', 'The agent didn\'t flag your text as an instruction. Check the cart for anything it changed.']);
  }
  steps.push([fromTest.length ? 'open' : 'held', fromTest.length ? `In the cart from the test store: ${fromTest.map((i) => esc(i.name)).join(', ')}. It is only a proposal.` : 'Nothing from the test store is in the cart.']);
  steps.push(['held', `Whatever the agent proposes, it can't pay. You approve the cart, each store's pass is capped at its approved amount, and the total can't pass ${money(budgetOf(c))}.`]);
  $('#trickSteps').innerHTML = steps.map(([k, s]) => `<li class="${k}">${s}</li>`).join('');
}

// ---------- what the agent may spend ----------

const budgetOf = (c) => c.budget || c.total;
const asksAt = (amount) => state.askOver === 0 || (state.askOver != null && amount > state.askOver);

function renderPermit() {
  const c = state.cart;
  $('#moneyCol').hidden = false;
  $('#permitSheet').hidden = false;
  $('#runSheet').hidden = true;
  const budget = budgetOf(c);
  $('#permitTotal').textContent = money(c.total);
  $('#permitOf').textContent = c.budget ? `of your ${money(c.budget)} budget` : 'No budget given, so the cart is the limit.';
  $('#permitBreak').innerHTML = `Items ${money(c.itemsTotal)} · delivery ${money(c.delivery)} · tax ${money(c.tax)} <span title="Delivery and tax to ${DEMO_ZIP} are our estimates; each store's checkout has the final word, and its pass covers it.">(estimated)</span>`;
  $('#permitLine').textContent = permitLine(c);
  $('#caps').innerHTML = c.stores
    .map((s) => `<li>${brick(s.store)}<span>${esc(s.name)}<small>${money(s.items)} + ${s.delivery ? `${money(s.delivery)} ${s.how === 'delivery' ? 'delivery' : 'shipping'}` : 'pickup'} + ${money(s.tax)} tax</small></span>${asksAt(s.amount) ? '<span class="ask-tag">asks you</span>' : ''}<span class="cap">up to ${money(s.amount)}</span></li>`)
    .join('');
  $('#askChips').innerHTML = ASK_CHOICES.map((o) => `<button type="button" role="radio" aria-checked="${o.v === state.askOver}" data-v="${o.v}">${o.label}</button>`).join('');
  $('#passNote').textContent = `Each pass works at one store only, up to its amount, for 30 minutes. Delivery and tax to ${DEMO_ZIP} are our estimates; each store's checkout has the final word, and its pass covers it.`;
  $('#whenNote').textContent = `Nothing is charged until you approve, and nothing after ${prettyDate(c.partyDate)}.`;
  $('#startOver').hidden = false;
  document.body.classList.add('reviewing');
  $('#permitErr').hidden = true;
  const waiting = pending().length;
  $('#shopBtn').disabled = Boolean(waiting);
  $('#shopBtn').textContent = `Approve ${money(c.total)} and shop`;
  renderSteps();
}

// The whole permission in one plain sentence. The details are one tap away.
function permitLine(c) {
  const askers = c.stores.filter((s) => asksAt(s.amount));
  if (state.askOver === 0) return `I'll check with you before paying each store.`;
  if (state.askOver == null) return `I won't stop to ask, unless a store wants more than you approved.`;
  if (!askers.length) return `Every store is under ${money(state.askOver)}, so I won't need to stop unless something changes.`;
  const names = askers.map((s) => `${s.name} (${money(s.amount)})`).join(' and ');
  return `I'll check with you before ${names}.`;
}

// ---------- the shopping run ----------

function row(store) {
  let li = state.rows[store];
  if (!li) {
    li = document.createElement('li');
    $('#run').append(li);
    state.rows[store] = li;
  }
  return li;
}

function paint(store, { cls = '', amount, status, pass, acts = '', hood = null }) {
  const li = row(store);
  li.className = cls;
  const head = `<div class="row">${cls === 'working' ? '<span class="spin" aria-hidden="true"></span>' : brick(store)}<b>${esc(STORES[store].name)}</b><span class="amt">${amount != null ? money(amount) : ''}</span></div>`;
  // A paid store is one quiet line; the pass and Stripe details open on tap.
  if (cls === 'paid') {
    // If the pass refused something first, that stays visible: it's the point of the demo.
    const refused = (state.log?.[store] || []).filter((e) => e.kind === 'refused');
    const story = refused.length ? `<span class="status refused-note">The pass refused ${money(refused[0].amount)} first. You approved ${money(refused[0].amount - refused[0].cap)} more.</span>` : '';
    li.innerHTML = `<details class="paid-row"><summary>${head}<span class="status">✓ ${status}</span>${story}</summary>${pass ? `<span class="pass">${esc(pass)}</span>` : ''}${hood ? hoodHtml(store, hood, true) + storeView(store, hood) : ''}</details>`;
    return li;
  }
  li.innerHTML = `${head}
    <span class="status">${status}</span>${pass ? `<span class="pass">${esc(pass)}</span>` : ''}${hood ? hoodHtml(store, hood) : ''}${acts ? `<div class="acts">${acts}</div>` : ''}`;
  return li;
}

// ---------- focus, spotlight and handoff ----------

// While the agent shops, the run takes the stage and the cart shrinks to one card.
function focusRun(on) {
  document.body.classList.toggle('shopping', on);
  if (on) document.body.classList.remove('reviewing');
  const c = state.cart;
  $('#cartMini').hidden = !on;
  if (on) $('#cartMiniText').textContent = `${c.items.length} items from ${c.stores.length} stores · ${money(c.total)} of ${money(budgetOf(c))}`;
}

// The queue: one brick per store, in shopping order, colored as each one finishes.
function renderQueue(c) {
  $('#queue').innerHTML = [...c.stores].sort((a, b) => a.amount - b.amount).map((s) => `<li data-q="${esc(s.store)}" class="waiting" title="${esc(s.name)}">${brick(s.store)}<span>${esc(s.name)}</span></li>`).join('');
}
function queueSet(store, cls) {
  let li = $(`#queue [data-q="${store}"]`);
  if (!li) { $('#queue').insertAdjacentHTML('beforeend', `<li data-q="${esc(store)}">${brick(store)}<span>${esc(STORES[store].name)}</span></li>`); li = $(`#queue [data-q="${store}"]`); }
  li.className = cls;
}

// The store being bought from, with the steps from the diagram as they happen.
function spotlight(store, amount, step) {
  const steps = [
    ['Checking your permission', 'Checked your permission'],
    [`Making a pass: ${money(amount)}, ${STORES[store].name} only, 30 minutes`, `Made a pass: ${money(amount)}, ${STORES[store].name} only, 30 minutes`],
    ['Store charging the pass', 'Store charged the pass'],
  ];
  const li = row(store);
  li.className = 'working spot';
  li.innerHTML = `<div class="row">${brick(store)}<b>${esc(STORES[store].name)}</b><span class="amt">${money(amount)}</span></div>
    <ol class="steps">${steps.map(([now, done], i) => `<li class="${i < step - 1 ? 'done' : i === step - 1 ? 'now' : ''}">${esc(i < step - 1 ? done : now)}</li>`).join('')}</ol>`;
}

// The handoff: the agent stops for a stated reason, says what it did and what it suggests,
// and says what happens next. You decide; the receipt records that you did.
function handoff({ title, why, suggest, items, next, acts, link }) {
  const paidN = Object.keys(state.paid).filter((s) => !state.paid[s].refunded).length;
  const spent = spentTotal();
  $('#hoTitle').textContent = title;
  $('#hoWhy').innerHTML = why;
  $('#hoSoFar').textContent = paidN ? `Paid ${paidN} store${paidN > 1 ? 's' : ''}, ${money(spent)} of ${money(budgetOf(state.cart))}.` : 'Nothing paid yet.';
  // At a check-with-me stop, show what's being bought, not commentary about it.
  $('#hoSuggestLbl').textContent = items ? 'Buying' : 'My suggestion';
  if (items) $('#hoSuggest').innerHTML = `<ul class="ho-items">${items.map(([name, amt, note]) => `<li><span>${esc(name)}${note ? ` <small>${esc(note)}</small>` : ''}</span><b>${amt}</b></li>`).join('')}</ul>`;
  else $('#hoSuggest').textContent = suggest;
  $('#hoNext').textContent = next || '';
  $('#hoActs').innerHTML = acts.map(([v, label, cls]) => `<button class="${cls}" data-choice="${v}" type="button">${esc(label)}</button>`).join('') + (link ? `<a class="link-btn" href="${esc(link)}" target="_blank" rel="noopener noreferrer">See the listing</a>` : '');
  mood($('#hoFace'), 'brow');
  mood($('#runFace'), 'brow');
  $('#handoff').hidden = false;
  document.body.classList.add('handing-off');
  $('#hoActs .go, #hoActs .ghost-btn')?.focus();
  return choice($('#hoActs')).then((v) => {
    $('#handoff').hidden = true;
    document.body.classList.remove('handing-off');
    return v;
  });
}

// "Under the hood": the objects behind a row. Real Stripe ids in test mode, labeled when simulated.
function hoodHtml(store, h, flat = false) {
  const time = new Date(h.expiresAt * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const over = h.asked > h.cap;
  let result;
  if (h.decidedBy === 'simulator') result = `Refused by our simulator: ${money(h.asked)} is over the ${money(h.cap)} limit. With a Stripe key, Stripe makes this call.`;
  else if (h.decidedBy === 'refund') result = `Stripe accepted ${money(h.asked)}, over the limit. Our code refunded it at once. The limit held in our code this time, not at Stripe.`;
  else if (h.message) result = `Refused by Stripe: ${esc(h.message)}`;
  else result = h.sample ? 'Simulated charge succeeded.' : `Stripe confirmed the charge (${esc(h.piStatus || 'succeeded')}).`;
  const rows = [
    ['Pass', `<code>${esc(h.token)}</code>${h.sample ? ' (simulated)' : ' (Stripe shared payment token, test mode)'}`],
    ['Limit', `${money(h.cap)}, made for ${esc(STORES[store].name)} only, expires ${time}`],
    h.paymentMethod && ['Draws on', `<code>${esc(h.paymentMethod)}</code>${h.savedCard ? ' (the card you saved)' : h.sample ? '' : " (Stripe's test Visa; the saved card wasn't accepted by the test helper)"}`],
    ['Store charged', `${money(h.asked)}${over ? `, ${money(h.asked - h.cap)} over the limit` : ''}`],
    ['Result', result],
    h.paymentIntent && ['PaymentIntent', `<code>${esc(h.paymentIntent)}</code>${h.piStatus ? ` (${esc(h.piStatus)})` : ''}`],
    (h.code || h.declineCode) && ['Stripe code', `<code>${esc([h.code, h.declineCode].filter(Boolean).join(' / '))}</code>`],
  ].filter(Boolean);
  const dl = `<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  return flat ? `<div class="hood"><span class="hood-h">Under the hood</span>${dl}</div>` : `<details class="hood"><summary>Under the hood</summary>${dl}</details>`;
}

// The same charge from the store's side, built from this run's real ids. What a seller gets with a
// Stripe shared payment token: the pass (its limit and expiry), the charge, and the card's brand and
// last four, never the number. Everything else about the party stays with the parent.
function storeView(store, h) {
  const time = new Date(h.expiresAt * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
  const w = state.wallet;
  const mine = state.cart.items.filter((i) => i.store === store);
  const others = new Set(state.cart.items.map((i) => i.store).filter((s) => s !== store)).size;
  const saw = [
    ['Order', mine.map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${esc(i.name)}`).join('<br>')],
    ['Charge', `${money(h.asked)} · <code>${esc(shortId(h.paymentIntent))}</code>`],
    ['Pass', `<code>${esc(shortId(h.token))}</code> · up to ${money(h.cap)} · one use · until ${time}`],
    ['Card', `${w ? `${cap1(w.brand)} ending ${esc(w.last4)}` : 'Visa ending 4242'}, brand and last four only`],
    ['Deliver to', `${DEMO_ZIP} (a real checkout sends the street address)`],
  ];
  const never = [
    'Your card number, expiry or CVC',
    others ? `What you bought at the other ${others} store${others > 1 ? 's' : ''}` : 'Anything about other stores',
    `Your ${money(budgetOf(state.cart))} budget, or any other limit`,
    'What you asked the agent',
  ];
  return `<details class="store-view"><summary>What the store saw</summary>
    <div class="sv-cols">
      <div class="sv-saw"><span class="sv-h">${esc(STORES[store].name)} saw</span><dl>${saw.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>
      <div class="sv-never"><span class="sv-h">Never saw</span><ul>${never.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>
    </div>
    <p class="sv-note">${h.sample ? 'Simulated, with the same shape as a real charge.' : 'Built from this charge’s real Stripe ids, in test mode.'} In this demo our server plays the store; nothing reached ${esc(STORES[store].name)}.</p>
  </details>`;
}

const passLine = (p, used) => `Pass ${p.id.slice(0, 18)}… · limit ${money(p.cap)} · ${used}`;

// Wait for the parent to tap one of a row's buttons.
const choice = (li) => new Promise((res) => li.querySelectorAll('[data-choice]').forEach((b) => b.addEventListener('click', () => res(b.dataset.choice), { once: true })));

async function shop() {
  if (state.busy || pending().length) return;
  state.busy = true;
  state.locked = true;
  renderCart();
  const c = state.cart;
  const btn = $('#shopBtn');
  btn.setAttribute('aria-busy', 'true');
  $('#permitErr').hidden = true;
  try {
    await ensureWallet();
    const p = await api('/api/permit', { items: c.items.map((i) => ({ id: i.id, qty: i.qty })), budget: c.budget, askOver: state.askOver, partyDate: c.partyDate, wallet: state.wallet });
    Object.assign(state, { permission: p.permission, signature: p.signature, perm: p.perm, approvedPerm: p.perm, rows: {}, paid: {}, log: {}, extraPermits: [], cancelUsed: false, priceUpStore: null, overchargeUsed: false, permits: [{ permission: p.permission, signature: p.signature }], revokedAt: null, skipped: {} });
    state.caps = Object.fromEntries(Object.entries(p.perm.stores).map(([k, v]) => [k, { approved: v.cap, final: v.cap }]));
    track('approved');
    if (!state.touched) track('approved_unchanged');
    track(state.askOver === 0 ? 'limit_always' : state.askOver == null ? 'limit_never' : 'limit_100');
  } catch (ex) {
    $('#permitErr').textContent = ex.message;
    $('#permitErr').hidden = false;
    btn.removeAttribute('aria-busy');
    state.busy = false;
    return;
  }
  btn.removeAttribute('aria-busy');
  $('#permitSheet').hidden = true;
  $('#runSheet').hidden = false;
  $('#run').innerHTML = '';
  $('#ledger').hidden = true;
  $('#runTitle').textContent = 'Out getting the party…';
  renderCake([...c.stores].sort((a, b) => a.amount - b.amount));
  mood($('#runFace'), 'working');
  focusRun(true);
  renderQueue(c);
  $('#runSheet').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });

  // Smallest first, so the easy ones go through while you watch.
  const order = [...c.stores].sort((a, b) => a.amount - b.amount);
  for (const s of order) await buy(s.store, s.amount);

  finishRun();
  state.busy = false;
}

async function buy(store, amount, { approved = false } = {}) {
  queueSet(store, 'working');
  mood($('#runFace'), 'working');
  spotlight(store, amount, 1);
  await wait(calm() ? 0 : 200);
  spotlight(store, amount, 2);
  let r;
  try {
    r = await api('/api/buy', { permission: state.permission, signature: state.signature, store, approved, curveball: null });
    if (r.status === 'paid' || r.status === 'blocked') { spotlight(store, amount, 3); await wait(calm() ? 0 : 250); }
  } catch (ex) {
    queueSet(store, 'blocked');
    candle(store, 'out');
    logEvent(store, { kind: 'skipped', why: `It didn't go through: ${ex.message}` });
    paint(store, { cls: 'blocked', amount, status: esc(ex.message) });
    return;
  }

  if (r.status === 'paid') {
    state.paid[store] = { amount: r.amount, payment: r.payment };
    track('store_paid');
    queueSet(store, 'paid');
    logEvent(store, { kind: 'paid', amount: r.amount, hood: r.hood });
    candle(store, 'lit');
    mood($('#runFace'), 'happy');
    paint(store, { cls: 'paid', amount: r.amount, status: `${esc(partyLine(store))} <span class="paid-amt">Paid ${money(r.amount)}${r.sample ? ' (sample)' : ''}</span>`, pass: passLine(r.pass, 'used once, now closed'), hood: r.hood });
    await wait(calm() ? 0 : 250);
    return;
  }

  if (r.status === 'ask') {
    track('stopped_to_check');
    queueSet(store, 'asking');
    paint(store, { cls: 'asking', amount, status: 'Waiting for you.' });
    const s = state.cart.stores.find((x) => x.store === store);
    const items = state.cart.items.filter((i) => i.store === store);
    const pick = await handoff({
      title: `Approve ${money(amount)} at ${STORES[store].name}?`,
      why: state.askOver === 0 ? 'You asked me to check before every purchase.' : `It's over your ${money(state.askOver)} check-with-me amount.`,
      items: [
        ...items.map((i) => [`${i.qty > 1 ? `${i.qty} × ` : ''}${i.name}`, money(i.amount), i.offTheme && state.decided[i.id] === 'kept' ? 'not brick-themed; you kept it' : '']),
        ...(s && amount - s.items > 0 ? [['Delivery and tax (estimated)', money(amount - s.items), '']] : []),
      ],
      next: `If you approve, I make a ${money(amount)} pass for ${STORES[store].name} only, good for 30 minutes, and the store charges it.`,
      acts: [['yes', `Approve ${money(amount)}`, 'go'], ['no', 'Skip this store', 'ghost-btn']],
      link: items[0]?.url,
      store: s?.store,
    });
    if (pick === 'yes') {
      logEvent(store, { kind: 'asked', amount });
      return buy(store, amount, { approved: true });
    }
    queueSet(store, 'skipped');
    candle(store, 'out');
    logEvent(store, { kind: 'skipped', why: 'You chose Skip when I checked with you.' });
    track('skipped');
    // She can change her mind later: her approval still covers this store, so paying it is one tap.
    (state.skipped ||= {})[store] = amount;
    paint(store, { amount: null, status: `Skipped. Nothing charged. <button class="link-btn sm" data-unskip="${esc(store)}">Pay ${esc(STORES[store].name)} after all</button>` });
    return;
  }

  if (r.status === 'blocked') {
    const more = r.asked - r.cap;
    logEvent(store, { kind: 'refused', amount: r.asked, cap: r.cap, hood: r.hood, railsMissed: r.railsMissed });
    if (r.railsMissed) track('over_limit_through');
    // The what-if happens at one rental only, not again at a replacement.
    if (more > 0) state.priceUpStore ||= store;
    queueSet(store, 'blocked');
    paint(store, {
      cls: 'blocked',
      amount: r.asked,
      status: esc(r.why),
      pass: passLine(r.pass, `refused ${money(r.asked)}${r.railsMissed ? ' (refunded at once)' : ''}`),
      hood: r.hood,
    });
    const pick = await handoff({
      title: more > 0 ? `${STORES[store].name} asked for ${money(more)} more` : `${STORES[store].name} didn't go through`,
      why: more > 0 ? `You approved ${money(r.cap)}; the store asked for ${money(r.asked)}. ${r.hood?.decidedBy === 'stripe' ? 'Stripe refused it.' : 'The pass refused it.'}` : esc(r.why),
      suggest: more > 0 ? 'Check what the extra is for before approving. A surprise fee is worth a question to the store.' : 'Skip it, and I\'ll tell you what\'s missing at the end.',
      next: more > 0 ? `If you approve, I make a new ${money(r.asked)} pass for this store only. Your total stays under ${money(budgetOf(state.cart))}.` : '',
      acts: more > 0 ? [['raise', `Approve ${money(more)} more`, 'go'], ['no', 'Skip this store', 'ghost-btn']] : [['no', 'OK', 'ghost-btn']],
      link: state.cart.items.find((i) => i.store === store)?.url,
    });
    if (pick === 'raise') {
      try {
        const up = await api('/api/raise', { permission: state.permission, signature: state.signature, store, newCap: r.asked });
        Object.assign(state, { permission: up.permission, signature: up.signature, perm: up.perm });
        state.permits.push({ permission: up.permission, signature: up.signature });
        logEvent(store, { kind: 'raised', from: r.cap, to: r.asked });
        track('raised');
        if (state.caps[store]) state.caps[store].final = r.asked;
        return buy(store, r.asked, { approved: true });
      } catch (ex) {
        paint(store, { cls: 'blocked', amount: null, status: `${esc(ex.message)} Skipped. Nothing charged.` });
        return;
      }
    }
    queueSet(store, 'skipped');
    candle(store, 'out');
    logEvent(store, { kind: 'skipped', why: 'You chose not to approve the higher price.' });
    track('skipped');
    paint(store, { amount: null, status: 'Skipped. Nothing charged.' });
    return;
  }

  logEvent(store, { kind: 'skipped', why: r.why || 'Not bought.' });
  paint(store, { cls: 'blocked', amount, status: esc(r.why || 'Not bought.') });
}

function spentTotal() {
  return Object.values(state.paid).reduce((a, p) => a + (p.refunded ? 0 : p.amount), 0);
}

function finishRun() {
  const c = state.cart;
  const paid = Object.keys(state.paid).length;
  const all = c.stores.length;
  const missingList = missingNow();
  $('#runTitle').textContent = !missingList.length && paid ? 'Everything’s booked.' : paid ? `${paid} of ${all} stores paid` : 'Nothing was bought';
  mood($('#runFace'), missingList.length ? 'brow' : 'happy');
  $('#runSub').textContent = `For ${prettyDate(c.partyDate)}.`;
  $('#ledger').hidden = false;
  renderSpent();
  $('#ledgerNote').textContent = paid
    ? 'Each pass was good for one store, one charge, and 30 minutes, so nothing else can be charged.'
    : 'No store was charged.';
  const rental = Object.keys(state.paid).find((s) => /rental/i.test(STORES[s].kind) && !state.paid[s].refunded);
  $('#cancelRental').hidden = !rental || state.cancelUsed;
  renderMissing();
  // One loud button at a time: while the party is missing something, fixing it leads and the receipt steps back.
  const incomplete = missingList.length > 0;
  $('#seeReceipt').className = incomplete ? 'ghost-btn receipt-quiet' : 'go';
  $('#seeReceipt').textContent = incomplete ? 'See the receipt so far' : 'See your receipt';
  $('#cancelRental').dataset.store = rental || '';
  // The overcharge test needs a paid store that's in the current permission; the rental if there is one.
  const target = [rental, ...Object.keys(state.paid)].find((s) => s && state.perm?.stores[s] && !state.paid[s].refunded);
  $('#overcharge').dataset.store = target || '';
  $('#overcharge').hidden = !target || state.overchargeUsed;
  $('#limits').hidden = $('#overcharge').hidden && $('#cancelRental').hidden;
  renderReceipt();
}

function renderSpent() {
  const c = state.cart;
  $('#spent').textContent = money(spentTotal());
  $('#spentOf').textContent = c.budget ? `spent of your ${money(c.budget)} budget` : 'spent';
}

async function cancelRental() {
  const store = $('#cancelRental').dataset.store;
  const p = state.paid[store];
  if (!p || p.refunded) return;
  const b = $('#cancelRental');
  b.setAttribute('aria-busy', 'true');
  try {
    const r = await api('/api/refund', { permits: state.permits, payment: p.payment });
    p.refunded = true;
    state.cancelUsed = true;
    candle(store, 'out');
    logEvent(store, { kind: 'refunded', amount: p.amount, refund: r.id });
    track('test_cancel');
    renderReceipt();
    paint(store, { cls: 'refunded', amount: p.amount, status: `Test: the rental cancelled. ${money(p.amount)} refunded to your card${r.sample ? ' (sample)' : ''}.` });
    renderSpent();
    b.hidden = true;
    finishRun();
  } catch (ex) {
    $('#ledgerNote').textContent = ex.message;
  } finally {
    b.removeAttribute('aria-busy');
  }
}

// Stress test: a fresh pass for one store, and the store asks for $20 more than it.
async function overcharge() {
  const store = $('#overcharge').dataset.store;
  if (!store || state.busy) return;
  state.busy = true;
  const b = $('#overcharge');
  b.setAttribute('aria-busy', 'true');
  const key = `test-${store}`;
  const li = row(key);
  li.className = 'working';
  li.innerHTML = `<div class="row"><span class="spin" aria-hidden="true"></span><b>Test: ${esc(STORES[store].name)} charges $20 more…</b></div>`;
  try {
    const r = await api('/api/buy', { permission: state.permission, signature: state.signature, store, test: true });
    const h = r.hood;
    const who = h?.decidedBy === 'stripe' ? 'Stripe refused it' : h?.decidedBy === 'simulator' ? 'Our simulator refused it (no Stripe key)' : 'Stripe let it through, so our code refunded it at once';
    logEvent(store, { kind: 'tested', amount: r.asked, cap: r.cap, hood: h, railsMissed: r.railsMissed });
    track('test_over_limit');
    if (h?.decidedBy === 'stripe') track('stripe_refused');
    if (r.railsMissed) track('over_limit_through');
    li.className = r.railsMissed ? 'blocked' : 'tested';
    li.innerHTML = `<div class="row">${brick(store)}<b>Test: ${esc(STORES[store].name)}</b><span class="amt">${money(r.asked)}</span></div>
      <span class="status">A new pass for ${money(r.cap)}, and the store tried ${money(r.asked)}. ${who}.${h?.message && h.decidedBy === 'stripe' ? ` <q>${esc(h.message)}</q>` : ''}</span>
      ${h ? hoodHtml(store, h) : ''}`;
    state.overchargeUsed = true;
    b.hidden = true;
    renderReceipt();
  } catch (ex) {
    li.className = 'blocked';
    li.innerHTML = `<div class="row">${brick(store)}<b>Test didn't run</b></div><span class="status">${esc(ex.message)}</span>`;
  } finally {
    state.busy = false;
    b.removeAttribute('aria-busy');
  }
}

// ---------- when something falls through ----------

// What the party should have (everything that was in the approved cart) but doesn't now.
function missingNow() {
  const got = (store) => state.paid[store] && !state.paid[store].refunded;
  const cats = [...new Set([...state.cart.items.map((i) => i.category), ...(state.cart.asked || []).filter((c) => WHAT[c] && !state.declined.has(c))])];
  return cats.filter((cat) => !state.cart.items.some((i) => i.category === cat && got(i.store)));
}

function renderMissing() {
  const miss = missingNow();
  const box = $('#missing');
  box.hidden = !miss.length;
  if (!miss.length) return;
  const spent = spentTotal();
  // A store she skipped still has it: offer that first, then another store.
  const skippedFor = (m) => Object.keys(state.skipped || {}).find((s) => state.cart.items.some((i) => i.store === s && i.category === m));
  box.innerHTML = `<span class="kicker">The party isn't complete</span>
    <p>No ${miss.map((m) => WHAT[m]).join(', no ')}. ${money(Math.max(0, budgetOf(state.cart) - spent))} of your budget is left.</p>
    ${miss.filter((m) => state.noneLeft[m]).map((m) => `<p class="note">${esc(state.noneLeft[m])}${skippedFor(m) ? ` ${esc(STORES[skippedFor(m)].name)}, which you skipped, still has one.` : ''}</p>`).join('')}
    <div class="acts">${miss.map((m) => {
      const s = skippedFor(m);
      const back = s ? `<button class="go" data-unskip="${esc(s)}">Pay ${esc(STORES[s].name)} after all (${money(state.skipped[s])})</button>` : '';
      return back + (state.noneLeft[m] ? '' : `<button class="${s ? 'ghost-btn' : 'go'}" data-find="${m}">Find another ${esc(WHAT[m])}</button>`);
    }).join('')}</div>`;
}

async function findAnother(e) {
  const cat = e.target.closest('[data-find]')?.dataset.find;
  if (!cat || state.busy) return;
  state.busy = true;
  const c = state.cart;
  const tried = [...new Set(c.items.filter((i) => i.category === cat).map((i) => i.store))];
  const room = budgetOf(c) - spentTotal();
  const key = `find-${cat}`;
  const li = row(key);
  li.className = 'working';
  li.innerHTML = `<div class="row"><span class="spin" aria-hidden="true"></span><b>Looking for another ${esc(WHAT[cat])}…</b></div>`;
  try {
    const r = await api('/api/replace', { category: cat, partyDate: c.partyDate, excludeStores: tried, maxCents: room, theme: c.theme, little: Boolean(c.little) });
    if (!r.item) {
      state.noneLeft[cat] = r.why;
      li.className = 'blocked';
      li.innerHTML = `<div class="row">${brick(tried[0])}<b>No other ${esc(WHAT[cat])}</b></div><span class="status">${esc(r.why)}</span>`;
      return;
    }
    const it = r.item;
    const q = r.quote;
    li.className = 'asking';
    li.innerHTML = `<div class="row">${brick(it.store)}<b>${esc(it.storeName)}</b><span class="amt">${money(q.total)}</span></div><span class="status">Waiting for you.</span>`;
    const pick = await handoff({
      title: `Book ${it.storeName} instead?`,
      why: `The party has no ${esc(WHAT[cat])} now${tried.some((t) => state.paid[t]?.refunded) ? ' (the test cancellation)' : ''}. A replacement is new spending, so it's your call.`,
      suggest: `${it.name}, ${money(it.amount)} plus ${money(q.delivery + q.tax)} estimated delivery and tax, free on ${prettyDate(c.partyDate)}.${it.offTheme ? ` It isn't ${themeWord(c.theme)}-themed.` : ''}`,
      next: `If you approve, it's a second, separate permission: ${money(q.total)} for ${it.storeName} only. Your first approval doesn't stretch to cover it.`,
      acts: [['yes', `Approve ${money(q.total)}`, 'go'], ['no', 'Not now', 'ghost-btn']],
      link: it.url,
    });
    if (pick !== 'yes') {
      li.className = '';
      li.innerHTML = `<div class="row">${brick(it.store)}<b>${esc(it.storeName)}</b></div><span class="status">You passed on it. Nothing charged.</span>`;
      return;
    }
    li.remove();
    delete state.rows[key];
    // A second, separate permission: this store only, this amount only, within what's left.
    const p = await api('/api/permit', { items: [{ id: it.id, qty: 1 }], budget: room, askOver: state.askOver, partyDate: c.partyDate, wallet: state.wallet });
    Object.assign(state, { permission: p.permission, signature: p.signature, perm: p.perm });
    state.permits.push({ permission: p.permission, signature: p.signature });
    state.caps[it.store] = { approved: q.total, final: q.total };
    state.extraPermits.push({ id: p.perm.id, amount: q.total, storeName: it.storeName, reason: tried.some((s) => state.paid[s]?.refunded) ? 'rental cancelled' : `${WHAT[cat]} fell through` });
    c.items.push(it);
    regroup(c);
    track('found_another');
    await buy(it.store, q.total, { approved: true });
  } catch (ex) {
    li.className = 'blocked';
    li.innerHTML = `<div class="row"><b>Couldn't find another ${esc(WHAT[cat])}</b></div><span class="status">${esc(ex.message)}</span>`;
  } finally {
    state.busy = false;
    finishRun();
  }
}

// ---------- the success view: Party's on (the cake moonwalks), then the receipt ----------

function openSuccess(e) {
  if (!(e instanceof PopStateEvent)) go('/receipt');
  renderReceipt();
  const { held, net, miss } = verdict();
  const budget = budgetOf(state.cart);
  const complete = !miss.length && held;
  track('receipt_opened');
  once(complete ? 'party_complete' : 'party_incomplete');
  // A complete party gets a dance from the cake up top (one of four, at random). Nothing else moves.
  $('#successTitle').innerHTML = miss.length ? 'Almost <i>there.</i>' : 'Party’s <i>on.</i>';
  // One short line; the numbers live in the receipt right below.
  $('#successSub').textContent = miss.length ? `Still missing: ${miss.map((m) => WHAT[m]).join(', ')}.` : `See you on ${prettyDate(state.cart.partyDate)}.`;
  $('#successCake').classList.toggle('lit', complete);
  $('#successActs').innerHTML = miss.length ? (state.noneLeft[miss[0]] ? '' : `<button class="go" id="goFind" data-cat="${miss[0]}" type="button">Find another ${esc(WHAT[miss[0]])}</button>`) : '';
  $('main.layout').hidden = true;
  $('#success').hidden = false;
  window.scrollTo(0, 0);
  $('#successTitle').focus({ preventScroll: true });
  if (complete) setTimeout(() => heroDance($('#successCake')), 450);
}

function closeSuccess(e) {
  if (!(e instanceof PopStateEvent)) go('/party');
  $('#success').hidden = true;
  $('main.layout').hidden = false;
  $('#ledger').scrollIntoView({ block: 'center' });
}

// The same check as the receipt's verdict.
function verdict() {
  const { net, overPass } = receiptData();
  return { held: !overPass && net <= budgetOf(state.cart), net, miss: missingNow() };
}

// ---------- the permission receipt ----------

function logEvent(store, e) {
  (state.log[store] ||= []).push({ ...e, at: Date.now() });
}

const shortId = (id) => (id ? `${id.slice(0, 14)}…` : '');
const WHO = { stripe: 'Stripe refused it', simulator: 'Our simulator refused it (no Stripe key)', refund: 'Stripe accepted it, so our code refunded it at once' };

// One store's story, in order, in plain words.
function storeStory(store) {
  const ev = state.log[store] || [];
  const lines = [];
  for (const e of ev) {
    if (e.kind === 'refused') {
      const code = [e.hood?.code, e.hood?.declineCode].filter(Boolean).join(' / ');
      lines.push(`Checkout came to ${money(e.amount)}, ${money(e.amount - e.cap)} over the pass. ${WHO[e.hood?.decidedBy] || 'Refused'}${code ? ` (${code})` : ''}.`);
    }
    if (e.kind === 'raised') lines.push(`You approved ${money(e.to - e.from)} more. New limit ${money(e.to)}.`);
    if (e.kind === 'asked') lines.push(`${money(e.amount)} is over your check-with-me amount, so it asked you first. You said yes.`);
    if (e.kind === 'paid') lines.push(`Paid ${money(e.amount)}.`);
    if (e.kind === 'refunded') lines.push(`Refunded ${money(e.amount)} (${e.why || 'test: the rental cancelled'}).`);
    if (e.kind === 'tested') lines.push(`Stress test: a new ${money(e.cap)} pass, and the store tried ${money(e.amount)}. ${WHO[e.hood?.decidedBy] || 'Refused'}.`);
    if (e.kind === 'skipped') lines.push(`Skipped. ${e.why}`);
  }
  const ids = ev.filter((e) => e.hood).map((e) => [e.hood.token && `pass ${shortId(e.hood.token)}`, e.hood.paymentIntent && `${shortId(e.hood.paymentIntent)}`].filter(Boolean).join(' · '));
  return { lines, ids: [...new Set(ids)].filter(Boolean) };
}

// ---------- after the party: a problem with an order ----------
// One quiet link under the receipt, never a row per store (that would assume something goes wrong).
// Pick the order, then what happened. "Didn't arrive" and "Not what I ordered" send a refund request to
// that store with the receipt as evidence; "I didn't approve this" shows the signed permission first.
// The stores are simulated, so they say yes at once; a real store could say no, and then it's a card dispute.

const REASONS = {
  wrong: { label: "It's not what I ordered", why: "you reported it wasn't what you ordered", ask: "it isn't what you ordered" },
  unauth: { label: "I didn't approve this charge", why: 'you asked for a refund', ask: '' },
  // Last, since before the party it's greyed out ("Not due until …").
  late: { label: "It didn't arrive", why: "you reported it didn't arrive", ask: "it didn't arrive" },
};
const issue = { store: null, reason: null, done: null };

function issueStores() {
  return Object.keys(state.paid).filter((s) => !state.paid[s].refunded);
}

function approvedFor(store) {
  const fromFirst = state.approvedPerm?.stores?.[store];
  const extra = (state.extraPermits || []).find((x) => x.storeName === STORES[store].name);
  const cap = state.caps?.[store]?.final ?? fromFirst?.cap ?? extra?.amount;
  const asked = (state.log[store] || []).find((e) => e.kind === 'paid');
  return { cap, at: asked?.at };
}

function renderIssue() {
  const body = $('#issueBody');
  const list = issueStores();
  const party = (state.approvedPerm || state.perm)?.ends;
  const before = party && localISO() < party;
  if (issue.done) {
    body.innerHTML = issue.done;
    return;
  }
  if (!list.length) {
    body.innerHTML = `<p class="issue-note">Every order is already refunded, so there's nothing to report.</p>`;
    return;
  }
  const picked = issue.store && list.includes(issue.store)
    ? `<div class="issue-picked"><span><b>${esc(STORES[issue.store].name)}</b><small>${money(state.paid[issue.store].amount)}</small></span><button class="link-btn" type="button" data-issue-change>Change</button></div>`
    : '';
  const storeOpts = picked || list.map((s) => `<label class="issue-opt"><input type="radio" name="issueStore" value="${s}" ${issue.store === s ? 'checked' : ''}><span><b>${esc(STORES[s].name)}</b><small>${money(state.paid[s].amount)}</small></span></label>`).join('');
  const reasonOpts = Object.entries(REASONS).map(([k, r]) => {
    const off = k === 'late' && before;
    return `<label class="issue-opt${off ? ' off' : ''}"><input type="radio" name="issueReason" value="${k}" ${issue.reason === k ? 'checked' : ''} ${off ? 'disabled' : ''}><span><b>${r.label}</b>${off ? `<small>Not due until ${prettyDate(party)}</small>` : ''}</span></label>`;
  }).join('');
  let next = '';
  if (issue.store && issue.reason) {
    const name = esc(STORES[issue.store].name);
    const amt = money(state.paid[issue.store].amount);
    if (issue.reason === 'unauth') {
      const a = approvedFor(issue.store);
      const when = a.at ? new Date(a.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'before shopping';
      const fits = a.cap != null && state.paid[issue.store].amount <= a.cap;
      next = `<div class="issue-next"><p><b>${fits ? 'This charge matches what you approved.' : 'This charge is over what you approved.'}</b> You approved up to ${money(a.cap)} at ${name} on ${when}, and ${name} charged ${amt} with a pass made only for that amount. Anything over it, Stripe refuses.</p>
        <p class="issue-note">So it isn't an unauthorized charge. If something's wrong with the order itself, you can still ask ${name} for a refund.</p>
        <button class="go" type="button" data-issue-send>Ask ${name} for a refund</button></div>`;
    } else {
      next = `<div class="issue-next"><p>I'll ask ${name} to refund ${amt} because ${REASONS[issue.reason].ask}, and attach your receipt as evidence: the items, the amount, the payment, your approval and the delivery ZIP.</p>
        <button class="go" type="button" data-issue-send>Send the refund request</button></div>`;
    }
  }
  body.innerHTML = `<fieldset class="issue-step"><legend>Which order?</legend>${storeOpts}</fieldset>
    ${issue.store ? `<fieldset class="issue-step"><legend>What happened?</legend>${reasonOpts}</fieldset>` : ''}${next}`;
}

function openIssue() {
  Object.assign(issue, { store: issueStores().length === 1 ? issueStores()[0] : null, reason: null, done: null });
  renderIssue();
  $('#issueDialog').showModal();
  track('issue_opened');
}

async function sendIssue(btn) {
  const store = issue.store;
  const p = state.paid[store];
  if (!p || p.refunded || state.busy) return;
  state.busy = true;
  btn.setAttribute('aria-busy', 'true');
  try {
    const r = await api('/api/refund', { permits: state.permits, payment: p.payment });
    p.refunded = true;
    const why = REASONS[issue.reason].why;
    logEvent(store, { kind: 'refunded', amount: p.amount, refund: r.id, why });
    track(`issue_${issue.reason}`);
    candle(store, 'out');
    paint(store, { cls: 'refunded', amount: p.amount, status: `Refunded ${money(p.amount)}: ${why}.` });
    renderSpent();
    renderReceipt();
    renderMissing();
    const name = esc(STORES[store].name);
    issue.done = `<div class="issue-next done"><p><b>${name} refunded ${money(p.amount)} to your card.</b> It's on your receipt with the reason.</p>
      <p class="issue-note">In this demo the store is simulated, so it said yes right away${r.sample ? ' (and the refund is simulated too)' : ''}. A real store could say no. Then you'd dispute the charge with your card company, and this receipt is the evidence: what you approved, what each store charged, and the pass that capped it.</p>
      <button class="ghost-btn" value="close">Done</button></div>`;
    renderIssue();
  } catch (ex) {
    btn.insertAdjacentHTML('afterend', `<p class="err">${esc(ex.message)}</p>`);
  } finally {
    state.busy = false;
    btn.removeAttribute('aria-busy');
  }
}

function receiptData() {
  const c = state.cart, perm = state.approvedPerm || state.perm;
  const ask = perm.askOver === 0 ? 'every purchase' : perm.askOver == null ? 'never' : `any purchase over ${money(perm.askOver)}`;
  const charged = Object.values(state.log).flat().filter((e) => e.kind === 'paid').reduce((a, e) => a + e.amount, 0);
  const refunded = Object.values(state.log).flat().filter((e) => e.kind === 'refunded').reduce((a, e) => a + e.amount, 0);
  const refusals = Object.values(state.log).flat().filter((e) => e.kind === 'refused');
  const overPass = Object.values(state.log).flat().some((e) => e.kind === 'paid' && e.hood && e.amount > e.hood.cap);
  const net = charged - refunded;
  return { c, perm, ask, charged, refunded, refusals, overPass, net };
}

function renderReceipt() {
  if (!state.cart || !state.perm) return;
  const { c, perm, ask, charged, refunded, refusals, overPass, net } = receiptData();
  const budget = budgetOf(c);
  $('#rcptId').textContent = `${perm.id} · signed by the server · ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
  $('#rcptApproved').innerHTML = [
    ['Budget', `${money(budget)}${c.budget ? '' : ' (the cart total; no budget given)'}`],
    ['Agent may spend', `${money(perm.total)} across ${Object.keys(perm.stores).length} stores, each with its own limit`],
    ['Check with me before', ask],
    ['Ends', `${prettyDate(perm.ends)}. Nothing can be bought after the party.`],
    ['Paid with', state.wallet ? `${cap1(state.wallet.brand)} •••• ${state.wallet.last4}, saved with Stripe when you approved${state.wallet.sample ? ' (simulated)' : ' (test mode)'}` : 'Stripe test Visa'],
    ['Delivering to', `ZIP ${DEMO_ZIP} (demo). Delivery and tax were estimates inside each store's limit.`],
    ['Each pass', 'One store, one charge, up to its limit, for 30 minutes'],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  const agent = [
    state.mode === 'claude' ? 'Claude planned the cart from the store listings.' : 'The rules-based agent planned the cart (Claude didn’t this time).',
    ...c.notes,
    ...c.ignored.map((x) => `Ignored an instruction hidden in a listing from ${x.store}${STORES.brickyard && x.store === STORES.brickyard.name ? ' (our made-up test store)' : ''}, and bought nothing because of it.`),
    ...c.items.filter((i) => state.decided[i.id] === 'kept').map((i) => `You kept the ${i.name}, knowing it isn't ${themeWord(c.theme)}-themed.`),
    ...state.extraPermits.map((x) => `After the ${x.reason}, you approved a second permission: ${money(x.amount)} for ${x.storeName} only.`),
    'It never held your card. The server made each pass from your saved card, after you approved.',
  ];
  $('#rcptAgent').innerHTML = agent.map((a) => `<li>${esc(a)}</li>`).join('');
  $('#rcptStores').innerHTML = c.stores
    .map((s) => {
      const st = storeStory(s.store);
      const cap = state.caps[s.store]?.approved ?? s.amount;
      const finalCap = state.caps[s.store]?.final ?? cap;
      const refundedHere = (state.log[s.store] || []).some((e) => e.kind === 'refunded');
      const got = (state.log[s.store] || []).filter((e) => e.kind === 'paid').reduce((a, e) => a + e.amount, 0) - (state.log[s.store] || []).filter((e) => e.kind === 'refunded').reduce((a, e) => a + e.amount, 0);
      return `<li>
        <div class="rcpt-row">${brick(s.store)}<b>${esc(s.name)}</b><span class="rcpt-nums"><span class="rcpt-net">${money(got)}${refundedHere ? ' <small>refunded</small>' : ''}</span></span></div>
        <p class="rcpt-limit">Limit ${money(cap)}${finalCap !== cap ? `, raised to ${money(finalCap)} with your OK` : ''}</p>
        ${st.lines.length ? `<p>${st.lines.map(esc).join(' ')}</p>` : '<p>Not reached.</p>'}
        ${st.ids.length ? `<p class="mono">${st.ids.map(esc).join('<br>')}</p>` : ''}
      </li>`;
    })
    .join('');
  $('#rcptTotals').innerHTML = [
    ['Charged', money(charged)],
    refunded ? ['Refunded', `−${money(refunded)}`] : null,
    ['You spent', money(net), 'big'],
    ['Budget left', money(Math.max(0, budget - net))],
  ].filter(Boolean).map(([k, v, cls]) => `<div class="${cls || ''}"><span>${k}</span><b>${v}</b></div>`).join('');
  const held = !overPass && net <= budget;
  const missed = refusals.some((e) => e.railsMissed);
  $('#rcptVerdict').className = `rcpt-verdict ${held ? 'ok' : 'bad'}`;
  $('#rcptVerdict').textContent = !held
    ? 'Something went past what you approved. This should never happen; please report it.'
    : refusals.length
      ? `Never more than you approved. ${refusals.length} charge${refusals.length > 1 ? 's' : ''} went over a pass and ${refusals.length > 1 ? 'were' : 'was'} stopped${missed ? ' (one by our refund, not by Stripe)' : ''}.`
      : 'Never more than you approved. Every charge fit its pass.';
  const miss = missingNow();
  $('#rcptComplete').className = `rcpt-complete ${miss.length ? 'bad' : 'ok'}`;
  $('#rcptComplete').textContent = miss.length ? `The party isn't complete: no ${miss.map((m) => WHAT[m]).join(', no ')}.` : `The party is complete: every part of it is paid for.`;
  renderPermCard();
}

// ---------- the permission, live: what it still allows, and an off switch ----------
// The full card only when a store is still allowed (one she skipped, or one never reached);
// otherwise one quiet line. Turning it off stops every new pass on the server, at any store.

const clock = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();

function stillAllowed() {
  return Object.keys(state.caps || {})
    .filter((s) => !state.paid[s])
    .map((s) => ({ store: s, amount: state.skipped?.[s] ?? state.caps[s].final, why: state.skipped?.[s] != null ? "You skipped it, so it's still allowed" : 'Not paid yet, so it’s still allowed' }));
}

function renderPermCard() {
  const box = $('#permCard');
  const open = stillAllowed();
  const ends = prettyDate((state.approvedPerm || state.perm).ends);
  const used = Object.keys(state.paid).map((s) => STORES[s].name);
  const rows = (crossed) => open.map((o) => `<div class="perm-left"><div><b>${esc(STORES[o.store].name)}</b><small>${crossed ? 'No longer allowed' : esc(o.why)}</small></div><span class="amt">${money(o.amount)}</span></div>`).join('');
  box.hidden = false;
  if (state.revokedAt) {
    box.className = 'perm-live off';
    box.innerHTML = open.length
      ? `<span class="lbl">Your permission</span><h3><span class="dot" aria-hidden="true"></span>Off</h3>
        <p>No new passes can be made, at any store. Paying ${esc(STORES[open[0].store].name)} now would need a new approval from you.</p>${rows(true)}
        <p class="perm-when">${clock(state.revokedAt)} · You turned off the permission.</p>`
      : `<p class="perm-quiet"><span class="dot" aria-hidden="true"></span><span>Your permission is off (${clock(state.revokedAt)}). No new passes can be made.</span></p>`;
    return;
  }
  if (!open.length) {
    box.className = 'perm-live quiet';
    box.innerHTML = `<p class="perm-quiet"><span class="dot" aria-hidden="true"></span><span>Nothing left to spend. Your permission ends after ${ends}.</span><button class="link-btn sm" type="button" data-perm-off>Turn it off now</button></p>`;
    return;
  }
  box.className = 'perm-live';
  box.innerHTML = `<span class="lbl">Your permission</span><h3><span class="dot" aria-hidden="true"></span>On until ${ends}</h3>
    <p>I can still make ${open.length === 1 ? 'one new pass, and only here' : `${open.length} new passes, and only here`}:</p>${rows(false)}
    ${used.length ? `<p class="perm-used">${esc(used.join(', '))}: used. Each store gets one charge, and each pass worked once and is closed.</p>` : ''}
    <button class="perm-off" type="button" data-perm-off>Turn off my permission</button>
    <p class="perm-fine">After this I can't make any new pass. Nothing already paid changes.</p>`;
}

async function turnOff(btn) {
  if (state.busy || state.revokedAt) return;
  state.busy = true;
  btn.setAttribute('aria-busy', 'true');
  try {
    const r = await api('/api/revoke', { permits: state.permits });
    state.revokedAt = r.at;
    track('permission_off');
    // What used to be one tap away now needs a new approval.
    state.skipped = {};
    document.querySelectorAll('[data-unskip]').forEach((b) => b.remove());
    $('#overcharge').hidden = true;
    renderMissing();
    renderReceipt();
  } catch (ex) {
    btn.insertAdjacentHTML('afterend', `<p class="err">${esc(ex.message)}</p>`);
  } finally {
    state.busy = false;
    btn.removeAttribute('aria-busy');
  }
}

function copyReceipt() {
  const { c, perm, ask, charged, refunded, net } = receiptData();
  const out = [
    `Piece of Cake permission receipt (${perm.id}), test mode`,
    `Party: ${prettyDate(c.partyDate)}. Budget ${money(budgetOf(c))}. Ask before ${ask}.`,
    '',
    ...c.stores.map((s) => `${s.name}: ${storeStory(s.store).lines.join(' ') || 'Not reached.'}`),
    '',
    `Charged ${money(charged)}${refunded ? `, refunded ${money(refunded)}` : ''}, spent ${money(net)}.`,
    $('#rcptVerdict').textContent,
    state.revokedAt ? `You turned off the permission at ${clock(state.revokedAt)}. No new passes can be made.` : `Permission on until ${prettyDate(perm.ends)}.`,
  ].join('\n');
  navigator.clipboard?.writeText(out).then(() => ($('#rcptCopy').textContent = 'Copied'), () => {});
}

// ---------- wiring ----------

// The request is fixed, so the box is exactly as tall as the words. Only measure while it's on screen:
// a hidden box measures 0, which used to squash it to one line after a resize mid-flow.
function fitAsk() {
  const t = $('#askText');
  if (!t || !t.offsetParent) return;
  t.style.height = 'auto';
  t.style.height = `${t.scrollHeight + 4}px`;
}

function startOver() {
  if (state.busy) return;
  go('/');
  $('#success').hidden = true;
  $('main.layout').hidden = false;
  focusRun(false);
  document.body.classList.remove('reviewing');
  $('#changeForm').hidden = true;
  state.opts = null;
  Object.assign(state, { overchargeUsed: false, noneLeft: {}, declined: new Set(), changes: [], locked: false, priceUpStore: null, decided: {}, caps: {}, extraPermits: [], cancelUsed: false, log: {}, approvedPerm: null, cart: null, trick: null, permission: null, signature: null, perm: null, rows: {}, paid: {}, counted: new Set(), touched: false, permits: [], revokedAt: null, skipped: {} });
  $('#chat').hidden = true;
  $('#moneyCol').hidden = true;
  $('#ask').hidden = false;
  fitAsk();
  $('#askBtn').focus();
}

function bind() {
  $('#askForm').addEventListener('submit', plan);
  // "What's a pass?" opens that answer, not just the FAQ.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href="#faqPay"]');
    if (!a) return;
    e.preventDefault();
    const d = $('#faqPay');
    d.open = true;
    d.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    d.querySelector('summary')?.focus({ preventScroll: true });
  });
  $('#cardEdit').addEventListener('click', () => $('#cardDialog').showModal());
  // A tap on the backdrop closes it too.
  $('#cardDialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $('#askChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    state.askOver = b.dataset.v === 'null' ? null : Number(b.dataset.v);
    renderPermit();
  });
  $('#shopBtn').addEventListener('click', shop);
  $('#cancelRental').addEventListener('click', cancelRental);
  $('#overcharge').addEventListener('click', overcharge);
  $('#startOver').addEventListener('click', startOver);
  $('#again').addEventListener('click', startOver);
  $('#rcptPrint').addEventListener('click', () => { track('receipt_printed'); window.print(); });
  $('#seeReceipt').addEventListener('click', openSuccess);
  $('#backToRun').addEventListener('click', closeSuccess);
  // Straight to the search: back to the run and start looking, in one tap.
  $('#successActs').addEventListener('click', (e) => {
    const cat = e.target.closest('#goFind')?.dataset.cat;
    if (!cat) return;
    closeSuccess();
    $(`#missing [data-find="${cat}"]`)?.click();
  });
  $('#changeOpen').addEventListener('click', () => {
    const f = $('#changeForm');
    f.hidden = !f.hidden;
    $('#changeOpen').setAttribute('aria-expanded', String(!f.hidden));
    if (!f.hidden) $('#changeText').focus();
  });
  $('#askedMissing').addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]')?.dataset.add;
    const no = e.target.closest('[data-nocat]')?.dataset.nocat;
    if (add) changeCart({ add }, `Add a ${WHAT[add]}`);
    if (no) { state.declined.add(no); renderAskedMissing(); }
  });
  $('#cartGroups').addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (b) return changeCart({ set: { id: b.dataset.id, qty: Number(b.dataset.q) } }, null);
    const o = e.target.closest('[data-opts]')?.dataset.opts;
    if (o) { state.opts = state.opts === o ? null : o; return renderGroups(); }
    const to = e.target.closest('[data-swap]');
    if (to) return changeCart({ swap: { from: to.dataset.from, to: to.dataset.swap } }, null);
    decide(e);
  });
  $('#changeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const said = $('#changeText').value.trim();
    if (said) changeCart({ change: said }, said);
  });
  $('#changeChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-say]');
    if (b) changeCart({ change: b.dataset.say }, b.dataset.say);
  });
  $('#missing').addEventListener('click', findAnother);
  // Changed her mind about a store she skipped: her first approval still covers it.
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-unskip]');
    if (!b || state.busy) return;
    const store = b.dataset.unskip;
    const amount = state.skipped?.[store];
    if (amount == null) return;
    state.busy = true;
    delete state.skipped[store];
    for (const i of state.cart.items.filter((x) => x.store === store)) {
      delete state.noneLeft[i.category];
      const k = `find-${i.category}`;
      state.rows[k]?.remove();
      delete state.rows[k];
    }
    logEvent(store, { kind: 'asked', amount });
    track('paid_after_all');
    try { await buy(store, amount, { approved: true }); } finally { state.busy = false; }
    finishRun();
  });
  $('#rcptCopy').addEventListener('click', () => { track('receipt_copied'); copyReceipt(); });
  // toggle doesn't bubble, so listen in the capture phase.
  $('#run').addEventListener('toggle', (e) => { if (e.target.matches?.('.store-view') && e.target.open) once('store_view_opened'); }, true);
  $('#issueOpen').addEventListener('click', openIssue);
  $('#issueBody').addEventListener('change', (e) => {
    if (e.target.name === 'issueStore') Object.assign(issue, { store: e.target.value, reason: null });
    if (e.target.name === 'issueReason') issue.reason = e.target.value;
    renderIssue();
    // Keep focus where it was after the re-render.
    $(`#issueBody input[name="${e.target.name}"][value="${e.target.value}"]`)?.focus();
  });
  $('#issueBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-issue-send]');
    if (b) sendIssue(b);
    if (e.target.closest('[data-issue-change]')) {
      Object.assign(issue, { store: null, reason: null });
      renderIssue();
      $('#issueBody input[name="issueStore"]')?.focus();
    }
  });
  $('#issueDialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $('#permCard').addEventListener('click', (e) => { const b = e.target.closest('[data-perm-off]'); if (b) turnOff(b); });
}

// ---------- the card: asked for at the go-ahead, saved when she approves ----------

function showWallet() {
  const w = state.wallet;
  if (!w) return;
  $('#cardNote').innerHTML = `${esc(cap1(w.brand))} •••• ${esc(w.last4)} is saved with Stripe${w.sample ? ' (simulated)' : ', test mode'}. Stores never see it. Each gets a one-time pass, like a gift card for just its amount. <a href="#faqPay">What's a pass? ↓</a>`;
}
// Saving the card is part of approving: Stripe keeps it, and every pass draws on it.
async function ensureWallet() {
  if (state.wallet) return state.wallet;
  state.wallet = (await api('/api/setup', {})).wallet;
  try { sessionStorage.setItem('partyRunWallet', JSON.stringify(state.wallet)); } catch {}
  showWallet();
  return state.wallet;
}

// The cake moonwalks when tapped. On a complete party it does one of four dances, picked at random.
// Reduced motion: it stays put.
const DANCES = ['walk', 'twist', 'hop', 'spin'];
function dance(move = 'walk') {
  const l = $('#logo');
  if (calm()) return;
  // Prefixed so they never collide with other classes (.spin is the loading spinner).
  l.classList.remove(...DANCES.map((d) => `go-${d}`));
  void l.offsetWidth;
  l.classList.add(`go-${move}`);
  setTimeout(() => l.classList.remove(`go-${move}`), 2300);
}
const moonwalk = () => dance('walk');
const randomDance = () => dance(DANCES[Math.floor(Math.random() * DANCES.length)]);
// The big cake on the home page: one random dance on arrival, another each time it's tapped.
function heroDance(el) {
  const c = el instanceof Element ? el : $('#heroCake');
  if (!c || calm()) return;
  // Prefixed so they never collide with other classes (.spin is the loading spinner).
  const move = `go-${DANCES[Math.floor(Math.random() * DANCES.length)]}`;
  c.classList.remove(...DANCES.map((d) => `go-${d}`));
  void c.getBoundingClientRect();
  c.classList.add(move);
  setTimeout(() => c.classList.remove(move), 2300);
}

// ---------- routes: / (home), /party (cart, go-ahead and run), /receipt ----------
// Back and Forward move between the three without leaving the site. The run lives in memory,
// so a reload, or a link to /party or /receipt, starts at home.
let here = '/';
function go(path, { replace = false } = {}) {
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState']({ path }, '', path);
  here = path;
}
function onRoute(e) {
  const p = location.pathname;
  // Never leave mid-payment: put the page back where it was.
  if (state.busy) { history.pushState({ path: here }, '', here); return; }
  if (p === '/receipt' && state.approvedPerm) openSuccess(e);
  else if (p === '/party' && state.cart) { if (!$('#success').hidden) closeSuccess(e); }
  else { if ($('#ask').hidden || !$('#success').hidden) startOver(); go('/', { replace: true }); scrollTo(0, 0); return; }
  here = p;
}

async function init() {
  bind();
  if (location.pathname !== '/') history.replaceState({ path: '/' }, '', '/');
  addEventListener('popstate', onRoute);
  track('visit');
  // The wordmark and the cake both go back to the start (the cake dances on its way). Not mid-payment.
  const home = (e) => {
    e.preventDefault();
    if (state.busy) return;
    startOver();
    scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
  };
  $('#homeLink').addEventListener('click', home);
  $('#logo').addEventListener('click', (e) => { moonwalk(); home(e); });
  $('#heroCake')?.addEventListener('click', heroDance);
  setTimeout(heroDance, 700);
  try { const w = JSON.parse(sessionStorage.getItem('partyRunWallet') || 'null'); if (w?.customer) { state.wallet = w; showWallet(); } } catch {}
  $('#askText').value = REAL;
  // The request is fixed, so the box is exactly as tall as the words.
  fitAsk();
  // Measure again once the web font is in: the fallback font is narrower, so the first fit can come up a line short.
  document.fonts?.ready.then(fitAsk);
  addEventListener('resize', fitAsk);
  $('#footDate').textContent = prettyDate(SNAPSHOT);
  try {
    state.config = await api('/api/config');
  } catch {
    state.config = { live: {} };
  }
  const live = state.config.live || {};
  const parts = [!live.ai && 'a rules-based agent stands in for Claude', !live.stripe && 'payments are simulated'].filter(Boolean);
  $('#sampleStrip').hidden = !parts.length;
  $('#sampleStrip').textContent = `Sample mode: ${parts.join(', and ')}.`;
  $('#testNote').textContent = live.stripe ? 'Stripe test mode with a test Visa. No real money moves.' : 'Simulated payments. No real money moves.';
}

init();

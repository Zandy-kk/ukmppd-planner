import { buildPlan, priorityGaps, nextFocusDay, swapOptions, materialize as mat, snapshotOf, touchedDays, SUBJECT, SUBJECTS, TIERS, tierOf, partLabel, label, monthName, addDays, diffDays, weekStart, parse, fmtH, TYPE_LABEL, DEFAULT_SETTINGS, TIMELINE_V2, PLAN_VERSION, studyDay, kompreDate, events as EVENTS } from './schedule.js';
import { store } from './store.js';
import * as S from './stats.js';
import { createMedcards, searchTopics, subjectOf } from './medcards.js';
import { clock, endsAt, paused, record, timeLeft } from './quiz.js';
import { createPractice } from './practice.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const BANKS = ['Medsense', 'Mediko', 'UKDI', 'Other'];
const CATEGORIES = ['Knowledge gap', 'Diagnostic confusion', 'Management confusion', 'Vignette interpretation', 'Careless error', 'Changed answer'];

// "today" can be faked for previews with ?today=YYYY-MM-DD
function todayStr() {
  const q = new URLSearchParams(location.search).get('today');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
  return realTodayStr();
}
const realTodayStr = () => studyDay(Date.now()); // changes at 04:00 WITA, like Medcards

// ---------- Medcards ----------
const local = { getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k) };
const mc = createMedcards({
  cfg: window.UKMPPD_CONFIG || {}, storage: local, createClient: window.supabase && window.supabase.createClient, fetchFn: (...a) => fetch(...a),
  misses: () => store.topicMisses(), today: todayStr, onChange: () => { if (document.querySelector('.signin')) return; tickFromMedcards(); render(); },
});
// Cards finished in Medcards tick the step here, once a day. Not before the newest cloud copy is in, so it can't overwrite another device.
function tickFromMedcards() {
  const t = todayStr(); const s = mc.status(t);
  if (!s || !s.finished || !store.ready || (store.mode === 'cloud' && store.status !== 'idle')) return;
  const day = dayOf(t); const log = store.day(t);
  if (!day || log.mcDone || !day.steps.some((x) => x.key === 'anki')) return;
  writeDay(t, { done: { ...(log.done || {}), anki: true }, anki: s.done, mcDone: true });
}
async function refreshMedcards() { if (!mc.connected) return; await store.sync(); await mc.refresh(); }
// One streak: the one from Medcards when connected, otherwise the planner's own.
function streakNow() {
  const t = todayStr(); const m = mc.streak(t, addDays(t, -1));
  if (m) return { n: m.current, toGo: m.fresh && !m.todayCounts ? m.cardsToGo : 0, restores: m.restoresLeft, medcards: true };
  return { n: S.streaks(S.heatmap(plan(), store.allDays(), t, materialize), t).current, toGo: 0 };
}

const I = {
  check: (s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>`,
  flag: '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 22V3" fill="none"/><path d="M5 4h14l-4 5 4 5H5z"/></svg>',
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  err: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  gear: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  sun: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  plus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  chev: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  print: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>',
  pen: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
  x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

// ---------- plan ----------
let cache = { key: '', plan: [] };
const settings = () => ({ ...DEFAULT_SETTINGS, ...store.settings() });
function plan() {
  const st = settings();
  const logs = store.allDays();
  const weakest = S.weakestIds(logs, st.tiers || {});
  const k = JSON.stringify([st, weakest]);
  if (k !== cache.key) cache = { key: k, plan: buildPlan(st, { weakest }) };
  return cache.plan;
}
// Moving a subject to Priority: remember from when, so the plan looks for a day that is still ahead.
function tierPatch(id, tier) {
  const st = settings(); const today = todayStr();
  const started = Object.values(store.day(today).done || {}).some(Boolean);
  const tierSince = { ...(st.tierSince || {}) };
  if (tier === 'P') tierSince[id] = started ? addDays(today, 1) : today; else delete tierSince[id];
  return { tiers: { ...(st.tiers || {}), [id]: tier }, tierSince };
}
// The review or drill day a subject gets if you make it Priority now, or null when none is free.
function ownDayIf(id) {
  const st = { ...settings(), ...tierPatch(id, 'P') };
  return nextFocusDay(buildPlan(st, { weakest: S.weakestIds(store.allDays(), st.tiers) }), id, st.tierSince[id]);
}
function tierToast(id) {
  const st = settings(); if (tierOf(id, st.tiers) !== 'P') return `${short(id)} → ${TIERS[tierOf(id, st.tiers)]}`;
  const d = nextFocusDay(plan(), id, (st.tierSince || {})[id] || todayStr());
  return `${short(id)} → Priority. ${d ? `Its day: ${label(d)}.` : 'No review or drill day is free for it before the CBT.'}`;
}
const materialize = (pd, log) => mat(pd, log, settings());
const dayOf = (date) => { const pd = plan().find((d) => d.date === date); return pd ? materialize(pd, store.day(date)) : null; };

// Every write to a day also stores what was planned, so later tier changes don't rewrite history.
function writeDay(date, patch) {
  const log = store.day(date);
  const extra = {};
  if (!log.snap) { const pd = plan().find((d) => d.date === date); if (pd) extra.snap = snapshotOf(pd); }
  store.updateDay(date, { ...extra, ...patch });
}

// ---------- practice sets (Kompre) ----------
// The attempt lives in the log of the set's own day, also when it is done on another day.
const practice = createPractice({
  root: $app, esc, icons: I, now: () => Date.now(), sync: () => Promise.race([store.sync(), new Promise((ok) => setTimeout(ok, 6000))]), toast: (m) => toast(m), backHref: (n) => (kompreDate(n) === todayStr() ? '#today' : `#day/${kompreDate(n)}`),
  getAttempt: (n) => store.day(kompreDate(n)).kset || null,
  saveAttempt: (n, att) => writeDay(kompreDate(n), { kset: att }),
  saveFinished: (n, att) => writeDay(kompreDate(n), record(store.day(kompreDate(n)), att)),
  device: { get: (k) => { try { return JSON.parse(local.getItem(`ukmppd.practice.${store.user ? store.user.id : 'local'}.${k}`)); } catch { return null; } }, set: (k, v) => { const key = `ukmppd.practice.${store.user ? store.user.id : 'local'}.${k}`; try { if (v === null) local.removeItem(key); else local.setItem(key, JSON.stringify(v)); } catch {} } },
});
const practiceSet = (r) => (r.view === 'practice' && kompreDate(+r.arg) ? +r.arg : 0);
const clockTime = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// Button and status line of a set in the plan. Not before its day.
function practiceStep(n) {
  const att = store.day(kompreDate(n)).kset; const link = (txt, p) => `<div class="inline"><a class="btn ${p ? 'p' : ''}" href="#practice/${n}">${txt}</a></div>`;
  if (!att) return { acts: link('Start', true) };
  if (att.finished) return { acts: link('Result and review'), detail: `${att.score.c} of ${att.score.q} right · ${S.pct(att.score.c, att.score.q)}%` };
  if (paused(att)) return { acts: link('Continue', true), detail: `Paused · ${clock(timeLeft(att, Date.now()))} left` };
  return timeLeft(att, Date.now()) ? { acts: link('Continue', true), detail: `Running · the time ends at ${clockTime(endsAt(att))}` } : { acts: link('See result', true), detail: 'The time is over' };
}

// ---------- UI state ----------
const ui = { print: { scope: 'open', group: 'subject' }, pref: {}, err: { open: true, rewatch: false, subj: '' }, errDraft: {}, confirmReset: false, timer: null, recall: {}, sheet: null, topicQ: '', typedOpen: false };

// ---------- theme (per device) ----------
const THEME_KEY = 'ukmppd.theme';
const themePref = () => { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; } };
const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const effectiveTheme = () => { const p = themePref(); return p === 'auto' ? (darkMQ && darkMQ.matches ? 'dark' : 'light') : p; };
function applyTheme() {
  const p = themePref(); const root = document.documentElement;
  if (p === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', p);
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', effectiveTheme() === 'dark' ? '#1C1411' : '#F7EFEC');
}
function setTheme(v) { try { localStorage.setItem(THEME_KEY, v); } catch {} applyTheme(); render(); }
if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', () => { applyTheme(); render(); });
applyTheme();

// A day outside the plan (e.g. before 1 Dec): you can still log TOs and sets on it.
function freeDay(date) { return { date, type: 'free', phase: '', subjects: [], steps: [], hours: 0, targets: { q: [0, 0], anki: 0, ankiNote: 'due cards' } }; }
const dayOrFree = (date) => dayOf(date) || freeDay(date);
// After a swap or change, forget the stored snapshot so the day shows its new plan.
function clearSnaps(dates) { dates.forEach((d) => { const l = store.day(d); if (l && l.snap) store.updateDay(d, { snap: null }); }); }
let toastTimer = null;
function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 2600);
}

// ---------- shell ----------
function route() { const [view, arg] = location.hash.replace(/^#\/?/, '').split('/'); return { view: view || 'today', arg }; }
function syncBadge() {
  const s = store.status, p = store.pending;
  const map = { local: ['off', 'This device only'], syncing: ['busy', 'Syncing'], offline: ['warn', `Offline${p ? ` · ${p} waiting` : ''}`], error: ['warn', `Sync failed${p ? ` · ${p} waiting` : ''}`] };
  const [cls, txt] = map[s] || ['', p ? `${p} to sync` : 'Synced'];
  return `<span class="sync" title="${esc(txt)}"><span class="dot ${cls}"></span><span class="sync-label">${esc(txt)}</span></span>`;
}
function shell(view, body) {
  const items = [['today', 'Today', I.today], ['cal', 'Calendar', I.cal], ['stats', 'Stats', I.stats], ['errors', 'Errors', I.err]];
  const on = (v) => (view === v || (view === 'day' && v === 'cal') ? 'on' : '');
  return `<header class="top">
      <a class="brand" href="#today"><span class="logo">${I.check(16)}</span><span class="bname">UKNPDPD Planner <em>Baby</em></span></a>
      <nav class="nav" aria-label="Main">${items.map(([v, l]) => `<a href="#${v}" class="${on(v)}">${l}</a>`).join('')}</nav>
      <div class="right">${syncBadge()}<button class="round" data-act="theme" aria-label="${effectiveTheme() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}" title="${effectiveTheme() === 'dark' ? 'Light mode' : 'Dark mode'}">${effectiveTheme() === 'dark' ? I.sun : I.moon}</button><a href="#settings" class="round ${view === 'settings' ? 'on' : ''}" aria-label="Settings" title="Settings">${I.gear}</a></div>
    </header>
    <main class="wrap">${body}</main>
    <nav class="tabbar" aria-label="Main">${items.map(([v, l, i]) => `<a href="#${v}" class="${on(v)}">${i}<span>${l}</span></a>`).join('')}</nav>
    ${ui.sheet ? '' : `<button class="fab ${view === 'today' || view === 'day' ? 'fab-today' : ''}" data-act="sheet" aria-label="Log a score or a miss for today">${I.plus}<span>Log</span></button>`}
    ${ui.sheet ? sheetHTML() : ''}`;
}

let pendingRender = false;
// Keep whatever is typed in a log form when the screen refreshes (e.g. after a sync).
const formKey = (f) => (f.dataset.sheet ? 's' : 'c') + f.dataset.date;
function snapshotForms() {
  const out = {};
  $app.querySelectorAll('form.logform:not(.missform)').forEach((f) => {
    const fd = new FormData(f);
    out[formKey(f)] = { q: fd.get('q') || '', c: fd.get('c') || '', kind: fd.get('kind'), subj: fd.get('subj'), subjOther: fd.get('subjOther') || '', bank: fd.get('bank') || '' };
  });
  $app.querySelectorAll('form.missform').forEach((f) => {
    const fd = new FormData(f);
    out['miss' + formKey(f)] = { note: fd.get('note') || '', subj: fd.get('subj'), subjOther: fd.get('subjOther') || '', cat: fd.get('cat') || '', rw: !!fd.get('rw') };
  });
  return out;
}
function restoreForms(snap) {
  $app.querySelectorAll('form.missform').forEach((mf) => {
    const v = snap['miss' + formKey(mf)]; if (!v) return;
    const el = mf.elements;
    el.note.value = v.note; if (v.cat) el.cat.value = v.cat; el.rw.checked = v.rw;
    if (el.subjOther) el.subjOther.value = v.subjOther;
    const r = v.subj && mf.querySelector(`input[type="radio"][name="subj"][value="${v.subj}"]`); if (r) { r.checked = true; mf.dataset.other = v.subj === '__other' ? '1' : '0'; }
  });
  $app.querySelectorAll('form.logform:not(.missform)').forEach((f) => {
    const v = snap[formKey(f)]; if (!v) return;
    const el = f.elements;
    el.q.value = v.q; el.c.value = v.c;
    const pick = (name, val) => { const r = f.querySelector(`input[type="radio"][name="${name}"][value="${val}"]`); if (r) r.checked = true; };
    if (v.kind) { pick('kind', v.kind); f.dataset.kind = v.kind; el.q.placeholder = v.kind === 'to' ? el.q.dataset.phTo : el.q.dataset.phSet; }
    if (v.subj) { pick('subj', v.subj); f.dataset.other = v.subj === '__other' ? '1' : '0'; }
    if (v.bank) pick('bank', v.bank);
    if (el.subjOther) el.subjOther.value = v.subjOther;
  });
}
function render() {
  const set = practiceSet(route());
  document.documentElement.classList.toggle('practising', !!set);
  if (set) { pendingRender = false; ui.sheet = null; document.documentElement.classList.remove('sheet-open', 'printview'); practice.show(set); practice.refresh(); return; }
  practice.hide();
  const a = document.activeElement;
  if (a && $app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'file') { pendingRender = true; return; }
  pendingRender = false;
  const r = route();
  let body;
  try {
    body = r.view === 'day' ? viewDay(r.arg, false)
      : r.view === 'cal' ? viewCalendar()
      : r.view === 'stats' ? viewStats()
      : r.view === 'errors' ? viewErrors()
      : r.view === 'settings' ? viewSettings()
      : viewDay(todayStr(), true);
  } catch (e) { console.error(e); body = `<div class="card"><p class="note">Something went wrong showing this page: ${esc(e.message)}</p></div>`; }
  const y = window.scrollY;
  const kept = Object.assign(ui.formSnap || (ui.formSnap = {}), snapshotForms());
  document.documentElement.classList.toggle('printview', r.view === 'print');
  if (r.view === 'print') { ui.sheet = null; $app.innerHTML = viewPrint(); document.documentElement.classList.remove('sheet-open'); window.scrollTo(0, y); return; }
  $app.innerHTML = shell(r.view, body);
  restoreForms(kept);
  document.documentElement.classList.toggle('sheet-open', !!ui.sheet);
  balanceDay();
  window.scrollTo(0, y);
  tickTimer();
}
// Two columns of different length leave a hole at the bottom. The cards under the plan (carried over, review,
// recap, suggestions) go to whichever side makes both end together; the plan's rows take up the last bit.
// The choice is kept while the same cards are on screen, so nothing jumps when you tick something.
function balanceDay() {
  const grid = $app.querySelector('.grid.day'); if (!grid || window.innerWidth < 820) return;
  const [main, side] = grid.children; if (!side) return;
  // A long list of carried-over steps would stretch everything beside it: it gets the full width below instead.
  const carry = main.querySelector('[aria-label="Carried over"]');
  if (carry && carry.querySelectorAll('.li').length > 6) { carry.classList.add('wide'); grid.append(carry); }
  // Cards and energy may sit under a short plan, so three steps never have to fill the height of two cards.
  const checkin = side.querySelector('#logcard') && side.querySelector(':scope > .ckcard');
  const loose = [...main.querySelectorAll(':scope > .card:not(.plan)'), ...side.querySelectorAll(':scope > .sugg'), ...(checkin ? [checkin] : [])];
  if (!loose.length || !main.querySelector('.plan')) return;
  const key = [location.hash, todayStr(), window.innerWidth, ...loose.map((c) => c.getAttribute('aria-label'))].join('|');
  if (!ui.balance || ui.balance.key !== key) {
    const GAP = 16; const h = (el) => el.getBoundingClientRect().height + GAP;
    grid.style.alignItems = 'start'; main.classList.add('measure'); side.classList.add('measure');
    const inMain = loose.map((c) => { main.append(c); return h(c); });
    const inSide = loose.map((c) => { side.append(c); return h(c); });
    const base = (col) => [...col.children].filter((c) => !loose.includes(c)).reduce((n, c) => n + h(c), 0);
    const a = base(main), b = base(side); let best = null;
    for (let m = 0; m < 2 ** loose.length; m++) {
      const L = loose.reduce((n, c, i) => n + (m >> i & 1 ? 0 : inMain[i]), a), R = loose.reduce((n, c, i) => n + (m >> i & 1 ? inSide[i] : 0), b);
      const cost = Math.abs(L - R) + (checkin && !(m >> (loose.length - 1) & 1) ? 80 : 0); // the least stretching; check-in only moves when it really helps
      if (!best || cost < best.cost) best = { m, cost, gap: R - L };
    }
    // Rows may take up a little spare height each. More than that looks empty, so then the plan keeps its own size.
    ui.balance = { key, m: best.m, tight: best.gap > 28 * main.querySelectorAll('.plan .step').length, sideTight: best.gap < -60 };
    grid.style.alignItems = ''; main.classList.remove('measure'); side.classList.remove('measure');
  }
  loose.forEach((c, i) => (ui.balance.m >> i & 1 ? side : main).append(c));
  main.classList.toggle('tight', ui.balance.tight); side.classList.toggle('tight', ui.balance.sideTight);
}
let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if ($app.querySelector('.grid.day')) render(); }, 150); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if ($app.querySelector('.grid.day')) { ui.balance = null; render(); } });
$app.addEventListener('focusout', () => setTimeout(() => { if (pendingRender) render(); }, 0));

// ---------- shared bits ----------
function tierSelect(id, withName = false) {
  const t = tierOf(id, settings().tiers);
  return `<label class="tsel ${t}" title="Change ${esc(SUBJECT[id].name)} tier"><i></i>${withName ? `<span class="tsn">${esc(short(id))} ·</span>` : ''}<span>${TIERS[t]}</span>${I.chev}<select data-in="tier" data-id="${id}" aria-label="${esc(SUBJECT[id].name)} tier">${['P', 'S', 'M'].map((k) => `<option value="${k}" ${t === k ? 'selected' : ''}>${TIERS[k]}</option>`).join('')}</select></label>`;
}
const tierChip = (id) => { const t = tierOf(id, settings().tiers); return `<span class="chip ${t}"><i></i>${TIERS[t]}</span>`; };
const accCls = (a) => (a === null || a === undefined ? '' : a >= 85 ? 'good' : a >= 70 ? 'warnc' : 'bad');
const typeDot = (d) => ({ lecture: 'var(--rose)', practice: 'var(--str-dot)', review: 'var(--accent)', to: 'var(--ebony)', drill: 'var(--str-dot)', qonly: 'var(--str-dot)', catchup: 'var(--coffee)', light: 'var(--line2)', taper: 'var(--accent)', eve: 'var(--accent)', exam: 'var(--coffee)', osce: 'var(--plum)', osceexam: 'var(--coffee)', kompre: 'var(--plum)', kompreexam: 'var(--coffee)' }[d.type]);
const short = (id) => (SUBJECT[id] ? SUBJECT[id].short : id);
const code = (id) => (SUBJECT[id] ? SUBJECT[id].code : id);
function dayCode(d) {
  switch (d.type) {
    case 'lecture': return esc(code(d.lecture.id) + (SUBJECT[d.lecture.id].parts.length > 1 ? ' ' + (d.lecture.part + 1) : ''));
    case 'practice': return 'Practice';
    case 'review': case 'drill': return d.afterOfficial ? `TO review<br>${esc(code(d.subjects[0]))}` : `${esc(code(d.subjects[0]))}<br>${esc(code(d.subjects[1]))}`;
    case 'to': return d.official ? 'TO<br>official' : 'TO';
    case 'osce': return d.osce === 'mock' ? 'OSCE<br>mock' : 'OSCE<br>prep';
    case 'osceexam': return 'OSCE';
    case 'kompre': return 'Kompre<br>prep';
    case 'kompreexam': return 'Kompre';
    case 'qonly': return `Q · ${esc((d.subjects || []).map(code).join('+'))}`;
    case 'catchup': return 'Catch-up';
    case 'light': return 'Light';
    case 'taper': return d.subjects && d.subjects[0] ? esc(code(d.subjects[0])) : 'Mixed';
    case 'eve': return 'Eve';
    case 'exam': return 'CBT';
  }
  return '';
}

// ---------- Today / day detail ----------
function viewDay(date, isToday) {
  const P = plan();
  const st = settings();
  const first = P[0].date, last = P[P.length - 1].date;
  let preview = false;
  if (isToday && date < first) { preview = true; date = first; }
  if (isToday && date > last) return viewAfter();
  const day = dayOf(date);
  if (!day) return `<div class="card"><p class="note">There's no plan for ${esc(date)}.</p><a class="btn" href="#cal">Back to calendar</a></div>`;
  const log = store.day(date);
  const live = isToday && !preview;

  const headingX = day.afterOfficial ? `Official TO review + ${short(day.subjects[0])}` : null;
  const heading = headingX || (day.type === 'lecture' ? SUBJECT[day.lecture.id].name + (SUBJECT[day.lecture.id].parts.length > 1 ? ` · part ${day.lecture.part + 1}` : '')
    : day.type === 'review' || day.type === 'drill' ? `${short(day.subjects[0])} + ${short(day.subjects[1])}`
    : day.type === 'practice' ? (day.mixed ? 'Catch-up + mixed questions' : day.subjects.length ? `Practice · ${day.subjects.map(short).join(', ')}` : 'Practice + catch-up')
    : day.type === 'qonly' ? `Questions · ${day.subjects.map(short).join(' + ')}`
    : day.type === 'catchup' ? 'Catch-up day'
    : day.type === 'to' ? (day.official ? 'Try Out CBT · official' : 'Full try-out') : day.type === 'light' ? 'Light day' : day.type === 'taper' ? (day.subjects[0] ? `Taper · ${short(day.subjects[0])}` : 'Taper · mixed') : day.type === 'eve' ? 'CBT eve'
    : day.type === 'osce' ? (day.osce === 'start' ? 'OSCE prep · start' : day.osce === 'mock' ? 'Mock OSCE' : 'OSCE stations')
    : day.type === 'osceexam' ? 'OSCE day' : day.type === 'kompre' ? `Kompre practice · day ${day.kompre}` : day.type === 'kompreexam' ? 'Kompre day' : 'CBT day');
  const uniq = [...new Set(day.subjects || [])];
  const tiers = uniq.map((id) => tierSelect(id, uniq.length > 1)).join('');
  const chips = `${tiers}<span class="chip">${TYPE_LABEL[day.type]}</span>${day.ramadan ? '<span class="chip">Ramadan</span>' : ''}${day.partTime ? '<span class="chip">After 15:00</span>' : ''}`;
  const streak = live ? streakNow() : { n: 0 };
  const streakHTML = streak.n || streak.toGo ? `<div class="streakb"><b>${streak.n}</b><span>day streak${streak.toGo ? `<small>${streak.toGo}<i> card${streak.toGo > 1 ? 's' : ''}</i> to go</small>` : ''}</span></div>` : '';
  const back = isToday ? '' : `<a href="#cal" class="btn" style="margin-bottom:10px">${I.back}Calendar</a>`;
  const hero = `${back}<section class="hero dayhead"><div>
      <h1 class="h1">${esc(heading)}</h1><div class="chips"><span class="hdate">${label(date, { long: true })}</span>${chips}</div></div>
      <div class="hstats">${streakHTML}${countdownHTML()}</div></section>`;
  const banner = preview ? `<div class="banner">Structured study starts ${label(first, { long: true })}. Here's day 1 so you know what's coming.</div>` : '';

  const main = planCard(day, log, live) + (day.type === 'light' ? recapCard(date) : '') + (live ? carryCard() + recallCard() : '');
  const realToday = freeDay(todayStr());
  const logArea = preview ? logCard(realToday, store.day(realToday.date), `Log for today · ${label(realToday.date)}`) + missCard(realToday) + checkinCard(realToday, store.day(realToday.date))
    : ['exam', 'osceexam'].includes(day.type) ? '' : ['osce', 'kompreexam'].includes(day.type) ? checkinCard(day, log) : logCard(day, log) + (live ? missCard(day) : '') + checkinCard(day, log);
  // Nothing to log on a day that hasn't come yet: its plan gets the whole width.
  const side = !preview && date > todayStr() ? '' : logArea + (live ? suggestionCards() : '');
  const over = weekCard(date, live) + monthCard(date) + (live ? eventsCard() : '');
  return `${hero}${banner}<div class="grid day ${side ? '' : 'solo'}"><div class="col">${main}</div>${side ? `<aside class="col" aria-label="Log today">${side}</aside>` : ''}</div>${preview ? '' : changeDayCard(day, live)}
    ${journeyCard(live ? todayStr() : date)}<div class="overview">${over}</div>`;
}

function planCard(day, log, live) {
  if (day.type === 'exam') return `<section class="card"><div class="ttl">CBT day · ${esc(settings().examTime || '07:00')}</div>${eventLines(day.date)}<p class="note">Brief warm-up only if it helps. Read the stem, commit, discriminate, move on. Good luck.</p></section>`;
  if (day.type === 'osceexam') return `<section class="card"><div class="ttl">OSCE day</div>${eventLines(day.date)}<p class="note">Greet, introduce yourself, wash hands, say each step out loud, close with education. You've practised every station. Good luck.</p></section>`;
  const req = S.required(day);
  const doneReq = req.filter((s) => S.isDone(log, s.key)).length;
  const h = S.hoursDone(day, log);
  const pctDone = day.hours ? Math.min(100, Math.round((h / day.hours) * 100)) : 0;
  const nowKey = live ? (day.steps.find((s) => !S.isDone(log, s.key) && !s.optional) || {}).key : null;
  const errs = store.errors();
  const rows = day.steps.map((s0) => {
    let s = s0;
    const done = S.isDone(log, s.key);
    let extra = '', acts = '';
    if (s.key === 'torev' || /:torev$/.test(s.key)) {
      const to = S.daySets(log).filter((x) => x.kind === 'to').pop();
      if (to) { const miss = Math.max(0, to.q - to.c); s = { ...s, hours: Math.max(0.5, Math.round((miss * 1.75 + 15) / 15) * 0.25), detail: `${miss} misses to review · about 1.5–2 min each, plus your guesses` }; }
    }
    if (s.kind === 'rewatch') {
      const items = errs.filter((e) => e.rewatch && !e.closed && e.subj === s.subj);
      extra = items.length ? `<ul class="rw">${items.slice(0, 4).map((e) => `<li>${esc(e.note)}</li>`).join('')}${items.length > 4 ? `<li>+${items.length - 4} more in Errors</li>` : ''}</ul>` : '<div class="sd">No flagged items yet. Skim the lecture chapters you found hardest.</div>';
    }
    const cards = s.kind === 'anki' && live ? mc.status(day.date) : null;
    if (cards) s = { ...s, title: 'Medcards', detail: cards.finished ? 'Done for today' : `${cards.due} due · ${cards.newLeft} new left` };
    if (s.kind === 'anki' && live && mc.url) acts = `<div class="inline"><a class="btn ${s.key === nowKey ? 'p' : ''}" href="${esc(mc.url)}" target="_blank" rel="noopener">Open Medcards</a></div>`;
    if (live && (s.kind === 'practice' || s.kind === 'to') && !done) {
      const mins = s.kind === 'to' ? settings().toMinutes : Math.round(s.hours * 60);
      const running = ui.timer && ui.timer.key === s.key;
      acts = `<div class="inline"><button class="btn ${s.key === nowKey ? 'p' : ''}" data-act="logfor" data-date="${day.date}" data-subj="${s.subj || ''}" data-kind="${s.kind === 'to' ? 'to' : 'set'}">Log result</button><button class="btn" data-act="timer" data-key="${s.key}" data-min="${mins}" aria-label="${running ? 'Stop the timer' : `Start a ${mins}-minute timer`}">${running ? `<span class="timer" id="timer-left">--:--</span> · Stop` : `${mins}-min timer`}</button></div>`;
    }
    if (day.type === 'kompre' && day.date <= todayStr()) {
      if (s.key === 'kset') { const p = practiceStep(day.kompre); acts = p.acts; if (p.detail) s = { ...s, detail: p.detail }; }
      if (s.key === 'kwrong') {
        const sets = [1, 2, 3].filter((n) => n <= day.kompre && (day.kompre === 3 || n === day.kompre) && (store.day(kompreDate(n)).kset || {}).finished);
        if (sets.length) acts = `<div class="inline">${sets.map((n) => `<a class="btn" href="#practice/${n}">Set ${n}</a>`).join('')}</div>`;
      }
    }
    return `<div class="step ${done ? 'done' : ''} ${s.key === nowKey ? 'now' : ''}">
      <button class="ck" data-act="step" data-date="${day.date}" data-key="${esc(s.key)}" aria-pressed="${done}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${esc(s.title)}"><i>${done ? I.check() : ''}</i></button>
      <div><div class="st">${esc(s.title)}${s.optional ? '<span class="opt">optional</span>' : ''}</div><div class="sd">${esc(s.detail)}</div>${extra}</div>${acts}
      ${cards || s.hours ? `<span class="dur">${cards ? `${cards.done} of ${cards.goal}` : s.kind === 'anki' && day.targets.anki ? day.targets.anki + ' cards' : '~' + fmtH(s.hours)}</span>` : ''}</div>`;
  }).join('');
  return `<section class="card plan" aria-label="Today's plan">
    <div class="card-h"><span class="ttl">${live ? "Today's plan" : 'Plan'}</span><span class="meta">${doneReq} of ${req.length} done${day.hours ? ` · ${fmtH(h)} of ~${fmtH(day.hours)}` : ''}</span></div>
    <div class="bar" aria-hidden="true"><i style="width:${pctDone}%"></i></div>${eventLines(day.date)}${live ? urgentLines() : ''}
    <div class="steps">${rows}</div></section>`;
}

function carryCard() {
  const today = todayStr();
  const items = S.carryOver(plan(), store.allDays(), today, materialize);
  if (!items.length) return '';
  const best = S.nextCatchUp(plan(), today);
  const sets = items.filter((it) => it.kind === 'practice').length;
  const join = S.combineSets(plan(), store.allDays(), today, materialize);
  const joinHTML = join ? `<div class="joinsets"><span><b>${sets} older question set${sets > 1 ? 's' : ''}</b> can become one mixed set of ${join[today].combo.q} questions, about ${fmtH(join[today].combo.hours)}.</span><button class="btn p" data-act="combine">Combine them</button></div>` : '';
  return `<section class="card" aria-label="Carried over">
    <div class="card-h"><span class="ttl">Carried over · ${items.length}</span><span class="meta">~${fmtH(items.reduce((n, it) => n + it.hours, 0))} in total${best ? ` · Best fit: ${best === today ? 'today' : label(best)}` : ''}</span></div>${joinHTML}
    <div class="list">${items.map((it) => `<div class="li"><button class="ck" style="margin:-4px 0 -4px -10px" data-act="carrydone" data-date="${it.date}" data-key="${esc(it.key)}" aria-label="Mark done: ${esc(it.title)}"><i></i></button>
      <span class="grow"><b style="font-weight:600">${esc(it.title)}</b><br><span class="meta">${it.kind === 'combo' ? `${it.q} Q from ${it.count} older sets` : `from ${label(it.date)}`} · ~${fmtH(it.hours)}</span></span>
      ${it.kind === 'combo' ? `<button class="btn sm" data-act="uncombine" data-date="${it.date}">Undo</button>` : ''}<button class="x" data-act="carrydrop" data-date="${it.date}" data-key="${esc(it.key)}" aria-label="Drop: ${esc(it.title)}">${I.x}</button></div>`).join('')}</div></section>`;
}

function recapCard(date) {
  const wkDate = addDays(date, -1) >= plan()[0].date ? addDays(date, -1) : date;
  const r = S.weekSummary(plan(), store.allDays(), wkDate, todayStr(), materialize, store.errors());
  const weak = r.weakest.length ? r.weakest.map((w) => `<span class="chip ${tierOf(w.id, settings().tiers)}"><i></i>${esc(short(w.id))} · ${Math.round(w.acc)}%</span>`).join('') : '<span class="meta">Log a few sets to see your weakest subjects.</span>';
  return `<section class="card" aria-label="Weekly recap">
    <div class="card-h"><span class="ttl">Weekly recap</span><span class="meta">${label(r.ws)} – ${label(r.we)}</span></div>
    <div class="minis"><div class="mini"><span>Questions</span><b>${r.q}</b></div><div class="mini"><span>Accuracy</span><b class="${accCls(r.acc)}">${r.acc === null ? '—' : Math.round(r.acc) + '%'}</b></div><div class="mini"><span>Hours</span><b>${Math.round(r.hours)}</b></div></div>
    <div class="minis"><div class="mini"><span>Steps done</span><b>${r.adherence === null ? '—' : r.adherence + '%'}</b></div><div class="mini"><span>TOs</span><b>${r.tos}<small> / ${r.tosPlanned}</small></b></div><div class="mini"><span>To rewatch</span><b>${r.rewatchOpen}</b></div></div>
    <div><div class="meta" style="margin-bottom:6px">Weakest this week · pick next week's repair targets from here</div><div class="chips">${weak}</div></div></section>`;
}

function logForm(day, opts = {}) {
  const st = settings();
  const pref = opts.pref || ui.pref[day.date] || {};
  const kind = pref.kind || (day.type === 'to' ? 'to' : 'set');
  const choices = [...new Set(day.subjects || [])];
  const subj = pref.subj !== undefined ? pref.subj : (choices[0] || '__other');
  const other = !choices.includes(subj);
  const uid = `${opts.sheet ? 's' : 'c'}-${day.date}`;
  const subjRadios = choices.map((id) => `<label class="pill r"><input type="radio" name="subj" value="${id}" ${subj === id ? 'checked' : ''}><span>${esc(short(id))}</span></label>`).join('')
    + (choices.length ? `<label class="pill r"><input type="radio" name="subj" value="__other" ${other ? 'checked' : ''}><span>Other</span></label>` : '<input type="hidden" name="subj" value="__other">');
  return `<form class="logform" data-date="${day.date}" data-kind="${kind}" data-other="${other || !choices.length ? '1' : '0'}" ${opts.sheet ? 'data-sheet="1"' : ''} autocomplete="off">
    <div class="segk" role="radiogroup" aria-label="What are you logging">
      <label><input type="radio" name="kind" value="set" ${kind === 'set' ? 'checked' : ''}><span>Practice set</span></label>
      <label><input type="radio" name="kind" value="to" ${kind === 'to' ? 'checked' : ''}><span>TO score</span></label></div>
    <div class="f only-set"><span class="flabel">Subject</span>${choices.length ? `<div class="pills">${subjRadios}</div>` : subjRadios}
      <select class="only-other" name="subjOther" aria-label="Which subject"><option value="">Mixed / several subjects</option>${SUBJECTS.map((x) => `<option value="${x.id}" ${pref.subjOther === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    <div class="f srcs"><span class="flabel">Source <span class="muted">(optional)</span></span><div class="pills">${BANKS.map((b) => `<label class="pill r"><input type="radio" name="bank" value="${b}" ${pref.bank === b ? 'checked' : ''}><span>${b}</span></label>`).join('')}</div></div>
    <div class="fields withgo">
      <div class="f"><label for="q-${uid}">Questions</label><input id="q-${uid}" name="q" inputmode="numeric" pattern="[0-9]*" enterkeyhint="next" placeholder="${kind === 'to' ? st.toQuestions : '60'}" data-ph-set="60" data-ph-to="${st.toQuestions}"></div>
      <div class="f"><label for="c-${uid}">Correct</label><input id="c-${uid}" name="c" inputmode="numeric" pattern="[0-9]*" enterkeyhint="done" placeholder="0" required></div>
      <button class="btn p" type="submit">Save</button>
    </div>
  </form>`;
}

function logCard(day, log, title) {
  const sets = S.daySets(log);
  const t = S.dayTotals(log);
  const list = sets.length ? `<div class="list">${sets.map((s, i) => `<div class="li"><span class="grow"><b>${s.c}/${s.q}</b> · ${S.pct(+s.c, +s.q)}% · ${s.kind === 'to' ? 'TO' : esc(s.subj ? short(s.subj) : 'Mixed')}${s.bank ? ' · ' + esc(s.bank) : ''}</span><button class="x" data-act="delset" data-date="${day.date}" data-i="${i}" aria-label="Remove this entry">${I.x}</button></div>`).join('')}</div>` : '';
  return `<section class="card" id="logcard" aria-label="Log questions">
    <div class="card-h"><span class="ttl">${title || 'Log a score'}</span><span class="meta">${t.q}${day.targets.q[1] ? ` of ${day.targets.q[1]}` : ''} Q${t.acc === null ? '' : ` · <b class="${accCls(t.acc)}">${Math.round(t.acc)}%</b>`}</span></div>
    ${logForm(day)}
    ${list}</section>`;
}

// Quick miss, next to the plan on wide screens (the Log button has the same thing on every screen).
function missCard(day) {
  const m = ui.missPref || {};
  const sel = (m.subj && m.subj !== '__other' ? m.subj : m.subjOther) ?? (day.subjects || [])[0] ?? '';
  const n = store.errors().filter((e) => e.date === day.date).length;
  return `<section class="card misscard" aria-label="Quick miss">
    <div class="card-h"><span class="ttl">Quick miss</span>${n ? `<span class="meta">${n} today</span>` : ''}</div>
    ${topicSearch(day.date)}
    ${typedNote(`<form class="logform missform quick" data-date="${day.date}" data-other="1" autocomplete="off"><input type="hidden" name="subj" value="__other">
      <div class="f"><input name="note" enterkeyhint="done" placeholder="What did you miss?" aria-label="What did you miss?" maxlength="200"></div>
      <div class="gorow"><div class="f"><select name="subjOther" aria-label="Which subject"><option value="">No subject / mixed</option>${SUBJECTS.map((x) => `<option value="${x.id}" ${sel === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div><button class="btn p" type="submit">Add</button></div>
      <details><summary>Add why you missed it</summary><div class="gorow" style="margin-top:4px"><div class="f"><select name="cat" aria-label="Why you missed it">${CATEGORIES.map((c) => `<option ${(m.cat || CATEGORIES[0]) === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div><label class="pill r rw"><input type="checkbox" name="rw"><span>Rewatch</span></label></div></details>
    </form>`)}</section>`;
}

// Missed topics: type 2-3 letters, tap the topic, done. The list comes from Medcards and stays on the device.
function topicSearch(date) {
  if (!mc.topics.length) return mc.connected ? '<p class="meta" style="margin:0">The topic list from Medcards isn’t here yet, so type the miss for now.</p>' : '';
  return `<div class="ts" data-date="${date}">
    <input class="ts-q" type="search" data-in="topicq" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-label="Which topic did you miss?" placeholder="Search a topic, e.g. GNAPS" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${esc(ui.topicQ)}">
    <div class="ts-res" role="listbox" aria-label="Topics" hidden></div>
    <div class="ts-add" role="status">${topicsAdded(date)}</div></div>`;
}
const typedNote = (form) => (mc.topics.length ? `<details class="typed" ${ui.typedOpen ? 'open' : ''}><summary>Type a note instead</summary>${form}</details>` : form);
const topicMissesOn = (date) => store.errors().filter((e) => e.topicId && e.on === date);
function topicsAdded(date) {
  const list = topicMissesOn(date); if (!list.length) return '';
  return `<ul>${list.slice(0, 4).map((e) => `<li><span>${I.check(12)}<b>${esc(e.topic || e.note)}</b></span><button type="button" class="undo" data-act="topicundo" data-id="${e.id}" aria-label="Undo: ${esc(e.topic || e.note)}">Undo</button></li>`).join('')}</ul>${list.length > 4 ? `<p class="meta" style="margin:0">+${list.length - 4} more in <a href="#errors">Errors</a></p>` : ''}`;
}
// Results are painted straight into the page: a full redraw would interrupt typing.
function paintTopics(box, active = 0) {
  const q = box.querySelector('.ts-q'), res = box.querySelector('.ts-res'); const query = q.value.trim();
  const list = searchTopics(mc.topics, query); const added = new Set(topicMissesOn(box.dataset.date).map((e) => e.topicId));
  const open = document.activeElement === q && query.length >= 2;
  res.hidden = !open; q.setAttribute('aria-expanded', open);
  if (!open) { res.innerHTML = ''; return; }
  res.innerHTML = list.length ? list.map((t, i) => `<button type="button" role="option" tabindex="-1" class="${i === active ? 'on' : ''}" aria-selected="${i === active}" data-act="topicadd" data-id="${esc(t.id)}"><b>${esc(t.topic)}</b><span>${added.has(t.id) ? 'Added' : esc(t.deckName)}</span></button>`).join('')
    : `<button type="button" tabindex="-1" class="none" data-act="topicnote">No topic found. <b>Save “${esc(query)}” as a note</b></button>`;
  const on = active && res.children[active]; if (on) on.scrollIntoView({ block: 'nearest' }); // arrow keys: keep the marked topic in view
}
function addTopicMiss(box, id) {
  const t = mc.topics.find((x) => x.id === id); if (!t) return; const date = box.dataset.date; const q = box.querySelector('.ts-q');
  if (topicMissesOn(date).some((e) => e.topicId === id)) toast(`${t.topic} is already added.`);
  // note and date are what the older version of the app reads.
  else store.addError({ note: t.topic, topic: t.topic, topicId: t.id, deck: t.deck, on: date, date, subj: subjectOf(t.deck, t.topic), cat: '', rewatch: false, closed: false });
  q.value = ''; ui.topicQ = ''; paintTopics(box); paintAdded();
}
function paintAdded() { $app.querySelectorAll('.ts').forEach((b) => { b.querySelector('.ts-add').innerHTML = topicsAdded(b.dataset.date); }); }

function missForm(day) {
  const choices = [...new Set(day.subjects || [])];
  const m = ui.missPref || {};
  const subj = m.subj !== undefined ? m.subj : (choices[0] || '__other');
  const other = !choices.includes(subj);
  const radios = choices.map((id) => `<label class="pill r"><input type="radio" name="subj" value="${id}" ${subj === id ? 'checked' : ''}><span>${esc(short(id))}</span></label>`).join('')
    + (choices.length ? `<label class="pill r"><input type="radio" name="subj" value="__other" ${other ? 'checked' : ''}><span>Other</span></label>` : '<input type="hidden" name="subj" value="__other">');
  return `<form class="logform missform" data-sheet="1" data-date="${day.date}" data-other="${other || !choices.length ? '1' : '0'}" autocomplete="off">
    <div class="f"><label for="m-note">What to review (one line)</label><input id="m-note" name="note" enterkeyhint="done" placeholder="e.g. Duke criteria for endocarditis" maxlength="200"></div>
    <div class="f"><span class="flabel">Subject</span>${choices.length ? `<div class="pills">${radios}</div>` : radios}
      <select class="only-other" name="subjOther" aria-label="Which subject"><option value="">No subject / mixed</option>${SUBJECTS.map((x) => `<option value="${x.id}" ${m.subjOther === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
    <div class="row miss-row"><div class="f"><label for="m-cat">Why you missed it</label><select id="m-cat" name="cat">${CATEGORIES.map((c) => `<option ${(m.cat || CATEGORIES[0]) === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <label class="pill r rw"><input type="checkbox" name="rw"><span>Rewatch</span></label></div>
    <button class="btn p wide" type="submit">Add to error log</button>
  </form>`;
}

function sheetHTML() {
  const date = ui.sheet.date || todayStr();
  const day = dayOrFree(date); const log = store.day(date);
  const sets = S.daySets(log);
  const tab = ui.sheet.tab || 'score';
  const missToday = store.errors().filter((e) => e.date === date).length;
  return `<div class="sheet-bg" data-act="sheetclose" aria-hidden="true"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sheet-grab" aria-hidden="true"></div>
    <div class="card-h"><span class="ttl" id="sheet-title">Log for ${date === todayStr() ? 'today' : label(date)}</span><button class="x" data-act="sheetclose" aria-label="Close">${I.x}</button></div>
    <div class="meta" style="margin-top:-8px">${label(date, { long: true })}${day.type !== 'free' ? ' · ' + esc(TYPE_LABEL[day.type]) : ''}</div>
    <div class="tabs2" role="tablist" aria-label="What to log">
      <button role="tab" aria-selected="${tab === 'score'}" class="${tab === 'score' ? 'on' : ''}" data-act="sheettab" data-v="score">Score</button>
      <button role="tab" aria-selected="${tab === 'miss'}" class="${tab === 'miss' ? 'on' : ''}" data-act="sheettab" data-v="miss">Miss${missToday ? ` <small>${missToday}</small>` : ''}</button></div>
    ${tab === 'miss' ? topicSearch(day.date) + typedNote(missForm(day)) : logForm(day, { sheet: true, pref: ui.sheet })}
    ${tab === 'miss'
      ? `<div class="meta">${missToday ? `${missToday} added today · ` : ''}The sheet stays open so you can add the next one. ${mc.topics.length ? 'Topics come back first in <b>Medcards</b> from the next day; typed notes come back in <b>Review today</b>.' : 'Open misses come back in <b>Review today</b>.'}</div>`
      : sets.length ? `<div class="meta">Logged today: ${sets.map((s) => `${s.c}/${s.q}${s.kind === 'to' ? ' TO' : ''}`).join(' · ')}</div>` : ''}
  </div>`;
}

function checkinCard(day, log) {
  const e = +log.energy || 0;
  // With today's numbers from Medcards there is nothing to type here.
  const auto = mc.connected && (day.date !== todayStr() || mc.status(day.date));
  const ask = mc.available && !mc.connected && day.date === todayStr() ? `<div class="ckrow mcask"><span><b>${mc.expired ? 'Medcards signed you out' : 'Medcards isn’t connected'}</b><span>${mc.expired ? 'Sign in again so cards count themselves' : 'Connect once: cards count themselves and you tap missed topics'}</span></span><a class="btn" href="#settings" data-act="mcgo">${mc.expired ? 'Sign in' : 'Connect'}</a></div>` : '';
  return `<section class="card ckcard" aria-label="${auto ? 'Energy' : 'Cards and energy'}">${auto ? '' : `${ask}
    <div class="ckrow"><label for="anki-${day.date}"><b>Cards done</b><span>${day.targets.anki ? `Target ${day.targets.anki} · ` : ''}${esc(day.targets.ankiNote)}</span></label><input id="anki-${day.date}" inputmode="numeric" data-in="anki" data-date="${day.date}" value="${log.anki ?? ''}" placeholder="0"></div>
    <details ${+log.backlog ? 'open' : ''}><summary>+ Due backlog left over (only if there is one)</summary>
      <div class="f" style="margin-top:8px"><label for="bl-${day.date}">Cards still due</label><input id="bl-${day.date}" inputmode="numeric" data-in="backlog" data-date="${day.date}" value="${log.backlog ?? ''}" placeholder="0"></div></details>`}
    <div class="ckrow"><span><b>Energy</b><span>1 = drained · 5 = sharp</span></span></div>
    <div class="seg" role="group" aria-label="Energy 1 to 5">${[1, 2, 3, 4, 5].map((n) => `<button class="${e === n ? 'on' : ''}" data-act="energy" data-date="${day.date}" data-v="${n}" aria-pressed="${e === n}">${n}</button>`).join('')}</div>
  </section>`;
}

// ---------- official dates + deadlines ----------
function eventsOn(date) { return EVENTS(settings()).filter((e) => e.date === date); }
function eventLines(date) {
  const ev = eventsOn(date); if (!ev.length) return '';
  const done = settings().eventsDone || {};
  return `<div class="evlines">${ev.map((e) => `<div class="evl ${e.kind}"><b>${esc(e.title)}</b>${e.detail ? `<span>${esc(e.detail)}</span>` : ''}${e.action ? (done[e.id] ? '<em class="evdone">Done</em>' : `<button class="btn sm" data-act="evdone" data-id="${e.id}">Mark done</button>`) : ''}</div>`).join('')}</div>`;
}
// Things to do that are late or due within 3 days: shown in the plan itself, so they can't be missed further down.
function urgentEvents() {
  const today = todayStr(); const done = settings().eventsDone || {};
  return EVENTS(settings()).filter((e) => e.action && !done[e.id] && e.date !== today && diffDays(today, e.date) <= 3 && diffDays(e.date, today) <= 10);
}
const whenText = (d) => { const n = diffDays(todayStr(), d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 0 ? `in ${n} days` : `${-n} day${n < -1 ? 's' : ''} ago`; };
function urgentLines() {
  const ev = urgentEvents(); if (!ev.length) return '';
  return `<div class="evlines">${ev.map((e) => `<div class="evl admin due"><span><b>${esc(e.action)}</b> · ${esc(e.id === 'reg-open' ? e.detail : `${e.title}, ${whenText(e.date).toLowerCase()}`)}</span><button class="btn sm" data-act="evdone" data-id="${e.id}">Mark done</button></div>`).join('')}</div>`;
}
// inCalendar: the month is right beside it, so the date and the detail are enough.
function eventItem(e, inCalendar = false) {
  const today = todayStr(); const done = settings().eventsDone || {};
  return `<li class="ev-i ${e.kind} ${done[e.id] ? 'done' : ''} ${e.date < today ? 'past' : ''}">
      <span class="ev-d"><b>${parse(e.date).getUTCDate()}</b>${label(e.date).split(' ')[2]}</span>
      <span class="ev-t"><b>${esc(e.title)}</b><span>${inCalendar && e.detail ? esc(e.detail) : `${esc(whenText(e.date))}${e.detail ? ' · ' + esc(e.detail) : ''}`}</span></span>
      ${e.action ? (done[e.id] ? `<button class="ev-x on" data-act="evdone" data-id="${e.id}" aria-label="Undo: ${esc(e.action)}">${I.check(14)}</button>` : `<button class="ev-x" data-act="evdone" data-id="${e.id}" aria-label="Mark done: ${esc(e.action)}"></button>`) : ''}</li>`;
}
// All official dates, on the Calendar page next to the last month.
function datesCard() {
  return `<section class="card datescard" aria-label="Key dates"><span class="ttl">Key dates</span><ul class="ev-list">${EVENTS(settings()).map((e) => eventItem(e, true)).join('')}</ul></section>`;
}
function eventsCard() {
  const today = todayStr(); const all = EVENTS(settings());
  const shown = new Set(urgentEvents().map((e) => e.id));
  const list = all.filter((e) => e.date > today && !shown.has(e.id)).slice(0, 6);
  if (!list.length) return '';
  const body = `<ul class="ev-list">${list.map((e) => eventItem(e)).join('')}</ul>`;
  return `<section class="card" aria-label="Dates and deadlines" id="events"><div class="card-h"><span class="ttl">Coming up</span><a class="more-link" href="#cal">Calendar →</a></div>${body}</section>`;
}

// ---------- countdown ----------
function momentOf(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time || '07:00').split(':').map(Number);
  return Date.UTC(y, m - 1, d, (hh || 0) - 8, mm || 0); // WITA
}
// The CBT until it starts, then the OSCE.
function target() {
  const st = settings(); const cbt = momentOf(st.examDate, st.examTime);
  if (st.osceDate && st.osceDate > st.examDate && nowMs() >= cbt) return { what: 'OSCE', date: st.osceDate, time: st.osceTime || '07:00', at: momentOf(st.osceDate, st.osceTime) };
  return { what: 'CBT', date: st.examDate, time: st.examTime || '07:00', at: cbt };
}
function examMoment() { return target().at; }
// With ?today= the clock keeps running on the previewed day.
const nowMs = () => Date.now() + (new URLSearchParams(location.search).get('today') ? diffDays(realTodayStr(), todayStr()) * 86400000 : 0);
function countdownParts() {
  const ms = Math.max(0, examMoment() - nowMs());
  return { d: Math.floor(ms / 86400000), h: Math.floor((ms % 86400000) / 3600000), m: Math.floor((ms % 3600000) / 60000), s: Math.floor((ms % 60000) / 1000), done: ms === 0 };
}
function countdownHTML() {
  const t = target(); const c = countdownParts();
  return `<div class="count" role="timer" aria-label="Time to the ${t.what}">
    <div class="cd"><b id="cd-d">${c.d}</b><span>days</span></div>
    <div class="cd-l"><span class="cd-t"><span id="cd-h">${pad(c.h)}</span>:<span id="cd-m">${pad(c.m)}</span>:<span id="cd-s">${pad(c.s)}</span> until ${t.what}</span><span>${label(t.date)}, ${esc(t.time)}</span></div></div>`;
}
function tickCountdown() {
  const el = document.getElementById('cd-s'); if (!el) return;
  const c = countdownParts();
  document.getElementById('cd-d').textContent = c.d;
  document.getElementById('cd-h').textContent = pad(c.h);
  document.getElementById('cd-m').textContent = pad(c.m);
  el.textContent = pad(c.s);
}

// ---------- side panel: journey, week list, month ----------
function journeyCard(ref) {
  const P = plan(); const N = P.length;
  const idx = Math.max(0, Math.min(N - 1, P.findIndex((d) => d.date >= ref)));
  const firstOf = (f) => P.findIndex(f);
  const segs = [
    { name: 'Lectures', from: 0, cls: 'j-lec' },
    { name: 'Kompre + review', from: firstOf((d) => d.type === 'kompre' || d.type === 'review'), cls: 'j-rev' },
    { name: 'Practice', from: firstOf((d) => d.phase === 'Phase 2'), cls: 'j-pra' },
    { name: 'Taper', from: firstOf((d) => d.phase === 'Taper'), cls: 'j-tap' },
    { name: 'OSCE', from: firstOf((d) => d.phase === 'OSCE'), cls: 'j-osce' },
  ].filter((s) => s.from >= 0);
  segs.forEach((s, i) => { s.to = i < segs.length - 1 ? segs[i + 1].from : N; });
  const cur = segs.find((s) => idx >= s.from && idx < s.to) || segs[0];
  const pctPos = ((idx + 0.5) / N) * 100;
  return `<section class="card journey-card" aria-label="The road to the exams">
    <div class="card-h"><span class="ttl">The road to CBT${P.some((d) => d.type === 'osceexam') ? ' + OSCE' : ''}</span><span class="meta">Day ${idx + 1} of ${N} · ${Math.round(((idx + 1) / N) * 100)}% of the way</span></div>
    <div class="journey"><div class="jbar">${segs.map((s) => `<i class="${s.cls} ${s === cur ? 'on' : ''}" style="flex:${s.to - s.from}"></i>`).join('')}</div>
      <span class="jmark" style="left:${pctPos}%"></span></div>
    <div class="jlab">${segs.map((s) => `<span class="${s === cur ? 'on' : ''}"><i class="${s.cls}"></i>${s.name}<em>${label(P[s.from].date).replace(/^\w+ /, '')} – ${label(P[s.to - 1].date).replace(/^\w+ /, '')}</em></span>`).join('')}</div>
  </section>`;
}

function ring(v, max, lbl, sub) {
  const pct = max ? Math.min(1, v / max) : 0; const C = 2 * Math.PI * 20;
  return `<div class="goal"><svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><circle cx="24" cy="24" r="20" class="rt"/><circle cx="24" cy="24" r="20" class="rv ${pct >= 1 ? 'full' : ''}" stroke-dasharray="${(C * pct).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 24 24)"/></svg>
    <div><b>${v}<small> / ${max}</small></b><span>${lbl}</span>${sub ? `<em>${sub}</em>` : ''}</div></div>`;
}
function goalsHTML(ref) {
  const g = S.weekGoals(plan(), store.allDays(), ref, materialize);
  const items = [];
  if (g.lecPlanned) items.push(ring(g.lecDone, g.lecPlanned, 'lecture parts'));
  items.push(ring(g.q, g.qPlanned, 'questions'));
  if (g.toPlanned) items.push(ring(g.tos, g.toPlanned, g.toPlanned > 1 ? 'TOs' : 'TO'));
  const buf = nextBuffer(addDays(ref, -1));
  const warn = g.behind && ref === todayStr() ? `<div class="behind">${g.behind} lecture part${g.behind > 1 ? 's' : ''} behind${buf ? ` · use ${label(buf)} to catch up` : ''}</div>` : '';
  return `<div class="goals"><div class="grow3">${items.join('')}</div>${warn}</div>`;
}

function weekCard(date, live) {
  const ws = weekStart(date); const today = todayStr();
  const P = plan(); const logs = store.allDays();
  const rows = Array.from({ length: 7 }, (_, i) => {
    const dt = addDays(ws, i); const pd = P.find((x) => x.date === dt);
    const dl = label(dt).split(' ');
    if (!pd) return `<div class="wrow off"><span class="wd2"><b>${dl[0]}</b>${dl[1]}</span><span class="wt muted">Before the plan</span><span></span></div>`;
    const log = logs[dt] || {}; const d = materialize(pd, log);
    const req = S.required(d); const n = req.filter((s) => S.isDone(log, s.key)).length;
    let stat;
    if (d.type === 'exam') stat = '<span class="ws ex">CBT</span>';
    else if (d.type === 'osceexam') stat = '<span class="ws ex">OSCE</span>';
    else if (d.type === 'kompreexam') stat = '<span class="ws ex">Kompre</span>';
    else if (dt < today) stat = n === req.length && req.length ? `<span class="ws ok">${I.check(12)}</span>` : n ? `<span class="ws part">${n}/${req.length}</span>` : '<span class="ws miss">—</span>';
    else if (dt === today) stat = `<span class="ws now">${n ? n + '/' + req.length : 'Today'}</span>`;
    else stat = `<span class="ws fut">${d.hours ? '~' + fmtH(d.hours).replace(' 0 m', '') : ''}</span>`;
    const what = d.type === 'lecture' ? `${code(d.lecture.id)}${SUBJECT[d.lecture.id].parts.length > 1 ? ' ' + (d.lecture.part + 1) : ''}`
      : d.afterOfficial ? `official TO review + ${code(d.subjects[0])}`
      : d.type === 'review' || d.type === 'drill' ? `${code(d.subjects[0])} + ${code(d.subjects[1])}${d.osceWed !== undefined ? ' + OSCE' : ''}`
      : d.type === 'practice' ? d.subjects.map(code).join(', ') || 'Catch-up'
      : d.type === 'taper' ? (d.subjects[0] ? code(d.subjects[0]) : 'Mixed')
      : d.type === 'to' && d.official ? 'official' : d.type === 'osce' ? (d.osce === 'mock' ? 'mock' : d.osce === 'start' ? 'start' : 'stations') : d.type === 'kompre' ? `day ${d.kompre} of 3` : '';
    return `<a class="wrow ${dt === date ? 'sel' : ''} ${dt === today ? 'today' : ''}" href="#day/${dt}">
      <span class="wd2"><b>${dl[0]}</b>${dl[1]}</span>
      <span class="wt"><i style="background:${typeDot(d)}"></i><span><b>${TYPE_LABEL[d.type]}</b>${what ? ' · ' + esc(what) : ''}</span></span>${stat}</a>`;
  }).join('');
  return `<section class="card" aria-label="This week"><div class="card-h"><span class="ttl">This week</span><span class="meta">${label(ws)} – ${label(addDays(ws, 6))}</span></div>${goalsHTML(live ? today : date)}<div class="wlist">${rows}</div></section>`;
}

// One month as a grid of days, the same on Today and on the Calendar page. sel = the day being looked at.
function monthGrid(m, sel = '') {
  const P = plan(); const logs = store.allDays(); const today = todayStr();
  const [y, mo] = m.split('-').map(Number);
  const firstDow = (parse(`${m}-01`).getUTCDay() + 6) % 7;
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const counts = {};
  let cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="dh">${d}</div>`).join('');
  for (let i = 0; i < firstDow; i++) cells += '<div></div>';
  for (let n = 1; n <= dim; n++) {
    const date = `${m}-${pad(n)}`; const pd = P.find((x) => x.date === date);
    if (!pd) { cells += `<div class="cell out"><span class="n">${n}</span></div>`; continue; }
    const lg = logs[date] || {}; const d = materialize(pd, lg); counts[d.type] = (counts[d.type] || 0) + 1;
    const req = S.required(d); const did = req.filter((s) => S.isDone(lg, s.key)).length;
    const state = !did ? '' : did === req.length ? 'all steps done' : `${did} of ${req.length} steps done`;
    const mark = !did ? '' : did === req.length ? `<span class="ok">${I.check(12)}</span>` : `<span class="some">${did}/${req.length}</span>`;
    const ev = eventsOn(date);
    const flag = ev.length ? `<span class="ev" title="${esc(ev.map((e) => e.title).join(' · '))}">${I.flag}</span>` : '';
    cells += `<a class="cell t-${d.type} ${d.official ? 'official' : ''} ${date === today ? 'today' : ''} ${date < today ? 'past' : ''} ${date === sel && date !== today ? 'sel' : ''}" href="#day/${date}" aria-label="${label(date)}: ${esc(d.title)}${state ? ' · ' + state : ''}${ev.map((e) => ' · ' + esc(e.title)).join('')}"><span class="n">${n}<span class="marks" aria-hidden="true">${mark}${flag}</span></span><span class="c">${dayCode(d)}</span>${d.moved || d.mode ? '<span class="mv" aria-hidden="true">↔</span>' : ''}</a>`;
  }
  return { html: `<div class="cal" style="--weeks:${Math.ceil((firstDow + dim) / 7)}">${cells}</div>`, counts };
}
function monthCard(date) {
  const m = date.slice(0, 7); const { html, counts } = monthGrid(m, date);
  const sum = [['lecture', 'lecture'], ['practice', 'practice'], ['review', 'review'], ['to', 'TO'], ['drill', 'drill'], ['kompre', 'Kompre prep'], ['taper', 'taper'], ['osce', 'OSCE prep']].filter(([k]) => counts[k]).map(([k, l]) => `${counts[k]} ${l}`).join(' · ');
  return `<section class="card" aria-label="This month"><div class="card-h"><span class="ttl">${monthName(+m.slice(5) - 1)}</span><a class="more-link" href="#cal">Full calendar →</a></div>
    ${html}<div class="meta">${sum}</div></section>`;
}

// ---------- daily recall ----------
function recallCard() {
  const today = todayStr();
  const errs = store.errors();
  if (!errs.some((e) => !e.closed && e.note && !S.inMedcards(e))) return '';
  const doneToday = errs.filter((e) => e.rc && e.rc.last === today).length;
  const due = S.recallDue(errs, today);
  const want = Math.max(0, 3 + (ui.recall.extra || 0) - doneToday);
  const list = due.slice(0, want);
  const head = `<div class="card-h"><span class="ttl">Review today</span><span class="meta">${doneToday} done${due.length ? ` · ${due.length} due` : ''}</span></div>`;
  if (!list.length) {
    return `<section class="card recall" aria-label="Review today">${head}
      <p class="note">${due.length ? `Done for today. ${due.length} more ${due.length > 1 ? 'are' : 'is'} due if you want extra reps.` : 'All caught up. Items come back from your error log on their own schedule.'}</p>
      ${due.length ? '<button class="btn" data-act="recallmore" style="align-self:flex-start">3 more</button>' : ''}</section>`;
  }
  const rows = list.map((e) => {
    const subj = e.subj && SUBJECT[e.subj] ? SUBJECT[e.subj].short : 'Mixed';
    const seen = e.rc && e.rc.seen ? ` · reviewed ${e.rc.seen}×` : '';
    return `<div class="ritem"><div class="rtxt"><div class="eyebrow">${esc(subj)}${e.cat ? ' · ' + esc(e.cat) : ''}${seen}</div><div class="rcue">${esc(e.note)}</div></div>
      <div class="rbtns"><button class="btn p" data-act="recall" data-id="${e.id}" data-ok="1">Solid</button><button class="btn" data-act="recall" data-id="${e.id}" data-ok="0">Again</button></div></div>`;
  }).join('');
  return `<section class="card recall" aria-label="Review today">${head}
    <p class="meta" style="margin:-4px 0 0">Look each one up or say it out loud. <b>Solid</b> brings it back in 3+ days, <b>Again</b> tomorrow.</p>
    <div class="rlist">${rows}</div></section>`;
}

// ---------- heatmap ----------
function heatmapCard() {
  const P = plan(); const today = todayStr();
  const cells = S.heatmap(P, store.allDays(), today, materialize);
  const k = S.streaks(cells, today); const now = streakNow();
  const ws0 = weekStart(P[0].date);
  const weeks = Math.ceil((diffDays(ws0, P[P.length - 1].date) + 1) / 7);
  const byDate = Object.fromEntries(cells.map((c) => [c.date, c]));
  let cols = '', lastMon = '';
  for (let w = 0; w < weeks; w++) {
    let col = '';
    for (let i = 0; i < 7; i++) {
      const dt = addDays(ws0, w * 7 + i); const c = byDate[dt];
      if (!c) { col += '<span class="hm none"></span>'; continue; }
      const tip = `${label(dt)} · ${TYPE_LABEL[c.type]}${c.lvl >= 0 ? ` · ${fmtH(c.hours)}${c.score !== null ? ` · ${Math.round(c.score * 100)}% of steps` : ''}` : ''}`;
      col += `<a class="hm l${c.lvl < 0 ? 'f' : c.lvl} ${dt === today ? 'today' : ''} ${c.type === 'exam' || c.type === 'osceexam' ? 'exam' : ''}" href="#day/${dt}" title="${esc(tip)}" aria-label="${esc(tip)}"></a>`;
    }
    // Name a month once, above its first full week (the plan's first day may fall mid-week).
    const first = w ? addDays(ws0, w * 7) : P[0].date; const mon = label(first).split(' ')[2];
    cols += `<div class="hmc"><span class="hml">${mon !== lastMon ? mon : ''}</span>${col}</div>`; lastMon = mon;
  }
  const hrs = cells.reduce((n, c) => n + (c.lvl >= 0 ? c.hours : 0), 0);
  const full = cells.filter((c) => c.score !== null && c.score >= 0.8 && c.date <= today).length;
  const studied = cells.filter((c) => c.lvl > 0 && c.date <= today).length;
  return `<section class="card" aria-label="Study heatmap">
    <div class="card-h"><span class="ttl">Study heatmap</span><span class="meta">${label(P[0].date)} → ${label(P[P.length - 1].date)}</span></div>
    <div class="hm-layout">
      <div class="hm-main"><div class="hm-wrap"><div class="hmd"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span>Sun</span></div><div class="hmg">${cols}</div></div>
        <div class="hm-legend"><span>Less</span><i class="hm l0"></i><i class="hm l1"></i><i class="hm l2"></i><i class="hm l3"></i><i class="hm l4"></i><span>More</span><span class="hm-gap"></span><i class="hm lf"></i><span>Ahead</span><i class="hm exam"></i><span>Exam</span></div></div>
      <div class="hm-side">
        <div class="streak-big"><b>${now.n}</b><span>day streak</span></div>
        <div class="hm-stats">
          ${now.medcards ? `<div><span>Restores left</span><b>${now.restores}</b></div>` : `<div><span>Best streak</span><b>${k.best}</b></div>`}
          <div><span>Full days</span><b>${full}</b></div>
          <div><span>Hours logged</span><b>${Math.round(hrs)}</b></div>
          <div><span>Avg / study day</span><b>${studied ? fmtH(hrs / studied) : '—'}</b></div>
        </div>
        <p class="meta" style="margin:0">${now.medcards ? `The streak comes from Medcards.${now.toGo ? ` ${now.toGo} more card${now.toGo > 1 ? 's' : ''} and today counts.` : ''} The colours show how much of each day’s plan was done.` : 'A day joins the streak when 80% or more of its steps are done. Today doesn’t break it until it’s over.'}</p>
      </div>
    </div>
  </section>`;
}

function gapNote() {
  const g = priorityGaps(plan(), settings()); if (!g.length || todayStr() >= settings().examDate) return '';
  return `<p class="banner warn" style="margin:0 0 8px">No review or drill day is free for ${g.map((id) => esc(SUBJECT[id].name)).join(', ')} before the CBT.</p>`;
}
const suggestionList = () => S.suggestions(plan(), store.allDays(), settings(), todayStr(), materialize, { ownDay: ownDayIf, gaps: priorityGaps(plan(), settings()), errors: store.errors() })
  .filter((s) => !(mc.connected && s.key.startsWith('anki:'))); // Medcards knows what is still due; a number typed earlier doesn't
function suggestionCards() {
  const list = suggestionList().slice(0, 2);
  return list.map((s) => `<section class="card sugg" aria-label="Suggestion">
    <div class="eyebrow"><span class="dot ${s.tone === 'warn' ? 'warn' : ''}"></span>Suggestion</div>
    <p>${s.text}</p>
    <div class="row"><button class="btn p" data-act="accept" data-key="${esc(s.key)}">${s.accept.kind === 'ack' ? 'Got it' : 'Accept'}</button>${s.accept.kind === 'ack' ? '' : `<button class="btn" data-act="dismiss" data-key="${esc(s.key)}">Not now</button>`}</div></section>`).join('');
}

function nextBuffer(date) {
  const P = plan(); const exam = settings().examDate; const taper = addDays(exam, -6);
  const d = P.find((x) => x.date > date && x.date < taper && parse(x.date).getUTCDay() === 0 && (x.type === 'light' || x.type === 'catchup'));
  return d ? d.date : null;
}
function changeDayCard(day, live) {
  const today = todayStr();
  if (day.date < today || day.locked || ['exam', 'eve', 'taper', 'catchup', 'osce', 'osceexam'].includes(day.type)) return '';
  const st = settings();
  const head = `<div class="card-h"><span class="ttl">${live ? 'Not feeling today’s plan?' : 'Change this day'}</span></div>`;
  // Already changed: show what happened + undo.
  if (day.mode) {
    const to = day.displacedTo ? `The original plan (${esc(day.modeFrom.title)}) moved to <b>${label(day.displacedTo)}</b>.` : 'The original plan stays in Carried over until you clear it.';
    return `<section class="card change wide" aria-label="Change this day">${head}
      <p class="note">Changed to <b>${esc(TYPE_LABEL[day.type])}</b>. ${to}</p>
      <button class="btn" data-act="unmode" data-date="${day.date}" style="align-self:flex-start">Undo, go back to the plan</button></section>`;
  }
  const buf = nextBuffer(day.date);
  const bufDay = buf ? dayOf(buf) : null;
  const already = bufDay && bufDay.type === 'catchup' ? ` (already ~${fmtH(bufDay.hours)} there)` : '';
  const moves = buf ? `${live ? 'today’s' : 'this day’s'} plan moves to ${label(buf)}${already}` : 'the plan goes to Carried over';
  // swap: 3 suggestions from the coming week + any subject at all
  let swapHTML = '';
  const startedToday = day.steps.some((x) => S.isDone(store.day(day.date), x.key));
  if (day.moved) {
    swapHTML = `<div class="lock"><b>Moved here from ${label(day.moved.from)}</b> · locked so it doesn’t slip again.<button class="linkbtn" data-act="unswap" data-date="${day.date}">Undo swap</button></div>`;
  } else if (startedToday) {
    swapHTML = '<p class="meta" style="margin:0">You’ve already started this day, so swapping is off. Untick its steps if you want to swap.</p>';
  } else {
    const logs = store.allDays();
    const opts = swapOptions(plan(), day.date).filter((o) => !Object.values((logs[o.date] || {}).done || {}).some(Boolean));
    const stats = Object.fromEntries(S.subjectStats(logs, st.tiers).map((x) => [x.id, x]));
    const week = opts.filter((o) => diffDays(day.date, o.date) <= 7);
    const scored = week.map((o) => {
      const id = o.subjects[0]; const sx = stats[id] || {}; const why = [];
      let score = 0;
      if (sx.rolling !== null && sx.rolling !== undefined) { score += (100 - sx.rolling); if (sx.rolling < 75) why.push(`weak now · ${Math.round(sx.rolling)}%`); }
      if (tierOf(id, st.tiers) === 'P') { score += 15; why.push('Priority'); }
      score += (8 - diffDays(day.date, o.date)) * 3;
      if (o === week[0]) why.push('soonest');
      return { o, score, why };
    }).sort((x, y) => y.score - x.score);
    const btn = ({ o, why }) => `<button class="choice" data-act="swap" data-a="${day.date}" data-b="${o.date}"><span><b>${esc(dayName(o))}</b><em>${label(o.date)}${why.length ? ' · ' + why.join(' · ') : ''}</em></span><i>Swap</i></button>`;
    // any subject
    const mine = new Set(day.subjects || []);
    const pick = ui.anySubj || '';
    const own = mine.has(pick);
    let what = '';
    if (pick) {
      const target = own ? null : opts.find((o) => (o.subjects || []).includes(pick));
      if (target && ['lecture', 'review', 'drill', 'practice'].includes(day.type)) {
        const far = diffDays(day.date, target.date);
        what = `<p class="note">${esc(dayName(target))} is on <b>${label(target.date)}</b>. They swap, so ${esc(dayName(day))} moves to ${label(target.date)}${far > 7 ? ` <span class="warn-inline">· that’s ${Math.round(far / 7)} week${far >= 11 ? 's' : ''} later</span>` : ''}.</p>
          <button class="btn p" data-act="swap" data-a="${day.date}" data-b="${target.date}" style="align-self:flex-start">Swap</button>`;
      } else {
        what = `<p class="note">${own ? `${esc(SUBJECT[pick].short)} is already in ${live ? 'today’s' : 'this day’s'} plan. ` : target ? '' : `There’s no ${esc(SUBJECT[pick].short)} ${esc(TYPE_LABEL[day.type].toLowerCase())} left to swap with. `}Do ${own ? 'only ' : ''}<b>${esc(SUBJECT[pick].short)} questions</b> ${live ? 'today' : 'that day'} instead; ${moves}.</p>
          <button class="btn p" data-act="mode" data-date="${day.date}" data-v="questions" data-subj="${pick}" style="align-self:flex-start">Do ${own ? 'only ' : ''}${esc(SUBJECT[pick].short)} ${live ? 'today' : 'that day'}</button>`;
      }
    }
    // With no day to swap with, picking a subject is the only choice here, so all of them are shown at once.
    const anyHTML = !scored.length ? `<div class="anysubj"><span class="flabel" id="any-l">Study another subject ${live ? 'today' : 'on this day'}</span>
      <div class="pills" role="radiogroup" aria-labelledby="any-l">${SUBJECTS.map((x) => `<label class="pill r ${mine.has(x.id) ? 'mine' : ''}"><input type="radio" name="any" value="${x.id}" data-in="anysubj" ${pick === x.id ? 'checked' : ''}><span>${esc(x.short)}${mine.has(x.id) ? '<small>in plan</small>' : ''}</span></label>`).join('')}</div>${what}</div>`
      : `<div class="anysubj"><label class="flabel" for="any-${day.date}">Or study any subject ${live ? 'today' : 'on this day'}</label>
      <select id="any-${day.date}" class="f-sel" data-in="anysubj"><option value="">Pick a subject…</option>${SUBJECTS.map((x) => `<option value="${x.id}" ${pick === x.id ? 'selected' : ''}>${esc(x.name)}${mine.has(x.id) ? ' (in plan)' : ''}</option>`).join('')}</select>${what}</div>`;
    swapHTML = (scored.length ? `<div class="choices">${scored.slice(0, 3).map(btn).join('')}</div><p class="meta" style="margin:0">${esc(dayName(day))} takes that day instead, then it’s locked there.</p>` : '') + anyHTML;
  }
  const prevTO = [1, 2].every((i) => { const d = dayOf(addDays(day.date, -i)); return d && d.type === 'to'; });
  const toNote = day.type === 'to' ? '' : `<button class="choice" data-act="mode" data-date="${day.date}" data-v="to"><span><b>Just a TO today</b><em>TO + review${day.partTime ? ' · long day, about 5–6 h' : ''} · ${moves}${prevTO ? ' · ⚠ 3 TOs in a row' : ''}</em></span><i>Do it</i></button>`;
  const qSel = `<select class="minisel" data-in="modesubj" aria-label="Subject for questions only">${SUBJECTS.map((x) => `<option value="${x.id}" ${(ui.modeSubj || (day.subjects || [])[0]) === x.id ? 'selected' : ''}>${esc(x.short)}</option>`).join('')}</select>`;
  const qOpt = day.type === 'qonly' ? '' : `<div class="choice as-div"><span><b>Questions only</b><em>No lecture · ${moves}</em></span>${qSel}<button class="mini-go" data-act="mode" data-date="${day.date}" data-v="questions">Do it</button></div>`;
  const light = day.type === 'light' ? '' : `<button class="choice" data-act="mode" data-date="${day.date}" data-v="light"><span><b>Light day</b><em>Medcards, daily recall, 20–30 Q · ${moves}</em></span><i>Do it</i></button>`;
  return `<section class="card change wide" aria-label="Change this day">${head}
    <div class="chg"><div class="swapbox"><h3 class="sub">Swap subject</h3>${swapHTML}</div>
    <div class="swapbox"><h3 class="sub">Change the day</h3><div class="choices">${toNote}${qOpt}${light}</div></div></div>
  </section>`;
}
function dayName(d) {
  if (d.type === 'lecture') return `${SUBJECT[d.lecture.id].short}${SUBJECT[d.lecture.id].parts.length > 1 ? ' ' + (d.lecture.part + 1) : ''} lecture`;
  if (d.subjects && d.subjects.length) return d.subjects.map(short).join(' + ');
  return TYPE_LABEL[d.type];
}

function viewAfter() {
  const st = settings(); const tos = S.toResults(store.allDays());
  const P = plan(); const end = P[P.length - 1].date;
  return `<section class="hero"><div><div class="eyebrow">After the exams</div><h1 class="h1">You did it. The plan ended ${label(end, { long: true })}</h1></div></section>
    <section class="card"><p class="note">You logged ${tos.length} TOs${tos.length ? `, last score ${tos[tos.length - 1].acc}%` : ''}. Results are announced ${label('2027-03-31', { long: true })}. If a date moved, change it in <a href="#settings">Settings</a> and the plan rebuilds.</p></section>`;
}

// ---------- Calendar ----------
function viewCalendar() {
  const P = plan();
  const months = [...new Set(P.map((d) => d.date.slice(0, 7)))];
  const body = months.map((m) => `<section class="card"><span class="ttl">${monthName(+m.slice(5) - 1)} ${m.slice(0, 4)}</span>${monthGrid(m).html}</section>`).join('');
  const c = P.reduce((a, d) => { a[d.type] = (a[d.type] || 0) + 1; return a; }, {});
  const lg = (cls, txt) => `<span class="chip"><span class="sw ${cls}"></span>${txt}</span>`;
  const legend = `<div class="legend">${lg('t-lecture', `Lecture ${c.lecture || 0}`)}${lg('t-practice', `Practice ${c.practice || 0}`)}${lg('t-review', `Review ${c.review || 0}`)}${lg('t-to', `TO ${c.to || 0}`)}${lg('t-drill', `Drill ${c.drill || 0}`)}${lg('t-light" style="border:1px solid var(--line2)', `Light ${c.light || 0}`)}${lg('t-taper', 'Taper')}${c.kompre || c.osce ? lg('t-osce', `${[c.kompre && `Kompre ${c.kompre}`, c.osce && `OSCE ${c.osce}`].filter(Boolean).join(' + ')} prep`) : ''}<span class="chip"><span class="evk" aria-hidden="true">${I.flag}</span>Deadline / event</span><span class="chip"><span class="okk" aria-hidden="true">${I.check(12)}</span>All steps done</span></div>`;
  return `<section class="hero"><div><div class="eyebrow">Calendar</div><h1 class="h1">${P.length} days</h1><div class="meta" style="margin-bottom:12px">${label(P[0].date, { long: true })} → ${label(P[P.length - 1].date, { long: true })}</div>${legend}</div></section><div class="months">${body}${datesCard()}</div>`;
}

// ---------- Stats ----------
function viewStats() {
  const P = plan(); const logs = store.allDays(); const today = todayStr(); const st = settings();
  const ref = today < P[0].date ? P[0].date : today;
  const wk = S.weekSummary(P, logs, ref, today, materialize, store.errors());
  const all = S.allSets(logs).filter((s) => s.kind !== 'to');
  const totQ = all.reduce((n, s) => n + (+s.q || 0), 0), totC = all.reduce((n, s) => n + (+s.c || 0), 0);
  const tos = S.toResults(logs);
  const lp = S.lectureProgress(P, logs, materialize);
  const subj = S.subjectStats(logs, st.tiers).sort((a, b) => (a.rolling ?? a.acc ?? 101) - (b.rolling ?? b.acc ?? 101));
  const errs = store.errors();

  const kpis = `<div class="kpis">
    <div class="kpi"><span>Hours this week</span><b>${Math.round(wk.hours)}</b><em>${wk.adherence === null ? 'no steps yet' : wk.adherence + '% of steps done'}</em></div>
    <div class="kpi"><span>Questions this week</span><b>${wk.q}</b><em>${wk.acc === null ? 'no sets yet' : Math.round(wk.acc) + '% correct'}</em></div>
    <div class="kpi"><span>TOs done</span><b>${tos.length}<small> / ${P.filter((d) => d.type === 'to').length}</small></b><em>${tos.length ? 'last ' + tos[tos.length - 1].acc + '%' : 'none yet'}</em></div>
    <div class="kpi"><span>Lectures watched</span><b>${lp.done}<small> / ${lp.total}</small></b><em>${fmtH(lp.hoursDone)} of ${fmtH(lp.hoursTotal)}</em></div></div>`;
  const toChart = tos.length ? lineChart(tos.map((t) => ({ x: label(t.date), y: t.acc }))) : '<div class="empty">Your TO scores appear here, with lines at your 92 target and the 66.4% pass mark.</div>';
  const series = S.weeklySeries(P, logs, today).filter((w) => w.q > 0);
  const wkChart = series.length ? barChart(series.map((w) => ({ x: label(w.ws).replace(/^\w+ /, ''), y: w.acc }))) : '<div class="empty">Weekly accuracy from your practice sets (TOs excluded) appears here.</div>';
  const lec = `<div class="lec">${Object.values(lp.bySubj).map((b) => `<div class="li"><span class="grow">${esc(short(b.id))}</span><span class="parts" aria-label="${b.done} of ${b.parts.length} parts">${b.parts.map((p) => `<i class="${p.done ? 'on' : ''}"></i>`).join('')}</span></div>`).join('')}</div>`;
  const rows = subj.map((s) => {
    const a = s.rolling ?? s.acc;
    const color = a === null ? 'var(--line2)' : a >= 85 ? 'var(--mai-dot)' : a >= 70 ? 'var(--str-dot)' : 'var(--pri-dot)';
    return `<tr><td>${esc(SUBJECT[s.id].name)}<div class="sbar"><i style="width:${a ?? 0}%;background:${color}"></i></div></td><td>${tierSelect(s.id)}</td><td class="num hide-sm">${s.q}</td><td class="num hide-sm">${s.acc === null ? '—' : Math.round(s.acc) + '%'}</td><td class="num"><b>${s.rolling === null ? '—' : Math.round(s.rolling) + '%'}</b></td></tr>`;
  }).join('');
  const cats = CATEGORIES.map((c) => [c, errs.filter((e) => e.cat === c).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const catHtml = cats.length ? `<div class="list">${cats.map(([c, n]) => `<div class="li" style="padding-right:14px"><span class="grow">${esc(c)}</span><b>${n}</b></div>`).join('')}</div>` : '<div class="empty">Reasons show up here when you type a note and pick why you missed it.</div>';

  return `<section class="hero"><div><div class="eyebrow">Stats · week of ${label(wk.ws)}</div><h1 class="h1">How it's going</h1></div></section>
    <div class="col">${kpis}
    ${heatmapCard()}
    <div class="grid even"><section class="card"><span class="ttl">TO scores</span>${toChart}</section><section class="card"><span class="ttl">Weekly accuracy · practice sets</span>${wkChart}</section></div>
    <div class="grid even"><section class="card"><div class="card-h"><span class="ttl">Lecture progress</span><span class="meta">${lp.done} of ${lp.total} parts</span></div>${lec}</section>${recapCard(ref)}</div>
    <section class="card"><div class="card-h"><span class="ttl">Subjects · weakest first</span><span class="meta">Rolling = last 4 sets</span></div>
      <div class="tablewrap"><table><thead><tr><th>Subject</th><th>Tier</th><th class="num hide-sm">Q</th><th class="num hide-sm">All</th><th class="num">Rolling</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <section class="card"><div class="card-h"><span class="ttl">Error categories</span><span class="meta">${errs.filter((e) => e.cat).length} with a reason</span></div>${catHtml}</section></div>`;
}

function lineChart(pts) {
  const W = 480, H = 230, L = 34, R = 12, T = 16, B = 28, y0 = 40, y1 = 100;
  const sx = (i) => (pts.length === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1));
  const sy = (v) => T + ((y1 - Math.max(y0, Math.min(y1, v))) * (H - T - B)) / (y1 - y0);
  const grid = [40, 60, 80, 100].map((v) => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${sy(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const ref = `<line x1="${L}" x2="${W - R}" y1="${sy(S.TARGET)}" y2="${sy(S.TARGET)}" stroke="var(--accent)" stroke-dasharray="5 4"/><text x="${W - R}" y="${sy(S.TARGET) - 6}" text-anchor="end">target 92</text>
    <line x1="${L}" x2="${W - R}" y1="${sy(S.PASS_MARK)}" y2="${sy(S.PASS_MARK)}" stroke="var(--pri-dot)" stroke-dasharray="5 4"/><text x="${L + 6}" y="${sy(S.PASS_MARK) + 15}">pass mark 66.4 (Feb 2026)</text>`;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(i)},${sy(p.y)}`).join(' ');
  const area = pts.length > 1 ? `<path d="${path} L${sx(pts.length - 1)},${sy(y0)} L${sx(0)},${sy(y0)} Z" fill="var(--accent)" opacity="0.07"/>` : '';
  const step = Math.ceil(pts.length / 4);
  const xl = pts.map((p, i) => (i % step === 0 || i === pts.length - 1 ? `<text x="${sx(i)}" y="${H - 8}" text-anchor="${pts.length > 1 && i === pts.length - 1 ? 'end' : pts.length > 1 && i === 0 ? 'start' : 'middle'}">${esc(p.x.replace(/^\w+ /, ''))}</text>` : '')).join('');
  const dots = pts.map((p, i) => `<circle cx="${sx(i)}" cy="${sy(p.y)}" r="${i === pts.length - 1 ? 5 : 3}" fill="var(--accent)"/>`).join('');
  const lp = pts[pts.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="TO scores, latest ${lp.y}%">${grid}${ref}${area}<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>${dots}<text x="${sx(pts.length - 1)}" y="${sy(lp.y) - 10}" text-anchor="${pts.length > 1 ? 'end' : 'middle'}" style="fill:var(--ink);font-weight:700">${lp.y}</text>${xl}</svg>`;
}
function barChart(pts) {
  const W = 480, H = 230, L = 34, R = 12, T = 20, B = 28;
  const sy = (v) => T + ((100 - v) * (H - T - B)) / 100;
  const bw = Math.min(44, ((W - L - R) / pts.length) * 0.6);
  const sx = (i) => L + ((i + 0.5) * (W - L - R)) / pts.length;
  const grid = [0, 50, 100].map((v) => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${sy(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const bars = pts.map((p, i) => `<rect x="${sx(i) - bw / 2}" y="${sy(p.y)}" width="${bw}" height="${sy(0) - sy(p.y)}" rx="5" fill="var(--accent)" opacity="${i === pts.length - 1 ? 1 : 0.45}"/><text x="${sx(i)}" y="${sy(p.y) - 6}" text-anchor="middle" style="fill:var(--ink);font-weight:600">${Math.round(p.y)}</text><text x="${sx(i)}" y="${H - 8}" text-anchor="middle">${esc(p.x)}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly accuracy">${grid}<line x1="${L}" x2="${W - R}" y1="${sy(S.TARGET)}" y2="${sy(S.TARGET)}" stroke="var(--accent)" stroke-dasharray="5 4"/>${bars}</svg>`;
}

// ---------- Errors ----------
function viewErrors() {
  const all = store.errors(); const f = ui.err; const d = ui.errDraft;
  if (d.subj === undefined) { const t = dayOf(todayStr()); d.subj = (t && t.subjects && t.subjects[0]) || ''; }
  const list = all.filter((e) => (!f.open || !e.closed) && (!f.rewatch || e.rewatch) && (!f.subj || e.subj === f.subj));
  const open = all.filter((e) => !e.closed).length, rw = all.filter((e) => e.rewatch && !e.closed).length;
  const form = `<section class="card misscard" aria-label="Log a miss"><span class="ttl">Log a miss</span>${topicSearch(todayStr())}${typedNote(`<div class="typedform">
    <div class="f"><label for="err-note">What to review (one line)</label><input id="err-note" data-in="errNote" value="${esc(d.note || '')}" placeholder="e.g. Duke criteria for endocarditis"></div>
    <div class="row"><div class="f"><label for="err-subj">Subject</label><select id="err-subj" data-in="errSubj"><option value="">—</option>${SUBJECTS.map((s) => `<option value="${s.id}" ${d.subj === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
    <div class="f"><label for="err-cat">Category</label><select id="err-cat" data-in="errCat">${CATEGORIES.map((c) => `<option ${d.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div>
    <button class="flag ${d.rewatch ? 'on' : ''}" style="align-self:flex-start;min-height:36px" data-act="errdraftrw" aria-pressed="${!!d.rewatch}">${d.rewatch ? '✓ ' : ''}Rewatch this concept</button>
    <p class="meta" style="margin:0">Keep it short, like a note to yourself. Open items show up in <b>Review today</b> on the Today screen. Flagged items also show on that subject’s next review day.</p>
    <button class="btn p wide" data-act="adderr">Add to error log</button></div>`)}</section>`;
  const filters = `<div class="row" style="align-items:center"><div class="pills">
      <button class="pill ${f.open ? 'on' : ''}" data-act="errf" data-k="open" data-v="1">Open</button><button class="pill ${!f.open ? 'on' : ''}" data-act="errf" data-k="open" data-v="0">All</button>
      <button class="pill ${f.rewatch ? 'on' : ''}" data-act="errf" data-k="rewatch" data-v="${f.rewatch ? '0' : '1'}">Rewatch · ${rw}</button>
      <button class="pill" data-act="print">${I.print} Print / PDF</button></div>
    <div class="f"><label for="err-filter" class="hidden">Filter by subject</label><select id="err-filter" data-in="errFilterSubj"><option value="">All subjects</option>${SUBJECTS.map((s) => `<option value="${s.id}" ${f.subj === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div></div>`;
  const editRow = (e) => { const v = ui.editVals || {}; return `<div class="err editing"><form class="erredit col" data-id="${e.id}" style="gap:10px;flex:1">
      <div class="f"><label for="ee-note">Note</label><input id="ee-note" data-in="ee-note" value="${esc(v.note ?? e.note ?? '')}"></div>
      <div class="row"><div class="f"><label for="ee-subj">Subject</label><select id="ee-subj" data-in="ee-subj"><option value="">—</option>${SUBJECTS.map((x) => `<option value="${x.id}" ${(v.subj ?? e.subj) === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="f"><label for="ee-cat">Category</label><select id="ee-cat" data-in="ee-cat">${CATEGORIES.map((c) => `<option ${(v.cat ?? e.cat) === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="erreditcancel">Cancel</button><button type="submit" class="btn p">Save changes</button></div></form></div>`; };
  const items = list.length ? list.map((e) => ui.editErr === e.id ? editRow(e) : `<div class="err ${e.closed ? 'closed' : ''}">
      <button class="box" data-act="errtoggle" data-id="${e.id}" aria-pressed="${!!e.closed}" aria-label="${e.closed ? 'Reopen' : 'Mark understood'}"><i>${e.closed ? I.check() : ''}</i></button>
      <div class="body"><div class="txt">${esc(e.note || '(no note)')}</div>
      <div class="m">${e.subj ? tierChip(e.subj).replace(TIERS[tierOf(e.subj, settings().tiers)], esc(short(e.subj))) : ''}${e.cat ? `<span class="chip">${esc(e.cat)}</span>` : ''}${e.topicId ? '<span class="chip">Medcards</span>' : ''}<span>${e.date ? label(e.date) : ''}</span>
      <button class="flag ${e.rewatch ? 'on' : ''}" data-act="errrw" data-id="${e.id}" aria-pressed="${!!e.rewatch}">${e.rewatch ? 'Rewatch' : '+ Rewatch'}</button></div></div>
      <div class="err-act"><button class="x" data-act="erredit" data-id="${e.id}" aria-label="Edit">${I.pen}</button><button class="x" data-act="errdel" data-id="${e.id}" aria-label="Delete">${I.x}</button></div></div>`).join('')
    : `<div class="empty">${all.length ? 'Nothing matches this filter.' : 'No misses logged yet. Search the topic, or type one line: the rule that would have got it right.'}</div>`;
  return `<section class="hero"><div><div class="eyebrow">Error log</div><h1 class="h1">${open} open</h1><div class="chips"><span class="chip">${all.length - open} understood</span><span class="chip" style="background:var(--plum-bg);color:var(--plum)">${rw} to rewatch</span></div></div></section>
    <div class="grid errors-page"><div class="col"><section class="card" style="gap:10px">${filters}<div>${items}</div></section></div><aside class="col">${form}</aside></div>`;
}

// ---------- Printable error log ----------
function viewPrint() {
  const st = settings(); const P = ui.print; const all = store.errors();
  const items = all.filter((e) => P.scope === 'all' ? true : P.scope === 'rewatch' ? (e.rewatch && !e.closed) : !e.closed)
    .sort((a, b) => (b.rewatch ? 1 : 0) - (a.rewatch ? 1 : 0) || (a.date || '').localeCompare(b.date || ''));
  const tierRank = { P: 0, S: 1, M: 2 };
  let groups;
  if (P.group === 'cat') {
    groups = CATEGORIES.map((c) => ({ key: c, title: c, items: items.filter((e) => (e.cat || CATEGORIES[0]) === c) })).filter((g) => g.items.length);
  } else {
    const ids = [...new Set(items.map((e) => e.subj || ''))];
    ids.sort((a, b) => (a ? tierRank[tierOf(a, st.tiers)] : 9) - (b ? tierRank[tierOf(b, st.tiers)] : 9) || (a ? SUBJECT[a].name : 'zz').localeCompare(b ? SUBJECT[b].name : 'zz'));
    groups = ids.map((id) => ({ key: id, title: id ? SUBJECT[id].name : 'No subject', tier: id ? tierOf(id, st.tiers) : null, items: items.filter((e) => (e.subj || '') === id) }));
  }
  const rw = items.filter((e) => e.rewatch && !e.closed).length;
  const subjCount = new Set(items.map((e) => e.subj).filter(Boolean)).size;
  const left = diffDays(todayStr(), st.examDate);
  const scopeName = { open: 'Open misses', rewatch: 'To rewatch', all: 'All misses' }[P.scope];
  const cats = CATEGORIES.map((c) => [c, items.filter((e) => (e.cat || CATEGORIES[0]) === c).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  let n = 0;
  const row = (e) => { n += 1; const sub = P.group === 'cat' ? (e.subj ? short(e.subj) : '') : (e.cat || ''); return `<li class="${e.closed ? 'done' : ''}">
      <span class="pp-num">${n}</span><span class="pp-box" aria-hidden="true">${e.closed ? '✓' : ''}</span>
      <span class="pp-note">${esc(e.note || '(no note)')}</span>
      <span class="pp-meta">${e.rewatch && !e.closed ? '<em>Rewatch</em>' : ''}<span>${esc(sub)}</span>${e.date ? `<span>${label(e.date)}</span>` : ''}</span></li>`; };
  const seg = (k, opts) => `<div class="pv-seg" role="group">${opts.map(([v, l]) => `<button class="${P[k] === v ? 'on' : ''}" aria-pressed="${P[k] === v}" data-act="printf" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
  return `<div class="pv-wrap">
    <div class="pv-bar no-print">
      <a class="btn" href="#errors">${I.back}Back</a>
      ${seg('scope', [['open', 'Open'], ['rewatch', 'Rewatch'], ['all', 'All']])}
      ${seg('group', [['subject', 'By subject'], ['cat', 'By reason']])}
      <button class="btn p" data-act="doprint">Print / Save PDF</button>
      <p class="pv-hint">On iPhone or iPad: tap Print, then Save to Files (or Share) to get a PDF.</p>
    </div>
    <article class="paper">
      <header class="pp-head">
        <div><div class="pp-eyebrow">UKNPDPD Planner Baby</div><h1>Error log</h1>
          <div class="pp-sub">${scopeName} · ${label(todayStr(), { long: true })} ${parse(todayStr()).getUTCFullYear()}${left > 0 ? ` · ${left} days to the exam` : ''}</div></div>
        <div class="pp-stats"><div><b>${items.length}</b><span>items</span></div><div><b>${rw}</b><span>rewatch</span></div><div><b>${subjCount}</b><span>subjects</span></div></div>
      </header>
      ${cats.length ? `<div class="pp-cats">${cats.map(([c, k]) => `<span>${esc(c)} <b>${k}</b></span>`).join('')}</div>` : ''}
      ${groups.length ? groups.map((g) => `<section class="pp-sec">
        <h2>${g.tier ? `<i class="pp-dot ${g.tier}"></i>` : ''}<span>${esc(g.title)}</span>${g.tier ? `<small>${TIERS[g.tier]}</small>` : ''}<span class="pp-n">${g.items.length}</span></h2>
        <ol class="pp-list">${g.items.map(row).join('')}</ol></section>`).join('')
        : '<p class="pp-empty">Nothing here yet. Misses you log will show up on this page, grouped and ready to print.</p>'}
      <footer class="pp-foot">Tick each line once you can say the rule without looking.</footer>
    </article></div>`;
}

// ---------- Settings ----------
function viewSettings() {
  const st = settings(); const P = plan();
  const c = P.reduce((a, d) => { a[d.type] = (a[d.type] || 0) + 1; return a; }, {});
  const row = (id, lbl, hint, type, val, extra = '') => `<div class="srow"><div class="sl"><label for="${id}">${lbl}</label>${hint ? `<span>${hint}</span>` : ''}</div><input id="${id}" type="${type}" data-in="set-${id}" value="${esc(val)}" ${extra}></div>`;
  const tp = themePref();
  const acct = store.mode === 'cloud' && store.user
    ? `<div class="srow"><div class="sl"><span class="lbl">Signed in</span><span>${esc(store.user.email)}</span></div>${syncBadge().replace('sync-label', '')}</div>
       <div class="srow btns"><button class="btn" data-act="syncnow">Sync now</button><button class="btn" data-act="signout">Sign out</button></div>`
    : store.configured ? `<div class="srow"><div class="sl"><span class="lbl">This device only</span><span>Sign in to sync your phone, iPad and laptop.</span></div><button class="btn p" data-act="signout">Sign in</button></div>`
      : `<div class="banner warn" style="margin:0">Supabase isn't connected, so data stays on this device. Add your Project URL and key to js/config.js.</div>`;
  const groups = ['P', 'S', 'M'].map((k) => {
    const list = SUBJECTS.filter((x) => tierOf(x.id, st.tiers) === k);
    return `<div class="tgroup"><div class="tgh"><span class="chip ${k}"><i></i>${TIERS[k]}</span><span class="meta">${list.length} subject${list.length === 1 ? '' : 's'}</span></div>
      ${list.map((x) => `<div class="srow tight"><span class="nm">${esc(x.name)}</span>${tierSelect(x.id)}</div>`).join('') || '<div class="meta" style="padding:8px 0">None</div>'}</div>`;
  }).join('');
  return `<section class="hero"><div><div class="eyebrow">Settings</div><h1 class="h1">Your plan</h1></div></section>
  <div class="settings">
    <div class="col">
      <section class="card"><span class="ttl">Appearance</span>
        <div class="srow"><div class="sl"><span class="lbl">Theme</span><span>Saved on this device</span></div>
          <div class="segk sm" role="radiogroup" aria-label="Theme">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<label><input type="radio" name="theme" value="${v}" data-in="themeset" ${tp === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
      </section>
      <section class="card"><span class="ttl">Exam</span>
        ${row('examDate', 'Exam date', 'The 7-day taper follows it', 'date', st.examDate)}
        ${row('examTime', 'CBT start time', 'Used by the countdown', 'time', st.examTime || '07:00')}
        ${row('officialTO', 'Official Try Out', 'Light day before, deep review after', 'date', st.officialTO || '')}
        ${row('osceDate', 'OSCE date', 'Prep days run from the day after the CBT', 'date', st.osceDate || '')}
        ${row('osceTime', 'OSCE start time', 'The countdown switches to it after the CBT', 'time', st.osceTime || '07:00')}
      </section>
      <section class="card"><span class="ttl">Phases</span>
        ${row('materialEnd', 'Lectures end', 'Practice-only after this', 'date', st.materialEnd)}
        ${row('ramadanStart', 'Ramadan starts', 'Days switch to ~6 h', 'date', st.ramadanStart)}
        ${row('ramadanEnd', 'Ramadan ends', '', 'date', st.ramadanEnd)}
      </section>
      <section class="card"><span class="ttl">Targets</span>
        ${row('toQuestions', 'TO questions', '', 'number', st.toQuestions, 'inputmode="numeric" min="1"')}
        ${row('toMinutes', 'TO minutes', '', 'number', st.toMinutes, 'inputmode="numeric" min="1"')}
        ${row('ankiTarget', 'Cards per day', mc.connected ? 'Only used when Medcards can’t be reached' : 'Full study days', 'number', st.ankiTarget, 'inputmode="numeric" min="0"')}
        <p class="meta" style="margin:0">${P.length} days · ${c.lecture || 0} lecture · ${c.practice || 0} practice · ${c.review || 0} review · ${c.to || 0} TO · ${c.drill || 0} drill · ${c.light || 0} light${c.osce ? ` · ${c.osce} OSCE prep` : ''}</p>
        ${Object.keys(st.overrides || {}).length ? '<button class="btn" data-act="clearov" style="align-self:flex-start">Undo all day changes</button>' : ''}
      </section>
      ${medcardsCard()}
    </div>
    <div class="col">
      <section class="card"><div class="card-h"><span class="ttl">Subject tiers</span><span class="meta">You can also change these on Today and Stats</span></div>${gapNote()}${groups}</section>
      <section class="card"><span class="ttl">Account and sync</span>${acct}</section>
      <section class="card"><span class="ttl">Backup</span>
        <div class="srow"><div class="sl"><span class="lbl">Your data as a file</span><span>Download or restore everything</span></div>
          <div class="btns"><button class="btn" data-act="export">Export</button><label class="btn" for="importfile">Import</label><input id="importfile" type="file" accept="application/json,.json" class="hidden" data-in="import"></div></div>
      </section>
      <section class="card danger-zone"><span class="ttl">Reset</span>
        <div class="srow"><div class="sl"><span class="lbl">Delete all logs</span><span>Logged days and errors. Settings and tiers stay.</span></div>
          ${ui.confirmReset ? '<div class="btns"><button class="btn danger" data-act="resetyes">Yes, delete</button><button class="btn" data-act="resetno">Cancel</button></div>' : '<button class="btn danger" data-act="reset">Reset</button>'}</div>
      </section>
    </div>
  </div>`;
}

function medcardsCard() {
  if (!mc.available) return '';
  const s = mc.status(todayStr());
  const body = mc.connected
    ? `<div class="srow"><div class="sl"><span class="lbl">Connected</span><span>${esc(mc.email)}</span><span>${s ? `Today: ${s.done} of ${s.goal} cards` : 'Medcards can’t be reached right now. Everything works by hand until it can.'}${mc.waiting ? ` · ${mc.waiting} missed topic${mc.waiting > 1 ? 's' : ''} waiting to be sent` : ''}</span></div></div>
       <div class="srow btns"><a class="btn" href="${esc(mc.url)}" target="_blank" rel="noopener">Open Medcards</a><button class="btn" data-act="mcrefresh">Check now</button><button class="btn" data-act="mcoff">Disconnect</button></div>`
    : `<p class="meta" style="margin:0">${mc.expired ? 'Medcards signed you out. Sign in again to carry on.' : 'Sign in once with your Medcards account. The card step then ticks itself, and topics you miss come back first in Medcards.'}</p>
      ${ui.mcMsg ? `<div class="banner warn" style="margin:0" role="alert">${esc(ui.mcMsg)}</div>` : ''}
      <form id="mc-form" class="mcform"><div class="f"><label for="mc-email">Medcards email</label><input id="mc-email" name="email" type="email" autocomplete="username" value="${esc(ui.mcEmail ?? mc.email)}" required></div>
      <div class="f"><label for="mc-pass">Password</label><input id="mc-pass" name="password" type="password" autocomplete="current-password" required></div>
      <button class="btn p" type="submit" ${ui.mcBusy ? 'disabled' : ''}>${ui.mcBusy ? 'Connecting…' : 'Connect'}</button></form>`;
  return `<section class="card" id="mc-card"><span class="ttl">Medcards</span>${body}</section>`;
}

// ---------- sign in ----------
function viewSignIn(msg = '') {
  $app.innerHTML = `<main class="signin">
    <span class="logo" style="width:44px;height:44px;border-radius:12px">${I.check(22)}</span>
    <h1 class="h1" style="margin:0">UKNPDPD Planner <em class="baby">Baby</em></h1>
    <p class="note">Sign in to sync your phone and laptop.</p>
    ${msg ? `<div class="banner warn" style="margin:0">${msg}</div>` : ''}
    <form id="si-form" class="col" style="gap:12px">
      <div class="f"><label for="si-email">Email</label><input id="si-email" type="email" autocomplete="username" value="${esc(ui.email || '')}" required></div>
      <div class="f"><label for="si-pass">Password</label><input id="si-pass" type="password" autocomplete="current-password" required></div>
      <button class="btn p wide" type="submit" id="si-go">Sign in</button>
    </form>
    <button class="btn wide" id="si-local">Use on this device only</button>
    <p class="meta">Your account is the one you created in Supabase → Authentication → Users.</p></main>`;
  document.getElementById('si-form').onsubmit = async (ev) => {
    ev.preventDefault();
    ui.email = document.getElementById('si-email').value.trim();
    const btn = document.getElementById('si-go'); btn.disabled = true; btn.textContent = 'Signing in…';
    try { await store.signInPassword(ui.email, document.getElementById('si-pass').value); location.hash = '#today'; render(); refreshMedcards(); }
    catch (e) { viewSignIn(esc(/invalid/i.test(e.message || '') ? 'Wrong email or password.' : (e.message || 'Could not sign in. Check your connection.'))); }
  };
  document.getElementById('si-local').onclick = () => { store.useLocalOnly(); render(); };
}

// ---------- timer ----------
function tickTimer() {
  const el = document.getElementById('timer-left');
  if (!ui.timer || !el) return;
  const left = Math.max(0, ui.timer.end - Date.now());
  el.textContent = `${pad(Math.floor(left / 60000))}:${pad(Math.floor((left % 60000) / 1000))}`;
}
setInterval(() => {
  tickCountdown();
  if (!ui.timer) return;
  if (Date.now() >= ui.timer.end) { ui.timer = null; toast('Time is up.'); render(); return; }
  tickTimer();
}, 1000);

// ---------- events ----------
const intOrNull = (v) => { const n = parseInt(String(v).replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : null; };

$app.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, date = el.dataset.date; const st = settings();
  switch (act) {
    case 'step': {
      const key = el.dataset.key; const log = store.day(date); const done = { ...(log.done || {}) };
      done[key] = !done[key];
      const patch = { done };
      if (key === 'lec') { const d = dayOf(date); if (d && d.lecture) patch.lec = d.lecture.key; }
      writeDay(date, patch); break;
    }
    case 'carrydone': {
      const log = store.day(date); const done = { ...(log.done || {}), [el.dataset.key]: true };
      const patch = { done };
      if (el.dataset.key === 'lec') { const d = dayOf(date); if (d && d.lecture) patch.lec = d.lecture.key; }
      writeDay(date, patch); toast('Marked done.'); break;
    }
    case 'carrydrop': { const log = store.day(date); writeDay(date, { dropped: { ...(log.dropped || {}), [el.dataset.key]: true } }); toast('Dropped from carry-over.'); break; }
    case 'combine': {
      const days = S.combineSets(plan(), store.allDays(), todayStr(), materialize); if (!days) break;
      Object.entries(days).forEach(([d, patch]) => writeDay(d, patch)); toast('Combined into one mixed set.'); break;
    }
    case 'uncombine': Object.entries(S.combineSets.undo(store.allDays(), date)).forEach(([d, patch]) => writeDay(d, patch)); toast('The separate sets are back.'); break;
    case 'energy': { const v = +el.dataset.v; writeDay(date, { energy: +store.day(date).energy === v ? null : v }); break; }
    case 'logfor': {
      const pref = { kind: el.dataset.kind, subj: el.dataset.subj || undefined };
      if (window.innerWidth < 820) { ui.sheet = { date, ...pref }; render(); focusSheet(); break; }
      // Drop the form's remembered choices, or they would put the previous subject back.
      ui.pref[date] = pref; const old = $app.querySelector('#logcard form'); if (old) { old.remove(); if (ui.formSnap) delete ui.formSnap[formKey(old)]; }
      render();
      const card = document.getElementById('logcard');
      if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); const q = card.querySelector('input[name="c"]'); if (q) setTimeout(() => q.focus({ preventScroll: true }), 350); }
      break;
    }
    case 'sheet': ui.sheet = { date: todayStr() }; render(); focusSheet(); break;
    case 'sheetclose': ui.sheet = null; render(); break;
    case 'evdone': { const d = { ...(settings().eventsDone || {}) }; d[el.dataset.id] = !d[el.dataset.id]; if (!d[el.dataset.id]) delete d[el.dataset.id]; store.updateSettings({ eventsDone: d }); toast(d[el.dataset.id] ? 'Marked done.' : 'Marked not done.'); break; }
    case 'sheettab': ui.sheet = { ...ui.sheet, tab: el.dataset.v }; render(); focusSheet(); break;
    case 'print': location.hash = '#print'; break;
    case 'printf': ui.print[el.dataset.k] = el.dataset.v; render(); break;
    case 'doprint': window.print(); break;
    case 'swap': {
      const a = el.dataset.a, b = el.dataset.b; const before = dayOf(a);
      const swaps = [...(st.swaps || []), { a, b }];
      const skips = { ...(st.skips || {}) }; (before.subjects || []).forEach((id) => { skips[id] = (skips[id] || 0) + 1; });
      clearSnaps([a, b]); ui.anySubj = null; store.updateSettings({ swaps, skips });
      toast(`Swapped. ${dayName(before)} is now on ${label(b)} and locked there.`); break;
    }
    case 'unswap': {
      const swaps = (st.swaps || []).filter((x) => x.a !== date && x.b !== date);
      const pair = (st.swaps || []).find((x) => x.a === date || x.b === date);
      if (pair) clearSnaps([pair.a, pair.b]);
      store.updateSettings({ swaps }); toast('Swap undone.'); break;
    }
    case 'mode': {
      const d = dayOf(date); const modes = { ...(st.modes || {}) };
      modes[date] = { mode: el.dataset.v, ...(el.dataset.v === 'questions' ? { subj: el.dataset.subj || ui.modeSubj || (d.subjects || [])[0] || 'CARD' } : {}) };
      const buf = nextBuffer(date); clearSnaps([date, buf].filter(Boolean));
      store.updateSettings({ modes }); ui.modeSubj = null; ui.anySubj = null;
      toast(el.dataset.v === 'to' ? 'Today is a TO day.' : el.dataset.v === 'light' ? 'Today is a light day.' : 'Questions only today.'); break;
    }
    case 'unmode': {
      const modes = { ...(st.modes || {}) }; const d = dayOf(date); delete modes[date];
      clearSnaps([date, d && d.displacedTo].filter(Boolean)); store.updateSettings({ modes }); toast('Back to the original plan.'); break;
    }
    case 'topicadd': addTopicMiss(el.closest('.ts'), el.dataset.id); break;
    case 'topicnote': {
      const q = el.closest('.ts').querySelector('.ts-q'); const note = q.value.trim(); const on = el.closest('.ts').dataset.date;
      store.addError({ note, subj: '', cat: CATEGORIES[0], rewatch: false, date: on, closed: false });
      q.value = ''; ui.topicQ = ''; paintTopics(el.closest('.ts')); toast('Saved as a note.'); break;
    }
    case 'topicundo': store.deleteError(el.dataset.id); paintAdded(); break;
    case 'mcgo': ev.preventDefault(); location.hash = '#settings'; setTimeout(() => { const card = document.getElementById('mc-card'); if (card) card.scrollIntoView({ block: 'center' }); const i = document.getElementById(mc.email ? 'mc-pass' : 'mc-email'); if (i) i.focus({ preventScroll: true }); }, 60); break;
    case 'mcoff': await mc.disconnect(); toast('Medcards disconnected on this device.'); break;
    case 'mcrefresh': await refreshMedcards(); toast(mc.problem ? 'Medcards can’t be reached right now.' : 'Up to date.'); break;
    case 'theme': setTheme(effectiveTheme() === 'dark' ? 'light' : 'dark'); break;
    case 'timer': {
      if (ui.timer && ui.timer.key === el.dataset.key) ui.timer = null;
      else ui.timer = { key: el.dataset.key, end: Date.now() + (+el.dataset.min) * 60000 };
      render(); break;
    }
    case 'delset': { const sets = [...S.daySets(store.day(date))]; sets.splice(+el.dataset.i, 1); writeDay(date, { sets }); break; }
    case 'accept': case 'dismiss': {
      const key = el.dataset.key;
      const s = suggestionList().find((x) => x.key === key);
      const patch = { dismissed: { ...(st.dismissed || {}), [key]: true } };
      if (act === 'accept' && s) {
        if (s.accept.kind === 'tier') Object.assign(patch, tierPatch(s.accept.subj, s.accept.tier));
        if (s.accept.kind === 'qFactor') { const ov = { ...(st.overrides || {}) }; s.accept.dates.forEach((dd) => { ov[dd] = { ...(ov[dd] || {}), qFactor: s.accept.f }; }); patch.overrides = ov; }
      }
      store.updateSettings(patch);
      if (act === 'accept' && s && s.accept.kind !== 'ack') toast(s.accept.kind === 'tier' ? tierToast(s.accept.subj) : 'Plan updated.');
      break;
    }
    case 'ovtype': { const ov = { ...(st.overrides || {}) }; ov[date] = { type: el.dataset.v }; store.updateSettings({ overrides: ov }); toast('Day changed.'); break; }
    case 'ovreset': { const ov = { ...(st.overrides || {}) }; delete ov[date]; store.updateSettings({ overrides: ov, keepDays: (st.keepDays || []).filter((d) => d !== date) }); break; }
    case 'clearov': store.updateSettings({ overrides: {}, keepDays: (st.keepDays || []).filter((d) => !(st.overrides || {})[d]) }); toast('Day changes undone.'); break;
    case 'recall': {
      const e = store.errors().find((x) => x.id === el.dataset.id);
      if (e) { store.updateError(e.id, { rc: S.recallNext(e.rc, el.dataset.ok === '1', todayStr()) }); }
      toast(el.dataset.ok === '1' ? 'Nice. It comes back in 3 days or more.' : 'It comes back tomorrow.'); break;
    }
    case 'recallmore': ui.recall.extra = (ui.recall.extra || 0) + 3; render(); break;
    case 'errdraftrw': ui.errDraft.rewatch = !ui.errDraft.rewatch; render(); break;
    case 'adderr': {
      const d = ui.errDraft;
      if (!(d.note || '').trim()) { toast('Write the rule first.'); return; }
      store.addError({ note: d.note.trim(), subj: d.subj || '', cat: d.cat || CATEGORIES[0], rewatch: !!d.rewatch, date: todayStr(), closed: false });
      ui.errDraft = { subj: d.subj, cat: d.cat }; toast('Added to error log.'); break;
    }
    case 'errtoggle': { const e = store.errors().find((x) => x.id === el.dataset.id); if (e) store.updateError(e.id, { closed: !e.closed }); break; }
    case 'errrw': { const e = store.errors().find((x) => x.id === el.dataset.id); if (e) store.updateError(e.id, { rewatch: !e.rewatch }); break; }
    case 'errdel': store.deleteError(el.dataset.id); break;
    case 'erredit': ui.editErr = el.dataset.id; ui.editVals = {}; render(); setTimeout(() => { const i = document.getElementById('ee-note'); if (i) i.focus(); }, 30); break;
    case 'erreditcancel': ui.editErr = null; ui.editVals = null; render(); break;
    case 'errf': ui.err[el.dataset.k] = el.dataset.v === '1'; render(); break;
    case 'syncnow': await store.sync(); toast(store.status === 'idle' ? 'Synced.' : 'Sync didn’t finish. It will retry.'); render(); break;
    case 'signout': await store.signOut(); break;
    case 'export': { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([store.exportJSON()], { type: 'application/json' })); a.download = `uknpdpd-planner-baby-${todayStr()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); break; }
    case 'reset': ui.confirmReset = true; render(); break;
    case 'resetno': ui.confirmReset = false; render(); break;
    case 'resetyes': ui.confirmReset = false; await store.resetAll(); toast('All logs deleted.'); render(); break;
  }
});

$app.addEventListener('input', (ev) => {
  const el = ev.target; const k = el.dataset.in; if (!k) return;
  if (k && k.startsWith('ee-')) { (ui.editVals || (ui.editVals = {}))[k.slice(3)] = el.value; return; }
  if (k === 'errNote') ui.errDraft.note = el.value;
  if (k === 'topicq') { ui.topicQ = el.value; paintTopics(el.closest('.ts')); }
});
// Keep the search box focused while a topic or Undo is tapped: the next one can be typed straight away.
$app.addEventListener('mousedown', (ev) => { if (ev.target.closest('.ts-res, .ts-add .undo')) ev.preventDefault(); });
$app.addEventListener('focusin', (ev) => { if (ev.target.matches('.ts-q')) paintTopics(ev.target.closest('.ts')); });
$app.addEventListener('focusout', (ev) => { if (ev.target.matches('.ts-q')) setTimeout(() => { if (ev.target.isConnected) paintTopics(ev.target.closest('.ts')); }, 0); });
$app.addEventListener('toggle', (ev) => { if (ev.target.matches('.typed')) ui.typedOpen = ev.target.open; }, true);
$app.addEventListener('change', async (ev) => {
  const el = ev.target;
  const form = el.closest && el.closest('form.logform');
  if (form && form.classList.contains('missform')) { if (el.name === 'subj') form.dataset.other = el.value === '__other' ? '1' : '0'; return; }
  if (form) {
    // Log form: update its look without re-rendering, so typing is never interrupted.
    if (el.name === 'kind') { form.dataset.kind = el.value; const q = form.querySelector('input[name="q"]'); q.placeholder = el.value === 'to' ? q.dataset.phTo : q.dataset.phSet; }
    if (el.name === 'subj') form.dataset.other = el.value === '__other' ? '1' : '0';
    return;
  }
  const k = el.dataset.in; if (!k) return; const date = el.dataset.date;
  if (k === 'tier') { store.updateSettings(tierPatch(el.dataset.id, el.value)); el.blur(); toast(tierToast(el.dataset.id)); return; }
  if (k === 'themeset') { setTheme(el.value); return; }
  if (k === 'modesubj') { ui.modeSubj = el.value; el.blur(); return; }
  if (k && k.startsWith('ee-')) { (ui.editVals || (ui.editVals = {}))[k.slice(3)] = el.value; return; }
  if (k === 'anysubj') {
    ui.anySubj = el.value || null; el.blur(); render();
    const on = el.type === 'radio' && $app.querySelector('.anysubj input:checked'); if (on) on.focus({ preventScroll: true }); // arrow keys go on from here
    return;
  }
  if (k === 'anki') { writeDay(date, { anki: intOrNull(el.value) }); el.blur(); }
  else if (k === 'backlog') { writeDay(date, { backlog: intOrNull(el.value) }); el.blur(); }
  else if (k === 'errSubj') ui.errDraft.subj = el.value;
  else if (k === 'errCat') ui.errDraft.cat = el.value;
  else if (k === 'errFilterSubj') { ui.err.subj = el.value; el.blur(); render(); }
  else if (k === 'ov-s1' || k === 'ov-s2') {
    const st = settings(); const ov = { ...(st.overrides || {}) }; const day = dayOf(date);
    ov[date] = { ...(ov[date] || {}), type: 'drill', s1: day.subjects[0], s2: day.subjects[1], [k.slice(3)]: el.value };
    store.updateSettings({ overrides: ov });
  } else if (k.startsWith('set-')) {
    const id = k.slice(4); let v = el.value;
    if (['toQuestions', 'toMinutes', 'ankiTarget'].includes(id)) { v = intOrNull(v); if (!v) return; }
    else if (id === 'examTime' || id === 'osceTime') { if (!/^\d{2}:\d{2}$/.test(v)) return; }
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    if (id === 'examDate' && v <= settings().materialEnd) { toast('The exam date must be after the lectures end.'); return; }
    if (id === 'osceDate' && v <= settings().examDate) { toast('The OSCE must come after the CBT.'); return; }
    store.updateSettings({ [id]: v }); toast('Saved. The plan has been rebuilt.');
  } else if (k === 'import') {
    const file = el.files && el.files[0]; if (!file) return;
    try { store.importJSON(await file.text()); toast('Backup restored.'); } catch (e) { toast(e.message); }
  }
});
$app.addEventListener('keydown', (ev) => {
  const el = ev.target; if (!el.dataset) return;
  const k = el.dataset.in;
  if (k === 'topicq') {
    const box = el.closest('.ts'); const opts = [...box.querySelectorAll('.ts-res button')]; const at = opts.findIndex((o) => o.classList.contains('on'));
    if (ev.key === 'Enter') { ev.preventDefault(); if (at >= 0) addTopicMiss(box, opts[at].dataset.id); }
    else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && at >= 0) { ev.preventDefault(); paintTopics(box, (at + (ev.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length); }
    else if (ev.key === 'Escape' && el.value) { ev.preventDefault(); ev.stopPropagation(); el.value = ''; ui.topicQ = ''; paintTopics(box); }
    return;
  }
  if (ev.key !== 'Enter') return;
  if (k === 'errNote') { ev.preventDefault(); el.blur(); const b = $app.querySelector('[data-act="adderr"]'); if (b) b.click(); }
  else if (k === 'anki' || k === 'backlog') { ev.preventDefault(); el.blur(); }
});

$app.addEventListener('submit', (ev) => {
  const f = ev.target;
  if (f.id === 'mc-form') {
    ev.preventDefault(); const email = f.elements.email.value.trim(), password = f.elements.password.value;
    if (document.activeElement) document.activeElement.blur();
    Object.assign(ui, { mcEmail: email, mcMsg: '', mcBusy: true }); render();
    mc.signIn(email, password).then(() => toast('Medcards connected.'), (e) => { ui.mcMsg = /invalid/i.test(e.message || '') ? 'Wrong email or password.' : 'Could not sign in. Check your connection.'; }).finally(() => { ui.mcBusy = false; render(); });
    return;
  }
  if (f.matches && f.matches('form.missform')) {
    ev.preventDefault();
    const fd = new FormData(f);
    const note = (fd.get('note') || '').trim();
    if (!note) { toast('Write what to review first.'); f.elements.note.focus(); return; }
    let subj = fd.get('subj') || '__other'; if (subj === '__other') subj = fd.get('subjOther') || '';
    const cat = fd.get('cat') || CATEGORIES[0];
    ui.missPref = { subj: fd.get('subj') || undefined, subjOther: fd.get('subjOther') || '', cat };
    f.elements.note.value = ''; f.elements.rw.checked = false;
    if (document.activeElement) document.activeElement.blur();
    store.addError({ note, subj, cat, rewatch: !!fd.get('rw'), date: f.dataset.date, closed: false });
    toast('Added to error log.'); render();
    if (f.dataset.sheet) focusSheet(); else if (window.innerWidth >= 820) { const i = $app.querySelector('.missform.quick input[name="note"]'); if (i) i.focus({ preventScroll: true }); }
    return;
  }
  if (f.matches && f.matches('form.erredit')) {
    ev.preventDefault();
    const v = ui.editVals || {}; const e = store.errors().find((x) => x.id === f.dataset.id);
    const note = (v.note ?? (e && e.note) ?? '').trim();
    if (!note) { toast('The note can’t be empty.'); return; }
    if (document.activeElement) document.activeElement.blur();
    store.updateError(f.dataset.id, { note, subj: v.subj ?? e.subj ?? '', cat: v.cat ?? e.cat });
    ui.editErr = null; ui.editVals = null; toast('Saved.'); return;
  }
  if (!f.matches || !f.matches('form.logform')) return;
  ev.preventDefault();
  const st = settings(); const date = f.dataset.date; const day = dayOrFree(date);
  const fd = new FormData(f);
  const isTO = fd.get('kind') === 'to';
  const q = intOrNull(fd.get('q')) ?? (isTO ? st.toQuestions : null); const c = intOrNull(fd.get('c'));
  if (!q || c === null) { toast('Enter how many questions and how many you got right.'); return; }
  if (c > q) { toast('Correct can’t be more than the number of questions.'); return; }
  let subj = isTO ? '' : (fd.get('subj') || '__other');
  if (subj === '__other') subj = fd.get('subjOther') || '';
  const bank = fd.get('bank') || '';
  const log = store.day(date);
  const sets = [...S.daySets(log), { kind: isTO ? 'to' : 'set', q, c, subj, bank }];
  const done = { ...(log.done || {}) };
  const stepKey = isTO ? 'to' : subj ? `q:${subj}` : null;
  if (stepKey && day.steps.some((x) => x.key === stepKey)) done[stepKey] = true;
  ui.pref[date] = { kind: isTO ? 'to' : 'set', subj: fd.get('subj') || undefined, subjOther: fd.get('subjOther') || '', bank };
  f.elements.q.value = ''; f.elements.c.value = '';
  if (ui.formSnap) delete ui.formSnap[formKey(f)];
  if (document.activeElement) document.activeElement.blur();
  if (f.dataset.sheet) ui.sheet = null;
  writeDay(date, { sets, done });
  toast(`Saved ${c}/${q} · ${S.pct(c, q)}%${isTO ? ' TO' : ''}`);
});
function focusSheet() { setTimeout(() => { const i = document.querySelector('.sheet input[name="c"], .sheet .ts-q, .sheet input[name="note"]'); if (i && window.innerWidth >= 900) i.focus(); }, 60); }
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && ui.sheet) { ui.sheet = null; render(); } });

window.addEventListener('hashchange', () => { window.scrollTo(0, 0); ui.sheet = null; render(); });
// One-time plan updates, after the cloud copy is in.
function migrate() {
  if (!store.ready || migrating) return;
  if ((store.settings().planVersion || 1) >= PLAN_VERSION) return;
  migrating = true;
  if ((store.settings().planVersion || 1) < 2) toFinalTimeline();
  // Version 3: drill days in place of TOs, first TO on 2 Jan. Version 4: Kompre week. Days you changed yourself stay yours.
  const cur = store.settings();
  const kept = touchedDays(cur);
  const keepDays = [...new Set([...(cur.keepDays || []), ...kept])];
  store.updateSettings({ keepDays, planVersion: PLAN_VERSION });
  migrating = false;
  setTimeout(() => toast(`Plan updated: Kompre practice 3–5 Jan, Kompre on Wed 6 Jan.${kept.length ? ` The ${kept.length > 1 ? `${kept.length} days` : 'day'} you changed yourself stayed the same.` : ''}`), 400);
}
// Version 2: the final UKNPDPD timeline (CBT 14 Feb 07:00, OSCE 20 Feb).
function toFinalTimeline() {
  const cur = store.settings();
  // Keep your swaps, day changes and overrides only where the day itself is unchanged by the new dates.
  const bare = { ...cur, swaps: [], modes: {}, overrides: {} };
  const oldP = buildPlan({ ...DEFAULT_SETTINGS, fullTimeStart: '2026-12-25', materialEnd: '2027-01-17', examDate: '2027-02-28', examTime: '08:00', officialTO: '', osceDate: '', firstTO: '2026-01-01', ...bare });
  const newP = buildPlan({ ...DEFAULT_SETTINGS, ...bare, ...TIMELINE_V2 });
  const key = (d) => d && JSON.stringify([d.type, d.subjects || [], d.lecture ? d.lecture.key : null, !!d.locked]);
  const o = Object.fromEntries(oldP.map((d) => [d.date, key(d)])), n = Object.fromEntries(newP.map((d) => [d.date, key(d)]));
  const same = (dt) => o[dt] && o[dt] === n[dt];
  const swaps = (cur.swaps || []).filter((x) => same(x.a) && same(x.b));
  const modes = Object.fromEntries(Object.entries(cur.modes || {}).filter(([dt]) => same(dt)));
  const overrides = Object.fromEntries(Object.entries(cur.overrides || {}).filter(([dt]) => same(dt)));
  store.updateSettings({ ...TIMELINE_V2, swaps, modes, overrides });
}
let migrating = false;
store.subscribe(() => { migrate(); render(); mc.queue(); });

(async () => {
  const { needsSignIn } = await store.init();
  migrate();
  if (needsSignIn) viewSignIn(); else render();
  setInterval(() => { if (route().view === 'today' && !ui.timer) render(); if (document.visibilityState === 'visible') refreshMedcards(); }, 5 * 60 * 1000);
  refreshMedcards();
  window.addEventListener('online', refreshMedcards);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshMedcards(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
})();

// Analytics, carry-over, lecture progress, weekly recap and suggestion rules.
// Pure functions over the plan and the logs.
import { SUBJECT, SUBJECTS, LECTURE_PARTS, TIERS, tierOf, addDays, weekStart, label, diffDays } from './schedule.js';

export const PASS_MARK = 66.38; // MCQs-CBT pass mark, Feb 2026 period (reference line only)
export const TARGET = 92;

export const pct = (c, q) => (q > 0 ? Math.round((c / q) * 1000) / 10 : null);
export const daySets = (log) => (Array.isArray(log && log.sets) ? log.sets : []);
export function dayTotals(log) {
  let q = 0, c = 0;
  daySets(log).forEach((s) => { q += +s.q || 0; c += +s.c || 0; });
  return { q, c, acc: pct(c, q) };
}
export const isDone = (log, key) => !!(log && log.done && log.done[key]);
export function stepsDone(day, log) { return day.steps.filter((s) => isDone(log, s.key)); }
export function hoursDone(day, log) { return stepsDone(day, log).reduce((n, s) => n + s.hours, 0); }
export function required(day) { return day.steps.filter((s) => !s.optional); }

export function allSets(logs) {
  const out = [];
  Object.keys(logs).sort().forEach((date) => daySets(logs[date]).forEach((s) => out.push({ ...s, date })));
  return out;
}
export function toResults(logs) {
  return allSets(logs).filter((s) => s.kind === 'to' && +s.q > 0).map((s) => ({ date: s.date, q: +s.q, c: +s.c, acc: pct(+s.c, +s.q), src: s.bank || '' }));
}

export function subjectStats(logs, tiers = {}) {
  const by = {};
  SUBJECTS.forEach((s) => { by[s.id] = { id: s.id, tier: tierOf(s.id, tiers), q: 0, c: 0, sets: [], last: null }; });
  allSets(logs).filter((s) => s.kind !== 'to' && s.subj && by[s.subj]).forEach((s) => {
    const b = by[s.subj]; b.q += +s.q || 0; b.c += +s.c || 0; b.sets.push(s); b.last = s.date;
  });
  return Object.values(by).map((b) => {
    const recent = b.sets.slice(-4);
    const rq = recent.reduce((n, s) => n + (+s.q || 0), 0), rc = recent.reduce((n, s) => n + (+s.c || 0), 0);
    const lastTwo = b.sets.slice(-2);
    const lastTwoHigh = lastTwo.length === 2 && lastTwo.every((s) => pct(+s.c, +s.q) >= 85) && lastTwo[0].date !== lastTwo[1].date;
    return { ...b, acc: pct(b.c, b.q), rolling: recent.length >= 2 ? pct(rc, rq) : null, nSets: b.sets.length, lastTwoHigh };
  });
}
export function weakestIds(logs, tiers) {
  return subjectStats(logs, tiers).filter((s) => s.rolling !== null).sort((a, b) => a.rolling - b.rolling).map((s) => s.id);
}

// ---------- lecture progress ----------
export function lectureProgress(plan, logs, materialize) {
  const done = new Set();
  const when = {};
  plan.forEach((pd) => {
    const log = logs[pd.date] || {};
    const d = materialize ? materialize(pd, log) : pd;
    d.steps.forEach((s) => { if (s.lecture) { when[s.lecture] = when[s.lecture] || pd.date; if (isDone(log, s.key)) done.add(s.lecture); } });
    if (log.lec && log.done && log.done.lec) done.add(log.lec);
  });
  const bySubj = {};
  LECTURE_PARTS.forEach((p) => {
    const b = bySubj[p.id] || (bySubj[p.id] = { id: p.id, parts: [], done: 0 });
    const d = done.has(p.key);
    b.parts.push({ ...p, done: d, date: when[p.key] });
    if (d) b.done++;
  });
  return { bySubj, done: done.size, total: LECTURE_PARTS.length, when, isDone: (k) => done.has(k), hoursDone: LECTURE_PARTS.filter((p) => done.has(p.key)).reduce((n, p) => n + p.hours, 0), hoursTotal: LECTURE_PARTS.reduce((n, p) => n + p.hours, 0) };
}

// ---------- week goals ----------
export function weekGoals(plan, logs, today, materialize) {
  const ws = weekStart(today), we = addDays(ws, 6);
  const lp = lectureProgress(plan, logs, materialize);
  let lecPlanned = 0, lecDone = 0, qPlanned = 0, q = 0, toPlanned = 0, tos = 0;
  plan.filter((d) => d.date >= ws && d.date <= we).forEach((pd) => {
    const log = logs[pd.date] || {}; const d = materialize(pd, log);
    d.steps.forEach((s) => { if (s.lecture) { lecPlanned++; if (lp.isDone(s.lecture)) lecDone++; } });
    if (d.type === 'to') toPlanned++;
    qPlanned += Math.round(((d.targets.q[0] || 0) + (d.targets.q[1] || 0)) / 2);
    daySets(log).forEach((s) => { q += +s.q || 0; if (s.kind === 'to') tos++; });
  });
  // lecture parts whose day has passed but that aren't watched yet
  const behind = LECTURE_PARTS.filter((p) => lp.when[p.key] && lp.when[p.key] < today && !lp.isDone(p.key)).length; // only shown on the real Today
  return { ws, we, lecPlanned, lecDone, qPlanned, q, toPlanned, tos, behind };
}

// ---------- carry-over: unfinished important steps from the last 14 days ----------
const CARRY_KINDS = new Set(['lecture', 'rewatch', 'practice', 'to']);
export function carryOver(plan, logs, today, materialize) {
  const out = [];
  plan.forEach((pd) => {
    if (pd.date >= today || diffDays(pd.date, today) > 14) return;
    const log = logs[pd.date] || {};
    const day = materialize(pd, log);
    day.steps.forEach((s) => {
      if (!CARRY_KINDS.has(s.kind) || s.optional || s.noCarry || isDone(log, s.key) || (log.dropped && log.dropped[s.key])) return;
      out.push({ date: pd.date, key: s.key, title: s.title, hours: s.hours, kind: s.kind, lecture: s.lecture, subj: s.subj });
    });
  });
  openCombos(logs, today).forEach(([date, c]) => out.push({ date, key: 'combo', title: `Mixed questions${c.subjects.length ? ` · ${c.subjects.map((id) => SUBJECT[id].short).join(', ')}` : ''}`, hours: c.hours, kind: 'combo', subjects: c.subjects, q: c.q, count: c.items.length }));
  const rank = { lecture: 0, combo: 1 }; // a missed lecture first: its questions make no sense before it
  return out.sort((a, b) => (rank[a.kind] ?? 2) - (rank[b.kind] ?? 2));
}
// Older question sets joined into one short mixed set. It is saved in the log of the day you made it: { items, subjects, q, hours }.
const openCombos = (logs, today) => Object.keys(logs).sort().filter((d) => d <= today && diffDays(d, today) <= 14 && logs[d].combo && !isDone(logs[d], 'combo') && !(logs[d].dropped || {}).combo).map((d) => [d, logs[d].combo]);
// Returns what to save per day, or null when there is nothing to join.
export function combineSets(plan, logs, today, materialize) {
  const sets = carryOver(plan, logs, today, materialize).filter((x) => x.kind === 'practice');
  const open = (openCombos(logs, today).find(([d]) => d === today) || [])[1];
  if (sets.length < (open ? 1 : 2)) return null;
  const items = [...(open ? open.items : []), ...sets.map(({ date, key }) => ({ date, key }))];
  const subjects = SUBJECTS.map((s) => s.id).filter((id) => (open && open.subjects.includes(id)) || sets.some((x) => x.subj === id));
  const q = Math.min(60, Math.max(30, subjects.length * 10));
  const out = {};
  sets.forEach((x) => { out[x.date] = { dropped: { ...((out[x.date] || logs[x.date] || {}).dropped || {}), [x.key]: true } }; });
  const log = logs[today] || {};
  out[today] = { combo: { items, subjects, q, hours: Math.round((q / 60) * 4) / 4 }, done: { ...(log.done || {}), combo: false }, dropped: { ...(log.dropped || {}), combo: false } };
  return out;
}
combineSets.undo = (logs, date) => {
  const out = {};
  logs[date].combo.items.forEach((x) => { const dropped = { ...((out[x.date] || logs[x.date] || {}).dropped || {}) }; delete dropped[x.key]; out[x.date] = { dropped }; });
  out[date] = { ...(out[date] || {}), combo: null };
  return out;
};
// The next Saturday practice day or Sunday light day, where carried items fit best.
export function nextCatchUp(plan, today) {
  const d = plan.find((x) => x.date >= today && (x.type === 'light' || x.type === 'practice'));
  return d ? d.date : null;
}

// ---------- weekly summary / recap ----------
export function weekSummary(plan, logs, anyDate, today, materialize, errors = []) {
  const ws = weekStart(anyDate), we = addDays(ws, 6);
  const days = plan.filter((d) => d.date >= ws && d.date <= we);
  let planned = 0, doneN = 0, hours = 0, q = 0, c = 0, tos = 0, tosPlanned = 0, anki = 0;
  days.forEach((pd) => {
    const log = logs[pd.date] || {};
    const d = materialize(pd, log);
    if (d.type === 'to') tosPlanned++;
    if (d.date <= today) { planned += required(d).length; doneN += required(d).filter((s) => isDone(log, s.key)).length; }
    hours += hoursDone(d, log);
    const t = dayTotals(log); q += t.q; c += t.c;
    tos += daySets(log).filter((s) => s.kind === 'to').length;
    anki += +log.anki || 0;
  });
  const wkSets = {};
  days.forEach((d) => daySets(logs[d.date]).filter((s) => s.kind !== 'to' && s.subj).forEach((s) => { const b = wkSets[s.subj] || (wkSets[s.subj] = { q: 0, c: 0 }); b.q += +s.q; b.c += +s.c; }));
  const weakest = Object.entries(wkSets).map(([id, v]) => ({ id, acc: pct(v.c, v.q), q: v.q })).sort((a, b) => a.acc - b.acc).slice(0, 3);
  const rewatchOpen = errors.filter((e) => e.rewatch && !e.closed).length;
  return { ws, we, planned, done: doneN, hours, adherence: planned ? Math.round((doneN / planned) * 100) : null, q, c, acc: pct(c, q), tos, tosPlanned, anki, weakest, rewatchOpen };
}

export function weeklySeries(plan, logs, today) {
  if (!plan.length) return [];
  const out = [];
  for (let ws = weekStart(plan[0].date); ws <= weekStart(plan[plan.length - 1].date); ws = addDays(ws, 7)) {
    if (ws > today) break;
    let q = 0, c = 0;
    for (let i = 0; i < 7; i++) daySets(logs[addDays(ws, i)]).filter((s) => s.kind !== 'to').forEach((s) => { q += +s.q || 0; c += +s.c || 0; });
    out.push({ ws, q, acc: pct(c, q) });
  }
  return out;
}

// ---------- suggestions ----------
// ownDay(id): the date of the review or drill day a subject would get as Priority, or null when none is free.
export function suggestions(plan, logs, settings, today, materialize, { ownDay = () => null, gaps = [], errors = [] } = {}) {
  const out = [];
  const dismissed = settings.dismissed || {};
  const tiers = settings.tiers || {};
  const wk = weekStart(today);
  const ex = plan.find((d) => d.type === 'exam'); const exam = ex ? ex.date : plan.length ? plan[plan.length - 1].date : today;

  // 1. Tier moves from rolling accuracy.
  subjectStats(logs, tiers).forEach((s) => {
    if (s.rolling === null) return;
    let to = null, why = '';
    if (s.rolling < 70 && s.tier !== 'P') { to = 'P'; why = `is at <b>${Math.round(s.rolling)}%</b> over its last ${Math.min(s.nSets, 4)} sets`; }
    else if (s.lastTwoHigh && s.tier !== 'M') { to = 'M'; why = 'scored <b>85%+</b> on two separate days'; }
    else if (s.tier === 'P' && s.nSets >= 3 && s.rolling >= 78 && s.rolling < 85) { to = 'S'; why = `is up to <b>${Math.round(s.rolling)}%</b>`; }
    if (!to) return;
    const key = `tier:${s.id}:${to}:${wk}`;
    if (dismissed[key]) return;
    const own = to === 'P' ? ownDay(s.id) : null;
    const effect = to === 'P' ? (own ? `It gets a review or drill day on <b>${label(own)}</b>.` : 'No review or drill day is free for it before the CBT, so give it a questions day yourself.') : to === 'M' ? 'Its drill slots go to weaker subjects; TOs keep it fresh.' : 'It keeps drills but frees a Priority slot.';
    out.push({ key, tone: to === 'M' ? 'good' : 'warn', text: `${SUBJECT[s.id].name} ${why}. Move it from ${TIERS[s.tier]} to <b>${TIERS[to]}</b>? ${effect}`, accept: { kind: 'tier', subj: s.id, tier: to } });
  });

  // 1a. Subjects that are missed much more often than the rest (last 14 days), at most two at a time.
  const miss = {}; let nMiss = 0;
  errors.forEach((e) => { if (e.subj && SUBJECT[e.subj] && e.date <= today && diffDays(e.date, today) < 14) { miss[e.subj] = (miss[e.subj] || 0) + 1; nMiss++; } });
  const perSubj = nMiss / Math.max(3, Object.keys(miss).length);
  Object.entries(miss).filter(([id, n]) => n >= 5 && nMiss >= 10 && n >= 1.5 * perSubj && tierOf(id, tiers) !== 'P' && !out.some((s) => s.accept.subj === id))
    .sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([id, n]) => {
      const key = `miss:${id}:${wk}`; if (dismissed[key]) return;
      const own = ownDay(id);
      out.push({ key, tone: 'warn', text: `You missed <b>${n}</b> ${SUBJECT[id].name} topics in the last 2 weeks. Move it from ${TIERS[tierOf(id, tiers)]} to <b>${TIERS.P}</b>? ${own ? `It gets a review or drill day on <b>${label(own)}</b>.` : 'No review or drill day is free for it before the CBT, so give it a questions day yourself.'}`, accept: { kind: 'tier', subj: id, tier: 'P' } });
    });

  // 1b. Priority subjects the plan has no day for: say so instead of promising it.
  if (gaps.length && today < exam) {
    const key = `gap:${gaps.join('+')}`;
    const names = gaps.map((id) => SUBJECT[id].name).join(', ');
    if (!dismissed[key]) out.push({ key, tone: 'warn', text: `<b>${names}</b> ${gaps.length > 1 ? 'are' : 'is'} Priority, but no review or drill day is free for ${gaps.length > 1 ? 'them' : 'it'} before the CBT. To make room, open a TO day in the Calendar and turn it into a drill day, or do its questions on a day you pick.`, accept: { kind: 'ack' } });
  }

  // 2. Energy ≤ 2 for 3 logged days in a row.
  const e = [0, 1, 2].map((i) => (logs[addDays(today, -i)] || {}).energy);
  if (e.every((v) => v && v <= 2)) {
    const key = `energy:${today}`;
    if (!dismissed[key]) out.push({ key, tone: 'warn', text: 'Energy has been 2 or lower for 3 days. Cut question targets by about 40% for the next 48 hours and protect your sleep?', accept: { kind: 'qFactor', dates: [today, addDays(today, 1)], f: 0.6 } });
  }

  // 3. Last week's adherence < 80%.
  const lastWk = addDays(wk, -7);
  if (plan.length && lastWk >= weekStart(plan[0].date)) {
    const s = weekSummary(plan, logs, lastWk, addDays(wk, -1), materialize);
    const key = `adh:${wk}`;
    if (s.planned >= 10 && s.adherence !== null && s.adherence < 80 && !dismissed[key]) {
      const dates = []; for (let i = 0; i < 7; i++) { const d = addDays(wk, i); if (d >= today && d < exam) dates.push(d); }
      out.push({ key, tone: 'warn', text: `Last week you finished <b>${s.adherence}%</b> of planned steps. Lower this week's question targets by about 13% to rebuild a steady rhythm?`, accept: { kind: 'qFactor', dates, f: 0.87 } });
    }
  }

  // 4. Card backlog.
  const latest = Object.keys(logs).filter((d) => d <= today && logs[d] && +logs[d].backlog > 0).sort().pop();
  if (latest && diffDays(latest, today) <= 2) {
    const key = `anki:${latest}`;
    if (!dismissed[key]) out.push({ key, tone: 'info', text: `<b>${logs[latest].backlog}</b> cards are still due in Medcards. Clear those first, before new cards.`, accept: { kind: 'ack' } });
  }
  return out;
}

// ---------- daily recall (spaced retrieval over your own error log) ----------
const GAPS = [3, 7, 14, 30];
export function recallCue(note) {
  const m = String(note || '').match(/^(.{3,80}?)\s*(?::|→|->|=|—|–)\s*(.+)$/);
  if (m) return { cue: m[1].trim(), answer: m[2].trim() };
  const w = String(note || '').split(/\s+/);
  return { cue: w.slice(0, Math.min(4, Math.ceil(w.length / 3))).join(' ') + ' …', answer: note };
}
// A missed topic without a note of its own comes back as cards in Medcards, so it is not asked here as well.
export const inMedcards = (e) => !!e.topicId && (!e.note || e.note === e.topic);
export function recallDue(errors, today) {
  return errors.filter((e) => !e.closed && e.note && !inMedcards(e) && (!e.rc || !e.rc.next || e.rc.next <= today))
    .sort((a, b) => ((a.rc && a.rc.next) || '').localeCompare((b.rc && b.rc.next) || '') || (a.date || '').localeCompare(b.date || ''));
}
export function recallNext(rc, ok, today) {
  const streak = ok ? ((rc && rc.streak) || 0) + 1 : 0;
  const gap = ok ? GAPS[Math.min(streak - 1, GAPS.length - 1)] : 1;
  return { streak, last: today, next: addDays(today, gap), seen: ((rc && rc.seen) || 0) + 1 };
}

// ---------- heatmap + streak ----------
export function dayScore(day, log) {
  const req = required(day);
  if (!req.length) return null;
  return req.filter((s) => isDone(log, s.key)).length / req.length;
}
export function heatmap(plan, logs, today, materialize) {
  return plan.map((pd) => {
    const log = logs[pd.date] || {}; const d = materialize(pd, log);
    const sc = dayScore(d, log);
    const h = hoursDone(d, log);
    const lvl = pd.date > today ? -1 : sc === null ? 0 : sc === 0 ? 0 : sc < 0.34 ? 1 : sc < 0.67 ? 2 : sc < 0.99 ? 3 : 4;
    return { date: pd.date, type: d.type, score: sc, hours: h, lvl };
  });
}
// A day counts toward the streak when at least 80% of its steps are done.
export function streaks(cells, today) {
  const ok = (c) => c.score !== null && c.score >= 0.8;
  let best = 0, run = 0;
  cells.filter((c) => c.date <= today).forEach((c) => { if (ok(c)) { run++; best = Math.max(best, run); } else if (c.date < today) run = 0; });
  // current: count back from today (today may still be in progress)
  let cur = 0;
  const past = cells.filter((c) => c.date <= today).reverse();
  for (let i = 0; i < past.length; i++) {
    if (ok(past[i])) cur++;
    else if (i === 0 && past[i].date === today) continue;
    else break;
  }
  return { current: cur, best: Math.max(best, cur) };
}

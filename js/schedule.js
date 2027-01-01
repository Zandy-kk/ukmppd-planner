// Schedule engine: turns settings into a day-by-day plan of steps.
// Pure functions only (no DOM, no storage) so it can be tested in Node.

// parts = lecture hours per part (Medsense rewatch). tier: P = Priority, S = Strengthen, M = Maintain.
export const SUBJECTS = [
  { id: 'CARD', name: 'Cardiology', short: 'Cardio', code: 'Cardio', parts: [4], tier: 'P' },
  { id: 'HEMA', name: 'Hematology & Immunology', short: 'Hema', code: 'Hema', parts: [3], tier: 'P' },
  { id: 'ENDO', name: 'Endocrinology, Metabolism & Nutrition', short: 'Endo', code: 'Endo', parts: [3.5], tier: 'P' },
  { id: 'DERM', name: 'Dermatovenerology', short: 'Derm', code: 'Derm', parts: [4, 3.5], tier: 'P' },
  { id: 'GI', name: 'Gastrointestinal & Hepatobiliary', short: 'GI', code: 'GI', parts: [3.5], tier: 'S' },
  { id: 'INF', name: 'Infectious Diseases', short: 'Infectious', code: 'Infect', parts: [3.5], tier: 'S' },
  { id: 'NEPH', name: 'Nephrology & Urology', short: 'Nephro', code: 'Nephro', parts: [4], tier: 'S' },
  { id: 'NEURO', name: 'Neurology', short: 'Neuro', code: 'Neuro', parts: [3, 3], tier: 'S' },
  { id: 'OBGYN', name: 'Obstetrics & Gynecology', short: 'ObGyn', code: 'ObGyn', parts: [4, 3.5], tier: 'S' },
  { id: 'PED', name: 'Pediatrics', short: 'Peds', code: 'Peds', parts: [4, 3.5], tier: 'S' },
  { id: 'PULM', name: 'Pulmonology', short: 'Pulmo', code: 'Pulmo', parts: [4.5], tier: 'S' },
  { id: 'RHEUM', name: 'Rheumatology', short: 'Rheum', code: 'Rheum', parts: [4], tier: 'S' },
  { id: 'SURG', name: 'Surgery', short: 'Surgery', code: 'Surg', parts: [3.5, 3.5], tier: 'S' },
  { id: 'ENT', name: 'ENT', short: 'ENT', code: 'ENT', parts: [4], tier: 'M' },
  { id: 'FOR', name: 'Forensic Medicine & Bioethics', short: 'Forensic', code: 'Foren', parts: [3], tier: 'M' },
  { id: 'OPH', name: 'Ophthalmology', short: 'Ophtha', code: 'Ophtha', parts: [3, 2.5], tier: 'M' },
  { id: 'PSY', name: 'Psychiatry', short: 'Psych', code: 'Psych', parts: [4], tier: 'M' },
  { id: 'PH', name: 'Public Health & Statistics', short: 'Public Health', code: 'PH', parts: [4], tier: 'M' },
];
// A study day runs from 04:00 to 04:00 WITA (UTC+8), the same as in Medcards. Logs keep the date they were saved under.
export const studyDay = (ms) => new Date(ms + 4 * 3600000).toISOString().slice(0, 10);
export const SUBJECT = Object.fromEntries(SUBJECTS.map((s) => [s.id, s]));
export const TIERS = { P: 'Priority', S: 'Strengthen', M: 'Maintain' };
export const tierOf = (id, tiers = {}) => tiers[id] || (SUBJECT[id] && SUBJECT[id].tier) || 'S';
export const partLabel = (id, i) => (SUBJECT[id].parts.length > 1 ? `${SUBJECT[id].short} ${i + 1}` : SUBJECT[id].short);

export const DEFAULT_SETTINGS = {
  startDate: '2026-12-01',
  fullTimeStart: '2026-12-21',
  materialEnd: '2027-01-07',
  examDate: '2027-02-14',
  examTime: '07:00',
  firstTO: '2027-01-01',      // no full TOs before this date
  officialTO: '2027-01-24',   // official Try Out CBT
  osceDate: '2027-02-20',
  osceTime: '07:00',
  ramadanStart: '2027-02-08',
  ramadanEnd: '2027-03-09',
  toQuestions: 150,
  toMinutes: 180,
  ankiTarget: 100,
};

// Lecture order: Priority + Strengthen in December, Maintain after Dec 25.
const LECTURE_ORDER = ['CARD', 'HEMA', 'ENDO', 'DERM', 'GI', 'INF', 'NEPH', 'NEURO', 'OBGYN', 'PED', 'PULM', 'RHEUM', 'SURG', 'ENT', 'FOR', 'OPH', 'PSY', 'PH'];
// Settings saved before the final timeline (Dec 2026) get these dates once.
export const PLAN_VERSION = 4;
export const TIMELINE_V2 = { fullTimeStart: '2026-12-21', materialEnd: '2027-01-07', examDate: '2027-02-14', examTime: '07:00', officialTO: '2027-01-24', osceDate: '2027-02-20', osceTime: '07:00', planVersion: 2 };

// Plan version 3 (26 Dec 2026). Subjects that had no day of their own after their lecture get one in place of a TO,
// and a first TO on 2 Jan shows what to repair in the review week.
const MAPPING_TO = '2027-01-02';
const EXTRA_DRILLS = { '2027-01-09': ['PULM', 'SURG'], '2027-01-16': ['ENT', 'OPH'], '2027-01-21': ['NEPH', 'PED'], '2027-01-30': ['RHEUM', 'PSY'], '2027-02-06': ['FOR', 'PH'] };
const LIGHTER_FROM = '2026-12-28'; // full lecture days from here on ask for 40–50 questions
// Plan version 4 (28 Dec 2026). Kompre UB on 6 Jan gets the three days before it. The reviews that made room come back
// in place of two TOs: the Priority subjects and Neuro. Infectious and Nephro have their own drill days on 20 and 21 Jan.
const KOMPRE = ['2027-01-03', '2027-01-04', '2027-01-05'];
const KOMPRE_EXAM = '2027-01-06';
// The bank PDFs per day, by file name. The last day is the lightest.
const KOMPRE_BANKS = [
  { names: ['Anak', 'Bedah', 'Emergensi & Anestesi', 'IPD', 'Rehab Medik', 'Ilmu Dasar'], hours: 3.75 },
  { names: ['Kardio', 'Paru', 'Kulit & Kelamin', 'Mata', 'Neuro', 'Obgyn'], hours: 3.75 },
  { names: ['Psikiatri', 'THT', 'IKM & Statistik', 'Etik & Forensik'], hours: 2.75 },
];
// The day a practice set belongs to: its answers and score are saved in that day's log.
export const kompreDate = (set) => KOMPRE[set - 1] || null;
const MOVED_REVIEWS = { '2027-01-08': ['HEMA', 'ENDO'], '2027-01-11': ['DERM', 'NEURO'] };
// Days that an update since your version would change, but that you had already changed yourself:
// they keep the plan you changed (saved as settings.keepDays).
export function touchedDays(st) {
  const ov = st.overrides || {}; const v = st.planVersion || 1;
  return [...(v < 3 ? [MAPPING_TO, ...Object.keys(EXTRA_DRILLS)] : []), ...(v < 4 ? Object.keys(MOVED_REVIEWS) : [])].filter((d) => (st.swaps || []).some((x) => x.a === d || x.b === d) || (st.modes || {})[d] || (ov[d] && (ov[d].type || ov[d].s1 || ov[d].s2)));
}

// Official dates and admin deadlines (UKNPDPD Periode 1, Feb 2027). action = something to tick off.
export function events(st = DEFAULT_SETTINGS) {
  const s = { ...DEFAULT_SETTINGS, ...st };
  return [
    { id: 'kompre', date: KOMPRE_EXAM, title: 'Kompre UB', detail: 'University exam', kind: 'exam' },
    { id: 'reg-open', date: '2027-01-11', title: 'UKNPDPD registration opens', detail: 'Open 11–20 Jan', kind: 'admin', action: 'Register for UKNPDPD' },
    { id: 'to-reg', date: '2027-01-15', title: 'Last day to register for Try Out CBT', detail: 'Try Out is 24 Jan', kind: 'admin', action: 'Register for the Try Out' },
    { id: 'reg-close', date: '2027-01-20', title: 'UKNPDPD registration closes', detail: 'Invoices go out 11–20 Jan', kind: 'admin' },
    { id: 'pay', date: '2027-01-22', title: 'Payment deadline', detail: 'Pay the UKNPDPD invoice', kind: 'admin', action: 'Pay the invoice' },
    { id: 'to-off', date: s.officialTO, title: 'Try Out CBT (official)', detail: 'Treat it as the real exam', kind: 'exam' },
    { id: 'conn-cbt', date: '2027-02-10', title: 'CBT connection test', detail: 'Device, network, login', kind: 'admin', action: 'Do the CBT connection test' },
    { id: 'cbt', date: s.examDate, title: 'CBT UKNPDPD', detail: `Starts ${s.examTime || '07:00'}`, kind: 'exam' },
    { id: 'conn-osce', date: '2027-02-17', title: 'OSCE connection test', detail: 'Check with committee', kind: 'admin', action: 'Do the OSCE connection test' },
    { id: 'osce', date: s.osceDate || '2027-02-20', title: 'OSCE UKNPDPD', detail: 'Held 20–22 Feb', kind: 'exam' },
    { id: 'result', date: '2027-03-31', title: 'Results announced', detail: '', kind: 'info' },
  ];
}

export const OSCE_WED = [
  ['History taking + communication', 'History-taking template, patient education scripts, prescription format'],
  ['Physical exam', 'Cardio-pulmo, abdomen and neuro exam · say each step out loud'],
  ['ObGyn + pediatrics stations', 'Leopold, ANC, growth charts, immunisation, neonatal checks'],
  ['Procedures', 'Suturing, IV line, catheter, NGT, BLS, injections'],
];
const OSCE_GROUPS = ['Cardio, pulmo, GI, nephro-uro', 'Neuro, musculoskeletal, psych, eye, ENT, skin', 'ObGyn, pediatrics, endo, hema-infectious, public health'];

export const LECTURE_PARTS = LECTURE_ORDER.flatMap((id) => SUBJECT[id].parts.map((h, i) => ({ id, part: i, hours: h, key: `${id}#${i}` })));

// ---------- date helpers ('YYYY-MM-DD' strings, no time zones) ----------
export function parse(d) { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd)); }
export function fmt(dt) { return dt.toISOString().slice(0, 10); }
export function addDays(d, n) { const t = parse(d); t.setUTCDate(t.getUTCDate() + n); return fmt(t); }
export function diffDays(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
export function dow(d) { return parse(d).getUTCDay(); } // 0 Sun … 6 Sat
export function weekStart(d) { const w = dow(d); return addDays(d, w === 0 ? -6 : 1 - w); }
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DOWL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function label(d, opts = {}) {
  const t = parse(d);
  if (opts.long) return `${DOWL[t.getUTCDay()]}, ${t.getUTCDate()} ${MONL[t.getUTCMonth()]}`;
  const s = `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`;
  return opts.year ? `${s} ${t.getUTCFullYear()}` : s;
}
export const monthName = (m) => MONL[m];
export const inRange = (d, a, b) => d >= a && d <= b;

export function fmtH(h) {
  if (!h) return '0 h';
  const H = Math.floor(h + 1e-9), M = Math.round((h - H) * 60);
  return M ? (H ? `${H} h ${M} m` : `${M} m`) : `${H} h`;
}

// ---------- queues that depend on tiers ----------
function reviewSlots(tiers, n) {
  const P = LECTURE_ORDER.filter((id) => tierOf(id, tiers) === 'P');
  const S = LECTURE_ORDER.filter((id) => tierOf(id, tiers) === 'S');
  const out = [];
  for (let i = 0; i < Math.max(P.length, S.length); i++) { if (P[i]) out.push(P[i]); if (S[i]) out.push(S[i]); }
  out.push(...P);                           // Priority gets a second review
  while (out.length < n) out.push('FLEX');  // filled with your weakest subjects
  return out.slice(0, n);
}
function drillQueue(tiers) {
  const P = LECTURE_ORDER.filter((id) => tierOf(id, tiers) === 'P');
  const S = LECTURE_ORDER.filter((id) => tierOf(id, tiers) === 'S');
  const out = [];
  // Priority subjects appear twice per cycle, Strengthen once.
  for (let i = 0; i < Math.max(P.length * 2, S.length); i++) { if (P[i % P.length] && i < P.length * 2) out.push(P[i % P.length]); if (S[i]) out.push(S[i]); }
  return out.length ? out : LECTURE_ORDER.slice();
}
// pair slots so the two subjects of a day differ
function pairUp(list) {
  const pairs = [];
  const q = list.slice();
  while (q.length) {
    const a = q.shift();
    let j = q.findIndex((x) => x !== a || x === 'FLEX');
    if (j < 0) j = 0;
    const b = q.length ? q.splice(j, 1)[0] : 'FLEX';
    pairs.push([a, b]);
  }
  return pairs;
}

// ---------- the Priority promise ----------
// A subject has its "own day" when a review or drill day has a question set for it.
// Next to the official try-out review there is only room for one subject.
const placesOf = (day) => (day.type === 'review' || (day.type === 'drill' && !day.afterOfficial) ? [0, 1] : day.type === 'drill' ? [0] : []);
const focusOf = (day) => (day.type === 'catchup' ? day.catchup.flatMap((x) => focusOf(x.content)) : placesOf(day).map((i) => day.subjects[i]));
const priorityIds = (tiers) => LECTURE_ORDER.filter((id) => tierOf(id, tiers) === 'P');
// Days before you moved a subject to Priority don't count for it (settings.tierSince).
const sinceOf = (st) => (id) => ((st.tierSince || {})[id] || st.startDate);
export function nextFocusDay(plan, id, from) { const d = plan.find((x) => x.date >= from && focusOf(x).includes(id)); return d ? d.date : null; }
// Priority subjects the plan has no review or drill day for.
export function priorityGaps(plan, settingsIn = {}) {
  const st = { ...DEFAULT_SETTINGS, ...settingsIn }; const since = sinceOf(st);
  return priorityIds(st.tiers || {}).filter((id) => !nextFocusDay(plan, id, since(id)));
}
function focusTitle(day) {
  const [a, b] = day.subjects.map((id) => SUBJECT[id].short);
  if (day.type === 'review') return `Review · ${a} + ${b}`;
  return day.afterOfficial ? `Official TO review + drill · ${a}` : `Drill · ${a} + ${b}${day.osceWed !== undefined ? ' · OSCE' : ''}`;
}
// Gives every Priority subject without a day one of the existing places. It takes from Strengthen and Maintain
// first, then from Priority subjects that have several, and never touches a subject's only Priority day.
function placePriority(days, tiers, since, { canTouch = () => true, notBefore = since } = {}) {
  const has = (id, list) => nextFocusDay(list, id, since(id));
  const P = priorityIds(tiers);
  const missing = P.filter((id) => !has(id, days));
  if (!missing.length) return;
  const places = days.filter(canTouch).flatMap((day) => placesOf(day).map((i) => ({ day, i, keep: null })));
  const fixed = days.filter((d) => !canTouch(d));
  P.filter((id) => !missing.includes(id) && !has(id, fixed)).forEach((id) => { places.find((p) => p.day.subjects[p.i] === id && p.day.date >= since(id)).keep = id; });
  const count = (id) => days.filter((d) => d.date >= since(id) && focusOf(d).includes(id)).length;
  const cost = (p, id) => { const v = p.day.subjects[p.i], n = count(v); return v === id ? 0 : tierOf(v, tiers) !== 'P' ? (n > 1 ? 1 : 3) : n > 2 ? 2 : 4; };
  const put = (p, id) => { p.keep = id; p.day.subjects = p.day.subjects.map((x, i) => (i === p.i ? id : x)); p.day.title = focusTitle(p.day); };
  const place = (id, tried) => {
    const open = places.filter((p) => !tried.has(p) && p.day.date >= notBefore(id) && (p.day.afterOfficial || p.day.subjects[1 - p.i] !== id));
    const free = open.filter((p) => !p.keep).sort((a, b) => cost(a, id) - cost(b, id))[0];
    if (free) { put(free, id); return true; }
    for (const p of open) { const was = p.keep; tried.add(p); if (place(was, tried)) { put(p, id); return true; } }
    return false;
  };
  missing.forEach((id) => place(id, new Set()));
}

// ---------- step templates ----------
// Each step: { key, title, detail, hours, kind } — kind: lecture | rewatch | practice | to | review | anki | other
const S_ = (key, title, detail, hours, kind = 'other', extra = {}) => ({ key, title, detail, hours, kind, ...extra });

// Reviewing misses and the error log is a step on TO days (and the day after the official TO) only.
function stepsFor(day, st) {
  const nm = (id) => SUBJECT[id].name;
  const ram = day.ramadan;
  switch (day.type) {
    case 'lecture': {
      const L = day.lecture; const s = SUBJECT[L.id];
      const lt = `Rewatch lecture · ${s.name}${s.parts.length > 1 ? ` part ${L.part + 1}` : ''}`;
      if (day.partTime) return [
        S_('lec', lt, 'Medsense · note one fact per topic that separates it from look-alikes', L.hours, 'lecture', { lecture: L.key }),
        L.hours + 0.8 > 5
          ? S_(`q:${L.id}`, `Quick questions · ${s.short}`, 'Long lecture today · 15–30 Q only if you still have energy, otherwise Saturday covers it', 0.5, 'practice', { optional: true, noCarry: true, subj: L.id })
          : S_(`q:${L.id}`, `Quick questions · ${s.short}`, '15–30 Q right after the lecture, while it’s fresh', 0.5, 'practice', { noCarry: true, subj: L.id }),
        S_('anki', 'Medcards · due cards', 'Keep the queue at zero; new cards on full days', 0.3, 'anki'),
      ];
      return [
        S_('lec', lt, 'Medsense · note one fact per topic that separates it from look-alikes', L.hours, 'lecture', { lecture: L.key }),
        S_(`q:${L.id}`, `Practice questions · ${s.short}`, ...(day.date >= LIGHTER_FROM ? ['40–50 Q, about 1 min each', 1] : ['60–80 Q, about 1 min each', 1.5]), 'practice', { subj: L.id }),
        S_('anki', 'Medcards', `${st.ankiTarget} cards · due first, then new from ${s.short}`, 0.75, 'anki'),
      ];
    }
    case 'practice': {
      const per = day.partTime ? '30–40 Q' : '50 Q';
      if (day.mixed) return [
        S_('carry', 'Clear anything carried over', 'Unfinished parts or sets from this week first', 1, 'other', { optional: true }),
        S_('mixq', 'Mixed questions · this week’s subjects', `${Math.max(2, day.subjects.length) * 25}–${Math.max(2, day.subjects.length) * 30} Q, shuffled`, Math.max(2, day.subjects.length) * 0.6, 'practice'),
        S_('anki', 'Medcards', `${st.ankiTarget} cards · due first`, 0.75, 'anki'),
      ];
      return [
        ...day.subjects.map((id) => S_(`q:${id}`, `Practice questions · ${SUBJECT[id].short}`, per, day.partTime ? 0.6 : 1, 'practice', { subj: id })),
        S_('anki', 'Medcards', day.partTime ? 'Due cards' : `${st.ankiTarget} cards · due first`, day.partTime ? 0.3 : 0.75, 'anki'),
      ];
    }
    case 'review':
      return [
        ...day.subjects.flatMap((id) => [
          S_(`rw:${id}`, `Rewatch what you’re stuck on · ${SUBJECT[id].short}`, 'Only the parts you still find hard · max ~1 h', 1, 'rewatch', { subj: id }),
          S_(`q:${id}`, `Practice questions · ${SUBJECT[id].short}`, '50–60 Q', 1, 'practice', { subj: id }),
        ]),
        S_('anki', 'Medcards', `${st.ankiTarget} cards · due first`, 0.75, 'anki'),
      ];
    case 'to': {
      const toH = st.toMinutes / 60;
      if (day.official) return [
        S_('to', 'Try Out CBT · official', 'Exam conditions: on time, phone away, no pausing', toH, 'to'),
        S_('torev', 'First pass: flag misses + guesses', 'Deep review is tomorrow · just note the themes', 1.25, 'review'),
        S_('anki', 'Medcards · due cards', 'Then rest', 0.5, 'anki'),
      ];
      return [
        S_('to', `Full TO · ${st.toQuestions} Q`, `Start ${st.examTime || '07:00'} like the real CBT · ${st.toMinutes} min, no going back`, toH, 'to'),
        S_('torev', 'Review misses + guesses', 'Same day · pick your top 3 repair themes', ram ? 1.75 : 2.5, 'review'),
        S_('rev', 'Error log', 'One-line rule per miss · flag “rewatch” items', ram ? 0.5 : 0.75, 'review'),
        S_('anki', 'Medcards · due cards', 'No new cards on TO days', 0.5, 'anki'),
      ];
    }
    case 'drill':
      if (day.afterOfficial) return [
        S_('otrev', 'Deep review of the official TO', 'Every miss and guess → one-line rule in the error log', ram ? 2 : 2.5, 'review'),
        S_('tiers', 'Re-sort your tiers', 'Stats → move subjects to Priority / Strengthen / Maintain from the result', 0.25, 'other'),
        S_(`q:${day.subjects[0]}`, `Practice questions · ${SUBJECT[day.subjects[0]].short}`, '50–60 Q', 1.25, 'practice', { subj: day.subjects[0] }),
        S_('anki', 'Medcards', `${st.ankiTarget} cards · due first`, 0.75, 'anki'),
      ];
      if (day.osceWed !== undefined) { const [t, dt] = OSCE_WED[day.osceWed]; return [
        S_(`q:${day.subjects[0]}`, `Practice questions · ${SUBJECT[day.subjects[0]].short}`, ram ? '40 Q' : '50 Q', 1, 'practice', { subj: day.subjects[0] }),
        S_(`q:${day.subjects[1]}`, `Practice questions · ${SUBJECT[day.subjects[1]].short}`, ram ? '40 Q' : '50 Q', 1, 'practice', { subj: day.subjects[1] }),
        S_('osce', `OSCE practice · ${t}`, `${dt} · with your partner, use a checklist`, 2, 'other'),
        S_('anki', 'Medcards', `${st.ankiTarget} cards · due first`, 0.75, 'anki'),
      ]; }
      return [
        S_(`q:${day.subjects[0]}`, `Practice questions · ${SUBJECT[day.subjects[0]].short}`, ram ? '40–50 Q' : '60 Q', ram ? 0.9 : 1.25, 'practice', { subj: day.subjects[0] }),
        S_(`q:${day.subjects[1]}`, `Practice questions · ${SUBJECT[day.subjects[1]].short}`, ram ? '40–50 Q' : '60 Q', ram ? 0.9 : 1.25, 'practice', { subj: day.subjects[1] }),
        S_('anki', 'Medcards', `${st.ankiTarget} cards · due first`, 0.75, 'anki'),
      ];
    case 'light':
      return [
        S_('recap', 'Read your weekly recap', 'Below · pick next week’s 3 repair targets', 0.25, 'other'),
        S_('carry', 'Clear anything carried over', 'Unfinished lectures or sets from this week', 1, 'other', { optional: true }),
        S_('mix', 'Mixed questions · weak topics', '20–30 Q', 0.75, 'practice'),
        S_('anki', 'Medcards · due cards', 'Then stop · rest is part of the plan', 0.5, 'anki'),
      ];
    case 'qonly': {
      const per = day.partTime ? '30–40 Q' : '60–80 Q';
      return [
        ...day.subjects.map((id) => S_(`q:${id}`, `Practice questions · ${SUBJECT[id].short}`, per, day.partTime ? 0.75 : 1.5, 'practice', { subj: id })),
        S_('anki', 'Medcards', day.partTime ? 'Due cards' : `${st.ankiTarget} cards · due first`, day.partTime ? 0.3 : 0.75, 'anki'),
      ];
    }
    case 'taper':
      return [
        S_('q', 'Short timed set', `40–60 Q${day.subjects && day.subjects[0] ? ` · ${SUBJECT[day.subjects[0]].short}` : ' · mixed weak areas'}`, 1, 'practice', day.subjects && day.subjects[0] ? { subj: day.subjects[0] } : {}),
        S_('anki', 'Medcards · due only', '', 0.5, 'anki'),
      ];
    case 'osce':
      if (day.osce === 'start') return [
        S_('rest', 'Rest first', 'Sleep in, no studying this morning · the CBT is done', 0, 'other', { optional: true }),
        S_('chk', 'Read through your OSCE checklists', 'History taking, physical exam, procedures, prescriptions', 1.5, 'other'),
        S_('plan', 'Plan stations with your partner', 'Split the systems over the next days, book times', 0.5, 'other'),
        S_('rx', 'Prescription warm-up', 'Write 5 prescriptions from memory, check the format', 0.5, 'other'),
      ];
      if (day.osce === 'mock') return [
        S_('mock', 'Full mock OSCE · timed', 'Every station back to back, 15 min each, partner scores with the checklist', 2.5, 'other'),
        S_('fix', 'Fix your weakest stations', 'Redo the two lowest scores', 1, 'other'),
        S_('logi', 'Gear + logistics', 'Stethoscope, white coat, ID, exam card, route, timing', 0.5, 'other'),
        S_('sleep', 'Stop early, sleep on time', '', 0, 'other', { optional: true }),
      ];
      return [
        S_('warm', 'Warm-up checklist', `Today: ${day.group}`, 0.5, 'other'),
        S_('stations', 'Timed stations with your partner', '6–8 stations, 15 min each, swap roles, score with the checklist', 3, 'other'),
        S_('rx', 'Prescriptions + education scripts', 'For each of today’s diagnoses', 1, 'other'),
        S_('fix', 'Redo your weakest station', '', 0.75, 'other'),
      ];
    case 'kompre': {
      const last = day.kompre === KOMPRE.length;
      const b = KOMPRE_BANKS[day.kompre - 1];
      return [
        S_('kset', `Kompre set ${day.kompre}`, '100 mixed questions in 120 minutes, timed like the exam · score and key come right after', 2, 'practice', { noCarry: true }),
        S_('kbank', 'Question bank', `${b.names.join(', ')} · scan the PDFs, the key and the reason are at each question`, b.hours, 'other', { noCarry: true }),
        S_('kwrong', 'Redo the ones you got wrong', last ? 'From all three days · answer first, then check' : 'Answer first, then check', 0.75, 'other'),
        ...(last ? [S_('logi', 'Get ready for tomorrow', 'Time, room, exam card, ID, clothes', 0.25, 'other')] : []),
        S_('anki', 'Medcards · due cards', last ? 'Stop early, sleep on time' : 'No new cards on these days', 0.5, 'anki'),
      ];
    }
    case 'kompreexam':
      return [
        S_('kompre', 'Kompre UB', 'Rest afterwards · the review days start again tomorrow', 0, 'other'),
        S_('anki', 'Medcards · due cards', 'Only if you feel like it', 0.5, 'anki', { optional: true }),
      ];
    case 'eve':
      return [
        S_('logi', 'Logistics', 'Exam card, ID, route, timing, clothes, food', 0.5, 'other'),
        S_('anki', 'Medcards · due only, stop early', 'Sleep on time', 0.3, 'anki'),
      ];
    default: return [];
  }
}

function targetsFor(day, st, f = 1) {
  const r = (a, b) => [Math.round((a * f) / 5) * 5, Math.round((b * f) / 5) * 5];
  let q = [0, 0];
  switch (day.type) {
    case 'lecture': q = day.partTime ? r(15, 30) : day.date >= LIGHTER_FROM ? r(40, 50) : r(60, 80); break;
    case 'practice': if (day.mixed) { const n = Math.max(2, day.subjects.length); q = r(n * 25, n * 30); break; } q = day.partTime ? r(day.subjects.length * 30, day.subjects.length * 40) : r(day.subjects.length * 50, day.subjects.length * 50); break;
    case 'review': q = r(100, 120); break;
    case 'drill': q = day.afterOfficial ? r(50, 60) : day.osceWed !== undefined ? r(80, 100) : day.ramadan ? r(80, 100) : r(110, 130); break;
    case 'to': q = [st.toQuestions, st.toQuestions]; break;
    case 'light': q = [20, 30]; break;
    case 'kompre': q = [100, 100]; break;
    case 'taper': q = [40, 60]; break;
    case 'qonly': q = day.partTime ? r(day.subjects.length * 30, day.subjects.length * 40) : r(day.subjects.length * 60, day.subjects.length * 80); break;
    case 'catchup': q = [20, 30 + (day.catchup || []).reduce((n, x) => n + (x.q || 0), 0)]; break;
  }
  const anki = ['lecture', 'practice', 'review', 'drill', 'qonly'].includes(day.type) && !day.partTime ? st.ankiTarget : 0;
  return { q, anki, ankiNote: anki ? 'due first, then new' : 'due cards only' };
}

function catchupSteps(day, st) {
  const moved = day.catchup.flatMap((x) => stepsFor(x.content, st).filter((t) => t.kind !== 'anki' && !t.optional).map((t) => ({ ...t, key: `cu:${x.from}:${t.key}`, detail: `Moved from ${label(x.from)}${t.detail ? ' · ' + t.detail : ''}` })));
  return [...moved, S_('anki', 'Medcards · due cards', 'Then stop', 0.5, 'anki')];
}

// Days you could swap with: same kind of day, within the next 7 days, not already moved.
export function swapOptions(plan, date) {
  const D = plan.find((d) => d.date === date);
  if (!D || D.moved || D.locked || D.mixed || !['lecture', 'review', 'drill', 'practice'].includes(D.type)) return [];
  const partDate = (key) => (plan.find((x) => x.lecture && x.lecture.key === key) || {}).date;
  // A lecture part must stay after its earlier part and before its later part.
  const inOrder = (L, newDate) => {
    if (!L) return true;
    const prev = L.part > 0 ? partDate(`${L.id}#${L.part - 1}`) : null;
    const next = SUBJECT[L.id].parts.length > L.part + 1 ? partDate(`${L.id}#${L.part + 1}`) : null;
    return (!prev || prev < newDate) && (!next || next > newDate);
  };
  const ex = plan.find((x) => x.type === 'exam');
  const taper = addDays(ex ? ex.date : plan[plan.length - 1].date, -6);
  return plan.filter((d) => d.date > date && d.date < taper && d.type === D.type && !d.moved && !d.mode && !d.locked && !d.mixed && (d.osceWed !== undefined) === (D.osceWed !== undefined)
    && JSON.stringify(d.subjects) !== JSON.stringify(D.subjects)
    && (D.type !== 'lecture' || (inOrder(D.lecture, d.date) && inOrder(d.lecture, D.date))));
}

// ---------- main generator ----------
// ctx.weakest: subject ids ordered weakest-first (from stats) used for FLEX slots.
export function buildPlan(settingsIn = {}, ctx = {}) {
  const st = { ...DEFAULT_SETTINGS, ...settingsIn };
  const tiers = st.tiers || {};
  const overrides = st.overrides || {};
  const exam = st.examDate;
  const taperStart = addDays(exam, -6);
  const weakest = (ctx.weakest || []).filter((id) => tierOf(id, tiers) !== 'M');
  const days = [];

  // Pre-count review days so review slots can be sized.
  let lecIdx = 0, pending = [], lectured = {}, reviewDays = [];
  const lastSatBeforeCut = addDays(st.materialEnd, -((dow(st.materialEnd) + 1) % 7));

  const lastDay = st.osceDate && st.osceDate > exam && diffDays(exam, st.osceDate) <= 14 ? st.osceDate : exam;
  for (let d = st.startDate; d <= lastDay; d = addDays(d, 1)) {
    const w = dow(d);
    const ramadan = inRange(d, st.ramadanStart, st.ramadanEnd);
    const partTime = d < st.fullTimeStart;
    let day = { date: d, ramadan, partTime };

    if (d === exam) day = { ...day, type: 'exam', phase: 'Exam', title: 'CBT exam day' };
    else if (d > exam) {
      const n = diffDays(exam, d); const total = diffDays(exam, st.osceDate) - 1;
      if (d === st.osceDate) day = { ...day, type: 'osceexam', phase: 'OSCE', locked: true, title: 'OSCE exam day' };
      else if (n === 1) day = { ...day, type: 'osce', phase: 'OSCE', locked: true, osce: 'start', title: 'OSCE prep · rest + checklists' };
      else if (n === total) day = { ...day, type: 'osce', phase: 'OSCE', locked: true, osce: 'mock', title: 'OSCE prep · full mock + logistics' };
      else { const g = OSCE_GROUPS[(n - 2) % OSCE_GROUPS.length]; day = { ...day, type: 'osce', phase: 'OSCE', locked: true, osce: 'stations', group: g, title: `OSCE stations · ${g}` }; }
    }
    else if (st.officialTO && d === st.officialTO && d < taperStart) day = { ...day, type: 'to', official: true, locked: true, phase: d <= st.materialEnd ? 'Phase 1' : 'Phase 2', title: 'Try Out CBT (official)' };
    else if (st.officialTO && d === addDays(st.officialTO, -1) && d > st.materialEnd && d < taperStart) day = { ...day, type: 'light', preOfficial: true, locked: true, phase: 'Phase 2', title: 'Light day · rest before the official TO' };
    else if (st.officialTO && d === addDays(st.officialTO, 1) && d > st.materialEnd && d < taperStart && w !== 0) day = { ...day, type: 'drill', afterOfficial: true, locked: true, phase: 'Phase 2', subjects: [], title: 'Official TO review + drill' };
    else if (d === addDays(exam, -1)) day = { ...day, type: 'eve', phase: 'Taper', title: 'Exam eve · light review + logistics' };
    else if (d >= taperStart) {
      const pri = LECTURE_ORDER.filter((id) => tierOf(id, tiers) === 'P');
      const i = diffDays(taperStart, d);
      const s = i < 4 ? (pri[i] || weakest[i] || null) : null;
      day = { ...day, type: 'taper', phase: 'Taper', subjects: s ? [s] : [], title: s ? `Taper · ${SUBJECT[s].name}` : 'Taper · mixed weak areas' };
    } else if (w === 0) {
      day = { ...day, type: 'light', phase: d <= st.materialEnd ? 'Phase 1' : 'Phase 2', title: 'Light day · recap + rest' };
    } else if (d <= st.materialEnd) {
      // Phase 1 · material
      const isSat = w === 6;
      const fullTimeFirstDay = !partTime && pending.length;
      if ((partTime && isSat) || fullTimeFirstDay) {
        day = { ...day, type: 'practice', phase: 'Phase 1', subjects: pending.slice(), title: pending.length ? `Practice day · ${pending.map((s) => SUBJECT[s].short).join(', ')}` : 'Practice day · catch-up' };
        if (!pending.length) day.subjects = [];
        pending = [];
      } else if (!partTime && isSat && d !== lastSatBeforeCut && d >= st.firstTO) {
        day = { ...day, type: 'to', phase: 'Phase 1', title: 'Full TO + review' };
      } else if (!partTime && isSat && d !== lastSatBeforeCut) {
        const wk = days.filter((x) => x.date > addDays(d, -7) && x.type === 'lecture').map((x) => x.lecture.id).filter((x, i, a) => a.indexOf(x) === i);
        day = { ...day, type: 'practice', phase: 'Phase 1', mixed: true, subjects: wk, title: wk.length ? `Catch-up + mixed questions · ${wk.map((x) => SUBJECT[x].short).join(', ')}` : 'Catch-up + mixed questions' };
      } else if (lecIdx < LECTURE_PARTS.length) {
        const L = LECTURE_PARTS[lecIdx++];
        day = { ...day, type: 'lecture', phase: 'Phase 1', lecture: L, subjects: [L.id], title: `Lecture · ${SUBJECT[L.id].name}${SUBJECT[L.id].parts.length > 1 ? ` part ${L.part + 1}` : ''}` };
        lectured[L.id] = (lectured[L.id] || 0) + 1;
        // part-time lecture days are practised on Saturday once every part is watched
        if (partTime && lectured[L.id] === SUBJECT[L.id].parts.length) pending.push(L.id);
      } else {
        day = { ...day, type: 'review', phase: 'Phase 1', subjects: [], title: 'Review day' };
        reviewDays.push(day);
      }
    } else {
      // Phase 2 · practice only
      const isTO = ramadan ? (w === 1 || w === 3 || w === 5) : w !== 3;
      day = isTO ? { ...day, type: 'to', phase: 'Phase 2', title: 'Full TO + review' } : { ...day, type: 'drill', phase: 'Phase 2', subjects: [], title: 'Drill day' };
    }
    days.push(day);
  }

  // Fill review-day subjects.
  const slots = pairUp(reviewSlots(tiers, reviewDays.length * 2));
  let flexI = 0;
  const flex = (avoid) => {
    let pool = weakest.length ? weakest : LECTURE_ORDER.filter((id) => tierOf(id, tiers) === 'P');
    if (pool.length < 2) pool = LECTURE_ORDER.filter((id) => tierOf(id, tiers) !== 'M').concat(LECTURE_ORDER).filter((x, i, a) => a.indexOf(x) === i);
    for (let k = 0; k < pool.length; k++) { const c = pool[(flexI + k) % pool.length]; if (c !== avoid) { flexI = (flexI + k + 1) % pool.length; return c; } }
    return pool[0] || 'CARD';
  };
  reviewDays.forEach((day, i) => {
    let [a, b] = slots[i] || ['FLEX', 'FLEX'];
    if (a === 'FLEX') a = flex(b);
    if (b === 'FLEX') b = flex(a);
    day.subjects = [a, b];
    day.flex = (slots[i] || []).includes('FLEX');
    day.title = `Review · ${SUBJECT[a].short} + ${SUBJECT[b].short}`;
  });
  // Fill drill-day subjects.
  const dq = drillQueue(tiers);
  const dpairs = pairUp(Array.from({ length: days.filter((x) => x.type === 'drill').length * 2 }, (_, i) => dq[i % dq.length]));
  days.filter((x) => x.type === 'drill').forEach((day, i) => { day.subjects = dpairs[i]; day.title = `Drill · ${SUBJECT[day.subjects[0]].short} + ${SUBJECT[day.subjects[1]].short}`; });
  // Weekly OSCE practice on Wednesday drill days once the material is done.
  if (st.osceDate) days.filter((x) => x.type === 'drill' && dow(x.date) === 3 && !x.afterOfficial).forEach((day, i) => { day.osceWed = i % OSCE_WED.length; });

  // Plan version 3, only where the day is still an ordinary one.
  const keep = [...(st.keepDays || []), ...touchedDays(st)];
  days.filter((x) => !x.locked && !keep.includes(x.date)).forEach((day) => {
    if (day.date === MAPPING_TO && day.type === 'review' && day.date >= st.firstTO) Object.assign(day, { type: 'to', subjects: [], flex: false, title: 'Full TO + review' });
    if (EXTRA_DRILLS[day.date] && day.type === 'to' && day.phase === 'Phase 2') Object.assign(day, { type: 'drill', subjects: EXTRA_DRILLS[day.date].slice() });
    if (MOVED_REVIEWS[day.date] && day.type === 'to' && day.phase === 'Phase 2') Object.assign(day, { type: 'review', subjects: MOVED_REVIEWS[day.date].slice() });
  });
  // The Kompre date is fixed, so these days win over earlier changes and can't be moved.
  days.filter((x) => !x.locked && ['Phase 1', 'Phase 2'].includes(x.phase)).forEach((day) => {
    const n = KOMPRE.indexOf(day.date) + 1;
    if (n) Object.assign(day, { type: 'kompre', kompre: n, locked: true, subjects: [], lecture: null, flex: false, title: `Kompre practice · day ${n} of ${KOMPRE.length}` });
    if (day.date === KOMPRE_EXAM) Object.assign(day, { type: 'kompreexam', locked: true, subjects: [], lecture: null, flex: false, title: 'Kompre UB' });
  });

  const since = sinceOf(st);
  placePriority(days, tiers, since);

  // ---------- your changes: swaps (within 7 days) and "change today" modes ----------
  const byDate = Object.fromEntries(days.map((d) => [d.date, d]));
  const content = (d) => ({ type: d.type, subjects: (d.subjects || []).slice(), lecture: d.lecture || null, title: d.title, flex: d.flex, ...(d.osceWed !== undefined ? { osceWed: d.osceWed } : {}) });
  (st.swaps || []).forEach(({ a, b }) => {
    const A = byDate[a], B = byDate[b]; if (!A || !B || [A, B].some((x) => x.type.startsWith('kompre'))) return;
    const ca = content(A), cb = content(B);
    delete ca.osceWed; delete cb.osceWed; // OSCE topics stay in their weekly order
    Object.assign(A, cb, { moved: { from: b } }); Object.assign(B, ca, { moved: { from: a } });
  });
  // Where each Priority subject stands before you change days, so a lost day is replaced later, never in the past.
  const lastFocus = Object.fromEntries(priorityIds(tiers).map((id) => [id, days.filter((d) => focusOf(d).includes(id)).map((d) => d.date).pop()]));
  const modes = st.modes || {};
  const buffers = {};
  Object.keys(modes).sort().forEach((date) => {
    const D = byDate[date]; const m = modes[date];
    if (!D || !m || D.locked || ['exam', 'eve', 'taper', 'osce', 'osceexam'].includes(D.type)) return;
    const orig = content(D);
    if (m.mode === 'to') Object.assign(D, { type: 'to', subjects: [], lecture: null, title: 'Full TO + review' });
    else if (m.mode === 'questions') {
      const subs = (m.subj ? [m.subj] : orig.subjects.length ? orig.subjects.slice(0, 2) : [weakest[0] || 'CARD']).filter((x, i, a) => a.indexOf(x) === i);
      Object.assign(D, { type: 'qonly', subjects: subs, lecture: null, title: `Questions · ${subs.map((x) => SUBJECT[x].short).join(' + ')}` });
    } else if (m.mode === 'light') Object.assign(D, { type: 'light', subjects: [], lecture: null, title: 'Light day · recap + rest' });
    else return;
    D.mode = m.mode; D.modeFrom = orig;
    if (orig.type === 'light' || orig.type === m.mode || (orig.type === 'to' && m.mode === 'to')) return;
    // The planned work moves to the next Sunday buffer before the taper.
    let buf = null;
    for (let x = addDays(date, 1); x < taperStart; x = addDays(x, 1)) { if (dow(x) === 0 && byDate[x] && byDate[x].type === 'light' && !modes[x]) { buf = x; break; } }
    if (!buf) { D.displacedTo = null; return; }
    D.displacedTo = buf;
    let moving = orig;
    // Keep lecture parts in order: if a later part of the same subject comes before the buffer,
    // it shifts one slot later and the last part is the one that goes to Sunday.
    if (orig.lecture) {
      const later = days.filter((x) => x.date > date && x.date < buf && x.type === 'lecture' && x.lecture && x.lecture.id === orig.lecture.id);
      if (later.length) {
        const chain = [orig.lecture, ...later.map((x) => x.lecture)];
        later.forEach((x, i) => { x.lecture = chain[i]; x.title = `Lecture · ${SUBJECT[x.lecture.id].name}${SUBJECT[x.lecture.id].parts.length > 1 ? ` part ${x.lecture.part + 1}` : ''}`; });
        const last = chain[chain.length - 1];
        moving = { ...orig, lecture: last, title: `Lecture · ${SUBJECT[last.id].name} part ${last.part + 1}` };
      }
    }
    (buffers[buf] || (buffers[buf] = [])).push({ from: date, content: { ...moving, date, partTime: D.partTime, ramadan: D.ramadan, phase: D.phase } });
  });
  Object.entries(buffers).forEach(([date, list]) => {
    const B = byDate[date];
    B.type = 'catchup'; B.catchup = list;
    B.subjects = [...new Set(list.flatMap((x) => x.content.subjects || []))];
    B.title = `Catch-up · ${list.map((x) => (x.content.lecture ? `${SUBJECT[x.content.lecture.id].short} lecture` : x.content.type === 'to' ? 'TO' : (x.content.subjects || []).map((y) => SUBJECT[y].short).join(' + ') || TYPE_LABEL[x.content.type])).join(', ')}`;
  });

  // Practice days test the subjects whose last lecture part was watched since the previous
  // practice day (re-worked after swaps and changes so a practice never comes before its lecture).
  const pdays = days.filter((d) => d.type === 'practice' && d.phase === 'Phase 1' && !d.mode && !d.mixed);
  if (pdays.length) {
    const last = {};
    days.forEach((d) => {
      const lecs = d.type === 'lecture' && d.lecture ? [{ L: d.lecture, full: !d.partTime }]
        : d.type === 'catchup' ? d.catchup.filter((x) => x.content.lecture).map((x) => ({ L: x.content.lecture, full: !x.content.partTime })) : [];
      lecs.forEach(({ L, full }) => { if (L.part === SUBJECT[L.id].parts.length - 1) last[L.id] = { date: d.date, full }; });
    });
    pdays.forEach((p) => { p.subjects = []; });
    LECTURE_ORDER.forEach((id) => {
      const info = last[id]; if (!info || info.full) return; // full lecture days include their own practice
      const p = pdays.find((x) => x.date > info.date); if (p) p.subjects.push(id);
    });
    pdays.forEach((p) => { p.title = p.subjects.length ? `Practice day · ${p.subjects.map((x) => SUBJECT[x].short).join(', ')}` : 'Practice day · catch-up'; });
  }

  // Apply per-day overrides (Phase 2 type/subject changes, target factors) and build steps.
  let extraDrill = 0;
  days.forEach((day) => {
    const ov = overrides[day.date] || {};
    if (ov.type && ov.type !== day.type && day.phase === 'Phase 2' && !day.mode && !day.moved && !day.locked && day.type !== 'catchup') {
      day.type = ov.type;
      if (ov.type === 'to') { day.title = 'Full TO + review'; day.subjects = []; }
      if (ov.type === 'light') { day.title = 'Light day · recap + rest'; day.subjects = []; }
      if (ov.type === 'drill') { day.subjects = [dq[extraDrill % dq.length], dq[(extraDrill + 1) % dq.length]]; extraDrill += 2; }
    }
    if ((day.type === 'drill' || day.type === 'review') && (ov.s1 || ov.s2)) day.subjects = [ov.s1 || day.subjects[0], ov.s2 || day.subjects[1]];
    if (day.type !== 'drill') delete day.osceWed;
  });
  // Your changes may have removed a Priority subject's only day: use another place, but never one you picked yourself.
  placePriority(days, tiers, since, {
    canTouch: (d) => { const ov = overrides[d.date] || {}; return !d.moved && !d.mode && !ov.s1 && !ov.s2; },
    notBefore: (id) => (lastFocus[id] > since(id) ? lastFocus[id] : since(id)),
  });
  days.forEach((day) => {
    const ov = overrides[day.date] || {};
    if (day.type === 'drill' || day.type === 'review') day.title = focusTitle(day);
    day.steps = day.type === 'catchup' ? catchupSteps(day, st) : stepsFor(day, st);
    day.hours = day.steps.filter((s) => !s.optional).reduce((n, s) => n + s.hours, 0);
    day.targets = targetsFor(day, st, ov.qFactor || 1);
  });
  return days;
}

export const TYPE_LABEL = { lecture: 'Lecture day', practice: 'Practice day', review: 'Review day', to: 'TO day', drill: 'Drill day', light: 'Light day', qonly: 'Questions day', catchup: 'Catch-up day', taper: 'Taper', eve: 'Exam eve', exam: 'CBT', osce: 'OSCE prep', osceexam: 'OSCE', kompre: 'Kompre practice', kompreexam: 'Kompre' };

// Past days keep what was planned when you logged them (tier changes don't rewrite history).
export function snapshotOf(day) { return { type: day.type, subjects: day.subjects || [], lecture: day.lecture || null, title: day.title }; }
export function materialize(planDay, log, settingsIn = {}) {
  const snap = log && log.snap;
  if (!snap || planDay.type === 'catchup' || (snap.type === planDay.type && JSON.stringify(snap.subjects || []) === JSON.stringify(planDay.subjects || []))) return planDay;
  const st = { ...DEFAULT_SETTINGS, ...settingsIn };
  const day = { ...planDay, type: snap.type, subjects: snap.subjects || [], lecture: snap.lecture || planDay.lecture, title: snap.title || planDay.title };
  day.steps = stepsFor(day, st);
  day.hours = day.steps.filter((s) => !s.optional).reduce((n, s) => n + s.hours, 0);
  day.targets = targetsFor(day, st, ((st.overrides || {})[day.date] || {}).qFactor || 1);
  return day;
}

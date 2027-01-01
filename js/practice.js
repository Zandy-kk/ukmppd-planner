// The practice window: one timed set from opening to result, and the untimed redo round.
// All rules (time, score, two devices) live in quiz.js; this file is only the screen.
import * as Q from './quiz.js';
import { openSet, loadPictures, picture } from './practice-data.js';

const LETTERS = 'ABCDEFGH';
const LOW = 10 * 60000;
const svg = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const NEXT = svg('<path d="M9 6l6 6-6 6"/>');
const GRID = svg('<path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z"/>');
const PAUSE = svg('<path d="M8 5v14M16 5v14"/>');
const ic = (s) => `<span class="pq-ic" aria-hidden="true">${s}</span>`;
const many = (k, one, more = `${one}s`) => `${k} ${k === 1 ? one : more}`;
function pauseLine({ times, ms }) {
  if (!times) return '';
  const m = Math.round(ms / 60000), long = m < 1 ? 'less than a minute' : m < 60 ? many(m, 'minute') : `${Math.floor(m / 60)} h ${m % 60} min`;
  return `Paused ${times === 1 ? 'once' : `${times} times`}, ${long}${times === 1 ? '' : ' in total'}.`;
}

export function createPractice({ root, esc, icons, now, getAttempt, saveAttempt, saveFinished, sync, toast, backHref, device }) {
  let n = null, run = 0; // run changes with every opening and leaving, so late results can be ignored
  let set = null, att = null, index = {}, screen = '', pos = 0, filter = null;
  let redo = null, rpos = 0, picsBusy = false, missing = 0;
  let timer = 0, warned = false, ending = false, dlg = null;

  const $ = (sel) => root.querySelector(sel);
  const posKey = () => `pos.${n}`;
  const redoKey = () => `redo.${n}`;
  const top = () => window.scrollTo({ top: 0, behavior: 'instant' });
  const focusHead = () => { const h = $('[data-head]'); if (h) h.focus({ preventScroll: true }); };
  const say = (text) => { const el = $('[data-live]'); if (el) el.textContent = text; };
  const LIVE = '<p class="pq-sr" aria-live="polite" data-live></p>';

  function draw(name, html) {
    clearInterval(timer); timer = 0; screen = name;
    root.innerHTML = `<div class="pq pq-${name}">${html}</div>`;
    top();
  }
  const backIcon = (label) => `<a class="pq-back" href="${esc(backHref(n))}" aria-label="${label}">${ic(icons.back)}</a>`;
  const plainTop = () => `<header class="pq-top">${backIcon('Back to the plan')}<span class="pq-name">Set ${esc(n)}</span></header>`;

  // ----- opening -----
  async function load() {
    const my = ++run; const live = () => my === run;
    set = null; att = null; picsBusy = false; missing = 0;
    draw('loading', `${plainTop()}<div class="pq-page"><h1 class="ttl" role="status">Opening set ${esc(n)}…</h1><p class="note" data-step></p></div>`);
    try { await sync(); } catch (e) { console.warn('Sync failed', e); }
    if (!live()) return;
    const mine = getAttempt(n);
    let opened;
    try { opened = await openSet(n, !!mine && !mine.finished); } catch (e) { if (live()) failed(e); return; }
    if (!live()) return;
    set = opened; index = Object.fromEntries(set.questions.map((q, i) => [q.id, i]));
    att = getAttempt(n) || null;
    const pics = loadPics((d, t) => { const el = $('[data-step]'); if (el) el.textContent = `Loading pictures ${d} of ${t}`; });
    if (att) { route(); return; }
    await pics;
    if (live() && screen === 'loading') { att = getAttempt(n) || null; route(); }
  }

  function failed(e) {
    const known = { missing: `Set ${esc(n)} isn't here yet.`, signin: 'Sign in to open the practice sets.' }[e.code];
    if (!known) console.warn('Set not opened', e);
    draw('error', `${plainTop()}<div class="pq-page">
      <h1 class="ttl" tabindex="-1" data-head>${known || "The set couldn't be opened. Check your connection."}</h1>
      <div class="pq-acts">${known ? '' : '<button type="button" class="btn p" data-act="retry">Try again</button>'}<a class="btn" href="${esc(backHref(n))}">Back to the plan</a></div></div>`);
    focusHead();
  }

  function route() {
    if (!att) ready();
    else if (att.finished) result();
    else if (Q.paused(att)) rest();
    else if (!Q.timeLeft(att, now())) end();
    else exam();
  }

  // ----- pictures -----
  async function loadPics(onStep = () => {}) {
    const my = run; picsBusy = true; showPics();
    const left = await loadPictures(set.questions.flatMap((q) => q.images || []), (d, t) => {
      if (my === run) { onStep(d, t); showPics(); }
    });
    if (my !== run) return;
    picsBusy = false; missing = left.length; showPics();
  }
  async function retryPics() {
    if (picsBusy) return;
    const my = run; await loadPics();
    if (my === run && missing) toast(`${many(missing, 'picture')} still didn't load.`);
  }
  // Fills only the places whose state changed, so a picture on the screen never flickers.
  function showPics() {
    root.querySelectorAll('[data-pic]').forEach((box) => {
      const [i, k] = box.dataset.pic.split('-').map(Number); const src = picture(set.questions[i].images[k]);
      swap(box, src ? 'ok' : picsBusy ? 'busy' : 'missing', {
        ok: () => `<button type="button" class="pq-thumb" data-act="zoom" data-i="${i}" data-k="${k}" aria-label="Enlarge picture ${k + 1} of question ${i + 1}"><img src="${src}" alt="" decoding="async"></button>`,
        busy: () => '<span class="pq-wait">Loading picture…</span>',
        missing: () => '<span class="pq-wait">Picture not loaded <button type="button" class="btn" data-act="pics">Try again</button></span>',
      });
    });
    const warn = $('[data-warn]');
    if (warn) swap(warn, picsBusy ? 'busy' : `missing${missing}`, {
      busy: () => '<p class="note">Loading pictures…</p>',
      [`missing${missing}`]: () => (missing ? `<div class="banner warn pq-warn"><span>${many(missing, 'picture')} didn't load</span><button type="button" class="btn" data-act="pics">Try again</button></div>` : ''),
    });
  }
  function swap(box, state, html) {
    if (box.dataset.state === state) return;
    const had = box.contains(document.activeElement);
    box.dataset.state = state; box.innerHTML = html[state]();
    if (had) (box.querySelector('button') || box).focus({ preventScroll: true });
  }

  // ----- parts of a question -----
  const stem = (q, i) => `<p class="pq-stem" lang="id">${esc(q.stem)}</p>${(q.images || []).map((_, k) => `<div class="pq-pic" data-pic="${i}-${k}" tabindex="-1"></div>`).join('')}`;
  const radios = (q) => `<fieldset class="pq-opts"><legend class="pq-sr">Answer options</legend>${q.options.map((o, i) => `
    <label class="pq-opt"><input type="radio" name="pq-o" value="${i}"><span class="pq-let">${LETTERS[i]}</span><span class="pq-txt" lang="id">${esc(o)}</span></label>`).join('')}</fieldset>`;
  function key(q, mine) {
    const not = Q.trap(q);
    const rows = q.options.map((o, i) => {
      const right = i === q.answer, own = i === mine;
      const mark = right ? `${ic(icons.check(16))}${own ? 'Your answer, right' : 'Right answer'}` : own ? `${ic(icons.x)}Your answer` : '';
      return `<li class="pq-opt${right ? ' right' : own ? ' wrong' : ''}"><span class="pq-let">${LETTERS[i]}</span><span class="pq-txt"><span lang="id">${esc(o)}</span>${mark ? `<span class="pq-mark">${mark}</span>` : ''}</span></li>`;
    }).join('');
    return `<ul class="pq-opts">${rows}</ul>${mine === null ? '<p class="pq-none">Not answered</p>' : ''}
      ${q.why ? `<p class="pq-why" lang="id">${esc(q.why)}</p>` : ''}
      ${not ? `<p class="pq-not"><b>Why not ${LETTERS[not.option]}:</b> <span lang="id">${esc(not.text)}</span></p>` : ''}
      ${q.note ? `<p class="pq-note"><b>Note</b> <span lang="id">${esc(q.note)}</span></p>` : ''}`;
  }

  // ----- ready -----
  function ready() {
    const q = set.questions.length, min = esc(set.minutes);
    draw('ready', `${plainTop()}<div class="pq-page">
      <h1 class="pq-h" tabindex="-1" data-head>Kompre set ${esc(n)}</h1>
      <ul class="pq-facts">
        <li>${many(q, 'question')}, ${min} minutes.</li>
        <li>Pause stops the clock. Going back to the plan does too.</li>
        <li>Without a pause it keeps running, also when you close the page or the phone locks.</li>
        <li>Your answers are saved on the way.</li>
        <li>The key comes after you finish.</li>
      </ul>
      <div data-warn role="status" tabindex="-1"></div>
      <div class="pq-acts"><button type="button" class="btn p" data-act="start">Start · ${min} minutes</button><a class="btn" href="${esc(backHref(n))}">Back to the plan</a></div></div>`);
    showPics(); focusHead();
  }
  function start() {
    att = getAttempt(n) || null;
    if (!att) {
      att = Q.newAttempt({ set: n, minutes: set.minutes }, now());
      device.set(posKey(), 0); device.set(redoKey(), null);
      saveAttempt(n, att);
    }
    if (screen === 'ready') route();
  }

  // ----- paused: nothing of the set is on the screen, so a pause is no extra time to think -----
  function rest() {
    const total = set.questions.length, done = total - Q.unanswered(att, set.questions).length;
    draw('paused', `${plainTop()}<div class="pq-page">
      <h1 class="pq-h" tabindex="-1" data-head>Paused</h1>
      <div><p class="pq-score">${Q.clock(Q.timeLeft(att, now()))} <span>left</span></p>
        <p class="note">${done} of ${total} answered. The clock waits until you resume.</p></div>
      <div class="pq-acts"><button type="button" class="btn p" data-act="resume">Resume</button><a class="btn" href="${esc(backHref(n))}">Back to the plan</a></div></div>`);
    focusHead();
  }
  function pause() {
    if (screen !== 'exam' || !stillOpen()) return;
    closeDialog(); att = Q.pause(att, now()); rest(); saveAttempt(n, att);
  }
  function resume() {
    att = getAttempt(n) || att;
    if (Q.paused(att)) { att = Q.resume(att, now()); saveAttempt(n, att); }
    if (screen === 'paused') route();
  }

  // ----- the timed set -----
  const grid = () => `<div class="pq-grid">${set.questions.map((_, i) => `<button type="button" class="pq-cell" data-act="go" data-i="${i}">${i + 1}${ic(icons.flag)}</button>`).join('')}</div>
    <ul class="pq-legend" aria-hidden="true">
      <li><span class="pq-cell is-a"></span>Answered</li><li><span class="pq-cell"></span>Not answered</li>
      <li><span class="pq-cell is-f">${ic(icons.flag)}</span>Flagged</li><li><span class="pq-cell is-now"></span>Current</li></ul>`;

  function exam() {
    // Where you were on this device; on another one, the first question without an answer.
    const was = device.get(posKey()), open = Q.unanswered(att, set.questions)[0];
    pos = was !== null && set.questions[was] ? was : open ? index[open.id] : 0;
    draw('exam', `<header class="pq-top">${backIcon('Pause and go back to the plan')}<span class="pq-name">Set ${esc(n)}</span>
        <span class="pq-clock" role="timer" aria-live="off" aria-label="Time left" data-clock></span>
        <button type="button" class="btn pq-pause" data-act="pause">${ic(PAUSE)}Pause</button>
        <button type="button" class="btn" data-act="finish">Finish</button></header>${LIVE}
      <div class="pq-cols"><div class="pq-main"><div data-q></div>
          <nav class="pq-bottom" aria-label="Move between questions">
            <button type="button" class="btn" data-act="prev">${ic(icons.back)}Previous</button>
            <button type="button" class="btn pq-open" data-act="grid">${ic(GRID)}<span><span data-count></span><span class="pq-sr">, show all questions</span></span></button>
            <button type="button" class="btn p" data-act="next"></button></nav>
          <p class="pq-hint meta">Keys: A–E choose, ← → move, F flag</p></div>
        <aside class="pq-side" aria-label="All questions"><p class="meta" data-count></p>${grid()}</aside></div>`);
    warned = Q.timeLeft(att, now()) <= LOW;
    drawQuestion();
    timer = setInterval(tick, 500); tick();
  }

  function drawQuestion() {
    const q = set.questions[pos], total = set.questions.length;
    $('[data-q]').innerHTML = `<div class="pq-qh"><h1 class="pq-num" tabindex="-1" data-head>Question ${pos + 1} of ${total}</h1>
      <button type="button" class="btn pq-flag" data-act="flag">${ic(icons.flag)}<span></span></button></div>${stem(q, pos)}${radios(q)}`;
    $('[data-act="prev"]').disabled = pos === 0;
    $('[data-act="next"]').innerHTML = pos === total - 1 ? 'Finish' : `Next${ic(NEXT)}`;
    showPics(); paint(); top(); focusHead();
    // Keep the current number visible in the side panel without moving the page.
    const side = $('.pq-side'), cell = side.querySelector(`[data-i="${pos}"]`);
    if (cell.offsetTop < side.scrollTop || cell.offsetTop + cell.offsetHeight > side.scrollTop + side.clientHeight) side.scrollTop = cell.offsetTop - side.clientHeight / 2;
  }

  // Brings choice, flag, numbers and count up to date in place.
  function paint() {
    const on = Q.chosen(att, set.questions[pos].id), isF = Q.flagged(att, set.questions[pos].id);
    root.querySelectorAll('.pq-opt').forEach((el, i) => { el.classList.toggle('on', i === on); el.querySelector('input').checked = i === on; });
    const f = $('.pq-flag'); f.setAttribute('aria-pressed', isF); f.lastElementChild.textContent = isF ? 'Flagged' : 'Flag';
    document.querySelectorAll('.pq-cell[data-i]').forEach((el) => {
      const i = Number(el.dataset.i), { id } = set.questions[i];
      const a = Q.chosen(att, id) !== null, fl = Q.flagged(att, id);
      const label = `Question ${i + 1}, ${a ? 'answered' : 'not answered'}${fl ? ', flagged' : ''}`;
      if (el.getAttribute('aria-label') !== label) {
        el.setAttribute('aria-label', label); el.classList.toggle('is-a', a); el.classList.toggle('is-f', fl);
      }
      if (el.classList.contains('is-now') !== (i === pos)) {
        el.classList.toggle('is-now', i === pos);
        if (i === pos) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
      }
    });
    const total = set.questions.length, text = `${total - Q.unanswered(att, set.questions).length} of ${total} answered`;
    root.querySelectorAll('[data-count]').forEach((el) => { if (el.textContent !== text) el.textContent = text; });
  }

  function tick() {
    if (screen !== 'exam') return;
    const left = Q.timeLeft(att, now());
    if (!left) { timeUp(); return; }
    const el = $('[data-clock]'), text = Q.clock(left);
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('low', left <= LOW);
    if (left <= LOW && !warned) { warned = true; say('10 minutes left'); }
  }

  // True when the attempt is still open and running; otherwise the screen changes to what it is now.
  function stillOpen() {
    att = getAttempt(n) || att;
    if (att.finished) { end(); return false; }
    if (Q.paused(att)) { closeDialog(); rest(); return false; }
    if (Q.timeLeft(att, now())) return true;
    timeUp(); return false;
  }
  // Before a set ends by itself, ask the other devices: it may have been paused there.
  async function timeUp() {
    if (ending) return;
    const my = run; ending = true; clearInterval(timer); timer = 0;
    try { await sync(); } catch (e) { console.warn('Sync failed', e); }
    ending = false;
    if (my !== run || screen !== 'exam') return;
    att = getAttempt(n) || att; closeDialog(); route();
  }
  function save(next) { att = next; paint(); saveAttempt(n, att); }

  function choose(v, byKey) {
    if (screen === 'redo') { redoChoose(v); return; }
    const q = set.questions[pos];
    if (v >= q.options.length || !stillOpen()) return;
    if (Q.chosen(att, q.id) === v) paint(); else save(Q.answer(att, q.id, v, now()));
    const el = byKey && screen === 'exam' && $(`input[name="pq-o"][value="${v}"]`);
    if (el) el.focus();
  }
  function toggleFlag() {
    if (screen === 'exam' && stillOpen()) save(Q.flag(att, set.questions[pos].id, now()));
  }
  function go(i) {
    if (i < 0 || i >= set.questions.length || !stillOpen()) return;
    pos = i; device.set(posKey(), pos); drawQuestion();
  }
  function end() {
    closeDialog();
    const cur = getAttempt(n) || att;
    att = Q.finish(cur, set.questions, now());
    if (!att.finished) { route(); return; } // paused on another device in the meantime
    if (!cur.finished) { device.set(posKey(), null); saveFinished(n, att); }
    if (screen !== 'result') result();
  }

  // ----- dialogs -----
  function closeDialog() {
    const d = dlg; dlg = null;
    if (d) { if (d.open) d.close(); d.remove(); }
  }
  function openDialog(cls, html, opener) {
    closeDialog();
    // Safari does not focus a clicked button; the browser returns the focus to whatever had it before.
    if (opener) opener.focus({ preventScroll: true });
    const d = document.createElement('dialog'); dlg = d;
    d.className = `pq-dlg ${cls}`; d.setAttribute('aria-labelledby', 'pq-dlg-t'); d.innerHTML = html;
    d.addEventListener('click', (e) => { if (e.target === d || e.target.classList.contains('pq-pan')) closeDialog(); else onClick(e); });
    d.addEventListener('close', () => { d.remove(); if (dlg === d) dlg = null; });
    document.body.append(d); d.showModal();
    return d;
  }
  const closeButton = `<button type="button" class="btn pq-close" data-act="close" aria-label="Close">${ic(icons.x)}</button>`;

  function openGrid(b) {
    const d = openDialog('', `<div class="pq-dlg-in"><div class="pq-dlg-h"><h2 class="ttl" id="pq-dlg-t">All questions</h2>${closeButton}</div>${grid()}</div>`, b);
    paint(); d.querySelector('.is-now[data-i]').focus();
  }
  function askFinish(b) {
    if (!stillOpen()) return;
    const all = set.questions.map((_, i) => i), total = all.length;
    const open = all.filter((i) => Q.chosen(att, set.questions[i].id) === null);
    const flags = all.filter((i) => Q.flagged(att, set.questions[i].id));
    const list = (ids) => `<div class="pq-nums">${ids.map((i) => `<button type="button" class="btn" data-act="go" data-i="${i}" aria-label="Go to question ${i + 1}">${i + 1}</button>`).join('')}</div>`;
    const d = openDialog('', `<div class="pq-dlg-in"><h2 class="ttl" id="pq-dlg-t">Finish set ${esc(n)}?</h2>
      ${open.length ? `<p>${many(open.length, 'question')} not answered:</p>${list(open)}` : `<p>All ${total} questions are answered.</p>`}
      ${flags.length ? `<p>${flags.length} flagged:</p>${list(flags)}` : ''}
      <p class="note">You can't change answers afterwards.</p>
      <div class="pq-acts pq-dlg-f"><button type="button" class="btn" data-act="close" data-first>Keep going</button><button type="button" class="btn p" data-act="end">Finish now</button></div></div>`, b);
    d.querySelector('[data-first]').focus();
  }
  function zoom(b) {
    const i = Number(b.dataset.i), k = Number(b.dataset.k), name = `Picture ${k + 1} of question ${i + 1}`;
    openDialog('pq-zoom', `<h2 class="pq-sr" id="pq-dlg-t">${name}</h2>${closeButton}
      <div class="pq-pan"><button type="button" class="pq-img" data-act="scale" aria-label="Larger view" aria-pressed="false"><img src="${picture(set.questions[i].images[k])}" alt="${name}"></button></div>`, b);
  }
  function scale(b, e) {
    const img = b.firstElementChild, pan = b.parentElement, box = img.getBoundingClientRect();
    const big = b.getAttribute('aria-pressed') !== 'true';
    // Keep the tapped spot in view; a key press has no position, so take the middle.
    const at = e.detail ? [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height] : [0.5, 0.5];
    b.setAttribute('aria-pressed', big);
    img.style.width = big ? `${Math.max(box.width * 2.5, img.naturalWidth)}px` : '';
    if (big) { pan.scrollLeft = at[0] * img.offsetWidth - pan.clientWidth / 2; pan.scrollTop = at[1] * img.offsetHeight - pan.clientHeight / 2; }
  }

  // ----- result -----
  function storedRedo() {
    const r = device.get(redoKey());
    const ok = r && Array.isArray(r.ids) && r.ids.length && r.a && r.ids.every((id) => id in index);
    return ok && r.ids.some((id) => !(id in r.a)) ? r : null;
  }
  function result() {
    const { q, c, subj } = att.score, wrong = Q.pick(att, set.questions, 'wrong').length;
    const none = Q.unanswered(att, set.questions).length, old = storedRedo();
    if (!filter) filter = wrong ? 'wrong' : 'all';
    const rows = Object.entries(subj).sort(([a, x], [b, y]) => x[0] / x[1] - y[0] / y[1] || y[1] - x[1] || a.localeCompare(b));
    const tab = (id, label) => `<button type="button" data-act="filter" data-f="${id}" aria-pressed="${filter === id}">${label} ${Q.pick(att, set.questions, id).length}</button>`;
    draw('result', `${plainTop()}<div class="pq-page">
      <h1 class="pq-h" tabindex="-1" data-head>Set ${esc(n)} result</h1>
      ${att.auto ? '<p class="note">Time was up, so the set finished by itself.</p>' : ''}
      <div><p class="pq-score">${c} of ${q} <span>${Math.round((c / q) * 100)}%</span></p>
        <p class="note">${Math.ceil(Q.timeUsed(att) / 60000)} of ${esc(att.minutes)} minutes used. ${none ? `${many(none, 'question')} not answered.` : 'Every question answered.'} ${pauseLine(Q.pauses(att))}</p></div>
      <section class="card"><h2 class="ttl">Score per subject</h2><ul class="pq-subj">${rows.map(([name, [right, all]]) => `
        <li><span>${esc(name)}</span><span class="meta">${right} of ${all}</span><div class="bar" aria-hidden="true"><i style="width:${(right / all) * 100}%"></i></div></li>`).join('')}</ul></section>
      <div class="pq-acts">${old ? `<button type="button" class="btn p" data-act="redoOn">Continue the redo round · ${Q.redoResult(old, set.questions).answered} of ${old.ids.length}</button>`
        : wrong ? `<button type="button" class="btn p" data-act="redo">Redo the wrong ones (${wrong})</button>` : ''}<a class="btn" href="${esc(backHref(n))}">Back to the plan</a></div>
      <section><h2 class="ttl">Review</h2>
        <div class="pq-seg" role="group" aria-label="Show questions">${tab('wrong', 'Wrong')}${tab('flagged', 'Flagged')}${tab('all', 'All')}</div>
        <div data-list></div></section></div>`);
    drawList(); focusHead();
  }
  function drawList() {
    const list = Q.pick(att, set.questions, filter);
    $('[data-list]').innerHTML = list.length ? `<ol class="pq-list">${list.map((q) => {
      const i = index[q.id];
      return `<li class="pq-item"><h3 class="pq-num">Question ${i + 1} <span class="meta">${esc(q.subject || '')}</span></h3>${stem(q, i)}${key(q, Q.chosen(att, q.id))}</li>`;
    }).join('')}</ol>` : `<p class="note pq-empty">${filter === 'flagged' ? "You didn't flag any questions." : 'No wrong answers in this set.'}</p>`;
    showPics();
  }
  function setFilter(b) {
    filter = b.dataset.f;
    root.querySelectorAll('[data-act="filter"]').forEach((el) => el.setAttribute('aria-pressed', el === b));
    drawList();
  }

  // ----- redo round -----
  function openRedo(r) {
    redo = r; rpos = Math.max(0, r.ids.findIndex((id) => !(id in r.a)));
    device.set(redoKey(), redo);
    draw('redo', `<header class="pq-top"><span class="pq-name">Redo · set ${esc(n)}</span><span class="pq-clock" data-at></span>
        <button type="button" class="btn" data-act="stop">Stop</button></header>${LIVE}
      <div class="pq-main"><div data-q></div>
        <nav class="pq-bottom" aria-label="Move between questions">
          <button type="button" class="btn" data-act="prev">${ic(icons.back)}Previous</button>
          <button type="button" class="btn p" data-act="next"></button></nav>
        <p class="pq-hint meta">Keys: A–E choose, ← → move</p></div>`);
    drawRedo();
  }
  const redoQuestion = () => set.questions[index[redo.ids[rpos]]];
  function drawRedo() {
    const q = redoQuestion(), i = index[q.id];
    $('[data-at]').textContent = `${rpos + 1} of ${redo.ids.length}`;
    $('[data-q]').innerHTML = `<div class="pq-qh"><h1 class="pq-num" tabindex="-1" data-head>Question ${i + 1} <span class="meta">${esc(q.subject || '')}</span></h1></div>${stem(q, i)}<div data-opts></div>`;
    $('[data-act="prev"]').disabled = rpos === 0;
    $('[data-act="next"]').innerHTML = rpos === redo.ids.length - 1 ? 'See the outcome' : `Next${ic(NEXT)}`;
    say(''); drawRedoOptions(); showPics(); top(); focusHead();
  }
  function drawRedoOptions() {
    const q = redoQuestion(), done = q.id in redo.a;
    $('[data-opts]').innerHTML = done ? key(q, redo.a[q.id]) : radios(q);
    $('[data-act="next"]').disabled = !done;
  }
  function redoChoose(v) {
    const q = redoQuestion();
    if (v >= q.options.length || q.id in redo.a) return;
    redo = Q.redoAnswer(redo, q.id, v); device.set(redoKey(), redo);
    drawRedoOptions();
    say(v === q.answer ? 'Right.' : `Wrong. The right answer is ${LETTERS[q.answer]}: ${q.options[q.answer]}`);
    // The chosen radio is gone now, so the focus goes to the next step.
    $('[data-act="next"]').focus({ preventScroll: true });
  }
  function redoGo(i) {
    if (i < 0 || (i > rpos && !(redo.ids[rpos] in redo.a))) return;
    if (i >= redo.ids.length) { redoEnd(); return; }
    rpos = i; drawRedo();
  }
  function redoEnd() {
    const r = Q.redoResult(redo, set.questions);
    device.set(redoKey(), null);
    draw('redone', `${plainTop()}<div class="pq-page">
      <h1 class="pq-h" tabindex="-1" data-head>You got ${r.right} of ${r.total} right this time.</h1>
      <p class="note">Your first score, ${att.score.c} of ${att.score.q}, stays as it is.</p>
      <div class="pq-acts">${r.wrong.length ? `<button type="button" class="btn p" data-act="redoWrong">Redo the ${r.wrong.length} still wrong</button>` : ''}<button type="button" class="btn" data-act="stop">Back to the result</button></div></div>`);
    focusHead();
  }

  // ----- input -----
  const step = (d) => (screen === 'redo' ? redoGo(rpos + d) : go(pos + d));
  const acts = {
    retry: () => load(),
    pics: () => retryPics(),
    start,
    flag: toggleFlag,
    prev: () => step(-1),
    next: (b) => (screen === 'exam' && pos === set.questions.length - 1 ? askFinish(b) : step(1)),
    go: (b) => { const i = Number(b.dataset.i); closeDialog(); go(i); },
    grid: openGrid,
    finish: askFinish,
    pause,
    resume,
    end: () => end(),
    close: () => closeDialog(),
    zoom,
    scale,
    filter: setFilter,
    redo: () => openRedo(Q.newRedo(Q.pick(att, set.questions, 'wrong'))),
    redoOn: () => { const r = storedRedo(); if (r) openRedo(r); else result(); },
    redoWrong: () => openRedo(Q.newRedo(Q.redoResult(redo, set.questions).wrong.map((id) => set.questions[index[id]]))),
    stop: () => result(),
  };
  function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (b && acts[b.dataset.act]) acts[b.dataset.act](b, e);
  }
  function onChange(e) { if (e.target.name === 'pq-o') choose(Number(e.target.value)); }
  function onKey(e) {
    if (screen !== 'exam' && screen !== 'redo') return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.target instanceof Element && e.target.closest('input:not([type="radio"]), textarea, select, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'arrowright') {
      e.preventDefault(); // a focused radio would change the answer
      const d = k === 'arrowleft' ? -1 : 1;
      if (screen === 'redo' || (pos + d >= 0 && pos + d < set.questions.length)) step(d);
    } else if (screen === 'redo' && (k === 'arrowup' || k === 'arrowdown') && e.target.name === 'pq-o') {
      e.preventDefault(); // here the first choice counts, so arrows only move and Space chooses
      const all = [...root.querySelectorAll('input[name="pq-o"]')];
      all[(all.indexOf(e.target) + (k === 'arrowup' ? -1 : 1) + all.length) % all.length].focus();
    } else if (k === 'f') {
      if (!e.repeat) toggleFlag();
    } else if (/^[a-e1-6]$/.test(k) && !e.repeat) {
      e.preventDefault();
      choose(/\d/.test(k) ? Number(k) - 1 : 'abcde'.indexOf(k), true);
    }
  }

  // ----- for the app -----
  function show(k) {
    if (k === n) return;
    if (n !== null) hide();
    n = k; filter = null; redo = null;
    root.setAttribute('aria-live', 'off'); // this window announces by itself what matters
    root.addEventListener('click', onClick); root.addEventListener('change', onChange);
    document.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', tick);
    load();
  }
  function hide() {
    if (n === null) return;
    // Leaving for the plan pauses a running set; closing the page does not come along here.
    const k = n, cur = screen === 'exam' ? getAttempt(n) : null;
    root.setAttribute('aria-live', 'polite');
    run++; closeDialog(); clearInterval(timer); timer = 0;
    root.removeEventListener('click', onClick); root.removeEventListener('change', onChange);
    document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', tick);
    n = null; set = null; att = null; screen = ''; ending = false;
    const held = cur && Q.pause(cur, now());
    if (held !== cur) saveAttempt(k, held);
  }
  function refresh() {
    if (n === null || !set) return;
    const next = getAttempt(n) || null;
    if (Q.same(next, att)) return;
    att = next;
    if (att && !att.finished && !Q.paused(att) && screen === 'exam') { paint(); tick(); return; }
    if (att && Q.paused(att) && screen === 'paused') { inPlace(rest); return; }
    if (att && att.finished && (screen === 'redo' || screen === 'redone')) return;
    if (att && att.finished && screen === 'result') { inPlace(result); return; }
    closeDialog(); route();
  }
  function inPlace(redraw) {
    const y = window.scrollY, el = document.activeElement;
    const same = el && root.contains(el) && el.dataset.act ? `[data-act="${el.dataset.act}"]` : null;
    const nth = same ? [...root.querySelectorAll(same)].indexOf(el) : -1;
    redraw();
    const again = same && root.querySelectorAll(same)[nth];
    if (again) again.focus({ preventScroll: true });
    window.scrollTo({ top: y, behavior: 'instant' });
  }

  return { show, hide, refresh };
}

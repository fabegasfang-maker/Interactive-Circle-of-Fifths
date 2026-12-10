'use strict';
/* ==========================================================================
   app.js — UI: explorer (top of page) and Ear & Guess trainer (bottom).
   Each has its own wheel, key, genre and mode.
   Depends on theory.js, audio.js, fretboard.js (loaded before this file).
   ========================================================================== */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ------------------------------------------------------------------ state */
const state = {            // explorer
  mode: 'major',
  sig: 0,                  // pitch class of the (relative) major key → wheel position
  genre: 'pop',
  seventh: false,
  autoplay: true,
  cur: 'I',
  path: ['I'],
  rot: 0,
  flash: null,
  names: NOTE_DEFAULT,
};

const trainer = {          // ear & guess trainer
  mode: 'major',
  genre: 'pop',
  seventh: false,
  randomKey: true,
  earOnly: false,
  q: null,
  phase: 'idle',           // idle | playing | guess | done
  hint: false,
  ok: false,
  score: 0, total: 0, streak: 0, best: 0,
  playing: null,
  timers: [],
  picked: null,
  rot: 0,
  flash: null,
};

/* ------------------------------------------------------------------ helpers */
const chords = () => buildChords(state.sig, state.mode);
const byId = (id) => chords().find((c) => c.id === id);
const cName = (c) => chordName(c, state.seventh, state.names);
const keyIdxOf = (sig) => (sig * 7) % 12;
const keyLabel = () => `${state.names[tonicPc(state.sig, state.mode)]}${state.mode === 'minor' ? 'm' : ''}`;

function setKey(sig, mode) {
  state.sig = sig;
  if (mode) state.mode = mode;
  state.names = nameMapFor(state.sig);
  state.cur = homeId(state.mode);
  state.path = [state.cur];
}

const isPiano = () => AudioEngine.getInstrument() === 'piano';
function soundSpec(spec, opts) { // {pc, q}
  if (isPiano()) return AudioEngine.playChord(spec.pc, TONES[spec.q], opts);
  return AudioEngine.playVoicing(voicing(spec.pc, spec.q).frets, opts);
}
function sound(c, seventh, opts) {
  return soundSpec({ pc: c.pc, q: chordQuality(c, seventh) }, opts);
}

function setInstrument(i, { preview = false } = {}) {
  AudioEngine.setInstrument(i);
  try { localStorage.setItem('cof-instrument', i); } catch (e) { /* ignore */ }
  $$('#inst button, #t-inst button').forEach((b) => b.classList.toggle('on', b.dataset.inst === i));
  if (preview) sound(byId(state.cur), state.seventh);
}

/* ------------------------------------------------------------------ wheel drawing */
const R = [[156, 226], [98, 156], [66, 98]];
const pol = (r, a) => {
  const t = (a * Math.PI) / 180;
  return [r * Math.sin(t), -r * Math.cos(t)];
};
function sector(r0, r1, a0, a1) {
  const [x0, y0] = pol(r1, a0), [x1, y1] = pol(r1, a1);
  const [x2, y2] = pol(r0, a1), [x3, y3] = pol(r0, a0);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r1} ${r1} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
    + `L${x2.toFixed(2)} ${y2.toFixed(2)}A${r0} ${r0} 0 0 0 ${x3.toFixed(2)} ${y3.toFixed(2)}Z`;
}

/** Generic wheel painter. opts: {rot, map, names, flash, pick, ans, hub} */
function drawWheel(svg, { rot, map, names, flash, pick, ans, hub }) {
  let out = '';
  for (let ring = 0; ring < 3; ring++) {
    for (let i = 0; i < 12; i++) {
      const center = i * 30 + rot;
      const a0 = center - 15 + 0.5, a1 = center + 15 - 0.5;
      const info = map.get(`${ring}-${i}`);
      let style = '', cls = 'seg';
      if (info) {
        style = `fill:rgb(${FUNC_RGB[info.func]} / ${info.alpha.toFixed(2)})`;
        cls += ' in-key ' + info.cls;
      } else cls += ' out-key';
      if (flash && flash.ring === ring && flash.idx === i) cls += ' ' + flash.cls;
      if (pick && pick.ring === ring && pick.idx === i) cls += ' pick-wrong';
      if (ans && ans.ring === ring && ans.idx === i) cls += ' pick-right';
      out += `<path class="${cls}" style="${style}" d="${sector(R[ring][0], R[ring][1], a0, a1)}" data-ring="${ring}" data-idx="${i}"/>`;

      const [lx, ly] = pol((R[ring][0] + R[ring][1]) / 2 - (ring === 1 ? 5 : 0), center);
      const label = info
        ? names[info.c.pc] + (ring === 0 ? '' : ring === 1 ? 'm' : '°')
        : [MAJ_LABEL, MIN_LABEL, DIM_LABEL][ring][i];
      const size = ring === 0 ? 17 : ring === 1 ? 13.5 : 11;
      const hasPct = info && info.pct !== undefined;
      out += `<text x="${lx.toFixed(1)}" y="${(ly + (hasPct ? -2 : 4)).toFixed(1)}" class="lbl ring${ring}${info ? ' k' : ''}" style="font-size:${label.length > 4 ? size - 3 : size}px" text-anchor="middle">${label}</text>`;
      if (hasPct) {
        out += `<text x="${lx.toFixed(1)}" y="${(ly + (ring === 0 ? 13 : 11)).toFixed(1)}" class="pct" text-anchor="middle">${info.pct}%</text>`;
      }
      if (info && ring < 2) {
        const [rx, ry] = pol(R[ring][1] - (ring === 0 ? 12 : 9), center);
        out += `<text x="${rx.toFixed(1)}" y="${(ry + (ring === 0 ? 5 : 4)).toFixed(1)}" class="rn r${ring}" text-anchor="middle">${info.c.roman}</text>`;
      }
    }
  }
  svg.innerHTML = out + `<circle r="60" class="hub"/>` + hub;
}

/** rotation tween (shortest way round) */
function tweenRot(obj, target, paint, instant) {
  cancelAnimationFrame(obj._anim);
  const from = obj.rot;
  const diff = ((target - from) % 360 + 540) % 360 - 180;
  if (instant) { obj.rot = target; paint(); return; }
  const start = performance.now(), dur = 520;
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    obj.rot = from + diff * (1 - Math.pow(1 - t, 3));
    paint();
    if (t < 1) obj._anim = requestAnimationFrame(step); else obj.rot = target;
  };
  obj._anim = requestAnimationFrame(step);
}

/* ------------------------------------------------------------------ explorer: rendering */
function exploreMap() {
  const map = new Map();
  const probMap = new Map(probsFor(state.genre, state.mode, state.cur).map((p) => [p.id, p.pct]));
  chords().forEach((c) => {
    const s = segOf(c);
    const pct = probMap.get(c.id);
    const isCur = c.id === state.cur;
    let alpha = 0.16;
    if (pct !== undefined) alpha = 0.28 + Math.min(pct, 45) / 45 * 0.62;
    if (isCur) alpha = 0.95;
    map.set(`${s.ring}-${s.idx}`, { c, alpha, func: c.func, cls: isCur ? 'is-cur' : '', pct });
  });
  return map;
}

function renderWheel() {
  const c = byId(state.cur);
  drawWheel($('#wheel'), {
    rot: state.rot, map: exploreMap(), names: state.names, flash: state.flash,
    hub: `<text y="-12" class="hub-s" text-anchor="middle">คีย์ ${keyLabel()}</text>`
      + `<text y="22" class="hub-b" text-anchor="middle">${cName(c)}</text>`
      + `<text y="42" class="hub-s" text-anchor="middle">${c.roman}</text>`,
  });
}
const rotateToKey = (instant) => tweenRot(state, -keyIdxOf(state.sig) * 30, renderWheel, instant);

function flashSeg(c, cls = 'flash', ms = 700) {
  state.flash = { ...segOf(c), cls };
  renderWheel();
  setTimeout(() => { state.flash = null; renderWheel(); }, ms);
}

function renderKeyBar() {
  const labels = state.mode === 'major' ? KEY_CHIPS_MAJ : KEY_CHIPS_MIN;
  $('#keys').innerHTML = labels.map((l, i) => {
    const on = majorPcAt(i) === state.sig;
    return `<button class="chip${on ? ' on' : ''}" data-key="${i}" aria-pressed="${on}">${l}</button>`;
  }).join('');
  $$('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === state.mode));
  $$('#genre button').forEach((b) => b.classList.toggle('on', b.dataset.genre === state.genre));
  $('#seventh').checked = state.seventh;
  $('#autoplay').checked = state.autoplay;
}

/** fill a chord card; `p` = element id prefix ('' for explorer, 't-' for trainer) */
function renderChordCard(c, names, seventh, p = '') {
  const q = chordQuality(c, seventh);
  const v = voicing(c.pc, q);
  const nameStr = names[c.pc] + SUFFIX[q];
  $(`#${p}chord-name`).textContent = nameStr;
  $(`#${p}chord-sub`).textContent = `${c.roman} · ${QUALITY_TH[q]} · ${FUNC_LABEL[c.func]}`;
  $(`#${p}chord-notes`).textContent = TONES[q].map((t) => names[(c.pc + t) % 12]).join(' – ');
  $(`#${p}fret`).innerHTML = Fretboard.render(v, c.pc, { label: `ตารางจับคอร์ด ${nameStr}` });
  $(`#${p}fret-hint`).textContent = v.barre ? `ทาบคอร์ดที่ช่อง ${v.barre} (barre)` : (v.frets.every((f) => f <= 3) ? 'คอร์ดโอเพน' : 'ฟอร์มกดตรงตำแหน่งสูง');
}

function renderPredictor() {
  const probs = probsFor(state.genre, state.mode, state.cur);
  const from = byId(state.cur);
  $('#pred-title').innerHTML = `หลัง <b>${cName(from)}</b> <span class="muted">(${from.roman})</span> มักไปที่…`;
  $('#pred').innerHTML = probs.map((p) => {
    const c = byId(p.id);
    return `<li><button class="pred-row" data-go="${p.id}" style="--c:${FUNC_RGB[c.func]};--w:${p.pct}%">
      <span class="pred-bar"></span>
      <span class="pred-n">${cName(c)}</span><span class="pred-r">${c.roman}</span>
      <span class="pred-p">${p.pct}%</span></button></li>`;
  }).join('');
  $('#path').innerHTML = state.path.map((id) => {
    const c = byId(id);
    return `<span class="path-chip" style="--c:${FUNC_RGB[c.func]}">${cName(c)}</span>`;
  }).join('<span class="arrow">→</span>');
}

function renderExplore() {
  renderKeyBar();
  renderWheel();
  renderPredictor();
  renderChordCard(byId(state.cur), state.names, state.seventh);
}

function goChord(id, { play = true, pair = false } = {}) {
  const prev = state.cur;
  state.cur = id;
  if (state.path[state.path.length - 1] !== id) state.path.push(id);
  if (state.path.length > 12) state.path.shift();
  renderExplore();
  if (play && state.autoplay) {
    if (pair) {
      sound(byId(prev), state.seventh, { dur: 2.6 });
      sound(byId(id), state.seventh, { dur: 4, delay: 0.85 });
    } else sound(byId(id), state.seventh);
  }
}

function onExploreWheelClick(ring, idx) {
  const spec = chordOfSeg(ring, idx);
  const hit = chords().find((c) => {
    const s = segOf(c);
    return s.ring === ring && s.idx === idx;
  });
  if (hit) return goChord(hit.id);
  if (spec.kind === 'dim') { soundSpec({ pc: spec.pc, q: 'dim' }); return; }
  const mode = spec.kind === 'maj' ? 'major' : 'minor';
  setKey(mode === 'major' ? spec.pc : (spec.pc + 3) % 12, mode);
  renderExplore();
  rotateToKey();
  if (state.autoplay) sound(byId(state.cur), state.seventh);
}

function randomProgression() {
  let id = state.cur;
  const ids = [id];
  for (let i = 0; i < 3; i++) { id = pickNext(state.genre, state.mode, id); ids.push(id); }
  state.path = ids.slice();
  state.cur = ids[ids.length - 1];
  renderExplore();
  ids.forEach((x, i) => {
    setTimeout(() => flashSeg(byId(x), 'flash', 800), i * 900);
    sound(byId(x), state.seventh, { dur: 3, delay: i * 0.9 });
  });
}

/* ------------------------------------------------------------------ trainer */
const pcsEq = (a, b) => a.pc === b.pc && a.kind === b.kind;
function clearTimers() { trainer.timers.forEach(clearTimeout); trainer.timers = []; }
const later = (fn, ms) => trainer.timers.push(setTimeout(fn, ms));
const tLabel = (c) => trainer.q.names[c.pc] + SUFFIX[chordQuality(c, trainer.seventh)];
const tKeyLabel = (q) => `${q.names[tonicPc(q.sig, q.mode)]}${q.mode === 'minor' ? 'm' : ''}`;

function trainerMap() {
  const map = new Map();
  const q = trainer.q;
  if (!q || !(trainer.hint || trainer.phase === 'done')) return map;
  q.cs.forEach((c) => {
    const s = segOf(c);
    map.set(`${s.ring}-${s.idx}`, { c, alpha: 0.2, func: c.func, cls: '' });
  });
  return map;
}

function renderTWheel() {
  const q = trainer.q;
  const hub = q
    ? `<text y="-8" class="hub-s" text-anchor="middle">คีย์</text><text y="24" class="hub-b" text-anchor="middle">${tKeyLabel(q)}</text>`
    : `<text y="-8" class="hub-s" text-anchor="middle">ฝึกหู</text><text y="24" class="hub-b" text-anchor="middle">🎧</text>`;
  drawWheel($('#wheel2'), {
    rot: trainer.rot, map: trainerMap(), names: q ? q.names : NOTE_DEFAULT, flash: trainer.flash,
    pick: trainer.picked, ans: q && trainer.phase === 'done' ? q.answerSeg : null, hub,
  });
}

function flashT(c, ms = 750) {
  trainer.flash = { ...segOf(c), cls: 'flash' };
  renderTWheel();
  setTimeout(() => { trainer.flash = null; renderTWheel(); }, ms);
}

function newQuestion() {
  clearTimers();
  const { genre, mode } = trainer;
  const list = TEMPLATES[genre][mode];
  const tpl = list[Math.floor(Math.random() * list.length)];
  const sig = trainer.randomKey ? Math.floor(Math.random() * 12) : (trainer.q ? trainer.q.sig : 0);
  const cs = buildChords(sig, mode);
  const get = (id) => cs.find((c) => c.id === id);
  trainer.q = {
    sig, mode, genre, tpl, cs, names: nameMapFor(sig),
    leads: tpl.lead.map(get), answer: get(tpl.ans), answerSeg: segOf(get(tpl.ans)),
  };
  trainer.picked = null;
  trainer.hint = false;
  trainer.phase = 'playing';
  tweenRot(trainer, -keyIdxOf(sig) * 30, renderTWheel);
  renderTrainer();
  playLeads();
}

function playLeads(withAnswer = false) {
  const q = trainer.q;
  if (!q) return;
  clearTimers();
  AudioEngine.ensure();
  const seq = q.leads.slice();
  if (withAnswer) seq.push(q.answer);
  const step = 1.0;
  seq.forEach((c, i) => {
    sound(c, trainer.seventh, { dur: 3.2, delay: i * step });
    later(() => {
      trainer.playing = { c, idx: i, isAnswer: withAnswer && i === seq.length - 1 };
      renderTrainer();
      flashT(c);
    }, i * step * 1000);
  });
  later(() => {
    trainer.playing = null;
    if (trainer.phase === 'playing') trainer.phase = 'guess';
    renderTrainer();
  }, seq.length * step * 1000 + 250);
}

function trainerGuess(ring, idx) {
  if (!trainer.q) return newQuestion();
  if (trainer.phase !== 'guess') return;
  const q = trainer.q;
  const spec = chordOfSeg(ring, idx);
  trainer.picked = { ring, idx };
  trainer.phase = 'done';
  trainer.total += 1;
  const ok = pcsEq(spec, q.answer);
  if (ok) {
    trainer.score += 1; trainer.streak += 1;
    trainer.best = Math.max(trainer.best, trainer.streak);
    trainer.picked = null;
  } else trainer.streak = 0;
  trainer.ok = ok;
  AudioEngine.ding(ok);
  later(() => {
    if (!ok) soundSpec({ pc: spec.pc, q: spec.kind }, { dur: 2.6 });
    sound(q.answer, trainer.seventh, { dur: 4.5, delay: ok ? 0.3 : 1.0 });
  }, 450);
  trainer.playing = { c: q.answer, isAnswer: true };
  renderTWheel();
  renderTrainer();
}

function showTFret(html, name, sub) {
  $('#t-fret').innerHTML = html;
  $('#t-chord-name').textContent = name;
  $('#t-chord-sub').textContent = sub;
  $('#t-chord-notes').textContent = '';
  $('#t-fret-hint').textContent = '';
}

function renderTrainer() {
  const q = trainer.q;
  const ph = trainer.phase;
  $('#t-score').textContent = `${trainer.score}/${trainer.total}`;
  $('#t-streak').textContent = trainer.streak;
  $('#t-best').textContent = trainer.best;
  $('#t-ear').checked = trainer.earOnly;
  $('#t-rand').checked = trainer.randomKey;
  $('#t-seventh').checked = trainer.seventh;
  $$('#t-mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === trainer.mode));
  $$('#t-genre button').forEach((b) => b.classList.toggle('on', b.dataset.genre === trainer.genre));
  $$('[data-tact]').forEach((b) => { b.disabled = !q && b.dataset.tact !== 'new'; });
  const box = $('#trainer-body');

  if (!q) {
    box.innerHTML = `<p class="t-empty">กด <b>เริ่มข้อใหม่</b> ระบบจะเล่นคอร์ดนำ 2–3 คอร์ด แล้วให้คุณกดเดา <b>คอร์ดจบ</b> บนวงล้อ</p>`;
    showTFret('<div class="fret-empty">?</div>', 'Ear Trainer', 'ฟังก่อน แล้วกดวงล้อเพื่อเดา');
    return;
  }
  const hideNames = trainer.earOnly && ph !== 'done' && !trainer.hint;
  const slots = q.leads.map((c, i) => {
    const now = trainer.playing && trainer.playing.idx === i && !trainer.playing.isAnswer;
    return `<span class="slot${now ? ' now' : ''}" style="--c:${FUNC_RGB[c.func]}">${hideNames ? '♪' : tLabel(c)}</span>`;
  }).join('<span class="arrow">→</span>');
  const ans = ph === 'done'
    ? `<span class="slot ${trainer.ok ? 'ok' : 'bad'}" style="--c:${FUNC_RGB[q.answer.func]}">${tLabel(q.answer)}</span>`
    : `<span class="slot q">?</span>`;
  let msg = '';
  if (ph === 'playing') msg = '🎧 กำลังเล่นคอร์ดนำ… ตั้งใจฟัง';
  if (ph === 'guess') msg = '👆 กดคอร์ดที่คิดว่าเป็นคอร์ดจบบนวงล้อ';
  if (ph === 'done') {
    const lastId = q.tpl.lead[q.tpl.lead.length - 1];
    msg = `${trainer.ok ? '✅ ถูกต้อง!' : '❌ ยังไม่ใช่'} คำตอบคือ <b>${tLabel(q.answer)}</b> (${q.answer.roman})`
      + `<br><span class="muted">${explainStep(q.genre, q.mode, lastId, q.tpl.ans)}</span>`;
  }
  box.innerHTML = `
    <div class="t-meta"><span class="pill">คีย์ ${tKeyLabel(q)}</span>
      <span class="pill">${GENRE_NAME[q.genre]}</span>
      ${ph === 'done' || trainer.hint ? `<span class="pill">${q.tpl.name}</span>` : ''}</div>
    <div class="t-slots">${slots}<span class="arrow">→</span>${ans}</div>
    <p class="t-msg" aria-live="polite">${msg}</p>`;

  const show = trainer.playing ? trainer.playing.c : (ph === 'done' ? q.answer : null);
  if (show && !hideNames) renderChordCard(show, q.names, trainer.seventh, 't-');
  else if (show) showTFret('<div class="fret-empty">♪</div>', 'ฟังให้ดี', 'โหมดฝึกหูล้วน: ซ่อนชื่อคอร์ดนำ');
  else showTFret('<div class="fret-empty">?</div>', ph === 'guess' ? 'คอร์ดจบคืออะไร?' : '…', 'ตารางจับคอร์ดจะโชว์เมื่อเฉลย');
}

function resetTrainerQuestion() {
  clearTimers();
  trainer.q = null; trainer.phase = 'idle'; trainer.playing = null; trainer.picked = null; trainer.hint = false;
  tweenRot(trainer, 0, renderTWheel, true);
  renderTrainer();
}

/* ------------------------------------------------------------------ wiring */
function init() {
  window.addEventListener('pointerdown', () => AudioEngine.ensure(), { once: true });

  // ----- explorer
  $('#wheel').addEventListener('click', (e) => {
    const t = e.target.closest('.seg'); if (t) onExploreWheelClick(+t.dataset.ring, +t.dataset.idx);
  });
  $('#keys').addEventListener('click', (e) => {
    const b = e.target.closest('[data-key]'); if (!b) return;
    setKey(majorPcAt(+b.dataset.key));
    renderExplore(); rotateToKey();
    if (state.autoplay) sound(byId(state.cur), state.seventh);
  });
  $('#mode').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.dataset.mode === state.mode) return;
    state.mode = b.dataset.mode;
    setKey(state.sig);
    renderExplore(); rotateToKey();
  });
  $('#genre').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    state.genre = b.dataset.genre; renderExplore();
  });
  $('#seventh').addEventListener('change', (e) => { state.seventh = e.target.checked; renderExplore(); });
  $('#autoplay').addEventListener('change', (e) => { state.autoplay = e.target.checked; });
  $('#pred').addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (b) goChord(b.dataset.go, { pair: true });
  });
  $('#btn-play').addEventListener('click', () => {
    const c = byId(state.cur); sound(c, state.seventh); flashSeg(c);
  });
  $('#btn-home').addEventListener('click', () => goChord(homeId(state.mode)));
  $('#btn-rand').addEventListener('click', randomProgression);
  $('#btn-clear').addEventListener('click', () => { state.path = [state.cur]; renderPredictor(); });

  // ----- trainer
  $('#wheel2').addEventListener('click', (e) => {
    const t = e.target.closest('.seg'); if (t) trainerGuess(+t.dataset.ring, +t.dataset.idx);
  });
  $('#t-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.dataset.mode === trainer.mode) return;
    trainer.mode = b.dataset.mode; resetTrainerQuestion();
  });
  $('#t-genre').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.dataset.genre === trainer.genre) return;
    trainer.genre = b.dataset.genre; resetTrainerQuestion();
  });
  $('#t-seventh').addEventListener('change', (e) => { trainer.seventh = e.target.checked; renderTrainer(); });
  $('#t-ear').addEventListener('change', (e) => { trainer.earOnly = e.target.checked; renderTrainer(); });
  $('#t-rand').addEventListener('change', (e) => { trainer.randomKey = e.target.checked; });
  $('#trainer-panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tact]'); if (!b) return;
    const a = b.dataset.tact, q = trainer.q;
    if (a === 'new') newQuestion();
    if (!q) return;
    if (a === 'replay') playLeads(trainer.phase === 'done');
    if (a === 'tonic') { sound(q.cs[0], trainer.seventh, { dur: 4 }); flashT(q.cs[0]); }
    if (a === 'hint') { trainer.hint = true; renderTWheel(); renderTrainer(); }
    if (a === 'reveal' && trainer.phase !== 'done') {
      trainer.phase = 'done'; trainer.ok = false; trainer.total += 1; trainer.streak = 0;
      trainer.picked = null; trainer.playing = { c: q.answer, isAnswer: true };
      sound(q.answer, trainer.seventh, { dur: 4.5 });
      renderTWheel(); renderTrainer();
    }
  });
  $('#t-btn-play').addEventListener('click', () => {
    if (trainer.q && trainer.phase === 'done') sound(trainer.q.answer, trainer.seventh);
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, button')) return;
    if (e.key === ' ') { e.preventDefault(); $('#btn-play').click(); }
  });

  $('#inst').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (b) setInstrument(b.dataset.inst, { preview: true });
  });
  $('#t-inst').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (b) setInstrument(b.dataset.inst);
  });
  let saved = 'guitar';
  try { saved = localStorage.getItem('cof-instrument') || 'guitar'; } catch (e) { /* ignore */ }
  setInstrument(saved);

  setKey(0, 'major');
  state.rot = 0;
  renderExplore();
  renderTWheel();
  renderTrainer();
}

document.addEventListener('DOMContentLoaded', init);

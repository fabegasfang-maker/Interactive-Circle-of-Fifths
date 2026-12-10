'use strict';
/* ==========================================================================
   app.js — UI: wheel rendering, explorer, ear & guess trainer.
   Depends on theory.js, audio.js, fretboard.js (loaded before this file).
   ========================================================================== */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  tab: 'explore',      // 'explore' | 'trainer'
  mode: 'major',
  sig: 0,              // pitch class of the (relative) major key → wheel position
  genre: 'pop',
  seventh: false,
  autoplay: true,
  cur: 'I',            // current chord id (explorer)
  path: ['I'],
  rot: 0,              // wheel rotation (deg), animated
  flash: null,         // {ring, idx, cls} transient highlight
  names: NOTE_DEFAULT,
};

const trainer = {
  q: null,             // current question
  phase: 'idle',       // idle | playing | guess | done
  hint: false,
  earOnly: false,
  randomKey: true,
  score: 0, total: 0, streak: 0, best: 0,
  playing: null,       // chord currently sounding {pc, kind, q}
  timers: [],
  picked: null,
};

/* ------------------------------------------------------------------ helpers */
const chords = () => buildChords(state.sig, state.mode);
const byId = (id) => chords().find((c) => c.id === id);
const nm = () => nameMapFor(state.sig);
const cName = (c) => chordName(c, state.seventh, state.names);
const keyIdx = () => (state.sig * 7) % 12;
const keyLabel = () => `${state.names[tonicPc(state.sig, state.mode)]}${state.mode === 'minor' ? 'm' : ''}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function setKey(sig, mode) {
  state.sig = sig;
  if (mode) state.mode = mode;
  state.names = nameMapFor(state.sig);
  state.cur = homeId(state.mode);
  state.path = [state.cur];
}

/** play a chord object (from buildChords) on the "guitar" */
function sound(c, opts) {
  const quality = chordQuality(c, state.seventh);
  const v = voicing(c.pc, quality);
  return AudioEngine.playVoicing(v.frets, opts);
}
function soundSpec(spec, opts) { // spec: {pc, q}
  return AudioEngine.playVoicing(voicing(spec.pc, spec.q).frets, opts);
}

/* ------------------------------------------------------------------ wheel */
const R = [[150, 226], [102, 150], [66, 102]];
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

/** What to highlight for each wheel segment, depending on tab/phase. */
function segStyleMap() {
  const map = new Map(); // "ring-idx" → {id?, alpha, func, cls, pct?, label?}
  const cs = chords();
  const inTrainer = state.tab === 'trainer';
  const showKey = !inTrainer || trainer.hint || trainer.phase === 'done';
  const probs = !inTrainer ? probsFor(state.genre, state.mode, state.cur) : [];
  const probMap = new Map(probs.map((p) => [p.id, p.pct]));
  if (showKey) {
    cs.forEach((c) => {
      const s = segOf(c);
      const pct = probMap.get(c.id);
      const isCur = !inTrainer && c.id === state.cur;
      let alpha = 0.16;
      if (pct !== undefined) alpha = 0.28 + Math.min(pct, 45) / 45 * 0.62;
      if (isCur) alpha = 0.95;
      map.set(`${s.ring}-${s.idx}`, { c, alpha, func: c.func, cls: isCur ? 'is-cur' : '', pct, inKey: true });
    });
  }
  return map;
}

function renderWheel() {
  const svg = $('#wheel');
  const map = segStyleMap();
  const names = state.names;
  let out = '';
  const flash = state.flash;
  const pick = trainer.picked, ans = trainer.q && trainer.phase === 'done' ? trainer.q.answerSeg : null;

  for (let ring = 0; ring < 3; ring++) {
    for (let i = 0; i < 12; i++) {
      const center = i * 30 + state.rot;
      const a0 = center - 15 + 0.5, a1 = center + 15 - 0.5;
      const key = `${ring}-${i}`;
      const info = map.get(key);
      let style = '', cls = 'seg';
      if (info) {
        style = `fill:rgb(${FUNC_RGB[info.func]} / ${info.alpha.toFixed(2)})`;
        cls += ' in-key ' + info.cls;
      } else {
        cls += ' out-key';
      }
      if (flash && flash.ring === ring && flash.idx === i) cls += ' ' + flash.cls;
      if (pick && pick.ring === ring && pick.idx === i) cls += ' pick-wrong';
      if (ans && ans.ring === ring && ans.idx === i) cls += ' pick-right';
      out += `<path class="${cls}" style="${style}" d="${sector(R[ring][0], R[ring][1], a0, a1)}" data-ring="${ring}" data-idx="${i}"/>`;

      // label
      const [lx, ly] = pol((R[ring][0] + R[ring][1]) / 2, center);
      let label;
      if (info) {
        label = names[info.c.pc] + (ring === 0 ? '' : ring === 1 ? 'm' : '°');
      } else {
        label = [MAJ_LABEL, MIN_LABEL, DIM_LABEL][ring][i];
      }
      const size = ring === 0 ? 17 : ring === 1 ? 13.5 : 11;
      const long = label.length > 4;
      let t = `<text x="${lx.toFixed(1)}" y="${(ly + (info && info.pct !== undefined ? -2 : 4)).toFixed(1)}" class="lbl ring${ring}${info ? ' k' : ''}" style="font-size:${long ? size - 3 : size}px" text-anchor="middle">${label}</text>`;
      if (info && info.pct !== undefined) {
        t += `<text x="${lx.toFixed(1)}" y="${(ly + (ring === 0 ? 13 : 11)).toFixed(1)}" class="pct" text-anchor="middle">${info.pct}%</text>`;
      }
      if (info && ring < 2) {
        const [rx, ry] = pol(R[ring][1] - 9, center);
        t += `<text x="${rx.toFixed(1)}" y="${(ry + 3).toFixed(1)}" class="rn" text-anchor="middle">${info.c.roman}</text>`;
      }
      out += t;
    }
  }
  svg.innerHTML = out + renderHub();
}

function renderHub() {
  if (state.tab === 'trainer') {
    const q = trainer.q;
    const big = q ? `${state.names[tonicPc(q.sig, q.mode)]}${q.mode === 'minor' ? 'm' : ''}` : '?';
    return `<circle r="60" class="hub"/><text y="-8" class="hub-s" text-anchor="middle">${q ? 'คีย์' : 'ฝึกหู'}</text>`
      + `<text y="24" class="hub-b" text-anchor="middle">${q ? big : '🎧'}</text>`;
  }
  const c = byId(state.cur);
  return `<circle r="60" class="hub"/><text y="-12" class="hub-s" text-anchor="middle">คีย์ ${keyLabel()}</text>`
    + `<text y="22" class="hub-b" text-anchor="middle">${cName(c)}</text>`
    + `<text y="42" class="hub-s" text-anchor="middle">${c.roman}</text>`;
}

/* rotation tween: bring the key's major slot (relative major) to the top */
let rotAnim = null;
function rotateToKey(instant) {
  const target = -keyIdx() * 30;
  let from = state.rot;
  let diff = ((target - from) % 360 + 540) % 360 - 180;
  if (instant) { state.rot = target; renderWheel(); return; }
  cancelAnimationFrame(rotAnim);
  const start = performance.now(), dur = 520;
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const e = 1 - Math.pow(1 - t, 3);
    state.rot = from + diff * e;
    renderWheel();
    if (t < 1) rotAnim = requestAnimationFrame(step); else state.rot = target;
  };
  rotAnim = requestAnimationFrame(step);
}

function flashSeg(c, cls = 'flash', ms = 700) {
  const s = segOf(c);
  state.flash = { ...s, cls };
  renderWheel();
  setTimeout(() => { state.flash = null; renderWheel(); }, ms);
}

/* ------------------------------------------------------------------ explorer */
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

function renderChordCard(c, title) {
  const q = chordQuality(c, state.seventh);
  const v = voicing(c.pc, q);
  $('#chord-name').textContent = cName(c);
  $('#chord-sub').textContent = `${c.roman} · ${QUALITY_TH[q]} · ${FUNC_LABEL[c.func]}`;
  $('#chord-notes').textContent = TONES[q].map((t) => state.names[(c.pc + t) % 12]).join(' – ');
  $('#fret').innerHTML = Fretboard.render(v, c.pc, { label: `ตารางจับคอร์ด ${cName(c)}` });
  $('#fret-hint').textContent = v.barre ? `ทาบคอร์ดที่ช่อง ${v.barre} (barre)` : (v.frets.every((f) => f <= 3) ? 'คอร์ดโอเพน' : 'ฟอร์มกดตรงตำแหน่งสูง');
}

function renderPredictor() {
  const probs = probsFor(state.genre, state.mode, state.cur);
  const from = byId(state.cur);
  $('#pred-title').innerHTML = `หลัง <b>${cName(from)}</b> <span class="muted">(${from.roman})</span> มักไปที่…`;
  $('#pred').innerHTML = probs.map((p, i) => {
    const c = byId(p.id);
    return `<li><button class="pred-row" data-go="${p.id}" style="--c:${FUNC_RGB[c.func]};--w:${p.pct}%">
      <span class="pred-bar"></span>
      <span class="pred-n">${cName(c)}</span><span class="pred-r">${c.roman}</span>
      <span class="pred-p">${p.pct}%</span></button></li>`;
  }).join('');
  $('#path').innerHTML = state.path.map((id, i) => {
    const c = byId(id);
    return `<span class="path-chip" style="--c:${FUNC_RGB[c.func]}">${cName(c)}</span>`;
  }).join('<span class="arrow">→</span>');
}

function renderExplore() {
  renderKeyBar();
  renderWheel();
  renderPredictor();
  renderChordCard(byId(state.cur));
}

function goChord(id, { play = true, pair = false } = {}) {
  const prev = state.cur;
  state.cur = id;
  if (state.path[state.path.length - 1] !== id) state.path.push(id);
  if (state.path.length > 12) state.path.shift();
  renderExplore();
  if (play && state.autoplay) {
    if (pair) {
      sound(byId(prev), { dur: 1.0 });
      sound(byId(id), { dur: 1.7, delay: 0.85 });
    } else sound(byId(id));
  }
}

function onWheelClick(ring, idx) {
  const spec = chordOfSeg(ring, idx);
  if (state.tab === 'trainer') return trainerGuess(ring, idx, spec);
  const hit = chords().find((c) => {
    const s = segOf(c);
    return s.ring === ring && s.idx === idx;
  });
  if (hit) return goChord(hit.id);
  // outside the key → treat the clicked chord as a new starting point (new key)
  if (spec.kind === 'dim') {
    AudioEngine.playVoicing(voicing(spec.pc, 'dim').frets);
    return;
  }
  const mode = spec.kind === 'maj' ? 'major' : 'minor';
  const sig = mode === 'major' ? spec.pc : (spec.pc + 3) % 12;
  setKey(sig, mode);
  renderExplore();
  rotateToKey();
  if (state.autoplay) sound(byId(state.cur));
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
    sound(byId(x), { dur: 1.3, delay: i * 0.9 });
  });
}

/* ------------------------------------------------------------------ trainer */
const pcsEq = (a, b) => a.pc === b.pc && a.kind === b.kind;

function clearTimers() { trainer.timers.forEach(clearTimeout); trainer.timers = []; }
const later = (fn, ms) => trainer.timers.push(setTimeout(fn, ms));

function newQuestion() {
  clearTimers();
  const genre = state.genre;
  const mode = state.mode;
  const list = TEMPLATES[genre][mode];
  const tpl = list[Math.floor(Math.random() * list.length)];
  const sig = trainer.randomKey ? Math.floor(Math.random() * 12) : state.sig;
  const cs = buildChords(sig, mode);
  const get = (id) => cs.find((c) => c.id === id);
  trainer.q = {
    sig, mode, genre, tpl, cs,
    leads: tpl.lead.map(get),
    answer: get(tpl.ans),
    answerSeg: segOf(get(tpl.ans)),
  };
  // the wheel & chord names follow the question's key
  state.sig = sig;
  state.names = nameMapFor(sig);
  trainer.picked = null;
  trainer.hint = false;
  trainer.phase = 'playing';
  renderKeyBar();
  rotateToKey();
  renderTrainer();
  playLeads();
}

function trainerChordLabel(c) {
  return state.names[c.pc] + SUFFIX[chordQuality(c, state.seventh)];
}

function playLeads(withAnswer = false) {
  const q = trainer.q;
  if (!q) return;
  clearTimers();
  AudioEngine.ensure();
  const seq = q.leads.slice();
  if (withAnswer) seq.push(q.answer);
  const step = 1.0;
  trainer.phase = trainer.phase === 'done' ? 'done' : 'playing';
  seq.forEach((c, i) => {
    const spec = { pc: c.pc, q: chordQuality(c, state.seventh) };
    sound(c, { dur: 1.5, delay: i * step });
    later(() => {
      trainer.playing = { c, idx: i, isAnswer: withAnswer && i === seq.length - 1 };
      renderTrainer();
      flashSeg(c, 'flash', 750);
    }, i * step * 1000);
  });
  later(() => {
    trainer.playing = null;
    if (trainer.phase === 'playing') trainer.phase = 'guess';
    renderTrainer();
  }, seq.length * step * 1000 + 250);
}

function trainerGuess(ring, idx, spec) {
  if (!trainer.q) return newQuestion();
  if (trainer.phase !== 'guess') return;
  const q = trainer.q;
  trainer.picked = { ring, idx };
  trainer.phase = 'done';
  trainer.total += 1;
  const ok = pcsEq(spec, q.answer);
  if (ok) {
    trainer.score += 1; trainer.streak += 1;
    trainer.best = Math.max(trainer.best, trainer.streak);
    trainer.picked = null;
  } else {
    trainer.streak = 0;
  }
  trainer.ok = ok;
  AudioEngine.ding(ok);
  // let the player hear what they picked (if wrong) and then the right answer
  later(() => {
    if (!ok) soundSpec({ pc: spec.pc, q: spec.kind }, { dur: 1.1 });
    sound(q.answer, { dur: 1.8, delay: ok ? 0.3 : 1.0 });
  }, 450);
  trainer.playing = { c: q.answer, isAnswer: true };
  renderWheel();
  renderTrainer();
}

function renderTrainer() {
  const q = trainer.q;
  const box = $('#trainer-body');
  const ph = trainer.phase;
  $('#t-score').textContent = `${trainer.score}/${trainer.total}`;
  $('#t-streak').textContent = trainer.streak;
  $('#t-best').textContent = trainer.best;
  $('#t-ear').checked = trainer.earOnly;
  $('#t-rand').checked = trainer.randomKey;
  $$('[data-tact]').forEach((b) => { b.disabled = !q && b.dataset.tact !== 'new'; });

  if (!q) {
    box.innerHTML = `<p class="t-empty">กด <b>เริ่มข้อใหม่</b> ระบบจะเล่นคอร์ดนำ 2–3 คอร์ด แล้วให้คุณกดเดา <b>คอร์ดจบ</b> บนวงล้อ</p>`;
    $('#fret').innerHTML = '<div class="fret-empty">?</div>';
    $('#chord-name').textContent = 'Ear Trainer';
    $('#chord-sub').textContent = 'ฟังก่อน แล้วกดวงล้อเพื่อเดา';
    $('#chord-notes').textContent = '';
    $('#fret-hint').textContent = '';
    return;
  }
  const slots = q.leads.map((c, i) => {
    const now = trainer.playing && trainer.playing.idx === i && !trainer.playing.isAnswer;
    const label = trainer.earOnly && ph !== 'done' && !trainer.hint ? '♪' : trainerChordLabel(c);
    return `<span class="slot${now ? ' now' : ''}" style="--c:${FUNC_RGB[c.func]}">${label}</span>`;
  }).join('<span class="arrow">→</span>');
  let ans;
  if (ph === 'done') {
    ans = `<span class="slot ${trainer.ok ? 'ok' : 'bad'}" style="--c:${FUNC_RGB[q.answer.func]}">${trainerChordLabel(q.answer)}</span>`;
  } else {
    ans = `<span class="slot q">?</span>`;
  }
  let msg = '';
  if (ph === 'playing') msg = '🎧 กำลังเล่นคอร์ดนำ… ตั้งใจฟัง';
  if (ph === 'guess') msg = '👆 กดคอร์ดที่คิดว่าเป็นคอร์ดจบบนวงล้อ';
  if (ph === 'done') {
    const lastId = q.tpl.lead[q.tpl.lead.length - 1];
    msg = `${trainer.ok ? '✅ ถูกต้อง!' : '❌ ยังไม่ใช่'} คำตอบคือ <b>${trainerChordLabel(q.answer)}</b> (${q.answer.roman})`
      + `<br><span class="muted">${explainStep(q.genre, q.mode, lastId, q.tpl.ans)}</span>`;
  }
  box.innerHTML = `
    <div class="t-meta"><span class="pill">คีย์ ${keyLabel()}</span>
      <span class="pill">${GENRE_NAME[q.genre]}</span>
      ${ph === 'done' || trainer.hint ? `<span class="pill">${q.tpl.name}</span>` : ''}</div>
    <div class="t-slots">${slots}<span class="arrow">→</span>${ans}</div>
    <p class="t-msg" aria-live="polite">${msg}</p>`;

  // fretboard for the chord that is sounding (or the answer once revealed)
  const show = trainer.playing ? trainer.playing.c : (ph === 'done' ? q.answer : null);
  if (show && !(trainer.earOnly && ph !== 'done' && !trainer.hint)) {
    renderChordCard(show);
  } else if (show) {
    $('#fret').innerHTML = '<div class="fret-empty">♪</div>';
    $('#chord-name').textContent = 'ฟังให้ดี';
    $('#chord-sub').textContent = 'โหมดฝึกหูล้วน: ซ่อนชื่อคอร์ดนำ';
    $('#chord-notes').textContent = '';
    $('#fret-hint').textContent = '';
  } else {
    $('#fret').innerHTML = '<div class="fret-empty">?</div>';
    $('#chord-name').textContent = ph === 'guess' ? 'คอร์ดจบคืออะไร?' : '…';
    $('#chord-sub').textContent = 'ตารางจับคอร์ดจะโชว์เมื่อเฉลย';
    $('#chord-notes').textContent = '';
    $('#fret-hint').textContent = '';
  }
}

/* ------------------------------------------------------------------ tabs */
function setTab(tab) {
  state.tab = tab;
  clearTimers();
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('#explore-panel').hidden = tab !== 'explore';
  $('#trainer-panel').hidden = tab !== 'trainer';
  if (tab === 'explore') {
    if (trainer.q) { setKey(trainer.q.sig, state.mode); }
    trainer.phase = 'idle'; trainer.playing = null; trainer.picked = null; trainer.q = null;
    renderExplore();
    rotateToKey();
  } else {
    trainer.q = null; trainer.phase = 'idle'; trainer.playing = null; trainer.picked = null;
    renderKeyBar();
    renderWheel();
    renderTrainer();
  }
}

/* ------------------------------------------------------------------ wiring */
function init() {
  window.addEventListener('pointerdown', () => AudioEngine.ensure(), { once: true });

  $('#wheel').addEventListener('click', (e) => {
    const t = e.target.closest('.seg');
    if (!t) return;
    onWheelClick(+t.dataset.ring, +t.dataset.idx);
  });
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (b) setTab(b.dataset.tab);
  });
  $('#keys').addEventListener('click', (e) => {
    const b = e.target.closest('[data-key]'); if (!b) return;
    setKey(majorPcAt(+b.dataset.key));
    if (state.tab === 'explore') { renderExplore(); rotateToKey(); if (state.autoplay) sound(byId(state.cur)); }
    else { renderKeyBar(); rotateToKey(); }
  });
  $('#mode').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.dataset.mode === state.mode) return;
    state.mode = b.dataset.mode;
    setKey(state.sig);
    if (state.tab === 'explore') { renderExplore(); rotateToKey(); } else { setTab('trainer'); }
  });
  $('#genre').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    state.genre = b.dataset.genre;
    if (state.tab === 'explore') renderExplore(); else { renderKeyBar(); }
  });
  $('#seventh').addEventListener('change', (e) => {
    state.seventh = e.target.checked;
    state.tab === 'explore' ? renderExplore() : renderTrainer();
  });
  $('#autoplay').addEventListener('change', (e) => { state.autoplay = e.target.checked; });

  $('#pred').addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (b) goChord(b.dataset.go, { pair: true });
  });
  $('#btn-play').addEventListener('click', () => {
    if (state.tab === 'explore') { sound(byId(state.cur)); flashSeg(byId(state.cur)); }
    else if (trainer.q && trainer.phase === 'done') sound(trainer.q.answer);
  });
  $('#btn-home').addEventListener('click', () => {
    goChord(homeId(state.mode));
  });
  $('#btn-rand').addEventListener('click', randomProgression);
  $('#btn-clear').addEventListener('click', () => { state.path = [state.cur]; renderPredictor(); });

  // trainer buttons
  $('#trainer-panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tact]'); if (!b) return;
    const a = b.dataset.tact;
    if (a === 'new') newQuestion();
    if (a === 'replay') playLeads(trainer.phase === 'done');
    if (a === 'tonic') {
      const q = trainer.q; if (!q) return;
      const t = q.cs[0];
      sound(t, { dur: 1.6 }); flashSeg(t);
    }
    if (a === 'hint' && trainer.q) { trainer.hint = true; renderWheel(); renderTrainer(); }
    if (a === 'reveal' && trainer.q && trainer.phase !== 'done') {
      trainer.phase = 'done'; trainer.ok = false; trainer.total += 1; trainer.streak = 0;
      trainer.picked = null; trainer.playing = { c: trainer.q.answer, isAnswer: true };
      sound(trainer.q.answer, { dur: 1.8 });
      renderWheel(); renderTrainer();
    }
  });
  $('#t-ear').addEventListener('change', (e) => { trainer.earOnly = e.target.checked; renderTrainer(); });
  $('#t-rand').addEventListener('change', (e) => { trainer.randomKey = e.target.checked; });

  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, button')) return;
    if (e.key === ' ') { e.preventDefault(); $('#btn-play').click(); }
  });

  setKey(0, 'major');
  state.rot = 0;
  renderExplore();
}

document.addEventListener('DOMContentLoaded', init);

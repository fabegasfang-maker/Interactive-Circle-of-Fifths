'use strict';
/* ==========================================================================
   theory.js — music theory data: chords in a key, transition probabilities,
   guitar voicings, ear-trainer templates.
   ========================================================================== */

/* ---------- note names ---------- */
const NOTE_DEFAULT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const NOTE_SHARP   = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const NOTE_FLAT    = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const SHARP_KEYS = [7, 2, 9, 4, 11, 6];
const FLAT_KEYS = [5, 10, 3, 8, 1];

/** Pick sharp/flat spelling by key signature (sig = pitch class of the relative MAJOR key). */
function nameMapFor(sig) {
  if (SHARP_KEYS.includes(sig)) return NOTE_SHARP;
  if (FLAT_KEYS.includes(sig)) return NOTE_FLAT;
  return NOTE_DEFAULT;
}

/* ---------- wheel layout (clockwise from top: C G D A E B F♯ D♭ A♭ E♭ B♭ F) ---------- */
const MAJ_LABEL = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯/G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F'];
const MIN_LABEL = ['Am', 'Em', 'Bm', 'F♯m', 'C♯m', 'G♯m', 'D♯m/E♭m', 'B♭m', 'Fm', 'Cm', 'Gm', 'Dm'];
const DIM_LABEL = ['B°', 'F♯°', 'C♯°', 'G♯°', 'D♯°', 'A♯°', 'F°', 'C°', 'G°', 'D°', 'A°', 'E°'];
const KEY_CHIPS_MAJ = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'D♭', 'A♭', 'E♭', 'B♭', 'F'];
const KEY_CHIPS_MIN = ['Am', 'Em', 'Bm', 'F♯m', 'C♯m', 'G♯m', 'D♯m', 'B♭m', 'Fm', 'Cm', 'Gm', 'Dm'];

/** pitch class of the major key at wheel position idx */
const majorPcAt = (idx) => (idx * 7) % 12;

/** Wheel segment (ring 0 = major, 1 = minor, 2 = diminished) for a chord root + kind. */
function segOfPc(pc, kind) {
  if (kind === 'maj') return { ring: 0, idx: (pc * 7) % 12 };
  if (kind === 'min') return { ring: 1, idx: (((pc + 3) % 12) * 7) % 12 };
  return { ring: 2, idx: (((pc + 1) % 12) * 7) % 12 };
}
const segOf = (c) => segOfPc(c.pc, c.kind);

/** Inverse: wheel segment → {pc, kind} */
function chordOfSeg(ring, idx) {
  const maj = majorPcAt(idx);
  if (ring === 0) return { pc: maj, kind: 'maj' };
  if (ring === 1) return { pc: (maj + 9) % 12, kind: 'min' };
  return { pc: (maj + 11) % 12, kind: 'dim' };
}

/* ---------- chords of a key ---------- */
// func: T tonic, S subdominant, D dominant, B borrowed (outside the 7 diatonic degrees of the major scale pair)
const MAJOR_DEFS = [
  { id: 'I',    roman: 'I',    off: 0,  kind: 'maj', func: 'T', q7: 'maj7' },
  { id: 'ii',   roman: 'ii',   off: 2,  kind: 'min', func: 'S', q7: 'm7' },
  { id: 'iii',  roman: 'iii',  off: 4,  kind: 'min', func: 'T', q7: 'm7' },
  { id: 'IV',   roman: 'IV',   off: 5,  kind: 'maj', func: 'S', q7: 'maj7' },
  { id: 'V',    roman: 'V',    off: 7,  kind: 'maj', func: 'D', q7: '7' },
  { id: 'vi',   roman: 'vi',   off: 9,  kind: 'min', func: 'T', q7: 'm7' },
  { id: 'vii',  roman: 'vii°', off: 11, kind: 'dim', func: 'D', q7: 'm7b5' },
  { id: 'bVII', roman: '♭VII', off: 10, kind: 'maj', func: 'B', q7: '7', borrowed: true },
];
const MINOR_DEFS = [
  { id: 'i',    roman: 'i',    off: 0,  kind: 'min', func: 'T', q7: 'm7' },
  { id: 'ii',   roman: 'ii°',  off: 2,  kind: 'dim', func: 'S', q7: 'm7b5' },
  { id: 'bIII', roman: '♭III', off: 3,  kind: 'maj', func: 'T', q7: 'maj7' },
  { id: 'iv',   roman: 'iv',   off: 5,  kind: 'min', func: 'S', q7: 'm7' },
  { id: 'v',    roman: 'v',    off: 7,  kind: 'min', func: 'D', q7: 'm7' },
  { id: 'bVI',  roman: '♭VI',  off: 8,  kind: 'maj', func: 'S', q7: 'maj7' },
  { id: 'bVII', roman: '♭VII', off: 10, kind: 'maj', func: 'D', q7: '7' },
  { id: 'V',    roman: 'V',    off: 7,  kind: 'maj', func: 'B', q7: '7', borrowed: true },
];
const DEFS = { major: MAJOR_DEFS, minor: MINOR_DEFS };
const homeId = (mode) => (mode === 'major' ? 'I' : 'i');
const FUNC_LABEL = { T: 'Tonic · บ้าน', S: 'Subdominant · ออกจากบ้าน', D: 'Dominant · ตึง/ดึงกลับ', B: 'Borrowed · ยืมมา' };
const FUNC_RGB = { T: '96 165 250', S: '52 211 153', D: '251 146 60', B: '192 132 252' };

/** tonic pitch class for the key (sig = relative-major pc). */
const tonicPc = (sig, mode) => (mode === 'major' ? sig : (sig + 9) % 12);

function buildChords(sig, mode) {
  const t = tonicPc(sig, mode);
  return DEFS[mode].map((d) => ({ ...d, pc: (t + d.off) % 12 }));
}

const SUFFIX = { maj: '', min: 'm', dim: 'dim', maj7: 'maj7', m7: 'm7', '7': '7', m7b5: 'm7b5' };
const QUALITY_TH = {
  maj: 'เมเจอร์', min: 'ไมเนอร์', dim: 'ดิมินิช', maj7: 'เมเจอร์เซเวนท์',
  m7: 'ไมเนอร์เซเวนท์', '7': 'โดมินันต์เซเวนท์', m7b5: 'ฮาล์ฟดิมินิช',
};
const TONES = {
  maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6],
  maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10], m7b5: [0, 3, 6, 10],
};

const chordQuality = (c, seventh) => (seventh ? c.q7 : c.kind);
const chordName = (c, seventh, names) => names[c.pc] + SUFFIX[chordQuality(c, seventh)];

/* ---------- transition probabilities (heuristic weights, normalised at runtime) ---------- */
const GENRE_NAME = { pop: 'Pop', rock: 'Rock', jazz: 'Jazz / City Pop' };

const TRANS = {
  pop: {
    major: {
      I:    { IV: 26, V: 24, vi: 24, ii: 9, iii: 7, bVII: 7, vii: 1 },
      ii:   { V: 42, IV: 16, vi: 14, I: 12, iii: 8, vii: 2, bVII: 2 },
      iii:  { vi: 36, IV: 34, ii: 10, I: 8, V: 8, bVII: 2, vii: 2 },
      IV:   { I: 32, V: 30, vi: 14, ii: 10, bVII: 6, iii: 6, vii: 2 },
      V:    { I: 34, vi: 28, IV: 24, iii: 5, ii: 4, bVII: 3, vii: 2 },
      vi:   { IV: 34, V: 24, ii: 14, I: 12, iii: 10, bVII: 4, vii: 2 },
      vii:  { I: 60, iii: 18, vi: 12, V: 6, IV: 4 },
      bVII: { I: 40, IV: 35, V: 12, vi: 8, ii: 5 },
    },
    minor: {
      i:    { bVI: 26, bVII: 22, iv: 16, bIII: 14, v: 10, V: 7, ii: 5 },
      ii:   { V: 46, v: 20, i: 14, iv: 10, bVII: 5, bVI: 5 },
      bIII: { bVII: 30, iv: 20, bVI: 18, i: 14, v: 10, V: 4, ii: 4 },
      iv:   { i: 28, bVII: 20, V: 16, bVI: 12, v: 12, bIII: 6, ii: 6 },
      v:    { i: 36, bVI: 22, iv: 16, bIII: 10, bVII: 10, ii: 6 },
      bVI:  { bVII: 34, i: 20, bIII: 14, iv: 14, V: 8, v: 6, ii: 4 },
      bVII: { i: 34, bVI: 20, bIII: 18, iv: 12, V: 10, v: 6 },
      V:    { i: 60, bVI: 20, iv: 8, bIII: 6, bVII: 6 },
    },
  },
  rock: {
    major: {
      I:    { IV: 30, V: 22, bVII: 17, vi: 14, ii: 7, iii: 6, vii: 4 },
      ii:   { V: 35, IV: 25, I: 15, vi: 10, bVII: 8, iii: 5, vii: 2 },
      iii:  { IV: 38, vi: 25, I: 12, V: 10, ii: 7, bVII: 6, vii: 2 },
      IV:   { I: 34, V: 28, bVII: 14, vi: 10, ii: 8, iii: 4, vii: 2 },
      V:    { I: 38, IV: 28, vi: 14, bVII: 10, ii: 4, iii: 4, vii: 2 },
      vi:   { IV: 36, V: 22, I: 14, ii: 10, bVII: 10, iii: 6, vii: 2 },
      vii:  { I: 55, iii: 15, vi: 12, IV: 10, V: 8 },
      bVII: { IV: 42, I: 38, V: 10, vi: 6, ii: 4 },
    },
    minor: {
      i:    { bVII: 26, bVI: 22, iv: 18, bIII: 14, v: 10, V: 5, ii: 5 },
      ii:   { V: 40, v: 20, i: 15, iv: 15, bVII: 5, bVI: 5 },
      bIII: { bVII: 32, iv: 22, bVI: 16, i: 14, v: 10, ii: 3, V: 3 },
      iv:   { i: 32, bVII: 24, bVI: 14, V: 10, v: 10, bIII: 6, ii: 4 },
      v:    { i: 38, bVI: 20, bVII: 14, iv: 14, bIII: 8, ii: 6 },
      bVI:  { bVII: 42, i: 18, iv: 14, bIII: 12, V: 8, v: 4, ii: 2 },
      bVII: { i: 38, bVI: 24, bIII: 14, iv: 12, V: 6, v: 6 },
      V:    { i: 62, bVI: 18, iv: 8, bVII: 6, bIII: 6 },
    },
  },
  jazz: {
    major: {
      I:    { vi: 26, IV: 22, ii: 16, iii: 14, V: 8, bVII: 8, vii: 6 },
      ii:   { V: 70, bVII: 6, iii: 5, I: 6, vi: 4, IV: 6, vii: 3 },
      iii:  { vi: 46, IV: 22, ii: 14, I: 6, V: 6, bVII: 3, vii: 3 },
      IV:   { V: 30, iii: 22, I: 14, ii: 14, vi: 8, vii: 6, bVII: 6 },
      V:    { I: 42, vi: 24, iii: 12, IV: 8, ii: 6, bVII: 4, vii: 4 },
      vi:   { ii: 36, IV: 18, V: 14, iii: 12, I: 8, bVII: 6, vii: 6 },
      vii:  { iii: 42, I: 24, vi: 18, V: 8, IV: 8 },
      bVII: { I: 50, IV: 20, iii: 10, vi: 8, ii: 6, V: 6 },
    },
    minor: {
      i:    { iv: 22, bVI: 20, bVII: 14, ii: 14, bIII: 12, V: 10, v: 8 },
      ii:   { V: 78, v: 6, i: 6, iv: 4, bVI: 3, bVII: 3 },
      bIII: { bVI: 28, iv: 22, ii: 16, bVII: 14, i: 10, V: 6, v: 4 },
      iv:   { bVII: 26, V: 20, i: 18, ii: 12, bIII: 10, bVI: 8, v: 6 },
      v:    { i: 30, bVI: 22, iv: 16, bVII: 14, ii: 10, bIII: 8 },
      bVI:  { ii: 26, bVII: 22, iv: 16, V: 14, bIII: 10, i: 8, v: 4 },
      bVII: { bIII: 36, i: 24, bVI: 16, iv: 12, V: 8, ii: 4 },
      V:    { i: 68, bVI: 14, iv: 8, bIII: 5, bVII: 5 },
    },
  },
};

/** Normalise a weight row to integer percentages that add up to exactly 100 (largest remainder). */
function normalizeRow(row) {
  const ids = Object.keys(row);
  const total = ids.reduce((a, k) => a + row[k], 0);
  const items = ids.map((id) => {
    const v = (row[id] * 100) / total;
    return { id, v, f: Math.floor(v) };
  });
  let rest = 100 - items.reduce((a, r) => a + r.f, 0);
  items
    .slice()
    .sort((a, b) => b.v - b.f - (a.v - a.f))
    .forEach((r) => {
      if (rest > 0) { r.f += 1; rest -= 1; }
    });
  return items.map((r) => ({ id: r.id, pct: r.f })).sort((a, b) => b.pct - a.pct);
}

/** Next-chord probabilities from chord `fromId` → [{id, pct}] sorted high→low, sum = 100. */
function probsFor(genre, mode, fromId) {
  const row = TRANS[genre] && TRANS[genre][mode] && TRANS[genre][mode][fromId];
  if (row) return normalizeRow(row);
  const others = {};
  DEFS[mode].forEach((d) => { if (d.id !== fromId) others[d.id] = 1; });
  return normalizeRow(others);
}

function pctOf(genre, mode, fromId, toId) {
  const hit = probsFor(genre, mode, fromId).find((p) => p.id === toId);
  return hit ? hit.pct : 0;
}

/** weighted random pick of the next chord id */
function pickNext(genre, mode, fromId, rnd = Math.random) {
  const list = probsFor(genre, mode, fromId);
  let r = rnd() * 100;
  for (const p of list) {
    r -= p.pct;
    if (r < 0) return p.id;
  }
  return list[0].id;
}

/* ---------- guitar voicings ---------- */
const OPEN_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4  (low → high)
const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];

// open-position shapes: quality → root pitch class → frets (-1 = muted), low E → high e
const OPEN_SHAPES = {
  maj:  { 0: [-1, 3, 2, 0, 1, 0], 2: [-1, -1, 0, 2, 3, 2], 4: [0, 2, 2, 1, 0, 0], 7: [3, 2, 0, 0, 0, 3], 9: [-1, 0, 2, 2, 2, 0] },
  min:  { 2: [-1, -1, 0, 2, 3, 1], 4: [0, 2, 2, 0, 0, 0], 9: [-1, 0, 2, 2, 1, 0] },
  '7':  { 0: [-1, 3, 2, 3, 1, 0], 2: [-1, -1, 0, 2, 1, 2], 4: [0, 2, 0, 1, 0, 0], 7: [3, 2, 0, 0, 0, 1], 9: [-1, 0, 2, 0, 2, 0], 11: [-1, 2, 1, 2, 0, 2] },
  maj7: { 0: [-1, 3, 2, 0, 0, 0], 2: [-1, -1, 0, 2, 2, 2], 4: [0, 2, 1, 1, 0, 0], 5: [-1, -1, 3, 2, 1, 0], 7: [3, 2, 0, 0, 0, 2], 9: [-1, 0, 2, 1, 2, 0] },
  m7:   { 2: [-1, -1, 0, 2, 1, 1], 4: [0, 2, 0, 0, 0, 0], 9: [-1, 0, 2, 0, 1, 0], 11: [-1, 2, 0, 2, 0, 2] },
};
// movable shapes: root on the low E / A / D string (fret offset is added to every non-muted string)
const MOVABLE = {
  maj:  { E: [0, 2, 2, 1, 0, 0], A: [-1, 0, 2, 2, 2, 0] },
  min:  { E: [0, 2, 2, 0, 0, 0], A: [-1, 0, 2, 2, 1, 0] },
  '7':  { E: [0, 2, 0, 1, 0, 0], A: [-1, 0, 2, 0, 2, 0] },
  maj7: { E: [0, 2, 1, 1, 0, 0], A: [-1, 0, 2, 1, 2, 0] },
  m7:   { E: [0, 2, 0, 0, 0, 0], A: [-1, 0, 2, 0, 1, 0] },
  dim:  { A: [-1, 0, 1, 2, 1, -1], D: [-1, -1, 0, 1, 3, 1] },
  m7b5: { A: [-1, 0, 1, 0, 1, -1], D: [-1, -1, 0, 1, 1, 1] },
};
const SHAPE_ROOT_PC = { E: 4, A: 9, D: 2 };

/** → { frets: number[6], barre: fretNumber|0 } */
function voicing(pc, quality) {
  const open = OPEN_SHAPES[quality] && OPEN_SHAPES[quality][pc];
  if (open) return { frets: open.slice(), barre: 0 };
  let best = null;
  for (const k of Object.keys(MOVABLE[quality])) {
    const f = (pc - SHAPE_ROOT_PC[k] + 12) % 12;
    if (!best || f < best.f) best = { k, f };
  }
  const frets = MOVABLE[quality][best.k].map((x) => (x < 0 ? -1 : x + best.f));
  return { frets, barre: best.f > 0 ? best.f : 0 };
}

/** pitch classes sounded by a voicing */
function voicingPcs(frets) {
  return frets.map((f, s) => (f < 0 ? null : (OPEN_MIDI[s] + f) % 12));
}

/* ---------- ear-trainer templates: lead chords → resolution ---------- */
const TEMPLATES = {
  pop: {
    major: [
      { lead: ['I', 'vi'], ans: 'IV', name: 'I–vi–IV' },
      { lead: ['IV', 'V'], ans: 'I', name: 'IV–V–I' },
      { lead: ['vi', 'IV'], ans: 'I', name: 'vi–IV–I' },
      { lead: ['I', 'V', 'vi'], ans: 'IV', name: 'I–V–vi–IV (axis)' },
      { lead: ['I', 'vi', 'IV'], ans: 'V', name: 'I–vi–IV–V (50s)' },
      { lead: ['vi', 'IV', 'I'], ans: 'V', name: 'vi–IV–I–V' },
      { lead: ['I', 'iii', 'IV'], ans: 'V', name: 'I–iii–IV–V' },
    ],
    minor: [
      { lead: ['bVI', 'bVII'], ans: 'i', name: '♭VI–♭VII–i' },
      { lead: ['i', 'bVII'], ans: 'bVI', name: 'i–♭VII–♭VI' },
      { lead: ['i', 'bVI', 'bIII'], ans: 'bVII', name: 'i–♭VI–♭III–♭VII' },
      { lead: ['i', 'bVII', 'bVI'], ans: 'V', name: 'i–♭VII–♭VI–V (Andalusian)' },
      { lead: ['i', 'iv', 'bVII'], ans: 'bIII', name: 'i–iv–♭VII–♭III' },
    ],
  },
  rock: {
    major: [
      { lead: ['I', 'bVII'], ans: 'IV', name: 'I–♭VII–IV' },
      { lead: ['IV', 'V'], ans: 'I', name: 'IV–V–I' },
      { lead: ['I', 'bVII', 'IV'], ans: 'I', name: 'I–♭VII–IV–I' },
      { lead: ['I', 'IV', 'bVII'], ans: 'IV', name: 'I–IV–♭VII–IV' },
      { lead: ['I', 'V', 'IV'], ans: 'I', name: 'I–V–IV–I' },
    ],
    minor: [
      { lead: ['i', 'bVII'], ans: 'bVI', name: 'i–♭VII–♭VI' },
      { lead: ['bVI', 'bVII'], ans: 'i', name: '♭VI–♭VII–i' },
      { lead: ['i', 'bVII', 'bVI'], ans: 'bVII', name: 'i–♭VII–♭VI–♭VII' },
      { lead: ['i', 'bIII', 'bVII'], ans: 'iv', name: 'i–♭III–♭VII–iv' },
      { lead: ['i', 'iv', 'v'], ans: 'i', name: 'i–iv–v–i' },
    ],
  },
  jazz: {
    major: [
      { lead: ['ii', 'V'], ans: 'I', name: 'ii–V–I' },
      { lead: ['iii', 'vi'], ans: 'ii', name: 'iii–vi–ii' },
      { lead: ['IV', 'V', 'iii'], ans: 'vi', name: 'IV–V–iii–vi (王道進行)' },
      { lead: ['iii', 'vi', 'ii'], ans: 'V', name: 'iii–vi–ii–V' },
      { lead: ['I', 'vi', 'ii'], ans: 'V', name: 'I–vi–ii–V (turnaround)' },
    ],
    minor: [
      { lead: ['ii', 'V'], ans: 'i', name: 'ii°–V–i' },
      { lead: ['i', 'iv'], ans: 'bVII', name: 'i–iv–♭VII' },
      { lead: ['i', 'iv', 'bVII'], ans: 'bIII', name: 'i–iv–♭VII–♭III' },
      { lead: ['bVI', 'ii', 'V'], ans: 'i', name: '♭VI–ii°–V–i' },
      { lead: ['i', 'bVI', 'ii'], ans: 'V', name: 'i–♭VI–ii°–V' },
    ],
  },
};

/** One-line Thai explanation of a chord move. */
function explainStep(genre, mode, fromId, toId) {
  const pct = pctOf(genre, mode, fromId, toId);
  const tail = ` (พบได้ประมาณ ${pct}% ในแนว ${GENRE_NAME[genre]})`;
  const key = `${mode}:${fromId}>${toId}`;
  const notes = {
    'major:V>I': 'V → I คือ authentic cadence ตึงแล้วคลายกลับบ้านอย่างหนักแน่น',
    'major:IV>I': 'IV → I คือ plagal cadence ("อาเมน") ฟังนุ่มกว่า V → I',
    'major:V>vi': 'V → vi คือ deceptive cadence ทำท่าจะกลับบ้านแต่เลี้ยวไป vi',
    'major:ii>V': 'ii → V เป็นก้าวมาตรฐานก่อนกลับ I',
    'major:bVII>I': '♭VII → I ให้สีสันแบบร็อก/Mixolydian',
    'major:vi>IV': 'vi → IV คือเส้นทางยอดฮิตของเพลงป๊อป (axis progression)',
    'major:vii>I': 'vii° เป็นโน้ตนำที่อยากไปจบที่ I',
    'major:vi>ii': 'vi → ii คือโซ่คอร์ดถอยห้า (vi–ii–V–I) แบบแจ๊ส/ซิตี้ป๊อป',
    'major:iii>vi': 'iii → vi เดินถอยห้าไปหา vi',
    'major:V>iii': 'V → iii ปลายทางแบบ Royal Road (IV–V–iii–vi)',
    'minor:V>i': 'V → i คือ authentic cadence ของคีย์ไมเนอร์ (ใช้ harmonic minor)',
    'minor:v>i': 'v → i ฟังนุ่ม/โมดัลกว่า V → i',
    'minor:bVII>i': '♭VII → i คือสำเนียง Aeolian ที่ได้ยินบ่อยในป๊อป/ร็อก',
    'minor:ii>V': 'ii° → V → i คือ ii–V–i แบบไมเนอร์',
    'minor:bVI>bVII': '♭VI → ♭VII → i คือสามคอร์ดไต่กลับบ้านยอดนิยม',
    'minor:bVII>bIII': '♭VII → ♭III วนไปที่คีย์ relative major ชั่วขณะ',
  };
  return (notes[key] || `${romanOf(mode, fromId)} → ${romanOf(mode, toId)} เป็นการเคลื่อนที่ที่พบได้ทั่วไป`) + tail;
}

function romanOf(mode, id) {
  const d = DEFS[mode].find((x) => x.id === id);
  return d ? d.roman : id;
}

/* allow `node` to load this file for tests */
if (typeof module !== 'undefined') {
  module.exports = {
    NOTE_DEFAULT, NOTE_SHARP, NOTE_FLAT, nameMapFor, DEFS, TRANS, TEMPLATES, TONES, SUFFIX,
    buildChords, probsFor, pctOf, pickNext, voicing, voicingPcs, segOf, segOfPc, chordOfSeg,
    OPEN_MIDI, homeId, tonicPc, explainStep, majorPcAt,
  };
}

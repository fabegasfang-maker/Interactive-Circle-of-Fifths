// ===================== Data =====================
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F'];
const MINOR_KEYS = ['A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'Bb', 'F', 'C', 'G', 'D'];

// Accidentals info
const KEY_INFO = {
  'C':  { sharps: 0, flats: 0, relative: 'A' },
  'G':  { sharps: 1, flats: 0, relative: 'E' },
  'D':  { sharps: 2, flats: 0, relative: 'B' },
  'A':  { sharps: 3, flats: 0, relative: 'F#' },
  'E':  { sharps: 4, flats: 0, relative: 'C#' },
  'B':  { sharps: 5, flats: 0, relative: 'G#' },
  'F#': { sharps: 6, flats: 0, relative: 'D#' },
  'Db': { sharps: 0, flats: 5, relative: 'Bb' },
  'Ab': { sharps: 0, flats: 4, relative: 'F' },
  'Eb': { sharps: 0, flats: 3, relative: 'C' },
  'Bb': { sharps: 0, flats: 2, relative: 'G' },
  'F':  { sharps: 0, flats: 1, relative: 'D' }
};

// Guitar Tunings (low to high)
const TUNINGS = {
  standard:  { name: 'Standard', notes: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  dropd:     { name: 'Drop D', notes: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  halfstep:  { name: 'Half Step Down', notes: ['Eb2', 'Ab2', 'Db3', 'Gb3', 'Bb3', 'Eb4'] },
  openg:     { name: 'Open G', notes: ['D2', 'G2', 'D3', 'G3', 'B3', 'D4'] },
  dadgad:    { name: 'DADGAD', notes: ['D2', 'A2', 'D3', 'G3', 'A3', 'D4'] }
};

// ===================== State =====================
let currentKey = 'C';
let isMajor = true;
let currentInstrument = 'guitar'; // 'guitar' | 'grand' | 'electric'
let currentTuning = 'standard';
let audioCtx = null;
let masterGain = null;

// ===================== Audio =====================
function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.6;
    masterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function noteToFreq(note) {
  // note like "C4", "F#3", "Eb2"
  const match = note.match(/^([A-G][b#]?)(\d+)$/);
  if (!match) return 440;
  const name = match[1];
  const octave = parseInt(match[2]);
  const noteIndex = NOTES.indexOf(name.replace('b', '#').replace('Db', 'C#').replace('Eb', 'D#').replace('Gb', 'F#').replace('Ab', 'G#').replace('Bb', 'A#'));
  // better mapping
  const noteMap = {
    'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3,
    'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8,
    'A': 9, 'A#': 10, 'Bb': 10, 'B': 11
  };
  const semitone = noteMap[name] ?? 0;
  const midi = (octave + 1) * 12 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function playTone(freq, duration = 0.6, type = 'triangle', startTime = 0) {
  initAudio();
  const now = audioCtx.currentTime + startTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = type;
  osc.frequency.value = freq;

  // Envelope depends on instrument
  if (currentInstrument === 'guitar') {
    // Plucky
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.7, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  } else if (currentInstrument === 'electric') {
    // Soft electric piano
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.55, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration * 1.2);
  } else {
    // Grand piano-ish
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.65, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration * 1.4);
  }

  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + duration + 0.1);
}

function getChordNotes(root, quality = 'major') {
  const rootIdx = NOTES.indexOf(root.replace('b', '#')); // rough
  const intervals = quality === 'major' ? [0, 4, 7] : [0, 3, 7];
  return intervals.map(i => {
    const idx = (NOTES.indexOf(root) + i) % 12;
    return NOTES[idx] + '4'; // middle octave
  });
}

function playChord() {
  initAudio();
  const root = currentKey;
  const quality = isMajor ? 'major' : 'minor';
  const notes = getChordNotes(root, quality);
  const type = currentInstrument === 'guitar' ? 'triangle' : (currentInstrument === 'electric' ? 'sine' : 'triangle');

  notes.forEach((n, i) => {
    playTone(noteToFreq(n), 1.2, type, i * 0.04);
  });
}

function playScale() {
  initAudio();
  const rootIdx = NOTES.indexOf(currentKey);
  const intervals = isMajor ? [0,2,4,5,7,9,11,12] : [0,2,3,5,7,8,10,12];
  const type = currentInstrument === 'guitar' ? 'triangle' : 'sine';

  intervals.forEach((int, i) => {
    const noteName = NOTES[(rootIdx + int) % 12];
    const octave = 4 + Math.floor((rootIdx + int) / 12);
    playTone(noteToFreq(noteName + octave), 0.35, type, i * 0.22);
  });
}

function playArpeggio() {
  initAudio();
  const root = currentKey;
  const quality = isMajor ? 'major' : 'minor';
  const baseNotes = getChordNotes(root, quality);
  // two octaves
  const notes = [...baseNotes, ...baseNotes.map(n => n.replace(/\d/, d => parseInt(d)+1))];
  const type = currentInstrument === 'guitar' ? 'triangle' : 'sine';

  notes.forEach((n, i) => {
    playTone(noteToFreq(n), 0.4, type, i * 0.18);
  });
}

// ===================== Circle Drawing =====================
function drawCircle() {
  const svg = document.getElementById('circle-svg');
  svg.innerHTML = '';

  const cx = 250, cy = 250;
  const outerR = 210;
  const innerR = 140;
  const centerR = 70;

  // Background circle
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  bg.setAttribute('cx', cx);
  bg.setAttribute('cy', cy);
  bg.setAttribute('r', outerR + 8);
  bg.setAttribute('fill', '#12121a');
  bg.setAttribute('stroke', '#2a2a3a');
  bg.setAttribute('stroke-width', '2');
  svg.appendChild(bg);

  // Draw major (outer) and minor (inner) segments
  for (let i = 0; i < 12; i++) {
    const startAngle = (i * 30 - 90) * Math.PI / 180;
    const endAngle = ((i + 1) * 30 - 90) * Math.PI / 180;
    const midAngle = (i * 30 + 15 - 90) * Math.PI / 180;

    // Outer major segment
    const majorKey = MAJOR_KEYS[i];
    const isSelectedMajor = (majorKey === currentKey && isMajor);

    const pathOuter = describeArc(cx, cy, outerR, innerR, startAngle, endAngle);
    const segOuter = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    segOuter.setAttribute('d', pathOuter);
    segOuter.setAttribute('fill', isSelectedMajor ? '#7c5cff' : (i % 2 === 0 ? '#1e1e2a' : '#181822'));
    segOuter.setAttribute('stroke', '#2a2a3a');
    segOuter.setAttribute('stroke-width', '1.5');
    segOuter.style.cursor = 'pointer';
    segOuter.addEventListener('click', () => selectKey(majorKey, true));
    svg.appendChild(segOuter);

    // Label major
    const labelR = (outerR + innerR) / 2;
    const lx = cx + labelR * Math.cos(midAngle);
    const ly = cy + labelR * Math.sin(midAngle);
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', lx);
    text.setAttribute('y', ly);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'middle');
    text.setAttribute('fill', isSelectedMajor ? '#fff' : '#e0e0f0');
    text.setAttribute('font-size', '16');
    text.setAttribute('font-weight', '700');
    text.textContent = majorKey;
    text.style.pointerEvents = 'none';
    svg.appendChild(text);

    // Inner minor segment
    const minorKey = MINOR_KEYS[i];
    const isSelectedMinor = (minorKey === currentKey && !isMajor);

    const pathInner = describeArc(cx, cy, innerR, centerR, startAngle, endAngle);
    const segInner = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    segInner.setAttribute('d', pathInner);
    segInner.setAttribute('fill', isSelectedMinor ? '#00d4aa' : (i % 2 === 0 ? '#16161f' : '#12121a'));
    segInner.setAttribute('stroke', '#2a2a3a');
    segInner.setAttribute('stroke-width', '1.5');
    segInner.style.cursor = 'pointer';
    segInner.addEventListener('click', () => selectKey(minorKey, false));
    svg.appendChild(segInner);

    // Label minor
    const labelR2 = (innerR + centerR) / 2;
    const lx2 = cx + labelR2 * Math.cos(midAngle);
    const ly2 = cy + labelR2 * Math.sin(midAngle);
    const text2 = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text2.setAttribute('x', lx2);
    text2.setAttribute('y', ly2);
    text2.setAttribute('text-anchor', 'middle');
    text2.setAttribute('dominant-baseline', 'middle');
    text2.setAttribute('fill', isSelectedMinor ? '#000' : '#a0a0b8');
    text2.setAttribute('font-size', '13');
    text2.setAttribute('font-weight', '600');
    text2.textContent = minorKey + 'm';
    text2.style.pointerEvents = 'none';
    svg.appendChild(text2);
  }

  // Center circle
  const center = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  center.setAttribute('cx', cx);
  center.setAttribute('cy', cy);
  center.setAttribute('r', centerR - 4);
  center.setAttribute('fill', '#0f0f13');
  center.setAttribute('stroke', '#2a2a3a');
  center.setAttribute('stroke-width', '2');
  svg.appendChild(center);

  // Center text
  const centerText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  centerText.setAttribute('x', cx);
  centerText.setAttribute('y', cy - 8);
  centerText.setAttribute('text-anchor', 'middle');
  centerText.setAttribute('fill', '#7c5cff');
  centerText.setAttribute('font-size', '14');
  centerText.setAttribute('font-weight', '700');
  centerText.textContent = 'Circle of';
  svg.appendChild(centerText);

  const centerText2 = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  centerText2.setAttribute('x', cx);
  centerText2.setAttribute('y', cy + 12);
  centerText2.setAttribute('text-anchor', 'middle');
  centerText2.setAttribute('fill', '#00d4aa');
  centerText2.setAttribute('font-size', '14');
  centerText2.setAttribute('font-weight', '700');
  centerText2.textContent = 'Fifths';
  svg.appendChild(centerText2);
}

function describeArc(cx, cy, rOuter, rInner, startAngle, endAngle) {
  const x1 = cx + rOuter * Math.cos(startAngle);
  const y1 = cy + rOuter * Math.sin(startAngle);
  const x2 = cx + rOuter * Math.cos(endAngle);
  const y2 = cy + rOuter * Math.sin(endAngle);
  const x3 = cx + rInner * Math.cos(endAngle);
  const y3 = cy + rInner * Math.sin(endAngle);
  const x4 = cx + rInner * Math.cos(startAngle);
  const y4 = cy + rInner * Math.sin(startAngle);

  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;

  return [
    `M ${x1} ${y1}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2}`,
    `L ${x3} ${y3}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4} ${y4}`,
    'Z'
  ].join(' ');
}

// ===================== UI Updates =====================
function selectKey(key, major) {
  currentKey = key;
  isMajor = major;
  updateKeyInfo();
  drawCircle();
}

function updateKeyInfo() {
  const info = KEY_INFO[currentKey] || { sharps: 0, flats: 0, relative: '?' };
  document.getElementById('current-key').textContent = currentKey + (isMajor ? ' Major' : ' minor');
  document.getElementById('relative-key').textContent = 'Relative: ' + info.relative + (isMajor ? ' minor' : ' Major');

  let acc = '';
  if (info.sharps > 0) acc = info.sharps + ' ♯';
  else if (info.flats > 0) acc = info.flats + ' ♭';
  else acc = 'ไม่มี # / b';
  document.getElementById('accidentals').textContent = acc;
}

function updateOpenStrings() {
  const container = document.getElementById('open-strings');
  const tuning = TUNINGS[currentTuning];
  container.innerHTML = '';

  // Show from high to low (like looking at guitar)
  const notes = [...tuning.notes].reverse();
  notes.forEach((note, i) => {
    const div = document.createElement('div');
    div.className = 'string-note';
    const nameOnly = note.replace(/\d/, '');
    div.innerHTML = `${nameOnly}<span class="label">สาย ${6 - i}</span>`;
    container.appendChild(div);
  });
}

function setInstrument(type) {
  currentInstrument = type;
  // Update active buttons
  document.querySelectorAll('#piano-presets .preset-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.instrument === type);
  });
  document.querySelectorAll('#guitar-presets .preset-btn').forEach(btn => {
    btn.classList.remove('active');
  });

  // Hide/show guitar display
  document.getElementById('guitar-display').style.display = type === 'guitar' ? 'block' : 'none';
}

function setTuning(tuning) {
  currentTuning = tuning;
  currentInstrument = 'guitar';
  document.querySelectorAll('#guitar-presets .preset-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tuning === tuning);
  });
  document.querySelectorAll('#piano-presets .preset-btn').forEach(btn => {
    btn.classList.remove('active');
  });
  document.getElementById('guitar-display').style.display = 'block';
  updateOpenStrings();
}

// ===================== Event Listeners =====================
document.addEventListener('DOMContentLoaded', () => {
  drawCircle();
  updateKeyInfo();
  updateOpenStrings();

  // Guitar presets
  document.querySelectorAll('#guitar-presets .preset-btn').forEach(btn => {
    btn.addEventListener('click', () => setTuning(btn.dataset.tuning));
  });

  // Piano presets
  document.querySelectorAll('#piano-presets .preset-btn').forEach(btn => {
    btn.addEventListener('click', () => setInstrument(btn.dataset.instrument));
  });

  // Play buttons
  document.getElementById('play-chord').addEventListener('click', playChord);
  document.getElementById('play-scale').addEventListener('click', playScale);
  document.getElementById('play-arpeggio').addEventListener('click', playArpeggio);

  // Volume
  document.getElementById('volume').addEventListener('input', (e) => {
    if (masterGain) masterGain.gain.value = parseFloat(e.target.value);
  });
});
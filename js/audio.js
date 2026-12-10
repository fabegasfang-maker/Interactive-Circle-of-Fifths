'use strict';
/* ==========================================================================
   audio.js — Web Audio API: strummed guitar-ish chords (Karplus–Strong-like
   plucks are overkill; we use a filtered, detuned triangle+saw pair with a
   plucked envelope), plus a short "ding" for feedback.
   ========================================================================== */
const AudioEngine = (() => {
  const OPEN = [40, 45, 50, 55, 59, 64];
  let ctx = null;
  let master = null;
  let compressor = null;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      compressor = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(compressor);
      compressor.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  /** One plucked string. */
  function pluck(midi, when, dur, vel) {
    const f = midiToHz(midi);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'triangle';
    o1.frequency.value = f;
    o2.frequency.value = f;
    o2.detune.value = 6;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(Math.min(f * 7, 6500), when);
    lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.5, 300), when + dur * 0.8);

    const g = ctx.createGain();
    const peak = 0.16 * vel;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + 0.006);
    g.gain.exponentialRampToValueAtTime(peak * 0.35, when + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(master);
    o1.start(when);
    o2.start(when);
    o1.stop(when + dur + 0.05);
    o2.stop(when + dur + 0.05);
  }

  /**
   * Strum a list of MIDI notes (low → high).
   * @returns the duration in seconds the chord occupies
   */
  function strum(midis, { dur = 1.6, spread = 0.028, vel = 1, delay = 0 } = {}) {
    const c = ensure();
    if (!c) return 0;
    const t0 = c.currentTime + 0.03 + delay;
    midis.forEach((m, i) => pluck(m, t0 + i * spread, dur, vel * (0.85 + 0.15 * (i / midis.length))));
    return dur;
  }

  /** Play a fretted guitar voicing. */
  function playVoicing(frets, opts) {
    const midis = [];
    frets.forEach((f, s) => { if (f >= 0) midis.push(OPEN[s] + f); });
    return strum(midis, opts);
  }

  /** Play a chord from pitch classes + tones (piano-ish close voicing, used if no fretboard shape). */
  function playChord(rootPc, tones, opts) {
    const base = 48 + ((rootPc + 12 - 0) % 12); // C3 .. B3
    const midis = tones.map((t) => base + t);
    midis.unshift(base - 12);
    return strum(midis, opts);
  }

  function ding(ok) {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime + 0.02;
    const notes = ok ? [76, 83, 88] : [55, 52];
    notes.forEach((m, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = ok ? 'sine' : 'square';
      o.frequency.value = midiToHz(m);
      g.gain.setValueAtTime(0.0001, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(ok ? 0.12 : 0.05, t + i * 0.09 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + (ok ? 0.5 : 0.25));
      o.connect(g);
      g.connect(master);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 0.6);
    });
  }

  return { ensure, strum, playVoicing, playChord, ding, now: () => (ctx ? ctx.currentTime : 0) };
})();

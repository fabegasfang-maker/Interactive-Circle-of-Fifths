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
      master.gain.value = 0.9;

      // acoustic "body": warm low resonances + tamed top end
      const body1 = ctx.createBiquadFilter();
      body1.type = 'peaking'; body1.frequency.value = 105; body1.Q.value = 2.2; body1.gain.value = 4;
      const body2 = ctx.createBiquadFilter();
      body2.type = 'peaking'; body2.frequency.value = 215; body2.Q.value = 2; body2.gain.value = 2.5;
      const air = ctx.createBiquadFilter();
      air.type = 'peaking'; air.frequency.value = 2800; air.Q.value = 0.8; air.gain.value = 1.5;
      const top = ctx.createBiquadFilter();
      top.type = 'lowpass'; top.frequency.value = 7500; top.Q.value = 0.5;
      master.connect(body1); body1.connect(body2); body2.connect(air); air.connect(top);

      // light room reverb (generated impulse response)
      const conv = ctx.createConvolver();
      conv.buffer = makeImpulse(1.6);
      const wet = ctx.createGain();
      wet.gain.value = 0.16;
      top.connect(compressor);
      top.connect(conv); conv.connect(wet); wet.connect(compressor);
      compressor.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function makeImpulse(sec) {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return buf;
  }

  const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  /* ---- Karplus–Strong plucked string, rendered once per pitch and cached ---- */
  const BUF_SEC = 6;
  const cache = new Map();

  function renderString(midi) {
    const sr = ctx.sampleRate;
    const f = midiToHz(midi);
    const total = Math.floor(sr * BUF_SEC);
    const D = sr / f - 0.5;               // loop delay (the 2-point average adds 0.5 sample)
    const N = Math.ceil(D) + 2;
    const out = new Float32Array(total);

    // loop gain: low strings ring longer, high strings a bit shorter
    const tau = 3.4 - Math.min(1.6, Math.max(0, (midi - 40) / 40) * 1.6); // seconds (energy time-constant)
    const g = Math.exp(-(D / sr) / tau);

    // excitation: smoothed noise (soft nylon/steel pick) with pick-position comb
    const exc = new Float32Array(N);
    let lp = 0;
    for (let i = 0; i < N; i++) {
      const n = Math.random() * 2 - 1;
      lp += 0.55 * (n - lp);
      exc[i] = lp;
    }
    const pick = Math.max(1, Math.floor(N * 0.14));
    for (let i = N - 1; i >= pick; i--) exc[i] -= exc[i - pick] * 0.9;
    let mean = 0;
    for (let i = 0; i < N; i++) mean += exc[i];
    mean /= N;
    let peak = 0;
    for (let i = 0; i < N; i++) { exc[i] -= mean; peak = Math.max(peak, Math.abs(exc[i])); }
    for (let i = 0; i < N; i++) exc[i] /= peak || 1;

    const read = (idx) => {
      if (idx < 0) return 0;
      const i0 = Math.floor(idx), fr = idx - i0;
      return out[i0] * (1 - fr) + out[i0 + 1] * fr;
    };
    for (let n = 0; n < total; n++) {
      let v = n < N ? exc[n] : 0;
      const d = n - D;
      if (d >= 1) v += g * 0.5 * (read(d) + read(d - 1));
      out[n] = v;
    }
    // normalise
    let mx = 0;
    for (let n = 0; n < total; n++) mx = Math.max(mx, Math.abs(out[n]));
    const k = 0.9 / (mx || 1);
    for (let n = 0; n < total; n++) out[n] *= k;

    const buf = ctx.createBuffer(1, total, sr);
    buf.copyToChannel(out, 0);
    return buf;
  }

  function stringBuffer(midi) {
    let b = cache.get(midi);
    if (!b || b.sampleRate !== ctx.sampleRate) { b = renderString(midi); cache.set(midi, b); }
    return b;
  }

  const active = new Set();

  /** One plucked string: long sustain, then a gradual fade-out. */
  function pluck(midi, when, dur, vel) {
    const src = ctx.createBufferSource();
    src.buffer = stringBuffer(midi);
    const g = ctx.createGain();
    const peak = 0.3 * vel;
    const hold = dur * 0.35;               // natural decay only…
    g.gain.setValueAtTime(peak, when);
    g.gain.setValueAtTime(peak, when + hold);
    g.gain.linearRampToValueAtTime(peak * 0.5, when + dur * 0.7);   // …then a slow fade
    g.gain.linearRampToValueAtTime(0.0001, when + dur);
    src.connect(g);
    g.connect(master);
    src.start(when);
    src.stop(when + dur + 0.05);
    const rec = { g, end: when + dur };
    active.add(rec);
    src.onended = () => active.delete(rec);
  }

  /** Quickly fade out whatever is ringing (a new strum damps the old chord). */
  function damp(at, secs = 0.35) {
    active.forEach((r) => {
      if (r.end <= at) return;
      try {
        r.g.gain.cancelScheduledValues(at);
        r.g.gain.setValueAtTime(Math.max(r.g.gain.value, 0.0001), at);
        r.g.gain.linearRampToValueAtTime(0.0001, at + secs);
      } catch (e) { /* ignore */ }
    });
  }

  /**
   * Strum a list of MIDI notes (low → high).
   * @returns the duration in seconds the chord occupies
   */
  function strum(midis, { dur = 4.5, spread = 0.032, vel = 1, delay = 0, damping = delay === 0 } = {}) {
    const c = ensure();
    if (!c) return 0;
    const t0 = c.currentTime + 0.03 + delay;
    if (damping) damp(t0);
    midis.forEach((m, i) => pluck(m, t0 + i * spread, dur, vel * (0.88 + 0.12 * (i / midis.length))));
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

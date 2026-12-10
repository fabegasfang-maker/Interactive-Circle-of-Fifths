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
  let pianoBus = null;
  let instrument = 'guitar';

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      compressor = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = 0.9;

      const bq = (type, f, q, gain) => {
        const n = ctx.createBiquadFilter();
        n.type = type; n.frequency.value = f;
        if (q !== undefined) n.Q.value = q;
        if (gain !== undefined) n.gain.value = gain;
        return n;
      };

      // 1) guitar body: warm low resonances (acoustic-electric pickup feel)
      const hp = bq('highpass', 70, 0.7);
      const body1 = bq('peaking', 110, 2.0, 3.5);
      const body2 = bq('peaking', 230, 1.6, 2.5);

      // 2) "amp": gentle tube-style preamp (soft clip, slight asymmetry = sweet even harmonics)
      const pre = ctx.createGain();
      pre.gain.value = 1.5;
      const shaper = ctx.createWaveShaper();
      const K = 2.1, BIAS = 0.12, CN = 2048;
      const curve = new Float32Array(CN);
      for (let i = 0; i < CN; i++) {
        const x = (i / (CN - 1)) * 2 - 1;
        curve[i] = (Math.tanh(K * x + BIAS) - Math.tanh(BIAS)) / Math.tanh(K);
      }
      shaper.curve = curve;
      shaper.oversample = '4x';
      const post = ctx.createGain();
      post.gain.value = 0.9;

      // 3) amp tone stack + cabinet voicing: round the lows, sweet mids, soft top
      const lowWarm = bq('lowshelf', 180, 0.7, 3);
      const mids = bq('peaking', 650, 0.9, 2.2);
      const deHarsh = bq('peaking', 3200, 1.1, -3.5);
      const topShelf = bq('highshelf', 5500, 0.7, -7);
      const cab = bq('lowpass', 6200, 0.6);

      master.connect(hp); hp.connect(body1); body1.connect(body2);
      body2.connect(pre); pre.connect(shaper); shaper.connect(post);
      post.connect(lowWarm); lowWarm.connect(mids); mids.connect(deHarsh);
      deHarsh.connect(topShelf); topShelf.connect(cab);

      // 4) subtle stereo chorus for shimmer
      const dry = ctx.createGain(); dry.gain.value = 0.8;
      cab.connect(dry); dry.connect(compressor);
      [[0.017, 0.62, -0.7], [0.023, 0.83, 0.7]].forEach(([base, rate, pan]) => {
        const d = ctx.createDelay(0.05); d.delayTime.value = base;
        const lfo = ctx.createOscillator(); lfo.frequency.value = rate;
        const depth = ctx.createGain(); depth.gain.value = 0.0022;
        lfo.connect(depth); depth.connect(d.delayTime); lfo.start();
        const w = ctx.createGain(); w.gain.value = 0.3;
        const pn = ctx.createStereoPanner(); pn.pan.value = pan;
        cab.connect(d); d.connect(w); w.connect(pn); pn.connect(compressor);
      });

      // 5) lush plate-ish reverb
      const conv = ctx.createConvolver();
      conv.buffer = makeImpulse(2.4);
      const rvLP = bq('lowpass', 4200, 0.5);
      const wet = ctx.createGain();
      wet.gain.value = 0.3;
      cab.connect(conv); conv.connect(rvLP); rvLP.connect(wet); wet.connect(compressor);
      // piano bus: clean, no amp saturation / chorus
      pianoBus = ctx.createGain();
      pianoBus.gain.value = 1.0;
      const pHp = bq('highpass', 38, 0.7);
      const pLow = bq('lowshelf', 200, 0.7, 1.5);
      const pPres = bq('peaking', 2400, 0.8, 1.5);
      const pTop = bq('lowpass', 9000, 0.5);
      pianoBus.connect(pHp); pHp.connect(pLow); pLow.connect(pPres); pPres.connect(pTop);
      pTop.connect(compressor);
      pTop.connect(conv); // piano also feeds the shared reverb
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
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2) * (i < len * 0.04 ? i / (len * 0.04) : 1);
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
      lp += 0.38 * (n - lp);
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

  /** Piano note: inharmonic partials as damped resonators, 2 slightly detuned strings, two-stage decay. */
  function renderPiano(midi) {
    const sr = ctx.sampleRate;
    const f = midiToHz(midi);
    const sec = 5.5;
    const total = Math.floor(sr * sec);
    const out = new Float32Array(total);
    const B = 0.00006 * Math.exp((midi - 21) / 17);          // inharmonicity grows toward the treble
    const nPart = Math.max(4, Math.min(22, Math.floor(7500 / f)));
    const T0 = Math.min(8, Math.max(1.6, 9 - (midi - 30) * 0.095));
    const strings = [-0.0004, 0.0004];                        // ±~0.7 cent detune (slow beating)

    for (const det of strings) {
      for (let k = 1; k <= nPart; k++) {
        const fk = f * k * Math.sqrt(1 + B * k * k) * (1 + det);
        if (fk > sr * 0.45) break;
        const hammer = Math.max(0.18, Math.abs(Math.sin(Math.PI * k * 0.125)));
        const amp = Math.pow(k, -0.85) / (1 + Math.pow(fk / 3200, 2)) * hammer * 0.5;
        const Tk = T0 / (1 + 0.28 * (k - 1));
        const w = (2 * Math.PI * fk) / sr;
        const c2 = 2 * Math.cos(w);
        [[Tk * 0.22, 0.55], [Tk, 0.45]].forEach(([T, wt]) => {
          const r = Math.exp(-1 / (T * sr));
          const a1 = c2 * r, a2 = r * r;
          let y1 = amp * wt * r * Math.sin(w), y2 = 0;
          out[1] += y1;
          for (let n = 2; n < total; n++) {
            const y = a1 * y1 - a2 * y2;
            out[n] += y;
            y2 = y1; y1 = y;
          }
        });
      }
    }
    // hammer thump: short, dull noise
    const thump = Math.floor(sr * 0.014);
    let lp = 0;
    for (let n = 0; n < thump; n++) {
      lp += 0.12 * ((Math.random() * 2 - 1) - lp);
      out[n] += lp * 0.5 * (1 - n / thump);
    }
    // soft attack, normalise
    const att = Math.floor(sr * 0.002);
    for (let n = 0; n < att; n++) out[n] *= n / att;
    let mx = 0;
    for (let n = 0; n < total; n++) mx = Math.max(mx, Math.abs(out[n]));
    const k = 0.9 / (mx || 1);
    for (let n = 0; n < total; n++) out[n] *= k;
    const buf = ctx.createBuffer(1, total, sr);
    buf.copyToChannel(out, 0);
    return buf;
  }

  function stringBuffer(midi) {
    const key = instrument + ':' + midi;
    let b = cache.get(key);
    if (!b || b.sampleRate !== ctx.sampleRate) {
      b = instrument === 'piano' ? renderPiano(midi) : renderString(midi);
      cache.set(key, b);
    }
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
    g.connect(instrument === 'piano' ? pianoBus : master);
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

  /** Play a chord from pitch classes (piano voicing: bass note + close chord above middle C). */
  function playChord(rootPc, tones, opts = {}) {
    const bass = 36 + rootPc;                          // C2 .. B2
    const up = (rootPc <= 6 ? 60 : 48) + rootPc;       // keeps the chord around C4
    const midis = [bass, ...tones.map((t) => up + t)];
    return strum(midis, { spread: 0.016, ...opts });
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

  return { ensure, strum, playVoicing, playChord, ding,
    setInstrument: (i) => { instrument = i === 'piano' ? 'piano' : 'guitar'; },
    getInstrument: () => instrument, now: () => (ctx ? ctx.currentTime : 0) };
})();

'use strict';
/* fretboard.js — renders a chord box (SVG string) from a voicing. */
const Fretboard = (() => {
  const W = 168, H = 196, X0 = 34, DX = 20, Y0 = 46, DY = 26, ROWS = 5;

  function render({ frets, barre }, rootPc, opts = {}) {
    const pcs = voicingPcs(frets);
    const fretted = frets.filter((f) => f > 0);
    const maxF = fretted.length ? Math.max(...fretted) : 0;
    const minF = fretted.length ? Math.min(...fretted) : 1;
    const base = maxF <= ROWS ? 1 : minF;
    const x = (s) => X0 + s * DX;
    const rowY = (r) => Y0 + (r - 0.5) * DY;
    let g = '';

    // fret lines
    for (let r = 0; r <= ROWS; r++) {
      const y = Y0 + r * DY;
      g += `<line x1="${x(0)}" x2="${x(5)}" y1="${y}" y2="${y}" class="fb-fret${r === 0 && base === 1 ? ' fb-nut' : ''}"/>`;
    }
    // strings
    for (let s = 0; s < 6; s++) {
      g += `<line x1="${x(s)}" x2="${x(s)}" y1="${Y0}" y2="${Y0 + ROWS * DY}" class="fb-string" style="stroke-width:${(1.9 - s * 0.22).toFixed(2)}"/>`;
    }
    if (base > 1) g += `<text x="${x(0) - 14}" y="${rowY(1) + 4}" class="fb-base" text-anchor="end">${base}fr</text>`;

    // barre
    if (barre) {
      const idx = frets.map((f, s) => (f === barre ? s : -1)).filter((s) => s >= 0);
      if (idx.length > 2) {
        const r = barre - base + 1;
        g += `<rect x="${x(idx[0]) - 8}" y="${rowY(r) - 8}" width="${x(idx[idx.length - 1]) - x(idx[0]) + 16}" height="16" rx="8" class="fb-barre"/>`;
      }
    }
    // dots, open / muted marks
    frets.forEach((f, s) => {
      if (f < 0) {
        g += `<text x="${x(s)}" y="${Y0 - 12}" class="fb-mark" text-anchor="middle">×</text>`;
      } else if (f === 0) {
        g += `<circle cx="${x(s)}" cy="${Y0 - 15}" r="5" class="fb-open${pcs[s] === rootPc ? ' fb-root' : ''}"/>`;
      } else {
        const r = f - base + 1;
        g += `<circle cx="${x(s)}" cy="${rowY(r)}" r="8.5" class="fb-dot${pcs[s] === rootPc ? ' fb-root' : ''}"/>`;
      }
    });
    // string names
    STRING_NAMES.forEach((n, s) => {
      g += `<text x="${x(s)}" y="${Y0 + ROWS * DY + 17}" class="fb-sname" text-anchor="middle">${n}</text>`;
    });
    const label = opts.label ? `aria-label="${opts.label}"` : '';
    return `<svg viewBox="0 0 ${W} ${H}" class="fretboard" role="img" ${label}>${g}</svg>`;
  }

  return { render };
})();

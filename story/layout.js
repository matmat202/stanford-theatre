/* Pure logic for "The clock stopped": story.json -> per-chapter particle slots. No DOM, no
 * GL, so node can test it (test/story.test.mjs). Modelled on tide-table/site/story/layout.js.
 *
 * One dot is one film the Stanford Theatre has shown since 1997 (with a release year), the
 * same dot in every chapter. The decades chapter stacks films by the decade they were made;
 * the scatter puts each at the year the theatre first showed it (x) and the year it was made
 * (y); the debut chapter stacks films by the year they were first shown; the runs chapter by
 * how many runs they have had. A layout is N slots of [x, y, colour, alpha] in plot space:
 * x, y in 0..1, y up. Every number the prose prints is computed by build_story.py. */

/* The dots, in story.json's fixed order. */
export function dots(D) {
  const lo = D.from.slice(0, 4) | 0, hi = D.to.slice(0, 4) | 0;
  return D.dots.map(([y, debut, runs], i) => {
    if (!(y > 1890 && y <= debut)) throw new Error(`dot ${i}: made ${y}, first shown ${debut}`);
    if (debut < lo || debut > hi) throw new Error(`dot ${i}: debut ${debut} outside the archive`);
    if (!(runs >= 1)) throw new Error(`dot ${i}: ${runs} runs`);
    return { i, y, debut, runs, decade: decadeOf(D, y), rbin: runBin(D, runs) };
  });
}
export const decadeOf = (D, y) => Math.min(Math.max(Math.floor((y - D.decades.bins[0]) / 10), 0), D.decades.bins.length - 1);
export function runBin(D, n) {
  const B = D.runbins.bins;
  let k = 0;
  for (let j = 0; j < B.length; j++) if (n >= B[j]) k = j;
  return k;
}

/* Colours are palette indices (story.js): 0 ink, 1 red, 2 gold, 3 green, 4 slate, 5 grey. */
export const C = { ink: 0, red: 1, gold: 2, green: 3, slate: 4, grey: 5 };

export const TOP = 0.9; // the plot's top tenth is left for the axis labels

/* A small fixed jitter per dot, so films made the same year and first shown the same year
 * do not sit on one pixel. Deterministic: the same dot lands in the same place every time. */
export const jit = (i, k) => (((i * 2654435761 + k * 40503) >>> 0) % 1000) / 1000 - 0.5;

/* The scatter's axes: x the debut year, y the release year, both with a year's margin. */
export function scatterBox(D) {
  const ys = D.dots.map((d) => d[0]);
  return { x0: (D.from.slice(0, 4) | 0) - 0.5, x1: (D.to.slice(0, 4) | 0) + 0.5,
    y0: Math.min(...ys) - 2, y1: Math.max(...ys) + 2 };
}
export const PAD = { l: 0.06, r: 0.02, b: 0.04, t: 0.03 };
export function sx(D, B, yr) { return PAD.l + ((yr - B.x0) / (B.x1 - B.x0)) * (1 - PAD.l - PAD.r); }
export function sy(D, B, yr) { return PAD.b + ((yr - B.y0) / (B.y1 - B.y0)) * (TOP - PAD.b - PAD.t); }

/* Scatter chapters: how each colours and lights its dots. */
export const scatters = {
  scatter: { colour: () => C.slate, alpha: () => 0.75 },
  late: { colour: (d, D) => (d.debut >= D.late.from ? C.gold : C.grey), alpha: (d, D) => (d.debut >= D.late.from ? 1 : 0.35) },
};
export function scatter(ds, D, ch = scatters.scatter) {
  const B = scatterBox(D), slots = new Float32Array(ds.length * 4);
  for (const d of ds) {
    const x = sx(D, B, d.debut + jit(d.i, 1) * 0.8), y = sy(D, B, d.y + jit(d.i, 2) * 0.9);
    slots.set([x, y, ch.colour(d, D), ch.alpha(d, D)], d.i * 4);
  }
  return { kind: 'scatter', slots, box: B };
}

/* The fewest dots a row (so the biggest dots) that still fit the tallest column under TOP,
 * with square cells in a plot of aspect a. */
export function perRow(maxN, K, a, top = TOP) {
  const barW = (1 / K) * 0.8;
  for (let k = 1; k <= 200; k++) if (Math.ceil(maxN / k) * (barW / k) * a <= top) return k;
  throw new Error(`no row width fits ${maxN} dots`);
}

/* Columns charts. `col(d)` is the dot's column (-1: not in this chart); columns from `hot`
 * up are drawn in `colour`, the rest slate. */
export const COLS = {
  decades: { col: (d) => d.decade, K: (D) => D.decades.bins.length, hot: (D) => decadeOf(D, D.gold.from), upto: (D) => decadeOf(D, D.gold.to), colour: C.red },
  debuts: { col: (d, D) => d.debut - (D.from.slice(0, 4) | 0), K: (D) => (D.to.slice(0, 4) | 0) - (D.from.slice(0, 4) | 0) + 1, hot: (D) => D.late.from - (D.from.slice(0, 4) | 0), upto: () => 99, colour: C.gold },
  runs: { col: (d) => d.rbin, K: (D) => D.runbins.bins.length, hot: (D) => D.runbins.bins.length - 2, upto: () => 99, colour: C.red },
};
export function columns(ds, D, a, name) {
  const spec = COLS[name], K = spec.K(D), hot = spec.hot(D), upto = spec.upto(D);
  const n = new Array(K).fill(0);
  for (const d of ds) n[spec.col(d, D)]++;
  const per = perRow(Math.max(...n), K, a), colW = 1 / K, barW = colW * 0.8, cw = barW / per, chh = cw * a;
  const slots = new Float32Array(ds.length * 4), at = new Array(K).fill(0);
  for (const d of ds) {
    const b = spec.col(d, D);
    if (b < 0 || b >= K) throw new Error(`dot ${d.i}: column ${b} of ${K}`);
    const j = at[b]++, r = Math.floor(j / per), c = j % per;
    const lit = b >= hot && b <= upto;
    slots.set([b * colW + (colW - barW) / 2 + (c + 0.5) * cw, (r + 0.5) * chh, lit ? spec.colour : C.slate, 1], d.i * 4);
  }
  return { kind: 'columns', chart: name, slots, per, cell: cw, K, count: n };
}

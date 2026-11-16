/* The scrolling story: each <section class="step"> names a layout in data-kind; as the
 * reader scrolls from one step to the next, every dot flies from the old layout to the
 * new one. Numbers in the prose are not typed in: a <b data-fact="..."> is filled from
 * story.json, so the text cannot drift from the chart. Modelled on tide-table/story. */
import { dots, scatter, scatters, columns, scatterBox, sx, sy, TOP } from './layout.js';
import { createPoints } from './gl.js';

// 0 ink, 1 red, 2 gold, 3 green, 4 slate, 5 grey
const PAL = [[0.11, 0.1, 0.09], [0.48, 0.12, 0.17], [0.85, 0.62, 0.18], [0.24, 0.5, 0.33], [0.17, 0.33, 0.52], [0.8, 0.78, 0.74]];

/* Shares: whole percent from 10% up, one decimal below it ("4.4%"); 0 is "none". */
export const pct = (v) => (v === 0 ? 'none' : v >= 0.095 ? `${Math.round(v * 100)}%` : `${(v * 100).toFixed(1)}%`);
const fmt = (n) => n.toLocaleString('en-US');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const date = (s) => { const [y, m, d] = s.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
/* A median year can be a half (1944.5, between two films): print it as "1944–45". */
export const yr = (v) => (Number.isInteger(v) ? String(v) : `${Math.floor(v)}–${String(Math.ceil(v)).slice(2)}`);
/* Ages: whole years, rounding a half up ("53.5" -> "54 years"). */
export const age = (v) => `${Math.round(v)} years`;
/* A yearly slope: "0.004 years a year" is noise; say it in years over the whole span. */
export const drift = (s, span) => {
  const v = s * span;
  return Math.abs(v) < 0.5 ? 'less than half a year' : `${Math.abs(v).toFixed(1)} years ${v < 0 ? 'earlier' : 'later'}`;
};
const sgn = (v) => (v < 0 ? `−${Math.abs(v).toFixed(1)}` : `+${v.toFixed(1)}`);
const span = (D) => D.last.year - D.first.year;

/* "gold" -> "82%". Unknown kinds throw: a typo must not render as blank. */
export function fact(D, spec) {
  const [kind, a] = spec.split(':');
  const S = D.slope;
  switch (kind) {
    case 'n': return fmt(D.n);
    case 'dated': return fmt(D.dated);
    case 'undated': return fmt(D.undated);
    case 'programs': return fmt(D.programs);
    case 'runs': return fmt(D.runs);
    case 'from': return date(D.from);
    case 'to': return date(D.to);
    case 'median': return yr(D.median);
    case 'gold': return pct(D.gold.share);
    case 'goldfrom': return String(D.gold.from);
    case 'goldto': return String(D.gold.to);
    case 'since1970': return fmt(D.since1970);
    case 'newest': return D.newest;
    case 'newesty': return String(D.newesty);
    case 'firsty': return String(D.first.year);
    case 'firstm': return yr(D.first.median);
    case 'firstage': return age(D.first.age);
    case 'lasty': return String(D.last.year);
    case 'lastm': return yr(D.last.median);
    case 'lastage': return age(D.last.age);
    case 'span': return `${span(D)} years`;
    case 'years': return fmt(S.years);
    case 'min': return fmt(D.min);
    case 'drift': return drift(S.all, span(D));
    case 'driftci': return `${sgn(S.allci[0] * span(D))} to ${sgn(S.allci[1] * span(D))} years`;
    case 'debutdrift': return drift(S.debut, span(D));
    case 'debutci': return `${sgn(S.debutci[0] * span(D))} to ${sgn(S.debutci[1] * span(D))} years`;
    case 'boot': return fmt(S.boot);
    case 'mindebut': return fmt(S.mindebut);
    case 'latefrom': return String(D.late.from);
    case 'laten': return fmt(D.late.n);
    case 'latem': return yr(D.late.median);
    case 'newearly': return pct(D.newshare.early);
    case 'newearlyyears': return D.newshare.earlyyears.join('–');
    case 'newlate': return pct(D.newshare.late);
    case 'newlateyears': return D.newshare.lateyears.join('–');
    case 'gap': return D.gap.join(', ');
    case 'once': return fmt(D.once);
    case 'onceshare': return pct(D.once / D.dated);
    case 'topt': return D.top[Number(a)].t;
    case 'topy': return String(D.top[Number(a)].y);
    case 'topruns': return fmt(D.top[Number(a)].runs);
    case 'topyears': return fmt(D.top[Number(a)].years);
    default: throw new Error(`unknown fact ${spec}`);
  }
}

/* data-kind -> layout */
export function layoutFor(step, ds, D, aspect) {
  const k = step.dataset.kind;
  if (k === 'decades' || k === 'debuts' || k === 'runs') return columns(ds, D, aspect, k);
  if (!scatters[k]) throw new Error(`unknown layout ${k}`);
  return scatter(ds, D, scatters[k]);
}

/* Column labels. Decades "1910s"; runs "1", "2", "3–4" … "20+"; debut years every fifth. */
export function labels(D, chart) {
  if (chart === 'decades') return D.decades.bins.map((b) => `${b}s`);
  if (chart === 'runs') {
    const B = D.runbins.bins;
    return B.map((b, i) => (i === B.length - 1 ? `${b}+` : B[i + 1] - b === 1 ? `${b}` : `${b}–${B[i + 1] - 1}`));
  }
  const lo = D.from.slice(0, 4) | 0, hi = D.to.slice(0, 4) | 0;
  return Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i));
}
/* Which columns carry a label: all of them, but only every fifth year on the debut chart. */
export const labelled = (chart, lab) => chart !== 'debuts' || Number(lab) % 5 === 0;

async function main() {
  const D = await (await fetch('story.json')).json();
  for (const el of document.querySelectorAll('[data-fact]')) el.textContent = fact(D, el.dataset.fact);
  const ds = dots(D);

  const steps = [...document.querySelectorAll('.step')];
  const canvas = document.getElementById('gl');
  const plot = document.getElementById('plot');
  const axes = document.getElementById('axes');

  let layouts = [];
  const relayout = () => {
    const a = plot.clientWidth / Math.max(1, plot.clientHeight);
    layouts = steps.map((s) => layoutFor(s, ds, D, a));
    window.__story = { dots: ds.length, layouts: layouts.map((l) => ({ kind: l.kind, per: l.per })) };
  };
  relayout();

  const pts = createPoints(canvas, ds.length, PAL);
  if (!pts) { document.body.classList.add('nogl'); return; }
  const dpr = Math.min(2, devicePixelRatio || 1);
  let shown = -1;
  const resize = () => {
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
    relayout();
    shown = -1;
  };
  resize();
  addEventListener('resize', resize);

  const progress = () => {
    const line = innerHeight * 0.5;
    let i = 0;
    for (let k = 0; k < steps.length; k++) if (steps[k].getBoundingClientRect().top < line) i = k;
    const next = steps[i + 1];
    if (!next) return { i, t: 0 };
    const top = next.getBoundingClientRect().top;
    return { i, t: Math.min(1, Math.max(0, 1 - (top - line) / (innerHeight - line))) };
  };

  const units = {
    decades: 'films shown since 1997, by the decade they were made',
    debuts: 'films, by the year the theatre first showed them',
    runs: 'films, by how many runs they have had',
  };
  const drawAxes = (lay, kind) => {
    const html = [];
    if (lay.kind === 'columns') {
      const narrow = plot.clientWidth < 600;
      labels(D, lay.chart).forEach((lab, i) => {
        if (!labelled(lay.chart, lab)) return;
        const x = ((i + 0.5) / lay.K) * 100;
        html.push(`<span class="tick" style="left:${x}%">${narrow && lay.chart === 'decades' ? `’${lab.slice(2)}` : lab}</span>`);
        html.push(`<span class="val" style="left:${x}%">${fmt(lay.count[i])}</span>`);
      });
      html.push(`<span class="unit">${units[lay.chart]}</span>`);
    } else {
      // the scatter: year ticks on both axes, the yearly median, and the line it would follow
      // if the theatre's films stayed the same age as in its first full year
      const B = scatterBox(D), X = (v) => sx(D, B, v) * 100, Y = (v) => (1 - sy(D, B, v)) * 100;
      for (let v = Math.ceil(B.x0 / 5) * 5; v <= B.x1; v += 5) html.push(`<span class="tick" style="left:${X(v)}%">${v}</span>`);
      for (let v = Math.ceil(B.y0 / 10) * 10; v <= B.y1; v += 10) html.push(`<span class="ytick" style="top:${Y(v)}%">${v}</span>`);
      const ok = D.yearly.filter((r) => r.ok);
      const pts = ok.map((r) => `${X(r.year)},${Y(r.median)}`).join(' ');
      const pace = `${X(D.first.year)},${Y(D.first.median)} ${X(D.last.year)},${Y(D.first.median + span(D))}`;
      html.push(`<svg class="lines" viewBox="0 0 100 100" preserveAspectRatio="none">
        <polyline class="pace" points="${pace}"/><polyline class="med" points="${pts}"/></svg>`);
      html.push(`<span class="key"><i class="med"></i>median year made, of the films shown each year`
        + `<br><i class="pace"></i>if the films had stayed ${age(D.first.age).replace(' years', '')} years old</span>`);
      html.push(`<span class="unit">x: year first shown at the theatre · y: year made</span>`);
    }
    axes.innerHTML = html.join('');
    axes.dataset.kind = kind;
  };

  const t0 = performance.now();
  const frame = () => {
    const { i, t } = progress();
    const j = Math.min(i + 1, steps.length - 1);
    const A = layouts[i], Bl = layouts[j];
    pts.set(A.slots, Bl.slots);
    const cur = t > 0.5 ? j : i;
    if (cur !== shown) {
      shown = cur;
      drawAxes(layouts[cur], steps[cur].dataset.kind);
      document.body.dataset.step = cur;
    }
    axes.style.opacity = String(Math.abs(t - 0.5) * 2);
    const r = plot.getBoundingClientRect();
    const sz = (l) => (l.kind === 'columns' ? Math.max(2, l.cell * r.width * 0.86) : Math.max(2.5, r.width / 150));
    const size = sz(A) + (sz(Bl) - sz(A)) * t;
    pts.draw({ t, time: (performance.now() - t0) / 1000, size, rect: [r.left, r.top, r.width, r.height], dpr });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

if (typeof document !== 'undefined') main().catch((e) => {
  document.body.classList.add('failed');
  document.getElementById('err').textContent = String(e.message || e);
  console.error(e);
});

export { TOP };

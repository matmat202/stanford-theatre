// Pure functions over archive.json, shared by app.js and theatre-logic.test.mjs.
// archive: {programs:[{i,file,name,from,to}], films:[{id,t,y,imdb,s:[[date,programIndex,end?]]}]}
// A showing's `end` is absent ONLY when the page left it unreadable; a one-day run carries
// its own start day as its end, so "no end" never means "one day". See parse.py range_end.
// Every sort returns 0 on a full tie, so ties (28 same-title remakes, 37 films shown twice on
// one date) keep archive order -- a stable sort's guarantee -- instead of whatever an
// inconsistent comparator makes of them.
// A showing date is the FIRST day of a run as the theatre printed it ("Dec 26-28" -> 12-26).

export function norm(s) {
  return (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

const ARTICLE = /^(the|a|an) /;

// Films matching a query, best first: exact title, then title prefix, then word prefixes,
// ties broken by how often the film has played.
export function search(films, q, limit = 20) {
  const nq = norm(q).replace(ARTICLE, "");
  if (!nq) return [];
  const words = nq.split(" ");
  const out = [];
  for (const f of films) {
    const nt = norm(f.t).replace(ARTICLE, "");
    let rank;
    if (nt === nq) rank = 0;
    else if (nt.startsWith(nq)) rank = 1;
    else {
      const tw = nt.split(" ");
      if (!words.every(w => tw.some(t => t.startsWith(w)))) continue;
      rank = 2;
    }
    out.push([rank, -f.s.length, f.t, f]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0));
  return out.slice(0, limit).map(r => r[3]);
}

// Runs grouped by calendar year, newest first: [{year, runs:[{date, end, program}]}]
// `end` is the run's last day -- known for 4,957 of 4,959 runs on 2026-12-25, since a
// one-day run ends the day it starts -- and null only where the page printed a range this
// parser could not read (2 runs). The card showed only first days while the data held both.
export function byYear(film, programs) {
  const m = new Map();
  for (const [date, pi, end] of film.s) {
    const y = date.slice(0, 4);
    if (!m.has(y)) m.set(y, []);
    m.get(y).push({ date, end: end || null, program: programs.find(p => p.i === pi) });
  }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([year, runs]) => ({ year: +year, runs: runs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) }));
}

// Distinct years a film played in.
export function yearsShown(film) {
  return new Set(film.s.map(s => s[0].slice(0, 4))).size;
}

// Films ranked by the number of distinct years they played, then by runs.
export function mostShown(films, limit = 25) {
  return films.map(f => [yearsShown(f), f.s.length, f])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || (a[2].t < b[2].t ? -1 : a[2].t > b[2].t ? 1 : 0))
    .slice(0, limit).map(r => r[2]);
}

function dayOfYear(md) {            // "MM-DD" -> 1..366 on a leap-year calendar
  const [m, d] = md.split("-").map(Number);
  return Math.round((Date.UTC(2000, m - 1, d) - Date.UTC(2000, 0, 1)) / 864e5) + 1;
}

// Runs that began within `days` of today's month-day in an earlier year:
// [{date, film, program}], newest year first.
export function thisWeekInPast(films, programs, today, days = 3) {
  const t = dayOfYear(today.slice(5));
  const thisYear = today.slice(0, 4);
  const out = [];
  for (const f of films) {
    for (const [date, pi] of f.s) {
      if (date.slice(0, 4) >= thisYear) continue;
      const diff = Math.abs(dayOfYear(date.slice(5)) - t);
      if (Math.min(diff, 366 - diff) <= days) out.push({ date, film: f, program: programs.find(p => p.i === pi) });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.film.t < b.film.t ? -1 : a.film.t > b.film.t ? 1 : 0));
}

// Runs still on today or later: [{date, end, film, program, started}], soonest first;
// `started` marks a run that began before today. A showing is [start, program, end?].
//
// THE LOOKBACK IS FOR AN UNKNOWN END, NOT A SHORT ONE. A run whose end is on file lasts
// exactly to that end, lookback or no lookback -- and since 2026-12-25 that includes every
// one-day screening, whose end parse.py reads back as its own start day. `lookback` applies
// only to a showing whose end is GENUINELY unknown (a range the parser could not read), on
// the reasoning that a Thursday-Sunday run that began on Thursday is probably still on.
// Before that split, an end-less showing meant either thing, so this hedged all 816 of them
// and on 2026-12-25 put "It's a Wonderful Life" under "Now and next" on the day after the
// calendar's "December 24 only". A guess belongs where the evidence is missing, nowhere else.
export function upcoming(films, programs, today, lookback = 0) {
  const from = new Date(Date.parse(today + "T00:00:00Z") - lookback * 864e5).toISOString().slice(0, 10);
  const out = [];
  for (const f of films) for (const [date, pi, end] of f.s)
    if (end ? end >= today : date >= from)
      out.push({ date, end: end || null, film: f, program: programs.find(p => p.i === pi), started: date < today });
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.film.t < b.film.t ? -1 : a.film.t > b.film.t ? 1 : 0));
}

// The last day any program on file runs to, "" for none. The page claims "nothing
// announced after today" whenever `upcoming` is empty, and that claim is only honest
// next to the date the archive actually stops at.
export function lastDayOnFile(programs) {
  let last = "";
  for (const p of programs) {
    const d = p.to || p.from || "";
    if (d > last) last = d;
  }
  return last;
}

// "30 of 100", or "" when the list is whole. A capped list that says nothing is a page
// quietly answering a different question: on 2026-12-08 the "this week in years past"
// heading promised Dec 8 +- 3 days and showed 30 of the 100 runs in that window.
export function capNote(total, shown) {
  return total > shown ? `${shown} of ${total}` : "";
}

// Today's date on the theatre's clock (Palo Alto), not the viewer's.
export function theatreToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function programUrl(p) {
  return "https://stanfordtheatre.org/calendars/" + encodeURIComponent(decodeURIComponent(p.file));
}

// Past the last programme on file, "Now and next" goes empty for a reason the visitor
// cannot see: the archive stops here, the theatre has not necessarily stopped. Returns
// the last day on file to name, or null while the data still covers the day asked about.
//
// This is what `data/archive.json`'s `on_lapse` declaration names, so bin/horizon stops
// claiming "the live page is wrong" over a page that says so itself. That claim is
// CHECKED (data-horizon's HonestLapse): it must be truthy the day after the last good
// day, falsy on the expiry and a week inside it, and a served page must really call it.
//
// `day` is a Date from that probe but the page's own day is already a "YYYY-MM-DD"
// string on the THEATRE's clock, and both are accepted on purpose. Converting the page's
// day to a Date, or this Date through America/Los_Angeles, would move the boundary by a
// timezone on any box that is not in Palo Alto -- this one is UTC-6 -- and the boundary
// is the entire question. A Date is therefore read with LOCAL fields, matching the
// local-midnight Date the probe constructs, never toISOString().
export function lapsed(data, day) {
  const end = lastDayOnFile((data && data.programs) || []);
  if (!end) return null;
  const pad = n => String(n).padStart(2, "0");
  const key = typeof day === "string"
    ? day
    : `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
  return key > end ? end : null;
}

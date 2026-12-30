// Turns exported files from Strava, Garmin and COROS into runs, and works
// out which ones are already logged. Nothing here talks to the network;
// files are read on the device.
import { toLocalDateStr } from "../lib/time";
import { gunzip, listZip } from "./zip";
import { readFit } from "./fit";

const MI = 1609.344;
const FT = 0.3048;

// ── Small parsers ───────────────────────────────────────────────────────
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const t = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}
const num = (s) => { const n = parseFloat(String(s ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : null; };
// "1:02:03", "00:30:08.5" or plain seconds
function seconds(s) {
  const parts = String(s ?? "").trim().split(":").map(Number);
  return parts.some((x) => !Number.isFinite(x)) ? 0 : parts.reduce((a, x) => a * 60 + x, 0);
}

function typeFromTitle(title = "") {
  if (/\b(interval|repeat|fartlek|speed ?work)s?\b|\b\d+ ?x ?\d+/i.test(title)) return "interval";
  if (/\b(tempo|threshold)\b/i.test(title)) return "tempo";
  if (/\b(race|half marathon|marathon|parkrun)\b/i.test(title) && !/\b(pace|training|prep|week|plan|recovery|shakeout|easy|long)\b/i.test(title)) return "race";
  if (/\bstrides\b/i.test(title)) return "strides";
  if (/\blong run\b/i.test(title)) return "long";
  if (/\b(recovery|shakeout)\b/i.test(title)) return "recovery";
  if (/\beasy\b/i.test(title)) return "easy";
  return "other"; // never guessed from pace or distance
}
function surfaceFrom(kind = "") {
  if (/trail/i.test(kind)) return "trail";
  if (/treadmill|indoor|virtual/i.test(kind)) return "treadmill";
  if (/\btrack\b/i.test(kind)) return "track";
  return "pavement";
}

function toRun({ source, sourceId, start, meters, secs, hr, climbM, kind, title }) {
  const distance = Math.round((meters / MI) * 100) / 100;
  const duration = Math.round(secs);
  if (!(start instanceof Date) || Number.isNaN(start.getTime()) || !(distance >= 0.05 && distance < 999) || !(duration > 0)) return null;
  return {
    source, source_id: String(sourceId || start.toISOString()), date: toLocalDateStr(start), started_at: start.toISOString(),
    distance_mi: distance, duration_sec: duration, avg_hr: hr >= 40 && hr <= 240 ? Math.round(hr) : null,
    elevation_ft: climbM >= 0 && climbM != null ? Math.round(climbM / FT) : null,
    surface: surfaceFrom(kind), run_type: typeFromTitle(title), notes: (title || "").trim().slice(0, 200),
  };
}

// ── Strava: activities.csv from the account archive ─────────────────────
// Times are UTC. "Distance" appears twice: first in km or miles for
// display, then in meters.
function readStrava(head, rows) {
  const first = (name) => head.indexOf(name);
  const last = (name) => head.lastIndexOf(name);
  const c = { id: first("Activity ID"), date: first("Activity Date"), name: first("Activity Name"), type: first("Activity Type"), d1: first("Distance"), d2: last("Distance"), moving: last("Moving Time"), elapsed: last("Elapsed Time"), hr: last("Average Heart Rate"), climb: last("Elevation Gain") };
  const runs = [];
  let skipped = 0;
  for (const r of rows) {
    if (!/run/i.test(r[c.type] || "")) { skipped++; continue; }
    const shown = num(r[c.d1]), full = c.d2 !== c.d1 ? num(r[c.d2]) : null;
    const run = toRun({
      source: "strava", sourceId: r[c.id], start: new Date(`${r[c.date]} UTC`), meters: full ?? (shown || 0) * 1000,
      secs: seconds(r[c.moving]) || seconds(r[c.elapsed]), hr: num(r[c.hr]), climbM: num(r[c.climb]), kind: r[c.type], title: r[c.name],
    });
    if (run) runs.push(run); else skipped++;
  }
  return { runs, skipped };
}

// ── Garmin Connect: Export CSV on the Activities page ───────────────────
// Times are local. Units follow the person's Garmin settings and aren't
// named in the file, so `metric` has to be asked.
function readGarmin(head, rows, metric) {
  const at = (name) => head.indexOf(name);
  const c = { type: at("Activity Type"), date: at("Date"), title: at("Title"), distance: at("Distance"), time: at("Time"), moving: at("Moving Time"), hr: at("Avg HR"), climb: at("Total Ascent") };
  const runs = [];
  let skipped = 0;
  for (const r of rows) {
    if (!/run/i.test(r[c.type] || "")) { skipped++; continue; }
    const d = num(r[c.distance]) || 0, climb = num(r[c.climb]);
    const run = toRun({
      source: "garmin", start: new Date((r[c.date] || "").replace(" ", "T")), meters: d * (metric ? 1000 : MI), secs: seconds(r[c.time]),
      hr: num(r[c.hr]), climbM: climb == null ? null : climb * (metric ? 1 : FT), kind: r[c.type], title: r[c.title],
    });
    if (run) runs.push(run); else skipped++;
  }
  return { runs, skipped };
}

// ── Watch files: FIT (COROS, Garmin, others), TCX and GPX ───────────────
const FIT_SURFACE = { 1: "treadmill", 3: "trail", 4: "track", 45: "indoor", 58: "virtual" };
function fromFit(buffer) {
  const all = readFit(buffer);
  const runs = all.filter((s) => s.sport === 1 && s.start).map((s) => toRun({ source: "file", start: s.start, meters: s.meters, secs: s.seconds, hr: s.avgHr, climbM: s.climb, kind: FIT_SURFACE[s.subSport] })).filter(Boolean);
  return { runs, skipped: all.length - runs.length };
}
const xml = (text) => new DOMParser().parseFromString(text, "text/xml");
const all = (el, tag) => [...el.getElementsByTagNameNS("*", tag)];
function fromTcx(text) {
  const runs = [];
  let skipped = 0;
  for (const a of all(xml(text), "Activity")) {
    const laps = all(a, "Lap");
    let secs = 0, meters = 0, beats = 0, hrSecs = 0;
    for (const lap of laps) {
      const own = (tag) => [...lap.children].find((x) => x.localName === tag);
      const s = num(own("TotalTimeSeconds")?.textContent) || 0;
      const hr = num(own("AverageHeartRateBpm")?.textContent);
      secs += s; meters += num(own("DistanceMeters")?.textContent) || 0;
      if (hr) { beats += hr * s; hrSecs += s; }
    }
    const start = new Date(all(a, "Id")[0]?.textContent || laps[0]?.getAttribute("StartTime"));
    const run = /running/i.test(a.getAttribute("Sport") || "") ? toRun({ source: "file", start, meters, secs, hr: hrSecs ? beats / hrSecs : null, climbM: null }) : null;
    if (run) runs.push(run); else skipped++;
  }
  return { runs, skipped };
}
function fromGpx(text) {
  const doc = xml(text);
  const runs = [];
  let skipped = 0;
  const rad = Math.PI / 180;
  for (const trk of all(doc, "trk")) {
    const kind = all(trk, "type")[0]?.textContent || "";
    const pts = all(trk, "trkpt").map((p) => ({ lat: num(p.getAttribute("lat")), lon: num(p.getAttribute("lon")), t: Date.parse(all(p, "time")[0]?.textContent), hr: num(all(p, "hr")[0]?.textContent) })).filter((p) => Number.isFinite(p.t));
    let meters = 0, secs = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
      const m = 12742000 * Math.asin(Math.sqrt(h)), s = (b.t - a.t) / 1000;
      meters += m;
      if (s <= 30 || m / s > 0.5) secs += s; // leave out pauses
    }
    const hrs = pts.map((p) => p.hr).filter(Boolean);
    const isRun = kind ? /run/i.test(kind) || kind === "9" : meters > 0 && meters / secs < 6.5; // no type given: anything faster is a ride
    const run = isRun && pts.length ? toRun({ source: "file", start: new Date(pts[0].t), meters, secs, hr: hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : null, climbM: null, kind, title: all(trk, "name")[0]?.textContent }) : null;
    if (run) runs.push(run); else skipped++;
  }
  return { runs, skipped };
}

// ── Reading whatever was picked ─────────────────────────────────────────
// -> { runs, skipped, unreadable: [names], garminCsv: [{head, rows}] }
export async function readFiles(files, onProgress = () => {}) {
  const out = { runs: [], skipped: 0, unreadable: [], garminCsv: [] };
  const add = (r) => { out.runs.push(...r.runs); out.skipped += r.skipped; };

  async function one(name, blob, depth) {
    const lower = name.toLowerCase();
    if (lower.endsWith(".gz")) return one(name.slice(0, -3), await gunzip(blob), depth);
    if (lower.endsWith(".zip")) {
      if (depth > 2) return;
      const entries = await listZip(blob);
      // A Strava archive has everything needed in one table.
      const table = entries.find((e) => /(^|\/)activities\.csv$/i.test(e.name));
      const wanted = table ? [table] : entries.filter((e) => /\.(fit|tcx|gpx|zip)(\.gz)?$/i.test(e.name) && !/__MACOSX/.test(e.name));
      if (!wanted.length) out.unreadable.push(name);
      let done = 0;
      for (const e of wanted) {
        await one(e.name, await e.open(), depth + 1).catch(() => out.unreadable.push(e.name));
        if (++done % 10 === 0) { onProgress(done, wanted.length); await new Promise((r) => setTimeout(r)); }
      }
      return;
    }
    if (lower.endsWith(".fit")) return add(fromFit(await blob.arrayBuffer()));
    if (lower.endsWith(".tcx")) return add(fromTcx((await blob.text()).trim()));
    if (lower.endsWith(".gpx")) return add(fromGpx((await blob.text()).trim()));
    if (lower.endsWith(".csv")) {
      const [head = [], ...rows] = parseCsv(await blob.text());
      if (head.includes("Activity ID") && head.includes("Activity Date")) return add(readStrava(head, rows));
      if (head.includes("Activity Type") && head.includes("Date") && head.includes("Distance") && head.includes("Time")) { out.garminCsv.push({ head, rows }); return; }
    }
    out.unreadable.push(name);
  }

  let n = 0;
  for (const f of files) {
    await one(f.name, f, 0).catch((e) => out.unreadable.push(/zip|browser/i.test(e.message) ? `${f.name}: ${e.message}` : f.name));
    onProgress(++n, files.length);
  }
  return out;
}
export function withGarmin(read, metric) {
  const parts = read.garminCsv.map((g) => readGarmin(g.head, g.rows, metric));
  return { runs: [...read.runs, ...parts.flatMap((p) => p.runs)], skipped: read.skipped + parts.reduce((n, p) => n + p.skipped, 0) };
}

// ── Duplicates ──────────────────────────────────────────────────────────
const near = (a, b, floor, share) => Math.abs(a - b) <= Math.max(floor, share * Math.max(a, b));
const closeDistance = (a, b) => near(Number(a.distance_mi), Number(b.distance_mi), 0.15, 0.04);
const closeTime = (a, b) => near(a.duration_sec, b.duration_sec, 60, 0.05);
const startGap = (a, b) => (a.started_at && b.started_at ? Math.abs(new Date(a.started_at) - new Date(b.started_at)) / 60000 : null);

// The same run: starts within 10 minutes and a similar distance, or the
// same day with both distance and time close. A hand-logged start time is
// often a guess, so it can confirm a match but never rules one out.
function sameStart(a, b) {
  const gap = startGap(a, b);
  return gap != null && gap <= 10 && near(Number(a.distance_mi), Number(b.distance_mi), 0.3, 0.1);
}
function same(a, b) {
  const gap = startGap(a, b);
  if (sameStart(a, b)) return true;
  if (gap != null && gap > 10 && a.source && b.source) return false;
  return a.date === b.date && closeDistance(a, b) && closeTime(a, b);
}
// Might be: same day, and either the distance or the time is close. Two
// imports from different apps need both; their clocks can disagree by hours
// for a run in another time zone.
function maybe(a, b) {
  if (a.date !== b.date) return false;
  if (a.source && b.source) return a.source !== b.source && closeDistance(a, b) && closeTime(a, b);
  return closeDistance(a, b) || closeTime(a, b);
}

// Sorts imported runs into fresh, already logged, and ones to check. Each
// logged run can only account for one import, so two real 3-milers on one
// day aren't mistaken for one.
export function sortImport(runs, logged) {
  const free = new Set(logged);
  const take = (test) => { for (const x of free) if (test(x)) { free.delete(x); return x; } return null; };
  const fresh = [], already = [], check = [];
  let rest = [...runs].sort((a, b) => a.started_at.localeCompare(b.started_at));
  const pass = (test, into) => { rest = rest.filter((r) => { const x = take((l) => test(r, l)); if (x) into.push({ run: r, logged: x }); return !x; }); };
  pass((r, l) => l.source === r.source && l.source_id === r.source_id, already);
  pass(sameStart, already);
  pass(same, already);
  // The same run picked twice, e.g. from Strava and from the watch.
  const kept = [];
  rest = rest.filter((r) => { const x = kept.find((k) => (k.source === r.source && k.source_id === r.source_id) || same(r, k)); if (x) already.push({ run: r, logged: x }); else kept.push(r); return !x; });
  pass(maybe, check);
  fresh.push(...rest);
  return { fresh, already, check };
}

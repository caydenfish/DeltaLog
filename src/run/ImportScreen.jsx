import { useMemo, useState } from "react";
import { InlineLoading } from "../LoadingSpinner";
import { IconChevronDown, IconChevronUp } from "../Icons";
import { importRuns, undoImport } from "../program/api";
import { dayLabel, formatPace, exactMiles } from "../program/plan";
import { readFiles, sortImport, withGarmin } from "./importRuns";
import { StatusDot, T, Choices, ErrorNote, Header, hero, outline, quiet, section } from "../program/ui";

const HOW = [
  { name: "Strava", steps: ["On a computer, open strava.com and sign in.", "Go to Settings, then My Account.", "Under Download your account, choose Get Started, then Request download.", "Strava emails a link, usually within a few hours. Pick that zip file here."] },
  { name: "Garmin", steps: ["On a computer, open connect.garmin.com and go to Activities.", "Filter to Running, then scroll to the bottom so every run loads. Only the runs on screen are exported.", "Choose Export CSV at the top right. Pick that file here."] },
  { name: "COROS", steps: ["On a computer, sign in to COROS Training Hub and open Activity List.", "Choose Export Data, pick FIT, and enter your email.", "Pick the zip file they send you here."] },
];
const SHOWN = 8;
const when = (d) => dayLabel(d, { month: "short", day: "numeric", year: "numeric" });
const time = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const line = (r) => `${exactMiles(r.distance_mi)} mi in ${time(r.duration_sec)}`;

// Brings in past runs from files other apps export. Nothing is saved until
// the person has seen what's new, what's already logged and what needs a look.
export default function ImportRuns({ user, logged, onClose, onChanged }) {
  const [open, setOpen] = useState(null);
  const [step, setStep] = useState("pick"); // pick | reading | review | saving | done
  const [progress, setProgress] = useState(null);
  const [read, setRead] = useState(null);
  const [units, setUnits] = useState(null); // only asked for Garmin's spreadsheet
  const [keep, setKeep] = useState(new Set()); // "check" runs to add anyway
  const [all, setAll] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null); // { id, count }

  const asksUnits = !!read?.garminCsv.length;
  const sorted = useMemo(() => {
    if (!read || (asksUnits && !units)) return null;
    const { runs, skipped } = withGarmin(read, units === "km");
    return { ...sortImport(runs, logged), skipped, found: runs.length };
    // `logged` is what was there when the file was read; it must not shift mid-review
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, units]);
  const chosen = sorted ? [...sorted.fresh, ...sorted.check.filter((c) => keep.has(c.run)).map((c) => c.run)] : [];

  async function pick(e) {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setStep("reading"); setError(null); setProgress(null); setUnits(null); setKeep(new Set()); setAll(false);
    try {
      const r = await readFiles(files, (n, of) => setProgress(of > 1 ? `${n} of ${of}` : null));
      if (!r.runs.length && !r.garminCsv.length) {
        setError(r.unreadable.length ? `Couldn't read ${r.unreadable.slice(0, 3).join(", ")}. Use a zip, CSV, FIT, TCX or GPX file from the steps above.` : r.skipped ? "No runs in that file. It only has other activities." : "No runs found in that file.");
        setStep("pick"); return;
      }
      setRead(r); setStep("review");
    } catch (err) { setError(err.message || "Couldn't read that file."); setStep("pick"); }
  }
  async function save() {
    setStep("saving"); setError(null);
    const id = crypto.randomUUID();
    try {
      await importRuns(user.id, chosen, id);
      setResult({ id, count: chosen.length }); setStep("done"); onChanged();
    } catch (err) {
      // Part may have gone in; put things back so trying again is clean.
      await undoImport(user.id, id).catch(() => {});
      setError(`Nothing was imported. ${err.message}`); setStep("review");
    }
  }
  async function undo() {
    setStep("saving");
    try { await undoImport(user.id, result.id); setResult({ ...result, undone: true }); onChanged(); } catch (err) { setError(err.message); }
    setStep("done");
  }

  const picker = (label) => (
    <label style={{ ...hero, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", position: "relative" }}>
      {label}
      {/* No file-type filter: phones grey out FIT files if there is one. */}
      <input type="file" multiple onChange={pick} aria-label="Choose files" style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", fontSize: 16 }} />
    </label>
  );
  const row = { minHeight: 48, padding: "6px 0", display: "flex", alignItems: "center", gap: 10, borderBottom: `1px solid ${T.surface2}`, fontSize: 14 };
  const foot = (children) => <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}><ErrorNote>{error}</ErrorNote>{children}</div>;
  const scroll = { flex: 1, minHeight: 0, overflowY: "auto", padding: "14px 16px 20px" };

  if (step === "reading" || step === "saving") {
    return (
      <>
        <Header title="IMPORT RUNS" />
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><InlineLoading label={step === "saving" ? "Saving…" : `Reading your runs${progress ? `, ${progress}` : ""}…`} /></div>
      </>
    );
  }
  if (step === "done") {
    return (
      <>
        <Header title="IMPORT RUNS" />
        <div style={{ ...scroll, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <StatusDot status={result.undone ? "open" : "done"} size={44} />
          <div style={{ marginTop: 14, ...section, fontSize: 24 }}>{result.undone ? "Import undone" : `${plural(result.count, "run")} added`}</div>
          <div style={{ marginTop: 6, maxWidth: 290, fontSize: 14, lineHeight: 1.5, color: T.soft }}>{result.undone ? "Those runs are gone. Everything you'd logged is still here." : "Tap any run to set its type or shoes. Imported miles aren't added to shoes until you do."}</div>
          {!result.undone && <button onClick={undo} style={{ ...quiet, marginTop: 10 }}>Undo import</button>}
        </div>
        {foot(<button onClick={onClose} style={hero}>Done</button>)}
      </>
    );
  }
  if (step === "review") {
    const list = sorted ? (all ? sorted.fresh : sorted.fresh.slice(-SHOWN)).slice().reverse() : [];
    return (
      <>
        <Header title="IMPORT RUNS"><button onClick={onClose} style={quiet}>Cancel</button></Header>
        <div style={{ ...scroll, display: "flex", flexDirection: "column", gap: 20 }}>
          {asksUnits && (
            <section>
              <h2 style={{ ...section, marginBottom: 4 }}>What units does your Garmin use?</h2>
              <div style={{ marginBottom: 8, fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>Garmin's file doesn't say. Check a run you remember in the list below.</div>
              <Choices label="Garmin units" options={[{ key: "mi", label: "Miles" }, { key: "km", label: "Kilometers" }]} value={units} onChange={(u) => { setUnits(u); setKeep(new Set()); }} />
            </section>
          )}
          {sorted && (
            <>
              <section>
                <div style={row}><StatusDot status="done" /><span style={{ flex: 1 }}>New</span><b>{plural(sorted.fresh.length, "run")}</b></div>
                <div style={row}><StatusDot status="open" /><span style={{ flex: 1 }}>Already logged, will be skipped</span><b>{plural(sorted.already.length, "run")}</b></div>
                {sorted.check.length > 0 && <div style={row}><StatusDot status="missed" /><span style={{ flex: 1 }}>Might be logged already</span><b>{plural(sorted.check.length, "run")}</b></div>}
                {(sorted.skipped > 0 || read.unreadable.length > 0) && <div style={{ marginTop: 8, fontSize: 13, color: T.soft }}>{[sorted.skipped > 0 && `${plural(sorted.skipped, "other activity", "other activities")} left out`, read.unreadable.length > 0 && `${plural(read.unreadable.length, "file")} couldn't be read`].filter(Boolean).join(", ")}.</div>}
              </section>
              {sorted.check.length > 0 && (
                <section>
                  <h2 style={{ ...section, marginBottom: 4 }}>Are these the same run?</h2>
                  <div style={{ marginBottom: 6, fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>Same day as one you logged, and only partly alike. They're skipped unless you add them.</div>
                  {sorted.check.map((c) => {
                    const on = keep.has(c.run);
                    return (
                      <div key={`${c.run.source}${c.run.source_id}`} style={{ ...row, padding: "10px 0" }}>
                        <span style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}><b style={{ fontWeight: 600 }}>{when(c.run.date)}</b><br />In the file: {line(c.run)}<br /><span style={{ color: T.soft }}>You logged: {line(c.logged)}</span></span>
                        <button aria-pressed={on} onClick={() => setKeep((k) => { const n = new Set(k); if (on) n.delete(c.run); else n.add(c.run); return n; })} style={{ ...outline, flexShrink: 0, ...(on ? { border: "none", background: T.accent, color: T.bg } : null) }}>{on ? "Adding" : "Add it"}</button>
                      </div>
                    );
                  })}
                </section>
              )}
              {list.length > 0 && (
                <section>
                  <h2 style={{ ...section, marginBottom: 2 }}>New runs</h2>
                  {list.map((r) => (
                    <div key={`${r.source}${r.source_id}`} style={row}>
                      <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600 }}>{exactMiles(r.distance_mi)} mi</b><span style={{ display: "block", fontSize: 13, color: T.soft }}>{when(r.date)}</span></span>
                      <span style={{ textAlign: "right" }}>{formatPace(r.duration_sec / r.distance_mi)} /mi<span style={{ display: "block", fontSize: 13, color: T.soft }}>{time(r.duration_sec)}{r.avg_hr ? ` · ${r.avg_hr} bpm` : ""}</span></span>
                    </div>
                  ))}
                  {!all && sorted.fresh.length > SHOWN && <button onClick={() => setAll(true)} style={{ ...outline, width: "100%", marginTop: 10 }}>Show all {sorted.fresh.length.toLocaleString()}</button>}
                </section>
              )}
            </>
          )}
        </div>
        {foot(chosen.length || !sorted
          ? <button onClick={save} disabled={!chosen.length} style={{ ...hero, opacity: chosen.length ? 1 : 0.5 }}>{sorted ? `Import ${plural(chosen.length, "run")}` : "Choose units first"}</button>
          : <><div style={{ textAlign: "center", fontSize: 14, color: T.label }}>You already have all of these.</div><button onClick={onClose} style={hero}>Done</button></>)}
      </>
    );
  }
  return (
    <>
      <Header title="IMPORT RUNS"><button onClick={onClose} style={quiet}>Cancel</button></Header>
      <div style={scroll}>
        <div style={{ marginBottom: 14, fontSize: 14, lineHeight: 1.5, color: T.soft }}>Bring in runs from another app with a file it gives you. Runs you've already logged here are found and skipped.</div>
        <div style={{ border: `1px solid ${T.line}`, borderRadius: 12, overflow: "hidden", background: T.surface }}>
          {HOW.map((h, i) => {
            const on = open === i;
            return (
              <div key={h.name} style={{ borderTop: i ? `1px solid ${T.line}` : "none" }}>
                <button aria-expanded={on} onClick={() => setOpen(on ? null : i)} style={{ width: "100%", minHeight: 52, padding: "0 14px", display: "flex", alignItems: "center", border: "none", background: "none", color: T.text, fontFamily: "inherit", fontSize: 15, fontWeight: 600, textAlign: "left" }}><span style={{ flex: 1 }}>From {h.name}</span>{on ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}</button>
                {on && <ol style={{ margin: 0, padding: "0 16px 14px 34px", fontSize: 14, lineHeight: 1.5, color: T.label }}>{h.steps.map((s) => <li key={s} style={{ marginBottom: 6 }}>{s}</li>)}</ol>}
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 14, fontSize: 13, lineHeight: 1.5, color: T.soft }}>Single FIT, TCX or GPX files from any watch work too, and you can pick several at once. Files are read on your phone. Only the run details are saved, never your route.</div>
      </div>
      {foot(picker("Choose files"))}
    </>
  );
}

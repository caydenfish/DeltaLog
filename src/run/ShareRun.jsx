import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import ExportSheet from "../ExportSheet";
import { InlineLoading } from "../LoadingSpinner";
import { useBackLayer } from "../lib/backNav";
import { dayLabel } from "../program/plan";
import { ErrorNote, T } from "../program/ui";
import PhotoPick from "./PhotoPick";
import { deleteRunPhotos, loadRunPhoto, saveRunPhoto } from "./photo";
import { programFor, programStory, runStory } from "./story";
import { layoutsFor, photoBox } from "./storyLayouts";

const INCLUDE = [
  { key: "date", pref: "showDate", label: "Date" },
  { key: "time", pref: "showTime", label: "Time" },
  { key: "pace", pref: "showPace", label: "Pace" },
  { key: "hr", pref: "showHr", label: "Heart rate" },
  { key: "best", pref: "showBest", label: "Highlight" },
  { key: "shoes", pref: "showShoes", label: "Shoes" },
  { key: "program", pref: "showProgram", label: "Plan week" },
  { key: "goal", pref: "showGoal", label: "Goal time" },
];
const DEFAULTS = { showDate: true, showTime: true, showPace: true, showHr: true, showBest: true, showShoes: true, showProgram: true, showGoal: false };

// "Save as image" for a run, its program, or both on one image. Opened
// from a run it shows the plan as it stood that day; opened from a program
// (`programId`) it's as of today, with your latest run.
export default function ShareRun({ user, data, run: opened, programId, onClose }) {
  useBackLayer(1, onClose, 45);
  const { me, programs, today } = data;
  const run = opened || [...me.runs].sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
  const program = programId ? programs.find((p) => p.id === programId) : programFor(run, programs);
  const [photo, setPhoto] = useState(undefined); // undefined = still looking
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const id = run?.id;

  useEffect(() => {
    if (!id) { setPhoto(null); return; }
    let left = false;
    loadRunPhoto(user.id, id).then((url) => { if (!left) setPhoto(url); }).catch(() => { if (!left) { setPhoto(null); setError("Couldn't check for this run's photo. You can still add one."); } });
    return () => { left = true; };
  }, [user.id, id]);

  const r = useMemo(() => run && runStory(run, data), [run, data]);
  const p = useMemo(() => program && programStory(program, programId ? today : run.date), [program, programId, today, run]);
  const layouts = useMemo(() => layoutsFor(r, p), [r, p]);
  const groups = [p && { key: "program", label: "Program" }, r && { key: "run", label: "Run" }].filter(Boolean);
  const has = { date: true, time: r, pace: r, hr: r?.hr, best: r?.best, shoes: r?.shoe, program: p && r, goal: p?.goal };

  async function add(blob) {
    setBusy(true); setError(null);
    try {
      if (id) await saveRunPhoto(user.id, id, blob);
      setPhoto(URL.createObjectURL(blob));
    } catch { setError("The photo didn't upload. Check your connection and try again."); }
    setBusy(false);
  }
  async function remove() {
    setBusy(true); setError(null);
    try { if (id) await deleteRunPhotos(user.id, [id]); setPhoto(null); } catch { setError("The photo couldn't be removed. Try again."); }
    setBusy(false);
  }

  if (photo === undefined) return createPortal(<div style={{ position: "fixed", inset: 0, zIndex: 2100, background: "rgba(10,11,13,0.85)", display: "flex", alignItems: "center", justifyContent: "center" }}><InlineLoading /></div>, document.body);
  return (
    <ExportSheet
      zIndex={2100}
      onClose={onClose}
      prefKey="runImagePrefs"
      layouts={layouts}
      groups={groups.length > 1 ? groups : null}
      startGroup={groups[0].key}
      startLayout={photo ? layouts.find((l) => l.photo)?.key : null}
      include={INCLUDE.filter((t) => has[t.key])}
      defaults={DEFAULTS}
      build={() => ({ r, p })}
      titleFor={(l) => (l.group === "program" ? p.name : r.title)}
      dateLabel={programId ? today : run.date}
      photoUrl={photo}
      photoBoxFor={photoBox}
      lockedNote="Add a photo to use the faded ones."
      photoBar={(
        <div style={{ marginBottom: 14 }}>
          <PhotoPick url={photo} busy={busy} onPick={add} onRemove={remove} onError={setError} />
          <div style={{ marginTop: 5, fontSize: 11.5, lineHeight: 1.4, color: T.soft }}>{programId && run ? `Kept with your ${dayLabel(run.date)} run. ` : ""}Only you can see it until you share the image.</div>
          {error && <div style={{ marginTop: 6 }}><ErrorNote>{error}</ErrorNote></div>}
        </div>
      )}
    />
  );
}

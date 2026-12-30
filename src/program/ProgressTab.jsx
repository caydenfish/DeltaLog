import { useMemo, useState } from "react";
import { colorFor } from "../lib/social";
import MilesChart from "../run/MilesChart";
import { buildExport, exportToCsv, headsUp, exactMiles, progressFor } from "./plan";
import RaceGoal from "./RaceGoal";
import { VERDICTS, effortsFor, judgeGoal, projection, raceMilesFor, timeText } from "./raceTime";
import { T, ErrorNote, Overlay, outline, section } from "./ui";

const fitnessText = (n) => (n == null ? "Not yet" : Math.abs(n) < 2 ? "Steady" : `${n > 0 ? "Up" : "Down"} ${Math.abs(n)}%`);

async function saveFile(name, text, type) {
  const file = new File([text], name, { type });
  // Phones get the share sheet (save to Drive, send); computers download.
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

export default function ProgressTab({ user, program, today, shoes, races, reload, tracks, daysOut }) {
  const [choosing, setChoosing] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [exportError, setExportError] = useState(null);
  const people = useMemo(() => program.people.map((p, i) => ({
    ...p, color: i ? colorFor(p.id) : T.accent, stats: progressFor(p, today), flags: headsUp(p, today),
  })), [program, today]);
  const cols = `minmax(${people.length > 2 ? "110px" : "0"}, 1.5fr) repeat(${people.length}, minmax(${people.length > 2 ? "76px" : "0"}, 1fr))`;
  const hasRuns = tracks.run && people.some((p) => p.runs.length > 0);
  const racing = tracks.run && program.goal_date >= today;
  const times = racing ? people.map((p, i) => ({ who: p, goal: p.goal?.goal_sec, p: projection(effortsFor(p, i ? [] : races), raceMilesFor(p), today, program.goal_date) })) : [];
  const flags = people.flatMap((p) => p.flags.map((f) => ({ ...f, who: p })));

  const rows = [
    ["Sessions done", "last 4 weeks", (s) => (s.donePct == null ? "–" : `${s.donePct}%`)],
    ...(tracks.run ? [
      ["Longest run", "last 8 weeks", (s) => (s.longest ? `${exactMiles(s.longest)} mi` : "–")],
      ["Easy run fitness", "speed per heartbeat", (s) => fitnessText(s.fitness)],
    ] : []),
  ];

  async function save(kind) {
    setExportError(null);
    try {
      const out = buildExport(program.people.map((p, i) => (i ? p : { ...p, name: "Me" })), today, shoes);
      if (kind === "csv") await saveFile(`deltalog-week-${today}.csv`, "\uFEFF" + exportToCsv(out), "text/csv");
      else await saveFile(`deltalog-week-${today}.json`, JSON.stringify(out, null, 2), "application/json");
      setChoosing(false);
    } catch { setExportError("Couldn't make the file. Try again."); }
  }

  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px 16px 20px", display: "flex", flexDirection: "column", gap: 20 }}>
      <section style={{ flexShrink: 0, overflowX: "auto" }}>
        <div style={{ minHeight: 32, display: "grid", gridTemplateColumns: cols, alignItems: "center", borderBottom: `1px solid ${T.line}`, fontSize: 14 }}>
          <span style={{ color: T.soft }}>{daysOut > 0 ? `${daysOut} days out` : ""}</span>
          {people.map((p) => <span key={p.id} style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}><Dot color={p.color} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span></span>)}
        </div>
        {rows.map(([label, sub, get]) => (
          <div key={label} style={{ minHeight: 48, display: "grid", gridTemplateColumns: cols, alignItems: "center", borderBottom: `1px solid ${T.surface2}`, fontSize: 14 }}>
            <span style={{ color: T.label }}>{label}<span style={{ display: "block", fontSize: 12, color: T.soft }}>{sub}</span></span>
            {people.map((p) => <b key={p.id} style={{ fontWeight: 600 }}>{get(p.stats)}</b>)}
          </div>
        ))}
        {hasRuns && people.some((p) => p.stats.fitness == null) && <div style={{ marginTop: 6, fontSize: 12.5, lineHeight: 1.4, color: T.soft }}>Easy run fitness needs 3 easy pavement runs with heart rate in each of the last two 4-week blocks.</div>}
      </section>

      {racing && (
        <section>
          <h2 style={{ ...section, marginBottom: 2 }}>Race time</h2>
          {times.map(({ who, goal, p }, i) => (
            <div key={who.id} style={{ minHeight: 52, padding: "6px 0", display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", columnGap: 18, alignItems: "center", borderBottom: `1px solid ${T.surface2}`, fontSize: 14 }}>
              <span style={{ minWidth: 0 }}><Dot color={who.color} inline /> {who.name}<span style={{ display: "block", fontSize: 12.5, color: T.soft }}>{p && goal ? VERDICTS[judgeGoal(p, goal).key].label : p ? "No goal yet" : i ? "No test or race yet" : "Needs a zone test or a race"}</span></span>
              <Time label="projected" sec={p?.day} />
              <Time label="goal" sec={goal} />
            </div>
          ))}
          <button onClick={() => setGoalOpen(true)} style={{ ...outline, width: "100%", marginTop: 10 }}>{people[0].goal?.goal_sec ? "My race time" : "Set my goal time"}</button>
        </section>
      )}

      {hasRuns && (
        <section>
          <h2 style={{ ...section, marginBottom: 8 }}>Weekly miles</h2>
          <MilesChart today={today} people={people.map((p) => ({ id: p.id, color: p.color, weekMiles: p.stats.weekMiles }))} />
        </section>
      )}

      {flags.length > 0 && (
        <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h2 style={section}>Heads up</h2>
          {flags.map((f, i) => (
            <div key={i} style={{ padding: "10px 12px", border: `1px solid ${T.line}`, borderRadius: 8, background: T.surface }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}><Dot color={f.who.color} inline /> {f.who.name}: {f.title}</div>
              <div style={{ marginTop: 1, fontSize: 13, lineHeight: 1.4, color: T.label }}>{f.detail}</div>
              <div style={{ marginTop: 2, fontSize: 12, lineHeight: 1.4, color: T.soft }}>{f.basis}</div>
            </div>
          ))}
        </section>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {choosing ? (
          <>
            <div style={{ fontSize: 13, lineHeight: 1.4, color: T.soft }}>The last 7 days{people.length > 1 ? " for everyone in this program" : ""}: plan, runs, lifts and heads-ups.</div>
            <div style={{ display: "flex", gap: 8 }}><button onClick={() => save("csv")} style={{ ...outline, flex: 1 }}>CSV</button><button onClick={() => save("json")} style={{ ...outline, flex: 1 }}>JSON</button></div>
          </>
        ) : <button onClick={() => setChoosing(true)} style={{ ...outline, height: 48 }}>Export this week</button>}
        <ErrorNote>{exportError}</ErrorNote>
      </section>
      {goalOpen && <Overlay><RaceGoal user={user} program={program} me={program.people[0]} races={races} today={today} onClose={() => setGoalOpen(false)} onSaved={() => { setGoalOpen(false); reload(); }} /></Overlay>}
    </div>
  );
}

const Time = ({ label, sec }) => <span style={{ minWidth: 52, textAlign: "right" }}><b style={{ display: "block", fontWeight: 600 }}>{sec ? timeText(sec) : "–"}</b><span style={{ fontSize: 12, color: T.soft }}>{label}</span></span>;
const Dot = ({ color, inline }) => <span style={{ flexShrink: 0, display: inline ? "inline-block" : "block", width: 8, height: 8, marginRight: inline ? 2 : 0, borderRadius: 4, background: color }} />;

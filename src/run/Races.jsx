import { useState } from "react";
import { Trend } from "../program/RaceGoal";
import { dayLabel, exactMiles, formatPace } from "../program/plan";
import { DISTANCES, allRaces, bests } from "../program/raceReport";
import { effortsFor, project, raceMilesFor, timeText } from "../program/raceTime";
import { clockText } from "./TimeFields";
import { T, Choices, Header, display, hero, quiet, section } from "../program/ui";

// Every race: bests by distance, whether you're getting faster, and a
// report behind each one.
export default function Races({ data, onOpen, onLog, onClose }) {
  const { me, races: added, programs } = data;
  const list = allRaces(me, added), top = bests(list);
  const [as, setAs] = useState(() => DISTANCES.find((d) => d.key === (programs[0] && raceMilesFor(programs[0].people[0])))?.key || 13.1);
  const efforts = effortsFor(me, added).filter((e) => e.label !== "Zone test").map((e) => ({ ...e, projected: project(e.miles, e.sec, as) })).slice(-12);
  return (
    <>
      <Header title="RACES"><button onClick={onClose} style={quiet}>Done</button></Header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "14px 16px 24px", display: "flex", flexDirection: "column", gap: 22 }}>
        {list.length === 0 && <div style={{ fontSize: 14.5, lineHeight: 1.5, color: T.label }}>No races yet. Log a run with the type Race and you get a report: how it compares with your fitness, how you paced it, and what your training did for it.</div>}
        {top.length > 0 && (
          <section>
            <h2 style={{ ...section, marginBottom: 6 }}>Your bests</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
              {top.map((d) => <div key={d.key}><div style={{ fontFamily: display, fontSize: 24, fontWeight: 700, color: T.accent }}>{clockText(d.best.sec)}</div><div style={{ fontSize: 13, color: T.soft }}>{d.label}, {dayLabel(d.best.date, { month: "short", year: "numeric" })}</div></div>)}
            </div>
          </section>
        )}
        {efforts.length > 1 && (
          <section>
            <h2 style={{ ...section, marginBottom: 6 }}>Are you getting faster?</h2>
            <Choices label="Compare as" options={DISTANCES} value={as} onChange={setAs} />
            <Trend efforts={efforts} note={`Each race turned into its ${DISTANCES.find((d) => d.key === as).label} time, so different distances compare. Lower is faster.`} />
          </section>
        )}
        {list.length > 0 && (
          <section>
            <h2 style={section}>All races</h2>
            {list.map((r) => {
              const inner = <><span style={{ minWidth: 0, overflowWrap: "anywhere" }}><b style={{ fontWeight: 600 }}>{r.name}</b><span style={{ display: "block", fontSize: 12.5, color: T.soft }}>{dayLabel(r.date, { month: "short", day: "numeric", year: "numeric" })}, {exactMiles(r.miles)} mi{r.run ? "" : ", added to shoes"}</span></span><span style={{ textAlign: "right", whiteSpace: "nowrap" }}><b style={{ fontWeight: 600 }}>{clockText(r.sec)}</b><span style={{ display: "block", fontSize: 12.5, color: T.soft }}>{formatPace(r.sec / r.miles)} /mi</span></span></>;
              const row = { width: "100%", minHeight: 54, padding: "6px 0", display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 10, alignItems: "center", border: "none", borderBottom: `1px solid ${T.surface2}`, background: "none", color: T.text, fontFamily: "inherit", fontSize: 14.5, textAlign: "left" };
              return r.run ? <button key={r.id} onClick={() => onOpen(r.run)} style={row}>{inner}</button> : <div key={r.id} style={row}>{inner}</div>;
            })}
          </section>
        )}
      </div>
      <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}` }}><button onClick={onLog} style={hero}>Log a race</button></div>
    </>
  );
}

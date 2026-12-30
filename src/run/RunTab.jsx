import { useState } from "react";
import { InlineLoading } from "../LoadingSpinner";
import { IconChevronRight } from "../Icons";
import { DAYS, dayLabel, dowOf, easyLimit, defaultShoe, exactMiles, formatPace, progressFor, runLabel, surfaceLabel, todaysSessions, zoneOf } from "../program/plan";
import { T, ErrorNote, Header, hero, outline, section } from "../program/ui";
import { KeypadForm } from "./Keypad";
import MilesChart from "./MilesChart";
import Shoes from "./Shoes";

const PAGE = 8;

// Everything about running, whether or not it's part of a program.
export default function RunTab({ user, training, onLogRun, onOpenZones }) {
  const { data, error, reload } = training;
  const [shown, setShown] = useState(PAGE);

  if (!data) {
    return (
      <>
        <Header title="RUN" />
        {error
          ? <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}><ErrorNote>{error}</ErrorNote><button onClick={reload} style={outline}>Try again</button></div>
          : <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><InlineLoading /></div>}
      </>
    );
  }
  const { me, today, shoes, programs } = data;
  const zones = me.settings.hr_zones;
  const runs = [...me.runs].sort((a, b) => b.date.localeCompare(a.date) || (b.started_at || b.created_at || "").localeCompare(a.started_at || a.created_at || ""));
  const planned = todaysSessions(programs, today).find((s) => s.kind === "run" && !s.done);
  const plannedShoe = planned && defaultShoe(shoes, planned.run_type);
  const limit = easyLimit(me.settings);

  return (
    <>
      <Header title="RUN" />
      <KeypadForm style={{ padding: "16px 16px 24px", display: "flex", flexDirection: "column", gap: 22 }}>
        <ErrorNote>{error}</ErrorNote>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button onClick={() => onLogRun({ date: today, session: planned || null, run: null })} style={hero}>Log run</button>
          {planned && <div style={{ textAlign: "center", fontSize: 13.5, color: T.soft }}>Planned today: <b style={{ color: T.text }}>{planned.label}</b>{plannedShoe && <> in {plannedShoe.name}</>}</div>}
        </div>
        {runs.length > 0 && (
          <section>
            <h2 style={{ ...section, marginBottom: 8 }}>Weekly miles</h2>
            <MilesChart today={today} people={[{ id: me.id, color: T.accent, weekMiles: progressFor(me, today).weekMiles }]} />
          </section>
        )}
        <section>
          <h2 style={section}>Recent runs</h2>
          {runs.length === 0 && <div style={{ marginTop: 4, fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>None yet. Log any run here. If it's in your program, it ticks off there too.</div>}
          {runs.slice(0, shown).map((r) => {
            const z = zoneOf(r.avg_hr, zones);
            return (
              <button key={r.id} onClick={() => onLogRun({ date: r.date, session: null, run: r })} style={{ width: "100%", minHeight: 56, padding: "6px 0", display: "flex", alignItems: "center", gap: 10, border: "none", borderBottom: `1px solid ${T.surface2}`, background: "none", color: T.text, fontFamily: "inherit", textAlign: "left" }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{exactMiles(r.distance_mi)} mi {runLabel(r.run_type).toLowerCase()}</span>
                  <span style={{ display: "block", fontSize: 13, color: T.soft }}>{DAYS[dowOf(r.date) - 1]}, {dayLabel(r.date, r.date.slice(0, 4) === today.slice(0, 4) ? undefined : { month: "short", day: "numeric", year: "numeric" })}{r.surface !== "pavement" && ` · ${surfaceLabel(r.surface)}`}</span>
                </span>
                <span style={{ textAlign: "right" }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{formatPace(r.duration_sec / r.distance_mi)} /mi</span>
                  <span style={{ display: "block", fontSize: 13, color: T.soft }}>{r.avg_hr ? `${r.avg_hr} bpm${z ? ` · Z${z}` : ""}` : "\u00A0"}</span>
                </span>
              </button>
            );
          })}
          {runs.length > shown && <button onClick={() => setShown((n) => n + 20)} style={{ ...outline, width: "100%", marginTop: 10 }}>Show more</button>}
        </section>
        <Shoes user={user} shoes={shoes} reload={reload} />
        <section>
          <h2 style={section}>Heart rate zones</h2>
          <button onClick={() => onOpenZones()} style={{ width: "100%", minHeight: 52, marginTop: 6, padding: "8px 14px", display: "flex", alignItems: "center", gap: 10, border: `1px solid ${T.line}`, borderRadius: 12, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 14, textAlign: "left" }}>
            <span style={{ flex: 1 }}>{zones.length ? `${zones.length} zones, easy up to ${limit} bpm` : "Add your zones"}</span>
            <IconChevronRight size={16} style={{ color: T.soft }} />
          </button>
        </section>
      </KeypadForm>
    </>
  );
}

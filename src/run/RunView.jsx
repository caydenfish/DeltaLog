import { useMemo } from "react";
import { useBackLayer } from "../lib/backNav";
import { getPrefs } from "../lib/prefs";
import { formatClockTime } from "../lib/time";
import { dayLabel, exactMiles, formatPace, heartTarget, isLeadIn, mondayOf, runLabel, runVsLift, sessionDetail, sessionLabel, settingsOn, weekNumber } from "../program/plan";
import { T, Header, condensed, display, quiet } from "../program/ui";
import { Notes, RunNav, RunPhoto, ShareBar } from "./RunParts";
import { newestFirst } from "./RunTab";
import { planFor, runStory } from "./story";

const card = { flexShrink: 0, padding: "10px 12px", border: `1px solid ${T.line}`, borderRadius: 12, background: T.surface };
const Row = ({ label, children }) => <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "3px 0", fontSize: 14, lineHeight: 1.4 }}><span style={{ flexShrink: 0, color: T.soft }}>{label}</span><span style={{ minWidth: 0, textAlign: "right", overflowWrap: "anywhere" }}>{children}</span></div>;
const clock = (sec) => formatPace(Math.abs(sec)); // m:ss
const by = (n, unit, more, less) => (n === 0 ? "Same" : `${unit(Math.abs(n))} ${n > 0 ? more : less}`);

// A saved run, to read. Edit opens the form.
export default function RunView({ user, run, data, onOpen, onEdit, onShare, onClose }) {
  useBackLayer(1, onClose, 30);
  const { me, programs, today } = data;
  const r = useMemo(() => runStory(run, data), [run, data]);
  const plan = useMemo(() => planFor(run, programs, today), [run, programs, today]);
  const zones = settingsOn(me, run.date);
  const started = run.started_at && formatClockTime(run.started_at, getPrefs().timeFormat);
  const list = newestFirst(me.runs);
  const last = list.slice(list.findIndex((x) => x.id === run.id) + 1).find((x) => x.run_type === run.run_type);
  const vsLift = runVsLift(run, me.lifts);
  const kind = run.run_type === "other" ? "run" : `${runLabel(run.run_type).toLowerCase()} run`;

  return (
    <>
      <Header title="RUN"><button onClick={() => onEdit(run, plan?.session || null)} style={{ ...quiet, color: T.accent }}>Edit</button><button onClick={onClose} style={quiet}>Close</button></Header>
      <div key={run.id} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
        <RunNav run={run} runs={me.runs} onOpen={onOpen} />
        <div style={{ flexShrink: 0 }}>
          <div style={{ fontFamily: display, fontSize: 28, lineHeight: 1.05, fontWeight: 700, overflowWrap: "anywhere" }}>{r.title}</div>
          <div style={{ marginTop: 3, fontSize: 13, color: T.soft }}>{[dayLabel(run.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" }), started, r.surface].filter(Boolean).join(" · ")}</div>
          {r.best && <div style={{ marginTop: 6, fontSize: 14.5, fontWeight: 600, color: T.greenText }}>{r.best}</div>}
        </div>

        <div style={{ ...card, padding: "12px 4px" }}>
          <div style={{ display: "flex" }}>
            {[[r.miles, "mi"], [r.time, "time"], [r.pace, "per mile"], r.hr && [r.hr, "avg bpm"]].filter(Boolean).map(([value, label]) => (
              <div key={label} style={{ flex: 1, minWidth: 0, textAlign: "center" }}><div style={{ fontFamily: condensed, fontSize: 24, lineHeight: 1.1, fontWeight: 700, color: label === "mi" ? T.accent : T.text }}>{value}</div><div style={{ marginTop: 2, fontSize: 12, color: T.soft }}>{label}</div></div>
            ))}
          </div>
          {r.zone && r.zones > 1 && (
            <div role="img" aria-label={`Zone ${r.zone} of ${r.zones}`} style={{ display: "flex", gap: 3, margin: "12px 10px 0" }}>
              {Array.from({ length: r.zones }, (_, i) => <div key={i} style={{ flex: 1, textAlign: "center", fontSize: 12, fontWeight: i + 1 === r.zone ? 700 : 400, color: i + 1 === r.zone ? T.text : T.soft }}><div style={{ height: 6, marginBottom: 3, background: i + 1 === r.zone ? T.accent : T.surface2 }} />Z{i + 1}</div>)}
            </div>
          )}
        </div>

        {plan && <Planned run={run} plan={plan} zones={zones} />}

        {last && (
          <div style={card}>
            <Row label={<b style={{ fontWeight: 600, color: T.text }}>vs your last {kind}</b>}><span style={{ color: T.soft }}>{dayLabel(last.date)}</span></Row>
            <Row label="Distance">{by(Math.round((run.distance_mi - last.distance_mi) * 100) / 100, (n) => `${exactMiles(n)} mi`, "longer", "shorter")}</Row>
            <Row label="Pace">{by(Math.round(run.duration_sec / run.distance_mi) - Math.round(last.duration_sec / last.distance_mi), (n) => `${clock(n)} /mi`, "slower", "faster")}</Row>
            {run.avg_hr && last.avg_hr ? <Row label="Heart rate">{by(run.avg_hr - last.avg_hr, (n) => `${n} bpm`, "higher", "lower")}</Row> : null}
          </div>
        )}

        {(r.shoe || vsLift) && (
          <div style={card}>
            {r.shoe && <Row label="Shoes">{r.shoe.name}<span style={{ color: T.soft }}>, {exactMiles(r.shoe.miles)} mi{run.date === today ? "" : " by then"}</span></Row>}
            {vsLift && <Row label="Lifting">{vsLift.text}</Row>}
          </div>
        )}
        <Notes>{run.notes}</Notes>
        <RunPhoto user={user} run={run} />
      </div>
      <ShareBar onShare={onShare} />
    </>
  );
}

// What the plan asked for, and whether the effort matched it.
function Planned({ run, plan: { program, session }, zones }) {
  const { weeks } = program.people[0], monday = mondayOf(run.date);
  const week = weekNumber(weeks, monday, program.goal_date);
  const where = week ? `Week ${week.n} of ${week.of}` : isLeadIn(weeks.find((w) => w.starts_on === monday)) ? "Lead-in" : "";
  const asked = { ...session, run: null }, detail = sessionDetail(asked, zones), limit = heartTarget(asked, zones)?.limit;
  const over = limit && run.avg_hr > limit, easy = session.zone && session.zone <= (zones.easy_zone || 2);
  return (
    <div style={card}>
      <Row label={<b style={{ fontWeight: 600, color: T.text }}>{program.name || "My week"}</b>}><span style={{ color: T.soft }}>{where}</span></Row>
      <Row label="Planned">{sessionLabel(asked)}{session.date !== run.date && <span style={{ color: T.soft }}>, {dayLabel(session.date, { weekday: "short" })}</span>}</Row>
      {detail && <div style={{ fontSize: 13, lineHeight: 1.4, color: T.soft }}>{detail}</div>}
      {over ? <div style={{ marginTop: 3, fontSize: 13.5, color: T.amber }}>You averaged {run.avg_hr}, over the {limit} you planned</div>
        : limit && run.avg_hr && easy ? <div style={{ marginTop: 3, fontSize: 13.5, color: T.greenText }}>Kept easy, as planned</div> : null}
    </div>
  );
}

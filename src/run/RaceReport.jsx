import { useBackLayer } from "../lib/backNav";
import { dayLabel, exactMiles, formatPace, heartTarget, surfaceLabel, shoeName } from "../program/plan";
import { raceReport } from "../program/raceReport";
import { timeText } from "../program/raceTime";
import { SOURCES } from "../program/sources";
import { Notes, RunNav, RunPhoto, ShareBar } from "./RunParts";
import { clockText } from "./TimeFields";
import { T, Header, display, outline, quiet, section } from "../program/ui";

const TONE = { good: T.greenText, watch: T.amber, plain: T.control };
const LABELS = { flat: "Flat course", hilly: "Hilly course", downhill: "Downhill course", cool: "Cool", warm: "Warm", hot: "Hot", all_out: "All out", held_back: "Held back" };

// What one race says: how it compares and what to change next time.
export default function RaceReport({ user, run, data, onOpen, onEdit, onShare, onClose }) {
  useBackLayer(1, onClose, 30);
  const { me, races, shoes, today } = data;
  const r = raceReport(run, me, races);
  const info = run.race_info || {};
  const shoe = shoes.find((s) => s.id === run.shoe_id);
  const tags = [info.effort, info.course, info.weather].filter(Boolean).map((k) => LABELS[k]);
  const facts = [dayLabel(run.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" }), `${exactMiles(run.distance_mi)} mi`, surfaceLabel(run.surface), shoe && shoeName(shoe)].filter(Boolean).join(" · ");
  const diff = (sec) => clockText(Math.round(Math.abs(sec)));
  const easyLimit = heartTarget({ zone: me.settings.easy_zone || 2 }, me.settings)?.text;

  return (
    <>
      <Header title="RACE REPORT"><button onClick={() => onEdit(run)} style={{ ...quiet, color: T.accent }}>Edit</button><button onClick={onClose} style={quiet}>Close</button></Header>
      <div key={run.id} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 16px 24px", display: "flex", flexDirection: "column", gap: 20 }}>
        <div>
          <RunNav run={run} runs={me.runs} onOpen={onOpen} />
          <div style={{ fontSize: 17, fontWeight: 700, overflowWrap: "anywhere" }}>{run.race_name || "Race"}</div>
          <div style={{ marginTop: 2, fontSize: 13, lineHeight: 1.45, color: T.soft }}>{facts}{tags.length > 0 && <span style={{ display: "block" }}>{tags.join(" · ")}</span>}</div>
          <div style={{ marginTop: 10, display: "flex", alignItems: "baseline", gap: 14 }}>
            <span style={{ fontFamily: display, fontSize: 38, lineHeight: 1.1, fontWeight: 700, color: T.accent }}>{clockText(run.duration_sec)}</span>
            <span style={{ fontSize: 14, color: T.label }}>{formatPace(r.pace)} /mi{run.avg_hr ? ` · ${run.avg_hr} bpm${r.zone ? `, zone ${r.zone}` : ""}` : ""}</span>
          </div>
          {r.record && <Line good={r.record.by > 0}>{r.record.by > 0 ? `Your best ${r.record.label} by ${diff(r.record.by)}` : `${diff(r.record.by)} off your best ${r.record.label}, ${dayLabel(r.record.past.date, { month: "short", year: "numeric" })}`}</Line>}
          {r.goal && <Line good={r.goal.by >= 0}>{r.goal.by >= 0 ? `Beat your ${timeText(r.goal.sec)} goal by ${diff(r.goal.by)}` : `${diff(r.goal.by)} over your ${timeText(r.goal.sec)} goal`}</Line>}
        </div>
        <section>
          <h2 style={{ ...section, marginBottom: 6 }}>What stands out</h2>
          {r.insights.length === 0 && <div style={{ fontSize: 14, lineHeight: 1.5, color: T.label }}>Not much to compare with yet. Add your halfway time and how the course and weather were, and log your training so the weeks before a race can be read too.</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {r.insights.map((x) => (
              <div key={x.title} style={{ paddingLeft: 10, borderLeft: `3px solid ${TONE[x.tone]}` }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{x.title}</div>
                <div style={{ fontSize: 13.5, lineHeight: 1.5, color: T.label }}>{x.text}</div>
                {x.sources.map((k) => <a key={k} href={SOURCES[k].url} target="_blank" rel="noreferrer" style={{ display: "block", marginTop: 3, fontSize: 12.5, color: T.accent }}>{SOURCES[k].cite}</a>)}
              </div>
            ))}
          </div>
        </section>
        {r.worth.length > 0 && (
          <section>
            <h2 style={{ ...section, marginBottom: 6 }}>What it's worth elsewhere</h2>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${r.worth.length}, minmax(0, 1fr))`, gap: 8 }}>
              {r.worth.map((w) => <div key={w.label}><div style={{ fontFamily: display, fontSize: 20, fontWeight: 700 }}>{timeText(w.sec)}</div><div style={{ fontSize: 12.5, color: T.soft }}>{w.label}</div></div>)}
            </div>
            <div style={{ marginTop: 6, fontSize: 12.5, lineHeight: 1.45, color: T.soft }}>If you trained for each one. Typically off by about 4%, and more the further the distance is from this race.</div>
          </section>
        )}
        {r.easyUntil >= today && <div style={{ fontSize: 13.5, lineHeight: 1.5, color: T.label }}><b style={{ color: T.text }}>Keep it easy through {dayLabel(r.easyUntil)}.</b> About a day per mile raced{easyLimit ? `, at ${easyLimit.replace(/^Zone/, "zone")}` : ""}. That's coaching practice, so go by how your legs feel.</div>}
        <button onClick={() => onEdit(run)} style={{ ...outline, width: "100%", flexShrink: 0 }}>{info.half_sec ? "Edit race" : "Add halfway time or details"}</button>
        <Notes>{run.notes}</Notes>
        <RunPhoto user={user} run={run} />
      </div>
      <ShareBar onShare={onShare} />
    </>
  );
}
const Line = ({ good, children }) => <div style={{ marginTop: 6, fontSize: 14.5, fontWeight: 600, color: good ? T.greenText : T.label }}>{children}</div>;

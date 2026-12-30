import { useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { KeypadForm } from "../run/Keypad";
import TimeFields, { clockText, toFields, toSeconds } from "../run/TimeFields";
import { saveGoal } from "./api";
import { dayLabel, daysBetween, exactMiles, formatPace } from "./plan";
import { VERDICTS, chanceText, effortText, effortsFor, judgeGoal, pacePlan, projection, raceMilesFor, rangeText, timeText } from "./raceTime";
import { RACES } from "./writePlan";
import { RACE_SCIENCE } from "./sources";
import Science from "./Science";
import { T, Choices, ErrorNote, Header, display, hero, quiet, section } from "./ui";

const TONE = { track: T.greenText, ambitious: T.accent, far: T.amber };
const pct = (n) => `${(Math.abs(n) * 100).toFixed(1)}%`;

// Goal time against what the training says. Yours only; nobody can set
// someone else's goal.
export default function RaceGoal({ user, program, me, races, today, onClose, onSaved }) {
  const planned = raceMilesFor({ ...me, goal: null });
  const [picked, setPicked] = useState(raceMilesFor(me));
  const raceMiles = planned || picked;
  const [goal, setGoal] = useState(() => toFields(me.goal?.goal_sec));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  useBackLayer(1, onClose, 30);
  const p = projection(effortsFor(me, races), raceMiles, today, program.goal_date);
  const sec = toSeconds(goal);
  const pace = raceMiles ? sec / raceMiles : 0;
  const sane = pace >= 210 && pace <= 1500;
  const verdict = p && sec && sane ? judgeGoal(p, sec) : null;
  const plan = p && pacePlan(p, sane ? sec : 0, raceMiles);
  const longest = Math.max(0, ...me.runs.filter((r) => daysBetween(r.date, today) < 56).map((r) => Number(r.distance_mi)));

  async function save(value) {
    if (!raceMiles) return setError("Pick your race distance first.");
    if (value && !sane) return setError("Check the goal. It works out to an unlikely pace.");
    setSaving(true); setError(null);
    try { await saveGoal(user.id, program.id, raceMiles, value || null); onSaved(); } catch (e) { setError(e.message); setSaving(false); }
  }

  return (
    <>
      <Header title="RACE TIME"><button onClick={onClose} style={quiet}>Close</button></Header>
      <KeypadForm
        onChange={() => setError(null)}
        style={{ padding: "14px 16px 20px", display: "flex", flexDirection: "column", gap: 20 }}
        footer={(
          <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
            <ErrorNote>{error}</ErrorNote>
            <button onClick={() => save(sec)} disabled={saving || !sec} style={{ ...hero, opacity: saving || !sec ? 0.5 : 1 }}>{saving ? "Saving…" : "Save goal"}</button>
          </div>
        )}
      >
        {!planned && <div><Label>Race distance</Label><Choices label="Race distance" options={RACES.map((r) => ({ key: r.miles, label: r.label }))} value={picked} onChange={(v) => { setPicked(v); setError(null); }} /></div>}
        {p ? (
          <section>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Big label="If you raced today" time={timeText(p.now)} range={rangeText(p.nowRange)} />
              <Big label={program.goal_date ? `On ${dayLabel(program.goal_date)}` : "On race day"} time={timeText(p.day)} range={rangeText(p.dayRange)} strong />
            </div>
            <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.45, color: T.soft }}>
              Based on your {effortText(p.basis)}. {p.gain > 0.0005 ? `Race day assumes you do the plan and get about ${pct(p.gain)} faster${p.ownTrend != null ? ", partly from your own trend" : ""}.` : "There's no time left to get faster, or your trend is flat."}
            </div>
            {p.stale && <Note>That was over 8 weeks ago. Do a new zone test for a number you can trust.</Note>}
            {raceMiles > 10 && longest < raceMiles * 0.6 && <Note>Your longest run in the last 8 weeks is {exactMiles(longest)} mi. These times only hold once you've built up the long run.</Note>}
          </section>
        ) : (
          <div style={{ fontSize: 14.5, lineHeight: 1.5, color: T.label }}>{raceMiles ? "To project your time, the app needs one hard effort. Do the 30-minute test in Settings, Heart rate zones, and enter how far you got. Or log a run with the type Race, 5K or longer." : "Pick your distance to see where you stand."}</div>
        )}
        <section>
          <Label>Goal time (hours, minutes, seconds)</Label>
          <TimeFields value={goal} onChange={(f) => { setGoal(f); setError(null); }} />
          {sane && <div style={{ marginTop: 6, fontSize: 13, color: T.soft }}>{formatPace(pace)} a mile</div>}
          {verdict && (
            <div aria-live="polite" style={{ marginTop: 10, padding: 12, border: `1px solid ${T.line}`, borderLeft: `3px solid ${TONE[verdict.key]}`, borderRadius: 8, fontSize: 14, lineHeight: 1.45, color: T.label }}>
              <b style={{ display: "block", fontSize: 16, color: TONE[verdict.key] }}>{VERDICTS[verdict.key].label}</b>
              {VERDICTS[verdict.key].text} The chance is {chanceText(verdict.chance)}. {verdict.needed > 0.001 ? `You'd need to get ${pct(verdict.needed)} faster than today.` : "You could run it today."}
            </div>
          )}
          {me.goal?.goal_sec && <button disabled={saving} onClick={() => save(null)} style={{ ...quiet, padding: 0, fontSize: 14 }}>Remove goal</button>}
        </section>
        {p && p.efforts.length > 0 && (
          <section>
            <h2 style={{ ...section, marginBottom: 4 }}>Your trend</h2>
            {p.efforts.length > 1 && <Trend efforts={p.efforts.slice(-8)} goal={sane ? sec : null} />}
            {p.efforts.slice(-6).reverse().map((e, i) => (
              <div key={`${e.date}${i}`} style={{ minHeight: 44, display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: 10, borderBottom: `1px solid ${T.surface2}`, fontSize: 14 }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{e.label}<span style={{ display: "block", fontSize: 12.5, color: T.soft }}>{dayLabel(e.date)}, {exactMiles(e.miles)} mi in {clockText(e.sec)}</span></span>
                <b style={{ fontWeight: 600 }}>{timeText(e.projected)}</b>
              </div>
            ))}
            {p.efforts.length === 1 && <div style={{ marginTop: 6, fontSize: 13, lineHeight: 1.4, color: T.soft }}>Your next test or race starts the trend.</div>}
          </section>
        )}
        {plan && (
          <section>
            <h2 style={{ ...section, marginBottom: 4 }}>Race day pace</h2>
            <div style={{ fontSize: 14, lineHeight: 1.45, color: T.label }}>Hold <b style={{ color: T.text }}>{formatPace(plan.pace)} a mile</b> the whole way, {plan.useGoal ? "for your goal" : "for your projected time"}. {sec > 0 && sane && !plan.useGoal ? "Your goal pace would likely mean slowing down late. " : ""}Don't bank time early.</div>
            <div style={{ marginTop: 8, display: "grid", gridTemplateColumns: `repeat(${Math.min(4, plan.marks.length)}, minmax(0, 1fr))`, gap: 8 }}>
              {plan.marks.map((m) => <div key={m.label}><div style={{ fontFamily: display, fontSize: 18, fontWeight: 700 }}>{clockText(Math.round(m.sec))}</div><div style={{ fontSize: 12.5, color: T.soft }}>{m.label}</div></div>)}
            </div>
            <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.45, color: T.soft }}>This is for race day only. Training runs still go by your heart rate zones, not your goal.</div>
          </section>
        )}
        <Science title="Where this comes from" items={RACE_SCIENCE} />
      </KeypadForm>
    </>
  );
}

// Projected time at each effort, lower is faster, with the goal as a line.
export function Trend({ efforts, goal, note }) {
  const W = 320, H = 96, pad = 10;
  const ys = [...efforts.map((e) => e.projected), ...(goal ? [goal] : [])], lo = Math.min(...ys), hi = Math.max(...ys);
  const days = Math.max(1, daysBetween(efforts[0].date, efforts[efforts.length - 1].date));
  const x = (e) => pad + (daysBetween(efforts[0].date, e.date) / days) * (W - pad * 2);
  const y = (sec) => (hi === lo ? H / 2 : H - pad - ((sec - lo) / (hi - lo)) * (H - pad * 2));
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Projected times: ${efforts.map((e) => timeText(e.projected)).join(", ")}`} style={{ display: "block", width: "100%" }}>
        {goal && <line x1={pad} x2={W - pad} y1={y(goal)} y2={y(goal)} stroke={T.greenText} strokeDasharray="4 4" />}
        <polyline points={efforts.map((e) => `${x(e)},${y(e.projected)}`).join(" ")} fill="none" stroke={T.accent} strokeWidth="2" />
        {efforts.map((e, i) => <circle key={i} cx={x(e)} cy={y(e.projected)} r="4" fill={T.accent} />)}
      </svg>
      <div style={{ marginBottom: 4, fontSize: 12.5, color: T.soft }}>{note || "Projected race time. Lower is faster."}{goal ? " The dashed line is your goal." : ""}</div>
    </>
  );
}
const Big = ({ label, time, range, strong }) => <div><div style={{ fontSize: 12.5, color: T.soft }}>{label}</div><div style={{ fontFamily: display, fontSize: 32, lineHeight: 1.2, fontWeight: 700, color: strong ? T.accent : T.text }}>{time}</div><div style={{ fontSize: 13, color: T.label }}>{range}</div></div>;
const Note = ({ children }) => <div role="note" style={{ marginTop: 8, paddingLeft: 10, borderLeft: `3px solid ${T.amber}`, fontSize: 13.5, lineHeight: 1.45, color: T.label }}>{children}</div>;
const Label = ({ children }) => <div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>{children}</div>;

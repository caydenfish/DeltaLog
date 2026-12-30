import { useMemo, useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { BTN_RADIUS } from "../lib/buttons";
import { KeypadForm, NumField } from "../run/Keypad";
import { templateMuscles } from "./api";
import { LEG_NOTES, MIX, RACES, betterLegDay, leadIn, makePlan, raceEstimate, raceOf, startingPoint } from "./writePlan";
import { DAYS, addDays, dayLabel, daysBetween, dowOf, focusOf, isLeadIn, isRaceSession, mondayOf, planStart, plannedMiles, sessionDetail, sessionLabel } from "./plan";
import { Curve } from "./BuildUp";
import { LeadDays } from "./LeadIn";
import Science from "./Science";
import { T, TINT, Choices, ErrorNote, Field, Header, hero, input, outline, quiet, section, display } from "./ui";

const LIFTS = ["Push", "Pull", "Legs", "Upper", "Lower", "Full body", "Core"];
const big = { width: 110, height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 };
const isRun = (s) => s.kind === "run" && !s.optional;
const newId = () => Math.random().toString(36).slice(2, 10);
const names = (list) => list.map((s) => s.name).join(" + ");
const clock = (sec) => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : `${m} min`; };

// Asks where you are and what your week looks like, then writes every week
// to the race with the reason for each choice. Your lifts and anything
// optional stay. The result goes to the editor, where it can be changed.
export default function Coach({ data, program, weeks, goalDate, templates, tracks, sharingWith, onCancel, onApply }) {
  const { today, me } = data;
  const begins = planStart(weeks);
  const now = (weeks.find((w) => w.starts_on === begins) || weeks.find((w) => !isLeadIn(w)))?.sessions || [];
  const start = useMemo(() => startingPoint(me.runs, today), [me.runs, today]);
  const plannedRuns = now.filter((s) => isRun(s) && !isRaceSession(s));
  const longNow = plannedRuns.find((s) => s.run_type === "long");
  const [race, setRace] = useState("half");
  const [date, setDate] = useState(goalDate || "");
  const thisMonday = mondayOf(today);
  const [from, setFrom] = useState(dowOf(today) === 1 ? thisMonday : addDays(thisMonday, 7));
  const [weekly, setWeekly] = useState(String(start.weekly || Math.round(plannedMiles(plannedRuns)) || ""));
  const [longest, setLongest] = useState(String(start.longest || longNow?.distance_mi || ""));
  const [years, setYears] = useState("new");
  const [hardNow, setHardNow] = useState(() => Math.min(2, Math.max(Math.round(me.runs.filter((r) => r.date > addDays(today, -28) && ["tempo", "interval"].includes(r.run_type)).length / 4), plannedRuns.filter((s) => ["tempo", "interval"].includes(s.run_type)).length)));
  const [runDays, setRunDays] = useState(() => { const d = [...new Set(plannedRuns.map((s) => s.dow))].sort(); return d.length > 1 ? d : [2, 4, 6]; });
  const [longDay, setLongDay] = useState(longNow?.dow || 6);
  const [keep, setKeep] = useState(() => now.filter((s) => !isRun(s) && !(s.kind === "run" && isRaceSession(s))).map((s) => { const { note, optional, ...rest } = s; return LEG_NOTES.includes(note) ? rest : s; }));
  const [tests, setTests] = useState(true);
  // Days before a plan that hasn't begun. Mid-plan, those weeks are kept.
  const waiting = !program || !begins || begins > thisMonday;
  const [lead, setLead] = useState(true);
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const back = () => (plan ? setPlan(null) : onCancel());
  useBackLayer(1, back, 40);
  const long = runDays.includes(longDay) ? longDay : runDays[runDays.length - 1];
  const zonesAge = me.settings.threshold_hr && me.settings.zones_set_on ? Math.floor(daysBetween(me.settings.zones_set_on, from) / 7) : null;

  function toggleDay(d) { setError(null); setRunDays((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d].sort())); }
  async function pickLift(dow, value) {
    if (value === "keep") return;
    const others = (l) => l.filter((s) => !(s.kind === "lift" && s.dow === dow));
    const t = (templates || []).find((x) => x.id === value);
    if (!value) return setKeep(others);
    const id = newId(), name = t ? t.name : value;
    setKeep((l) => [...others(l), { id, dow, kind: "lift", name, ...(t ? { template_id: t.id } : {}), focus: focusOf(name) }]);
    if (t) { const m = await templateMuscles(t.id).catch(() => []); setKeep((l) => l.map((s) => (s.id === id ? { ...s, focus: focusOf(name, m) } : s))); }
  }
  function build(kept = keep) {
    if (!date) return setError("Add your race date.");
    if (date < addDays(from, 6)) return setError("Pick a race date at least a week after the start.");
    if (daysBetween(from, date) > 7 * 52) return setError("That's over a year away. Pick a closer race to build toward first.");
    if (runDays.length < 2) return setError("Pick at least 2 run days.");
    if (Number(weekly) < Number(longest)) return setError("Your week should be at least as long as your longest run.");
    setError(null);
    const made = makePlan({
      race, goalDate: date, from, runDays, longDay: long, keep: kept, weekly: Number(weekly) || 0, longest: Number(longest) || 0, pace: start.pace || undefined,
      years, hardNow, testDue: !tests ? null : zonesAge == null ? 0 : Math.max(0, 8 - zonesAge), easyZone: me.settings.easy_zone || 2, seed: `c${newId()}-`,
    });
    setPlan({ ...made, lead: waiting && lead && from > today ? leadIn({ today, start: from, first: made.weeks[0].sessions, weekly: Number(weekly) || 0, longest: Number(longest) || 0, runs: me.runs, easyZone: me.settings.easy_zone || 2 }) : [] });
  }

  const footer = (label, onClick) => (
    <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
      <ErrorNote>{error}</ErrorNote>
      <button onClick={onClick} style={hero}>{label}</button>
    </div>
  );

  if (plan) {
    const { summary, reasons, warnings } = plan;
    const move = tracks.lift !== false && betterLegDay({ runDays, longDay: long, keep });
    const test = me.settings.test_miles;
    return (
      <>
        <Header title="YOUR PLAN"><button onClick={back} style={quiet}>Back</button></Header>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "14px 16px 20px", display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
            {[[summary.weeks, "weeks"], [summary.peak, "peak mi"], [summary.long, "longest mi"], [`${summary.easy}%`, "easy"]].map(([n, l]) => <div key={l}><div style={{ fontFamily: display, fontSize: 24, fontWeight: 700 }}>{n}</div><div style={{ fontSize: 12.5, color: T.soft }}>{l}</div></div>)}
          </div>
          <Curve weeks={plan.weeks.map((w) => ({ ...w, sessions: w.sessions.filter((s) => !isRaceSession(s)) }))} />
          {move && (
            <div style={{ padding: 12, border: `1px solid ${T.accentDeep}`, borderRadius: 8, fontSize: 14, lineHeight: 1.45, color: T.label }}>
              <b style={{ color: T.text }}>{move.name} fits better on {DAYS[move.to - 1]}</b>
              <div style={{ margin: "2px 0 10px" }}>{move.swapWith ? `Swap it with ${move.swapWith}. ` : ""}On {DAYS[move.from - 1]} it sits too close to a run that matters.{runDays.includes(move.to) ? " It shares the day with a run, so leave 6 hours between them." : ""}</div>
              <button onClick={() => { setKeep(move.keep); build(move.keep); }} style={{ ...outline, width: "100%" }}>Move it to {DAYS[move.to - 1]}</button>
            </div>
          )}
          {[...warnings, ...(sharingWith ? [`${sharingWith} follows this plan too, but it's built from your miles. If theirs are far lower, they should make a separate plan.`] : [])].map((w) => <div key={w} role="note" style={{ paddingLeft: 10, borderLeft: `3px solid ${T.amber}`, fontSize: 14, lineHeight: 1.45, color: T.label }}>{w}</div>)}
          {!me.settings.hr_zones?.length && <div style={{ fontSize: 14, lineHeight: 1.45, color: T.label }}>Runs are set by heart rate zone. You haven't set yours yet, so each one shows how it should feel{tests ? " until you do the zone test in the plan" : ""}.</div>}
          {test > 0 && <div style={{ fontSize: 14, color: T.label }}>Your last zone test points to about <b style={{ color: T.text }}>{clock(raceEstimate(Number(test), raceOf(race).miles))}</b> if you raced today{race === "full" ? ", and marathons usually run at least 10 minutes slower" : ""}. Save the plan, then set a goal time under Progress.</div>}
          {plan.lead.length > 0 && <div><div style={{ marginBottom: 6, fontSize: 14, color: T.label }}>Before {dayLabel(from)}, to arrive fresh:</div><LeadDays weeks={plan.lead} today={today} start={from} tracks={tracks} settings={me.settings} /></div>}
          <section>
            <h2 style={{ ...section, marginBottom: 2 }}>Week 1</h2>
            {plan.weeks[0].sessions.filter((s) => tracks[s.kind] !== false).map((s) => (
              <div key={s.id} style={{ padding: "8px 0", display: "grid", gridTemplateColumns: "40px minmax(0, 1fr)", borderBottom: `1px solid ${T.surface2}`, fontSize: 14.5 }}>
                <span style={{ color: T.soft }}>{DAYS[s.dow - 1]}</span><span>{sessionLabel(s)}{sessionDetail(s, me.settings) && <span style={{ display: "block", fontSize: 12.5, lineHeight: 1.4, color: T.soft }}>{sessionDetail(s, me.settings)}</span>}</span>
              </div>
            ))}
          </section>
          <Science title="Why it looks like this" items={reasons} />
          <div style={{ fontSize: 12.5, lineHeight: 1.45, color: T.soft }}>This is general training guidance, not medical advice. If something hurts, back off and get it looked at.</div>
        </div>
        {footer(`Use this plan`, () => onApply({ from, goalDate: date, name: raceOf(race).name || raceOf(race).label, weeks: plan.weeks, lead: plan.lead }))}
      </>
    );
  }

  const starts = [["This week", thisMonday], ["Next week", addDays(thisMonday, 7)], ["In 2 weeks", addDays(thisMonday, 14)]].map(([label, key]) => ({ key, label }));
  return (
    <>
      <Header title="BUILD MY PLAN"><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <KeypadForm onChange={() => setError(null)} style={{ padding: "14px 16px 20px", display: "flex", flexDirection: "column", gap: 18 }} footer={footer("See my plan", () => build())}>
        <Row label="Race"><Choices label="Race" options={RACES} value={race} onChange={setRace} /></Row>
        <Field label="Race date"><input type="date" value={date} min={today} onChange={(e) => { setDate(e.target.value); setError(null); }} style={{ ...input, padding: "0 8px", minWidth: 0, WebkitAppearance: "none", appearance: "none" }} /></Field>
        <Row label="Start"><Choices label="Start" options={starts} value={from} onChange={setFrom} /></Row>
        {waiting && from > today && <Row label={`Days until ${dayLabel(from)}`}><Choices label="Days until it starts" options={[{ key: true, label: "Plan them too" }, { key: false, label: "Leave them open" }]} value={lead} onChange={setLead} /></Row>}
        <div>
          <div style={{ display: "flex", gap: 12 }}>
            <Row label="Miles a week now"><NumField label="Miles a week now" value={weekly} onChange={setWeekly} max={3} placeholder="0" style={big} /></Row>
            <Row label="Longest run, last 30 days"><NumField label="Longest run in the last 30 days" value={longest} onChange={setLongest} decimals max={5} placeholder="0" style={big} /></Row>
          </div>
          <div style={{ marginTop: 6, fontSize: 12.5, lineHeight: 1.4, color: T.soft }}>{start.weekly ? "From your logged runs. Change them if some are missing." : "Be honest here. The plan starts from this."}</div>
        </div>
        <Row label="Years running regularly"><Choices label="Years running regularly" options={Object.entries(MIX).map(([key, m]) => ({ key, label: m.label }))} value={years} onChange={setYears} /></Row>
        <Row label="Tempo or interval runs you do a week now"><Choices label="Hard runs a week now" options={[{ key: 0, label: "None" }, { key: 1, label: "1" }, { key: 2, label: "2" }]} value={hardNow} onChange={setHardNow} /></Row>
        <div>
          <div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>Your week</div>
          <div style={{ borderTop: `1px solid ${T.surface2}` }}>
            {DAYS.map((day, i) => {
              const d = i + 1, on = runDays.includes(d), lifts = keep.filter((s) => s.kind === "lift" && s.dow === d);
              return (
                <div key={day} style={{ minHeight: 56, display: "grid", gridTemplateColumns: tracks.lift !== false ? "40px 72px minmax(0, 1fr)" : "40px minmax(0, 1fr)", gap: 8, alignItems: "center", borderBottom: `1px solid ${T.surface2}` }}>
                  <span style={section}>{day}</span>
                  <button aria-pressed={on} aria-label={`Run on ${day}`} onClick={() => toggleDay(d)} style={{ height: 44, padding: 0, border: `1px solid ${on ? T.accent : T.control}`, borderRadius: BTN_RADIUS, background: on ? TINT : T.surface, color: on ? T.text : T.soft, fontFamily: "inherit", fontSize: 14 }}>{on ? "Run" : "No run"}</button>
                  {tracks.lift !== false && (
                    <select aria-label={`Lift on ${day}`} value={lifts.length ? "keep" : ""} onChange={(e) => pickLift(d, e.target.value)} style={{ ...input, minWidth: 0, fontSize: 16, color: lifts.length ? T.text : T.soft }}>
                      <option value="">No lift</option>
                      {lifts.length > 0 && <option value="keep">{names(lifts)}</option>}
                      <optgroup label="Label">{LIFTS.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>
                      {templates?.length > 0 && <optgroup label="Your templates">{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
          {keep.some((s) => s.kind !== "lift") && <div style={{ marginTop: 6, fontSize: 12.5, lineHeight: 1.4, color: T.soft }}>Also staying: {names(keep.filter((s) => s.kind !== "lift").map((s) => ({ name: `${DAYS[s.dow - 1]} ${sessionLabel(s).toLowerCase()}` }))).replaceAll(" + ", ", ")}</div>}
        </div>
        {runDays.length > 1 && <Row label="Long run on"><Choices label="Long run day" options={runDays.map((d) => ({ key: d, label: DAYS[d - 1] }))} value={long} onChange={setLongDay} /></Row>}
        <div><Row label="Zone test about every 8 weeks"><Choices label="Zone tests" options={[{ key: true, label: "Include them" }, { key: false, label: "Leave them out" }]} value={tests} onChange={setTests} /></Row><div style={{ marginTop: 6, fontSize: 12.5, lineHeight: 1.4, color: T.soft }}>A 30-minute hard run that keeps your heart rate zones right.</div></div>
        {program && <div style={{ fontSize: 12.5, lineHeight: 1.45, color: T.soft }}>This replaces the planned runs from {dayLabel(from)} on. Lifts, optional sessions and everything you've logged stay.</div>}
      </KeypadForm>
    </>
  );
}
const Row = ({ label, children }) => <div style={{ minWidth: 0 }}><div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>{label}</div>{children}</div>;

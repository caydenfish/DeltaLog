import { useEffect, useState } from "react";
import { fetchTemplates } from "../lib/queries";
import { useBackLayer } from "../lib/backNav";
import { endProgram, removeFromProgram, saveProgram, setOwnPlan } from "./api";
import { MAX_WEEKS, addDays, applyChange, dayLabel, daysBetween, isLeadIn, isRaceSession, longRunJumps, miles, mondayOf, planStart, planWeeks, plannedMiles, sessionsUntil, zoneOf } from "./plan";
import WeekEditor from "./WeekEditor";
import BuildUp from "./BuildUp";
import Coach from "./Coach";
import LeadIn from "./LeadIn";
import { T, Header, Field, Choices, ErrorNote, input, hero, outline, quiet, section, condensed } from "./ui";

const dateInput = { ...input, padding: "0 8px", minWidth: 0, WebkitAppearance: "none", appearance: "none" };
const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

// The whole plan in one place: set a typical week once and it fills every
// week up to the date, then any week can be changed. Without a date it's
// one week that repeats. Nothing is saved until Save program.
export default function EditProgram({ user, program, data, tracks, openAt = null, onCancel, onDone }) {
  const { today, shoes, me } = data;
  const thisMonday = mondayOf(today);
  const canRename = !program || !program.ownPlan;
  const sharing = !!program && !program.ownPlan && program.people.filter((p) => !p.ownPlan).length > 1;
  const [name, setName] = useState(program?.name || "");
  const [goalDate, setGoalDate] = useState(program?.goal_date || "");
  const firstRow = program?.rawWeeks.map((w) => w.starts_on).sort()[0];
  const [from, setFrom] = useState(firstRow > thisMonday ? firstRow : thisMonday);
  const [rows, setRows] = useState(program?.rawWeeks || []);
  const [open, setOpen] = useState(openAt); // null | week index | "build" | "coach" | "lead"
  const [templates, setTemplates] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { fetchTemplates(user.id).then(setTemplates).catch(() => setTemplates([])); }, [user.id]);

  const weeks = planWeeks(rows, from, goalDate);
  const planned = weeks.length > 1;
  const empty = weeks.every((w) => !w.sessions.length);
  // Weeks are counted from the plan's own start, past weeks included.
  const official = planStart([...(program?.rawWeeks || []).filter((w) => w.starts_on < from), ...weeks]) || from;
  const number = (w) => daysBetween(official, w.starts_on) / 7 + 1;
  const planOnly = weeks.filter((w) => w.starts_on >= official);
  const hasLead = weeks.some(isLeadIn);
  const canLead = !!goalDate && !empty && official > thisMonday;
  const sharedWith = sharing ? program.people.filter((p, i) => i && !p.ownPlan).map((p) => p.name).join(" and ") : null;
  const goalName = name.trim() || "Your date";
  const cancel = () => (dirty && !leaving ? setLeaving(true) : onCancel());
  useBackLayer(1, cancel, 30);
  const change = (next) => { setRows(next); setDirty(true); setLeaving(false); setError(null); };

  function setStart(monday) {
    const by = daysBetween(from, monday);
    change(rows.map((r) => ({ ...r, starts_on: addDays(r.starts_on, by) })));
    setFrom(monday);
  }
  function weekDone(i, sessions, later) {
    const before = weeks[i].sessions;
    // Filling an empty plan copies the week; after that only the change carries over.
    change(weeks.map((w, k) => (k === i ? { ...w, sessions } : k > i && later ? { ...w, sessions: empty ? sessions : applyChange(w.sessions, before, sessions) } : w)));
    setOpen(null);
  }
  async function save() {
    if (goalDate && goalDate < from) return setError("Pick a date after the program starts.");
    setSaving(true); setError(null);
    try { onDone(await saveProgram(program, { name: name.trim() || null, goalDate: goalDate || null, weeks })); } catch (e) { setError(e.message); setSaving(false); }
  }
  async function switchPlan(own) {
    setSaving(true); setError(null);
    try { await setOwnPlan(program.id, own); onDone(program.id); } catch (e) { setError(e.message); setSaving(false); }
  }
  async function end() {
    setSaving(true); setError(null);
    try { await (program.isOwner ? endProgram(program.id) : removeFromProgram(program.id, user.id)); onDone(null); } catch (e) { setError(e.message); setSaving(false); }
  }

  if (open === "build") return <BuildUp weeks={weeks} onCancel={() => setOpen(null)} onApply={(next) => { change(next); setOpen(null); }} />;
  if (open === "lead") {
    return (
      <LeadIn
        data={data} start={official} first={weeks.find((w) => w.starts_on === official)?.sessions || []} tracks={tracks} sharingWith={sharedWith}
        onCancel={() => setOpen(null)}
        onApply={(lead) => { setFrom(thisMonday); change([...lead, ...planOnly]); setOpen(null); }}
      />
    );
  }
  if (open === "coach") {
    return (
      <Coach
        data={data} program={program} weeks={weeks} goalDate={goalDate} templates={templates} tracks={tracks} sharingWith={sharedWith}
        onCancel={() => setOpen(null)}
        onApply={(made) => {
          // Weeks before the new start keep what they had.
          if (canRename) { setGoalDate(made.goalDate); if (!name.trim()) setName(made.name); }
          const started = program && official <= thisMonday; // then the weeks before are real training
          if (!started) setFrom(made.lead.length ? thisMonday : made.from);
          change([...(started ? weeks.filter((w) => w.starts_on < made.from) : made.lead), ...made.weeks]); setOpen(null);
        }}
      />
    );
  }
  if (open != null) {
    const w = weeks[open];
    const first = empty;
    return (
      <WeekEditor
        title={!planned || first ? "TYPICAL WEEK" : isLeadIn(w) || number(w) < 1 ? "LEAD-IN" : `WEEK ${number(w)}`} week={w} goalDate={planned && !first ? goalDate : null} goalName={goalName}
        more={open < weeks.length - 1 && !isLeadIn(w)} first={first || !planned} tracks={tracks} templates={templates} shoes={shoes} settings={me.settings}
        onCancel={() => setOpen(null)} onDone={(sessions, later) => weekDone(open, sessions, later)}
      />
    );
  }

  const shown = weeks.map((w) => sessionsUntil(w, goalDate).filter((s) => tracks[s.kind] !== false));
  const runMiles = shown.map(plannedMiles);
  const top = Math.max(1, ...runMiles);
  const recent = Math.max(0, ...me.runs.filter((r) => r.date > addDays(today, -30)).map((r) => Number(r.distance_mi)));
  const jumps = planned && tracks.run ? longRunJumps(weeks, goalDate, recent) : [];
  const canBuild = weeks.length >= 3 && !hasLead && tracks.run && weeks[0].sessions.some((s) => s.kind === "run" && s.run_type === "long" && s.distance_mi > 0 && !s.optional);
  // Limits typed as beats, from before plans used zones.
  const inBeats = (s) => s.kind === "run" && s.hr_max && !s.zone;
  const fixed = me.settings.hr_zones?.length > 1 ? weeks.reduce((n, w) => n + w.sessions.filter(inBeats).length, 0) : 0;
  const toZones = () => change(weeks.map((w) => ({ ...w, sessions: w.sessions.map((s) => { if (!inBeats(s)) return s; const { hr_max, ...rest } = s; return { ...rest, zone: zoneOf(hr_max - 1, me.settings.hr_zones) }; }) })));
  const others = (program?.people || []).slice(1).filter((p) => p.weeks.length && (p.ownPlan || program.ownPlan));
  const nextMondays = [["This week", thisMonday], ["Next week", addDays(thisMonday, 7)], ["In 2 weeks", addDays(thisMonday, 14)]];

  return (
    <>
      <Header title={program ? "EDIT PROGRAM" : "NEW PROGRAM"}><button onClick={cancel} style={quiet}>Cancel</button></Header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px 16px 20px" }}>
        {canRename && (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)", gap: 10 }}>
            <Field label="Program name"><input value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setDirty(true); }} placeholder="Half marathon" style={input} /></Field>
            <Field label="Race or goal date"><input type="date" value={goalDate} min={today} onChange={(e) => { setGoalDate(e.target.value); setDirty(true); setError(null); }} style={dateInput} /></Field>
          </div>
        )}
        {!program && !hasLead && <div style={{ marginTop: 12 }}><div style={{ marginBottom: 4, fontSize: 12.5, color: T.soft }}>Starts</div><Choices label="Starts" options={nextMondays.map(([label, key]) => ({ key, label }))} value={from} onChange={setStart} /></div>}
        <div style={{ margin: "12px 0 10px", fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>
          {!goalDate ? `${tracks.run ? "Build a plan from a few questions, or write" : "Write"} your own. With a date you plan every week up to it. Without one, a single week repeats.`
            : empty ? `Answer a few questions and every week gets written for you. Or set up a typical week. It fills all ${count(weeks.length, "week")} to ${dayLabel(goalDate)}, then you can change any of them.`
              : `${count(planOnly.length, "week")} to ${dayLabel(goalDate)}${hasLead ? ", after a lead-in" : ""}. Tap a week to change it.${weeks.length === MAX_WEEKS ? " That's the most a plan can hold." : ""}`}
          {sharing && ` Changes show up for ${program.people.filter((p, i) => i && !p.ownPlan).map((p) => p.name).join(" and ")} too.`}{program?.ownPlan && " This is your separate plan. The shared one doesn't change."}
        </div>
        {empty ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {tracks.run && <button onClick={() => setOpen("coach")} style={{ ...outline, width: "100%", height: 52, border: "none", background: T.accent, color: T.bg }}>Build it for me</button>}
            <button onClick={() => setOpen(0)} style={{ ...outline, width: "100%", height: 52 }}>Set up a typical week</button>
          </div>
        ) : (
          <>
            {tracks.run && (
              <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                <button onClick={() => setOpen("coach")} style={{ ...outline, flex: 1, padding: 0 }}>{runMiles.some((m) => m > 0) ? "Rebuild the runs" : "Build the runs"}</button>
                {canBuild && <button onClick={() => setOpen("build")} style={{ ...outline, flex: 1, padding: 0 }}>Just grow the miles</button>}
              </div>
            )}
            {canLead && <button onClick={() => setOpen("lead")} style={{ ...outline, width: "100%", marginBottom: 8 }}>{hasLead ? "Redo the days before it starts" : "Plan the days before it starts"}</button>}
            {fixed > 0 && <button onClick={toZones} style={{ ...outline, width: "100%", marginBottom: 8, fontSize: 15 }}>Switch {count(fixed, "bpm limit")} to zones</button>}
            <div style={{ borderTop: `1px solid ${T.line}` }}>
              {weeks.map((w, i) => {
                const lifts = shown[i].filter((s) => s.kind === "lift").length, runs = shown[i].filter((s) => s.kind === "run"), other = shown[i].filter((s) => s.kind === "other").length;
                const parts = [lifts && count(lifts, "lift"), runs.length && count(runs.length, "run"), other && `${other} other`].filter(Boolean).join(", ") || "Rest";
                const longest = Math.max(0, ...runs.filter((s) => !s.optional && !isRaceSession(s)).map((s) => Number(s.distance_mi) || 0));
                return (
                  <button key={w.starts_on} onClick={() => setOpen(i)} style={{ width: "100%", minHeight: 58, padding: "8px 0", display: "grid", gridTemplateColumns: planned ? "34px minmax(0, 1fr) auto" : "minmax(0, 1fr) auto", columnGap: 8, alignItems: "center", border: "none", borderBottom: `1px solid ${T.surface2}`, background: "none", color: T.text, fontFamily: "inherit", textAlign: "left" }}>
                    {planned && <span style={{ ...section, color: w.starts_on === thisMonday ? T.accent : T.soft }}>{number(w) < 1 ? "–" : number(w)}</span>}
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{planned ? `${dayLabel(w.starts_on)} to ${dayLabel(addDays(w.starts_on, 6) > goalDate ? goalDate : addDays(w.starts_on, 6))}` : "Every week"}</span>
                      <span style={{ display: "block", fontSize: 13, color: T.soft }}>{number(w) < 1 ? `Lead-in: ${parts}` : parts}</span>
                      {jumps[i] > 0 && <span style={{ display: "block", fontSize: 12.5, color: T.amber }}>Longest run is {jumps[i]}% up</span>}
                    </span>
                    {runs.length > 0 && (
                      <span style={{ width: 92, textAlign: "right" }}>
                        <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{miles(runMiles[i])} mi</span>
                        <span style={{ display: "block", fontSize: 13, color: T.soft }}>longest {miles(longest)}</span>
                        {planned && <span style={{ display: "block", height: 3, marginTop: 4, marginLeft: "auto", width: `${(runMiles[i] / top) * 100}%`, borderRadius: 2, background: T.accent }} />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {jumps.some((j) => j > 0) && <div style={{ marginTop: 10, fontSize: 12.5, lineHeight: 1.45, color: T.soft }}>Flagged weeks have a run over 10% longer than any in the 4 weeks before. A 2025 study of 5,205 runners linked that to more injuries. It's a heads-up, not a rule.</div>}
          </>
        )}
        {others.map((p) => <button key={p.id} onClick={() => change(planWeeks(p.weeks, from, goalDate))} style={{ ...outline, width: "100%", marginTop: 16 }}>Copy {p.name}'s plan</button>)}
        {program && !program.isOwner && (
          <div style={{ marginTop: 20 }}>
            <button disabled={saving} onClick={() => switchPlan(!program.ownPlan)} style={{ ...outline, width: "100%" }}>{program.ownPlan ? "Go back to the shared plan" : "Make a separate plan for me"}</button>
            <div style={{ marginTop: 4, fontSize: 12.5, lineHeight: 1.45, color: T.soft }}>{program.ownPlan ? "Your separate plan goes away. What you've logged stays." : "Starts as a copy. After that, neither of you changes the other's."}</div>
          </div>
        )}
        {program && (confirmEnd ? (
          <div style={{ marginTop: 20, padding: 12, border: `1px solid ${T.line}`, borderRadius: 8 }}>
            <div style={{ marginBottom: 10, fontSize: 13.5, lineHeight: 1.4, color: T.label }}>{program.isOwner ? `End this program${program.members.length > 1 ? " for everyone in it" : ""}? Runs and workouts stay. The plan goes away.` : "Leave this program? Your runs and workouts stay. You'll stop seeing each other's training here."}</div>
            <div style={{ display: "flex", gap: 8 }}><button onClick={() => setConfirmEnd(false)} style={{ ...outline, flex: 1 }}>Keep it</button><button onClick={end} disabled={saving} style={{ ...outline, flex: 1, color: T.danger }}>{program.isOwner ? "End program" : "Leave"}</button></div>
          </div>
        ) : <button onClick={() => setConfirmEnd(true)} style={{ ...quiet, marginTop: 12, padding: 0, fontSize: 14 }}>{program.isOwner ? "End program" : "Leave program"}</button>)}
      </div>
      <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
        <ErrorNote>{error}</ErrorNote>
        {leaving ? (
          <>
            <div role="alert" style={{ fontFamily: condensed, fontSize: 17, fontWeight: 700 }}>Leave without saving?</div>
            <div style={{ display: "flex", gap: 8 }}><button onClick={onCancel} style={{ ...outline, flex: 1, height: 52, color: T.danger }}>Discard changes</button><button onClick={() => setLeaving(false)} style={{ ...outline, flex: 1, height: 52, border: "none", background: T.accent, color: T.bg }}>Keep editing</button></div>
          </>
        ) : <button onClick={save} disabled={saving || empty} style={{ ...hero, opacity: saving || empty ? 0.5 : 1 }}>{saving ? "Saving…" : "Save program"}</button>}
      </div>
    </>
  );
}

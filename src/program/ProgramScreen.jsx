import { useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { displayName } from "../lib/social";
import { InlineLoading } from "../LoadingSpinner";
import { IconPlus, IconShare, IconUsers } from "../Icons";
import { BTN_RADIUS, BTN_TEXT } from "../lib/buttons";
import { respondToInvite, setCheck } from "./api";
import { dayLabel, daysBetween } from "./plan";
import WeekTab from "./WeekTab";
import ProgressTab from "./ProgressTab";
import EditProgram from "./EditProgram";
import People from "./People";
import { T, TINT, Header, Overlay, ErrorNote, hero, outline, quiet, condensed, display } from "./ui";

const LAST = "dl_program";
const lastOpen = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
const remember = (id) => { try { localStorage.setItem(LAST, id); } catch { /* private mode */ } };

// Program: a plan of lifts and runs you write yourself, week by week up to
// a date or one week that repeats. You can have several
// going at once, each with its own goal and people.
export default function ProgramScreen({ user, training, openId, tracks, onStartLift, onLogRun, onShare, onOpenFriends }) {
  const { data, error: loadError, reload } = training;
  const [actionError, setActionError] = useState(null);
  const error = actionError || loadError;
  const [tab, setTab] = useState("week");
  const [pickedId, setPickedId] = useState(() => openId || lastOpen());
  const [sheet, setSheet] = useState(null); // null | "new" | "edit" | "lead" | "people"
  const [busy, setBusy] = useState(false);
  useBackLayer(sheet ? 1 : 0, () => setSheet(null), 20);

  async function run(fn) {
    if (busy) return;
    setBusy(true); setActionError(null);
    try { await fn(); await reload(); } catch (e) { setActionError(e.message); }
    setBusy(false);
  }
  function pick(id) { setPickedId(id); remember(id); }

  // Tapping a session: runs open the run form, everything else ticks.
  function openSession(s) {
    if (s.kind === "run") onLogRun({ date: s.date, session: s.extra ? null : s, run: s.run || null });
    else if (!s.lift) run(() => setCheck(user.id, s.date, s.id, !s.checked));
  }

  if (!data) {
    return (
      <>
        <Header title="PROGRAM" />
        {error
          ? <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}><ErrorNote>{error}</ErrorNote><button onClick={reload} style={outline}>Try again</button></div>
          : <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><InlineLoading /></div>}
      </>
    );
  }

  const { programs, today } = data;
  const program = programs.find((p) => p.id === pickedId) || programs[0] || null;
  const daysOut = program?.goal_date ? daysBetween(today, program.goal_date) : null;
  const waiting = program ? program.members.filter((m) => m.status === "invited").length : 0;

  return (
    <>
      <Header title="PROGRAM">
        {program && <button onClick={() => setSheet("new")} style={{ ...quiet, display: "flex", alignItems: "center", gap: 5 }}><IconPlus size={14} /> New</button>}
        {program && <button onClick={() => setSheet("edit")} style={{ ...quiet, color: T.accent }}>Edit</button>}
      </Header>

      {programs.length > 1 && (
        <div className="no-scrollbar" role="group" aria-label="Your programs" style={{ flexShrink: 0, display: "flex", gap: 6, padding: "10px 16px", overflowX: "auto", borderBottom: `1px solid ${T.line}` }}>
          {programs.map((p) => {
            const on = p.id === program.id;
            return <button key={p.id} aria-pressed={on} onClick={() => pick(p.id)} style={{ flexShrink: 0, height: 40, maxWidth: 200, padding: "0 14px", border: `1px solid ${on ? T.accent : T.control}`, borderRadius: BTN_RADIUS, background: on ? TINT : T.surface, color: T.text, fontFamily: "inherit", fontSize: 14, fontWeight: on ? 600 : 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name || "My week"}</button>;
          })}
        </div>
      )}

      {(error || data.invites.length > 0) && (
        <div style={{ flexShrink: 0, padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <ErrorNote>{error}</ErrorNote>
          {data.invites.map((inv) => (
            <div key={inv.program_id} style={{ padding: 12, border: `1px solid ${T.accentDeep}`, borderRadius: 12, background: T.surface }}>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{displayName(inv.from)} added you to {inv.name || "their program"}</div>
              <div style={{ margin: "2px 0 10px", fontSize: 13, lineHeight: 1.4, color: T.soft }}>You'll share one plan: anyone in it can change it, and you each tick off your own. Everyone sees each other's runs (with heart rate, zones and notes) and finished lifts.</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button disabled={busy} onClick={() => run(() => respondToInvite(inv.program_id, false))} style={{ ...outline, flex: 1 }}>No thanks</button>
                <button disabled={busy} onClick={() => run(async () => { await respondToInvite(inv.program_id, true); pick(inv.program_id); })} style={{ ...outline, flex: 1, border: "none", background: T.accent, color: T.bg }}>Join</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!program ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
          <div style={{ fontFamily: condensed, fontSize: 22, fontWeight: 700 }}>Plan it once</div>
          <div style={{ margin: "6px 0 20px", maxWidth: 280, fontSize: 14, lineHeight: 1.45, color: T.soft }}>Answer a few questions and get every week up to your race, or write your own. It ticks off as you log. Add a friend and you share the same plan.</div>
          <button onClick={() => setSheet("new")} style={{ ...hero, maxWidth: 280 }}>Set up my program</button>
        </div>
      ) : (
        <>
          <div role="tablist" style={{ flexShrink: 0, height: 44, display: "grid", gridTemplateColumns: "1fr 1fr", borderBottom: `1px solid ${T.line}` }}>
            {[["week", "Week"], ["progress", "Progress"]].map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} style={{ border: "none", borderBottom: `2px solid ${tab === id ? T.accent : "transparent"}`, background: "none", color: tab === id ? T.accent : T.soft, fontSize: 16, fontWeight: 700, ...BTN_TEXT }}>{label}</button>
            ))}
          </div>
          <div style={{ flexShrink: 0, padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: condensed, fontSize: 22, lineHeight: 1.15, fontWeight: 700, overflowWrap: "anywhere" }}>{program.name || "My week"}</div>
              {program.goal_date && <div style={{ marginTop: 2, fontSize: 13, color: T.soft }}>{dayLabel(program.goal_date, { weekday: "short", month: "short", day: "numeric" })}{daysOut > 0 && <> · <b style={{ fontFamily: display, fontSize: 15, color: T.accent }}>{daysOut}</b> {daysOut === 1 ? "day" : "days"} out</>}{daysOut === 0 && <> · <b style={{ color: T.accent }}>Today</b></>}</div>}
            </div>
            <div style={{ flexShrink: 0, display: "flex", gap: 8 }}>
            <button onClick={() => onShare(program.id)} aria-label="Share as an image" style={{ ...outline, width: 44, padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}><IconShare size={18} /></button>
            <button onClick={() => setSheet("people")} style={{ ...outline, display: "flex", alignItems: "center", gap: 7, padding: "0 12px" }}>
              <IconUsers size={17} />
              {program.people.length > 1 || waiting ? `${program.people.length} ${program.people.length === 1 ? "person" : "people"}${waiting ? `, ${waiting} invited` : ""}` : program.isOwner ? "Add people" : "People"}
            </button>
            </div>
          </div>
          {tab === "week"
            ? <WeekTab key={program.id} onPlanLead={() => setSheet("lead")} program={program} today={today} shoes={data.shoes} tracks={tracks} busy={busy} onOpen={openSession} onStartLift={onStartLift} onLogRun={(date) => onLogRun({ date, session: null, run: null })} />
            : <ProgressTab key={program.id} user={user} program={program} today={today} shoes={data.shoes} races={data.races} reload={reload} tracks={tracks} daysOut={daysOut} />}
        </>
      )}

      {(sheet === "new" || (["edit", "lead"].includes(sheet) && program)) && (
        <Overlay>
          <EditProgram user={user} program={sheet === "new" ? null : program} openAt={sheet === "lead" ? "lead" : null} data={data} tracks={tracks} onCancel={() => setSheet(null)} onDone={(id) => { setSheet(null); if (id) { pick(id); if (sheet === "new") setTab("week"); } reload(); }} />
        </Overlay>
      )}
      {sheet === "people" && program && <Overlay><People user={user} program={program} reload={reload} onClose={() => setSheet(null)} onOpenFriends={() => { setSheet(null); onOpenFriends(); }} /></Overlay>}
    </>
  );
}

import { useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { displayName } from "../lib/social";
import { InlineLoading } from "../LoadingSpinner";
import { acceptPartner, endPartner, setCheck } from "./api";
import { dayLabel, daysBetween } from "./plan";
import WeekTab from "./WeekTab";
import ProgressTab from "./ProgressTab";
import EditWeek from "./EditWeek";
import { T, Header, Overlay, ErrorNote, hero, outline, quiet, condensed, display } from "./ui";
import { BTN_TEXT } from "../lib/buttons";

// Program: a week of lifts and runs you write yourself, with an optional
// goal date and training partner. Replaces the generator.
export default function ProgramScreen({ user, training, tracks, onStartLift, onLogRun }) {
  const { data, error: loadError, reload } = training;
  const [actionError, setActionError] = useState(null);
  const error = actionError || loadError;
  const [tab, setTab] = useState("week");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  useBackLayer(editing ? 1 : 0, () => setEditing(false), 20);

  async function run(fn) {
    if (busy) return;
    setBusy(true); setActionError(null);
    try { await fn(); await reload(); } catch (e) { setActionError(e.message); }
    setBusy(false);
  }

  // Tapping a session: runs open the run form, everything else ticks.
  function openSession(s) {
    if (s.kind === "run") {
      onLogRun({ date: s.date, session: s.extra ? null : s, run: s.run || null });
    } else if (!s.lift) run(() => setCheck(user.id, s.date, s.id, !s.checked));
  }

  const program = data?.me.program;
  const invite = data?.partner ? null : data?.links.find((l) => l.status === "pending" && l.direction === "incoming");
  const daysOut = program?.goal_date ? daysBetween(data.today, program.goal_date) : null;

  let body;
  if (!data) {
    body = error
      ? <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}><ErrorNote>{error}</ErrorNote><button onClick={reload} style={outline}>Try again</button></div>
      : <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><InlineLoading /></div>;
  } else {
    const banner = (error || invite) && (
      <div style={{ flexShrink: 0, padding: "12px 16px 0", display: "flex", flexDirection: "column", gap: 10 }}>
        <ErrorNote>{error}</ErrorNote>
        {invite && (
          <div style={{ padding: 12, border: `1px solid ${T.accentDeep}`, borderRadius: 12, background: T.surface }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>{displayName(invite)} wants to train with you</div>
            <div style={{ margin: "2px 0 10px", fontSize: 13, lineHeight: 1.4, color: T.soft }}>You'd see each other's plan, runs (with heart rate and notes) and finished lifts.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button disabled={busy} onClick={() => run(() => endPartner(invite.user_id))} style={{ ...outline, flex: 1 }}>No thanks</button>
              <button disabled={busy} onClick={() => run(() => acceptPartner(invite.user_id))} style={{ ...outline, flex: 1, border: "none", background: T.accent, color: T.bg }}>Accept</button>
            </div>
          </div>
        )}
      </div>
    );
    body = !program ? (
      <>
        {banner}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
          <div style={{ fontFamily: condensed, fontSize: 22, fontWeight: 700, color: T.text }}>Plan your week once</div>
          <div style={{ margin: "6px 0 20px", maxWidth: 280, fontSize: 14, lineHeight: 1.45, color: T.soft }}>Add what you want to do on each day. It repeats, and ticks off as you log.</div>
          <button onClick={() => setEditing(true)} style={{ ...hero, maxWidth: 280 }}>Set up my week</button>
        </div>
      </>
    ) : (
      <>
        <div role="tablist" style={{ flexShrink: 0, height: 44, display: "grid", gridTemplateColumns: "1fr 1fr", borderBottom: `1px solid ${T.line}` }}>
          {[["week", "Week"], ["progress", "Progress"]].map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} style={{ border: "none", borderBottom: `2px solid ${tab === id ? T.accent : "transparent"}`, background: "none", color: tab === id ? T.accent : T.soft, fontSize: 16, fontWeight: 700, ...BTN_TEXT }}>{label}</button>
          ))}
        </div>
        {banner}
        {tab === "week" && (
          <div style={{ flexShrink: 0, padding: "14px 16px 12px", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: condensed, fontSize: 22, lineHeight: 1.15, fontWeight: 700, color: T.text, overflowWrap: "anywhere" }}>{program.name || "My week"}</div>
              {program.goal_date && <div style={{ marginTop: 2, fontSize: 13, color: T.soft }}>{dayLabel(program.goal_date, { weekday: "short", month: "short", day: "numeric" })}</div>}
            </div>
            {daysOut != null && (daysOut > 0 ? (
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, whiteSpace: "nowrap" }}>
                <span style={{ fontFamily: display, fontSize: 34, lineHeight: 1, fontWeight: 700, color: T.accent }}>{daysOut}</span>
                <span style={{ fontSize: 13, color: T.soft }}>{daysOut === 1 ? "day out" : "days out"}</span>
              </div>
            ) : daysOut === 0 ? <span style={{ fontFamily: display, fontSize: 22, fontWeight: 700, color: T.accent }}>TODAY</span> : null)}
          </div>
        )}
        {tab === "week"
          ? <WeekTab data={data} busy={busy} onOpen={openSession} onStartLift={onStartLift} tracks={tracks} onLogRun={(date) => onLogRun({ date, session: null, run: null })} />
          : <ProgressTab data={data} tracks={tracks} daysOut={daysOut} />}
      </>
    );
  }

  return (
    <>
      <Header title="PROGRAM">
        {program && <button onClick={() => setEditing(true)} style={{ ...quiet, color: T.accent }}>Edit week</button>}
      </Header>
      {body}
      {editing && (
        <Overlay>
          <EditWeek user={user} data={data} tracks={tracks} onCancel={() => setEditing(false)} onPartnerChange={reload} onDone={() => { setEditing(false); reload(); }} />
        </Overlay>
      )}
    </>
  );
}

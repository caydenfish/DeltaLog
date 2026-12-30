import { useState } from "react";
import { colorFor } from "../lib/social";
import { BTN_TEXT, BTN_RADIUS, BTN_HERO, notch } from "../lib/buttons";
import { IconChevronLeft, IconChevronRight } from "../Icons";
import { addDays, dayLabel, miles, mondayOf, PROGRESS_WEEKS, resolveWeek } from "./plan";
import { T, TINT, StatusDot, outline, quiet, condensed } from "./ui";

const rowText = { minWidth: 0, overflowWrap: "anywhere", lineHeight: 1.3 };

export default function WeekTab({ program, today, tracks, busy, onOpen, onStartLift, onLogRun }) {
  const [me, ...others] = program.people;
  const thisMonday = mondayOf(today);
  const [monday, setMonday] = useState(thisMonday);
  const [both, setBoth] = useState(false);
  const mine = resolveWeek(me, monday, today);
  const all = both ? program.people.map((p) => resolveWeek(p, monday, today)) : [mine];
  // Two people share the width; more than that scroll sideways.
  const cols = `44px repeat(${program.people.length}, minmax(${others.length > 1 ? "124px" : "0"}, 1fr))`;
  const oldest = addDays(thisMonday, -7 * (PROGRESS_WEEKS - 1));
  const isThisWeek = monday === thisMonday;
  const arrow = (on) => ({ width: 40, height: 44, border: "none", background: "none", color: on ? T.text : T.line, display: "flex", alignItems: "center", justifyContent: "center" });

  // Future days can't be ticked, and lifts logged in the app can't be un-ticked.
  const canOpen = (s) => s.date <= today && !(s.kind === "lift" && s.lift);
  const item = (s) => {
    const style = { flex: "1 1 40%", minWidth: 0, minHeight: 44, display: "flex", alignItems: "center", gap: 8, padding: 0, border: "none", background: "none", textAlign: "left", fontFamily: "inherit", fontSize: 14, color: s.done ? T.soft : T.text };
    const inner = <><StatusDot status={s.status} /><span style={rowText}>{s.label}</span></>;
    return canOpen(s) ? <button key={s.id} disabled={busy} onClick={() => onOpen(s)} style={style}>{inner}</button> : <div key={s.id} style={style}>{inner}</div>;
  };

  return (
    <>
      {others.length > 0 && (
        <div style={{ flexShrink: 0, margin: "0 16px", display: "grid", gridTemplateColumns: "1fr 1fr", border: `1px solid ${T.line}`, borderRadius: BTN_RADIUS, overflow: "hidden" }}>
          {[[false, "You"], [true, others.length === 1 ? `You + ${others[0].name}` : "Everyone"]].map(([v, label]) => (
            <button key={label} aria-pressed={both === v} onClick={() => setBoth(v)} style={{ height: 44, minWidth: 0, padding: "0 6px", border: "none", background: both === v ? TINT : T.surface, color: both === v ? T.text : T.soft, fontSize: 16, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...BTN_TEXT }}>{label}</button>
          ))}
        </div>
      )}
      <div style={{ flexShrink: 0, padding: "4px 6px 0", display: "flex", alignItems: "center", fontSize: 13, color: T.soft }}>
        <button aria-label="Previous week" disabled={monday <= oldest} onClick={() => setMonday(addDays(monday, -7))} style={arrow(monday > oldest)}><IconChevronLeft size={16} /></button>
        <span style={{ color: T.text, fontWeight: 600 }}>{isThisWeek ? "This week" : `${dayLabel(monday)} to ${dayLabel(addDays(monday, 6))}`}</span>
        <button aria-label="Next week" disabled={isThisWeek} onClick={() => setMonday(addDays(monday, 7))} style={arrow(!isThisWeek)}><IconChevronRight size={16} /></button>
        <span style={{ flex: 1 }} />
        {!both && <span style={{ paddingRight: 10, whiteSpace: "nowrap" }}><b style={{ color: T.text }}>{mine.done}/{mine.planned}</b> done{(mine.milesPlanned > 0 || mine.milesDone > 0) && <> · <b style={{ color: T.text }}>{miles(mine.milesDone)}{mine.milesPlanned > 0 && `/${miles(mine.milesPlanned)}`}</b> mi</>}</span>}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "0 16px 12px" }}>
        {!both || !others.length ? (
          <>
            {mine.days.map((d) => d.date === today ? (
              <div key={d.date} style={{ margin: "8px 0", padding: 12, border: `1px solid ${T.accentDeep}`, borderRadius: 12, background: T.surface }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                  <span style={{ fontFamily: condensed, fontSize: 18, fontWeight: 700 }}>Today, {d.day} {dayLabel(d.date, { day: "numeric" })}</span>
                  {tracks.run && <button onClick={() => onLogRun(today)} style={{ ...quiet, height: 32, fontSize: 14 }}>+ Run</button>}
                </div>
                {d.items.length === 0 && <div style={{ fontSize: 14, color: T.soft }}>Rest day</div>}
                {d.items.map((s) => (
                  <div key={s.id} style={{ minHeight: 44, marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                    {s.done || s.kind === "other" ? item(s) : (
                      <>
                        {s.kind === "lift"
                          ? <button aria-label={`Mark ${s.label} done`} disabled={busy} onClick={() => onOpen(s)} style={{ flexShrink: 0, width: 44, height: 44, margin: "0 -13px", padding: 0, border: "none", background: "none", display: "flex", alignItems: "center", justifyContent: "center" }}><StatusDot status="open" /></button>
                          : <StatusDot status="open" />}
                        <span style={{ ...rowText, flex: 1, fontSize: 15, fontWeight: 600 }}>{s.label}</span>
                        {s.kind === "lift"
                          ? <button onClick={() => onStartLift(s)} style={{ flexShrink: 0, width: 116, height: 44, border: "none", background: T.accent, color: T.bg, fontSize: 15, fontWeight: 700, ...BTN_HERO, clipPath: notch(10) }}>Start</button>
                          : <button onClick={() => onOpen(s)} style={{ ...outline, flexShrink: 0, width: 116, padding: 0 }}>Log run</button>}
                      </>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div key={d.date} style={{ minHeight: 56, padding: "4px 0", boxSizing: "border-box", display: "grid", gridTemplateColumns: "44px minmax(0, 1fr)", alignItems: "center", borderBottom: `1px solid ${T.surface2}` }}>
                <div>
                  <div style={{ fontFamily: condensed, fontSize: 16, lineHeight: 1.15, fontWeight: 700 }}>{d.day}</div>
                  <div style={{ fontSize: 12, color: T.soft }}>{dayLabel(d.date, { day: "numeric" })}</div>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", columnGap: 12 }}>
                  {d.items.length ? d.items.map(item) : <span style={{ fontSize: 14, color: T.soft }}>Rest</span>}
                </div>
              </div>
            ))}
            {!isThisWeek && tracks.run && <button onClick={() => onLogRun(addDays(monday, 6))} style={{ ...quiet, marginTop: 4 }}>+ Log a run this week</button>}
          </>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: cols, columnGap: 10, padding: "4px 0 8px", borderBottom: `1px solid ${T.line}`, minWidth: "min-content" }}>
              <span />
              {program.people.map((p, k) => (
                <div key={p.id} style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 700 }}><span style={{ flexShrink: 0, width: 8, height: 8, borderRadius: 4, background: k ? colorFor(p.id) : T.accent }} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span></div>
                  <div style={{ fontSize: 12.5, color: T.soft }}>{all[k].done}/{all[k].planned} done, {miles(all[k].milesDone)} mi</div>
                </div>
              ))}
            </div>
            {mine.days.map((d, i) => (
              <div key={d.date} style={{ minHeight: 60, minWidth: "min-content", padding: "8px 0", boxSizing: "border-box", display: "grid", gridTemplateColumns: cols, columnGap: 10, alignItems: "center", borderBottom: `1px solid ${T.surface2}`, background: d.date === today ? T.surface : "none" }}>
                <div style={{ fontFamily: condensed, fontSize: 16, fontWeight: 700, color: d.date === today ? T.accent : T.text }}>{d.day}</div>
                {all.map((w, k) => (
                  <div key={program.people[k].id} style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
                    {w.days[i].items.map((s) => <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, color: s.done ? T.soft : T.text }}><StatusDot status={s.status} size={14} /><span style={rowText}>{s.label}</span></div>)}
                    {w.days[i].items.length === 0 && <span style={{ fontSize: 13, color: T.soft }}>Rest</span>}
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
      </div>
    </>
  );
}

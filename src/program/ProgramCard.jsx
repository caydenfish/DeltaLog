import { colorFor, displayName } from "../lib/social";
import { BTN_HERO, notch } from "../lib/buttons";
import { IconChevronRight } from "../Icons";
import { dayLabel, daysBetween, defaultShoe, dowOf, isLeadIn, miles, mondayOf, resolveWeek, shoeName, weekNumber } from "./plan";
import { T, StatusDot, outline, condensed, display } from "./ui";

// A day's dot on the week strip: missed beats open beats done.
const dayStatus = (all) => {
  // Something optional only shows when it's all there is.
  const items = all.some((s) => !s.optional) ? all.filter((s) => !s.optional || s.done) : all;
  return !items.length ? null : items.some((s) => s.status === "missed") ? "missed" : items.every((s) => s.done) ? "done" : items.every((s) => s.status === "skipped") ? "skipped" : "open";
};

// Home's Program card: where you are in the plan, what's on today and how
// everyone in it is doing this week.
export default function ProgramCard({ data, showPeople, onOpen, onStartLift, onLogRun }) {
  const { programs, invites, today, shoes } = data;
  if (!programs.length && !invites.length) return null;
  const box = { marginBottom: 16, padding: "14px 14px 12px", border: `1px solid ${T.line}`, borderRadius: 14, background: T.surface, color: T.text };
  return (
    <>
      {invites.map((i) => (
        <button key={i.program_id} onClick={() => onOpen()} style={{ ...box, width: "100%", display: "flex", alignItems: "center", gap: 10, borderColor: T.accent, fontFamily: "inherit", fontSize: 15, textAlign: "left" }}>
          <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600 }}>{displayName(i.from)}</b> added you to <b style={{ fontWeight: 600 }}>{i.name || "a program"}</b></span><IconChevronRight size={16} style={{ color: T.soft }} />
        </button>
      ))}
      {programs.map((p) => {
        const me = p.people[0];
        const monday = mondayOf(today);
        const weeks = p.people.map((x) => resolveWeek(x, monday, today));
        const week = weeks[0];
        const number = weekNumber(me.weeks, monday, p.goal_date);
        const out = p.goal_date ? daysBetween(today, p.goal_date) : null;
        const items = week.days[dowOf(today) - 1].items.filter((s) => !s.extra);
        const next = week.days.find((d) => d.date > today && d.items.length);
        return (
          <section key={p.id} aria-label={`Program: ${p.name || "My week"}`} style={box}>
            <button onClick={() => onOpen(p.id)} style={{ width: "100%", padding: 0, display: "flex", alignItems: "center", gap: 8, border: "none", background: "none", color: T.text, fontFamily: "inherit", textAlign: "left" }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontFamily: condensed, fontSize: 20, lineHeight: 1.2, fontWeight: 700, overflowWrap: "anywhere" }}>{p.name || "My week"}</span>
                <span style={{ fontSize: 13, color: T.soft }}>{number ? `Week ${number.n} of ${number.of}` : isLeadIn(me.weeks.find((w) => w.starts_on === monday)) ? "Lead-in" : "This week"}{week.milesPlanned > 0 && ` · ${miles(week.milesDone)} of ${miles(week.milesPlanned)} mi`}</span>
              </span>
              {out > 0 && <span style={{ textAlign: "right" }}><b style={{ display: "block", fontFamily: display, fontSize: 22, lineHeight: 1.1, color: T.accent }}>{out}</b><span style={{ fontSize: 12, color: T.soft }}>{out === 1 ? "day" : "days"} out</span></span>}
              <IconChevronRight size={16} style={{ color: T.soft }} />
            </button>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", margin: "12px 0 4px" }}>
              {week.days.map((d) => {
                const status = dayStatus(d.items);
                return (
                  <div key={d.date} style={{ padding: "5px 0 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 5, borderRadius: 8, background: d.date === today ? T.surface2 : "none", fontSize: 12, fontWeight: d.date === today ? 700 : 400, color: d.date === today ? T.text : T.soft }}>
                    {d.day}{status ? <StatusDot status={status} size={16} /> : <span role="img" aria-label="Rest" style={{ width: 8, height: 2, margin: "7px 0", background: T.line }} />}
                  </div>
                );
              })}
            </div>
            {items.length === 0 && <div style={{ padding: "8px 0 4px", fontSize: 14, color: T.soft }}>{today === p.goal_date ? <b style={{ color: T.accent }}>Today's the day</b> : <>Rest day{next && `. Next: ${next.items.map((s) => s.label).join(", ")} on ${dayLabel(next.date, { weekday: "long" })}`}</>}</div>}
            {items.map((s) => {
              const shoe = s.kind === "run" && !s.done && defaultShoe(shoes, s.run_type);
              return (
                <div key={s.id} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 10 }}>
                  <StatusDot status={s.status} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflowWrap: "anywhere", color: s.done ? T.soft : T.text }}>{s.label}{s.detail && <span style={{ display: "block", fontSize: 13, fontWeight: 400, color: T.soft }}>{s.detail}</span>}{shoe && <span style={{ display: "block", fontSize: 13, fontWeight: 400, color: T.soft }}>Wear {shoeName(shoe)}</span>}</span>
                  {!s.done && s.kind === "lift" && <button onClick={() => onStartLift(s)} style={{ flexShrink: 0, width: 104, height: 44, border: "none", background: T.accent, color: T.bg, fontSize: 15, fontWeight: 700, ...BTN_HERO, clipPath: notch(10) }}>Start</button>}
                  {!s.done && s.kind === "run" && <button onClick={() => onLogRun(s)} style={{ ...outline, flexShrink: 0, width: 104, padding: 0 }}>Log run</button>}
                </div>
              );
            })}
            {showPeople && p.people.length > 1 && (
              <div style={{ marginTop: 8, paddingTop: 8, display: "flex", flexDirection: "column", gap: 7, borderTop: `1px solid ${T.line}` }}>
                {p.people.map((x, i) => {
                  const w = weeks[i], color = i ? colorFor(x.id) : T.accent;
                  return (
                    <div key={x.id} style={{ display: "grid", gridTemplateColumns: "minmax(0, 72px) 1fr auto", alignItems: "center", gap: 10, fontSize: 13.5 }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.name}</span>
                      <span style={{ height: 6, borderRadius: 3, background: T.line }}><span style={{ display: "block", height: 6, width: `${w.planned ? Math.min(100, (w.done / w.planned) * 100) : 0}%`, borderRadius: 3, background: color }} /></span>
                      <span style={{ color: T.soft }}>{w.done} of {w.planned}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

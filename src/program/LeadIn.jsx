import { useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { KeypadForm, NumField } from "../run/Keypad";
import Science from "./Science";
import { LEAD_SCIENCE } from "./sources";
import { addDays, dayLabel, daysBetween, plannedMiles, miles, sessionDetail, sessionLabel } from "./plan";
import { leadIn, startingPoint } from "./writePlan";
import { T, Header, hero, quiet, section, display } from "./ui";

const big = { width: 110, height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 };

// Plans the days between now and a plan's first Monday.
export default function LeadIn({ data, start, first, tracks, sharingWith, onCancel, onApply }) {
  const { today, me } = data;
  const now = startingPoint(me.runs, today);
  const [weekly, setWeekly] = useState(String(now.weekly || Math.round(plannedMiles(first)) || ""));
  const [longest, setLongest] = useState(String(now.longest || ""));
  useBackLayer(1, onCancel, 40);
  const weeks = leadIn({ today, start, first, weekly: Number(weekly) || 0, longest: Number(longest) || 0, runs: me.runs, easyZone: me.settings.easy_zone || 2 });
  return (
    <>
      <Header title="BEFORE YOU START"><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <KeypadForm style={{ padding: "14px 16px 20px", display: "flex", flexDirection: "column", gap: 18 }} footer={<div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}` }}><button disabled={!weeks.length} onClick={() => onApply(weeks)} style={{ ...hero, opacity: weeks.length ? 1 : 0.5 }}>Add these days</button></div>}>
        <div style={{ fontSize: 14.5, lineHeight: 1.5, color: T.label }}>Your plan starts {dayLabel(start, { weekday: "long", month: "short", day: "numeric" })}. These {daysBetween(today, start)} days keep you moving and get you there fresh.</div>
        {tracks.run && (
          <div style={{ display: "flex", gap: 12 }}>
            <div><Label>Miles a week now</Label><NumField label="Miles a week now" value={weekly} onChange={setWeekly} max={3} placeholder="0" style={big} /></div>
            <div><Label>Longest run, last 30 days</Label><NumField label="Longest run in the last 30 days" value={longest} onChange={setLongest} decimals max={5} placeholder="0" style={big} /></div>
          </div>
        )}
        <LeadDays weeks={weeks} today={today} start={start} tracks={tracks} settings={me.settings} />
        {sharingWith && <div role="note" style={{ paddingLeft: 10, borderLeft: `3px solid ${T.amber}`, fontSize: 14, lineHeight: 1.45, color: T.label }}>{sharingWith} sees these days too, but the miles come from yours. Their long run should stop at their own longest.</div>}
        <Science title="Why it looks like this" items={LEAD_SCIENCE} />
      </KeypadForm>
    </>
  );
}

// One line per day from today to the start, rest days included.
export function LeadDays({ weeks, today, start, tracks, settings }) {
  const all = weeks.flatMap((w) => w.sessions.filter((s) => tracks[s.kind] !== false).map((s) => ({ ...s, date: addDays(w.starts_on, s.dow - 1) })));
  const days = Array.from({ length: daysBetween(today, start) }, (_, i) => addDays(today, i));
  const total = plannedMiles(all);
  return (
    <section>
      <h2 style={{ ...section, marginBottom: 2 }}>{total > 0 ? `${miles(total)} easy miles` : "Day by day"}</h2>
      {days.map((d) => {
        const items = all.filter((s) => s.date === d);
        return (
          <div key={d} style={{ minHeight: 44, padding: "6px 0", display: "grid", gridTemplateColumns: "84px minmax(0, 1fr)", alignItems: "center", borderBottom: `1px solid ${T.surface2}`, fontSize: 14.5 }}>
            <span style={{ fontSize: 13.5, color: T.soft }}>{dayLabel(d, { weekday: "short", month: "short", day: "numeric" })}</span>
            <span>{items.length ? items.map((s) => <span key={s.id} style={{ display: "block" }}>{sessionLabel(s)}{sessionDetail(s, settings) && <span style={{ display: "block", fontSize: 12.5, lineHeight: 1.4, color: T.soft }}>{sessionDetail(s, settings)}</span>}</span>) : <span style={{ color: T.soft }}>Rest</span>}</span>
          </div>
        );
      })}
    </section>
  );
}
const Label = ({ children }) => <div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>{children}</div>;

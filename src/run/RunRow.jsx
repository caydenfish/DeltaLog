import { DAYS, dayLabel, dowOf, exactMiles, formatPace, runLabel, isRace, settingsOn, zoneOf } from "../program/plan";
import { T } from "../program/ui";

const cut = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

// One run on one line: when, how far, what kind, pace.
export default function RunRow({ run: r, me, onOpen }) {
  const zone = zoneOf(r.avg_hr, settingsOn(me, r.date).hr_zones);
  return (
    <button onClick={() => onOpen(r)} style={{ width: "100%", minHeight: 44, padding: 0, display: "grid", gridTemplateColumns: "76px minmax(0, 1fr) auto", gap: 8, alignItems: "center", border: "none", borderBottom: `1px solid ${T.surface2}`, background: "none", color: T.text, fontFamily: "inherit", fontSize: 14, textAlign: "left" }}>
      <span style={{ fontSize: 13, color: T.soft, whiteSpace: "nowrap" }}>{DAYS[dowOf(r.date) - 1]}, {dayLabel(r.date)}</span>
      <span style={cut}><b style={{ fontWeight: 600 }}>{exactMiles(r.distance_mi)} mi</b> <span style={{ color: isRace(r) ? T.accent : T.soft }}>{r.race_name || runLabel(r.run_type).toLowerCase()}</span></span>
      <span style={{ whiteSpace: "nowrap" }}>{formatPace(r.duration_sec / r.distance_mi)} /mi{zone ? <span style={{ color: T.soft }}> · Z{zone}</span> : null}</span>
    </button>
  );
}

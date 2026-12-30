import { dayLabel, exactMiles, mondayOf } from "../program/plan";
import { T } from "../program/ui";

const BAR_H = 58;

// people: [{ id, color, weekMiles: [{ monday, miles }] }]
export default function MilesChart({ people, today }) {
  const top = Math.max(1, ...people.flatMap((p) => p.weekMiles.map((w) => w.miles)));
  const barW = people.length > 2 ? 36 : 40; // more people than fit scroll sideways
  return (
    <div style={{ overflowX: "auto" }}>
    <div style={{ display: "grid", columnGap: people.length > 2 ? 14 : 0, gridTemplateColumns: `repeat(${people[0].weekMiles.length}, minmax(${people.length * (barW + 2)}px, 1fr))` }}>
      {people[0].weekMiles.map((w, i) => (
        <div key={w.monday} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <div style={{ height: BAR_H + 20, display: "flex", alignItems: "flex-end", gap: people.length > 2 ? 2 : 4 }}>
            {people.map((p) => {
              const v = p.weekMiles[i].miles;
              return <div key={p.id} style={{ flexShrink: 0, width: barW, textAlign: "center", fontSize: 11.5, whiteSpace: "nowrap", color: T.text }}>{v ? exactMiles(v) : 0}<div style={{ height: v ? Math.max(2, (v / top) * BAR_H) : 1, marginTop: 2, borderRadius: "2px 2px 0 0", background: v ? p.color : T.line }} /></div>;
            })}
          </div>
          <span style={{ fontSize: 12, color: T.soft }}>{w.monday === mondayOf(today) ? "This wk" : dayLabel(w.monday)}</span>
        </div>
      ))}
    </div>
    </div>
  );
}

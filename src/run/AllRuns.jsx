import { useState } from "react";
import { exactMiles, dayLabel } from "../program/plan";
import { T, Header, outline, quiet, section } from "../program/ui";
import RunRow from "./RunRow";

const PAGE = 60;

// Every run, newest first, under month headings with that month's miles.
export default function AllRuns({ runs, zones, onOpen, onClose }) {
  const [shown, setShown] = useState(PAGE);
  const totals = new Map();
  for (const r of runs) totals.set(r.date.slice(0, 7), (totals.get(r.date.slice(0, 7)) || 0) + Number(r.distance_mi));
  const list = runs.slice(0, shown);
  return (
    <>
      <Header title="ALL RUNS"><button onClick={onClose} style={quiet}>Done</button></Header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 16px 24px" }}>
        {list.map((r, i) => {
          const month = r.date.slice(0, 7);
          return (
            <div key={r.id}>
              {(i === 0 || list[i - 1].date.slice(0, 7) !== month) && (
                <div style={{ marginTop: 14, paddingBottom: 4, display: "flex", alignItems: "baseline", justifyContent: "space-between", borderBottom: `1px solid ${T.line}` }}>
                  <h2 style={section}>{dayLabel(`${month}-01`, { month: "long", year: "numeric" })}</h2><span style={{ fontSize: 13.5, color: T.soft }}>{exactMiles(totals.get(month))} mi</span>
                </div>
              )}
              <RunRow run={r} zones={zones} onOpen={onOpen} />
            </div>
          );
        })}
        {runs.length > shown && <button onClick={() => setShown((n) => n + PAGE)} style={{ ...outline, width: "100%", marginTop: 12 }}>Show more</button>}
      </div>
    </>
  );
}

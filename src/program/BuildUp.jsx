import { useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { KeypadForm, NumField } from "../run/Keypad";
import { buildUp, miles, plannedMiles } from "./plan";
import { T, Header, Choices, hero, quiet, display } from "./ui";

const EASE = [{ key: 0, label: "Never" }, { key: 3, label: "Every 3rd" }, { key: 4, label: "Every 4th" }];
const TAPER = [{ key: 0, label: "None" }, { key: 1, label: "1 week" }, { key: 2, label: "2 weeks" }, { key: 3, label: "3 weeks" }];

// Fills in the long run, and the rest of the miles if wanted, across the
// whole plan, with lighter weeks.
export default function BuildUp({ weeks, onCancel, onApply }) {
  const long = weeks[0].sessions.find((s) => s.kind === "run" && s.run_type === "long");
  const [peak, setPeak] = useState("");
  const [most, setMost] = useState("");
  const total = plannedMiles(weeks[0].sessions), rest = total - long.distance_mi;
  const [ease, setEase] = useState(4);
  const [taper, setTaper] = useState(Math.min(2, Math.max(0, weeks.length - 2)));
  useBackLayer(1, onCancel, 40);
  const out = Number(peak) > 0 ? buildUp(weeks, { peak: Number(peak), most: Number(most || 0), ease, taper }) : null;
  const tooLow = Number(peak) > 0 && Number(most) > 0 && Number(most) <= Number(peak);
  const steep = out && out.growth > 10;

  return (
    <>
      <Header title="BUILD UP"><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <KeypadForm
        style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 18 }}
        footer={<div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}` }}><button disabled={!out} onClick={() => onApply(out.weeks)} style={{ ...hero, opacity: out ? 1 : 0.5 }}>Fill in {weeks.length} weeks</button></div>}
      >
        <div>
          <Label>Longest long run (mi)</Label>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <NumField label="Longest long run in miles" value={peak} onChange={setPeak} decimals max={5} placeholder="0" style={{ width: 120, height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 }} />
            <span style={{ fontSize: 14, color: T.soft }}>from {miles(long.distance_mi)} mi in the first week</span>
          </div>
        </div>
        {rest > 0 && (
          <div>
            <Label>Most miles in a week (optional)</Label>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <NumField label="Most miles in a week" value={most} onChange={setMost} decimals max={5} style={{ width: 120, height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 }} />
              <span style={{ fontSize: 14, lineHeight: 1.35, color: T.soft }}>{miles(total)} mi in the first week. Leave it empty to grow only the long run.</span>
            </div>
            {tooLow && <div role="alert" style={{ marginTop: 6, fontSize: 13.5, color: T.amber }}>This includes the long run, so it needs to be more than {miles(Number(peak))}.</div>}
          </div>
        )}
        <div><Label>Easier week</Label><Choices label="Easier week" options={EASE} value={ease} onChange={setEase} /></div>
        <div><Label>Taper before your date</Label><Choices label="Taper" options={TAPER.filter((t) => t.key <= weeks.length - 2)} value={taper} onChange={setTaper} /></div>
        {out && (
          <>
            <Curve weeks={out.weeks} />
            <div style={{ fontSize: 14, lineHeight: 1.45, color: steep ? T.amber : T.label }}>
              {out.growth > 0 ? `The long run grows about ${out.growth}% a step.` : "The long run doesn't grow."}
              {` The week goes from ${miles(total)} to ${miles(Math.max(...out.weeks.map((w) => plannedMiles(w.sessions))))} mi.`}
              {steep && " Past 10% is where a 2025 study of 5,205 runners saw more injuries. Start longer, start sooner or lower the peak."}
            </div>
          </>
        )}
        <div style={{ fontSize: 13, lineHeight: 1.5, color: T.soft }}>Tempo and interval runs hold steady while easy runs take the extra miles. Runs planned by time only change in easier weeks and the taper. Easier weeks cut every run by a quarter. A taper cuts miles by about half and keeps the same run types, which is what works best in studies (Bosquet, 2007). The last week leaves out the long run. Lifts stay as they are, and you can change any week after.</div>
      </KeypadForm>
    </>
  );
}

// Each week's miles, with the long run as the solid part.
export function Curve({ weeks }) {
  const total = weeks.map((w) => plannedMiles(w.sessions));
  const long = weeks.map((w) => w.sessions.find((s) => s.run_type === "long")?.distance_mi || 0);
  const top = Math.max(1, ...total);
  const tag = (i) => weeks.length <= 8 || i === 0 || total[i] === top;
  const key = (color, label) => <span style={{ display: "flex", alignItems: "center", gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: color }} />{label}</span>;
  return (
    <div>
      <div aria-label={`Miles by week: ${total.map(miles).join(", ")}. Long run: ${long.map(miles).join(", ")}`} role="img" style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 104 }}>
        {total.map((mi, i) => (
          <div key={i} style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: 11, color: T.soft, whiteSpace: "nowrap" }}>
            <span style={{ display: "inline-block", margin: "0 -12px" }}>{tag(i) ? miles(mi) : "\u00A0"}</span>
            <div style={{ height: ((mi - long[i]) / top) * 84, borderRadius: "2px 2px 0 0", background: T.accentDeep }} />
            <div style={{ height: (long[i] / top) * 84, background: T.accent }} />
          </div>
        ))}
      </div>
      <div style={{ marginTop: 6, display: "flex", gap: 16, fontSize: 12.5, color: T.soft }}>{key(T.accent, "Long run")}{key(T.accentDeep, "Everything else")}</div>
    </div>
  );
}
const Label = ({ children }) => <div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>{children}</div>;

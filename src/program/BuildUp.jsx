import { useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { KeypadForm, NumField } from "../run/Keypad";
import { buildUp, miles } from "./plan";
import { T, Header, Choices, hero, quiet, display } from "./ui";

const EASE = [{ key: 0, label: "Never" }, { key: 3, label: "Every 3rd" }, { key: 4, label: "Every 4th" }];
const TAPER = [{ key: 0, label: "None" }, { key: 1, label: "1 week" }, { key: 2, label: "2 weeks" }, { key: 3, label: "3 weeks" }];

// Fills in the long run (and lighter weeks) across the whole plan.
export default function BuildUp({ weeks, onCancel, onApply }) {
  const long = weeks[0].sessions.find((s) => s.kind === "run" && s.run_type === "long");
  const [peak, setPeak] = useState("");
  const [ease, setEase] = useState(4);
  const [taper, setTaper] = useState(Math.min(2, Math.max(0, weeks.length - 2)));
  useBackLayer(1, onCancel, 40);
  const out = Number(peak) > 0 ? buildUp(weeks, { peak: Number(peak), ease, taper }) : null;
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
        <div><Label>Easier week</Label><Choices label="Easier week" options={EASE} value={ease} onChange={setEase} /></div>
        <div><Label>Taper before your date</Label><Choices label="Taper" options={TAPER.filter((t) => t.key <= weeks.length - 2)} value={taper} onChange={setTaper} /></div>
        {out && (
          <>
            <Curve weeks={out.weeks} />
            <div style={{ fontSize: 14, lineHeight: 1.45, color: steep ? T.amber : T.label }}>
              {out.growth > 0 ? `The long run grows about ${out.growth}% a step.` : "The long run doesn't grow."}
              {steep && " Past 10% is where a 2025 study of 5,205 runners saw more injuries. Start longer, start sooner or lower the peak."}
            </div>
          </>
        )}
        <div style={{ fontSize: 13, lineHeight: 1.5, color: T.soft }}>Easier weeks cut every run by a quarter. A taper cuts miles by about half and keeps the same run types, which is what works best in studies (Bosquet, 2007). The last week leaves out the long run. Lifts stay as they are, and you can change any week after.</div>
      </KeypadForm>
    </>
  );
}

function Curve({ weeks }) {
  const long = weeks.map((w) => w.sessions.find((s) => s.run_type === "long")?.distance_mi || 0);
  const top = Math.max(...long);
  return (
    <div aria-label={`Long run by week: ${long.map(miles).join(", ")} miles`} role="img" style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 84 }}>
      {long.map((mi, i) => <div key={i} style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: 11, color: T.soft }}>{(weeks.length <= 10 || mi === top || i === 0) && mi > 0 ? miles(mi) : ""}<div style={{ height: Math.max(2, (mi / top) * 62), borderRadius: "2px 2px 0 0", background: mi ? T.accent : T.line }} /></div>)}
    </div>
  );
}
const Label = ({ children }) => <div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>{children}</div>;

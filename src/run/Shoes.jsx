import { useState } from "react";
import { toLocalDateStr } from "../lib/time";
import { getPrefs, setPref } from "../lib/prefs";
import { RUN_TYPES, dayLabel, exactMiles, racesFor, shoeName } from "../program/plan";
import { T, Choices, quiet, section } from "../program/ui";
import ShoeScreen from "./ShoeScreen";

const typesOf = (s) => RUN_TYPES.filter((t) => (s.default_for || []).includes(t.key)).map((t) => t.label);

// Pairs you still have, under headings by run type or by brand. Each shows
// once; one that covers several types gets them all in its heading. Pairs
// out of rotation stay under the same heading, after the others.
function sections(shoes, by) {
  const out = new Map();
  const rank = (s) => { const i = RUN_TYPES.findIndex((t) => (s.default_for || []).includes(t.key)); return i < 0 ? 99 : i; };
  const resting = (s) => (s.in_rotation === false ? 1 : 0);
  const brand = (s) => (s.brand || "").trim();
  const heading = (s) => (by === "brand" ? brand(s) || "Other" : typesOf(s).join(", ") || "Any run");
  const sorted = [...shoes].sort((a, b) => (by === "brand" ? !brand(a) - !brand(b) || brand(a).toLowerCase().localeCompare(brand(b).toLowerCase()) || resting(a) - resting(b) || shoeName(a).localeCompare(shoeName(b)) : rank(a) - rank(b) || resting(a) - resting(b)));
  // "brooks" and "Brooks " are one brand.
  for (const s of sorted) {
    const key = heading(s).toLowerCase();
    out.set(key, { label: out.get(key)?.label || heading(s), list: [...(out.get(key)?.list || []), s] });
  }
  return [...out.values()];
}

export default function Shoes({ user, data, reload }) {
  const { shoes, today } = data;
  const [open, setOpen] = useState(null); // null | "new" | shoe id
  const [by, setBy] = useState(() => getPrefs().shoesBy || "type");
  const [showGone, setShowGone] = useState(false);
  const active = shoes.filter((s) => !s.retired_at);
  const gone = shoes.filter((s) => s.retired_at).sort((a, b) => b.retired_at.localeCompare(a.retired_at));
  const current = shoes.find((s) => s.id === open) || null;

  const row = (s, sub) => {
    const used = Number(s.total_mi) / s.retire_at_mi, isGone = !!s.retired_at;
    const races = racesFor(s, data).length;
    // Under a brand heading the brand is already said.
    const title = !isGone && by === "brand" && s.brand && s.model ? s.model : shoeName(s);
    const small = [!isGone && s.in_rotation === false && "Not in rotation", s.color, s.name && s.name !== title ? `"${s.name}"` : null, races > 0 && `${races} race${races === 1 ? "" : "s"}`, sub].filter(Boolean).join(" · ");
    return (
      <button key={s.id} aria-label={`Open ${shoeName(s)}`} onClick={() => setOpen(s.id)} style={{ width: "100%", minHeight: 52, padding: "5px 0", display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 10, alignItems: "center", border: "none", borderBottom: `1px solid ${T.surface2}`, background: "none", color: T.text, fontFamily: "inherit", textAlign: "left", opacity: s.in_rotation === false && !isGone ? 0.75 : 1 }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14.5, fontWeight: 600, overflowWrap: "anywhere" }}>{title}</span>
          {small && <span style={{ display: "block", fontSize: 12.5, color: T.soft, overflowWrap: "anywhere" }}>{small}</span>}
          {!isGone && used >= 0.8 && <span style={{ display: "block", fontSize: 12.5, color: T.amber }}>{used >= 1 ? "Past the limit you set" : "Getting close to the limit you set"}</span>}
        </span>
        <span style={{ width: 104, textAlign: "right", fontSize: 13.5, color: T.soft }}>
          {isGone ? `${exactMiles(s.total_mi)} mi` : `${exactMiles(s.total_mi)} / ${s.retire_at_mi}`}
          {!isGone && <span style={{ display: "block", height: 5, marginTop: 5, borderRadius: 3, background: T.line }}><span style={{ display: "block", height: 5, width: `${Math.min(100, used * 100)}%`, borderRadius: 3, background: used >= 0.8 ? T.amber : T.soft }} /></span>}
        </span>
      </button>
    );
  };
  const head = (text) => <div style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: T.accent }}>{text}</div>;

  return (
    <section>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h2 style={section}>Shoes</h2>
        <button onClick={() => setOpen("new")} style={{ ...quiet, paddingRight: 0 }}>+ Add</button>
      </div>
      {active.length === 0 && <div style={{ fontSize: 13.5, color: T.soft }}>Add a pair to track its miles.</div>}
      {active.length > 1 && <Choices label="Group shoes by" options={[{ key: "type", label: "By run type" }, { key: "brand", label: "By brand" }]} value={by} onChange={(v) => { setBy(v); setPref("shoesBy", v); }} />}
      {sections(active, by).map(({ label, list }) => <div key={label}>{head(label)}{list.map((s) => row(s, by === "brand" ? typesOf(s).join(", ") : null))}</div>)}
      {gone.length > 0 && <button aria-expanded={showGone} onClick={() => setShowGone((v) => !v)} style={{ ...quiet, marginTop: 6, padding: 0, fontSize: 14 }}>{showGone ? "Hide retired/sold" : `Retired/sold (${gone.length})`}</button>}
      {showGone && gone.map((s) => row(s, `${s.retired_as === "sold" ? "Sold" : "Retired"} ${dayLabel(toLocalDateStr(s.retired_at), { month: "short", day: "numeric", year: "numeric" })}${s.retired_reason ? `: ${s.retired_reason}` : ""}`))}
      {(open === "new" || current) && <ShoeScreen key={open} user={user} shoe={current} shoes={shoes} races={current ? racesFor(current, data) : []} today={today} reload={reload} onClose={() => setOpen(null)} />}
    </section>
  );
}

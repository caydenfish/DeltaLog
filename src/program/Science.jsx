import { useState } from "react";
import { GRADES, SOURCES } from "./sources";
import { T, section } from "./ui";

// Rules with the reason and the study behind each, one tap away.
export default function Science({ title, items }) {
  const [open, setOpen] = useState(null);
  return (
    <section>
      <h2 style={{ ...section, marginBottom: 2 }}>{title}</h2>
      {items.map((r, i) => (
        <div key={r.title} style={{ borderBottom: `1px solid ${T.surface2}` }}>
          <button aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} style={{ width: "100%", minHeight: 48, padding: "6px 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, border: "none", background: "none", color: T.text, fontFamily: "inherit", fontSize: 14.5, textAlign: "left" }}>
            <span style={{ minWidth: 0 }}>{r.title}</span>
            <span style={{ flexShrink: 0, fontSize: 12, color: r.grade === "strong" ? T.greenText : r.grade === "some" ? T.accent : T.soft }}>{GRADES[r.grade]}</span>
          </button>
          {open === i && (
            <div style={{ padding: "0 0 12px", fontSize: 13.5, lineHeight: 1.5, color: T.label }}>
              {r.text}
              {r.sources.map((k) => <a key={k} href={SOURCES[k].url} target="_blank" rel="noreferrer" style={{ display: "block", marginTop: 6, fontSize: 12.5, color: T.accent }}>{SOURCES[k].cite}</a>)}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

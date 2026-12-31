import { useState } from "react";
import { IconCamera, IconImage } from "../Icons";
import { T, outline, quiet } from "../program/ui";
import { shrinkPhoto } from "./photo";

const half = { ...outline, flex: 1, minWidth: 0, boxSizing: "border-box", padding: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, cursor: "pointer" };

// Take or choose one photo. `url` is what's there now, `onPick` gets the
// new one already shrunk. `plain` leaves out the small preview.
export default function PhotoPick({ url, plain, busy, onPick, onRemove, onError }) {
  const [reading, setReading] = useState(false);
  const wait = busy || reading;
  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same photo can be picked again
    if (!file) return;
    setReading(true); onError(null);
    try { await onPick(await shrinkPhoto(file)); } catch (err) { onError(err.message); }
    setReading(false);
  }
  const chooser = (label, icon, more, style = half) => (
    <label style={{ ...style, opacity: wait ? 0.5 : 1 }}>
      {icon}{label}
      <input type="file" accept="image/*" aria-label={label} {...more} onChange={pick} disabled={wait} style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }} />
    </label>
  );
  if (!url) {
    return (
      <div style={{ position: "relative", display: "flex", gap: 8 }}>
        {chooser(wait ? "Adding…" : "Take photo", <IconCamera size={16} />, { capture: "environment" })}
        {chooser("Choose photo", <IconImage size={16} />)}
      </div>
    );
  }
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 6 }}>
      {!plain && <img src={url} alt="This run" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 4, border: `1px solid ${T.line}` }} />}
      {chooser(wait ? "Adding…" : "Change photo", null, {}, { ...quiet, marginLeft: plain ? -8 : 6, display: "flex", alignItems: "center", cursor: "pointer" })}
      <button type="button" onClick={onRemove} disabled={wait} style={quiet}>Remove</button>
    </div>
  );
}

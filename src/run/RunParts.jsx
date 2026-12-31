import { useState } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "../lib/backNav";
import { IconShare } from "../Icons";
import { dayLabel } from "../program/plan";
import { T, ErrorNote, outline, quiet } from "../program/ui";
import PhotoPick from "./PhotoPick";
import { newestFirst } from "./RunTab";
import useRunPhoto from "./useRunPhoto";

// Pieces shared by the two screens a saved run opens on: RunView, and
// RaceReport for races.

// The runs before and after this one.
export function RunNav({ run, runs, onOpen }) {
  const list = newestFirst(runs), i = list.findIndex((r) => r.id === run.id);
  const to = (r, text) => (r ? <button onClick={() => onOpen(r.id)} aria-label={`${r === list[i + 1] ? "Previous" : "Next"} run, ${dayLabel(r.date)}`} style={{ ...quiet, height: 40, margin: "0 -8px", fontSize: 14 }}>{text}</button> : <span />);
  if (list.length < 2) return null;
  return <div style={{ flexShrink: 0, display: "flex", justifyContent: "space-between" }}>{to(list[i + 1], `‹ ${list[i + 1] && dayLabel(list[i + 1].date)}`)}{to(list[i - 1], `${list[i - 1] && dayLabel(list[i - 1].date)} ›`)}</div>;
}

export const Notes = ({ children }) => (children ? <div style={{ flexShrink: 0, padding: 12, border: `1px solid ${T.line}`, borderRadius: 12, background: T.surface, fontSize: 14, lineHeight: 1.45, fontStyle: "italic", overflowWrap: "anywhere" }}>"{children}"</div> : null);

export function RunPhoto({ user, run }) {
  const { photo, busy, error, setError, add, remove } = useRunPhoto(user.id, run.id);
  const [open, setOpen] = useState(false);
  useBackLayer(open ? 1 : 0, () => setOpen(false), 40);
  return (
    <div style={{ flexShrink: 0 }}>
      <div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>Photo (only you can see it)</div>
      {photo && <button onClick={() => setOpen(true)} aria-label="See the whole photo" style={{ display: "block", width: "100%", padding: 0, border: "none", background: "none" }}><img src={photo} alt="This run" style={{ display: "block", width: "100%", height: 260, objectFit: "cover", borderRadius: 12, border: `1px solid ${T.line}`, boxSizing: "border-box" }} /></button>}
      {photo !== undefined && <PhotoPick url={photo} plain busy={busy} onPick={add} onRemove={remove} onError={setError} />}
      {error && <div style={{ marginTop: 6 }}><ErrorNote>{error}</ErrorNote></div>}
      {open && photo && createPortal(
        <button onClick={() => setOpen(false)} aria-label="Close photo" style={{ position: "fixed", inset: 0, zIndex: 2050, padding: 16, border: "none", background: "rgba(10,11,13,0.94)", display: "flex", alignItems: "center", justifyContent: "center" }}><img src={photo} alt="" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 8 }} /></button>,
        document.body,
      )}
    </div>
  );
}

// Pinned under the run.
export const ShareBar = ({ onShare }) => (
  <div style={{ flexShrink: 0, padding: "12px 16px calc(12px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}` }}>
    <button onClick={onShare} style={{ ...outline, width: "100%", height: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 7 }}><IconShare size={16} />Share as an image</button>
  </div>
);

import { useEffect, useState } from "react";
import { T } from "./lib/theme";
import { BTN_RADIUS, BTN_TEXT } from "./lib/buttons";
import { displayName, fetchFriends } from "./lib/social";
import { saveTemplateGroup, sendTemplates } from "./lib/templateGroups";
import { Avatar } from "./Friends";
import { IconCheck, IconX } from "./Icons";

const title = { flex: 1, minWidth: 0, fontFamily: "'Chakra Petch', sans-serif", fontSize: 21, fontWeight: 700, color: T.text, overflowWrap: "anywhere" };
const primary = { width: "100%", height: 50, border: "none", background: T.accent, color: T.bg, fontSize: 16, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS };
const row = { width: "100%", minHeight: 52, padding: "6px 0", display: "flex", alignItems: "center", gap: 12, border: "none", borderBottom: `1px solid ${T.line}`, background: "none", color: T.text, fontSize: 15, textAlign: "left" };

function Frame({ heading, onClose, children, footer }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", alignItems: "flex-end", justifyContent: "center", background: "rgba(10,11,13,0.78)" }}>
      <div role="dialog" aria-modal="true" aria-label={heading} onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, maxHeight: "88dvh", display: "flex", flexDirection: "column", background: T.bg, borderTop: `1px solid ${T.line}`, borderRadius: "18px 18px 0 0" }}>
        <div style={{ padding: "12px 6px 4px 16px", display: "flex", alignItems: "center" }}><span style={title}>{heading}</span><button onClick={onClose} aria-label="Close" style={{ width: 44, height: 44, border: "none", background: "none", color: T.dim }}><IconX size={15} /></button></div>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 16px 16px" }}>{children}</div>
        {footer && <div style={{ padding: "10px 16px calc(14px + env(safe-area-inset-bottom, 0px))", borderTop: `1px solid ${T.line}` }}>{footer}</div>}
      </div>
    </div>
  );
}
const Problem = ({ children }) => (children ? <div role="alert" style={{ margin: "10px 0", fontSize: 13.5, color: T.danger }}>{children}</div> : null);

// Names a group and picks what's in it. A template is in one group at a time.
export function GroupSheet({ userId, group, groups, templates, onClose, onSaved }) {
  const [name, setName] = useState(group?.name || "");
  const [ids, setIds] = useState(() => templates.filter((t) => group && t.group_id === group.id).map((t) => t.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const ready = name.trim() && ids.length > 0;
  async function save() {
    setBusy(true); setError(null);
    try { await saveTemplateGroup(userId, group, name.trim(), ids, templates); await onSaved(); } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <Frame heading={group ? "Edit group" : "New group"} onClose={onClose} footer={<button disabled={!ready || busy} onClick={save} style={{ ...primary, opacity: ready && !busy ? 1 : 0.5 }}>{busy ? "Saving…" : "Save group"}</button>}>
      <input aria-label="Group name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Half marathon block" style={{ width: "100%", height: 48, boxSizing: "border-box", padding: "0 12px", border: `1px solid ${T.line}`, borderRadius: BTN_RADIUS, background: T.surface, color: T.text, fontSize: 16 }} />
      <div style={{ margin: "16px 0 2px", fontSize: 13, color: T.dim }}>Templates in it</div>
      {templates.map((t) => {
        const on = ids.includes(t.id);
        const from = groups.find((g) => g.id === t.group_id && g.id !== group?.id);
        return (
          <button key={t.id} role="checkbox" aria-checked={on} onClick={() => setIds((l) => (on ? l.filter((x) => x !== t.id) : [...l, t.id]))} style={row}>
            <span aria-hidden="true" style={{ flexShrink: 0, width: 22, height: 22, border: `1.5px solid ${on ? T.accent : T.dim}`, borderRadius: 6, background: on ? T.accent : "none", color: T.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>{on && <IconCheck size={13} />}</span>
            <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{t.name}{from && <span style={{ display: "block", fontSize: 12.5, color: T.dim }}>{on ? "Moves from" : "In"} {from.name}</span>}</span>
          </button>
        );
      })}
      <Problem>{error}</Problem>
    </Frame>
  );
}

// Sends a copy of a template or a whole group to friends.
export function SendSheet({ group, template, count, onClose }) {
  const [friends, setFriends] = useState(null);
  const [sent, setSent] = useState([]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { fetchFriends().then((r) => setFriends(r.friends)).catch((e) => { setFriends([]); setError(e.message); }); }, []);
  async function send(f) {
    setBusy(f.user_id); setError(null);
    try { await sendTemplates(f.user_id, { group, template }); setSent((s) => [...s, f.user_id]); } catch (e) { setError(e.message); }
    setBusy(null);
  }
  return (
    <Frame heading={`Send ${(group || template).name}`} onClose={onClose} footer={<button onClick={onClose} style={{ ...primary, border: `1px solid ${T.line}`, background: T.surface, color: T.text }}>Done</button>}>
      <div style={{ marginBottom: 6, fontSize: 14, lineHeight: 1.45, color: T.dim }}>They get their own copy of {group ? `all ${count} templates, still grouped` : "it"}. Changes you make later stay yours. Exercises you made yourself aren't included.</div>
      {friends === null && <div style={{ padding: "12px 0", fontSize: 14, color: T.dim }}>Loading friends…</div>}
      {friends?.map((f) => (
        <div key={f.user_id} style={row}>
          <Avatar person={f} /><span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{displayName(f)}</span>
          {sent.includes(f.user_id) ? <span role="status" style={{ fontSize: 14, color: T.green }}>Sent</span>
            : <button disabled={!!busy} onClick={() => send(f)} aria-label={`Send to ${displayName(f)}`} style={{ height: 44, padding: "0 18px", border: "none", background: T.accent, color: T.bg, fontSize: 15, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{busy === f.user_id ? "Sending…" : "Send"}</button>}
        </div>
      ))}
      {friends?.length === 0 && !error && <div style={{ padding: "12px 0", fontSize: 14, lineHeight: 1.45, color: T.dim }}>You haven't added any friends yet. Tap the people icon on Home to add one.</div>}
      <Problem>{error}</Problem>
    </Frame>
  );
}

// What friends have sent, waiting at the top of the template list.
export function Incoming({ shares, busy, onRespond }) {
  return shares.map((s) => {
    const names = s.templates.map((t) => t.name).join(", ");
    return (
      <div key={s.id} style={{ marginBottom: 14, padding: 14, border: `1px solid ${T.accent}`, borderRadius: 12, background: T.surface }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: T.text }}>{displayName(s)} sent you {s.group_name || names}</div>
        <div style={{ margin: "2px 0 10px", fontSize: 13, lineHeight: 1.4, color: T.dim }}>{s.group_name ? `${s.templates.length} template${s.templates.length === 1 ? "" : "s"}: ${names}` : `${s.templates[0].exercises.length} exercises`}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button disabled={busy} onClick={() => onRespond(s, false)} style={{ flex: 1, height: 44, border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 15, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>No thanks</button>
          <button disabled={busy} onClick={() => onRespond(s, true)} style={{ flex: 1, height: 44, border: "none", background: T.accent, color: T.bg, fontSize: 15, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Add</button>
        </div>
      </div>
    );
  });
}

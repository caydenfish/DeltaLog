import { useEffect, useState } from "react";
import { displayName, fetchFriends } from "../lib/social";
import { Avatar } from "../Friends";
import { inviteToProgram, removeFromProgram } from "./api";
import { T, Header, ErrorNote, outline, quiet, section } from "./ui";

// Who's in a program. The owner adds friends and can take people out.
export default function People({ user, program, reload, onClose, onOpenFriends }) {
  const [friends, setFriends] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!program.isOwner) return;
    fetchFriends().then((r) => setFriends(r.friends)).catch((e) => { setFriends([]); setError(e.message); });
  }, [program.isOwner]);

  async function act(fn) {
    if (busy) return;
    setBusy(true); setError(null);
    try { await fn(); await reload(); setConfirming(null); } catch (e) { setError(e.message); }
    setBusy(false);
  }

  const inIt = new Set(program.members.map((m) => m.user_id));
  const available = (friends || []).filter((f) => !inIt.has(f.user_id));
  const row = { minHeight: 56, display: "flex", alignItems: "center", gap: 12, borderBottom: `1px solid ${T.surface2}` };
  const name = { flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflowWrap: "anywhere" };

  return (
    <>
      <Header title="PEOPLE"><button onClick={onClose} style={quiet}>Done</button></Header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "14px 16px 24px", display: "flex", flexDirection: "column", gap: 20 }}>
        <ErrorNote>{error}</ErrorNote>
        <section>
          <h2 style={section}>In {program.name || "this program"}</h2>
          {program.members.map((m) => {
            const self = m.user_id === user.id;
            const canRemove = program.isOwner && !self;
            return (
              <div key={m.user_id}>
                <div style={row}>
                  <Avatar person={m} />
                  <span style={name}>{self ? "You" : displayName(m)}
                    <span style={{ display: "block", fontSize: 13, fontWeight: 400, color: T.soft }}>{m.status === "invited" ? "Invited. They accept in Program" : m.user_id === program.owner_id ? "Made this program" : m.own_plan ? "On a separate plan" : "Follows the shared plan"}</span>
                  </span>
                  {canRemove && confirming !== m.user_id && (
                    <button disabled={busy} onClick={() => (m.status === "invited" ? act(() => removeFromProgram(program.id, m.user_id)) : setConfirming(m.user_id))} style={{ ...quiet, paddingRight: 0 }}>{m.status === "invited" ? "Cancel" : "Remove"}</button>
                  )}
                </div>
                {confirming === m.user_id && (
                  <div style={{ display: "flex", gap: 8, padding: "10px 0" }}>
                    <button onClick={() => setConfirming(null)} style={{ ...outline, flex: 1 }}>Keep</button>
                    <button disabled={busy} onClick={() => act(() => removeFromProgram(program.id, m.user_id))} style={{ ...outline, flex: 1, color: T.danger }}>Remove {m.first_name || "them"}</button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
        {program.isOwner ? (
          <section>
            <h2 style={section}>Add a friend</h2>
            <p style={{ margin: "4px 0 6px", fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>You share one plan. Either of you can change it, and you each tick off your own. Everyone sees each other's runs (with heart rate, zones and notes), finished lifts and any templates in the plan.</p>
            {friends === null && <div style={{ fontSize: 14, color: T.soft }}>Loading friends…</div>}
            {available.map((f) => (
              <div key={f.user_id} style={row}>
                <Avatar person={f} />
                <span style={name}>{displayName(f)}</span>
                <button disabled={busy} onClick={() => act(() => inviteToProgram(program.id, f.user_id))} style={{ ...outline, border: "none", background: T.accent, color: T.bg }} aria-label={`Add ${displayName(f)}`}>Add</button>
              </div>
            ))}
            {friends && available.length === 0 && <div style={{ margin: "6px 0 10px", fontSize: 14, color: T.soft }}>{friends.length ? "All your friends are already here." : "You haven't added any friends yet."}</div>}
            {friends && <button onClick={onOpenFriends} style={{ ...outline, width: "100%", marginTop: 12 }}>Find someone new</button>}
          </section>
        ) : <div style={{ fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>Only the person who made this program can add people. To leave it, open Edit.</div>}
      </div>
    </>
  );
}

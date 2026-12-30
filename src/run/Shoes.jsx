import { useState } from "react";
import { addShoe, retireShoe, updateShoe } from "../program/api";
import { T, Field, ErrorNote, input, outline, quiet, section } from "../program/ui";

const BLANK = { name: "", start: "", retire: "400" };

export default function Shoes({ user, shoes, reload }) {
  const [editing, setEditing] = useState(null); // null | "new" | shoe id
  const [form, setForm] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const active = shoes.filter((s) => !s.retired_at);
  const set = (k) => (e) => setForm({ ...form, [k]: k === "name" ? e.target.value : e.target.value.replace(/\D/g, "") });
  const retireAt = Number(form.retire);
  const valid = form.name.trim() && retireAt >= 50 && retireAt <= 2000;

  function open(shoe) {
    setError(null);
    setForm(shoe ? { name: shoe.name, start: String(Math.round(shoe.starting_mi)), retire: String(shoe.retire_at_mi) } : BLANK);
    setEditing(shoe ? shoe.id : "new");
  }
  async function run(fn) {
    setBusy(true); setError(null);
    try { await fn(); await reload(); setEditing(null); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  function save(e) {
    e.preventDefault();
    if (!valid || busy) return;
    const shoe = { name: form.name.trim(), starting_mi: Number(form.start || 0), retire_at_mi: retireAt };
    run(() => (editing === "new" ? addShoe(user.id, shoe) : updateShoe(editing, shoe)));
  }

  const editor = (
    <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 10, margin: "4px 0 10px", padding: 12, border: `1px solid ${T.line}`, borderRadius: 12, background: T.surface }}>
      <Field label="Name"><input value={form.name} maxLength={30} onChange={set("name")} placeholder="Daily pair" style={input} /></Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Field label="Miles already on them"><input value={form.start} onChange={set("start")} inputMode="numeric" maxLength={4} placeholder="0" style={input} /></Field>
        <Field label="Replace at (mi)"><input value={form.retire} onChange={set("retire")} inputMode="numeric" maxLength={4} style={input} /></Field>
      </div>
      <div style={{ fontSize: 12.5, lineHeight: 1.4, color: T.soft }}>Count only miles from before you logged runs here. Runs you log add up on their own.</div>
      <ErrorNote>{error}</ErrorNote>
      <div style={{ display: "flex", gap: 8 }}>
        {editing === "new"
          ? <button type="button" onClick={() => setEditing(null)} style={{ ...outline, flex: 1 }}>Cancel</button>
          : <button type="button" disabled={busy} onClick={() => run(() => retireShoe(editing))} style={{ ...outline, flex: 1 }}>Retire pair</button>}
        <button disabled={!valid || busy} style={{ ...outline, flex: 1, border: "none", background: T.accent, color: T.bg, opacity: valid && !busy ? 1 : 0.5 }}>Save</button>
      </div>
    </form>
  );

  return (
    <section>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h2 style={section}>Shoes</h2>
        <button onClick={() => (editing ? setEditing(null) : open(null))} style={{ ...quiet, paddingRight: 0 }}>{editing ? "Close" : "+ Add"}</button>
      </div>
      {active.length === 0 && !editing && <div style={{ fontSize: 13.5, color: T.soft }}>Add a pair to track its miles.</div>}
      {editing === "new" && editor}
      {active.map((s) => {
        const used = Number(s.total_mi) / s.retire_at_mi;
        return editing === s.id ? <div key={s.id}>{editor}</div> : (
          <div key={s.id}>
            <button aria-label={`Edit ${s.name}`} onClick={() => open(s)} style={{ width: "100%", minHeight: 44, padding: 0, display: "grid", gridTemplateColumns: "96px minmax(0, 1fr) auto", gap: 10, alignItems: "center", border: "none", background: "none", color: T.text, fontFamily: "inherit", fontSize: 13.5, textAlign: "left" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</span>
              <span style={{ height: 6, borderRadius: 3, background: T.line }}><span style={{ display: "block", height: 6, width: `${Math.min(100, used * 100)}%`, borderRadius: 3, background: used >= 0.8 ? T.amber : T.soft }} /></span>
              <span style={{ color: T.soft }}>{Math.round(s.total_mi)} / {s.retire_at_mi} mi</span>
            </button>
            {used >= 0.8 && <div style={{ marginTop: -6, paddingBottom: 6, fontSize: 12.5, color: T.amber }}>{used >= 1 ? "Past the limit you set. Time for a new pair." : "Getting close to the limit you set."}</div>}
          </div>
        );
      })}
    </section>
  );
}

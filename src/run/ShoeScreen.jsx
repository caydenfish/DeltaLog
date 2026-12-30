import { useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { toLocalDateStr } from "../lib/time";
import { BTN_RADIUS } from "../lib/buttons";
import { deleteShoeRace, letGoOfShoe, saveShoe, saveShoeRace, unretireShoe } from "../program/api";
import { dayLabel, exactMiles, miles, runLabel, shoeName } from "../program/plan";
import { T, TINT, Choices, ErrorNote, Field, Header, Overlay, display, hero, input, outline, quiet, section } from "../program/ui";
import { KeypadForm, NumField } from "./Keypad";
import { offeredRunTypes } from "./runTypes";
import TimeFields, { clockText, toFields, toSeconds } from "./TimeFields";

const Small = ({ children }) => <div style={{ marginBottom: 4, fontSize: 12.5, color: T.soft }}>{children}</div>;
const dateInput = { ...input, minWidth: 0, WebkitAppearance: "none", appearance: "none" };
const longDate = { month: "short", day: "numeric", year: "numeric" };
const Footer = ({ error, children }) => <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}><ErrorNote>{error}</ErrorNote>{children}</div>;
const body = { padding: "14px 16px 20px", display: "flex", flexDirection: "column", gap: 14 };

// One pair of shoes: its details, the races run in it, and retiring or
// selling it. `shoe` is null when adding a pair.
export default function ShoeScreen({ user, shoe, shoes, races, today, reload, onClose }) {
  const [step, setStep] = useState(null); // null | "gone" | { race }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useBackLayer(1, () => (step ? setStep(null) : onClose()), 45);
  async function run(fn, then) {
    if (busy) return;
    setBusy(true); setError(null);
    try { await fn(); await reload(); then?.(); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  const back = () => { setStep(null); setError(null); };
  const shared = { busy, error, setError };
  return (
    <Overlay>
      {/* Stays mounted underneath, so adding a race doesn't lose unsaved edits. */}
      <div style={{ display: step ? "none" : "contents" }}>
        <Details
          busy={busy} error={step ? null : error} shoe={shoe} shoes={shoes} races={races} onClose={onClose} onRace={(race) => { setError(null); setStep({ race }); }} onGone={() => { setError(null); setStep("gone"); }}
          onBringBack={() => run(() => unretireShoe(shoe.id))} onSave={(x) => run(() => saveShoe(user.id, shoe?.id || null, x, shoes.filter((s) => !s.retired_at)), onClose)}
        />
      </div>
      {step === "gone" && <GoneForm {...shared} shoe={shoe} today={today} onCancel={back} onSave={(x) => run(() => letGoOfShoe(shoe.id, x), back)} />}
      {step?.race !== undefined && <RaceForm {...shared} race={step.race} today={today} onCancel={back} onSave={(x) => run(() => saveShoeRace(user.id, shoe.id, step.race?.id, x), back)} onDelete={() => run(() => deleteShoeRace(step.race.id), back)} />}
    </Overlay>
  );
}

function Details({ shoe, shoes, races, busy, error, onClose, onRace, onGone, onBringBack, onSave }) {
  const [form, setForm] = useState(() => ({
    brand: shoe?.brand || "", model: shoe?.model || "", color: shoe?.color || "", name: shoe?.name || "", notes: shoe?.notes || "",
    start: shoe ? String(Number(shoe.starting_mi)) : "", retire: String(shoe?.retire_at_mi || 400), types: shoe?.default_for || [], rotation: shoe?.in_rotation !== false,
  }));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const gone = !!shoe?.retired_at;
  const retireAt = Number(form.retire);
  const named = form.brand.trim() || form.model.trim() || form.name.trim();
  const valid = named && retireAt >= 50 && retireAt <= 2000;
  // Each run type has one default pair, so say which one it moves from.
  const taken = form.types.map((t) => [t, shoes.find((s) => s.id !== shoe?.id && !s.retired_at && (s.default_for || []).includes(t))]).filter(([, s]) => s).map(([t, s]) => `${runLabel(t)} moves here from ${shoeName(s)}`);
  function save() {
    const text = (k) => form[k].trim() || null;
    onSave({ name: text("name"), brand: text("brand"), model: text("model"), color: text("color"), notes: form.notes.trim(), starting_mi: Math.round(Number(form.start || 0) * 100) / 100, retire_at_mi: retireAt, default_for: form.types, in_rotation: form.rotation });
  }
  const pill = (on) => ({ height: 44, padding: 0, border: `1px solid ${on ? T.accent : T.control}`, borderRadius: BTN_RADIUS, background: on ? TINT : T.surface, color: T.text, fontFamily: "inherit", fontSize: 13.5, whiteSpace: "nowrap" });

  return (
    <>
      <Header title={shoe ? "SHOES" : "ADD SHOES"}><button onClick={onClose} style={quiet}>Cancel</button></Header>
      <KeypadForm style={body} footer={<Footer error={error}><button onClick={save} disabled={!valid || busy} style={{ ...hero, opacity: valid && !busy ? 1 : 0.5 }}>{busy ? "Saving…" : "Save"}</button></Footer>}>
        {shoe && (
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, overflowWrap: "anywhere" }}>{shoeName(shoe)}</div>
            <div style={{ marginTop: 2, fontSize: 14, color: T.soft }}><b style={{ fontFamily: display, fontSize: 17, color: T.text }}>{exactMiles(shoe.total_mi)}</b>{gone ? " mi" : ` of ${shoe.retire_at_mi} mi`}</div>
          </div>
        )}
        {gone && (
          <div style={{ padding: 12, border: `1px solid ${T.line}`, borderRadius: 12, background: T.surface }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{shoe.retired_as === "sold" ? "Sold" : "Retired"} {dayLabel(toLocalDateStr(shoe.retired_at), longDate)}</div>
            {shoe.retired_reason && <div style={{ marginTop: 2, fontSize: 14, lineHeight: 1.4, color: T.label, overflowWrap: "anywhere" }}>{shoe.retired_reason}</div>}
            <div style={{ marginTop: 10, display: "flex", gap: 8 }}><button onClick={onGone} style={{ ...outline, flex: 1 }}>Change</button><button onClick={onBringBack} disabled={busy} style={{ ...outline, flex: 1 }}>Bring back</button></div>
          </div>
        )}
        {shoe && (
          <section>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><h2 style={section}>Races</h2><button onClick={() => onRace(null)} style={{ ...quiet, paddingRight: 0 }}>+ Add race</button></div>
            {races.length === 0 && <div style={{ fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>None yet. Runs you log as a race in this pair show up here too.</div>}
            {races.map((r) => {
              const inner = (
                <>
                  <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 14.5, fontWeight: 600, overflowWrap: "anywhere" }}>{r.name}</span><span style={{ fontSize: 13, color: T.soft }}>{dayLabel(r.date, longDate)}{r.distance_mi ? `, ${miles(r.distance_mi)} mi` : ""}{r.logged ? ", from your runs" : ""}</span></span>
                  <b style={{ fontFamily: display, fontSize: 17 }}>{clockText(r.duration_sec)}</b>
                </>
              );
              const row = { width: "100%", minHeight: 52, padding: "6px 0", display: "flex", alignItems: "center", gap: 10, border: "none", borderBottom: `1px solid ${T.surface2}`, background: "none", color: T.text, fontFamily: "inherit", textAlign: "left" };
              return r.logged ? <div key={r.id} style={row}>{inner}</div> : <button key={r.id} aria-label={`Edit ${r.name}`} onClick={() => onRace(r)} style={row}>{inner}</button>;
            })}
          </section>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="Brand"><input value={form.brand} maxLength={30} onChange={set("brand")} placeholder="Nike" style={input} /></Field>
          <Field label="Model"><input value={form.model} maxLength={40} onChange={set("model")} placeholder="Pegasus 41" style={input} /></Field>
        </div>
        <Field label="Color"><input value={form.color} maxLength={30} onChange={set("color")} style={input} /></Field>
        <div>
          <Small>Default for</Small>
          <div role="group" aria-label="Default for" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {offeredRunTypes(shoe?.default_for).map((t) => { const on = form.types.includes(t.key); return <button key={t.key} type="button" aria-pressed={on} onClick={() => setForm((f) => ({ ...f, types: on ? f.types.filter((x) => x !== t.key) : [...f.types, t.key] }))} style={pill(on)}>{t.label}</button>; })}
          </div>
          {taken.length > 0 && <div style={{ marginTop: 4, fontSize: 12.5, color: T.soft }}>{taken.join(", ")}</div>}
        </div>
        {!gone && (
          <div>
            <Small>Rotation</Small>
            <Choices label="Rotation" options={[{ key: true, label: "In rotation" }, { key: false, label: "Not right now" }]} value={form.rotation} onChange={(v) => setForm((f) => ({ ...f, rotation: v }))} />
            {!form.rotation && <div style={{ marginTop: 4, fontSize: 12.5, color: T.soft }}>Won't come up when you log a run.</div>}
          </div>
        )}
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div><Small>Miles already on them</Small><NumField label="Miles already on them" value={form.start} onChange={(v) => setForm((f) => ({ ...f, start: v }))} decimals max={7} placeholder="0" /></div>
            <div><Small>Replace at (mi)</Small><NumField label="Replace at, in miles" value={form.retire} onChange={(v) => setForm((f) => ({ ...f, retire: v }))} max={4} /></div>
          </div>
          <div style={{ marginTop: 6, fontSize: 12.5, lineHeight: 1.4, color: T.soft }}>Count only miles from before you logged runs here. Runs you log add up on their own.</div>
        </div>
        <Field label="Nickname (optional)"><input value={form.name} maxLength={30} onChange={set("name")} style={input} /></Field>
        <Field label="Notes"><textarea value={form.notes} maxLength={500} rows={2} onChange={set("notes")} style={{ ...input, height: "auto", padding: "10px 12px", lineHeight: 1.4, resize: "vertical" }} /></Field>
        {shoe && !gone && <button onClick={onGone} style={{ ...outline, width: "100%" }}>Retire or sell</button>}
      </KeypadForm>
    </>
  );
}

function GoneForm({ shoe, today, busy, error, setError, onCancel, onSave }) {
  const [as, setAs] = useState(shoe.retired_as || "retired");
  const [date, setDate] = useState(shoe.retired_at ? toLocalDateStr(shoe.retired_at) : today);
  const [reason, setReason] = useState(shoe.retired_reason || "");
  const sold = as === "sold";
  const save = () => (!date || date > today ? setError("Pick today or an earlier day.") : onSave({ as, date, reason: reason.trim() || null }));
  return (
    <>
      <Header title={shoe.retired_at ? "RETIRED OR SOLD" : "RETIRE OR SELL"}><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", ...body }}>
        <div style={{ fontSize: 15, fontWeight: 600, overflowWrap: "anywhere" }}>{shoeName(shoe)}, {exactMiles(shoe.total_mi)} mi</div>
        <Choices label="Retired or sold" options={[{ key: "retired", label: "Retired" }, { key: "sold", label: "Sold" }]} value={as} onChange={setAs} />
        <Field label={sold ? "Date sold" : "Date retired"}><input type="date" value={date} max={today} onChange={(e) => { setDate(e.target.value); setError(null); }} style={dateInput} /></Field>
        <Field label={sold ? "Why, or who to (optional)" : "Why (optional)"}><textarea value={reason} maxLength={200} rows={2} onChange={(e) => setReason(e.target.value)} placeholder={sold ? "Too narrow, sold on eBay" : "Cushioning is gone"} style={{ ...input, height: "auto", padding: "10px 12px", lineHeight: 1.4, resize: "vertical" }} /></Field>
        <div style={{ fontSize: 13, lineHeight: 1.45, color: T.soft }}>Its miles, runs and races stay. It moves under Retired/sold, and you can bring it back.</div>
      </div>
      <Footer error={error}><button onClick={save} disabled={busy} style={{ ...hero, opacity: busy ? 0.5 : 1 }}>{busy ? "Saving…" : "Save"}</button></Footer>
    </>
  );
}

const DISTANCES = [["5K", 3.11], ["10K", 6.21], ["Half", 13.11], ["Marathon", 26.22]].map(([label, key]) => ({ key, label }));
function RaceForm({ race, today, busy, error, setError, onCancel, onSave, onDelete }) {
  const [name, setName] = useState(race?.name || "");
  const [date, setDate] = useState(race?.date || "");
  const [distance, setDistance] = useState(race?.distance_mi ? String(Number(race.distance_mi)) : "");
  const [time, setTime] = useState(() => toFields(race?.duration_sec));
  const [confirming, setConfirming] = useState(false);
  function save() {
    const sec = toSeconds(time);
    if (!name.trim()) return setError("Add the race's name.");
    if (!date || date > today) return setError("Pick the day of the race.");
    if (!sec || Number(time.s || 0) > 59) return setError("Add your finish time. Seconds go up to 59.");
    onSave({ name: name.trim(), date, distance_mi: Number(distance) > 0 ? Math.round(Number(distance) * 100) / 100 : null, duration_sec: sec });
  }
  return (
    <>
      <Header title={race ? "EDIT RACE" : "ADD RACE"}><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <KeypadForm onChange={() => setError(null)} style={body} footer={<Footer error={error}><button onClick={save} disabled={busy} style={{ ...hero, opacity: busy ? 0.5 : 1 }}>{busy ? "Saving…" : "Save race"}</button></Footer>}>
        <Field label="Race"><input value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setError(null); }} placeholder="Colorado Half Marathon" style={input} /></Field>
        <Field label="Date"><input type="date" aria-label="Race date" value={date} max={today} onChange={(e) => { setDate(e.target.value); setError(null); }} style={dateInput} /></Field>
        <div>
          <Small>Distance (mi, optional)</Small>
          <Choices label="Common distances" options={DISTANCES} value={Number(distance)} onChange={(d) => setDistance(String(d))} />
          <div style={{ marginTop: 6 }}><NumField label="Race distance in miles" value={distance} onChange={setDistance} decimals max={6} /></div>
        </div>
        <div><Small>Finish time (h : min : sec)</Small><div style={{ maxWidth: 240 }}><TimeFields value={time} onChange={setTime} /></div></div>
        <div style={{ fontSize: 13, lineHeight: 1.45, color: T.soft }}>This is a record only, so it doesn't add miles to the pair.</div>
        {race && (confirming
          ? <div style={{ display: "flex", gap: 8 }}><button onClick={() => setConfirming(false)} style={{ ...outline, flex: 1 }}>Keep it</button><button onClick={onDelete} disabled={busy} style={{ ...outline, flex: 1, color: T.danger }}>Delete race</button></div>
          : <button onClick={() => setConfirming(true)} style={{ ...quiet, alignSelf: "flex-start", padding: 0, fontSize: 14 }}>Delete race</button>)}
      </KeypadForm>
    </>
  );
}

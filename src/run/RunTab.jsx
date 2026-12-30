import { InlineLoading } from "../LoadingSpinner";
import { allRaces } from "../program/raceReport";
import { defaultShoe, progressFor, shoeName, todaysSessions } from "../program/plan";
import { T, ErrorNote, Header, hero, outline, quiet, section } from "../program/ui";
import MilesChart from "./MilesChart";
import RunRow from "./RunRow";
import Shoes from "./Shoes";

const RECENT = 3;
export const newestFirst = (runs) => [...runs].sort((a, b) => b.date.localeCompare(a.date) || (b.started_at || b.created_at || "").localeCompare(a.started_at || a.created_at || ""));

// Everything about running, whether or not it's part of a program.
export default function RunTab({ user, training, onLogRun, onAllRuns, onRaces }) {
  const { data, error, reload } = training;

  if (!data) {
    return (
      <>
        <Header title="RUN" />
        {error
          ? <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}><ErrorNote>{error}</ErrorNote><button onClick={reload} style={outline}>Try again</button></div>
          : <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><InlineLoading /></div>}
      </>
    );
  }
  const { me, today, shoes, programs } = data;
  const runs = newestFirst(me.runs);
  const planned = todaysSessions(programs, today).find((s) => s.kind === "run" && !s.done);
  const plannedShoe = planned && defaultShoe(shoes, planned.run_type);

  return (
    <>
      <Header title="RUN" />
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "16px 16px 24px", display: "flex", flexDirection: "column", gap: 22 }}>
        <ErrorNote>{error}</ErrorNote>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button onClick={() => onLogRun({ date: today, session: planned || null, run: null })} style={hero}>Log run</button>
          {planned && <div style={{ textAlign: "center", fontSize: 13.5, color: T.soft }}>Planned today: <b style={{ color: T.text }}>{planned.label}</b>{plannedShoe && <> in {shoeName(plannedShoe)}</>}</div>}
        </div>
        {runs.length > 0 && (
          <section>
            <h2 style={{ ...section, marginBottom: 8 }}>Weekly miles</h2>
            <MilesChart today={today} people={[{ id: me.id, color: T.accent, weekMiles: progressFor(me, today).weekMiles }]} />
          </section>
        )}
        <section>
          <h2 style={section}>Recent runs</h2>
          {runs.length === 0 && <div style={{ marginTop: 4, fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>None yet. Log any run here. If it's in your program, it ticks off there too.</div>}
          {runs.slice(0, RECENT).map((r) => <RunRow key={r.id} run={r} me={me} onOpen={(run) => onLogRun({ date: run.date, session: null, run })} />)}
          {runs.length > RECENT && <button onClick={onAllRuns} style={{ ...quiet, height: 40, padding: 0, fontSize: 14 }}>All {runs.length.toLocaleString()} runs</button>}
        </section>
        <button onClick={onRaces} style={{ ...outline, width: "100%", flexShrink: 0 }}>{allRaces(me, data.races).length ? `Races (${allRaces(me, data.races).length})` : "Races"}</button>
        <Shoes user={user} data={data} reload={reload} />
      </div>
    </>
  );
}

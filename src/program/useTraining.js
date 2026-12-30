import { useCallback, useEffect, useMemo, useState } from "react";
import { loadTraining } from "./api";
import { onlyTracked } from "./plan";

// One load shared by Home, Run and Program, so they never disagree. Your
// own part leaves out anything switched off; `rawWeeks` keeps the full
// plan so editing doesn't drop hidden sessions.
export function useTraining(userId, tracks) {
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState(null);
  const reload = useCallback(async () => {
    setError(null);
    try { setRaw(await loadTraining(userId)); } catch (e) { setError(e.message); }
  }, [userId]);
  useEffect(() => { reload(); }, [reload]);
  const { lift, run } = tracks;
  const data = useMemo(() => raw && {
    ...raw,
    me: onlyTracked(raw.me, { lift, run }),
    programs: raw.programs.map((p) => ({ ...p, rawWeeks: p.people[0].weeks, people: [onlyTracked(p.people[0], { lift, run }), ...p.people.slice(1)] })),
  }, [raw, lift, run]);
  return { data, error, reload };
}

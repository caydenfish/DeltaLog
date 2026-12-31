import { useState, useEffect } from "react";
import { fetchExercises } from "./lib/queries";
import { getSplits } from "./lib/splits";
import { muscleLabel, genericBucket, resolveMuscle } from "./lib/muscleTaxonomy";
import { getPrefs } from "./lib/prefs";
import { InlineLoading } from "./LoadingSpinner";
import { themed } from "./lib/theme";

import { BTN_RADIUS } from "./lib/buttons";
const T = themed({
  bg: "#121418",
  surface: "#1B1E23",
  surface2: "#24282E",
  line: "#2F343B",
  text: "#E6E3D9",
  dim: "#8F949C",
  accent: "#C4A35A",
  danger: "#D0614C",
  accentDeep: "#8A6F33",
  spruce: "#3F6E55",
});

// Builds the per-split muscle breakdown from the actual exercise library
// rather than the full taxonomy table wholesale. Two reasons: (1) the
// taxonomy table's generic_group is the only correctly-current mapping
// (bucket names embedded directly in SPLITS/MUSCLE_COLORS have been the
// source of drift before), and (2) restricting to primary-muscle tags
// only keeps the list to what someone would actually call a "primary
// muscle" for that split -- pulling in secondary/stabilizer tags (e.g.
// Serratus Anterior, Rotator Cuff) would pad every split with muscles
// nobody thinks of as the target.
function SplitBreakdown() {
  const [perSplit, setPerSplit] = useState(null); // null = still loading

  useEffect(() => {
    let cancelled = false;
    fetchExercises()
      .then((lib) => {
        if (cancelled) return;
        // Keyed by the label at the person's own tier, so Region mode
        // lists "Upper Chest" once instead of once per anatomical head,
        // and Category/Region mode never shows an Anatomy name.
        const mode = getPrefs().muscleNameMode;
        const byLabel = new Map(); // label -> { label, generic }
        for (const ex of lib) {
          for (const raw of ex.rawPrimaryMuscles || []) {
            if (!resolveMuscle(raw)) continue;
            const label = muscleLabel(raw, mode);
            if (!byLabel.has(label)) byLabel.set(label, { label, generic: genericBucket(raw) });
          }
        }
        const result = {};
        for (const [name, buckets] of Object.entries(getSplits())) {
          result[name] = [...byLabel.values()]
            .filter((e) => buckets.includes(e.generic))
            .sort((a, b) => a.label.localeCompare(b.label));
        }
        setPerSplit(result);
      })
      .catch(() => { if (!cancelled) setPerSplit({}); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        How your weekly training is divided by muscle group or movement pattern. These are the same splits available as quick filters when picking exercises — tap Filters in any exercise picker to jump straight to one. Only muscles the exercise library tags as a primary target somewhere in that split are listed; a muscle can appear under more than one split (e.g. Shoulders under both Push and Pull) when it's a primary target on both sides.
      </div>
      {!perSplit && <InlineLoading size={16} padding="0" />}
      {perSplit && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {Object.entries(perSplit).map(([name, entries]) => (
            <div key={name} style={{ background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 10, padding: 10 }}>
              <div style={{ color: T.text, fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{name}</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {entries.length === 0 && <span style={{ fontSize: 11, color: T.dim }}>No primary-muscle data yet.</span>}
                {entries.map((e) => (
                  <span key={e.label} style={{ fontSize: 11, fontWeight: 600, color: T.text, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 999, padding: "3px 9px" }}>{e.label}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Grouped so beginners can scan by category instead of one long list.
// Keep entries short — this is a quick-reference, not a textbook.
const SECTIONS = [
  {
    title: "Training Concepts",
    items: [
      {
        term: "RIR (Reps in Reserve)",
        body: "How many more reps you could have done before failure. RIR 2 means you stopped with 2 good reps left in the tank. Most working sets in DeltaLog target RIR 1–3.",
      },
      {
        term: "RPE (Rate of Perceived Exertion)",
        body: "A 1–10 scale for how hard a set felt, with 10 being max effort. RPE and RIR describe the same idea from opposite directions — RPE 9 is roughly the same as RIR 1.",
      },
      {
        term: "Progressive Overload",
        body: "Gradually increasing the demand on your muscles over time — more weight, more reps, more sets, or better form — so they're forced to keep adapting. It's the core driver of long-term strength and muscle gain.",
      },
      {
        term: "Hypertrophy",
        body: "Muscle growth in size. Hypertrophy training typically uses moderate weight, higher reps (roughly 6–20), and stops a couple reps shy of failure.",
      },
      {
        term: "Volume",
        body: "The total amount of work done for a muscle, usually counted in hard sets per week. More volume generally drives more growth, up to a point where recovery becomes the limit.",
      },
      {
        term: "Failure",
        body: "The point in a set where you physically cannot complete another rep with good form. Training to failure isn't required every set — it's one tool, not the only one.",
      },
      {
        term: "Deload",
        body: "A planned week of reduced volume or intensity that lets your body recover before fatigue starts hurting performance. Usually done every 4–8 weeks of hard training.",
      },
      {
        term: "Mind-Muscle Connection",
        body: "Deliberately focusing on the target muscle while it works, rather than just moving the weight. Can improve how well a muscle is activated during a lift.",
      },
    ],
  },
  {
    title: "Movement & Programming",
    items: [
      {
        term: "Compound Exercise",
        body: "A movement that works multiple joints and muscle groups at once, like a squat or bench press. Efficient for building overall strength.",
      },
      {
        term: "Isolation Exercise",
        body: "A movement that targets one joint and mostly one muscle, like a bicep curl or leg extension. Useful for bringing up a specific muscle.",
      },
      {
        term: "Superset",
        body: "Two exercises performed back-to-back with no rest in between, then rested as a pair. Saves time and can add extra fatigue to a muscle group.",
      },
      {
        term: "Working Set",
        body: "A set that's hard enough to count toward your training goal, as opposed to a warm-up set. Warm-ups don't count toward volume.",
      },
      {
        term: "Split",
        body: <SplitBreakdown />,
        // A function, not a plain string: SECTIONS is a module-level
        // constant evaluated once at import time, before the splits
        // cache has necessarily loaded from the DB (and before any admin
        // edit made later in the session). Computing this lazily at
        // filter-time instead keeps search in sync with live edits.
        searchText: () => `push pull legs upper lower full body ${Object.values(getSplits()).flat().join(" ")}`,
      },
      {
        term: "Primary / Secondary Muscle",
        body: "The primary muscle does most of the work in an exercise; secondary muscles assist. A bench press primarily hits chest, with triceps and shoulders as secondary.",
      },
    ],
  },
  {
    title: "Program & Targets",
    items: [
      {
        term: "Program",
        body: "A plan you write yourself: lifts, runs and anything else, on the days you choose. It covers every week up to your date, or repeats one week if you don't set a date. Changing it never rewrites past weeks. What you log links to it by itself: same day first, and if you missed a session, the same kind of run or workout on another day that week makes it up. A different kind shows as an extra and leaves the planned one open. Anything else, tap to tick it off.",
      },
      {
        term: "People In A Program",
        body: "Add friends to any program you made. You all follow one plan: anyone in it can change it, the change shows up for everybody, and you each tick off your own sessions. Lifts open the same template for all of you, with your own weights and history. To go your own way, open Edit and make a separate plan. Everyone sees each other's runs (including heart rate, zones and notes), finished lifts and any templates in the plan, but not body weight or workout notes. Anyone can leave, the person who made it can remove people, and unfriending someone takes you out of each other's programs.",
      },
      {
        term: "Template Groups",
        body: "Put templates that belong together, like one training cycle, in a group. You can send a whole group to a friend, and they get their own copy. Exercises you made yourself aren't included in what they get.",
      },
      {
        term: "Streaks",
        body: "Your day streak counts days with a lift or a run. One rest day between two doesn't break it; two in a row does. The week streak counts weeks, Monday to Sunday, with at least 2 sessions.",
      },
      {
        term: "Planning to a Date",
        body: "Give a program a race or goal date, set a typical week, and it fills every week up to that date. Tap any week to change it, then choose just that week or that week and later ones. Just grow the miles raises the long run, and the easy runs if you want, a little each step, with easier weeks and a taper. A run can be planned by distance or time, in a heart rate zone. Sessions marked optional never count as missed.",
      },
      {
        term: "Building A Running Plan",
        body: "Under Program, Build it for me asks for your race, your current miles, your longest recent run and your week, then writes every week to race day. The long run never goes over 10% past your longest in the last 4 weeks. Most running stays easy, hard runs start small, every 4th week is lighter, miles taper before the race, and hard runs stay clear of leg day where your week allows. Tap any reason on the plan to see its source and how strong the evidence is. If you miss time, open Edit and use Rebuild the runs to start again from where you are. It's general guidance, not medical advice.",
      },
      {
        term: "Projected Time & Goals",
        body: "Under Progress in a program with a race date. The projection comes from your best zone test or named race in the last 8 weeks, never from easy runs. It's shown as a range because predictions like this are typically off by about 4%. Race day adds the improvement runners usually see, then leans on your own trend as you do more tests. On track means a 50% chance or better, Ambitious means 15 to 50%, and below that it's out of reach for that date. It assumes a flat course, mild weather and that you do the training. Your goal never changes your training paces. People in your program can see your goal and projection.",
      },
      {
        term: "Races",
        body: "Log a run with the type Race to get a report. It compares your result with what your last test or race pointed to, your goal and your best at that distance, then looks at your pacing and the weeks before. Halfway time, course, weather and effort are optional, and each one makes the report more useful. Heat and hills are pointed out but not corrected for. Races you held back in, trail races and downhill ones aren't used for projections. All your races are on the Run screen.",
      },
      {
        term: "Images of your runs and program",
        body: "Tap Save and share when you log a run, or open an old run and do the same. A race has the button on its report. Add a photo there or on the run itself. Program images show your run with the plan, the week or a countdown; Run images show the run alone. An older run's image shows the plan as it stood that day. To share the plan as it is today, tap the share button on the Program screen. It never includes other people in your program.",
      },
      {
        term: "Before A Plan Starts",
        body: "If your program starts on a later Monday, you can plan the days until then from the Week screen or under Edit. Running stays easy, the long run stops at your longest of the last 30 days, and legs become optional within 3 days of your first hard run. These days show as a lead-in and don't count as a week of the plan.",
      },
      {
        term: "Default Shoes",
        body: "In Shoes, choose which types of run a pair is the default for. That pair is suggested when the run is planned and picked when you log it. You can always choose another. With no default, you get the pair you last wore for that type of run. A pair that's not in rotation doesn't come up when you log a run. Races you add to a pair by hand are a record only and don't add miles; a run you log as a race counts as both.",
      },
      {
        term: "Importing Runs",
        body: "Bring in past runs with a file from Strava, Garmin or COROS, in Settings under Run. Before anything is saved you see what's new, what's already logged and what might be. A run counts as already logged when it's the same day with a close distance and time, or starts at nearly the same moment. If only one of those is close, you decide. You can undo an import right after. Files are read on your phone, and your route is never saved.",
      },
      {
        term: "Heart Rate Zones",
        body: "Set them in Settings under Run, with a 30-minute run test or by typing them from your watch or a lab test. We don't guess them from your age, because those formulas can be well off for any one person. Plans store the zone, not the beats, so new zones update every planned run, and people sharing a plan each see their own. Runs you've logged keep the zones you had that day. The test is typically within about 8 beats of a lab for one person, so if you can't talk comfortably in Zone 2, lower it.",
      },
      {
        term: "Easy Run Fitness",
        body: "How fast you run for each heartbeat on easy pavement runs, comparing the last four weeks with the four before. Up means the same effort is getting you further. Heat, hills and tired legs move it too, so read the trend, not one week.",
      },
      {
        term: "Set Guide",
        body: "In the template builder, compares your planned sets for each muscle with what that kind of day needs. The target is the low end of the weekly range for your training focus, split across the times you'll do the template, and never more than about 11 per muscle in one session, because extra sets beyond that show little added growth (Remmert, 2025). Muscles that assist count half. Which exercises to include, like an incline press for upper chest, is common practice rather than a study result.",
      },
      {
        term: "Your Target",
        body: "The weight and reps suggested for your next set. It aims for the middle of the rep range for your training focus, like 10 for 8-12, or of the set's own range if you gave it one. The weight is what moves. If your best set last session fell short of the range with nothing left, it starts lighter today instead of repeating that weight. After a hard set it comes down to allow for fatigue. If no weight you can load is expected to fit the range, it picks a lighter one and stops you at the top. On light lifts it can suggest a half step, like 7.5 lb. Dips, pull-ups and chin-ups count your full body weight on top of what you add, and push-ups count about 72% of it, so keep your body weight up to date. The one time it goes under your range is when you back off for being worn down, since stopping short is the point.",
      },
      {
        term: "Plate Calculator",
        body: "Under Plates when you log a set. Starting weight is the empty bar or machine. Pick Both sides for a barbell or most plate machines, and One side for a T-bar, a landmine or a plate on a belt. Both choices are saved for that exercise.",
      },
      {
        term: "Double Progression",
        body: "The progression model used for Hypertrophy and Endurance by default: work up to the top of your rep range for every set at a fixed weight, then add weight next time and drop back to the bottom of the range. Simple, and forgiving of an off day.",
      },
      {
        term: "% of e1RM",
        body: "The progression model used for Strength by default: your working weight is a percentage of a rolling estimated 1RM, and that percentage climbs across the block. The 1RM estimate is smoothed across your last few sessions rather than reacting to any single one, so one rough or one lucky session can't swing your target.",
      },
      {
        term: "RIR Autoregulation",
        body: "An optional progression model: your next target nudges up or down based on how many reps you had in reserve last time versus what was expected. Highest ceiling of the three, but only as good as how honestly RIR gets logged — offered as a choice, not a default.",
      },
      {
        term: "Back Off This Exercise",
        body: "A deliberate step down on one lift, without touching the rest of your workout. Tap the target to find it. Too heavy restarts you from what you can do now. Worn down keeps the weight and halves the sets for a week. Form goes about 10% lighter until you end it. If something hurts, you pick the weight. Backing off for a short time won't cost you muscle, but there's no good evidence it speeds up gains either, and nobody has tested it on a single exercise, so how far to cut is our judgment.",
      },
    ],
  },
  {
    title: "Tracking & Scoring",
    items: [
      {
        term: "PR (Personal Record)",
        body: "Your best-ever result on an exercise, whether that's heaviest weight, most reps, or best estimated one-rep max.",
      },
      {
        term: "DOTS Score",
        body: "A formula that adjusts your lift total for bodyweight and gender, letting you compare relative strength across different body sizes. Used mainly by powerlifters.",
      },
      {
        term: "Percentile",
        body: "Where your strength on a lift ranks compared to other DeltaLog users of similar bodyweight and gender. DeltaLog's default strength metric — easier to read at a glance than DOTS.",
      },
      {
        term: "1RM (One-Rep Max)",
        body: "The most weight you can lift for a single rep with good form. Often estimated from a higher-rep set rather than tested directly, since true max attempts carry more injury risk.",
      },
    ],
  },
];

export default function FAQ({ onClose }) {
  const [open, setOpen] = useState(() => new Set());
  const [search, setSearch] = useState("");

  const toggle = (key) => {
    setOpen((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const q = search.trim().toLowerCase();
  const filteredSections = SECTIONS.map((section) => ({
    ...section,
    items: q
      ? section.items.filter(
          (item) =>
            item.term.toLowerCase().includes(q) ||
            (typeof item.body === "string" && item.body.toLowerCase().includes(q)) ||
            (item.searchText && (typeof item.searchText === "function" ? item.searchText() : item.searchText).toLowerCase().includes(q))
        )
      : section.items,
  })).filter((section) => section.items.length > 0);

  return (
    <div style={{ position: "fixed", inset: 0, background: T.bg, zIndex: 30, display: "flex", justifyContent: "center", overflowY: "auto" }}>
      <div style={{ width: "100%", maxWidth: 400, minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "18px 16px 12px", borderBottom: `1px solid ${T.line}`, display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", gap: 8, position: "sticky", top: 0, background: T.bg, zIndex: 1 }}>
          <button onClick={onClose} aria-label="Close" style={{ background: "none", border: `1px solid ${T.line}`, color: T.dim, padding: "4px 10px", fontSize: 13, borderRadius: BTN_RADIUS }}>‹</button>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 24, fontWeight: 700, color: T.text, textAlign: "center" }}>FAQ & GLOSSARY</div>
          <div style={{ width: 26 }} />
        </div>

        <div style={{ padding: 16 }}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search a term…"
            style={{ width: "100%", background: T.surface, border: `1px solid ${T.line}`, borderRadius: 10, color: T.text, fontSize: 14, padding: "10px 12px", outline: "none", boxSizing: "border-box", marginBottom: 20 }}
          />

          {filteredSections.length === 0 && (
            <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "24px 0" }}>No matches for "{search}".</div>
          )}

          {filteredSections.map((section) => (
            <div key={section.title} style={{ marginBottom: 24 }}>
              <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>{section.title}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {section.items.map((item) => {
                  const key = `${section.title}:${item.term}`;
                  const isOpen = open.has(key);
                  return (
                    <div key={key} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, overflow: "hidden" }}>
                      <button
                        onClick={() => toggle(key)}
                        style={{ width: "100%", padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", textAlign: "left", background: "none", border: "none" }}
                      >
                        <div style={{ color: T.text, fontSize: 14, fontWeight: 600 }}>{item.term}</div>
                        <div style={{ color: T.dim, fontSize: 14, transform: isOpen ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}>›</div>
                      </button>
                      {isOpen && (
                        <div style={{ padding: "0 14px 14px", color: T.dim, fontSize: 13, lineHeight: 1.5 }}>{item.body}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

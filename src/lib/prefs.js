import { supabase } from "./supabaseClient";

const KEY = "deltalog_prefs";
const DEFAULTS = { restSeconds: 90, warmupRestSeconds: 60, warmupRestEnabled: true, restTimerSoundEnabled: true, restTimerSound: "chime", restTimerVolume: 0.8, restTimerVibrationEnabled: true, restTimerVibration: "double", restTimerNotificationEnabled: false, units: "lb", muscleNameMode: "generic", scoreDisplay: "percentile", weightEntryMode: "manual", tutorialSeen: false, plate55Scope: "off", installPromptSeen: false, trainingIdeology: "Hypertrophy", setupWizardSeen: false, lastSeenVersion: null, lastWhatsNewDate: null, timeFormat: "12h", adminViewMode: "admin", homeRange: "30d", exportImagePrefs: null, runImagePrefs: null, homeModules: null, homeCards: null, homeCardSettings: null, weeklySetGoalsMode: "individual", targetCalcMethod: "rir_autoregulation", muscleBreakdownSetsFilter: "working", muscleBreakdownRoleFilter: "both", coverageBreakdownView: "chart", warmupPercentSchemes: {}, pickerLayout: "tiles", defaultWorkingSets: 3, trackLifting: true, trackRunning: true, runningChoiceMade: false, runImportOffered: false, shoesBy: "type", runTypesOff: [] };

// Backs up preferences to Supabase (migration_071's user_preferences,
// one jsonb blob per user) so clearing browser data -- cookies, cache,
// site data, the exact recovery step for the stale-service-worker
// gray-screen bug fixed in 1.12.14 -- doesn't also wipe every
// preference someone's set. Imports supabaseClient directly rather than
// going through queries.js, specifically to avoid a circular import:
// queries.js already imports getPrefs from this file (for unit
// conversions), so this file importing queries.js back would create a
// cycle. syncUserId is set once at sign-in (App.jsx) and cleared at
// sign-out; setPref() debounces a full-snapshot push whenever it's set,
// so call sites elsewhere in the app don't need to know sync exists at
// all -- same as they never needed to know about localStorage directly.
let syncUserId = null;
let syncTimer = null;

// These follow the person, not the device: at sign-in the account's value
// replaces the local one. A change that hasn't reached the account yet
// (offline, or closed within the debounce) is noted here and kept.
const ACCOUNT_KEYS = ["shoesBy", "runTypesOff"];
const UNSENT = "deltalog_prefs_unsent";
function unsent() {
  try { return JSON.parse(localStorage.getItem(UNSENT)) || []; } catch { return []; }
}
function setUnsent(keys) {
  try { if (keys.length) localStorage.setItem(UNSENT, JSON.stringify(keys)); else localStorage.removeItem(UNSENT); } catch { /* storage off */ }
}

function pushPrefsSync() {
  if (!syncUserId) return;
  const uid = syncUserId;
  const sending = getPrefs();
  supabase.from("user_preferences")
    .upsert({ user_id: uid, prefs: sending, updated_at: new Date().toISOString() })
    .then(({ error }) => {
      // Anything changed again while this was on its way still counts as unsent.
      if (!error) setUnsent(unsent().filter((k) => JSON.stringify(getPrefs()[k]) !== JSON.stringify(sending[k])));
    })
    .catch(() => {});
}

function schedulePrefsSync() {
  if (!syncUserId) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushPrefsSync, 1500);
}

// Called once at sign-in (App.jsx). Pulls the person's saved server
// copy and merges it UNDER whatever's already in localStorage -- local
// wins for any key it actually contains (so an in-progress local change
// on this device never gets clobbered by a slightly-stale server copy),
// server only fills in keys local doesn't have at all. On a genuinely
// fresh/cleared browser, local has nothing, so this restores everything
// from the server copy; on a normal browser with existing prefs, this
// is a no-op merge that changes nothing they've already got locally.
export async function initPrefsSync(userId) {
  syncUserId = userId;
  try {
    const { data } = await supabase.from("user_preferences").select("prefs").eq("user_id", userId).maybeSingle();
    const serverPrefs = data?.prefs || null;
    if (!serverPrefs) return;
    let localRaw = {};
    try {
      const raw = localStorage.getItem(KEY);
      localRaw = raw ? JSON.parse(raw) : {};
    } catch {
      localRaw = {};
    }
    const merged = { ...serverPrefs, ...localRaw };
    const waiting = unsent();
    for (const k of ACCOUNT_KEYS) if (k in serverPrefs && !waiting.includes(k)) merged[k] = serverPrefs[k];
    localStorage.setItem(KEY, JSON.stringify(merged));
    if (waiting.length) schedulePrefsSync();
  } catch {
    // Offline, or the table/row doesn't exist yet for this user --
    // local prefs (whatever they are) still work exactly as before.
  }
}

// Called at sign-out so a subsequent sign-in (possibly a different
// person on a shared device) never has a stray debounced write land
// under the wrong user_id.
export function clearPrefsSync() {
  syncUserId = null;
  clearTimeout(syncTimer);
}

// The home dashboard's modules, in their default order — every user
// effectively starts with this until they customize it via the pencil
// icon on Home. Keep in sync with the switch in Home.jsx's renderModule.
// weeklyGoalsMap is the one home for Weekly Set Goals (the bars widget
// that used to live under a separate "myPlan" id, and the standalone
// Settings entry, are both rolled into it) -- it doesn't fully hide
// itself even before any goal is saved, showing a setup prompt instead,
// since removing the Settings entry means this module (once enabled) is
// the only way in. See WeeklyGoalsBodyMap.jsx.
export const DEFAULT_HOME_MODULE_IDS = ["insight", "trainingLoad", "volume", "weight", "workoutTime", "muscleBreakdown", "weeklyGoalsMap", "calendar"];

export const HOME_MODULE_LABELS = {
  insight: "Last workout",
  trainingLoad: "Training load",
  volume: "Volume over time",
  weight: "Bodyweight over time",
  workoutTime: "Workout time",
  muscleBreakdown: "Muscle breakdown",
  weeklyGoalsMap: "Weekly Set Goals",
  calendar: "Calendar",
};

export function getPrefs() {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    // Migrate the old boolean toggle (on = every lift could use the big
    // plate) to the new pattern-scoped preference, once.
    if (parsed.plate55Scope === undefined && parsed.allow55 !== undefined) {
      parsed.plate55Scope = parsed.allow55 ? "all" : "off";
    }
    // Migrate the old generic/scientific-only boolean to the new 3-way
    // mode that adds a "detailed" (gym-common) middle tier, once.
    if (parsed.muscleNameMode === undefined && parsed.scientificNames !== undefined) {
      parsed.muscleNameMode = parsed.scientificNames ? "scientific" : "generic";
    }
    // Anatomy detail is locked (Coming soon). Anyone who had it falls
    // back to Region, the next finest tier, until it reopens.
    if (parsed.muscleNameMode === "scientific") parsed.muscleNameMode = "detailed";
    // The setup wizard is for first-time users only. Anyone who already
    // has other prefs set (i.e. they've used the app before this wizard
    // existed) gets skipped straight past it, once, rather than being
    // interrupted by an onboarding step that's meant for new installs.
    if (parsed.setupWizardSeen === undefined && (parsed.tutorialSeen || parsed.installPromptSeen)) {
      parsed.setupWizardSeen = true;
    }
    return { ...DEFAULTS, ...parsed };
  } catch {
    return { ...DEFAULTS };
  }
}

// Working sets a newly added exercise starts with (Settings > Training >
// Logging). Used anywhere an exercise gets added to a workout or a
// template without a set count of its own; templates, programs, group
// plans and "Do again" keep the counts they already carry.
export function defaultWorkingSets() {
  const n = Math.round(Number(getPrefs().defaultWorkingSets));
  return Number.isFinite(n) ? Math.min(12, Math.max(1, n)) : 3;
}

// Independent Training Range per home chart (Volume, Bodyweight, Workout
// Time, Muscle breakdown) -- e.g. someone might want Bodyweight pinned
// to 90 Days while Volume stays at 30 Days. Falls back to the old
// single `homeRange` pref for anything not yet set per-chart, so
// existing users' one range carries over as every chart's starting
// point rather than silently resetting to a hardcoded default.
export function getChartRange(chartId) {
  const prefs = getPrefs();
  const perChart = prefs.homeChartRanges || {};
  return perChart[chartId] || prefs.homeRange || "30d";
}

export function setChartRange(chartId, rangeKey) {
  const prefs = getPrefs();
  const perChart = { ...(prefs.homeChartRanges || {}), [chartId]: rangeKey };
  setPref("homeChartRanges", perChart);
}
export function setPref(key, value) {
  const prefs = getPrefs();
  prefs[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // ignore write failures (e.g. private browsing storage limits)
  }
  if (ACCOUNT_KEYS.includes(key) && !unsent().includes(key)) setUnsent([...unsent(), key]);
  schedulePrefsSync();
}

// Returns the home dashboard's modules as [{ id, enabled }], in the
// user's saved order if they've customized it. Reconciles against
// DEFAULT_HOME_MODULE_IDS so a module added in a later release (e.g.
// Workout Time) still shows up appended at the end for someone who
// customized their layout before it existed, and a since-removed id in
// old saved state is silently dropped instead of rendering nothing.
export function getHomeModules() {
  const saved = getPrefs().homeModules;
  const known = new Set(DEFAULT_HOME_MODULE_IDS);
  const modules = Array.isArray(saved) ? saved.filter((m) => m && known.has(m.id)) : [];
  const present = new Set(modules.map((m) => m.id));
  // A module that's new since the layout was saved goes in its default
  // position (right after the nearest earlier default that's present),
  // not the bottom, so e.g. Training load lands near the top for people
  // who customized their dashboard before it existed.
  DEFAULT_HOME_MODULE_IDS.forEach((id, defaultIdx) => {
    if (present.has(id)) return;
    let insertAt = 0;
    for (let k = defaultIdx - 1; k >= 0; k--) {
      const at = modules.findIndex((m) => m.id === DEFAULT_HOME_MODULE_IDS[k]);
      if (at >= 0) { insertAt = at + 1; break; }
    }
    modules.splice(insertAt, 0, { id, enabled: true });
    present.add(id);
  });
  return modules;
}

export function setHomeModules(modules) {
  setPref("homeModules", modules);
}

// ---------------------------------------------------------------------------
// Home cards (v1.14.0). The eight modules became four richer cards, each
// with its own settings, so nothing that could be shown before is lost:
//   today        = Last workout + Training load (+ streak)
//   trends       = Volume / Bodyweight / Workout time, as one switchable
//                  chart or as separate cards; Mileage is always its own
//                  card and only shows with running on
//   weeklyVolume = Muscle breakdown + Weekly Set Goals, merged
//   calendar     = unchanged
// Someone who customized the old modules keeps their choices: a card's
// position is its earliest old module's position, it's on if any of its
// old modules were on, and each old module's on/off becomes the matching
// setting inside the card.
// ---------------------------------------------------------------------------
export const DEFAULT_HOME_CARD_IDS = ["program", "today", "trends", "weeklyVolume", "calendar"];

export const HOME_CARD_LABELS = {
  program: "Program",
  today: "Today",
  trends: "Trends",
  weeklyVolume: "Weekly volume",
  calendar: "Calendar",
};

export const DEFAULT_HOME_CARD_SETTINGS = {
  program: { people: true },
  today: { lastWorkout: true, trainingLoad: true, streak: true, loadOpen: false },
  trends: { volume: true, mileage: true, weight: true, workoutTime: true, layout: "switch" },
  weeklyVolume: { showMap: true, rows: 4, window: "7d" },
  calendar: { streak: true, history: true },
};

const CARD_SOURCES = {
  program: [],
  today: ["insight", "trainingLoad"],
  trends: ["volume", "weight", "workoutTime"],
  weeklyVolume: ["muscleBreakdown", "weeklyGoalsMap"],
  calendar: ["calendar"],
};

function migrateFromModules() {
  const old = getPrefs().homeModules;
  if (!Array.isArray(old) || old.length === 0) return null;
  const pos = {};
  const on = {};
  old.forEach((m, i) => { if (m && m.id) { pos[m.id] = i; on[m.id] = !!m.enabled; } });
  const cards = DEFAULT_HOME_CARD_IDS.map((id) => {
    const src = CARD_SOURCES[id];
    const positions = src.map((s) => (s in pos ? pos[s] : 99));
    return { id, enabled: !src.length || src.some((s) => on[s] !== false), at: positions.length ? Math.min(...positions) : -1 };
  }).sort((a, b) => a.at - b.at).map(({ id, enabled }) => ({ id, enabled }));
  const settings = JSON.parse(JSON.stringify(DEFAULT_HOME_CARD_SETTINGS));
  if (on.insight === false) settings.today.lastWorkout = false;
  if (on.trainingLoad === false) settings.today.trainingLoad = false;
  if (on.volume === false) settings.trends.volume = false;
  if (on.weight === false) settings.trends.weight = false;
  if (on.workoutTime === false) settings.trends.workoutTime = false;
  return { cards, settings };
}

export function getHomeCards() {
  let saved = getPrefs().homeCards;
  if (!Array.isArray(saved)) {
    const migrated = migrateFromModules();
    if (migrated) {
      setPref("homeCards", migrated.cards);
      if (!getPrefs().homeCardSettings) setPref("homeCardSettings", migrated.settings);
      saved = migrated.cards;
    } else {
      saved = [];
    }
  }
  const known = new Set(DEFAULT_HOME_CARD_IDS);
  const cards = saved.filter((c) => c && known.has(c.id));
  // Program is new in v1.39.0 and starts on top; anything else goes last.
  for (const id of DEFAULT_HOME_CARD_IDS) if (!cards.some((c) => c.id === id)) cards[id === "program" ? "unshift" : "push"]({ id, enabled: true });
  return cards;
}

export function setHomeCards(cards) {
  setPref("homeCards", cards);
}

export function getHomeCardSettings() {
  const saved = getPrefs().homeCardSettings || {};
  const out = {};
  for (const id of DEFAULT_HOME_CARD_IDS) out[id] = { ...DEFAULT_HOME_CARD_SETTINGS[id], ...(saved[id] || {}) };
  return out;
}

export function setHomeCardSettings(settings) {
  setPref("homeCardSettings", settings);
}

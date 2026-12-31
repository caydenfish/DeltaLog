import { useState, useEffect, useMemo } from "react";
import { useBackLayer } from "./lib/backNav";
import StartWorkoutSheet from "./StartWorkoutSheet";
import GroupWorkoutSheet from "./GroupWorkoutSheet";
import GroupLobby from "./GroupLobby";
import GroupInviteModal from "./GroupInviteModal";
import DesktopSidebar from "./DesktopSidebar";
import { useIsDesktop } from "./lib/useIsDesktop";
import Friends from "./Friends";
import { fetchGroupInvites, joinGroupSession, leaveGroupSession, fetchGroupSession, fetchMyOpenLobby, fetchMyHandle, shareDeltaLog, inviteText, inviteLink, getPendingAdd, clearPendingAdd } from "./lib/social";
import AddFriendSheet from "./AddFriendSheet";
import { supabase } from "./lib/supabaseClient";
import { fetchWorkoutHistory, fetchProfile, saveProfile, fetchUnseenFeedbackCount, markFeedbackViewed, fetchAnnouncements, postAnnouncement, updateAnnouncement, setAnnouncementArchived, deleteAnnouncement, markAnnouncementsViewed, fetchMyNotifications, markNotificationsRead, dismissNotification, fetchDismissedAnnouncementIds, dismissAnnouncementForUser, fetchTemplateExercises, fetchPollVotes, castPollVote } from "./lib/queries";
import { getPrefs, setPref, getChartRange, setChartRange, getHomeCards, setHomeCards, getHomeCardSettings, setHomeCardSettings } from "./lib/prefs";
import WeeklyVolumeCard from "./WeeklyVolume";
import { computeTrainingLoad } from "./lib/trainingLoad";
import { RANGES } from "./lib/ranges";
import { CHANGELOG } from "./lib/changelog";
import { versionsSince } from "./lib/versionCheck";
import { computeMuscleSetCounts, summarizeHistory, summarizeWeightHistory, summarizeWorkoutDuration, bucketWeightHistory, bucketDailyVolume, bucketSeries, groupWorkoutsByDate, entriesSince, isWorkedExercise } from "./lib/volume";
import { muscleLabel, subscribeTaxonomy, getTaxonomyVersion } from "./lib/muscleTaxonomy";
import { subscribeBodyMapRegions, getBodyMapRegionVersion } from "./lib/bodyMapRegions";
import { toDisplay } from "./lib/weight";
import { InlineLoading } from "./LoadingSpinner";
import { toLocalDateStr } from "./lib/time";
import BodyHeatmap from "./BodyHeatmap";
import MuscleSetsDetail from "./MuscleSetsDetail";
import HomeChartCard, { RangeSwitcher } from "./HomeChartCard";
import WeeklyGoalsBodyMap from "./WeeklyGoalsBodyMap";
import ProgramScreen from "./program/ProgramScreen";
import { useTraining } from "./program/useTraining";
import { RETEST_DAYS, addDays, dayLabel, daysBetween, defaultShoe, easyLimit, exactMiles, isRace, mondayOf, resolveWeek, shoeName, todaysSessions } from "./program/plan";
import { Header as PanelHeader, Overlay, quiet } from "./program/ui";
import LogRun from "./run/LogRun";
import RunTab, { newestFirst } from "./run/RunTab";
import RunIntro from "./run/RunIntro";
import HrZones from "./run/HrZones";
import RaceReport from "./run/RaceReport";
import RunView from "./run/RunView";
import ShareRun from "./run/ShareRun";
import Races from "./run/Races";
import Shoes from "./run/Shoes";
import ImportRuns from "./run/ImportScreen";
import AllRuns from "./run/AllRuns";
import RunTypes from "./run/RunTypeSettings";
import { hiddenRunTypes, offeredRunTypes } from "./run/runTypes";
import DaySheet from "./DaySheet";
import ProgramCard from "./program/ProgramCard";
import { dayStreak, weekStreak as countWeeks } from "./lib/streaks";
import LiftTab from "./LiftTab";
import HomeModulesEditor from "./HomeModulesEditor";
import AdminTaxonomyManager from "./AdminTaxonomyManager";
import AdminBodyMapRegionEditor from "./AdminBodyMapRegionEditor";
import MachineNamesManager from "./MachineNamesManager";
import Logo from "./Logo";
import { IconBell, IconPlus, IconArchive, IconPencil, IconX, IconCalendar, IconList, IconBarbell, IconUser, IconSliders, IconInfo, IconLock, IconAlertTriangle, IconUsers, IconShare, IconRefresh, IconHome, IconShoe, IconGear, IconHeart, IconDownload } from "./Icons";
import { SettingsTile, TileGrid, SettingsSectionLabel, ScreenHeader, SettingsSearch } from "./SettingsUI";
import Templates from "./Templates";
import { fetchUnlinkedWorkouts } from "./lib/strava";
import StravaManualLinkModal from "./StravaManualLinkModal";
import FAQ from "./FAQ";
import AdminExercises from "./AdminExercises";
import AdminFeedback from "./AdminFeedback";
import AdminHome from "./AdminHome";
import SplitsManager from "./SplitsManager";
import ExerciseLibraryView from "./ExerciseLibraryView";
import AdminRoles from "./AdminRoles";
import AdminUserActivity from "./AdminUserActivity";
import AdminReferralSources from "./AdminReferralSources";
import DangerZone from "./DangerZone";
import InstallGuide from "./InstallGuide";
import ProfileEditor from "./ProfileEditor";
import WorkoutHistory from "./WorkoutHistory";
import Preferences from "./Preferences";
import FeedbackModal from "./FeedbackModal";
import TermsViewer from "./TermsViewer";
import PrivacyPolicy from "./PrivacyPolicy";
import WhatsNew from "./WhatsNew";
import WhatsNext from "./WhatsNext";
import HelpSupport from "./HelpSupport";
import OnboardingFlow from "./onboarding/OnboardingFlow";
import OnboardingSimulator from "./onboarding/OnboardingSimulator";
import VersionHistory from "./VersionHistory";
import TrainingLoadCard from "./TrainingLoadCard";
import { version as APP_VERSION } from "../package.json";
import { themed, tc } from "./lib/theme";

import { BTN_TEXT, BTN_RADIUS, BTN_HERO } from "./lib/buttons";
const T = themed({
  bg: "#121418",
  surface: "#1B1E23",
  surface2: "#24282E",
  line: "#2F343B",
  text: "#E6E3D9",
  dim: "#8F949C",
  accent: "#C4A35A",
  green: "#6A9E80",
  danger: "#D0614C",
  accentDeep: "#8A6F33",
  spruce: "#3F6E55",
});

function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

// Renders one announcement's poll: a question plus tappable options, each
// showing a live percentage bar and vote count. `votes` is the raw list of
// { user_id, option_id } rows for this announcement. Voting is disabled
// once the announcement is archived, since archived posts are read-only
// history rather than an active poll.
function AnnouncementPoll({ poll, votes, userId, disabled, onVote }) {
  const counts = {};
  for (const opt of poll.options) counts[opt.id] = 0;
  for (const v of votes || []) counts[v.option_id] = (counts[v.option_id] || 0) + 1;
  const total = (votes || []).length;
  const myVote = (votes || []).find((v) => v.user_id === userId)?.option_id || null;

  return (
    <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{poll.question}</div>
      {poll.options.map((opt) => {
        const count = counts[opt.id] || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const mine = myVote === opt.id;
        return (
          <button
            key={opt.id}
            onClick={() => !disabled && onVote(opt.id)}
            disabled={disabled}
            style={{ position: "relative", textAlign: "left", padding: "8px 10px", borderRadius: 8, border: `1px solid ${mine ? T.accent : T.line}`, background: T.surface2, color: T.text, fontSize: 12, overflow: "hidden", cursor: disabled ? "default" : "pointer" }}
          >
            <div style={{ position: "absolute", inset: 0, width: `${pct}%`, background: "rgba(255,255,255,0.08)" }} />
            <div style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{opt.label}{mine ? " · your vote" : ""}</span>
              <span style={{ color: T.dim, flexShrink: 0 }}>{pct}% ({count})</span>
            </div>
          </button>
        );
      })}
      <div style={{ fontSize: 10, color: T.dim }}>{total} vote{total === 1 ? "" : "s"}</div>
    </div>
  );
}

// Builds the "last workout" summary shown at the top of the dashboard:
// days since, which muscle groups it hit, and a plain-language recovery
// note. This is general training guidance (48-72hr recovery windows are a
// common rule of thumb), not a personalized or medical recommendation.
function buildLastWorkoutInsight(history) {
  if (!history || history.length === 0) {
    const tip = "No workouts logged yet — start one to get going.";
    return { daysSince: null, muscles: [], tip, status: "none" };
  }
  const last = history[history.length - 1];
  const completedDate = new Date(last.completed_at);
  const today = new Date();
  const msPerDay = 1000 * 60 * 60 * 24;
  const daysSince = Math.floor((today.setHours(0, 0, 0, 0) - new Date(completedDate).setHours(0, 0, 0, 0)) / msPerDay);

  // Only exercises with at least one working set logged count as
  // "trained" (v1.14.4). Previously every exercise in the workout was
  // listed, so planned-but-skipped exercises (e.g. from a template)
  // showed up as muscles you trained.
  const muscles = [...new Set((last.workout_exercises || [])
    .filter(isWorkedExercise)
    .map((we) => we.exercises?.muscle_group)
    .filter(Boolean))];

  let tip, status;
  if (daysSince <= 0) {
    tip = "You already trained today. Nice work — recovery starts now.";
    status = "today";
  } else if (daysSince === 1) {
    tip = `Trained yesterday. Most muscle groups want 48-72 hours before hitting them hard again — a different focus today keeps things moving.`;
    status = "recovering";
  } else if (daysSince <= 3) {
    tip = "You're likely recovered from your last session. Good day to train.";
    status = "ready";
  } else {
    tip = `It's been ${daysSince} days. Consistency matters more than any single session — get back in when you can.`;
    status = "overdue";
  }

  return { daysSince, muscles, tip, status };
}

// Hours since each muscle group (category) last got a working set, split
// at 48h into ready / recovering. Groups untouched for 4+ weeks are left
// out so the board only shows what someone actually trains.
function computeRecovery(history) {
  if (!history || history.length === 0) return null;
  const now = Date.now();
  const last = new Map();
  for (const w of history) {
    const t = new Date(w.completed_at).getTime();
    if (!t) continue;
    for (const we of w.workout_exercises || []) {
      if (!isWorkedExercise(we)) continue;
      const g = we.exercises?.muscle_group;
      if (g && (!last.has(g) || last.get(g) < t)) last.set(g, t);
    }
  }
  const rows = [...last.entries()]
    .map(([group, t]) => ({ group, hours: (now - t) / 3.6e6 }))
    .filter((r) => r.hours < 28 * 24)
    .map((r) => ({ ...r, ago: r.hours < 24 ? `${Math.max(1, Math.round(r.hours))}h` : `${Math.floor(r.hours / 24)}d` }));
  if (rows.length === 0) return null;
  return {
    ready: rows.filter((r) => r.hours >= 48).sort((a, b) => b.hours - a.hours),
    recovering: rows.filter((r) => r.hours < 48).sort((a, b) => a.hours - b.hours),
  };
}

export default function Home({ user, onStartWorkout, onResumeWorkout, activeWorkout, onDataReset, showUpdateNotice, onApplyUpdate, initialPanel, onInitialPanelUsed }) {
  const [showStartSheet, setShowStartSheet] = useState(false); // Start Workout sheet (StartWorkoutSheet.jsx)
  // Group workouts (v1.17.0, lobby v1.20.0): picking friends or joining
  // an invite opens GroupLobby; the host starts it for everyone.
  // Desktop layout (v1.18.0): a persistent sidebar plus a content pane.
  // Every section is one of the screens the phone app already has; the
  // pane is a containing block (transform) so those full-screen overlays
  // open inside it, to the right of the sidebar, instead of over it.
  const isDesktop = useIsDesktop();
  const [myHandle, setMyHandle] = useState(null);
  const [handleLoaded, setHandleLoaded] = useState(false);
  useEffect(() => { fetchMyHandle(user.id).then((r) => { setMyHandle(r.handle); setHandleLoaded(true); }).catch(() => {}); }, [user.id]);
  // Invite link waiting from before sign-in / setup.
  const [pendingAdd, setPendingAdd] = useState(() => getPendingAdd());
  const [showGroupSheet, setShowGroupSheet] = useState(false);
  // Group lobby (v1.20.0): the session whose lobby is open, if any.
  const [lobbySession, setLobbySession] = useState(null);
  // New template from the Start Workout sheet (v1.21.0).
  const [showNewTemplate, setShowNewTemplate] = useState(false);
  const [freshTemplate, setFreshTemplate] = useState(null);
  const [lobbyNote, setLobbyNote] = useState(null);
  const [dismissedInvites, setDismissedInvites] = useState(() => new Set());
  const [showFriends, setShowFriends] = useState(false);
  useEffect(() => {
    if (!initialPanel) return;
    if (initialPanel === "friends") setShowFriends(true);
    if (initialPanel === "templates") setShowTemplates(true);
    if (onInitialPanelUsed) onInitialPanelUsed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPanel]);
  const [groupInvites, setGroupInvites] = useState([]);
  const [inviteBusy, setInviteBusy] = useState(null);
  const [shareNote, setShareNote] = useState(null);
  useEffect(() => {
    let cancelled = false;
    function load() { fetchGroupInvites().then((r) => { if (!cancelled) setGroupInvites(r); }).catch(() => {}); }
    load();
    const channel = supabase
      .channel(`group-invites-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "group_session_members", filter: `user_id=eq.${user.id}` }, load)
      .subscribe();
    function onVisible() { if (document.visibilityState === "visible") load(); }
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", onVisible); supabase.removeChannel(channel); };
  }, [user.id]);
  // Back in a lobby after a reload or app switch.
  useEffect(() => {
    if (activeWorkout && !activeWorkout.isPaused) return;
    fetchMyOpenLobby().then((sid) => { if (sid) setLobbySession((cur) => cur || sid); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);
  function flashLobbyNote(msg) {
    if (!msg) return;
    setLobbyNote(msg);
    setTimeout(() => setLobbyNote(null), 3200);
  }
  function startGroupWorkout(sessionId, plan) {
    setLobbySession(null);
    onStartWorkout({ kind: "group", groupSessionId: sessionId, plan: plan || { kind: "scratch" } });
  }
  async function acceptGroupInvite(inv) {
    setInviteBusy(inv.session_id);
    const drop = () => setGroupInvites((list) => list.filter((x) => x.session_id !== inv.session_id));
    try {
      if (activeWorkout && !activeWorkout.isPaused) {
        // Already lifting: bring this workout into the group as it is.
        await joinGroupSession(inv.session_id, activeWorkout.id);
        drop();
        onResumeWorkout();
      } else {
        const status = await joinGroupSession(inv.session_id);
        drop();
        if (status === "active") {
          // Late join: skip the lobby and load the plan straight away.
          const session = await fetchGroupSession(inv.session_id).catch(() => null);
          startGroupWorkout(inv.session_id, session?.plan);
        } else {
          setLobbySession(inv.session_id);
        }
      }
    } catch (e) {
      drop();
      flashLobbyNote(e.message || "That group workout has ended");
    } finally {
      setInviteBusy(null);
    }
  }
  function declineGroupInvite(inv) {
    setGroupInvites((list) => list.filter((x) => x.session_id !== inv.session_id));
    leaveGroupSession(inv.session_id, "declined").catch(() => {});
  }
  function dismissInvite(inv) {
    setDismissedInvites((s) => new Set(s).add(inv.session_id));
  }
  function closeStartSheet() {
    setShowStartSheet(false);
    setFreshTemplate(null);
  }
  async function shareApp() {
    let handle = null;
    try { handle = (await fetchMyHandle(user.id)).handle; } catch { /* share without it */ }
    const r = await shareDeltaLog({ text: inviteText(handle), url: inviteLink(handle) });
    if (r === "copied") { setShareNote("Link copied"); setTimeout(() => setShareNote(null), 2400); }
  }
  // Each chart that has a Training Range keeps its own independent
  // selection (e.g. Bodyweight pinned to 90 Days while Volume stays at
  // 30 Days) instead of one range controlling all of them -- see
  // getChartRange/setChartRange in lib/prefs.js.
  function useModuleRange(chartId) {
    const [rangeKey, setRangeKeyState] = useState(() => getChartRange(chartId));
    function setRangeKey(key) {
      setRangeKeyState(key);
      setChartRange(chartId, key);
    }
    return [rangeKey, setRangeKey];
  }
  const [volumeRange, setVolumeRange] = useModuleRange("volume");
  const [weightRange, setWeightRange] = useModuleRange("weight");
  const [mileageRange, setMileageRange] = useModuleRange("mileage");
  const [workoutTimeRange, setWorkoutTimeRange] = useModuleRange("workoutTime");
  const [muscleRange, setMuscleRange] = useModuleRange("muscleBreakdown");
  // Which sets/muscle-role the Muscle breakdown heatmap counts -- persisted
  // the same way every other Home preference is, independent of Training
  // Range so switching ranges doesn't reset a chosen criteria.
  const [muscleSetsFilter, setMuscleSetsFilterState] = useState(() => getPrefs().muscleBreakdownSetsFilter);
  const [muscleRoleFilter, setMuscleRoleFilterState] = useState(() => getPrefs().muscleBreakdownRoleFilter);
  const [coverageView, setCoverageViewState] = useState(() => getPrefs().coverageBreakdownView);
  function setMuscleSetsFilter(key) { setMuscleSetsFilterState(key); setPref("muscleBreakdownSetsFilter", key); }
  function setMuscleRoleFilter(key) { setMuscleRoleFilterState(key); setPref("muscleBreakdownRoleFilter", key); }
  function setCoverageView(key) { setCoverageViewState(key); setPref("coverageBreakdownView", key); }
  // Workouts that came back "unlinked" from the Strava check (both the
  // immediate check and the ~3-minute retry found nothing matching) --
  // drives the "couldn't auto-link" banner and its manual-link modal.
  // Refetched on mount and again whenever the tab regains focus, since
  // the retry that flips a workout to "unlinked" runs server-side on a
  // timer and may well land while this screen is just sitting open.
  const [unlinkedStravaWorkouts, setUnlinkedStravaWorkouts] = useState([]);
  const [stravaModalWorkoutId, setStravaModalWorkoutId] = useState(null);
  useEffect(() => {
    let cancelled = false;
    function refresh() {
      fetchUnlinkedWorkouts(user.id).then((rows) => { if (!cancelled) setUnlinkedStravaWorkouts(rows); }).catch(() => {});
    }
    refresh();
    function onVisible() {
      if (document.visibilityState === "visible") refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", onVisible); };
  }, [user.id]);
  // Reorderable/toggleable home dashboard modules (pencil icon, top left).
  // Home cards (v1.14.0, lib/prefs.js getHomeCards): Today, Trends,
  // Weekly volume, Calendar -- reorderable, toggleable, and each with its
  // own settings in Customize Home.
  const [homeCards, setHomeCardsState] = useState(() => getHomeCards());
  const [homeCardSettings, setHomeCardSettingsState] = useState(() => getHomeCardSettings());
  const [showHomeModulesEditor, setShowHomeModulesEditor] = useState(false);
  const [trendsTab, setTrendsTab] = useState(null); // selected chart when Trends is one switchable card
  function updateHomeCards(next) {
    setHomeCardsState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      setHomeCards(resolved);
      return resolved;
    });
  }
  function updateHomeCardSettings(next) {
    setHomeCardSettingsState(next);
    setHomeCardSettings(next);
  }
  // The date a person tapped on the Volume/Weight/Workout Time charts —
  // shared across all three so selecting one date highlights it
  // everywhere at once, and surfaced together in the Selected Day
  // summary card below the range row. Cleared (back to the normal
  // aggregate charts) on any scroll or on a tap outside a chart, rather
  // than sitting there indefinitely.
  const [lockedTs, setLockedTs] = useState(null);
  function handleHomeScroll() {
    setLockedTs(null);
  }
  // Ticks once a second while a workout is active so the Resume Workout
  // button's elapsed-time readout visibly moves, rather than showing a
  // number frozen at whatever it was when Home last mounted -- the
  // whole point is to be a nagging reminder that time is passing.
  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    if (!activeWorkout?.startedAt || activeWorkout?.isPaused) return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [activeWorkout?.startedAt, activeWorkout?.isPaused]);
  const activeWorkoutElapsed = (() => {
    if (!activeWorkout?.startedAt) return "";
    const runStart = new Date(activeWorkout.startedAt).getTime() + (activeWorkout.pausedTotalSec || 0) * 1000;
    const nowOrPause = activeWorkout.isPaused && activeWorkout.pausedAt ? new Date(activeWorkout.pausedAt).getTime() : nowTick;
    const totalSec = Math.max(0, Math.floor((nowOrPause - runStart) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  })();
  const [history, setHistory] = useState(null); // null = loading
  const [error, setError] = useState(null);
  const [showMenu, setShowMenu] = useState(false);
  const [settingsQuery, setSettingsQuery] = useState("");
  const [showTemplates, setShowTemplates] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [showWhatsNext, setShowWhatsNext] = useState(false);
  const [autoWhatsNewEntries, setAutoWhatsNewEntries] = useState(null);
  const [showHelpSupport, setShowHelpSupport] = useState(false);
  // v1.19.0: Settings > Redo setup (showSetupReplay) and Admin >
  // Onboarding simulator both run the shared OnboardingFlow.
  const [showSetupReplay, setShowSetupReplay] = useState(false);
  const [showOnboardingSim, setShowOnboardingSim] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [showFAQ, setShowFAQ] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showAdminFeedback, setShowAdminFeedback] = useState(false);
  const [showAdminHome, setShowAdminHome] = useState(false);
  const [showExerciseLibraryView, setShowExerciseLibraryView] = useState(false);
  const [showMachineNames, setShowMachineNames] = useState(false);
  const [showAdminRoles, setShowAdminRoles] = useState(false);
  const [showAdminUserActivity, setShowAdminUserActivity] = useState(false);
  const [showAdminReferralSources, setShowAdminReferralSources] = useState(false);
  const [showAdminTaxonomy, setShowAdminTaxonomy] = useState(false);
  const [showAdminBodyMapRegions, setShowAdminBodyMapRegions] = useState(false);
  const [showSplitsManager, setShowSplitsManager] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [historyView, setHistoryView] = useState(null); // null | { initialWorkoutId? }
  const [showDangerZone, setShowDangerZone] = useState(false);
  const [unseenFeedbackCount, setUnseenFeedbackCount] = useState(0);
  const [showAnnouncements, setShowAnnouncements] = useState(false);
  const [announcements, setAnnouncements] = useState(null); // null = not loaded yet
  const [unseenAnnouncements, setUnseenAnnouncements] = useState(false);
  const [pollVotes, setPollVotes] = useState({}); // announcementId -> [{ user_id, option_id }]
  const [composeAnnouncement, setComposeAnnouncement] = useState(null); // null | { id, message, poll: null | { question, options: string[] } }
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  const [showArchivedAnnouncements, setShowArchivedAnnouncements] = useState(false);
  const [archivedAnnouncements, setArchivedAnnouncements] = useState(null); // null = not loaded yet
  const [units, setUnitsState] = useState(() => getPrefs().units);
  const [restDefault, setRestDefaultState] = useState(() => getPrefs().restSeconds);
  const [warmupRestDefault, setWarmupRestDefaultState] = useState(() => getPrefs().warmupRestSeconds);
  const [warmupRestEnabled, setWarmupRestEnabledState] = useState(() => getPrefs().warmupRestEnabled);
  const [restTimerSoundEnabled, setRestTimerSoundEnabledState] = useState(() => getPrefs().restTimerSoundEnabled);
  const [restTimerSound, setRestTimerSoundState] = useState(() => getPrefs().restTimerSound);
  const [restTimerVibrationEnabled, setRestTimerVibrationEnabledState] = useState(() => getPrefs().restTimerVibrationEnabled);
  const [restTimerVibration, setRestTimerVibrationState] = useState(() => getPrefs().restTimerVibration);
  const [restTimerNotificationEnabled, setRestTimerNotificationEnabledState] = useState(() => getPrefs().restTimerNotificationEnabled);
  const [muscleNameMode, setMuscleNameModeState] = useState(() => getPrefs().muscleNameMode);
  // The taxonomy fetch (App.jsx) and the session/profile chain that
  // gates Home mounting both start at boot with no ordering guarantee.
  // If Home computes the muscle breakdown before taxonomy finishes
  // loading, this forces a recompute once it does, instead of being
  // stuck showing labels derived from the small hardcoded fallback.
  const [taxonomyVersion, setTaxonomyVersion] = useState(getTaxonomyVersion);
  useEffect(() => subscribeTaxonomy(() => setTaxonomyVersion(getTaxonomyVersion())), []);
  // Same race as the taxonomy cache above, for the admin-editable
  // body-map region correlation (migration_070) BodyMap.jsx's
  // resolveRegions() reads synchronously -- see bodyMapRegions.js.
  const [bodyMapRegionVersion, setBodyMapRegionVersion] = useState(getBodyMapRegionVersion);
  useEffect(() => subscribeBodyMapRegions(() => setBodyMapRegionVersion(getBodyMapRegionVersion())), []);
  const [muscleDetail, setMuscleDetail] = useState(null); // { muscle } when the sets drill-down sheet is open
  const [scoreDisplay, setScoreDisplayState] = useState(() => getPrefs().scoreDisplay);
  const [weightEntryMode, setWeightEntryModeState] = useState(() => getPrefs().weightEntryMode);
  const [plate55Scope, setPlate55ScopeState] = useState(() => getPrefs().plate55Scope);
  const [trainingIdeology, setTrainingIdeologyState] = useState(() => getPrefs().trainingIdeology);
  const [targetCalcMethod, setTargetCalcMethodState] = useState(() => getPrefs().targetCalcMethod);
  const [timeFormat, setTimeFormatState] = useState(() => getPrefs().timeFormat);
  const [warmupPercentSchemes, setWarmupPercentSchemesState] = useState(() => getPrefs().warmupPercentSchemes);
  const [defaultWorkingSetsPref, setDefaultWorkingSetsPref] = useState(() => getPrefs().defaultWorkingSets);
  const [adminViewMode, setAdminViewModeState] = useState(() => getPrefs().adminViewMode);
  function setAdminViewMode(mode) {
    setAdminViewModeState(mode);
    setPref("adminViewMode", mode);
  }
  // Settings search: a section stays visible if the query is empty or
  // found in its keyword string. Deliberately simple substring matching —
  // this is a short static page, not a search index.
  function settingsMatch(keywords) {
    const q = settingsQuery.trim().toLowerCase();
    return !q || keywords.toLowerCase().includes(q);
  }

  const preferencesValue = { units, muscleNameMode, scoreDisplay, weightEntryMode, restSeconds: restDefault, warmupRestSeconds: warmupRestDefault, warmupRestEnabled, restTimerSoundEnabled, restTimerSound, restTimerVibrationEnabled, restTimerVibration, restTimerNotificationEnabled, plate55Scope, trainingIdeology, targetCalcMethod, timeFormat, warmupPercentSchemes, defaultWorkingSets: defaultWorkingSetsPref };
  function handlePreferencesChange(key, val) {
    if (key === "units") setUnits(val);
    else if (key === "muscleNameMode") setMuscleNameMode(val);
    else if (key === "scoreDisplay") setScoreDisplay(val);
    else if (key === "weightEntryMode") setWeightEntryMode(val);
    else if (key === "restSeconds") setRestDefault(val);
    else if (key === "warmupRestSeconds") setWarmupRestDefault(val);
    else if (key === "warmupRestEnabled") setWarmupRestEnabled(val);
    else if (key === "restTimerSoundEnabled") setRestTimerSoundEnabled(val);
    else if (key === "restTimerSound") setRestTimerSound(val);
    else if (key === "restTimerVibrationEnabled") setRestTimerVibrationEnabled(val);
    else if (key === "restTimerVibration") setRestTimerVibration(val);
    else if (key === "restTimerNotificationEnabled") setRestTimerNotificationEnabled(val);
    else if (key === "plate55Scope") setPlate55Scope(val);
    else if (key === "trainingIdeology") setTrainingIdeology(val);
    else if (key === "targetCalcMethod") { setTargetCalcMethodState(val); setPref("targetCalcMethod", val); }
    else if (key === "timeFormat") setTimeFormat(val);
    else if (key === "warmupPercentSchemes") setWarmupPercentSchemes(val);
    else if (key === "defaultWorkingSets") { setDefaultWorkingSetsPref(val); setPref("defaultWorkingSets", val); }
  }

  // Greets the person once per calendar day, on whichever login happens
  // first that day, with everything shipped since their last visit — not
  // just the current version, in case they skipped a few releases.
  useEffect(() => {
    const prefs = getPrefs();
    const today = toLocalDateStr(new Date());
    if (prefs.lastSeenVersion == null) {
      // First time this tracking has run — true for brand-new signups
      // (nothing to catch up on) and for existing users updating from
      // before this feature existed (same thing: nothing to show them
      // right now). Either way, just start tracking from here.
      setPref("lastSeenVersion", APP_VERSION);
      setPref("lastWhatsNewDate", today);
      return;
    }
    if (prefs.lastWhatsNewDate === today) return; // already greeted today
    const entries = versionsSince(CHANGELOG, prefs.lastSeenVersion);
    if (entries.length > 0) {
      setAutoWhatsNewEntries(entries);
    } else {
      setPref("lastWhatsNewDate", today);
    }
  }, []);

  function closeAutoWhatsNew() {
    setAutoWhatsNewEntries(null);
    setPref("lastSeenVersion", APP_VERSION);
    setPref("lastWhatsNewDate", toLocalDateStr(new Date()));
  }

  useEffect(() => {
    if (getPrefs().installPromptSeen || !getPrefs().setupWizardSeen) return;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (standalone) { setPref("installPromptSeen", true); return; }
    const t = setTimeout(() => setShowInstallGuide(true), 500);
    return () => clearTimeout(t);
  }, []);

  function setUnits(u) { setUnitsState(u); setPref("units", u); }
  function setRestDefault(s) { setRestDefaultState(s); setPref("restSeconds", s); }
  function setWarmupRestDefault(s) { setWarmupRestDefaultState(s); setPref("warmupRestSeconds", s); }
  function setWarmupRestEnabled(v) { setWarmupRestEnabledState(v); setPref("warmupRestEnabled", v); }
  function setRestTimerSoundEnabled(v) { setRestTimerSoundEnabledState(v); setPref("restTimerSoundEnabled", v); }
  function setRestTimerSound(v) { setRestTimerSoundState(v); setPref("restTimerSound", v); }
  function setRestTimerVibrationEnabled(v) { setRestTimerVibrationEnabledState(v); setPref("restTimerVibrationEnabled", v); }
  function setRestTimerVibration(v) { setRestTimerVibrationState(v); setPref("restTimerVibration", v); }
  function setRestTimerNotificationEnabled(v) { setRestTimerNotificationEnabledState(v); setPref("restTimerNotificationEnabled", v); }
  function setMuscleNameMode(v) { setMuscleNameModeState(v); setPref("muscleNameMode", v); }
  function setScoreDisplay(v) { setScoreDisplayState(v); setPref("scoreDisplay", v); }
  function setWeightEntryMode(v) { setWeightEntryModeState(v); setPref("weightEntryMode", v); }
  function setPlate55Scope(v) { setPlate55ScopeState(v); setPref("plate55Scope", v); }
  function setTrainingIdeology(v) { setTrainingIdeologyState(v); setPref("trainingIdeology", v); }
  function setWarmupPercentSchemes(v) { setWarmupPercentSchemesState(v); setPref("warmupPercentSchemes", v); }
  function setTimeFormat(v) { setTimeFormatState(v); setPref("timeFormat", v); }
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date(); d.setDate(1); return d;
  });
  const [profile, setProfile] = useState(null);
  const isRealAdmin = !!profile?.is_admin;
  const isRealCreator = !!profile?.is_creator;
  // Lets an admin preview the app as a regular user without a second
  // account. Toggled from the Admin menu; persisted so it survives a
  // refresh. The Admin menu entry itself always stays reachable off
  // `isRealAdmin`, never off this, so flipping to "normal" can't lock
  // the admin out of flipping back.
  const effectiveIsAdmin = isRealAdmin && adminViewMode === "admin";
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [showPreferencesScreen, setShowPreferencesScreen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Always pull "all" history once — the range selector filters it
        // client-side, and the calendar needs the full picture anyway.
        const [h, p] = await Promise.all([fetchWorkoutHistory(user.id, null), fetchProfile(user.id)]);
        if (cancelled) return;
        setHistory(h);
        if (p) {
          setProfile(p);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    })();
    return () => { cancelled = true; };
  }, [user.id]);

  // Which halves of the app are on (Settings > What you track). At least
  // one always is.
  const [tracks, setTracks] = useState(() => ({ lift: getPrefs().trackLifting !== false, run: getPrefs().trackRunning !== false }));
  function toggleTrack(kind) {
    const next = { ...tracks, [kind]: !tracks[kind] };
    if (!next.lift && !next.run) return;
    setTracks(next);
    setPref(kind === "lift" ? "trackLifting" : "trackRunning", next[kind]);
    if (kind === "run") markRunningChosen();
  }
  // First visit to Run asks whether to keep it. Using the Settings switch
  // counts as an answer, and so does already having runs.
  const [runningChosen, setRunningChosen] = useState(() => !!getPrefs().runningChoiceMade);
  function markRunningChosen() {
    setRunningChosen(true);
    setPref("runningChoiceMade", true);
  }

  const [offeredImport, setOfferedImport] = useState(() => !!getPrefs().runImportOffered);
  function importOffered() { setOfferedImport(true); setPref("runImportOffered", true); }

  // Bottom menu (v1.35.0). Settings is a layer (showMenu), not a tab.
  const [openProgram, setOpenProgram] = useState(null); // which one to show when opened from Home
  const [tab, setTab] = useState("home"); // home | lift | run | program

  // Runs, shoes, zones and program, shared by Home, Run and Program. If it
  // can't load, Home simply leaves those parts out.
  const training = useTraining(user.id, tracks);
  const trainingData = training.data;
  const [runDraft, setRunDraft] = useState(null); // { date, session, run } while the run form is open
  const [runOpen, setRunOpen] = useState(null); // id of the saved run being looked at
  const [sharing, setSharing] = useState(null); // { runId } or { programId } while the image sheet is open
  // A saved run opens to read, with Edit on it. Only a new one starts on the form.
  const openRunDraft = (draft) => (draft.run ? setRunOpen(draft.run.id) : setRunDraft(draft));

  const [runPanel, setRunPanel] = useState(null); // null | "zones" | "shoes" | "import" | "runs" | "races" | "types", opened from Run or Settings
  const [showLiftPrefs, setShowLiftPrefs] = useState(false);

  // Today across every program you're in.
  const todays = useMemo(() => (trainingData?.programs.length ? todaysSessions(trainingData.programs, trainingData.today) : null), [trainingData]);
  const todaysLeft = (todays || []).filter((x) => !x.done);
  const withShoe = (x) => { const s = x.kind === "run" && defaultShoe(trainingData.shoes, x.run_type); return s ? `${x.label} in ${shoeName(s)}` : x.label; };
  const todaysPlan = !todays ? null : todays.length === 0 ? "Rest day" : todaysLeft.map(withShoe).join(", ") || "All done today";
  const todaysRun = todaysLeft.find((x) => x.kind === "run") || null;

  // Start on a planned lift: its template if it still exists, otherwise an
  // empty workout. A workout already running always wins.
  async function startPlannedLift(session) {
    if (activeWorkout && !activeWorkout.isPaused) { onResumeWorkout(); return; }
    let hasTemplate = !!session.template_id;
    if (hasTemplate) hasTemplate = await fetchTemplateExercises(session.template_id).then((rows) => rows.length > 0).catch(() => true);
    onStartWorkout(hasTemplate ? { kind: "template", template: { id: session.template_id, name: session.name } } : { kind: "scratch" });
  }

  useEffect(() => {
    if (!profile?.is_admin) return;
    let cancelled = false;
    fetchUnseenFeedbackCount(profile.feedback_last_viewed_at || null)
      .then((n) => { if (!cancelled) setUnseenFeedbackCount(n); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [profile?.is_admin, profile?.feedback_last_viewed_at]);

  // Everyone gets the announcements dot, from two sources merged
  // together: the global broadcast list (compared against when this
  // person last opened the panel) and their own personal notifications
  // (compared by read_at, since those are addressed to them specifically
  // rather than being a one-way broadcast everyone sees the same way).
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchAnnouncements(), fetchMyNotifications(user.id), fetchDismissedAnnouncementIds(user.id)])
      .then(([rows, notifs, dismissedIds]) => {
        if (cancelled) return;
        const dismissed = new Set(dismissedIds);
        const visibleRows = rows.filter((r) => !dismissed.has(r.id));
        const lastViewed = profile?.announcements_last_viewed_at;
        const hasUnseenGlobal = visibleRows.length > 0 && (!lastViewed || new Date(visibleRows[0].created_at) > new Date(lastViewed));
        const hasUnreadPersonal = notifs.some((n) => !n.read_at);
        setUnseenAnnouncements(hasUnseenGlobal || hasUnreadPersonal);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [profile?.announcements_last_viewed_at, user.id]);

  function loadAnnouncementsPanel() {
    Promise.all([fetchAnnouncements(), fetchMyNotifications(user.id), fetchDismissedAnnouncementIds(user.id)])
      .then(([rows, notifs, dismissedIds]) => {
        const dismissed = new Set(dismissedIds);
        const merged = [
          ...rows.filter((r) => !dismissed.has(r.id)).map((r) => ({ ...r, kind: "global" })),
          ...notifs.map((n) => ({ ...n, kind: "personal" })),
        ].sort((a, b) => b.created_at.localeCompare(a.created_at));
        setAnnouncements(merged);
        loadPollVotes(rows.filter((r) => r.poll).map((r) => r.id));
      })
      .catch(() => setAnnouncements([]));
  }

  function loadArchivedAnnouncements() {
    setArchivedAnnouncements(null);
    fetchAnnouncements({ includeArchived: true })
      .then((rows) => {
        const archived = rows.filter((r) => r.archived);
        setArchivedAnnouncements(archived);
        loadPollVotes(archived.filter((r) => r.poll).map((r) => r.id));
      })
      .catch(() => setArchivedAnnouncements([]));
  }

  function loadPollVotes(ids) {
    if (ids.length === 0) return;
    fetchPollVotes(ids)
      .then((votes) => {
        setPollVotes((prev) => {
          const next = { ...prev };
          for (const id of ids) next[id] = votes.filter((v) => v.announcement_id === id);
          return next;
        });
      })
      .catch(() => {});
  }

  function openAnnouncements() {
    setShowAnnouncements(true);
    if (announcements === null) loadAnnouncementsPanel();
    setUnseenAnnouncements(false);
    markAnnouncementsViewed(user.id).then(() => setProfile((p) => (p ? { ...p, announcements_last_viewed_at: new Date().toISOString() } : p))).catch(() => {});
    markNotificationsRead(user.id).catch(() => {});
  }

  function toggleArchivedAnnouncementsView() {
    const next = !showArchivedAnnouncements;
    setShowArchivedAnnouncements(next);
    if (next && archivedAnnouncements === null) loadArchivedAnnouncements();
  }

  // Opens the compose sheet. Pass an existing announcement to edit it in
  // place, or nothing to start a fresh post.
  function openComposeAnnouncement(existing = null) {
    setComposeAnnouncement({
      id: existing?.id || null,
      message: existing?.message || "",
      poll: existing?.poll ? { question: existing.poll.question, options: existing.poll.options.map((o) => o.label) } : null,
    });
  }

  function closeComposeAnnouncement() {
    setComposeAnnouncement(null);
  }

  function addPollToCompose() {
    setComposeAnnouncement((c) => (c ? { ...c, poll: { question: "", options: ["", ""] } } : c));
  }

  function removePollFromCompose() {
    setComposeAnnouncement((c) => (c ? { ...c, poll: null } : c));
  }

  function updateComposePollQuestion(question) {
    setComposeAnnouncement((c) => (c ? { ...c, poll: { ...c.poll, question } } : c));
  }

  function updateComposePollOption(idx, label) {
    setComposeAnnouncement((c) => {
      if (!c) return c;
      const options = [...c.poll.options];
      options[idx] = label;
      return { ...c, poll: { ...c.poll, options } };
    });
  }

  function addComposePollOption() {
    setComposeAnnouncement((c) => (c ? { ...c, poll: { ...c.poll, options: [...c.poll.options, ""] } } : c));
  }

  function removeComposePollOption(idx) {
    setComposeAnnouncement((c) => (c ? { ...c, poll: { ...c.poll, options: c.poll.options.filter((_, i) => i !== idx) } } : c));
  }

  async function submitComposeAnnouncement() {
    if (!composeAnnouncement) return;
    const message = composeAnnouncement.message.trim();
    if (!message) return;

    let poll = null;
    if (composeAnnouncement.poll) {
      const question = composeAnnouncement.poll.question.trim();
      const options = composeAnnouncement.poll.options.map((o) => o.trim()).filter(Boolean);
      if (!question || options.length < 2) return; // guarded against in the UI too
      poll = { question, options: options.map((label, i) => ({ id: String(i + 1), label })) };
    }

    setSavingAnnouncement(true);
    try {
      if (composeAnnouncement.id) {
        await updateAnnouncement(composeAnnouncement.id, { message, poll });
      } else {
        await postAnnouncement(user.id, message, poll);
      }
      closeComposeAnnouncement();
      loadAnnouncementsPanel();
      if (showArchivedAnnouncements) loadArchivedAnnouncements();
    } catch (err) {
      setError(err.message);
    }
    setSavingAnnouncement(false);
  }

  async function archiveAnnouncementRow(a, archived) {
    try {
      await setAnnouncementArchived(a.id, archived);
      loadAnnouncementsPanel();
      if (showArchivedAnnouncements) loadArchivedAnnouncements();
    } catch (err) {
      setError(err.message);
    }
  }

  async function castAnnouncementVote(announcementId, optionId) {
    // Optimistic update so the tap feels instant, then reconciled by the
    // upsert — re-voting replaces this user's prior pick either way.
    setPollVotes((prev) => {
      const existing = (prev[announcementId] || []).filter((v) => v.user_id !== user.id);
      return { ...prev, [announcementId]: [...existing, { announcement_id: announcementId, user_id: user.id, option_id: optionId }] };
    });
    try {
      await castPollVote(announcementId, user.id, optionId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeAnnouncement(id) {
    try {
      await deleteAnnouncement(id);
      setAnnouncements((prev) => (prev || []).filter((a) => !(a.kind === "global" && a.id === id)));
      setArchivedAnnouncements((prev) => (prev || []).filter((a) => a.id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  // Dismiss just hides the item from this person's own view -- for a
  // personal notification that's a straight delete (they're the only
  // one who could ever see it); for a global announcement it can't
  // touch the shared row, so it records a per-user dismissal instead.
  async function dismissAnnouncementItem(a) {
    try {
      if (a.kind === "personal") {
        await dismissNotification(a.id);
      } else {
        await dismissAnnouncementForUser(a.id, user.id);
      }
      setAnnouncements((prev) => (prev || []).filter((x) => !(x.kind === a.kind && x.id === a.id)));
    } catch (err) {
      setError(err.message);
    }
  }

  // Dismiss all: same per-item logic as dismissAnnouncementItem (personal
  // notifications deleted outright, global announcements recorded as a
  // per-user dismissal), just run across everything currently showing
  // instead of one at a time. Best-effort per item -- one failing
  // shouldn't block the rest from clearing, so any that fail just stay
  // in the list rather than the whole action erroring out.
  const [dismissingAll, setDismissingAll] = useState(false);
  async function dismissAllAnnouncements() {
    const current = announcements || [];
    if (current.length === 0) return;
    setDismissingAll(true);
    const succeeded = [];
    await Promise.all(current.map(async (a) => {
      try {
        if (a.kind === "personal") await dismissNotification(a.id);
        else await dismissAnnouncementForUser(a.id, user.id);
        succeeded.push(a);
      } catch {
        // left in the list below; the person can retry individually or hit Dismiss all again
      }
    }));
    setAnnouncements((prev) => (prev || []).filter((x) => !succeeded.some((s) => s.kind === x.kind && s.id === x.id)));
    setDismissingAll(false);
  }

  function filterHistoryByRange(rangeKey) {
    if (!history) return [];
    const def = RANGES.find((r) => r.key === rangeKey) || RANGES[1];
    if (!def.days) return history;
    const cutoff = isoDaysAgo(def.days);
    return history.filter((w) => w.completed_at >= cutoff);
  }

  const volumeFilteredHistory = useMemo(() => filterHistoryByRange(volumeRange), [history, volumeRange]);
  const weightFilteredHistory = useMemo(() => filterHistoryByRange(weightRange), [history, weightRange]);
  const workoutTimeFilteredHistory = useMemo(() => filterHistoryByRange(workoutTimeRange), [history, workoutTimeRange]);
  const muscleFilteredHistory = useMemo(() => filterHistoryByRange(muscleRange), [history, muscleRange]);

  const { entries, dailyVolume: muscleDailyVolumeLb } = useMemo(
    () => summarizeHistory(muscleFilteredHistory),
    [muscleFilteredHistory]
  );
  const { dailyVolume: volumeDailyVolumeLb } = useMemo(
    () => summarizeHistory(volumeFilteredHistory),
    [volumeFilteredHistory]
  );
  const dailyVolume = useMemo(
    () => bucketDailyVolume(volumeDailyVolumeLb.map((d) => ({ ...d, volume: Math.round(toDisplay(d.volume, units)) })), volumeRange),
    [volumeDailyVolumeLb, units, volumeRange]
  );
  const { primary, secondary, fullBodySets } = useMemo(
    () => computeMuscleSetCounts(entries, muscleNameMode, muscleSetsFilter),
    [entries, muscleNameMode, taxonomyVersion, muscleSetsFilter]
  );
  // Computed directly from the raw workout data for the selected range,
  // not derived from the muscle-group breakdown above — that path silently
  // drops sets from any exercise it can't categorize (e.g. a deleted
  // custom exercise), which would quietly undercount the total. Respects
  // the same Sets criteria (working/warmup/both) as the heatmap itself,
  // so the count above the map always matches what's coloring it.
  const totalSetsInRange = useMemo(
    () => muscleFilteredHistory.reduce(
      (total, w) => total + (w.workout_exercises || []).reduce((s, we) => {
        const sets = we.sets || [];
        const counted = muscleSetsFilter === "both" ? sets
          : muscleSetsFilter === "warmup" ? sets.filter((set) => set.is_warmup)
          : sets.filter((set) => !set.is_warmup);
        return s + counted.length;
      }, 0),
      0
    ),
    [muscleFilteredHistory, muscleSetsFilter]
  );
  const weightHistory = useMemo(
    () => bucketWeightHistory(summarizeWeightHistory(weightFilteredHistory), weightRange),
    [weightFilteredHistory, weightRange]
  );
  const workoutTimeData = useMemo(
    () => bucketSeries(summarizeWorkoutDuration(workoutTimeFilteredHistory), workoutTimeRange, "minutes", "sum"),
    [workoutTimeFilteredHistory, workoutTimeRange]
  );
  const myRuns = trainingData?.me.runs; // empty when running is off
  const mileageData = useMemo(() => {
    const days = (RANGES.find((r) => r.key === mileageRange) || RANGES[1]).days;
    const from = toLocalDateStr(isoDaysAgo(days));
    const points = (myRuns || []).filter((r) => r.date >= from).map((r) => ({ date: r.date, miles: Number(r.distance_mi) }));
    return bucketSeries(points, mileageRange, "miles", "sum", 2);
  }, [myRuns, mileageRange]);

  // The chart-lock summary card (below) needs to know each metric's
  // current range to label the selected bucket correctly, since they can
  // now differ per chart.


  // The calendar always reflects real training history, independent of
  // whatever range the volume chart above happens to be showing.
  const { byDate: calendarByDate, workoutsByDate } = useMemo(() => groupWorkoutsByDate(history || []), [history]);
  const monthGrid = useMemo(() => buildMonthGrid(calendarMonth, calendarByDate), [calendarMonth, calendarByDate]);
  const programForecastDates = useMemo(() => plannedDates(trainingData, calendarByDate), [trainingData, calendarByDate]);
  const insight = useMemo(() => buildLastWorkoutInsight(history), [history]);
  const trainingLoadSummary = useMemo(() => computeTrainingLoad(history || []), [history]);
  // Lifts and runs both count. Days (one rest day between two is fine)
  // lead on Home; weeks with 2+ sessions sit with the calendar.
  const trainedDays = useMemo(() => [...(history || []).filter((w) => w.completed_at).map((w) => toLocalDateStr(w.completed_at)), ...(myRuns || []).map((r) => r.date)], [history, myRuns]);
  const streak = dayStreak(trainedDays, toLocalDateStr(new Date()));
  const weekStreak = countWeeks(trainedDays, toLocalDateStr(new Date()));
  const recovery = useMemo(() => computeRecovery(history), [history, nowTick]);
  const [showRecoveryInfo, setShowRecoveryInfo] = useState(false);
  const [iconNotice, setIconNotice] = useState(() => {
    try {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      return ios && window.navigator.standalone === true && localStorage.getItem("dl_icon_notice") !== "v2";
    } catch {
      return false;
    }
  });
  function dismissIconNotice() {
    try { localStorage.setItem("dl_icon_notice", "v2"); } catch { /* ignore */ }
    setIconNotice(false);
  }

  // One thing that day opens it; more than one shows them side by side.
  const [dayOpen, setDayOpen] = useState(null);
  const openWorkout = (id) => setHistoryView({ initialWorkoutId: id });
  const openRun = (run) => openRunDraft({ date: run.date, session: null, run });
  const onDay = (date) => ({ workouts: workoutsByDate[date] || [], runs: (myRuns || []).filter((x) => x.date === date) });
  function handleDayClick(date) {
    const { workouts, runs } = onDay(date);
    if (workouts.length + runs.length > 1) setDayOpen(date);
    else if (workouts.length) openWorkout(workouts[0].id);
    else if (runs.length) openRun(runs[0]);
  }

  // Back gesture on Home (v1.14.3): closes the top-most open overlay,
  // deepest first (admin and settings sub-screens before Settings itself),
  // so back steps out one level at a time. With nothing open, back exits
  // the app as usual (lib/backNav.js).
  const homeBackLayers = [
    [runDraft, () => setRunDraft(null)],
    [runPanel, () => setRunPanel(null)],
    [showLiftPrefs, () => setShowLiftPrefs(false)],
    [muscleDetail, () => setMuscleDetail(null)],
    [historyView, () => setHistoryView(null)],
    [dayOpen, () => setDayOpen(null)], // under a run or workout opened from it
    [showAdminFeedback, () => setShowAdminFeedback(false)],
    [showAdminHome, () => setShowAdminHome(false)],
    [showAdminRoles, () => setShowAdminRoles(false)],
    [showAdminUserActivity, () => setShowAdminUserActivity(false)],
    [showAdminReferralSources, () => setShowAdminReferralSources(false)],
    [showAdminTaxonomy, () => setShowAdminTaxonomy(false)],
    [showAdminBodyMapRegions, () => setShowAdminBodyMapRegions(false)],
    [showArchivedAnnouncements, () => setShowArchivedAnnouncements(false)],
    [showAdmin, () => setShowAdmin(false)],
    [showMachineNames, () => setShowMachineNames(false)],
    [showExerciseLibraryView, () => setShowExerciseLibraryView(false)],
    [showSplitsManager, () => setShowSplitsManager(false)],
    [showProfileEditor, () => setShowProfileEditor(false)],
    [showPreferencesScreen, () => setShowPreferencesScreen(false)],
    [showDangerZone, () => setShowDangerZone(false)],
    [showTerms, () => setShowTerms(false)],
    [showPrivacy, () => setShowPrivacy(false)],
    [showWhatsNew, () => setShowWhatsNew(false)],
    [showWhatsNext, () => setShowWhatsNext(false)],
    [showHelpSupport, () => setShowHelpSupport(false)],
    [showOnboardingSim, () => setShowOnboardingSim(false)],
    [showVersionHistory, () => setShowVersionHistory(false)],
    [showFAQ, () => setShowFAQ(false)],
    [showInstallGuide, () => setShowInstallGuide(false)],
    [showFeedback, () => setShowFeedback(false)],
    [showAnnouncements, () => setShowAnnouncements(false)],
    [showTemplates, () => setShowTemplates(false)],
    [showHomeModulesEditor, () => setShowHomeModulesEditor(false)],
    [showFriends, () => setShowFriends(false)],
    [showGroupSheet, () => setShowGroupSheet(false)],
    [showNewTemplate, () => { setShowNewTemplate(false); setShowStartSheet(true); }],
    [showStartSheet, () => closeStartSheet()],
    [showMenu, () => setShowMenu(false)],
    [tab !== "home", () => setTab("home")],
  ];
  useBackLayer(homeBackLayers.filter(([open]) => !!open).length, () => {
    const top = homeBackLayers.find(([open]) => !!open);
    if (top) top[1]();
  }, 10);

  const desktopSection = showFriends ? "friends"
    : historyView ? "history"
    : showTemplates ? "templates"
    : showExerciseLibraryView ? "library"
    : showMenu ? "settings"
    : tab === "home" ? "dashboard" : tab;
  function goDesktopSection(id) {
    setHistoryView(null);
    setShowTemplates(false);
    setShowExerciseLibraryView(false);
    setShowFriends(false);
    setShowMenu(false);
    setShowPreferencesScreen(false);
    setShowProfileEditor(false);
    setShowHelpSupport(false);
    setMuscleDetail(null);
    setSettingsQuery("");
    if (["lift", "run", "program"].includes(id)) setTab(id);
    else if (id === "dashboard") setTab("home");
    else if (id === "history") setHistoryView({});
    else if (id === "templates") setShowTemplates(true);
    else if (id === "library") setShowExerciseLibraryView(true);
    else if (id === "friends") setShowFriends(true);
    else if (id === "settings") setShowMenu(true);
  }

  if (error) {
    return (
      <div style={{ minHeight: "100dvh", background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ color: T.danger, textAlign: "center", maxWidth: 320 }}>{error}</div>
      </div>
    );
  }

  // Only for people with nothing logged yet, one question at a time.
  const runIntro = trainingData?.me.runs.length !== 0 ? null : !runningChosen && tracks.lift ? "ask" : !offeredImport ? "import" : null;

  // Shown when the Program card is switched off.
  const programRow = todaysPlan && !homeCards.find((c) => c.id === "program")?.enabled && (
    <button onClick={() => setTab("program")} style={{ width: "100%", minHeight: 44, padding: "8px 12px", display: "flex", alignItems: "center", gap: 8, border: `1px solid ${T.line}`, borderRadius: BTN_RADIUS, background: "none", color: T.text, fontFamily: "inherit", fontSize: 14, textAlign: "left" }}>
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ color: T.dim }}>Program</span> <b style={{ fontWeight: 600 }}>{todaysPlan}</b></span>
      <span style={{ color: T.dim }}>›</span>
    </button>
  );

  const homePage = (
    <div style={{ minHeight: "100dvh", background: isDesktop ? T.bg : "#0A0B0D", display: "flex", justifyContent: "center" }}>
      <style>{`button { cursor: pointer; } .home-modules-desktop { column-count: 2; column-gap: 20px; } .home-modules-desktop > * { break-inside: avoid; }`}</style>
      <div style={{ width: "100%", maxWidth: isDesktop ? 1180 : 400, background: T.bg, height: "100dvh", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" }}>

        {tab === "lift" && (
          <TabBody wide={isDesktop}>
            <LiftTab
              history={history}
              resumeLabel={activeWorkout && !activeWorkout.isPaused ? "Resume workout" : null}
              onStart={() => (activeWorkout && !activeWorkout.isPaused ? onResumeWorkout() : setShowStartSheet(true))}
              onOpenWorkout={(id) => setHistoryView({ initialWorkoutId: id })}
              onHistory={() => setHistoryView({})}
              onTemplates={() => setShowTemplates(true)}
              onLibrary={() => setShowExerciseLibraryView(true)}
              onGroup={() => setShowGroupSheet(true)}
            />
          </TabBody>
        )}
        {tab === "run" && (
          <TabBody wide={isDesktop}>
            {runIntro
              ? <RunIntro step={runIntro} onImport={() => { importOffered(); setRunPanel("import"); }} onSkip={importOffered} onKeep={markRunningChosen} onTurnOff={() => { toggleTrack("run"); setTab("home"); flashLobbyNote("Running is off. Turn it back on in Settings."); }} />
              : <RunTab user={user} training={training} onLogRun={openRunDraft} onAllRuns={() => setRunPanel("runs")} onRaces={() => setRunPanel("races")} />}
          </TabBody>
        )}
        {tab === "program" && <TabBody wide={isDesktop}><ProgramScreen user={user} training={training} openId={openProgram} tracks={tracks} onStartLift={startPlannedLift} onLogRun={openRunDraft} onShare={(programId) => setSharing({ programId })} onOpenFriends={() => setShowFriends(true)} /></TabBody>}
        {tab === "home" && (<>
        {/* Header — a fixed flex sibling above the scrolling content, same pattern as the Start Workout bar below, rather than sticky positioning inside the scroll container (which never reliably stuck: the content div's ancestors only had minHeight set, so the whole page scrolled at the window level instead of the div clipping/scrolling internally). */}
        <div style={{ padding: "14px 12px 10px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, background: T.bg, flexShrink: 0 }}>
          <span style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: 15, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase", color: T.dim, whiteSpace: "nowrap", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}>
            {new Date(nowTick).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
          </span>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 2 }}>
            <button onClick={openAnnouncements} aria-label="Announcements" style={{ ...ghostIconBtn, position: "relative" }}>
              <IconBell size={19} />
              {unseenAnnouncements && (
                <span style={{ position: "absolute", top: 4, right: 4, width: 9, height: 9, borderRadius: 999, background: T.accent, border: `2px solid ${T.bg}` }} />
              )}
            </button>
            <button onClick={() => setShowFriends(true)} aria-label="Friends" style={ghostIconBtn}><IconUsers size={20} /></button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "4px 16px 24px" }} onScroll={handleHomeScroll} onClick={() => setLockedTs(null)}>

          {/* v1.29.0: iOS never refreshes a home-screen icon, so installed
              iPhone users get one notice explaining how to pick up the new one. */}
          {iconNotice && (
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "12px 12px 12px 14px", marginBottom: 12, borderRadius: 12, border: `1px solid ${T.line}`, background: T.surface }}>
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: T.text }}>New app icon</span>
                <span style={{ fontSize: 13, color: T.dim, lineHeight: 1.4 }}>iPhone keeps the old one until you remove DeltaLog from your home screen and add it again from Safari (Share, Add to Home Screen). Your workouts are saved to your account.</span>
              </div>
              <button onClick={dismissIconNotice} aria-label="Dismiss" style={{ width: 44, height: 44, marginTop: -6, marginRight: -6, border: "none", background: "none", color: T.dim, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><IconX size={14} /></button>
            </div>
          )}
          {/* v1.26.0 Home: start card at the top replaces the sticky Start bar. */}
          {groupInvites.slice(0, 1).map((inv) => (
            <div key={inv.session_id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", marginBottom: 12, borderRadius: 12, border: `1px solid ${T.accent}`, background: "rgba(196,163,90,0.08)" }}>
              <span style={{ color: T.accent, display: "flex", flexShrink: 0 }}><IconUsers size={18} /></span>
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{inv.host_first_name || `@${inv.host_handle}`} invited you</span>
                <span style={{ fontSize: 12, color: T.dim }}>{inv.session_status === "active" ? "Already lifting" : `${inv.member_count} in the lobby`}</span>
              </div>
              <button onClick={() => declineGroupInvite(inv)} aria-label="Decline invite" style={{ width: 44, height: 44, border: `1px solid ${T.line}`, background: T.surface2, color: T.dim, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, borderRadius: BTN_RADIUS }}><IconX size={14} /></button>
              <button onClick={() => acceptGroupInvite(inv)} disabled={inviteBusy === inv.session_id} style={{ height: 44, padding: "0 16px", border: "none", background: T.accent, color: T.bg, fontSize: 15, fontWeight: 700, flexShrink: 0, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Join</button>
            </div>
          ))}
          {!isDesktop && (() => {
            const resumable = activeWorkout && !activeWorkout.isPaused;
            const lastDay = trainedDays.reduce((a, b) => (b > a ? b : a), "");
            const ds = lastDay ? Math.max(0, daysBetween(lastDay, toLocalDateStr(new Date()))) : null;
            const sub = resumable ? `Running ${activeWorkoutElapsed}`
              : !tracks.lift ? "Log a run whenever you're done"
              : ds === null ? "Log your first workout"
              : ds === 0 ? "Last session today" : ds === 1 ? "Last session yesterday" : `Last session ${ds} days ago`;
            return (
              <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 18, marginBottom: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", fontFamily: "'Saira Condensed', sans-serif", fontSize: 14, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase", color: T.dim }}>
                  <span>{resumable ? "In progress" : "Today"}</span>
                  {homeCardSettings.today.streak && streak > 0 && <span style={{ color: T.accent }}>{streak}-day streak</span>}
                </div>
                <span style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 30, fontWeight: 700, lineHeight: 1, color: T.text }}>{resumable ? "Keep going" : ds === 0 ? "Trained today" : !tracks.lift ? "Ready to run" : tracks.run ? "Ready to train" : "Ready to lift"}</span>
                <span style={{ fontSize: 14, color: T.dim, fontVariantNumeric: "tabular-nums" }}>{sub}</span>
                {resumable ? (
                  <button onClick={onResumeWorkout} style={{ height: 52, border: "none", background: T.accent, color: T.bg, fontSize: 18, fontWeight: 700, ...BTN_HERO }}>Resume workout</button>
                ) : tracks.lift && (
                  <button onClick={() => setShowStartSheet(true)} style={{ height: 52, border: "none", background: T.accent, color: T.bg, fontSize: 18, fontWeight: 700, ...BTN_HERO }}>Start workout</button>
                )}
                {tracks.run && trainingData && (
                  <button onClick={() => setRunDraft({ date: trainingData.today, session: todaysRun, run: null })} style={tracks.lift || resumable
                    ? { height: 46, border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 16, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }
                    : { height: 52, border: "none", background: T.accent, color: T.bg, fontSize: 18, fontWeight: 700, ...BTN_HERO }}>Log run</button>
                )}
                {programRow}
              </div>
            );
          })()}


          {showUpdateNotice && (
            <div style={{ background: "rgba(196,163,90,0.1)", border: `1px solid ${T.accent}`, borderRadius: 12, padding: "12px 14px", marginTop: 8, marginBottom: 8, display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ color: T.text, fontSize: 13, fontWeight: 700, marginBottom: 2 }}>A new version is ready</div>
                <div style={{ color: T.dim, fontSize: 12, lineHeight: 1.4 }}>Close DeltaLog completely and reopen it to update — or tap Reload now.</div>
              </div>
              <button onClick={onApplyUpdate} style={{ flexShrink: 0, padding: "8px 14px", border: "none", background: T.accent, color: T.bg, fontSize: 13, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                Reload now
              </button>
            </div>
          )}

          {unlinkedStravaWorkouts.length > 0 && (
            <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: "12px 14px", marginTop: 8, marginBottom: 8, display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ color: T.text, fontSize: 13, fontWeight: 700, marginBottom: 2 }}>
                  Couldn't auto-link {unlinkedStravaWorkouts.length === 1 ? "a workout" : `${unlinkedStravaWorkouts.length} workouts`} to Strava
                </div>
                <div style={{ color: T.dim, fontSize: 12, lineHeight: 1.4 }}>No matching activity was found automatically. Pick it manually, or dismiss.</div>
              </div>
              <button onClick={() => setStravaModalWorkoutId(unlinkedStravaWorkouts[0].workout_id)} style={{ flexShrink: 0, padding: "8px 14px", border: "none", background: T.accent, color: T.bg, fontSize: 13, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                Link
              </button>
            </div>
          )}

          {history === null ? (
            <InlineLoading label="Loading your history…" padding="40px 0" />
          ) : (
            <>
              <div className={isDesktop ? "home-modules-desktop" : undefined}>
                {lockedTs != null && (() => {
                  const volPoint = dailyVolume.find((d) => d.ts === lockedTs);
                  const weightPoint = weightHistory.find((d) => d.ts === lockedTs);
                  const milesPoint = mileageData.find((d) => d.ts === lockedTs);
                  const timePoint = workoutTimeData.find((d) => d.ts === lockedTs);
                  return (
                    <div style={{ background: T.surface2, border: `1px solid ${T.accent}`, borderRadius: 12, padding: 12, marginBottom: 16 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                          {new Date(lockedTs).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                        </div>
                        <button onClick={() => setLockedTs(null)} aria-label="Clear selected day" style={{ background: "none", border: "none", color: T.dim, padding: 2, display: "flex" }}><IconX size={13} /></button>
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        {tracks.run && (
                          <div style={{ flex: 1, textAlign: "center", borderRight: `1px solid ${T.line}` }}>
                            <div style={{ fontSize: 15, fontWeight: 700, color: T.accent }}>{milesPoint ? exactMiles(milesPoint.miles) : "—"}</div>
                            <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 0.5 }}>Miles</div>
                          </div>
                        )}
                        <div style={{ flex: 1, textAlign: "center" }}>
                          <div style={{ fontSize: 15, fontWeight: 700, color: T.accent }}>{volPoint ? volPoint.volume.toLocaleString() : "—"}</div>
                          <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 0.5 }}>Volume{volPoint ? ` (${units})` : ""}</div>
                        </div>
                        <div style={{ flex: 1, textAlign: "center", borderLeft: `1px solid ${T.line}`, borderRight: `1px solid ${T.line}` }}>
                          <div style={{ fontSize: 15, fontWeight: 700, color: T.green }}>{weightPoint ? weightPoint.weight.toLocaleString() : "—"}</div>
                          <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 0.5 }}>Bodyweight{weightPoint ? ` (${units})` : ""}</div>
                        </div>
                        <div style={{ flex: 1, textAlign: "center" }}>
                          <div style={{ fontSize: 15, fontWeight: 700, color: "#3B82F6" }}>{timePoint ? timePoint.minutes.toLocaleString() : "—"}</div>
                          <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 0.5 }}>Time{timePoint ? " (min)" : ""}</div>
                        </div>
                      </div>
                      <div style={{ fontSize: 10, color: T.dim, marginTop: 6, textAlign: "center" }}>Values only line up across charts if their Training Ranges overlap this date</div>
                    </div>
                  );
                })()}

                {isDesktop && programRow && <div style={{ marginBottom: 16 }}>{programRow}</div>}
                {homeCards.filter((c) => c.enabled && (tracks.lift || ["program", "trends", "calendar"].includes(c.id))).map((c) => {
                  // With lifting off, Trends keeps only bodyweight.
                  const cs = c.id === "trends" && !tracks.lift ? { ...homeCardSettings.trends, volume: false, workoutTime: false } : homeCardSettings[c.id];
                  switch (c.id) {
                    case "program":
                      return trainingData && (
                        <ProgramCard
                          key="program" data={trainingData} showPeople={cs.people}
                          onOpen={(id) => { setOpenProgram(id || null); setTab("program"); }}
                          onStartLift={startPlannedLift}
                          onLogRun={(session) => setRunDraft({ date: trainingData.today, session, run: null })}
                        />
                      );
                    case "today": {
                      if (!cs.lastWorkout && !cs.trainingLoad && !cs.streak) return null;
                      const load = cs.trainingLoad ? trainingLoadSummary : null;
                      const statusColor = insight.status === "overdue" ? T.accent : insight.status === "today" || insight.status === "ready" ? T.green : T.line;
                      return (
                        <div key="today" style={{ background: T.surface, border: `1px solid ${T.line}`, borderLeft: `3px solid ${statusColor}`, borderRadius: 12, padding: "12px 14px", marginBottom: 16 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: cs.lastWorkout ? 10 : 0 }}>
                            <span style={{ fontSize: 15, fontWeight: 700, color: T.text }}>Today</span>
                            {cs.streak && weekStreak > 0 && <span style={{ fontSize: 12.5, color: T.accent, fontWeight: 600, whiteSpace: "nowrap" }}>{weekStreak}-week streak</span>}
                          </div>
                          {cs.lastWorkout && (
                            <>
                            {!recovery ? (
                              <div style={{ fontSize: 13, color: T.dim }}>{insight.tip}</div>
                            ) : (
                              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                {[
                                  { key: "ready", label: "Ready", hint: "48h+ rest", color: T.green, rows: recovery.ready },
                                  { key: "recovering", label: "Recovering", hint: "under 48h", color: tc("#D9894A"), rows: recovery.recovering },
                                ].filter((grp) => grp.rows.length > 0).map((grp) => (
                                  <div key={grp.key} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                    <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                                      <span style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: 13, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: grp.color }}>{grp.label}</span>
                                      <span style={{ fontSize: 11.5, color: T.dim }}>{grp.hint}</span>
                                    </div>
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                      {grp.rows.map((r) => (
                                        <span key={r.group} style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 30, padding: "0 10px", borderRadius: 999, background: T.surface2, border: `1px solid ${T.line}`, fontSize: 13, color: T.text, whiteSpace: "nowrap" }}>
                                          <span style={{ width: 7, height: 7, borderRadius: 4, background: grp.color }} />
                                          {r.group}
                                          <span style={{ color: T.dim, fontVariantNumeric: "tabular-nums" }}>{r.ago}</span>
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                  <span style={{ fontSize: 12, color: T.dim }}>Last workout {insight.daysSince === 0 ? "today" : insight.daysSince === 1 ? "yesterday" : `${insight.daysSince} days ago`}</span>
                                  <button onClick={(e) => { e.stopPropagation(); setShowRecoveryInfo((v) => !v); }} aria-expanded={showRecoveryInfo} aria-label="How recovery is worked out" style={{ width: 44, height: 32, border: "none", background: "none", color: T.dim, display: "flex", alignItems: "center", justifyContent: "flex-end", padding: 0 }}><IconInfo size={15} /></button>
                                </div>
                                {showRecoveryInfo && (
                                  <div style={{ fontSize: 12, lineHeight: 1.45, color: T.dim, background: T.surface2, borderRadius: 10, padding: "10px 12px" }}>
                                    Time since each muscle group last got a working set. Muscle protein synthesis stays raised for about 24 to 48 hours after training (MacDougall et al., 1995), and hitting a muscle about twice a week grows it more than once (Schoenfeld et al., 2016). So 48h is the line for training it hard again. Only groups you've trained in the last 4 weeks show.
                                  </div>
                                )}
                              </div>
                            )}
                            </>
                          )}
                          {load && (
                            <>
                              <button
                                onClick={(e) => { e.stopPropagation(); updateHomeCardSettings({ ...homeCardSettings, today: { ...cs, loadOpen: !cs.loadOpen } }); }}
                                aria-expanded={!!cs.loadOpen}
                                style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, marginTop: cs.lastWorkout ? 10 : 8, padding: cs.lastWorkout ? "10px 0 0" : 0, borderWidth: cs.lastWorkout ? "1px 0 0" : 0, borderStyle: "solid", borderColor: T.line, background: "none", color: T.text, fontSize: 13, textAlign: "left", minHeight: 36 }}
                              >
                                <span style={{ width: 8, height: 8, borderRadius: 999, background: load.zone ? load.zone.color : T.dim, flexShrink: 0 }} />
                                <span style={{ flex: 1 }}>Training load <b style={{ color: load.zone ? load.zone.color : T.dim, fontWeight: 700 }}>{load.zone ? load.zone.label : `building base (${load.daysUntilBaseline}d)`}</b></span>
                                <span style={{ color: T.dim }}>{cs.loadOpen ? "▴" : "›"}</span>
                              </button>
                              {cs.loadOpen && <div style={{ marginTop: 10 }}><TrainingLoadCard history={history} /></div>}
                            </>
                          )}
                        </div>
                      );
                    }
                    case "trends": {
                      const charts = [
                        cs.volume && { key: "volume", label: "Tonnage", el: (
                        <HomeChartCard
                          key="volume"
                          title="Tonnage (weight × reps)"
                          data={dailyVolume}
                          dataKey="volume"
                          color={T.accent}
                          range={volumeRange}
                          onRangeChange={setVolumeRange}
                          tooltipLabel="Tonnage"
                          valueFormatter={(v) => `${v.toLocaleString()} ${units}`}
                          emptyMessage="No completed workouts in this range yet."
                          lockedTs={lockedTs}
                          onLock={setLockedTs}
                        />
                      ) },
                        cs.weight && { key: "weight", label: "Bodyweight", el: (
                        <HomeChartCard
                          key="weight"
                          title="Bodyweight over time"
                          data={weightHistory}
                          dataKey="weight"
                          color={T.green}
                          range={weightRange}
                          onRangeChange={setWeightRange}
                          tooltipLabel="Bodyweight"
                          valueFormatter={(v) => `${v.toLocaleString()} ${units}`}
                          emptyMessage="No bodyweight logged in this range. Add it after a workout or in Settings."
                          lockedTs={lockedTs}
                          onLock={setLockedTs}
                        />
                      ) },
                        cs.workoutTime && { key: "workoutTime", label: "Time", el: (
                        <HomeChartCard
                          key="workoutTime"
                          title="Workout time"
                          data={workoutTimeData}
                          dataKey="minutes"
                          color="#3B82F6"
                          range={workoutTimeRange}
                          onRangeChange={setWorkoutTimeRange}
                          tooltipLabel="Workout time"
                          valueFormatter={(v) => `${v.toLocaleString()} min`}
                          emptyMessage="No completed workouts in this range yet."
                          lockedTs={lockedTs}
                          onLock={setLockedTs}
                        />
                      ) },
                      ].filter(Boolean);
                      const mileage = tracks.run && cs.mileage && (
                        <HomeChartCard
                          title="Mileage"
                          data={mileageData}
                          dataKey="miles"
                          color={T.accent}
                          range={mileageRange}
                          onRangeChange={setMileageRange}
                          tooltipLabel="Mileage"
                          valueFormatter={(v) => `${exactMiles(v)} mi`}
                          emptyMessage="No runs in this range yet."
                          lockedTs={lockedTs}
                          onLock={setLockedTs}
                        />
                      );
                      if (charts.length === 0) return mileage ? <div key="trends">{mileage}</div> : null;
                      if (cs.layout === "separate" || charts.length === 1) {
                        const [first, ...rest] = charts;
                        return first.key === "volume" ? <div key="trends">{first.el}{mileage}{rest.map((ch) => ch.el)}</div> : <div key="trends">{mileage}{charts.map((ch) => ch.el)}</div>;
                      }
                      const active = charts.find((ch) => ch.key === trendsTab) || charts[0];
                      return (
                        <div key="trends">
                          <div style={{ display: "flex", background: T.surface, border: `1px solid ${T.line}`, borderRadius: 10, padding: 3, gap: 3, marginBottom: 8 }}>
                            {charts.map((ch) => (
                              <button key={ch.key} onClick={(e) => { e.stopPropagation(); setTrendsTab(ch.key); }} style={{ flex: 1, padding: "7px 0", borderRadius: 7, border: "none", background: active.key === ch.key ? T.line : "none", color: active.key === ch.key ? T.text : T.dim, fontSize: 12.5, fontWeight: 600 }}>{ch.label}</button>
                            ))}
                          </div>
                          {active.el}
                          {mileage}
                        </div>
                      );
                    }
                    case "weeklyVolume":
                      return (
                        <WeeklyVolumeCard
                          key="weeklyVolume"
                          userId={user.id}
                          history={history}
                          nameMode={muscleNameMode}
                          settings={cs}
                          onSettingsChange={(next) => updateHomeCardSettings({ ...homeCardSettings, weeklyVolume: next })}
                          onSelectMuscle={({ muscle, windowDays, nameMode, hardOnly }) => setMuscleDetail({ muscle, entries: entriesSince(history, windowDays, { hardOnly }), nameMode })}
                        />
                      );
                    case "calendar":
                      return (
                        <div key="calendar" style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 14, padding: 14, marginBottom: 16 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                            <button onClick={() => shiftMonth(setCalendarMonth, -1)} style={navBtn}>‹</button>
                            <div style={{ textAlign: "center" }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                                {calendarMonth.toLocaleString(undefined, { month: "long", year: "numeric" })}
                              </div>
                              {weekStreak > 0 && homeCardSettings.calendar.streak && (
                                <div style={{ fontSize: 10, color: T.accent, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, marginTop: 1 }}>
                                  {weekStreak}-week streak
                                </div>
                              )}
                            </div>
                            <button onClick={() => shiftMonth(setCalendarMonth, 1)} style={navBtn}>›</button>
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 4 }}>
                            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                              <div key={i} style={{ textAlign: "center", fontSize: 10, color: T.dim }}>{d}</div>
                            ))}
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
                            {monthGrid.map((cell, i) => {
                              if (!cell) return <div key={i} />;
                              const { workouts, runs } = onDay(cell.date);
                              const hasWorkout = workouts.length > 0;
                              const isForecast = !hasWorkout && programForecastDates.has(cell.date);
                              const dayRun = runs.length > 0;
                              const clickable = hasWorkout || dayRun;
                              return (
                                <button
                                  key={i}
                                  onClick={() => handleDayClick(cell.date)}
                                  disabled={!clickable}
                                  aria-label={`${dayLabel(cell.date)}${hasWorkout && dayRun ? ", lift and run" : hasWorkout ? ", lift" : dayRun ? ", run" : isForecast ? ", planned" : ""}`}
                                  style={{ position: "relative", aspectRatio: "1", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: hasWorkout ? T.bg : isForecast ? T.accent : T.dim, background: hasWorkout ? T.accent : T.surface2, opacity: 1, border: cell.isToday ? `1px solid ${T.text}` : isForecast ? `1px dashed ${T.accent}` : "none", padding: 0, cursor: clickable ? "pointer" : "default", borderRadius: BTN_RADIUS }}
                                >
                                  {cell.day}
                                  {dayRun && <span style={{ position: "absolute", bottom: 3, left: "50%", width: 5, height: 5, marginLeft: -2.5, borderRadius: 3, background: hasWorkout ? T.bg : T.accent }} />}
                                </button>
                              );
                            })}
                          </div>
                          <div style={{ display: "flex", justifyContent: "center", gap: 14, marginTop: 8, fontSize: 11, color: T.dim }}>
                            {programForecastDates.size > 0 && <span style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 3, border: `1px dashed ${T.accent}` }} />Planned</span>}
                            {trainingData?.me.runs.length > 0 && <span style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 5, height: 5, borderRadius: 3, background: T.accent }} />Run</span>}
                          </div>
                          {homeCardSettings.calendar.history && tracks.lift && (
                          <button
                            onClick={() => setHistoryView({})}
                            style={{ width: "100%", marginTop: 12, padding: "10px 0", border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 14, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, ...BTN_TEXT, borderRadius: BTN_RADIUS }}
                          >
                            View full history <span style={{ color: T.dim }}>›</span>
                          </button>
                          )}
                        </div>
                      );
                    default:
                      return null;
                  }
                })}
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "8px 0 4px" }}>
                <button onClick={() => setShowHomeModulesEditor(true)} style={{ display: "flex", alignItems: "center", gap: 8, height: 44, padding: "0 16px", border: `1px solid ${T.line}`, background: "transparent", color: T.dim, fontSize: 15, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                  <IconPencil size={15} /> Customize home
                </button>
                <Logo size={52} />
              </div>
            </>
          )}
        </div>

        {handleLoaded && !myHandle && (
          <button onClick={() => setShowFriends(true)} style={{ margin: "0 16px 12px", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 12, border: `1px solid ${T.line}`, background: T.surface, color: T.text, textAlign: "left", flexShrink: 0 }}>
            <span style={{ color: T.accent, display: "flex" }}><IconUsers size={20} /></span>
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>Pick your ID</span>
              <span style={{ fontSize: 12.5, color: T.dim }}>So friends can find and add you</span>
            </span>
            <span style={{ color: T.dim }}>›</span>
          </button>
        )}

        </>)}

        {/* Bottom menu (mobile). It stays put on every tab and under
            Settings; desktop has the same places in its sidebar. */}
        {!isDesktop && (
          <nav aria-label="Main" style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(0, 1fr)", borderTop: `1px solid ${T.line}`, background: T.surface, padding: "6px 0 calc(6px + env(safe-area-inset-bottom, 0px))", flexShrink: 0, position: "relative" }}>
            {[
              { id: "dashboard", label: "Home", icon: <IconHome size={22} /> },
              tracks.lift && { id: "lift", label: "Lift", icon: <IconBarbell size={22} /> },
              tracks.run && { id: "run", label: "Run", icon: <IconShoe size={22} /> },
              { id: "program", label: "Program", icon: <IconCalendar size={22} /> },
              { id: "settings", label: "Settings", icon: <IconGear size={22} />, dot: unseenFeedbackCount > 0 },
            ].filter(Boolean).map((t) => {
              const on = desktopSection === t.id;
              return (
                <button key={t.id} onClick={() => goDesktopSection(t.id)} aria-current={on ? "page" : undefined} style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, minHeight: 52, border: "none", background: "transparent", color: on ? T.accent : T.dim, fontSize: 12, fontWeight: on ? 700 : 500 }}>
                  {t.icon}
                  {t.label}
                  {t.dot && <span style={{ position: "absolute", top: 6, left: "calc(50% + 10px)", width: 8, height: 8, borderRadius: 4, background: T.accent }} />}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {showStartSheet && (
        <StartWorkoutSheet
          userId={user.id}
          savedWorkout={activeWorkout?.isPaused ? activeWorkout : null}
          onStartGroup={() => { setShowStartSheet(false); setShowGroupSheet(true); }}
          onNewTemplate={() => { setShowStartSheet(false); setShowNewTemplate(true); }}
          freshTemplate={freshTemplate}
          onClose={closeStartSheet}
          onChoose={(intent) => { setShowStartSheet(false); setFreshTemplate(null); onStartWorkout(intent); }}
        />
      )}

      {showNewTemplate && (
        <Templates
          user={user}
          startNew
          onClose={() => { setShowNewTemplate(false); setShowStartSheet(true); }}
          onSaved={(t) => { setShowNewTemplate(false); setFreshTemplate(t); setShowStartSheet(true); }}
        />
      )}

      {showGroupSheet && (
        <GroupWorkoutSheet
          user={user}
          onClose={() => setShowGroupSheet(false)}
          onOpenFriends={() => { setShowGroupSheet(false); setShowFriends(true); }}
          onSessionCreated={(sid) => { setShowGroupSheet(false); setLobbySession(sid); }}
        />
      )}

      {lobbySession && (
        <GroupLobby
          key={lobbySession}
          user={user}
          sessionId={lobbySession}
          onStart={(plan) => startGroupWorkout(lobbySession, plan)}
          onExit={(msg) => { setLobbySession(null); flashLobbyNote(msg); }}
        />
      )}

      {(() => {
        const inv = !lobbySession && !showGroupSheet && !showStartSheet && groupInvites.find((i) => !dismissedInvites.has(i.session_id));
        return inv ? (
          <GroupInviteModal
            key={inv.session_id}
            invite={inv}
            busy={inviteBusy === inv.session_id}
            onJoin={() => acceptGroupInvite(inv)}
            onDecline={() => declineGroupInvite(inv)}
            onDismiss={() => dismissInvite(inv)}
          />
        ) : null;
      })()}

      {lobbyNote && (
        <div role="status" style={{ position: "fixed", left: "50%", bottom: "calc(96px + env(safe-area-inset-bottom, 0px))", transform: "translateX(-50%)", zIndex: 41, maxWidth: "calc(100% - 32px)", padding: "10px 16px", borderRadius: 12, background: T.surface2, border: `1px solid ${T.line}`, color: T.text, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{lobbyNote}</div>
      )}

      {showMenu && (
        <div style={{ position: "fixed", inset: 0, bottom: isDesktop ? 0 : "calc(65px + env(safe-area-inset-bottom, 0px))", background: T.bg, zIndex: 20, display: "flex", justifyContent: "center", overflowY: "auto" }}>
          <div style={{ width: "100%", maxWidth: 400, height: "fit-content", minHeight: "100%", display: "flex", flexDirection: "column" }}>
            <ScreenHeader title="Settings" backLabel="Close" onBack={() => { setShowMenu(false); setSettingsQuery(""); }} />

            <div style={{ padding: "4px 16px 0" }}>
              <SettingsSearch value={settingsQuery} onChange={setSettingsQuery} />
            </div>

            <div style={{ padding: 16, flex: 1 }}>
              {/* What you track */}
              {settingsMatch("track tracking running runs lifting weightlifting strength training turn off on hide show") && (
              <>
              <SettingsSectionLabel>What you track</SettingsSectionLabel>
              <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, marginBottom: 20, overflow: "hidden" }}>
                {[["lift", "Strength training", IconBarbell], ["run", "Running", IconShoe]].map(([k, label, Icon], i) => {
                  const only = tracks[k] && !tracks[k === "lift" ? "run" : "lift"];
                  return (
                    <button key={k} role="switch" aria-checked={tracks[k]} disabled={only} onClick={() => toggleTrack(k)} style={{ width: "100%", minHeight: 56, padding: "8px 14px", display: "flex", alignItems: "center", gap: 12, border: "none", borderTop: i ? `1px solid ${T.line}` : "none", background: "none", color: T.text, textAlign: "left" }}>
                      <Icon size={20} />
                      <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{label}{only && <span style={{ display: "block", fontSize: 12.5, fontWeight: 400, color: T.dim }}>One of these stays on</span>}</span>
                      <span aria-hidden="true" style={{ width: 44, height: 26, borderRadius: 13, padding: 3, boxSizing: "border-box", background: tracks[k] ? T.accent : T.line, opacity: only ? 0.5 : 1 }}><span style={{ display: "block", width: 20, height: 20, borderRadius: 10, background: tracks[k] ? T.bg : T.dim, marginLeft: tracks[k] ? 18 : 0 }} /></span>
                    </button>
                  );
                })}
                <div style={{ padding: "0 14px 12px", fontSize: 12.5, lineHeight: 1.4, color: T.dim }}>Turning one off hides it. Nothing you've logged is deleted.</div>
              </div>
              </>
              )}

              {/* Lift */}
              {tracks.lift && (settingsMatch("templates workouts reusable build manage") || settingsMatch("exercise library browse muscle scientific detailed generic nicknames equipment pattern custom exercises edit delete") || settingsMatch("machine names hammer strength life fitness gym equipment rename delete setup")) && (
              <>
              <SettingsSectionLabel>Lift</SettingsSectionLabel>
              <TileGrid style={{ marginBottom: 20 }}>
                {settingsMatch("templates workouts reusable build manage") && (
                <SettingsTile
                  icon={<IconList size={20} />}
                  onClick={() => setShowTemplates(true)}
                  title="Templates"
                  subtitle="Reusable workouts"
                />
                )}
                {settingsMatch("exercise library browse muscle scientific detailed generic nicknames equipment pattern custom exercises edit delete") && (
                <SettingsTile
                  icon={<IconBarbell size={20} />}
                  onClick={() => setShowExerciseLibraryView(true)}
                  title="Exercise Library"
                  subtitle="Every exercise, plus yours"
                />
                )}
                {settingsMatch("machine names hammer strength life fitness gym equipment rename delete setup") && (
                <SettingsTile
                  wide={!settingsMatch("templates workouts reusable build manage") && !settingsMatch("exercise library browse muscle scientific detailed generic nicknames equipment pattern custom exercises edit delete")}
                  icon={<IconPencil size={20} />}
                  onClick={() => setShowMachineNames(true)}
                  title="Machine Names"
                  subtitle="Rename or remove machines"
                />
                )}
                {settingsQuery.trim() === "" && <SettingsTile icon={<IconSliders size={20} />} onClick={() => setShowLiftPrefs(true)} title="Lifting preferences" subtitle="Focus, rest timers, logging" />}
              </TileGrid>
              </>
              )}

              {/* Run */}
              {tracks.run && trainingData && settingsMatch("run running shoes mileage heart rate zones hr bpm run types easy recovery long tempo interval strides import strava garmin coros fit gpx") && (
              <>
              <SettingsSectionLabel>Run</SettingsSectionLabel>
              <TileGrid style={{ marginBottom: 20 }}>
                <SettingsTile icon={<IconShoe size={20} />} onClick={() => setRunPanel("shoes")} title="Shoes" subtitle="Miles, races and notes" />
                <SettingsTile icon={<IconHeart size={20} />} onClick={() => setRunPanel("zones")} title="Heart rate zones" subtitle={trainingData.me.settings.hr_zones.length ? (trainingData.me.settings.zones_set_on && daysBetween(trainingData.me.settings.zones_set_on, trainingData.today) > RETEST_DAYS ? "Due for a new test" : `${trainingData.me.settings.hr_zones.length} zones, easy up to ${easyLimit(trainingData.me.settings)} bpm`) : "Not set yet"} />
                <SettingsTile icon={<IconList size={20} />} onClick={() => setRunPanel("types")} title="Run types" subtitle={hiddenRunTypes().length ? offeredRunTypes().map((t) => t.label).join(", ") : "All on"} />
                <SettingsTile icon={<IconDownload size={20} />} onClick={() => setRunPanel("import")} title="Import runs" subtitle="From Strava, Garmin or COROS" />
              </TileGrid>
              </>
              )}

              {/* Social */}
              {settingsMatch("friends id handle username social group workout invite add") && (
              <>
              <SettingsSectionLabel>Social</SettingsSectionLabel>
              <TileGrid style={{ marginBottom: 20 }}>
                <SettingsTile
                  wide
                  icon={<IconUsers size={20} />}
                  onClick={() => setShowFriends(true)}
                  title="Friends"
                  subtitle="Your ID, requests, group workouts"
                />
              </TileGrid>
              </>
              )}

              {/* Profile & Preferences */}
              {settingsMatch("redo setup onboarding profile gender age date of birth weight height preferences units weight lb kg pounds kilograms time format 12h 24h clock muscle names generic detailed scientific training focus rep range hypertrophy strength endurance dots percentile deltalog default set entry manual plate calculator logging type big plates bumpers squats deadlifts rest timer seconds") && (
              <>
              <SettingsSectionLabel>General</SettingsSectionLabel>
              <div style={{ marginBottom: 20 }}>
                {settingsQuery.trim() === "" ? (
                  <TileGrid>
                    {settingsMatch("profile gender age date of birth weight height") && (
                      <SettingsTile
                        icon={<IconUser size={20} />}
                        onClick={() => setShowProfileEditor(true)}
                        title="Profile"
                        subtitle="Body stats for scoring"
                      />
                    )}
                    {/* Browse mode: a single consistent tile, matching every
                        other Settings destination — clicking opens the full
                        Preferences screen rather than dumping the whole
                        field list inline here. */}
                    <SettingsTile
                      icon={<IconSliders size={20} />}
                      onClick={() => setShowPreferencesScreen(true)}
                      title="Preferences"
                      subtitle="Units, clock, theme"
                    />
                    <SettingsTile
                      wide
                      icon={<IconRefresh size={20} />}
                      onClick={() => setShowSetupReplay(true)}
                      title="Redo setup"
                      subtitle="Run setup again, answers kept"
                    />
                  </TileGrid>
                ) : (
                  <>
                    {settingsMatch("profile gender age date of birth weight height") && (
                      <TileGrid style={{ marginBottom: 10 }}>
                        <SettingsTile
                          wide
                          icon={<IconUser size={20} />}
                          onClick={() => setShowProfileEditor(true)}
                          title="Profile"
                          subtitle="Body stats for scoring"
                        />
                      </TileGrid>
                    )}
                    {/* Search mode: surface the exact matching field(s) right
                        here instead of sending someone into a sub-screen to
                        find what they just typed. */}
                    <Preferences user={user} value={preferencesValue} filterQuery={settingsQuery} onChange={handlePreferencesChange} />
                  </>
                )}
              </div>
              </>
              )}

              {/* Guides & Support */}
              {settingsMatch("guides support faq community feedback splits push pull legs") && (
              <>
              <SettingsSectionLabel>Guides & Support</SettingsSectionLabel>
              <TileGrid style={{ marginBottom: 20 }}>
                <SettingsTile
                  wide
                  icon={<IconInfo size={20} />}
                  onClick={() => setShowHelpSupport(true)}
                  title="Guides & Support"
                  subtitle="FAQ, community, and feedback"
                />
              </TileGrid>
              </>
              )}

              {/* Admin */}
              {isRealAdmin && settingsMatch("admin custom exercises feedback bugs simulate new user version history changelog exercise library muscle groups roles permissions creator admin view normal user activity usage last opened last logged churn") && (
                <>
                  <SettingsSectionLabel>Admin</SettingsSectionLabel>
                  <TileGrid style={{ marginBottom: 20 }}>
                    <SettingsTile
                      wide
                      icon={<IconLock size={20} />}
                      onClick={() => setShowAdminHome(true)}
                      title="Admin"
                      badge={unseenFeedbackCount > 0 ? <span style={{ background: T.accent, color: T.bg, fontSize: 11, fontWeight: 700, borderRadius: 999, padding: "1px 7px", lineHeight: 1.5 }}>{unseenFeedbackCount}</span> : null}
                      subtitle="Customs, feedback, versions, testing"
                    />
                  </TileGrid>
                </>
              )}

              {/* Account — kept at the bottom, away from the everyday controls */}
              {settingsMatch("account email sign out logout") && (
              <>
              <SettingsSectionLabel>Account</SettingsSectionLabel>
              <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 14, marginBottom: 20 }}>
                <div style={{ color: T.text, fontSize: 14, marginBottom: 4 }}>{user.email}</div>
                {user.app_metadata?.provider && user.app_metadata.provider !== "email" && (
                  <div style={{ color: T.dim, fontSize: 11, marginBottom: 12 }}>
                    Signed in with {user.app_metadata.provider.charAt(0).toUpperCase() + user.app_metadata.provider.slice(1)}
                  </div>
                )}
                {(!user.app_metadata?.provider || user.app_metadata.provider === "email") && (
                  <div style={{ height: 8 }} />
                )}
                <button onClick={() => supabase.auth.signOut()} style={{ width: "100%", minHeight: 48, padding: "12px 0", border: `1px solid ${T.accent}`, background: "rgba(196,163,90,0.1)", color: T.accent, fontSize: 15, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                  Sign out
                </button>
              </div>
              </>
              )}

              {/* Danger zone */}
              {settingsMatch("danger zone reset delete all data account") && (
              <>
              <SettingsSectionLabel>Danger zone</SettingsSectionLabel>
              <TileGrid>
                <SettingsTile
                  wide
                  danger
                  icon={<IconAlertTriangle size={20} />}
                  onClick={() => setShowDangerZone(true)}
                  title="Danger Zone"
                  subtitle="Reset data or delete account"
                />
              </TileGrid>
              </>
              )}

              <button onClick={shareApp} style={{ width: "100%", minHeight: 52, marginTop: 8, border: "none", background: T.accent, color: T.bg, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, whiteSpace: "nowrap", ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                <IconShare size={17} /> {shareNote || "Share DeltaLog"}
              </button>

              <div style={{ display: "flex", justifyContent: "center", gap: 16, marginTop: 16 }}>
                <button
                  onClick={() => setShowTerms(true)}
                  style={{ background: "none", border: "none", color: T.dim, fontSize: 12.5, textDecoration: "underline", padding: 0 }}
                >
                  Terms & Conditions
                </button>
                <button
                  onClick={() => setShowPrivacy(true)}
                  style={{ background: "none", border: "none", color: T.dim, fontSize: 12.5, textDecoration: "underline", padding: 0 }}
                >
                  Privacy Policy
                </button>
              </div>

              <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 12 }}>
                <button
                  onClick={() => setShowWhatsNew(true)}
                  style={{ background: "none", border: "none", color: T.dim, fontSize: 11, opacity: 0.6, padding: 0 }}
                >
                  v{APP_VERSION} · What's new
                </button>
                <div style={{ color: T.dim, fontSize: 11, opacity: 0.4 }}>·</div>
                <button
                  onClick={() => setShowWhatsNext(true)}
                  style={{ background: "none", border: "none", color: T.dim, fontSize: 11, opacity: 0.6, padding: 0 }}
                >
                  What's next
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showTemplates && <Templates user={user} onClose={() => setShowTemplates(false)} />}
      {showFriends && <Friends user={user} onClose={() => { setShowFriends(false); fetchMyHandle(user.id).then((r) => setMyHandle(r.handle)).catch(() => {}); }} />}
      {pendingAdd && (
        <AddFriendSheet
          userId={user.id}
          handle={pendingAdd}
          onClose={() => { clearPendingAdd(); setPendingAdd(null); }}
          onOpenFriends={() => { clearPendingAdd(); setPendingAdd(null); setShowFriends(true); }}
        />
      )}
      {showPreferencesScreen && (
        <div style={{ position: "fixed", inset: 0, background: T.bg, zIndex: 25, display: "flex", justifyContent: "center", overflowY: "auto" }}>
          <div style={{ width: "100%", maxWidth: 400, minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
            <ScreenHeader title="Preferences" eyebrow="Settings" onBack={() => setShowPreferencesScreen(false)} />
            <div style={{ padding: 16, flex: 1 }}>
              <Preferences user={user} value={preferencesValue} onChange={handlePreferencesChange} hideTraining />
            </div>
          </div>
        </div>
      )}
      {runPanel && trainingData && (
        <Overlay>
          {runPanel === "zones" ? (
            <HrZones user={user} settings={trainingData.me.settings} onCancel={() => setRunPanel(null)} onDone={() => { setRunPanel(null); training.reload(); }} />
          ) : runPanel === "types" ? (
            <RunTypes onClose={() => setRunPanel(null)} />
          ) : runPanel === "runs" ? (
            <AllRuns runs={newestFirst(trainingData.me.runs)} me={trainingData.me} onOpen={openRun} onClose={() => setRunPanel(null)} />
          ) : runPanel === "races" ? (
            <Races data={trainingData} onOpen={openRun} onLog={() => setRunDraft({ date: trainingData.today, session: null, run: null, type: "race" })} onClose={() => setRunPanel(null)} />
          ) : runPanel === "import" ? (
            <ImportRuns user={user} logged={trainingData.me.runs} onClose={() => setRunPanel(null)} onChanged={training.reload} />
          ) : (
            <>
              <PanelHeader title="SHOES"><button onClick={() => setRunPanel(null)} style={quiet}>Done</button></PanelHeader>
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 16 }}><Shoes user={user} data={trainingData} reload={training.reload} /></div>
            </>
          )}
        </Overlay>
      )}
      {showLiftPrefs && <Preferences user={user} value={preferencesValue} onChange={handlePreferencesChange} initialScreen="training" onExit={() => setShowLiftPrefs(false)} />}
      {dayOpen && (() => {
        const { workouts, runs } = onDay(dayOpen);
        return workouts.length + runs.length > 0 && <DaySheet date={dayOpen} workouts={workouts} runs={runs} units={units} onOpenWorkout={openWorkout} onOpenRun={openRun} onClose={() => setDayOpen(null)} />;
      })()}
      {runOpen && trainingData && !runDraft && (() => {
        const run = trainingData.me.runs.find((x) => x.id === runOpen);
        const View = run && isRace(run) ? RaceReport : RunView;
        return run && <Overlay><View user={user} run={run} data={trainingData} onOpen={setRunOpen} onEdit={(r, session = null) => setRunDraft({ date: r.date, session, run: r })} onShare={() => setSharing({ runId: run.id })} onClose={() => setRunOpen(null)} /></Overlay>;
      })()}
      {runDraft && trainingData && (
        <Overlay>
          <LogRun
            user={user} draft={runDraft} data={trainingData}
            onCancel={() => setRunDraft(null)}
            onDone={(saved) => {
              // Editing goes back to the run, deleting closes it, and a new race opens its report.
              if (!saved) setRunOpen(null);
              setRunDraft(null);
              training.reload().then(() => {
                if (saved?.race) setRunOpen(saved.id);
                if (saved?.share) setSharing({ runId: saved.id });
              });
            }}
          />
        </Overlay>
      )}
      {sharing && trainingData && !runDraft && (() => {
        const run = sharing.runId && trainingData.me.runs.find((x) => x.id === sharing.runId);
        return (run || sharing.programId) && <ShareRun user={user} data={trainingData} run={run} programId={sharing.programId} onClose={() => setSharing(null)} />;
      })()}
      {showTerms && <TermsViewer onClose={() => setShowTerms(false)} />}
      {showPrivacy && <PrivacyPolicy user={user} onClose={() => setShowPrivacy(false)} />}
      {showWhatsNew && <WhatsNew onClose={() => setShowWhatsNew(false)} />}
      {showWhatsNext && <WhatsNext onClose={() => setShowWhatsNext(false)} />}
      {autoWhatsNewEntries && <WhatsNew entries={autoWhatsNewEntries} onClose={closeAutoWhatsNew} />}
      {showHelpSupport && (
        <HelpSupport
          onClose={() => setShowHelpSupport(false)}
          onOpenFAQ={() => setShowFAQ(true)}
          onOpenInstallGuide={() => setShowInstallGuide(true)}
          onOpenFeedback={() => setShowFeedback(true)}
          onReplaySetup={() => setShowSetupReplay(true)}
        />
      )}
      {showSetupReplay && (
        <OnboardingFlow
          user={user}
          profile={profile}
          mode="redo"
          onExit={() => {
            setShowSetupReplay(false);
            fetchProfile(user.id).then(setProfile).catch(() => {});
            // Redo saved prefs directly; sync Home's mirrored copies so
            // Settings and the dashboard reflect the new answers at once.
            const p = getPrefs();
            ["units", "muscleNameMode", "scoreDisplay", "trainingIdeology", "targetCalcMethod"].forEach((k) => handlePreferencesChange(k, p[k]));
          }}
        />
      )}
      {showOnboardingSim && <OnboardingSimulator user={user} profile={profile} onClose={() => setShowOnboardingSim(false)} />}
      {showVersionHistory && <VersionHistory onClose={() => setShowVersionHistory(false)} />}
      {showFAQ && <FAQ onClose={() => setShowFAQ(false)} />}
      {showAdminHome && (
        <AdminHome
          onClose={() => setShowAdminHome(false)}
          unseenFeedbackCount={unseenFeedbackCount}
          isCreator={isRealCreator}
          onOpenExercises={() => setShowAdmin(true)}
          onOpenFeedback={() => { setShowAdminFeedback(true); markFeedbackViewed(user.id).then(() => setUnseenFeedbackCount(0)).catch(() => {}); }}
          onOpenRoles={() => setShowAdminRoles(true)}
          onOpenUserActivity={() => setShowAdminUserActivity(true)}
          onOpenReferralSources={() => setShowAdminReferralSources(true)}
          onOpenSplits={() => setShowSplitsManager(true)}
          onOpenTaxonomy={() => setShowAdminTaxonomy(true)}
          onOpenBodyMapRegions={() => setShowAdminBodyMapRegions(true)}
          onSimulateNewUser={() => { setShowOnboardingSim(true); }}
          onOpenVersionHistory={() => setShowVersionHistory(true)}
          adminViewMode={adminViewMode}
          onSetAdminViewMode={setAdminViewMode}
        />
      )}
      {showAdmin && <AdminExercises user={user} onClose={() => setShowAdmin(false)} />}
      {showAdminTaxonomy && <AdminTaxonomyManager onClose={() => setShowAdminTaxonomy(false)} />}
      {showAdminBodyMapRegions && <AdminBodyMapRegionEditor onClose={() => setShowAdminBodyMapRegions(false)} />}
      {showExerciseLibraryView && <ExerciseLibraryView muscleNameMode={muscleNameMode} isAdmin={effectiveIsAdmin} userId={user.id} onClose={() => setShowExerciseLibraryView(false)} />}
      {showMachineNames && <MachineNamesManager user={user} onClose={() => setShowMachineNames(false)} />}
      {muscleDetail && (
        <MuscleSetsDetail
          muscle={muscleDetail.muscle}
          entries={muscleDetail.entries || entries}
          nameMode={muscleDetail.nameMode || "detailed"}
          units={units}
          onClose={() => setMuscleDetail(null)}
          setsFilter={muscleSetsFilter}
        />
      )}
      {showHomeModulesEditor && (
        <HomeModulesEditor tracks={tracks} cards={homeCards} settings={homeCardSettings} onChange={updateHomeCards} onSettingsChange={updateHomeCardSettings} onClose={() => setShowHomeModulesEditor(false)} />
      )}
      {showAdminRoles && <AdminRoles currentUserId={user.id} onClose={() => setShowAdminRoles(false)} />}
      {showAdminUserActivity && isRealCreator && <AdminUserActivity onClose={() => setShowAdminUserActivity(false)} />}
      {showAdminReferralSources && <AdminReferralSources onClose={() => setShowAdminReferralSources(false)} />}
      {showSplitsManager && <SplitsManager onClose={() => setShowSplitsManager(false)} />}
      {showAdminFeedback && <AdminFeedback onClose={() => setShowAdminFeedback(false)} />}
      {showDangerZone && <DangerZone user={user} onClose={() => setShowDangerZone(false)} onDataReset={onDataReset} />}
      {showInstallGuide && (
        <InstallGuide
          onClose={() => {
            setShowInstallGuide(false);
            setPref("installPromptSeen", true);
          }}
        />
      )}
      {showProfileEditor && (
        <ProfileEditor
          profile={profile}
          units={units}
          userId={user.id}
          onClose={() => setShowProfileEditor(false)}
          onSaved={setProfile}
        />
      )}
      {showFeedback && <FeedbackModal user={user} context="settings" onClose={() => setShowFeedback(false)} />}
      {stravaModalWorkoutId && (
        <StravaManualLinkModal
          workoutId={stravaModalWorkoutId}
          onClose={() => setStravaModalWorkoutId(null)}
          onLinked={() => {
            setStravaModalWorkoutId(null);
            setUnlinkedStravaWorkouts((prev) => prev.filter((w) => w.workout_id !== stravaModalWorkoutId));
          }}
        />
      )}
      {showAnnouncements && (
        <div style={{ position: "fixed", inset: 0, background: T.bg, zIndex: 25, display: "flex", justifyContent: "center", overflowY: "auto" }}>
          <div style={{ width: "100%", maxWidth: 400, minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "18px 16px 12px", borderBottom: `1px solid ${T.line}`, display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", gap: 8 }}>
              <button onClick={() => setShowAnnouncements(false)} aria-label="Close" style={{ background: "none", border: `1px solid ${T.line}`, color: T.dim, padding: "4px 10px", fontSize: 13, borderRadius: BTN_RADIUS }}>‹</button>
              <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 22, fontWeight: 700, color: T.text, textAlign: "center" }}>ANNOUNCEMENTS</div>
              {effectiveIsAdmin ? (
                <button onClick={() => openComposeAnnouncement()} aria-label="New announcement" style={{ width: 32, height: 32, border: `1px solid ${T.line}`, background: T.surface, color: T.dim, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: BTN_RADIUS }}>
                  <IconPlus size={16} />
                </button>
              ) : (
                <div style={{ width: 32 }} />
              )}
            </div>
            <div style={{ padding: 16, flex: 1 }}>
              {effectiveIsAdmin && (
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                  <button onClick={toggleArchivedAnnouncementsView} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: T.dim, fontSize: 12, padding: 0 }}>
                    <IconArchive size={13} />
                    {showArchivedAnnouncements ? "Back to active" : "View archived"}
                  </button>
                </div>
              )}

              {showArchivedAnnouncements ? (
                <>
                  {archivedAnnouncements === null && <InlineLoading />}
                  {archivedAnnouncements !== null && archivedAnnouncements.length === 0 && (
                    <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "24px 20px", border: `1px dashed ${T.line}`, borderRadius: 12 }}>Nothing archived.</div>
                  )}
                  {archivedAnnouncements?.map((a) => (
                    <div key={a.id} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: 12, marginBottom: 10, opacity: 0.85 }}>
                      <div style={{ color: T.text, fontSize: 14, lineHeight: 1.4, whiteSpace: "pre-wrap" }}>{a.message}</div>
                      {a.poll && <AnnouncementPoll poll={a.poll} votes={pollVotes[a.id]} userId={user.id} disabled onVote={() => {}} />}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
                        <div style={{ fontSize: 11, color: T.dim }}>{new Date(a.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</div>
                        <div style={{ display: "flex", gap: 12 }}>
                          <button onClick={() => archiveAnnouncementRow(a, false)} style={{ background: "none", border: "none", color: T.dim, fontSize: 11, textDecoration: "underline", padding: 0 }}>Unarchive</button>
                          <button onClick={() => removeAnnouncement(a.id)} style={{ background: "none", border: "none", color: T.dim, fontSize: 11, textDecoration: "underline", padding: 0 }}>Delete</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  {announcements === null && <InlineLoading />}
                  {announcements !== null && announcements.length === 0 && (
                    <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "24px 20px", border: `1px dashed ${T.line}`, borderRadius: 12 }}>Nothing posted yet.</div>
                  )}
                  {announcements && announcements.length > 1 && (
                    <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
                      <button onClick={dismissAllAnnouncements} disabled={dismissingAll} style={{ background: "none", border: `1px solid ${T.line}`, color: T.dim, padding: "5px 10px", fontSize: 13, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                        {dismissingAll ? "Dismissing…" : "Dismiss all"}
                      </button>
                    </div>
                  )}
                  {announcements?.map((a) => (
                    <div key={`${a.kind}-${a.id}`} style={{ background: T.surface, border: `1px solid ${a.kind === "personal" ? T.accent : T.line}`, borderRadius: 12, padding: 12, marginBottom: 10 }}>
                      {a.kind === "personal" && <div style={{ fontSize: 10, color: T.accent, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>Just for you</div>}
                      <div style={{ color: T.text, fontSize: 14, lineHeight: 1.4, whiteSpace: "pre-wrap" }}>{a.message}</div>
                      {a.kind === "global" && a.poll && (
                        <AnnouncementPoll poll={a.poll} votes={pollVotes[a.id]} userId={user.id} disabled={false} onVote={(optionId) => castAnnouncementVote(a.id, optionId)} />
                      )}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
                        <div style={{ fontSize: 11, color: T.dim }}>{new Date(a.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</div>
                        <div style={{ display: "flex", gap: 12 }}>
                          {effectiveIsAdmin && a.kind === "global" && (
                            <>
                              <button onClick={() => openComposeAnnouncement(a)} style={{ background: "none", border: "none", color: T.dim, fontSize: 11, textDecoration: "underline", padding: 0 }}>Edit</button>
                              <button onClick={() => archiveAnnouncementRow(a, true)} style={{ background: "none", border: "none", color: T.dim, fontSize: 11, textDecoration: "underline", padding: 0 }}>Archive</button>
                              <button onClick={() => removeAnnouncement(a.id)} style={{ background: "none", border: "none", color: T.dim, fontSize: 11, textDecoration: "underline", padding: 0 }}>Delete</button>
                            </>
                          )}
                          <button onClick={() => dismissAnnouncementItem(a)} style={{ background: "none", border: "none", color: T.dim, fontSize: 11, textDecoration: "underline", padding: 0 }}>Dismiss</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {composeAnnouncement && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(10,11,13,0.8)", zIndex: 30, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ width: "100%", maxWidth: 420, maxHeight: "88dvh", overflowY: "auto", background: T.bg, borderTop: `1px solid ${T.line}`, borderRadius: "20px 20px 0 0", padding: "20px 20px calc(20px + env(safe-area-inset-bottom, 0px))", boxSizing: "border-box" }}>
            <div style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: 19, fontWeight: 700, color: T.text, marginBottom: 12 }}>
              {composeAnnouncement.id ? "Edit announcement" : "New announcement"}
            </div>
            <textarea
              value={composeAnnouncement.message}
              onChange={(e) => setComposeAnnouncement((c) => ({ ...c, message: e.target.value }))}
              placeholder="What's new…"
              rows={4}
              style={{ width: "100%", background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 13, padding: "8px 10px", outline: "none", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit", marginBottom: 12 }}
            />

            {composeAnnouncement.poll ? (
              <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: 12, marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1 }}>Poll</div>
                  <button onClick={removePollFromCompose} style={{ background: "none", border: "none", color: T.dim, fontSize: 11, textDecoration: "underline", padding: 0 }}>Remove poll</button>
                </div>
                <input
                  value={composeAnnouncement.poll.question}
                  onChange={(e) => updateComposePollQuestion(e.target.value)}
                  placeholder="Ask a question…"
                  style={{ width: "100%", background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 13, padding: "8px 10px", outline: "none", boxSizing: "border-box", marginBottom: 8 }}
                />
                {composeAnnouncement.poll.options.map((opt, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                    <input
                      value={opt}
                      onChange={(e) => updateComposePollOption(i, e.target.value)}
                      placeholder={`Option ${i + 1}`}
                      style={{ flex: 1, background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 13, padding: "8px 10px", outline: "none", boxSizing: "border-box" }}
                    />
                    {composeAnnouncement.poll.options.length > 2 && (
                      <button onClick={() => removeComposePollOption(i)} aria-label="Remove option" style={{ width: 34, border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 14, borderRadius: BTN_RADIUS }}>×</button>
                    )}
                  </div>
                ))}
                <button onClick={addComposePollOption} style={{ background: "none", border: `1px dashed ${T.line}`, borderRadius: 8, color: T.dim, fontSize: 12, padding: "6px 0", width: "100%" }}>+ Add option</button>
              </div>
            ) : (
              <button onClick={addPollToCompose} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", padding: "10px 0", borderRadius: 10, border: `1px dashed ${T.line}`, background: "none", color: T.dim, fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
                <IconPlus size={13} /> Add a poll
              </button>
            )}

            <button
              onClick={submitComposeAnnouncement}
              disabled={
                savingAnnouncement ||
                !composeAnnouncement.message.trim() ||
                (composeAnnouncement.poll && (!composeAnnouncement.poll.question.trim() || composeAnnouncement.poll.options.filter((o) => o.trim()).length < 2))
              }
              style={{ width: "100%", padding: "10px 0", border: "none", background: T.accent, color: T.bg, fontSize: 14, fontWeight: 700, opacity: savingAnnouncement ? 0.6 : 1, marginBottom: 8, ...BTN_TEXT, borderRadius: BTN_RADIUS }}
            >
              {savingAnnouncement ? "Saving…" : composeAnnouncement.id ? "Save changes" : "Post to all users"}
            </button>
            <button onClick={closeComposeAnnouncement} style={{ width: "100%", padding: "10px 0", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 14, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Cancel</button>
          </div>
        </div>
      )}
      {historyView && (
        <WorkoutHistory
          wide={isDesktop}
          history={history || []}
          activeWorkout={activeWorkout}
          onRepeatWorkout={(w) => { setHistoryView(null); onStartWorkout({ kind: "repeat", workout: w }); }}
          initialWorkoutId={historyView.initialWorkoutId}
          dateFilter={historyView.dateFilter}
          units={units}
          timeFormat={timeFormat}
          user={user}
          onClose={() => { setHistoryView(null); training.reload(); }}
          onDeleted={(id) => setHistory((prev) => (prev || []).filter((w) => w.id !== id))}
          onTimingUpdated={(workoutId, startedAt, completedAt) =>
            // Re-sorted since everything else on Home expects history in
            // completed_at order, and a date edit can move it anywhere.
            setHistory((prev) => (prev || []).map((w) => (
              w.id !== workoutId ? w : { ...w, started_at: startedAt, completed_at: completedAt, paused_total_sec: 0 }
            )).sort((a, b) => (a.completed_at || "").localeCompare(b.completed_at || "")))
          }
          onSetUpdated={(workoutId, weId, setNumber, patch) =>
            setHistory((prev) => (prev || []).map((w) => (
              w.id !== workoutId ? w : {
                ...w,
                workout_exercises: (w.workout_exercises || []).map((we) => (
                  we.id !== weId ? we : { ...we, sets: (we.sets || []).map((s) => (s.set_number !== setNumber ? s : { ...s, ...patch })) }
                )),
              }
            )))
          }
          onSetAdded={(workoutId, weId, newSet) =>
            setHistory((prev) => (prev || []).map((w) => (
              w.id !== workoutId ? w : {
                ...w,
                workout_exercises: (w.workout_exercises || []).map((we) => (
                  we.id !== weId ? we : { ...we, sets: [...(we.sets || []), newSet] }
                )),
              }
            )))
          }
          onSetRemoved={(workoutId, weId, setNumber) =>
            setHistory((prev) => (prev || []).map((w) => (
              w.id !== workoutId ? w : {
                ...w,
                workout_exercises: (w.workout_exercises || []).map((we) => (
                  we.id !== weId ? we : {
                    ...we,
                    sets: (we.sets || [])
                      .filter((s) => s.set_number !== setNumber)
                      .map((s) => (s.set_number > setNumber ? { ...s, set_number: s.set_number - 1 } : s)),
                  }
                )),
              }
            )))
          }
          onExerciseAdded={(workoutId, newWe) =>
            setHistory((prev) => (prev || []).map((w) => (
              w.id !== workoutId ? w : { ...w, workout_exercises: [...(w.workout_exercises || []), newWe] }
            )))
          }
          onExerciseRemoved={(workoutId, weId) =>
            setHistory((prev) => (prev || []).map((w) => (
              w.id !== workoutId ? w : { ...w, workout_exercises: (w.workout_exercises || []).filter((we) => we.id !== weId) }
            )))
          }
          onBodyWeightUpdated={(workoutId, bodyWeight) =>
            setHistory((prev) => {
              const updated = (prev || []).map((w) => (
                w.id !== workoutId ? w : { ...w, body_weight: bodyWeight }
              ));
              // Keep the profile's stored weight in sync with whichever
              // completed workout has the most recent body weight entry —
              // not just whichever one was just edited. Editing an older
              // entry shouldn't override a newer one, and clearing the
              // most recent entry should fall back to the next most
              // recent instead of leaving the profile stuck on a stale
              // value.
              const withWeight = updated.filter((w) => w.body_weight != null && w.completed_at);
              withWeight.sort((a, b) => b.completed_at.localeCompare(a.completed_at));
              const nextWeight = withWeight.length > 0 ? withWeight[0].body_weight : null;
              if (profile && nextWeight !== profile.weight) {
                saveProfile(user.id, {
                  gender: profile.gender,
                  dateOfBirth: profile.date_of_birth,
                  weight: nextWeight,
                  weightUnit: profile.weight_unit || getPrefs().units,
                }).then(() => setProfile((p) => (p ? { ...p, weight: nextWeight } : p))).catch(() => {});
              }
              return updated;
            })
          }
        />
      )}
    </div>
  );

  if (!isDesktop) return homePage;
  const resumable = activeWorkout && !activeWorkout.isPaused;
  return (
    <div style={{ display: "flex", height: "100dvh", background: T.bg, overflow: "hidden" }}>
      <DesktopSidebar
        active={desktopSection}
        onNavigate={goDesktopSection}
        tracks={tracks}
        onLogRun={trainingData ? () => setRunDraft({ date: trainingData.today, session: todaysRun, run: null }) : null}
        onStart={() => (resumable ? onResumeWorkout() : setShowStartSheet(true))}
        startLabel={resumable ? "Resume Workout" : "Start Workout"}
        startSub={resumable ? activeWorkoutElapsed : null}
        name={profile && profile.first_name ? `${profile.first_name}${profile.last_name ? ` ${profile.last_name.charAt(0)}.` : ""}` : null}
        handle={myHandle}
      />
      <div style={{ flex: 1, minWidth: 0, position: "relative", transform: "translateZ(0)", overflow: "hidden" }}>
        {homePage}
      </div>
    </div>
  );
}

// One tab's screen; a comfortable reading width on desktop.
function TabBody({ wide, children }) {
  return <div style={{ flex: 1, minHeight: 0, width: "100%", maxWidth: wide ? 560 : "none", margin: "0 auto", display: "flex", flexDirection: "column", color: T.text }}>{children}</div>;
}

const navBtn = { width: 28, height: 28, borderRadius: 999, border: `1px solid ${T.line}`, background: T.surface2, color: T.dim, fontSize: 14 };
const ghostIconBtn = { width: 38, height: 38, border: "none", background: "none", color: T.dim, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, padding: 0 };

function shiftMonth(setCalendarMonth, delta) {
  setCalendarMonth((prev) => {
    const next = new Date(prev);
    next.setMonth(next.getMonth() + delta);
    return next;
  });
}

// Builds a 7-wide grid (nulls for leading blanks) of { day, volume, isToday }
// for the given month, keyed against the byDate volume map.
function buildMonthGrid(monthDate, byDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = toLocalDateStr(new Date());

  const cells = Array(firstDay).fill(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    cells.push({ day, date: dateStr, volume: byDate[dateStr] || 0, isToday: dateStr === todayStr });
  }
  return cells;
}

// Upcoming days with something planned in any of your programs, for the next four
// weeks. Returns a Set of "YYYY-MM-DD" strings.
function plannedDates(data, actualByDate) {
  const dates = new Set();
  if (!data) return dates;
  const { programs, today } = data;
  for (let w = 0; w < 5; w++) {
    for (const p of programs) {
      for (const d of resolveWeek(p.people[0], addDays(mondayOf(today), 7 * w), today).days) {
        if (d.date >= today && d.items.length && !actualByDate[d.date]) dates.add(d.date);
      }
    }
  }
  return dates;
}

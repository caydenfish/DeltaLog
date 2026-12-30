// Shapes used by Program (migration_080). DeltaLog is plain JavaScript, so
// this file is reference only; editors pick it up through JSDoc imports.
export type RunType = "easy" | "recovery" | "long" | "tempo" | "interval" | "strides" | "race";

/** One entry in program_weeks.sessions */
export interface PlannedSession {
  id: string; // stays the same across edits, so ticks survive
  dow: 1 | 2 | 3 | 4 | 5 | 6 | 7; // Monday = 1
  kind: "lift" | "run" | "other";
  name: string;
  template_id?: string | null;
  focus?: ("legs" | "pull" | "core")[];
  run_type?: RunType;
  distance_mi?: number; // a run has this or minutes
  minutes?: number;
  minutes_max?: number; // "15 to 20 min"
  zone?: number; // 1-based; shown in each person's own beats
  hr_max?: number; // older plans: a fixed limit, used when there's no zone
  test?: true; // a 30-minute zone test
  race?: true; // race day or a tune-up race
  lead?: true; // a day before the plan officially starts
  optional?: true; // skipping it isn't a miss
  note?: string;
}
export interface ProgramWeek { program_id: string; user_id: string; starts_on: string; sessions: PlannedSession[] }
export interface Program { id: string; user_id: string; name: string | null; goal_date: string | null; created_at: string }

export interface Run {
  id: string; user_id: string; date: string; run_type: RunType | "other"; surface: "pavement" | "treadmill" | "track" | "trail"; started_at: string | null;
  distance_mi: number; duration_sec: number; readonly avg_pace_sec: number;
  avg_hr: number | null; elevation_ft: number | null;
  shoe_id: string | null; notes: string; race_name: string | null;
  race_info: { effort?: "all_out" | "held_back"; course?: "flat" | "hilly" | "downhill"; weather?: "cool" | "warm" | "hot"; half_sec?: number; goal_sec?: number } | null;
  source: string | null; source_id: string | null; import_id: string | null; // set on imported runs
}
/** Lowest first. The first starts at 0 and the last ends at 250, meaning no limit. easy_zone is 1-based */
export interface RunSettings { user_id: string; hr_zones: { low: number; high: number }[]; easy_zone: number; zones_set_on?: string | null; threshold_hr?: number | null; test_miles?: number | null }
/** Added by hand; runs with a race_name count as races too */
export interface ShoeRace { id: string; user_id: string; shoe_id: string; name: string; date: string; distance_mi: number | null; duration_sec: number }
export interface Shoe { id: string; user_id: string; name: string | null; /* nickname */ brand: string | null; model: string | null; color: string | null; notes: string; starting_mi: number; retire_at_mi: number; retired_at: string | null; /* retired or sold */ default_for: RunType[]; in_rotation: boolean; retired_as: "retired" | "sold"; retired_reason: string | null; readonly total_mi: number }

/** From program_lift_summary() */
export interface LiftSummary {
  workout_id: string; user_id: string; started_at: string; completed_at: string; hard_sets: number;
  exercises: { name: string; muscle_group: string; hard_sets: number; top_set: { weight_lb: number; reps: number; rir: number } }[];
}
export interface Person {
  id: string; name: string; program: Program | null; weeks: ProgramWeek[];
  goal?: { race_miles: number; goal_sec: number | null } | null; // from race_goals
  checks: Set<string>; // "date|session_id"
  settings: RunSettings;
  runs: Run[]; lifts: (LiftSummary & { date: string })[];
}

/** One of data.programs from loadTraining(); people[0] is you */
export interface SharedProgram {
  id: string; name: string | null; goal_date: string | null; owner_id: string; isOwner: boolean; people: Person[];
  members: { user_id: string; handle: string | null; first_name: string | null; last_initial: string; status: "invited" | "active"; joined_at: string | null }[];
}

// Shapes used by Program (migration_080). DeltaLog is plain JavaScript, so
// this file is reference only; editors pick it up through JSDoc imports.
export type RunType = "easy" | "long" | "tempo" | "interval" | "strides";

/** One entry in program_weeks.sessions */
export interface PlannedSession {
  id: string; // stays the same across edits, so ticks survive
  dow: 1 | 2 | 3 | 4 | 5 | 6 | 7; // Monday = 1
  kind: "lift" | "run" | "other";
  name: string;
  template_id?: string | null;
  focus?: ("legs" | "pull" | "core")[];
  run_type?: RunType;
  distance_mi?: number;
}
export interface ProgramWeek { program_id: string; user_id: string; starts_on: string; sessions: PlannedSession[] }
export interface Program { id: string; user_id: string; name: string | null; goal_date: string | null; created_at: string }

export interface Run {
  id: string; user_id: string; date: string; run_type: RunType | "other"; surface: "pavement" | "treadmill" | "track" | "trail"; started_at: string | null;
  distance_mi: number; duration_sec: number; readonly avg_pace_sec: number;
  avg_hr: number | null; elevation_ft: number | null;
  shoe_id: string | null; notes: string;
  source: string | null; source_id: string | null; import_id: string | null; // set on imported runs
}
/** Lowest first. The first starts at 0 and the last ends at 250, meaning no limit. easy_zone is 1-based */
export interface RunSettings { user_id: string; hr_zones: { low: number; high: number }[]; easy_zone: number }
export interface Shoe { id: string; user_id: string; name: string; brand: string | null; model: string | null; color: string | null; notes: string; starting_mi: number; retire_at_mi: number; retired_at: string | null; default_for: RunType[]; in_rotation: boolean; readonly total_mi: number }

/** From program_lift_summary() */
export interface LiftSummary {
  workout_id: string; user_id: string; started_at: string; completed_at: string; hard_sets: number;
  exercises: { name: string; muscle_group: string; hard_sets: number; top_set: { weight_lb: number; reps: number; rir: number } }[];
}
export interface Person {
  id: string; name: string; program: Program | null; weeks: ProgramWeek[];
  checks: Set<string>; // "date|session_id"
  settings: RunSettings;
  runs: Run[]; lifts: (LiftSummary & { date: string })[];
}

/** One of data.programs from loadTraining(); people[0] is you */
export interface SharedProgram {
  id: string; name: string | null; goal_date: string | null; owner_id: string; isOwner: boolean; people: Person[];
  members: { user_id: string; handle: string | null; first_name: string | null; last_initial: string; status: "invited" | "active"; joined_at: string | null }[];
}

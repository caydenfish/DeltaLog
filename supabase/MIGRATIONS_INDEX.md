# DeltaLog Supabase migration index

Full chronological list, current as of `migration_058`. Pair with
`README.md` for the folder conventions, known gaps, and the process
rule. Each row below is short enough to use as the description when you
save the matching file as a Favorite in the Supabase SQL Editor —
Favorite name = filename (minus `.sql`), description = the text here.

## Pre-sequence (run once, before numbering existed)

| File | What it does |
|---|---|
| `migration_001_initial_schema.sql` | The original full schema — exercises, workouts, sets, profiles, auth. Everything starts here. |
| `seed_exercises.sql` | One-time seed: 252 exercises from the source spreadsheet. Run right after 001. |

## Sequential migrations

| # | File | What it does |
|---|---|---|
| 002 | `migration_002_workout_summary.sql` | Post-workout capture fields; speeds up dashboard queries. |
| 003 | `migration_003_templates.sql` | Workout templates (`workout_templates`, `template_exercises`). |
| 004 | `migration_004_custom_exercises_and_rest.sql` | User-created custom exercises + persistent per-exercise rest timers. |
| 005 | `migration_005_profiles.sql` | Profile fields: gender, date of birth, weight, for onboarding. |
| 006 | `migration_006_favorites.sql` | Favorite exercises. |
| 007 | `migration_007_height.sql` | Height field on profiles. |
| 008 | `migration_008_dots_percentile.sql` | DOTS score + real percentile ranking against other users. |
| 009 | `migration_009_feedback.sql` | Feedback table (in-app bug reports / feature requests). |
| 010 | `migration_010_admin_exercises.sql` | Admin visibility into user-submitted custom exercises. |
| 011 | `migration_011_exercise_media.sql` | Exercise demo photos/gifs, replacing the colored muscle dot. |
| 012 | `migration_012_supersets.sql` | Supersets — exercises sharing a `superset_group`. |
| 013 | `migration_013_admin_dismiss_and_feedback.sql` | Admin can dismiss a custom exercise from the review queue. |
| 014 | `migration_014_auto_promote.sql` | Auto-promote to shared library after 3+ independent submitters. **Removed in 031.** |
| 015 | `migration_015_delete_own_exercise.sql` | Lets a user delete their own custom exercise. |
| 016 | `migration_016_archive_exercise.sql` | Archiving a custom exercise (deletion is blocked once logged). |
| 017 | `migration_017_template_ordering.sql` | Manual reordering of the template list. |
| 018 | `migration_018_archive_template.sql` | Archiving templates, mirroring exercise archiving. |
| 019 | `migration_019_profile_name.sql` | Requires first + last name on profiles. |
| 020 | `migration_020_terms_acceptance.sql` | Terms & Conditions acceptance gate. |
| 021 | `migration_021_progress_photos.sql` | Optional progress photos alongside a bodyweight entry. |
| 022 | `migration_022_privacy_and_account_deletion.sql` | Privacy-request feedback type; self-service account deletion (`delete_own_account`). |
| 023 | `migration_023_feedback_management.sql` | Admin can actually manage/resolve feedback submissions. |
| 024 | `migration_024_exercise_aliases.sql` | Exercise search aliases; auto-dismiss known-alias submissions. |
| 025 | `migration_025_warmup_sets.sql` | Warmup sets. |
| 026 | `migration_026_announcements.sql` | Announcements system. |
| 027 | `migration_027_shared_templates.sql` | Template export/import via a short share code. |
| 028 | `migration_028_shared_workouts.sql` | Share a completed workout as a public link. |
| 029 | `migration_029_muscle_groups.sql` | Admin-managed muscle group taxonomy (Tier 1 / Generic). |
| 030 | `migration_030_admin_permissions.sql` | Admin user-permission management (`admin_search_users`, `admin_set_is_admin`). |
| 031 | `migration_031_remove_auto_promote.sql` | Removes 014's auto-promote trigger — promotion is admin-only now. |
| 032 | `migration_032_primary_muscles_array.sql` | Primary muscles become a multi-value array instead of one text field. |
| 033 | `migration_033_promote_consolidation.sql` | Personal notifications + full duplicate-promotion consolidation. |
| 034 | `migration_034_muscle_taxonomy.sql` | Scientific muscle taxonomy (Tier 3). |
| 035 | `migration_035_admin_insert_exercise.sql` | Admin can create a new exercise straight into the shared library. |
| 036 | `migration_036_exercise_library_overhaul.sql` | Full exercise library overhaul (CSV reimport, new columns). |
| 037 | `migration_037_exercise_library_column_reconciliation.sql` | Reconciles exercises table shape after the July 2026 CSV import. |
| — | *(038, 039 — unresolved gap, see README.md)* | |
| 040 | `migration_040_muscle_detailed_tier.sql` | Promotes "Detailed" into its own table — Tier 2 taxonomy. |
| 041 | `migration_041_rename_muscle_scientific.sql` | Safe rename-with-cascade RPC for scientific muscle names. |
| 042 | `migration_042_announcement_polls_archive.sql` | Announcement polls + archiving. |
| 043 | `migration_043_splits.sql` | Admin-managed workout splits (Push/Pull/Legs/Upper/Lower/etc). |
| 044 | `migration_044_referral_source.sql` | Optional "how did you hear about us?" field. |
| — | *(045 — superseded by 046, confirmed harmless, see README.md)* | |
| 046 | `migration_046_muscle_specific_tier.sql` | Fourth taxonomy tier ("Specific"), between Detailed and Scientific. |
| 047 | `migration_047_collapse_specific_tier.sql` | Collapses back to 3 taxonomy tiers (Specific tier removed). |
| 048 | `migration_048_user_activity.sql` | User activity tracking for the admin dashboard (`admin_get_user_activity`). |
| 049 | `migration_049_creator_role.sql` | Adds a Creator tier above Admin (only Creator can grant Admin). |
| 050 | `migration_050_fix_email_type_mismatch.sql` | Fixes a query-type-mismatch error in an admin RPC. |
| 051 | `migration_051_warmup_rest_seconds.sql` | Separate rest-timer override specifically for warmup sets. |
| 052 | `migration_052_referral_sources.sql` | Admin-only aggregate view of referral-source responses. |
| 053 | `migration_053_fix_activity_log_rls.sql` | Fixes a 403 on `log_app_open` (RLS policy gap). |
| 054 | `migration_054_exercise_submissions.sql` | Exercise submission history log (audit trail). |
| 055 | `migration_055_review_notifications.sql` | Admin review notifications; notified merge-as-alias. |
| 056 | `migration_056_backfill_via_aliases.sql` | Broadens the exercise_submissions backfill logic. |
| 057 | `migration_057_security_hardening.sql` | Security Advisor fixes — dropped an exposed view, closed two enumerable share tables, pinned a missing search_path, tightened admin RPC grants. **Not yet run live as of this index — see README.md.** |
| 058 | `migration_058_fix_muscle_group_sync.sql` | Fixes the (previously undocumented) `sync_exercise_muscle_group` trigger — removes the "3+ buckets = auto Full Body" rule and the invalid "X / Y" bucket string, backfills existing rows. |
| 059 | `migration_059_drop_metrics_table.sql` | Drops the empty, unreferenced `Metrics` table found during the live reconciliation. |
| 060 | `migration_060_advisor_followup.sql` | Follow-up from a second Advisor scan: pins search_path on `e1rm`/`dots_score`, stops the `exercise-media` bucket from allowing full file listing, re-applies migration_057's function grants explicitly by role (in case those didn't fully take effect). |
| 061 | `migration_061_dismiss_submission_notifications.sql` | Auto-dismisses the "new custom exercise submitted" admin notification once the submission is handled. |
| 062 | `migration_062_muscle_group_targets.sql` | Per-user weekly set targets per muscle group (My Plan / Weekly Set Goals). |
| 063 | `migration_063_program_generator.sql` | Multi-week program generator: `programs` and related tables. |
| 064 | `migration_064_split_muscle_exclusions.sql` | Region-tier carve-outs per split (e.g. no Rear Delts on Push). |
| 065 | `migration_065_workout_pause.sql` | Pause / save-for-later for in-progress workouts. |
| 066 | `migration_066_dismiss_exercise_fix.sql` | Fixes admin Dismiss on a custom-exercise submission silently doing nothing. |
| 067 | `migration_067_admin_profile_names.sql` | Shows real submitter names on custom exercise submissions. |
| 068 | `migration_068_ppl_core_merge.sql` | Adds Core to Push, Pull, Legs, and Lower splits. |
| 069 | `migration_069_program_warmup_sets.sql` | Warmup-set planning for program-generated days. |
| 070 | `migration_070_body_map_region_muscles.sql` | Admin-editable body-map region to muscle correlation table. |
| 071 | `migration_071_user_preferences.sql` | Server-synced user preferences (previously localStorage only). |
| 072 | `migration_072_strava_integration.sql` | Strava integration: `strava_tokens` (service-role only), `strava_connections`, `strava_oauth_state`, `strava_link_status` tables, plus the pg_cron schedule that drives the delayed-retry check. Requires filling in `<PROJECT_REF>`/`<CRON_SECRET>` before running — see the file's own comments. |
| 073 | `migration_073_rep_schemes.sql` | Per-set rep targets (`rep_scheme jsonb`) on `template_exercises` and `workout_exercises`. Run before deploying v1.13.0. |
| 078 | `migration_078_exercise_default_ideology.sql` | Per-exercise training focus override (`ideology text`) on `exercise_defaults`, so a switch sticks in future sessions. Run before deploying v1.30.0. |
| 079 | `migration_079_exercise_deload.sql` | "Back off this exercise" record (`deload jsonb`) on `exercise_defaults`. Run before deploying v1.33.0. |
| 080 | `migration_080_program_week.sql` | Running and Program: week-based `programs`, `program_weeks`, `program_checks`, `runs`, `run_settings`, `shoes`, `program_partners` and partner read access. Needs 076. Run before deploying v1.35.0. |
| 081 | `migration_081_programs_with_people.sql` | Several programs per person with `program_members`, weeks per person, shoe details. Carries over 080's training partners. Run right before deploying v1.36.0. |
| 082 | `migration_082_run_import.sql` | Track surface, and `source`/`source_id`/`import_id` on `runs` for importing without duplicates. Run after 081, right before deploying v1.37.0. |
| 083 | `migration_083_plans_and_shoe_defaults.sql` | Default shoes per run type, and invites copy the whole multi-week plan. Run after 082, right before deploying v1.38.0. |
| 084 | `migration_084_shared_plans_and_template_groups.sql` | One shared plan per program, template groups, sending templates to friends, shoes in or out of rotation. Run after 083, right before deploying v1.39.0. |
| 085 | `migration_085_recovery_runs.sql` | Recovery as a run type. Run after 084, right before deploying v1.40.0. |
| 086 | `migration_086_shoe_races_and_sold.sql` | Optional shoe nickname, retired or sold with a reason, and races. Run after 085, right before deploying v1.41.0. |
| 087 | `migration_087_zones_that_keep_up.sql` | When heart rate zones were set, the test they came from, and `zone_history` so runs keep the zones of their day. Run after 086, right before deploying v1.44.0. |
| 088 | `migration_088_race_goals.sql` | Goal time per person per program, and test distances kept in `zone_history`. Run after 087, right before deploying v1.45.0. |
| 089 | `migration_089_race_runs.sql` | Race as a run type, and optional race details on `runs`. Runs with a race name become races. Run after 088, right before deploying v1.46.0. |

## Tools (not part of the sequence — never run automatically, no number)

| File | What it does |
|---|---|
| `tools/reset_templates_tables.sql` | Break-glass recovery for migration_003 only — drops + recreates `workout_templates`/`template_exercises`. |
| `tools/diagnostics_taxonomy_audit.sql` | Read-only — verifies the taxonomy after migration_046 (historical; the Specific tier was removed in 047). |
| `tools/audit_muscle_tags.sql` | Read-only — finds exercise muscle tags that don't resolve to the taxonomy, Categories outside the canonical 8, and empty Regions. |
| `tools/report_exercise_gaps.sql` | Read-only — finds exercises with no equivalent after migration_036's reimport. |

## Resolved / closed

- **`Metrics` table** — confirmed empty (0 rows) via live query, dropped in migration_059.
- **038, 039 gap** — no memory of them, nothing else references them. Closed as "claimed and abandoned before ever running." No action needed.

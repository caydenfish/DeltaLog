-- "Back off this exercise": stores a per-exercise deload on the same
-- per-user row as notes, setup and training focus. null = never backed
-- off. Shape (see src/lib/deload.js):
--   { reason: 'heavy' | 'worn' | 'form' | 'pain' | null,
--     startedAt, endsAt, e1rm, weight,      -- weights in lb
--     ignoreBefore,                          -- set by 'heavy'
--     windows: [{ from, to }] }              -- past back-offs, left out
--                                            -- of target averages
-- Covered by the existing exercise_defaults_all_own policy.
alter table exercise_defaults add column if not exists deload jsonb;

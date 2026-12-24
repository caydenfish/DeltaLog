import { useEffect, useState } from "react";
import { fetchCustomExercisesForReview, promoteExerciseToLibrary, dismissCustomExercise, updateCustomExercise, uploadExerciseMedia, fetchExercises, mergeCustomExerciseAsAlias, fetchAllExerciseSubmissions, addExerciseAlias } from "./lib/queries";
import ExerciseThumb from "./ExerciseThumb";
import CustomExerciseModal from "./CustomExerciseModal";
import { IconX } from "./Icons";
import { InlineLoading } from "./LoadingSpinner";
import { themed } from "./lib/theme";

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

function creatorName(r) {
  const full = [r.creator_first_name, r.creator_last_name].filter(Boolean).join(" ");
  return full || null;
}

export default function AdminExercises({ user, onClose }) {
  const [tab, setTab] = useState("queue"); // "queue" | "history"
  const [rows, setRows] = useState(undefined); // undefined = loading
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const [reviewedIds, setReviewedIds] = useState(() => new Set()); // ids an admin has opened the review/edit panel for at least once this session
  const [editingRow, setEditingRow] = useState(null); // row currently open in the review/edit modal
  const [mergingRow, setMergingRow] = useState(null); // row currently picking a merge target
  const [mergeLibrary, setMergeLibrary] = useState(null); // null = not loaded yet
  const [mergeSearch, setMergeSearch] = useState("");
  const [mergingTargetId, setMergingTargetId] = useState(null);
  const [history, setHistory] = useState(undefined); // undefined = not loaded yet
  const [historyFilter, setHistoryFilter] = useState("all"); // "all" | "pending" | "dismissed" | "promoted" | "merged"
  const [historySearch, setHistorySearch] = useState("");

  const load = () => {
    fetchCustomExercisesForReview()
      .then(setRows)
      .catch((err) => setError(err.message));
  };

  useEffect(load, []);

  useEffect(() => {
    if (tab === "history" && history === undefined) {
      fetchAllExerciseSubmissions()
        .then(setHistory)
        .catch((err) => setError(err.message));
    }
  }, [tab]);

  const promote = async (id) => {
    setBusyId(id);
    try {
      await promoteExerciseToLibrary(id);
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err.message);
    }
    setBusyId(null);
  };

  const dismiss = async (id) => {
    setBusyId(id);
    try {
      await dismissCustomExercise(id);
      setRows((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err.message);
    }
    setBusyId(null);
  };

  // Promotes directly from the All Submissions history view. Exists
  // because status here can lag reality -- e.g. a submission dismissed
  // by mistake (or genuinely dismissed, then reconsidered later) has no
  // other path back to the shared library once it's out of the Needs
  // Review queue. Checked against the exercise's actual created_by
  // (still set = genuinely not yet promoted) rather than trusting
  // status, since status is exactly what can drift from the truth.
  const promoteFromHistory = async (h) => {
    if (!h.exercise) return;
    setBusyId(h.id);
    try {
      await promoteExerciseToLibrary(h.exercise.id);
      setHistory((prev) => prev.map((r) => (
        r.id === h.id ? { ...r, status: "promoted", resolved_at: new Date().toISOString(), exercise: { ...r.exercise, created_by: null } } : r
      )));
    } catch (err) {
      setError(err.message);
    }
    setBusyId(null);
  };

  function openReview(row) {
    setReviewedIds((prev) => new Set(prev).add(row.id));
    setEditingRow(row);
  }

  async function handleSaveEdit({ name, muscle, primaryMuscles, secondaryMuscles, equipment, photoFile, existingMediaUrl }) {
    let mediaUrl = existingMediaUrl;
    if (photoFile) mediaUrl = await uploadExerciseMedia(user.id, photoFile);
    const originalName = editingRow.name;
    const updated = await updateCustomExercise(editingRow.id, { name, muscle, primaryMuscles, secondaryMuscles, equipment, mediaUrl });
    // Renamed before promoting? Keep what the submitter originally
    // called it as a search alias, so anyone else who searches under
    // their term still finds this exercise instead of creating another
    // duplicate.
    if (name.trim() && name.trim() !== originalName) {
      await addExerciseAlias(editingRow.id, originalName);
    }
    setRows((prev) => prev.map((r) => (r.id === editingRow.id ? { ...r, ...updated } : r)));
  }

  async function openMerge(row) {
    setMergingRow(row);
    setMergeSearch("");
    setMergeLibrary(null);
    try {
      const lib = await fetchExercises();
      // Only existing shared library exercises make sense as a merge
      // target — merging into another user's still-pending submission
      // would just chain one unreviewed item into another. Refetched
      // fresh every time (not cached) so an exercise promoted earlier
      // in this same session is always found.
      setMergeLibrary(lib.filter((l) => !l.isCustom));
    } catch (err) {
      setError(err.message);
      setMergeLibrary([]);
    }
  }

  async function confirmMerge(target) {
    if (!mergingRow) return;
    setMergingTargetId(target.id);
    try {
      await mergeCustomExerciseAsAlias(mergingRow.id, mergingRow.name, target.id);
      setRows((prev) => prev.filter((r) => r.id !== mergingRow.id));
      setMergingRow(null);
    } catch (err) {
      setError(err.message);
    }
    setMergingTargetId(null);
  }

  const filteredMergeLibrary = (mergeLibrary || []).filter((l) => {
    const q = mergeSearch.trim().toLowerCase();
    if (!q) return true;
    if (l.name.toLowerCase().includes(q)) return true;
    return (l.aliases || []).some((a) => a.toLowerCase().includes(q));
  });

  return (
    <div style={{ position: "fixed", inset: 0, background: T.bg, zIndex: 30, display: "flex", justifyContent: "center", overflowY: "auto" }}>
      <div style={{ width: "100%", maxWidth: 400, minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "18px 16px 12px", borderBottom: `1px solid ${T.line}`, display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", gap: 8, position: "sticky", top: 0, background: T.bg, zIndex: 1 }}>
          <button onClick={onClose} aria-label="Close" style={{ background: "none", border: `1px solid ${T.line}`, color: T.dim, borderRadius: 8, padding: "4px 10px", fontSize: 13 }}>‹</button>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 24, fontWeight: 700, color: T.text, textAlign: "center" }}>CUSTOM EXERCISES</div>
          <div style={{ width: 26 }} />
        </div>

        <div style={{ display: "flex", gap: 8, padding: "12px 16px 0" }}>
          <button
            onClick={() => setTab("queue")}
            style={{ flex: 1, padding: "8px 0", borderRadius: 8, border: `1px solid ${tab === "queue" ? T.accent : T.line}`, background: tab === "queue" ? "rgba(196,163,90,0.1)" : "none", color: tab === "queue" ? T.accent : T.dim, fontSize: 12.5, fontWeight: 700 }}
          >
            Needs Review{rows && rows.length > 0 ? ` (${rows.length})` : ""}
          </button>
          <button
            onClick={() => setTab("history")}
            style={{ flex: 1, padding: "8px 0", borderRadius: 8, border: `1px solid ${tab === "history" ? T.accent : T.line}`, background: tab === "history" ? "rgba(196,163,90,0.1)" : "none", color: tab === "history" ? T.accent : T.dim, fontSize: 12.5, fontWeight: 700 }}
          >
            All Submissions
          </button>
        </div>

        {tab === "queue" && (
        <div style={{ padding: 16, flex: 1 }}>
          <div style={{ color: T.dim, fontSize: 11, marginBottom: 16, lineHeight: 1.5 }}>
            Every custom exercise a user creates lands here for review — nothing gets promoted to the shared library automatically. You'll also get a notification (in Announcements) the moment a new one comes in.
          </div>
          {error && <div style={{ color: T.danger, fontSize: 13, marginBottom: 12 }}>{error}</div>}

          {rows === undefined && <InlineLoading />}

          {rows && rows.length === 0 && (
            <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "24px 0" }}>No custom exercises waiting for review.</div>
          )}

          {rows && rows.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {rows.map((r) => {
                const reviewed = reviewedIds.has(r.id);
                const name = creatorName(r);
                return (
                  <div key={r.id} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                      <ExerciseThumb muscle={r.muscle_group} mediaUrl={r.media_url} size={32} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ color: T.text, fontSize: 14, fontWeight: 600 }}>{r.name}</div>
                        <div style={{ color: T.dim, fontSize: 11 }}>{r.muscle_group} · {(r.equipment || []).join(", ")}</div>
                      </div>
                    </div>
                    <div style={{ color: T.dim, fontSize: 10, marginBottom: 10 }}>
                      Added by {name || "a user"} on {new Date(r.created_at).toLocaleDateString()}
                    </div>
                    <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                      <button
                        onClick={() => dismiss(r.id)}
                        disabled={busyId === r.id}
                        style={{ flex: 1, padding: "8px 0", borderRadius: 8, border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 13, fontWeight: 600 }}
                      >
                        Dismiss
                      </button>
                      <button
                        onClick={() => openReview(r)}
                        disabled={busyId === r.id}
                        style={{ flex: 1, padding: "8px 0", borderRadius: 8, border: `1px solid ${T.line}`, background: reviewed ? "none" : "rgba(196,163,90,0.1)", color: reviewed ? T.dim : T.accent, fontSize: 13, fontWeight: 600 }}
                      >
                        {reviewed ? "Edit" : "Review & Edit"}
                      </button>
                      <button
                        onClick={() => promote(r.id)}
                        disabled={busyId === r.id || !reviewed}
                        title={reviewed ? undefined : "Review the submission first"}
                        style={{ flex: 2, padding: "8px 0", borderRadius: 8, border: "none", background: !reviewed ? T.surface2 : T.green, color: !reviewed ? T.dim : T.bg, fontSize: 13, fontWeight: 700 }}
                      >
                        {busyId === r.id ? "Working…" : "Promote to library"}
                      </button>
                    </div>
                    <button
                      onClick={() => openMerge(r)}
                      disabled={busyId === r.id}
                      style={{ width: "100%", background: "none", border: "none", color: T.dim, fontSize: 11.5, textDecoration: "underline", padding: "2px 0" }}
                    >
                      Same as an exercise already in the library? Merge it in →
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {tab === "history" && (
        <div style={{ padding: 16, flex: 1 }}>
          <div style={{ color: T.dim, fontSize: 11, marginBottom: 12, lineHeight: 1.5 }}>
            Every custom exercise ever submitted, whatever happened to it since — use this to check whether something's already in the library before merging a new duplicate into it.
          </div>
          <input
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Search by name…"
            style={{ width: "100%", background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 14, padding: "10px 12px", outline: "none", boxSizing: "border-box", marginBottom: 10 }}
          />
          <div style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
            {["all", "pending", "promoted", "merged", "dismissed"].map((f) => (
              <button
                key={f}
                onClick={() => setHistoryFilter(f)}
                style={{ padding: "5px 10px", borderRadius: 999, border: `1px solid ${historyFilter === f ? T.accent : T.line}`, background: historyFilter === f ? "rgba(196,163,90,0.1)" : "none", color: historyFilter === f ? T.accent : T.dim, fontSize: 11.5, fontWeight: 600, textTransform: "capitalize" }}
              >
                {f}
              </button>
            ))}
          </div>

          {error && <div style={{ color: T.danger, fontSize: 13, marginBottom: 12 }}>{error}</div>}
          {history === undefined && <InlineLoading />}
          {history && history.length === 0 && (
            <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "24px 0" }}>No submissions logged yet.</div>
          )}
          {history && history.length > 0 && (() => {
            const q = historySearch.trim().toLowerCase();
            const filtered = history.filter((h) => {
              if (historyFilter !== "all" && h.status !== historyFilter) return false;
              if (!q) return true;
              return h.submitted_name.toLowerCase().includes(q) || (h.exercise?.name || "").toLowerCase().includes(q);
            });
            if (filtered.length === 0) {
              return <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "24px 0" }}>No matches.</div>;
            }
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {filtered.map((h) => {
                  const submitter = [h.submitter_first_name, h.submitter_last_name].filter(Boolean).join(" ") || "a user";
                  const statusColor = h.status === "pending" ? T.accent : h.status === "dismissed" ? T.dim : T.green;
                  const renamed = h.exercise && h.exercise.name !== h.submitted_name;
                  // Trust the exercise's actual created_by over `status` --
                  // status can drift from reality (e.g. dismissed by
                  // mistake, or genuinely dismissed and later
                  // reconsidered), and created_by still being set is the
                  // one ground truth for "not actually in the shared
                  // library yet."
                  const stillPrivate = h.exercise && !!h.exercise.created_by && h.status !== "pending";
                  return (
                    <div key={h.id} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 10, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <ExerciseThumb muscle={h.exercise?.muscle_group || h.muscle_group} mediaUrl={h.exercise?.media_url} size={28} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ color: T.text, fontSize: 13.5, fontWeight: 600 }}>
                            {h.submitted_name}{renamed ? ` → now "${h.exercise.name}"` : ""}
                          </div>
                          <div style={{ color: T.dim, fontSize: 10.5 }}>
                            Submitted by {submitter} on {new Date(h.created_at).toLocaleDateString()}
                          </div>
                        </div>
                        <div style={{ color: statusColor, fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, flexShrink: 0 }}>
                          {h.status}
                        </div>
                      </div>
                      {stillPrivate && (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(196,163,90,0.08)", border: `1px solid ${T.accent}`, borderRadius: 8, padding: "6px 8px" }}>
                          <div style={{ color: T.accent, fontSize: 10.5, fontWeight: 600 }}>
                            Marked {h.status}, but never actually promoted — still a private exercise.
                          </div>
                          <button
                            onClick={() => promoteFromHistory(h)}
                            disabled={busyId === h.id}
                            style={{ flexShrink: 0, marginLeft: 8, padding: "5px 10px", borderRadius: 7, border: "none", background: T.green, color: T.bg, fontSize: 11, fontWeight: 700 }}
                          >
                            {busyId === h.id ? "Working…" : "Promote now"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
        )}
      </div>

      {editingRow && (
        <CustomExerciseModal
          initialExercise={editingRow}
          onClose={() => setEditingRow(null)}
          onSave={handleSaveEdit}
          scientificMode
        />
      )}

      {mergingRow && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(10,11,13,0.85)", zIndex: 40, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div style={{ width: "100%", maxWidth: 400, maxHeight: "80dvh", background: T.bg, borderTop: `1px solid ${T.line}`, borderRadius: "16px 16px 0 0", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: 16, borderBottom: `1px solid ${T.line}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: T.text }}>Merge "{mergingRow.name}" into…</div>
                <button onClick={() => setMergingRow(null)} aria-label="Close" style={{ background: "none", border: `1px solid ${T.line}`, color: T.dim, borderRadius: 8, padding: "4px 10px", fontSize: 13 }}><IconX size={12} /></button>
              </div>
              <div style={{ color: T.dim, fontSize: 11.5, marginBottom: 10, lineHeight: 1.4 }}>
                "{mergingRow.name}" stays exactly as-is in that user's own list. It's recorded as a search alias of whatever you pick below, and drops out of this queue.
              </div>
              <input
                value={mergeSearch}
                onChange={(e) => setMergeSearch(e.target.value)}
                placeholder="Search the library"
                autoFocus
                style={{ width: "100%", background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 14, padding: "10px 12px", outline: "none", boxSizing: "border-box" }}
              />
            </div>
            <div style={{ overflowY: "auto", padding: 8, flex: 1 }}>
              {mergeLibrary === null ? (
                <InlineLoading padding="16px" />
              ) : filteredMergeLibrary.length === 0 ? (
                <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: 16 }}>No matches.</div>
              ) : (
                filteredMergeLibrary.slice(0, 40).map((l) => (
                  <button
                    key={l.id}
                    onClick={() => confirmMerge(l)}
                    disabled={mergingTargetId === l.id}
                    style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", padding: "10px 8px", textAlign: "left", borderBottom: `1px solid ${T.line}` }}
                  >
                    <ExerciseThumb muscle={l.muscle} mediaUrl={l.mediaUrl} size={28} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: T.text, fontSize: 14, fontWeight: 600 }}>{l.name}</div>
                      <div style={{ color: T.dim, fontSize: 11 }}>{l.muscle} · {l.equipment}{l.aliases?.length > 0 ? ` · aka ${l.aliases.join(", ")}` : ""}</div>
                    </div>
                    {mergingTargetId === l.id && <span style={{ color: T.dim, fontSize: 11 }}>Merging…</span>}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

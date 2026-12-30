import { getPrefs, setPref } from "../lib/prefs";
import { RUN_TYPES } from "../program/plan";

// Which run types someone wants offered (Settings > Run > Run types).
// Saved as the ones turned off, so a type added later starts out on.
export const hiddenRunTypes = () => (Array.isArray(getPrefs().runTypesOff) ? getPrefs().runTypesOff : []);
export const setHiddenRunTypes = (keys) => setPref("runTypesOff", keys);

// Buttons per row for a list of types.
export const typeCols = (list) => (list.length > 6 ? 4 : list.length > 4 ? 3 : list.length);

// The types to offer. `keep` are ones already in use on what's being
// edited; they stay in the list even when turned off.
export function offeredRunTypes(keep = []) {
  const off = hiddenRunTypes();
  const list = RUN_TYPES.filter((t) => !off.includes(t.key) || keep.includes(t.key));
  return list.length ? list : RUN_TYPES;
}

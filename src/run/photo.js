// Run photos. One per run, in the same private bucket as progress photos:
// only the owner can open them, so people in your programs see the run but
// never the photo. The file is named after the run, so there's no table to
// keep in step, and deleting the account clears them with everything else.
import { supabase } from "../lib/supabaseClient";

const store = () => supabase.storage.from("progress-photos");
const pathFor = (userId, runId) => `${userId}/run-${runId}.jpg`;
const LONGEST = 2400;

// Redrawn smaller as a JPEG. That also drops everything hidden in the
// file, like where it was taken.
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => fail(new Error("Couldn't open that photo. Try a JPG or a screenshot of it.")); i.src = url; });
    const scale = Math.min(1, LONGEST / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    if (!blob) throw new Error("Couldn't open that photo. Try another one.");
    return blob;
  } finally { URL.revokeObjectURL(url); }
}

export async function saveRunPhoto(userId, runId, blob) {
  const { error } = await store().upload(pathFor(userId, runId), blob, { upsert: true, contentType: "image/jpeg" });
  if (error) throw error;
}
// A link that works for an hour, or null when the run has no photo.
export async function loadRunPhoto(userId, runId) {
  const { data, error } = await store().createSignedUrl(pathFor(userId, runId), 3600);
  if (!error) return data.signedUrl;
  if (/not.?found/i.test(error.message || "")) return null;
  throw error;
}
export async function deleteRunPhotos(userId, runIds) {
  for (let i = 0; i < runIds.length; i += 500) {
    const { error } = await store().remove(runIds.slice(i, i + 500).map((id) => pathFor(userId, id)));
    if (error) throw error;
  }
}

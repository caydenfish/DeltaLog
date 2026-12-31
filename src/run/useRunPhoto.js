import { useEffect, useState } from "react";
import { deleteRunPhotos, loadRunPhoto, saveRunPhoto } from "./photo";

// The image sheet opens on top of the run, so a photo changed in one has
// to show in the other.
const watching = new Set();
const tell = (runId, url) => watching.forEach((hear) => hear(runId, url));

// One run's photo, saved as soon as it's picked. `photo` is undefined
// while it's still looking and null when there isn't one. With no run the
// photo is kept on screen only.
export default function useRunPhoto(userId, runId) {
  const [photo, setPhoto] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
    if (!runId) { setPhoto(null); return; }
    let left = false;
    setPhoto(undefined);
    loadRunPhoto(userId, runId).then((url) => { if (!left) setPhoto(url); }).catch(() => { if (!left) { setPhoto(null); setError("Couldn't check for this run's photo. You can still add one."); } });
    const hear = (id, url) => { if (id === runId) setPhoto(url); };
    watching.add(hear);
    return () => { left = true; watching.delete(hear); };
  }, [userId, runId]);

  async function change(work, url, sorry) {
    setBusy(true); setError(null);
    try {
      if (runId) await work();
      setPhoto(url); tell(runId, url);
    } catch { setError(sorry); }
    setBusy(false);
  }
  return {
    photo, busy, error, setError,
    add: (blob) => change(() => saveRunPhoto(userId, runId, blob), URL.createObjectURL(blob), "The photo didn't upload. Check your connection and try again."),
    remove: () => change(() => deleteRunPhotos(userId, [runId]), null, "The photo couldn't be removed. Try again."),
  };
}

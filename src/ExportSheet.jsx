import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import html2canvas from "html2canvas";
import { IconX, IconCheck, IconShare, IconDownload, IconRefresh } from "./Icons";
import { getPrefs, setPref } from "./lib/prefs";
import { ExportFrame, FORMATS, ACCENTS, W, heightFor } from "./exportLayouts";
import { themed } from "./lib/theme";
import { BTN_TEXT, BTN_RADIUS } from "./lib/buttons";

const T = themed({
  bg: "#121418",
  surface: "#1B1E23",
  surface2: "#24282E",
  line: "#2F343B",
  text: "#E6E3D9",
  dim: "#8F949C",
  accent: "#C4A35A",
  danger: "#D0614C",
  accentDeep: "#8A6F33",
  spruce: "#3F6E55",
});

// Instagram's baseline width; every format exports 1080 px wide (Story
// 1080x1920, Post 1080x1350, Square 1080x1080). The frame renders at
// W = 270 CSS px, so capture scale is a flat 4.
const EXPORT_TARGET_WIDTH = 1080;
const MAX_PHOTO_DIM = 2400; // enough to fill a story from a landscape photo
const THUMB_SCALE = 0.3;

// html2canvas places text by measuring each font at normal weight, which
// the app may not have loaded yet. Without this the first image saved had
// its big numbers sitting too high.
const FACES = ["Saira Condensed", "Chakra Petch", "Saira"];
const loadFonts = () => Promise.all(FACES.map((f) => document.fonts?.load(`400 16px '${f}'`))).catch(() => {});

const sectionLabel = { fontSize: 11, color: T.dim, marginBottom: 8, whiteSpace: "nowrap" };
const segment = (on) => ({ flex: 1, padding: "8px 0", fontSize: 13, fontWeight: 600, border: "none", whiteSpace: "nowrap", background: on ? T.accent : "transparent", color: on ? T.bg : T.dim, ...BTN_TEXT, borderRadius: BTN_RADIUS });

// The "Save as image" sheet: live preview, layouts, format, title, colour
// and what to include. Workouts (ExportWorkoutModal) and runs and programs
// (run/ShareRun) hand it their own layouts and data.
//   layouts   [{ key, label, Comp, uses, photo, group }]; photo: true needs
//             a photo, "optional" is fine without one
//   groups    optional [{ key, label }] tabs over the layouts
//   include   [{ key, pref, label }] toggles, with `defaults` for each pref
//   build     (options) => what the layouts draw from, on top of the frame
//   titleFor  (layout) => the title until one is typed
//   photoBar  optional controls for adding a photo
export default function ExportSheet({ onClose, prefKey, layouts, groups, startGroup, startLayout, include, defaults, build, titleFor, dateLabel, photoUrl, photoBoxFor, photoBar, lockedNote, note, zIndex = 70 }) {
  const remembered = getPrefs()[prefKey] || {};
  const hasPhoto = !!photoUrl;
  const open = (l) => l.photo !== true || hasPhoto;
  const inGroup = (g) => (groups ? layouts.filter((l) => l.group === g) : layouts);
  const [group, setGroup] = useState(startGroup);
  const shown = inGroup(group);
  const [layout, setLayout] = useState(() => {
    const want = [remembered[`layout_${startGroup}`], startLayout, remembered.layout].map((key) => inGroup(startGroup).find((l) => l.key === key && open(l))).find(Boolean);
    return (want || inGroup(startGroup).find(open)).key;
  });
  const [format, setFormat] = useState(FORMATS.some((f) => f.key === remembered.format) ? remembered.format : "story");
  const [accent, setAccent] = useState(ACCENTS.includes(remembered.accent) ? remembered.accent : ACCENTS[0]);
  const [opts, setOpts] = useState(() => {
    const o = { ...defaults };
    for (const k of Object.keys(defaults)) if (typeof remembered[k] === "boolean") o[k] = remembered[k];
    return o;
  });
  const [titles, setTitles] = useState({}); // typed ones, per group
  const title = titles[group] || "";
  const setTitle = (v) => setTitles((t) => ({ ...t, [group]: v }));
  const [saving, setSaving] = useState(null); // "save" | "share" | null
  const [saveError, setSaveError] = useState(null);
  const [rawPhotoImg, setRawPhotoImg] = useState(null);
  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const frameRef = useRef(null);
  const containerRef = useRef(null);
  const H = heightFor(format);

  // Photo step 1: fetch and downscale once per underlying photo. Keyed on
  // the URL path, not the signed URL, since the private bucket re-signs
  // on every read and the token changing would otherwise reload it.
  const photoUrlKey = photoUrl ? photoUrl.split("?")[0] : null;
  useEffect(() => {
    if (!photoUrl) { setRawPhotoImg(null); return; }
    let cancelled = false;
    fetch(photoUrl)
      .then((r) => r.blob())
      .then((blob) => new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(objectUrl); resolve(img); };
        img.onerror = (e) => { URL.revokeObjectURL(objectUrl); reject(e); };
        img.src = objectUrl;
      }))
      .then((img) => new Promise((resolve, reject) => {
        const scale = Math.min(1, MAX_PHOTO_DIM / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        const out = new Image();
        out.onload = () => resolve(out);
        out.onerror = reject;
        out.src = canvas.toDataURL("image/jpeg", 0.9);
      }))
      .then((img) => { if (!cancelled) setRawPhotoImg(img); })
      .catch(() => { if (!cancelled) setRawPhotoImg(null); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the stable path should refetch
  }, [photoUrlKey]);

  // Photo step 2: crop to the exact box the active layout draws the photo
  // into (full frame, split top, polaroid window), cover-style. html2canvas
  // doesn't honor object-fit, so the pixels have to already be cropped.
  const box = photoBoxFor(layout, H);
  const boxAspect = box.w / box.h;
  useEffect(() => {
    if (!rawPhotoImg) { setPhotoDataUrl(null); return; }
    const nw = rawPhotoImg.naturalWidth, nh = rawPhotoImg.naturalHeight;
    let sx = 0, sy = 0, sw = nw, sh = nh;
    if (nw / nh > boxAspect) { sw = Math.round(nh * boxAspect); sx = Math.round((nw - sw) / 2); }
    else { sh = Math.round(nw / boxAspect); sy = Math.round((nh - sh) / 2); }
    const outW = Math.min(Math.round(EXPORT_TARGET_WIDTH * (box.w / W)), sw);
    const outH = Math.max(1, Math.round(outW / boxAspect));
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    canvas.getContext("2d").drawImage(rawPhotoImg, sx, sy, sw, sh, 0, 0, outW, outH);
    setPhotoDataUrl(canvas.toDataURL("image/jpeg", 0.92));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawPhotoImg, boxAspect]);

  // A photo just added goes straight to a layout that shows it, and one
  // just removed can't leave a photo layout up.
  const hadPhoto = useRef(hasPhoto);
  useEffect(() => {
    if (!photoBar || hadPhoto.current === hasPhoto) return;
    hadPhoto.current = hasPhoto;
    const now = shown.find((l) => l.key === layout);
    if (hasPhoto ? !now?.photo : now?.photo === true) setLayout((shown.find((l) => (hasPhoto ? l.photo : open(l))) || shown[0]).key);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a photo comes or goes
  }, [hasPhoto]);

  const activeLayout = layouts.find((l) => l.key === layout) || shown[0];
  const optionsFor = (l) => ({ ...opts, accent, title: title.trim() || titleFor(l) });
  const ctx = (l) => { const o = optionsFor(l); return { ...build(o), o, fmt: format, H, photo: photoDataUrl }; };

  function pickGroup(g) {
    setGroup(g);
    setLayout((inGroup(g).find((l) => l.key === remembered[`layout_${g}`] && open(l)) || inGroup(g).find(open)).key);
  }
  function rememberPrefs() {
    setPref(prefKey, { ...remembered, layout, ...(groups ? { [`layout_${group}`]: layout } : {}), format, accent, ...opts });
  }

  useEffect(() => { loadFonts(); }, []);
  async function renderCanvas() {
    if (containerRef.current) containerRef.current.scrollTop = 0;
    await loadFonts();
    return html2canvas(frameRef.current, {
      backgroundColor: T.bg, scale: EXPORT_TARGET_WIDTH / W, useCORS: true, scrollX: 0, scrollY: 0, imageTimeout: 3000,
    });
  }

  const fileName = `deltalog-${(optionsFor(activeLayout).title || "image").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${(dateLabel || "").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;

  async function handleSave() {
    if (!frameRef.current) return;
    setSaving("save");
    setSaveError(null);
    try {
      const canvas = await renderCanvas();
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      rememberPrefs();
    } catch {
      setSaveError("Couldn't generate the image. Try again.");
    }
    setSaving(null);
  }

  // Native share sheet (Instagram, Messages, etc.) where the browser
  // supports sharing files; the button only shows when it does.
  const canShareFiles = typeof navigator !== "undefined" && !!navigator.canShare && (() => {
    try { return navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] }); } catch { return false; }
  })();

  async function handleShare() {
    if (!frameRef.current) return;
    setSaving("share");
    setSaveError(null);
    try {
      const canvas = await renderCanvas();
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      const file = new File([blob], fileName, { type: "image/png" });
      rememberPrefs();
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err && err.name !== "AbortError") setSaveError("Couldn't share the image. Try Save instead.");
    }
    setSaving(null);
  }

  const chip = (on, disabled) => ({
    padding: "7px 12px", borderRadius: 999, fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap",
    border: `1px solid ${on && !disabled ? T.accent : T.line}`,
    background: on && !disabled ? "rgba(196,163,90,0.12)" : "transparent",
    color: on && !disabled ? T.accent : T.dim, opacity: disabled ? 0.4 : 1,
  });

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Save as image" style={{ position: "fixed", inset: 0, background: "rgba(10,11,13,0.85)", zIndex, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 440, maxHeight: "94dvh", display: "flex", flexDirection: "column", background: T.bg, borderTop: `1px solid ${T.line}`, borderRadius: "20px 20px 0 0" }}>
        <div style={{ padding: "16px 16px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 20, fontWeight: 700, color: T.text }}>Save as image</div>
          <button onClick={onClose} aria-label="Close" style={{ background: "none", border: `1px solid ${T.line}`, color: T.dim, padding: "4px 10px", fontSize: 13, borderRadius: BTN_RADIUS }}><IconX size={12} /></button>
        </div>

        <div ref={containerRef} style={{ flex: 1, overflowY: "auto", padding: "0 16px 16px" }}>
          {/* Live preview */}
          <div style={{ display: "flex", justifyContent: "center", background: T.surface2, borderRadius: 14, padding: 14, marginBottom: 14 }}>
            <div style={{ borderRadius: 12, overflow: "hidden", boxShadow: "0 8px 24px rgba(0,0,0,0.35)" }}>
              <ExportFrame layouts={layouts} layout={layout} ctx={ctx(activeLayout)} frameRef={frameRef} />
            </div>
          </div>

          {photoBar}

          {groups && (
            <div role="group" aria-label="What it's about" style={{ display: "flex", background: T.surface2, borderRadius: 10, padding: 3, gap: 3, marginBottom: 14 }}>
              {groups.map((g) => <button key={g.key} onClick={() => pickGroup(g.key)} aria-pressed={group === g.key} style={segment(group === g.key)}>{g.label}</button>)}
            </div>
          )}

          {/* Layout strip: real mini renders of every layout */}
          <div style={sectionLabel}>Layout</div>
          <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 6, marginBottom: 12, marginRight: -16, paddingRight: 16 }}>
            {shown.map((l) => {
              const locked = !open(l);
              const selected = layout === l.key;
              return (
                <button
                  key={l.key}
                  onClick={() => !locked && setLayout(l.key)}
                  aria-label={l.label}
                  aria-pressed={selected}
                  disabled={locked}
                  style={{ flexShrink: 0, background: "none", border: "none", padding: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 5, opacity: locked ? 0.4 : 1 }}
                >
                  <div style={{ width: W * THUMB_SCALE, height: H * THUMB_SCALE, borderRadius: 7, overflow: "hidden", outline: selected ? `2px solid ${T.accent}` : `1px solid ${T.line}`, outlineOffset: selected ? 1 : 0, pointerEvents: "none" }}>
                    <div style={{ transform: `scale(${THUMB_SCALE})`, transformOrigin: "top left" }}>
                      <ExportFrame layouts={layouts} layout={l.key} ctx={ctx(l)} />
                    </div>
                  </div>
                  <span style={{ fontSize: 11, color: selected ? T.text : T.dim, fontWeight: selected ? 600 : 400, whiteSpace: "nowrap" }}>{l.label}</span>
                </button>
              );
            })}
          </div>
          {lockedNote && shown.some((l) => !open(l)) && <div style={{ fontSize: 11.5, color: T.dim, marginTop: -6, marginBottom: 12 }}>{lockedNote}</div>}

          {/* Format */}
          <div style={sectionLabel}>Format</div>
          <div style={{ display: "flex", background: T.surface2, borderRadius: 10, padding: 3, gap: 3, marginBottom: 14 }}>
            {FORMATS.map((f) => (
              <button key={f.key} onClick={() => setFormat(f.key)} aria-pressed={format === f.key} style={segment(format === f.key)}>
                {f.label} <span style={{ opacity: 0.7, fontWeight: 500 }}>{f.sub}</span>
              </button>
            ))}
          </div>

          {/* Title + accent */}
          <div style={{ display: "flex", gap: 12, marginBottom: 14, alignItems: "flex-end" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={sectionLabel}>Title</div>
              <div style={{ display: "flex", alignItems: "center", background: T.surface, border: `1px solid ${T.line}`, borderRadius: 10, padding: "0 8px 0 10px" }}>
                <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 28))} aria-label="Title" placeholder={titleFor(activeLayout)} style={{ flex: 1, minWidth: 0, background: "none", border: "none", outline: "none", color: T.text, fontSize: 14, padding: "9px 0" }} />
                {title && <button onClick={() => setTitle("")} aria-label="Reset title" style={{ background: "none", border: "none", color: T.dim, padding: 4 }}><IconRefresh size={13} /></button>}
              </div>
            </div>
            <div>
              <div style={sectionLabel}>Accent</div>
              <div style={{ display: "flex", gap: 6, height: 38, alignItems: "center" }}>
                {ACCENTS.map((a) => (
                  <button key={a} onClick={() => setAccent(a)} aria-label={`Accent ${a}`} aria-pressed={accent === a} style={{ width: 22, height: 22, borderRadius: 999, background: a, border: accent === a ? `2px solid ${T.text}` : `1px solid ${T.line}`, padding: 0, boxSizing: "border-box" }} />
                ))}
              </div>
            </div>
          </div>

          {/* Include toggles; ones this layout doesn't use are dimmed */}
          <div style={sectionLabel}>Include</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
            {include.map((t) => {
              const disabled = !activeLayout.uses.includes(t.key);
              const on = opts[t.pref];
              return (
                <button key={t.key} onClick={() => !disabled && setOpts((p) => ({ ...p, [t.pref]: !p[t.pref] }))} disabled={disabled} aria-pressed={on && !disabled} style={chip(on, disabled)}>
                  {on && !disabled ? <><IconCheck size={11} /> </> : ""}{t.label}
                </button>
              );
            })}
          </div>
          {note && note(opts) && <div style={{ fontSize: 11.5, color: T.dim, marginTop: -10, marginBottom: 14 }}>{note(opts)}</div>}

          {saveError && <div style={{ color: T.danger, fontSize: 12.5, marginBottom: 10, textAlign: "center" }}>{saveError}</div>}
          <div style={{ display: "flex", gap: 8 }}>
            {canShareFiles && (
              <button onClick={handleShare} disabled={!!saving} style={{ flex: 1, padding: "14px 0", border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, whiteSpace: "nowrap", opacity: saving ? 0.7 : 1, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                <IconShare size={15} /> {saving === "share" ? "Preparing…" : "Share"}
              </button>
            )}
            <button onClick={handleSave} disabled={!!saving} style={{ flex: 1, padding: "14px 0", border: "none", background: T.accent, color: T.bg, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, whiteSpace: "nowrap", opacity: saving ? 0.7 : 1, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
              <IconDownload size={15} /> {saving === "save" ? "Generating…" : "Save image"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

import { IconDownload, IconShoe } from "../Icons";
import { T, Header, condensed, hero, outline } from "../program/ui";

// Shown once, the first time someone opens Run. First: keep running or
// hide it. Then: bring in past runs, which stays in Settings after this.
export default function RunIntro({ step, onKeep, onTurnOff, onImport, onSkip }) {
  const ask = step === "ask";
  const Icon = ask ? IconShoe : IconDownload;
  return (
    <>
      <Header title="RUN" />
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 24, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
        <div style={{ margin: "auto 0", width: "100%", maxWidth: 300, display: "flex", flexDirection: "column", alignItems: "center" }}>
          <Icon size={48} style={{ color: T.accent }} />
          <h2 style={{ margin: "14px 0 6px", fontFamily: condensed, fontSize: 24, fontWeight: 700, color: T.text }}>{ask ? "Do you want to track running?" : "Bring in your past runs?"}</h2>
          <p style={{ margin: "0 0 22px", fontSize: 14, lineHeight: 1.5, color: T.soft }}>{ask ? "Log runs, shoes and heart rate zones alongside your lifting. If you turn it off, it leaves the menu and the rest of the app." : "If you've used Strava, Garmin or COROS, you can add those runs here with a file from them. Anything you've already logged is skipped."}</p>
          <button onClick={ask ? onKeep : onImport} style={hero}>{ask ? "Turn on running" : "Import runs"}</button>
          <button onClick={ask ? onTurnOff : onSkip} style={{ ...outline, width: "100%", height: 48, marginTop: 10 }}>{ask ? "No, hide running" : "Start fresh"}</button>
          <p style={{ margin: "14px 0 0", fontSize: 13, color: T.soft }}>{ask ? "You can change this anytime in Settings." : "You can do this later in Settings, under Run."}</p>
        </div>
      </div>
    </>
  );
}

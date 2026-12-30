import { IconShoe } from "../Icons";
import { T, Header, condensed, hero, outline } from "../program/ui";

// Shown once, the first time someone opens Run: keep running or hide it.
export default function RunIntro({ onKeep, onTurnOff }) {
  return (
    <>
      <Header title="RUN" />
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 24, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
        <div style={{ margin: "auto 0", width: "100%", maxWidth: 300, display: "flex", flexDirection: "column", alignItems: "center" }}>
          <IconShoe size={48} style={{ color: T.accent }} />
          <h2 style={{ margin: "14px 0 6px", fontFamily: condensed, fontSize: 24, fontWeight: 700, color: T.text }}>Do you want to track running?</h2>
          <p style={{ margin: "0 0 22px", fontSize: 14, lineHeight: 1.5, color: T.soft }}>Log runs, shoes and heart rate zones alongside your lifting. If you turn it off, it leaves the menu and the rest of the app.</p>
          <button onClick={onKeep} style={hero}>Turn on running</button>
          <button onClick={onTurnOff} style={{ ...outline, width: "100%", height: 48, marginTop: 10 }}>No, hide running</button>
          <p style={{ margin: "14px 0 0", fontSize: 13, color: T.soft }}>You can change this anytime in Settings.</p>
        </div>
      </div>
    </>
  );
}

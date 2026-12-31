import { useId } from "react";
import { T, tc } from "./lib/theme";

// Mark (v1.25.0): the "Forged" body (heavy miter delta, square plates,
// 120x100 grid). `plain` thickens the delta for tiny icons.
//
// v1.28.0: the mark rests clean (a solid delta, no tears) everywhere.
// `live` is for loading states only: it rests clean too, and every 2.8s
// a ~400ms burst tears it at half height (bone band right, gold band
// left, a third tear lower down, a green channel ghost, scanlines) in
// hard steps, then snaps back to clean. Off for reduced motion.
const DELTA = "60,12 90,64 30,64";
const GREEN = tc("#82AD93");

// Every keyframe rests at 0 / hidden, so the idle pose is the clean mark.
const GLITCH_CSS = `
@keyframes dl-ga { 0%, 79% { transform: translateX(0); } 80% { transform: translateX(5.5px); } 83% { transform: translateX(-4px); } 86% { transform: translateX(8px); } 90% { transform: translateX(3px); } 93%, 100% { transform: translateX(0); } }
@keyframes dl-gb { 0%, 79% { transform: translateX(0); } 80% { transform: translateX(-4px); } 83% { transform: translateX(3px); } 86% { transform: translateX(-8px); } 90% { transform: translateX(-2px); } 93%, 100% { transform: translateX(0); } }
@keyframes dl-gc { 0%, 82% { transform: translateX(0); } 83% { transform: translateX(-6px); } 86% { transform: translateX(4px); } 90% { transform: translateX(-3px); } 93%, 100% { transform: translateX(0); } }
@keyframes dl-on { 0%, 79% { opacity: 0; } 80%, 92% { opacity: 1; } 93%, 100% { opacity: 0; } }
@keyframes dl-off { 0%, 79% { opacity: 1; } 80%, 92% { opacity: 0; } 93%, 100% { opacity: 1; } }
@keyframes dl-gg { 0%, 79% { opacity: 0; transform: translateX(0); } 80% { opacity: 0.9; transform: translateX(3px); } 86% { opacity: 0.9; transform: translateX(-4px); } 90% { opacity: 0.6; transform: translateX(5px); } 93%, 100% { opacity: 0; transform: translateX(0); } }
@keyframes dl-gs { 0%, 79% { opacity: 0; transform: translateX(0); } 80% { opacity: 1; transform: translateX(7px); } 83% { opacity: 0.2; } 86% { opacity: 1; transform: translateX(-6px); } 90% { opacity: 0.4; transform: translateX(3px); } 93%, 100% { opacity: 0; transform: translateX(0); } }
.dl-live .dl-ga { animation: dl-ga 2.8s steps(1, end) infinite; }
.dl-live .dl-gb { animation: dl-gb 2.8s steps(1, end) infinite; }
.dl-live .dl-gc { animation: dl-gc 2.8s steps(1, end) infinite; }
.dl-live .dl-on { animation: dl-on 2.8s steps(1, end) infinite; }
.dl-live .dl-off { animation: dl-off 2.8s steps(1, end) infinite; }
.dl-live .dl-gg { animation: dl-gg 2.8s steps(1, end) infinite; }
.dl-live .dl-gs { animation: dl-gs 2.8s steps(1, end) infinite; }
.dl-on, .dl-gg, .dl-gs { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .dl-live * { animation: none !important; } }
`;

export function MarkBarbell({ metal = T.accent }) {
  return (
    <g fill={metal}>
      <rect x="20" y="72.5" width="80" height="5" />
      <rect x="8" y="54" width="11" height="42" rx="1" />
      <rect x="0" y="61" width="7" height="28" rx="1" />
      <rect x="101" y="54" width="11" height="42" rx="1" />
      <rect x="113" y="61" width="7" height="28" rx="1" />
    </g>
  );
}

export function MarkDelta({ plain = false, live = false, ink = T.text }) {
  const id = useId().replace(/:/g, "");
  const tri = { fill: "none", strokeWidth: plain ? 11 : 9, strokeLinejoin: "miter", strokeMiterlimit: 10 };
  if (!live) return <polygon points={DELTA} {...tri} stroke={ink} />;
  const band = (key, y, h) => <clipPath id={`${id}${key}`}><rect x="-20" y={y} width="160" height={h} /></clipPath>;
  const clip = (key) => `url(#${id}${key})`;
  return (
    <g className="dl-live">
      <style>{GLITCH_CSS}</style>
      <defs>
        {band("t", -20, 52.5)}
        {band("a", 32.5, 3)}
        {band("m", 35.5, 1.5)}
        {band("b", 37, 2.5)}
        {band("z", 39.5, 6.5)}
        {band("c", 46, 2.5)}
        {band("y", 48.5, 70)}
      </defs>
      <polygon points={DELTA} {...tri} stroke={T.text} clipPath={clip("t")} />
      <g clipPath={clip("a")}>
        <g className="dl-gg"><polygon points={DELTA} {...tri} stroke={GREEN} transform="translate(4 0)" /></g>
        <g className="dl-ga"><polygon points={DELTA} {...tri} stroke={T.text} /></g>
      </g>
      <polygon points={DELTA} {...tri} stroke={T.text} clipPath={clip("m")} />
      <g clipPath={clip("b")}>
        <g className="dl-gb">
          <g className="dl-off"><polygon points={DELTA} {...tri} stroke={T.text} /></g>
          <g className="dl-on"><polygon points={DELTA} {...tri} stroke={T.accent} /></g>
        </g>
      </g>
      <polygon points={DELTA} {...tri} stroke={T.text} clipPath={clip("z")} />
      <g clipPath={clip("c")}><g className="dl-gc"><polygon points={DELTA} {...tri} stroke={T.text} /></g></g>
      <polygon points={DELTA} {...tri} stroke={T.text} clipPath={clip("y")} />
      <g className="dl-gs">
        <rect x="28" y="33.4" width="11" height="0.8" fill={T.text} opacity="0.55" />
        <rect x="84" y="38.1" width="8" height="0.8" fill={T.accent} opacity="0.7" />
      </g>
    </g>
  );
}

// `ink` and `metal` are for exported images, which keep their own colours
// whatever the theme.
export default function Logo({ size = 40, plain = false, live = false, ink, metal }) {
  const height = (size * 100) / 120;
  return (
    <svg width={size} height={height} viewBox="0 0 120 100" style={{ display: "block", overflow: "visible" }} role="img" aria-label="DeltaLog">
      <MarkBarbell metal={metal} />
      <MarkDelta plain={plain} live={live} ink={ink} />
    </svg>
  );
}

// Wordmark: "Delta" matches the delta (text color), "Log" the barbell (gold).
export function Wordmark({ size = 26, ink = T.text, metal = T.accent }) {
  return (
    <span style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: size, fontWeight: 700, letterSpacing: 0.3, whiteSpace: "nowrap" }}>
      <span style={{ color: ink }}>Delta</span>
      <span style={{ color: metal }}>Log</span>
    </span>
  );
}

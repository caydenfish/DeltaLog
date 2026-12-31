// Run and program image layouts, drawn like the workout ones: a fixed box
// 270 wide that html2canvas scales to 1080. It can't do object-fit,
// filters or ellipses, so photos arrive cropped (photoBox) and long names
// are measured and shrunk to fit (Line).
//
// `r` is a runStory, `p` a programStory (both in story.js), `o` the
// options. Stories keep their words out of the strip at the top and
// bottom where Instagram puts its own buttons.
import { Brand, C, Photo, Stat, W, alpha, onAccent } from "../exportLayouts";
import { dayLabel, miles } from "../program/plan";

const BC = "'Saira Condensed', sans-serif", CP = "'Chakra Petch', sans-serif", SANS = "'Saira', sans-serif";
const SIDE = 18, WIDE = W - SIDE * 2;
const PAPER = "#F4F2EA", INK = "#1D2025", FADED = "#6A6A64";
const by = (k, story, post, square) => ({ story, post, square })[k.fmt];
const pad = (k) => (k.fmt === "story" ? { paddingTop: 56, paddingBottom: 46 } : { paddingTop: 16, paddingBottom: 16 });
const page = (k) => ({ ...pad(k), paddingLeft: SIDE, paddingRight: SIDE, height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column" });
const small = { fontFamily: SANS, fontSize: 9.5, lineHeight: "13px", color: C.dim, whiteSpace: "nowrap" };
const liftColor = (k) => (k.o.accent === "#6A9E80" ? "#D9894A" : "#6A9E80");
const whole = (n) => Math.round(n).toLocaleString();
const day = (d) => dayLabel(d);

// ── Parts ───────────────────────────────────────────────────────────────
let pen;
function fit(text, width, font, weight, max, min) {
  pen = pen || document.createElement("canvas").getContext("2d");
  pen.font = `${weight} 100px ${font}`;
  const across = (t) => pen.measureText(t).width / 100;
  const size = Math.min(max, Math.floor((width / (across(text) || 1)) * 9.8) / 10);
  if (size >= min) return { size, text };
  let cut = text;
  while (cut.length > 1 && across(`${cut}…`) * min > width * 0.98) cut = cut.slice(0, -1);
  return { size: min, text: `${cut.trimEnd()}…` };
}
// One line that shrinks to fit, then shortens.
function Line({ children, width = WIDE, font = BC, weight = 700, max, min = 11, up, color = C.text, style }) {
  const text = String(children ?? "");
  const f = fit(up ? text.toUpperCase() : text, width, font, weight, max, Math.min(min, max));
  return <div style={{ fontFamily: font, fontWeight: weight, fontSize: f.size, lineHeight: 1.1, color, whiteSpace: "nowrap", ...style }}>{f.text}</div>;
}
const Row = ({ children, style }) => <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, ...style }}>{children}</div>;
const Check = ({ size, color }) => <svg width={size} height={size} viewBox="0 0 12 12" style={{ display: "block" }}><path d="M2.5 6.3 5 8.8 9.6 3.4" fill="none" stroke={color} strokeWidth="1.8" /></svg>;
// Darkens a photo top and bottom so words read on any picture: clear down
// to `from`, mostly dark by `by`, `dark` at the bottom edge, in percent.
// One gradient, and a little taller than the photo: html2canvas repeats a
// gradient's first row under its last, which would show as a line.
// `blend` ends in the page colour, for photos with a page under them.
const between = (x, points) => {
  const i = points.findIndex(([at]) => at >= x);
  if (i <= 0) return points[i === 0 ? 0 : points.length - 1][1];
  const [a, b] = [points[i - 1], points[i]];
  return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
};
function Fade({ h, from, by: mid, dark = 0.94, blend }) {
  const top = [[0, 0.62], [15, 0.3], [28, 0]], low = [[from, 0], [mid, 0.66], [blend ? 97 : 100, blend ? 1 : dark]];
  const stops = Array.from({ length: 34 }, (_, i) => Math.min(100, i * 3 + (i === 33 ? 1 : 0)))
    .map((x) => `rgba(${blend ? "18,20,24" : "10,11,13"},${(1 - (1 - between(x, top)) * (1 - between(x, low))).toFixed(3)}) ${x}%`);
  return <div style={{ position: "absolute", left: 0, top: 0, width: W, height: h + 3, background: `linear-gradient(180deg, ${stops.join(", ")})` }} />;
}
// Stands in for the photo in layouts that work without one.
const Peak = ({ h, color }) => (
  <svg width={W} height={h} viewBox={`0 0 ${W} ${h}`} style={{ position: "absolute", left: 0, top: 0, display: "block" }}>
    {[0, 1, 2, 3].map((i) => <polygon key={i} points={`${W * 0.66},${h * 0.1 + i * 26} ${W * 1.12 - i * 20},${h * 1.02} ${W * 0.2 + i * 20},${h * 1.02}`} fill="none" stroke={color} strokeOpacity={0.5 - i * 0.11} strokeWidth={i ? 2 : 5} />)}
  </svg>
);

const runStats = (k, tight) => [
  k.o.showTime && { value: k.r.time, label: "time" },
  k.o.showPace && { value: k.r.pace, label: "per mile" },
  k.o.showHr && k.r.hr && { value: k.r.hr, label: k.r.zone ? `bpm, ${tight ? "Z" : "zone "}${k.r.zone}` : "avg bpm" },
].filter(Boolean);
const Stats = ({ k, size = 18, gap = 18, tight, color, dim, style }) => <div style={{ display: "flex", gap, ...style }}>{runStats(k, tight).map((s) => <Stat key={s.label} {...s} size={size} color={color} dim={dim} />)}</div>;
function Miles({ k, size: most, width = WIDE, color = C.text, unit = C.text }) {
  const { size } = fit(k.r.miles, width * 0.86, BC, 700, most, 12);
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: size * 0.08, fontFamily: BC, fontWeight: 700, lineHeight: 0.86, color, whiteSpace: "nowrap" }}>
      <span style={{ fontSize: size }}>{k.r.miles}</span><span style={{ fontSize: Math.max(11, size * 0.3), color: unit }}>mi</span>
    </div>
  );
}
const Best = ({ k, solid }) => (k.o.showBest && k.r.best ? <span style={{ display: "inline-block", padding: "2px 6px", borderRadius: 3, background: solid ? k.o.accent : alpha(k.o.accent, 0.18), color: solid ? onAccent(k.o.accent) : k.o.accent, fontFamily: SANS, fontSize: 9, lineHeight: "13px", fontWeight: 700, whiteSpace: "nowrap" }}>{k.r.best}</span> : null);
const inPlan = (k) => k.o.showProgram && k.p;
// "Week 3 of 17, Colorado Half", or just the week where that won't fit.
function PlanLine({ k, width, max = 9.5, min = 8, font = SANS, weight = 600, ...rest }) {
  if (!inPlan(k)) return null;
  const all = `${k.p.where}, ${k.p.name}`;
  return <Line width={width} max={max} min={min} font={font} weight={weight} {...rest}>{fit(all, width, font, weight, max, min).text === all ? all : k.p.where}</Line>;
}
const dateOf = (k) => (k.o.showDate ? day(k.r.date) : "");
const daysToGo = (p) => (p.daysOut > 0 ? `${p.daysOut} ${p.daysOut === 1 ? "day" : "days"} to go` : p.daysOut === 0 ? "Race day" : "");

// Where the average heart rate sits among your zones.
function Zones({ k, h = 7 }) {
  const { zone, zones, hr } = k.r;
  if (!k.o.showHr || !hr || !zone || zones < 2) return null;
  return (
    <div style={{ display: "flex", gap: 3 }}>
      {Array.from({ length: zones }, (_, i) => (
        <div key={i} style={{ flex: 1 }}>
          <div style={{ height: h, background: i + 1 === zone ? k.o.accent : C.surface2 }} />
          <div style={{ ...small, marginTop: 3, fontSize: 8.5, textAlign: "center", color: i + 1 === zone ? C.text : C.dim, fontWeight: i + 1 === zone ? 700 : 400 }}>Z{i + 1}</div>
        </div>
      ))}
    </div>
  );
}
// Miles in each of the last 8 weeks, this one lit.
function Recent({ k, h }) {
  const top = Math.max(1, ...k.r.weeks.map((w) => w.miles));
  return (
    <div>
      <Row style={small}><span>Miles a week</span><span style={{ color: C.text }}>{miles(Math.round(k.r.weeks[7].miles * 10) / 10)} this week</span></Row>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: h, marginTop: 5 }}>
        {k.r.weeks.map((w, i) => <div key={w.monday} style={{ flex: 1, height: Math.max(2, Math.round((w.miles / top) * h)), background: i === 7 ? k.o.accent : "#3A3F49" }} />)}
      </div>
    </div>
  );
}

// Weeks behind you are solid and the rest faded. Before it starts there's
// nothing to tell apart, so the whole plan shows in full.
const shade = (k, when) => (when === "past" || k.p.early ? 0.95 : 0.36);
// The whole plan as a skyline: behind you solid, this week bright, the
// rest still to come. `notes` adds the biggest week above its bar.
function Skyline({ k, h, notes, width = WIDE }) {
  const { weeks, peak, byMiles } = k.p.plan;
  const n = weeks.length, gap = n > 40 ? 1 : n > 24 ? 2 : 3;
  const top = Math.max(1, ...weeks.map((w) => w.size));
  const each = (width - gap * (n - 1)) / n;
  const tall = (w) => Math.max(3, Math.round((w.size / top) * h));
  const over = weeks[peak - 1], at = (peak - 1) * (each + gap) + each / 2;
  const note = byMiles ? `${miles(over.size)} mi peak` : `${over.size} sessions`;
  return (
    <div style={{ position: "relative", width }}>
      {notes && <div style={{ ...small, height: 14, position: "relative" }}><span style={{ position: "absolute", left: Math.max(0, Math.min(width - 64, at - 32)), width: 64, textAlign: "center", color: C.text }}>{note}</span></div>}
      <div style={{ display: "flex", alignItems: "flex-end", gap, height: h }}>
        {weeks.map((w) => (
          <div key={w.n} style={{ width: each, height: tall(w), background: w.when === "now" || w.race ? C.text : alpha(k.o.accent, shade(k, w.when)) }} />
        ))}
      </div>
      <Row style={{ ...small, marginTop: 5 }}><span>{day(k.p.start)}</span><span>{k.p.raceMiles ? "Race day, " : ""}{day(k.p.goalDate)}</span></Row>
    </div>
  );
}

const amount = (x) => (x.kind === "run" ? (x.mi ? `${miles(Math.round(x.mi * 10) / 10)} mi` : "Run") : x.kind === "lift" ? "Lift" : x.label);
// Seven days: done, planned or resting, with this run's day outlined.
function WeekStrip({ k, cell = 28, dim = C.dim }) {
  const lines = Math.max(1, ...k.p.week.days.map((d) => Math.min(2, d.items.length)));
  return (
    <div style={{ display: "flex", justifyContent: "space-between" }}>
      {k.p.week.days.map((d) => {
        const done = d.items.length > 0 && d.items.every((x) => x.done), some = d.items.some((x) => x.done);
        const fill = done || (some && d.today);
        return (
          <div key={d.date} style={{ width: cell + 4, display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ ...small, color: d.today ? C.text : dim, fontWeight: d.today ? 700 : 400 }}>{d.day[0]}</div>
            <div style={{ width: cell, height: cell, marginTop: 3, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", background: fill ? k.o.accent : "rgba(18,20,24,0.55)", border: d.today ? `2px solid ${C.text}` : `1px solid ${fill ? k.o.accent : d.items.length ? "#5A606A" : "#33383F"}` }}>
              {fill ? <Check size={cell * 0.6} color={onAccent(k.o.accent)} /> : d.items.length === 0 ? <div style={{ width: 5, height: 1.5, background: dim }} /> : null}
            </div>
            <div style={{ height: lines * 11, marginTop: 3 }}>
              {d.items.slice(0, 2).map((x, i) => <Line key={i} width={cell + 5} max={9} min={7} font={SANS} weight={400} color={x.done ? C.text : dim} style={{ lineHeight: "11px", textAlign: "center" }}>{amount(x)}</Line>)}
              {d.items.length === 0 && <div style={{ ...small, fontSize: 9, lineHeight: "11px", color: dim }}>Rest</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
const weekMiles = (p) => (p.week.milesPlanned > 0 ? (p.week.ahead ? `${miles(p.week.milesPlanned)} mi planned` : `${miles(Math.round(p.week.milesDone * 10) / 10)} of ${miles(p.week.milesPlanned)} mi`) : p.week.milesDone > 0 ? `${miles(Math.round(p.week.milesDone * 10) / 10)} mi` : `${p.week.done} of ${p.week.planned} done`);

// ── Program ─────────────────────────────────────────────────────────────
// The run on top, the whole plan under it.
function RunPlan(k) {
  const { r, p, o } = k;
  const h = photoBox("runplan", k.H, k.fmt).h;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ position: "relative", height: h, flexShrink: 0, overflow: "hidden", background: k.photo ? C.bg : C.surface }}>
        {k.photo ? <><Photo k={k} w={W} h={h} style={{ position: "absolute", inset: 0 }} /><Fade h={h} from={by(k, 42, 30, 20)} by={by(k, 72, 66, 62)} blend /></> : <Peak h={h} color={o.accent} />}
        <div style={{ position: "absolute", left: SIDE, top: by(k, 54, 14, 12) }}><Brand size={12} /></div>
        {o.showDate && <div style={{ ...small, position: "absolute", right: SIDE, top: by(k, 58, 17, 15), color: C.text }}>{day(r.date)}</div>}
        <div style={{ position: "absolute", left: SIDE, right: SIDE, bottom: by(k, 10, 8, 6) }}>
          <Row style={{ alignItems: "flex-end" }}><Line width={r.best && o.showBest ? 128 : WIDE} max={14} font={CP}>{r.title}</Line><Best k={k} solid /></Row>
          <div style={{ height: 4 }} />
          <Miles k={k} size={by(k, 74, 54, 40)} />
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, padding: `${by(k, 4, 2, 2)}px ${SIDE}px ${by(k, 44, 14, 11)}px`, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <Stats k={k} size={by(k, 19, 16, 14)} />
        <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: by(k, 10, 7, 5) }}>
          <Row style={{ alignItems: "baseline", marginBottom: by(k, 9, 6, 4) }}>
            <Line width={164} max={by(k, 16, 15, 13)} min={10} font={CP}>{o.title}</Line>
            <span style={{ ...small, color: o.accent, fontWeight: 700 }}>{p.where}</span>
          </Row>
          {p.plan ? <Skyline k={k} h={by(k, 56, 40, 22)} /> : <WeekStrip k={k} cell={by(k, 28, 24, 14)} />}
          {k.fmt !== "square" && <Row style={{ ...small, marginTop: by(k, 7, 4, 0), color: C.text }}><span>{daysToGo(p)}</span><span>{o.showGoal && p.goal ? `Goal ${p.goal}` : p.plan?.byMiles ? `${whole(p.plan.total)} mi in all` : ""}</span></Row>}
        </div>
      </div>
    </div>
  );
}

// Full photo, with the week ticking off along the bottom.
function RunWeek(k) {
  const { r, p, o } = k;
  return (
    <div style={{ position: "relative", height: "100%" }}>
      <Photo k={k} w={W} h={k.H} style={{ position: "absolute", inset: 0 }} />
      <Fade h={k.H} from={by(k, 28, 16, 4)} by={by(k, 54, 46, 40)} />
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: by(k, 54, 14, 12) }}><Row><Brand size={12} />{o.showDate && <span style={{ ...small, color: C.text }}>{day(r.date)}</span>}</Row></div>
      <div style={{ position: "absolute", left: SIDE, right: SIDE, bottom: by(k, 46, 14, 12) }}>
        <Best k={k} solid />
        <Line max={by(k, 16, 14, 13)} font={CP} style={{ marginTop: 5, marginBottom: 4 }}>{r.title}</Line>
        {k.fmt === "story"
          ? <><Miles k={k} size={66} /><Stats k={k} size={18} dim="#C9C7BF" style={{ marginTop: 9 }} /></>
          : <Row style={{ alignItems: "flex-end" }}><Miles k={k} size={by(k, 0, 46, 34)} width={92} /><Stats k={k} size={by(k, 0, 15, 13)} gap={9} tight dim="#C9C7BF" /></Row>}
        <div style={{ height: 1, background: "rgba(230,227,217,0.35)", margin: `${by(k, 12, 9, 7)}px 0 ${by(k, 9, 7, 5)}px` }} />
        <Row style={{ alignItems: "baseline", marginBottom: by(k, 7, 5, 3) }}><Line width={136} max={13} font={CP}>{p.weekTitle}</Line><span style={{ ...small, color: C.text }}>{weekMiles(p)}</span></Row>
        <WeekStrip k={k} cell={by(k, 28, 25, 20)} dim="#C9C7BF" />
        {k.fmt === "story" && <Row style={{ ...small, marginTop: 9, color: C.text }}><Line width={150} max={9.5} font={SANS} weight={400}>{o.title}</Line><span>{daysToGo(p)}</span></Row>}
      </div>
    </div>
  );
}

// The program on one page.
function Plan(k) {
  const { p, o } = k, { plan } = p;
  const box = photoBox("plan", k.H, k.fmt);
  const head = (
    <>
      <div style={{ ...small, color: o.accent, fontWeight: 700 }}>Training for</div>
      <Line max={by(k, 30, 26, 22)} min={11.5} font={CP} style={{ marginTop: 1 }}>{o.title}</Line>
      <Row style={{ ...small, marginTop: 3, fontSize: 10.5, color: C.text }}><span>{p.raceDay}</span><span>{daysToGo(p)}</span></Row>
    </>
  );
  const facts = [{ value: plan.weeks.length, label: plan.weeks.length === 1 ? "week" : "weeks" }, plan.byMiles ? { value: whole(plan.total), label: "miles" } : { value: plan.sessions, label: "sessions" }, plan.longest > 0 && { value: miles(plan.longest), label: "longest run, mi" }, o.showGoal && p.goal && { value: p.goal, label: "goal" }].filter(Boolean);
  const aWeek = [plan.runsAWeek && `${plan.runsAWeek} ${plan.runsAWeek === 1 ? "run" : "runs"}`, plan.liftsAWeek && `${plan.liftsAWeek} ${plan.liftsAWeek === 1 ? "lift" : "lifts"}`].filter(Boolean).join(" + ");
  const body = (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", padding: `${by(k, 10, 7, 5)}px 0`, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>{facts.map((f) => <Stat key={f.label} {...f} size={by(k, 22, 19, 16)} />)}</div>
      <Skyline k={k} h={by(k, k.photo ? 78 : 118, k.photo ? 46 : 88, k.photo ? 30 : 58)} notes />
      <Row style={{ ...small, color: C.text }}><span style={{ fontWeight: 700 }}>{aWeek && `${aWeek} a week`}</span><span style={{ color: o.accent, fontWeight: 700 }}>{p.where}</span></Row>
    </>
  );
  if (!k.photo) {
    return (
      <div style={{ ...page(k), justifyContent: "space-between" }}>
        <Brand />
        <div>{head}</div>
        {body}
      </div>
    );
  }
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ position: "relative", height: box.h, flexShrink: 0, overflow: "hidden" }}>
        <Photo k={k} w={W} h={box.h} style={{ position: "absolute", inset: 0 }} /><Fade h={box.h} from={by(k, 34, 22, 14)} by={by(k, 70, 62, 56)} blend />
        <div style={{ position: "absolute", left: SIDE, top: by(k, 54, 12, 10) }}><Brand size={12} /></div>
        <div style={{ position: "absolute", left: SIDE, right: SIDE, bottom: 4 }}>{head}</div>
      </div>
      <div style={{ flex: 1, minHeight: 0, padding: `${by(k, 8, 5, 4)}px ${SIDE}px ${by(k, 46, 14, 11)}px`, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>{body}</div>
    </div>
  );
}

// Every day of the plan as a square, a row a week, with its miles beside it.
function EveryDay(k) {
  const { p, o } = k, { weeks, byMiles } = p.plan;
  const lift = liftColor(k);
  const room = k.H - by(k, 56 + 46 + 104, 16 + 16 + 84, 16 + 16 + 62);
  const row = Math.min(weeks.length <= 10 ? 21 : 17, room / weeks.length), gap = row > 9 ? 3 : 1, cell = row - gap;
  const grid = 7 * (cell + gap), top = Math.max(1, ...weeks.map((w) => w.size)), bar = WIDE - grid - 10 - 30;
  const labels = row >= 9;
  const both = weeks.some((w) => w.lifts > 0);
  const tone = (c, d) => (d.when === "now" ? c : alpha(c, shade(k, d.when)));
  return (
    <div style={{ ...page(k), justifyContent: "space-between" }}>
      <Row><Brand size={by(k, 13, 12, 11)} /><span style={{ ...small, color: o.accent, fontWeight: 700 }}>{p.where}</span></Row>
      <div style={{ marginTop: 3 }}>
        <Line max={by(k, 25, 22, 18)} min={11} font={CP}>{o.title}</Line>
        <Row style={{ ...small, marginTop: 1, color: C.text }}><span>{p.raceDay}</span><span>{daysToGo(p)}</span></Row>
      </div>
      <div>
        {weeks.map((w) => (
          <div key={w.n} style={{ height: row, display: "flex", alignItems: "center" }}>
            <div style={{ width: grid, display: "flex", gap }}>
              {w.days.map((d) => (
                <div key={d.date} style={{ width: cell, height: cell, display: "flex", boxSizing: "border-box", outline: d.when === "now" ? `1.5px solid ${C.text}` : "none", background: d.race ? C.text : d.run || d.lift || d.other ? "transparent" : "#1D2127" }}>
                  {!d.race && d.run && <div style={{ flex: 1, background: tone(o.accent, d) }} />}
                  {!d.race && d.lift && <div style={{ flex: 1, background: tone(lift, d) }} />}
                  {!d.race && !d.run && !d.lift && d.other && <div style={{ flex: 1, background: tone("#8F949C", d) }} />}
                </div>
              ))}
            </div>
            <div style={{ marginLeft: 10, width: Math.max(2, (w.size / top) * bar), height: Math.max(2, cell * 0.5), background: w.when === "now" || w.race ? C.text : alpha(o.accent, shade(k, w.when)) }} />
            {labels && <span style={{ ...small, marginLeft: 5, fontSize: Math.min(9, row * 0.68), lineHeight: `${row}px`, color: w.when === "now" ? C.text : C.dim, fontWeight: w.when === "now" ? 700 : 400 }}>{byMiles ? miles(Math.round(w.size)) : w.size}</span>}
          </div>
        ))}
      </div>
      <Row style={small}>
        <div style={{ display: "flex", gap: 10 }}>
          {[[o.accent, "Run"], both && [lift, "Lift"], [C.text, "Race"]].filter(Boolean).map(([c, label]) => <span key={label} style={{ display: "flex", alignItems: "center", gap: 4 }}><span style={{ width: 8, height: 8, background: c }} />{label}</span>)}
        </div>
        <span>{byMiles ? `${whole(p.plan.total)} miles in all` : `${p.plan.sessions} sessions`}</span>
      </Row>
    </div>
  );
}

// This week, day by day.
function Week(k) {
  const { p, o } = k, { week } = p;
  const share = week.planned ? week.done / week.planned : 0;
  const tall = by(k, 36, 28, 23);
  return (
    <div style={{ ...page(k), justifyContent: "space-between" }}>
      <Row><Brand size={by(k, 13, 12, 11)} /><span style={{ ...small, color: C.text }}>{daysToGo(p)}</span></Row>
      <div>
        <Line max={by(k, 28, 23, 18)} min={13} font={CP}>{p.weekTitle}</Line>
        <Row style={{ ...small, marginTop: 1 }}><Line width={140} max={9.5} font={SANS} weight={400} color={C.dim}>{o.title}</Line><span style={{ color: C.text }}>{weekMiles(p)}</span></Row>
      </div>
      <div>
        {week.days.map((d) => {
          const done = d.items.length > 0 && d.items.every((x) => x.done), what = d.race ? p.name : d.items.map((x) => x.label).join(" + ");
          return (
            <div key={d.date} style={{ height: tall, display: "flex", alignItems: "center", gap: 9, margin: "0 -8px", padding: "0 8px", boxSizing: "border-box", borderBottom: `1px solid ${C.surface2}`, borderLeft: `2px solid ${d.today ? o.accent : "transparent"}`, background: d.today ? alpha(o.accent, 0.13) : "transparent" }}>
              <span style={{ width: 28, fontFamily: BC, fontWeight: 700, fontSize: by(k, 14, 13, 12), color: d.today ? o.accent : C.text }}>{d.day}</span>
              <div style={{ width: 14, height: 14, borderRadius: 7, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", background: done ? o.accent : "transparent", border: done ? "none" : d.items.length ? `1.5px solid ${C.dim}` : "none" }}>{done && <Check size={10} color={onAccent(o.accent)} />}</div>
              <Line width={WIDE - 60} max={by(k, 13, 12, 11)} min={8} font={SANS} weight={d.today || d.race ? 600 : 400} color={d.race ? o.accent : what ? C.text : C.dim}>{what || "Rest"}</Line>
            </div>
          );
        })}
      </div>
      {week.ahead ? <Row style={small}><span>{week.planned || week.days.reduce((n, d) => n + d.items.length, 0)} sessions</span><span>{p.where}</span></Row> : (
        <div>
          <div style={{ height: 6, background: C.surface2 }}><div style={{ height: 6, width: `${Math.min(100, share * 100)}%`, background: o.accent }} /></div>
          <Row style={{ ...small, marginTop: 5 }}><span>{week.done} of {week.planned} done</span><span>{p.where === p.weekTitle ? "" : p.where}</span></Row>
        </div>
      )}
    </div>
  );
}

// Days to go, big.
function Countdown(k) {
  const { p, o } = k, { plan } = p;
  const big = p.daysOut > 0 ? String(p.daysOut) : "GO";
  const f = fit(big, WIDE, BC, 700, by(k, 170, 128, 100), 40);
  const n = plan.weeks.length, gap = n > 40 ? 1 : 2;
  return (
    <div style={{ position: "relative", height: "100%" }}>
      {k.photo ? <><Photo k={k} w={W} h={k.H} style={{ position: "absolute", inset: 0 }} /><div style={{ position: "absolute", inset: 0, background: "rgba(10,11,13,0.3)" }} /><Fade h={k.H} from={by(k, 24, 12, 6)} by={62} dark={0.86} /></> : <Peak h={Math.round(k.H * 0.62)} color={o.accent} />}
      <div style={{ ...page(k), position: "relative" }}>
        <Row><Brand />{o.showDate && <span style={{ ...small, color: C.text }}>{p.raceDay}</span>}</Row>
        <div style={{ marginTop: "auto", fontFamily: BC, fontWeight: 700, fontSize: f.size, lineHeight: 0.84, letterSpacing: 0, color: C.text }}>{big}</div>
        <div style={{ marginTop: 6, fontFamily: BC, fontWeight: 700, fontSize: by(k, 18, 16, 14), lineHeight: 1.1, color: o.accent }}>{p.daysOut === 1 ? "day to" : p.daysOut > 1 ? "days to" : "race day"}</div>
        <Line max={by(k, 28, 25, 21)} min={11.5} font={CP}>{o.title}</Line>
        <div style={{ display: "flex", gap, marginTop: by(k, 14, 10, 8) }}>{plan.weeks.map((w) => <div key={w.n} style={{ flex: 1, height: 7, background: w.when === "past" ? o.accent : w.when === "now" ? C.text : "rgba(230,227,217,0.24)" }} />)}</div>
        <Row style={{ ...small, marginTop: 5, color: C.text }}><span>{p.where}</span><span>{o.showGoal && p.goal ? `Goal ${p.goal}` : plan.byMiles ? (p.early ? `${whole(plan.total)} miles ahead` : `${whole(plan.milesDone)} of ${whole(plan.total)} mi`) : ""}</span></Row>
      </div>
    </div>
  );
}

// ── Run ─────────────────────────────────────────────────────────────────
function Cover(k) {
  const { o } = k;
  return (
    <div style={{ position: "relative", height: "100%" }}>
      <Photo k={k} w={W} h={k.H} style={{ position: "absolute", inset: 0 }} />
      <Fade h={k.H} from={by(k, 38, 24, 14)} by={by(k, 62, 52, 46)} dark={0.92} />
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: by(k, 54, 14, 12) }}><Row><Brand size={12} />{o.showDate && <span style={{ ...small, color: C.text }}>{day(k.r.date)}</span>}</Row></div>
      <div style={{ position: "absolute", left: SIDE, right: SIDE, bottom: by(k, 48, 15, 13) }}>
        <Best k={k} solid />
        <Line max={by(k, 21, 18, 16)} font={CP} style={{ marginTop: 6, marginBottom: 5 }}>{o.title}</Line>
        <Miles k={k} size={by(k, 100, 78, 60)} />
        <Stats k={k} size={by(k, 21, 18, 16)} gap={20} dim="#C9C7BF" style={{ marginTop: by(k, 13, 10, 8) }} />
        <PlanLine k={k} width={WIDE} max={10} style={{ marginTop: by(k, 11, 8, 6) }} />
      </div>
    </div>
  );
}

function Split(k) {
  const { r, o } = k, h = photoBox("split", k.H, k.fmt).h;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ position: "relative" }}><Photo k={k} w={W} h={h} /><div style={{ position: "absolute", left: SIDE, top: by(k, 54, 12, 10) }}><Brand size={12} /></div></div>
      <div style={{ height: 3, background: o.accent }} />
      <div style={{ flex: 1, minHeight: 0, padding: `${by(k, 12, 9, 7)}px ${SIDE}px ${by(k, 44, 13, 10)}px`, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <Row style={{ alignItems: "baseline" }}><Line width={176} max={by(k, 19, 17, 15)} font={CP}>{o.title}</Line><span style={small}>{dateOf(k)}</span></Row>
        <Row style={{ alignItems: "flex-end" }}><Miles k={k} size={by(k, 44, 36, 30)} width={100} unit={o.accent} /><Stats k={k} size={by(k, 16, 15, 14)} gap={11} tight /></Row>
        {k.fmt !== "square" && <Zones k={k} h={5} />}
        {(o.showShoes && r.shoe) || inPlan(k) ? <Row style={{ ...small, color: C.dim }}>{o.showShoes && r.shoe ? <Line width={inPlan(k) ? 108 : WIDE} max={9.5} min={8} font={SANS} weight={400} color={C.dim}>{r.shoe.name}</Line> : <span />}<PlanLine k={k} width={o.showShoes && r.shoe ? 116 : WIDE} style={{ textAlign: "right" }} /></Row> : null}
      </div>
    </div>
  );
}

// The label off the end of a shoe box.
function ShoeBox(k) {
  const { r, o } = k, s = r.shoe;
  const cells = [["THIS RUN", `${r.miles} mi`], ["ON THIS PAIR", `${whole(s.miles)} mi`], o.showPace ? ["PACE", r.pace] : ["RUNS", s.runs]];
  // Bars drawn from the numbers on the label, so each one is its own.
  const bars = `${r.date}${r.miles}${r.time}`.replace(/\D/g, "").split("").map(Number);
  return (
    <div style={{ position: "relative", height: "100%" }}>
      <Photo k={k} w={W} h={k.H} style={{ position: "absolute", inset: 0 }} />
      <Fade h={k.H} from={70} by={90} dark={0.7} />
      <div style={{ position: "absolute", left: SIDE, top: by(k, 54, 14, 12) }}><Brand size={12} /></div>
      <div style={{ position: "absolute", left: 14, right: 14, bottom: by(k, 50, 14, 12), background: PAPER, color: INK }}>
        <div style={{ height: 6, background: o.accent }} />
        <div style={{ padding: "9px 12px 10px" }}>
          <Row style={{ alignItems: "baseline" }}><Line width={136} max={11} min={9} up color={INK}>{o.title}</Line><span style={{ ...small, color: FADED }}>{dateOf(k)}</span></Row>
          <Line width={W - 52} max={by(k, 34, 28, 24)} min={15} up color={INK} style={{ marginTop: 1 }}>{s.name}</Line>
          {s.color && k.fmt !== "square" && <Line width={W - 52} max={10} min={8} font={SANS} weight={400} color={FADED}>{s.color}</Line>}
          <div style={{ display: "flex", marginTop: 8, borderTop: `1.5px solid ${INK}`, borderBottom: `1.5px solid ${INK}` }}>
            {cells.map(([label, v], i) => <div key={label} style={{ flex: 1, minWidth: 0, padding: "5px 0 5px 7px", paddingLeft: i ? 7 : 0, borderLeft: i ? `1px solid ${INK}` : "none" }}><div style={{ ...small, fontSize: 7.5, lineHeight: "10px", color: FADED }}>{label}</div><Line width={64} max={17} min={11} color={INK}>{v}</Line></div>)}
          </div>
          <Row style={{ marginTop: 8, alignItems: "flex-end" }}>
            {inPlan(k) ? <PlanLine k={k} width={112} max={9} min={7.5} color={INK} /> : <Line width={112} max={9} min={7.5} font={SANS} weight={600} color={INK}>{`Run ${s.runs} in this pair`}</Line>}
            <div style={{ display: "flex", height: 18, gap: 1.5 }}>{bars.flatMap((n, i) => [<div key={`${i}a`} style={{ width: 1 + (n % 3), background: INK }} />, <div key={`${i}b`} style={{ width: 1 + (n % 2), background: "transparent" }} />])}</div>
          </Row>
        </div>
      </div>
    </div>
  );
}

function Polaroid(k) {
  const { o } = k, box = photoBox("polaroid", k.H, k.fmt);
  const caption = [dateOf(k), o.showTime && k.r.time, o.showPace && `${k.r.pace} /mi`].filter(Boolean);
  return (
    <div style={{ height: "100%", boxSizing: "border-box", background: "#1E2228", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: PAPER, padding: "10px 10px 0", transform: "rotate(-2deg)" }}>
        <Photo k={k} w={box.w} h={box.h} />
        <div style={{ height: 54, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
          <Line width={box.w - 8} max={20} color={INK}>{`${o.title}, ${k.r.miles} mi`}</Line>
          <div style={{ ...small, color: FADED, marginTop: 1, display: "flex", gap: 9 }}>{caption.map((x) => <span key={x}>{x}</span>)}</div>
        </div>
      </div>
      <div style={{ marginTop: by(k, 18, 12, 9), display: "flex", alignItems: "center", gap: 8 }}><Brand size={11} /><PlanLine k={k} width={140} weight={400} /></div>
    </div>
  );
}

function Scoreboard(k) {
  const { r, o } = k;
  return (
    <div style={{ ...page(k), justifyContent: "space-between" }}>
      <Row><Brand /><span style={small}>{dateOf(k)}</span></Row>
      <div>
        <Line max={by(k, 20, 18, 15)} font={CP} color={o.accent} style={{ marginBottom: 5 }}>{o.title}</Line>
        <Miles k={k} size={by(k, 96, 70, 50)} />
        <div style={{ marginTop: 7, minHeight: r.best && o.showBest ? 17 : 0 }}><Best k={k} /></div>
      </div>
      <Stats k={k} size={by(k, 24, 20, 17)} style={{ padding: `${by(k, 11, 8, 6)}px 0`, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }} />
      {k.fmt !== "square" && <Zones k={k} />}
      <Recent k={k} h={by(k, 54, 34, 20)} />
      {k.fmt !== "square" && <Row style={small}>{o.showShoes && r.shoe ? <Line width={inPlan(k) ? 108 : WIDE} max={9.5} min={8} font={SANS} weight={400} color={C.dim}>{r.shoe.name}</Line> : <span />}<PlanLine k={k} width={o.showShoes && r.shoe ? 116 : WIDE} style={{ textAlign: "right" }} /></Row>}
    </div>
  );
}

function Poster(k) {
  const { r, o } = k, ink = onAccent(o.accent), f = fit(r.miles, WIDE, BC, 700, by(k, 170, 128, 80), 40);
  return (
    <div style={{ ...page(k), background: o.accent, color: ink }}>
      <Brand color={ink} />
      <div style={{ marginTop: by(k, 40, 12, 6), fontFamily: BC, fontWeight: 700, fontSize: f.size, lineHeight: 0.84, color: C.bg }}>{r.miles}</div>
      <div style={{ fontFamily: BC, fontWeight: 700, fontSize: by(k, 26, 22, 16), lineHeight: 1.1, marginTop: by(k, 6, 6, 3), color: ink }}>miles</div>
      <Stats k={k} size={by(k, 24, 20, 17)} color={ink} dim={ink} style={{ marginTop: by(k, 20, 12, 6) }} />
      {o.showBest && r.best && <div style={{ marginTop: by(k, 16, 10, 6) }}><span style={{ display: "inline-block", padding: "2px 8px", lineHeight: 1.2, background: C.bg, color: C.text, fontFamily: BC, fontWeight: 700, fontSize: 14 }}>{r.best}</span></div>}
      <div style={{ marginTop: "auto" }}>
        <Row style={{ alignItems: "baseline" }}><Line width={170} max={18} up color={ink}>{o.title}</Line><span style={{ fontFamily: BC, fontWeight: 700, fontSize: 13, whiteSpace: "nowrap", color: ink }}>{dateOf(k).toUpperCase()}</span></Row>
        <PlanLine k={k} width={WIDE} max={13} min={9} font={BC} weight={700} color={ink} />
      </div>
    </div>
  );
}

function Receipt(k) {
  const { r, p, o } = k;
  const line = (a, b, bold) => <div key={a} style={{ display: "flex", justifyContent: "space-between", gap: 8, lineHeight: `${by(k, 17, 14, 13)}px`, fontWeight: bold ? 700 : 400 }}><span style={{ whiteSpace: "nowrap" }}>{a}</span><span style={{ whiteSpace: "nowrap" }}>{b}</span></div>;
  const dash = { borderTop: "1px dashed #9A9A92", margin: `${by(k, 9, 6, 4)}px 0` };
  const stamp = o.accent === "#E6E3D9" ? "#C8352B" : o.accent === "#C4A35A" ? "#8A6F33" : o.accent;
  return (
    <div style={{ height: "100%", boxSizing: "border-box", padding: by(k, "50px 26px 44px", "14px 26px", "8px 26px"), background: "#2A2E35", display: "flex" }}>
      <div style={{ flex: 1, minWidth: 0, alignSelf: "center", background: PAPER, color: INK, fontFamily: SANS, fontSize: by(k, 11, 9.5, 9), padding: by(k, "18px 16px", "11px 14px", "8px 14px") }}>
        <div style={{ textAlign: "center", fontWeight: 700, fontSize: 13, letterSpacing: 2 }}>DELTALOG</div>
        <Line width={186} max={10} min={8} up font={SANS} weight={400} color={FADED} style={{ textAlign: "center", marginTop: 2 }}>{[o.title, dateOf(k)].filter(Boolean).join("  ")}</Line>
        <div style={dash} />
        {line("MILES", r.miles)}
        {o.showTime && line("TIME", r.time)}
        {o.showPace && line("PACE", `${r.pace} /MI`)}
        {o.showHr && r.hr && line("AVG HEART RATE", r.zone ? `${r.hr}, Z${r.zone}` : r.hr)}
        {o.showShoes && r.shoe && k.fmt !== "square" && line("MILES ON SHOES", whole(r.shoe.miles))}
        {o.showBest && r.best && <div style={{ color: stamp, fontWeight: 700, lineHeight: "17px", whiteSpace: "nowrap" }}>** {r.best.toUpperCase()} **</div>}
        <div style={dash} />
        {line("WEEK TO DATE", `${miles(Math.round(r.weeks[7].miles * 100) / 100)} MI`)}
        {line(`${r.year.label} TO DATE`, `${whole(r.year.miles)} MI`, true)}
        {inPlan(k) && (
          <>
            <div style={dash} />
            <Line width={186} max={10} min={8} up font={SANS} weight={700} color={INK}>{p.name}</Line>
            {line(p.where.toUpperCase(), p.daysOut > 0 ? `${p.daysOut} DAYS LEFT` : "")}
          </>
        )}
        <div style={dash} />
        <div style={{ textAlign: "center", color: FADED }}>THANK YOU FOR RUNNING</div>
      </div>
    </div>
  );
}

// Your number is your time.
function Bib(k) {
  const { r, o } = k, ink = onAccent(o.accent);
  const f = fit(r.time, 200, BC, 700, by(k, 96, 84, 72), 30);
  const hole = (side, end) => <div style={{ position: "absolute", [side]: 9, [end]: 9, width: 9, height: 9, borderRadius: 5, background: "#2A2E35" }} />;
  return (
    <div style={{ height: "100%", boxSizing: "border-box", background: "#2A2E35", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: by(k, 22, 12, 9) }}>
      <div style={{ position: "relative", width: W - 28, background: PAPER, color: INK, textAlign: "center" }}>
        <div style={{ background: o.accent, padding: "11px 26px 9px" }}><Line width={W - 84} max={by(k, 22, 20, 18)} min={11} up color={ink}>{o.title}</Line></div>
        {hole("left", "top")}{hole("right", "top")}{hole("left", "bottom")}{hole("right", "bottom")}
        <div style={{ padding: `${by(k, 22, 14, 9)}px 14px ${by(k, 18, 12, 9)}px` }}>
          <div style={{ fontFamily: BC, fontWeight: 700, fontSize: f.size, lineHeight: 0.92 }}>{r.time}</div>
          <div style={{ marginTop: 9, display: "flex", justifyContent: "center", gap: 18, fontFamily: BC, fontWeight: 700, fontSize: 16, lineHeight: 1.1 }}><span>{r.miles} mi</span>{o.showPace && <span>{r.pace} /mi</span>}</div>
          {o.showBest && r.best && <div style={{ marginTop: 9 }}><span style={{ padding: "3px 8px", background: INK, color: PAPER, fontFamily: SANS, fontWeight: 700, fontSize: 10 }}>{r.best}</span></div>}
          {o.showDate && <div style={{ ...small, marginTop: 9, color: FADED }}>{dayLabel(r.date, { month: "long", day: "numeric", year: "numeric" })}</div>}
        </div>
      </div>
      <Brand />
    </div>
  );
}

// `group` picks the tab, `photo: true` needs a photo, "optional" is better
// with one. Keys are saved in prefs, so keep them.
const ALL = [
  { key: "runplan", group: "program", label: "Run + plan", Comp: RunPlan, photo: "optional", run: true, uses: ["best", "date", "time", "pace", "hr", "goal"] },
  { key: "runweek", group: "program", label: "Run + week", Comp: RunWeek, photo: true, run: true, uses: ["best", "date", "time", "pace", "hr"] },
  { key: "plan", group: "program", label: "The plan", Comp: Plan, photo: "optional", dated: true, uses: ["goal"] },
  { key: "everyday", group: "program", label: "Every day", Comp: EveryDay, dated: true, uses: [] },
  { key: "week", group: "program", label: "This week", Comp: Week, uses: [] },
  { key: "countdown", group: "program", label: "Countdown", Comp: Countdown, photo: "optional", dated: true, ahead: true, uses: ["date", "goal"] },
  { key: "cover", group: "run", label: "Cover", Comp: Cover, photo: true, uses: ["best", "date", "time", "pace", "hr", "program"] },
  { key: "shoebox", group: "run", label: "Shoe box", Comp: ShoeBox, photo: true, shoe: true, uses: ["date", "pace", "program"] },
  { key: "split", group: "run", label: "Photo split", Comp: Split, photo: true, uses: ["date", "time", "pace", "hr", "shoes", "program"] },
  { key: "polaroid", group: "run", label: "Polaroid", Comp: Polaroid, photo: true, uses: ["date", "time", "pace", "program"] },
  { key: "bib", group: "run", label: "Race bib", Comp: Bib, race: true, uses: ["best", "date", "pace"] },
  { key: "scoreboard", group: "run", label: "Scoreboard", Comp: Scoreboard, uses: ["best", "date", "time", "pace", "hr", "shoes", "program"] },
  { key: "poster", group: "run", label: "Poster", Comp: Poster, uses: ["best", "date", "time", "pace", "hr", "program"] },
  { key: "receipt", group: "run", label: "Receipt", Comp: Receipt, uses: ["best", "date", "time", "pace", "hr", "shoes", "program"] },
];
// The ones this run and program have enough for.
export const layoutsFor = (r, p) => ALL.filter((l) => (l.group === "run" ? r && (!l.race || r.race) && (!l.shoe || r.shoe) : p && (!l.run || r) && (!l.dated || p.plan) && (!l.ahead || p.daysOut >= 0)));

// The box each layout draws its photo in, so it can be cropped to match.
export function photoBox(key, H, fmt = H > 400 ? "story" : H > 300 ? "post" : "square") {
  const at = (story, post, square) => ({ story, post, square })[fmt];
  if (key === "runplan") return { w: W, h: Math.round(H * at(0.57, 0.52, 0.48)) };
  if (key === "plan") return { w: W, h: Math.round(H * at(0.46, 0.42, 0.42)) };
  if (key === "split") return { w: W, h: Math.round(H * at(0.6, 0.56, 0.54)) };
  if (key === "polaroid") { const w = W - at(52, 62, 96); return { w, h: Math.min(Math.round(w * 1.2), H - at(200, 126, 114)) }; }
  return { w: W, h: H };
}

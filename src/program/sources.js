// What the training rules are based on. Every rule the coach uses is here
// with its source and an honest grade, so the app never sounds surer than
// the research is.
//   strong    a trial or pooled analysis that tested this
//   some      one study, or a link that isn't proof of cause
//   practice  what coaches do; not properly tested
export const GRADES = { strong: "Well tested", some: "Some evidence", practice: "Coaching practice" };

export const SOURCES = {
  qin: { cite: "Qin et al., Scientific Reports, 2025", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12644540/" },
  helgerud: { cite: "Helgerud et al., Med Sci Sports Exerc, 2007", url: "https://pubmed.ncbi.nlm.nih.gov/17414804/" },
  fokkema: { cite: "Fokkema et al., Scand J Med Sci Sports, 2020", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7496388/" },
  frandsen: { cite: "Frandsen et al., Br J Sports Med, 2025", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110/" },
  buist: { cite: "Buist et al., Am J Sports Med, 2008", url: "https://research.rug.nl/en/publications/no-effect-of-a-graded-training-program-on-the-number-of-running-r/" },
  bosquet: { cite: "Bosquet et al., Med Sci Sports Exerc, 2007", url: "https://pubmed.ncbi.nlm.nih.gov/17762369/" },
  smyth: { cite: "Smyth and Lawlor, Front Sports Act Living, 2021", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8506252/" },
  silva: { cite: "Silva et al., Sports Med Open, 2022", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9385928/" },
  robineau: { cite: "Robineau et al., J Strength Cond Res, 2016", url: "https://pubmed.ncbi.nlm.nih.gov/25546450/" },
  llanos: { cite: "Llanos-Lagos et al., Sports Medicine, 2024", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11052887/" },
  mcgehee: { cite: "McGehee et al., J Strength Cond Res, 2005", url: "https://pubmed.ncbi.nlm.nih.gov/16095403/" },
  nuuttila: { cite: "Nuuttila et al., Eur J Appl Physiol, 2025", url: "https://link.springer.com/article/10.1007/s00421-025-05748-8" },
  lucia: { cite: "Lucía et al., 2000", url: "https://pubmed.ncbi.nlm.nih.gov/11039652/" },
  talk: { cite: "Talk Test and thresholds, J Sports Sci, 2011", url: "https://pubmed.ncbi.nlm.nih.gov/21774751/" },
  vickers: { cite: "Vickers and Vertosick, BMC Sports Sci Med Rehabil, 2016", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509/" },
  alvero: { cite: "Alvero-Cruz et al., Frontiers in Physiology, 2019", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6848386/" },
  nuuttila22: { cite: "Nuuttila et al., Med Sci Sports Exerc, 2022", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9473708/" },
  elhelou: { cite: "El Helou et al., PLoS ONE, 2012", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3359364/" },
  ristanovic: { cite: "Ristanović et al., Frontiers in Psychology, 2023", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10771621/" },
};

export const LEAD_SCIENCE = [
  { title: "Everything easy", grade: "practice", sources: [], text: "A few days is too short to get fitter, but long enough to start tired. Coaches keep these days light so the first hard session is a good one." },
  { title: "No farther than you've been", grade: "some", sources: ["frandsen"], text: "The long run stops at your longest of the last 30 days. Going over 10% past it came with about 64% more injuries across 5,205 runners." },
  { title: "Legs well before the first hard run", grade: "some", sources: ["silva"], text: "Leg training can leave runners sore and shorten how long they last for a day or two, so legs inside 3 days of the first hard run become optional." },
  { title: "No run the day before you start", grade: "practice", sources: [], text: "So you start fresh. It's a judgment call, not something that's been tested." },
];

export const RACE_SCIENCE = [
  { title: "How today's time is worked out", grade: "some", sources: ["vickers"], text: "Riegel's formula turns one hard effort into a time at another distance. In a survey of 2,303 runners it held up through the half marathon. For half of marathoners it was at least 10 minutes too fast, so we add 10 minutes there. The best zone test or race (5K or longer) of your last 8 weeks counts, since a bad day can hide fitness. Races you held back in, trail races and downhill ones don't." },
  { title: "Why it's a range", grade: "some", sources: ["alvero"], text: "When 23 recreational men were tested with a 12-minute run, their half marathon predictions were typically off by about 4%. That's the range here: about 2 in 3 results should land inside it. Heat, hills and a bad night can still put you outside." },
  { title: "How much you might improve", grade: "some", sources: ["nuuttila22"], text: "30 recreational runners trained for 12 weeks. 10K times fell 2.9% on a fixed plan and 6.2% when training was adjusted to recovery. We start from 2.9%, never assume more than 6.2%, and stop counting at 12 weeks. It was a small study over 10K, so for other distances it's a best guess." },
  { title: "Your own trend takes over", grade: "practice", sources: [], text: "Once your tests or races span 4 weeks, your own rate of change starts replacing the study's. After 8 weeks it counts for half. The weighting is our judgment." },
  { title: "The chance of hitting a goal", grade: "practice", sources: [], text: "It combines both ranges above, assuming results spread evenly around the projection. Treat it as rough. It also assumes you do the training, on a flat course in mild weather." },
  { title: "Why an even pace", grade: "some", sources: ["ristanovic"], text: "Across 133,268 half marathon finishes, better runners slowed down less. That doesn't prove an even pace made them faster, but starting too fast is the usual way to slow down." },
];

export const ZONE_SCIENCE = [
  { title: "Why a test and not your age", grade: "some", sources: ["mcgehee"], text: "A hard 30-minute solo run gave the same threshold heart rate as a lab test on average in 27 competitive runners. For any one person it was typically off by about 8 beats, so check it against how the run feels." },
  { title: "Where easy ends", grade: "some", sources: ["nuuttila"], text: "In recreational runners the easy limit sat near 80% of max heart rate and threshold near 90%. That makes the easy limit about 89% of threshold, which is the top of Zone 2 here." },
  { title: "The other zone lines", grade: "practice", sources: [], text: "The splits inside easy (85%) and just under threshold (95%) are the usual coaching ones. Your body doesn't have a line there." },
  { title: "The talk test", grade: "some", sources: ["talk"], text: "If you can talk comfortably, you're very likely under your easy limit. If your watch says Zone 2 and you can't, trust your breathing and lower it." },
  { title: "When to test again", grade: "practice", sources: ["lucia"], text: "Every 8 weeks or so. Getting fitter mostly changes your pace, not these numbers: 13 pro cyclists kept nearly the same threshold heart rate all season while getting stronger." },
];

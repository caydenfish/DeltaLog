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
};

export const ZONE_SCIENCE = [
  { title: "Why a test and not your age", grade: "some", sources: ["mcgehee"], text: "A hard 30-minute solo run gave the same threshold heart rate as a lab test on average in 27 competitive runners. For any one person it was typically off by about 8 beats, so check it against how the run feels." },
  { title: "Where easy ends", grade: "some", sources: ["nuuttila"], text: "In recreational runners the easy limit sat near 80% of max heart rate and threshold near 90%. That makes the easy limit about 89% of threshold, which is the top of Zone 2 here." },
  { title: "The other zone lines", grade: "practice", sources: [], text: "The splits inside easy (85%) and just under threshold (95%) are the usual coaching ones. Your body doesn't have a line there." },
  { title: "The talk test", grade: "some", sources: ["talk"], text: "If you can talk comfortably, you're very likely under your easy limit. If your watch says Zone 2 and you can't, trust your breathing and lower it." },
  { title: "When to test again", grade: "practice", sources: ["lucia"], text: "Every 8 weeks or so. Getting fitter mostly changes your pace, not these numbers: 13 pro cyclists kept nearly the same threshold heart rate all season while getting stronger." },
];

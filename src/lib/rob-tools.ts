// Risk of bias / quality appraisal tools.
// Wording is condensed from the published tools; consult the official guidance documents when assessing.

export type ToolId = "rob2" | "robins_i" | "mmat" | "nos";

export interface SignalQ { id: string; text: string }
export interface Domain { id: string; name: string; questions: SignalQ[] }

export const SIGNAL_RESPONSES = [
  { value: "Y", label: "Yes" },
  { value: "PY", label: "Probably yes" },
  { value: "PN", label: "Probably no" },
  { value: "N", label: "No" },
  { value: "NI", label: "No information" },
  { value: "NA", label: "Not applicable" },
];

// ---------------------------------------------------------------- RoB 2
export const ROB2_JUDGEMENTS = ["Low", "Some concerns", "High"];
export const ROB2: Domain[] = [
  { id: "d1", name: "Bias arising from the randomization process", questions: [
    { id: "1.1", text: "Was the allocation sequence random?" },
    { id: "1.2", text: "Was the allocation sequence concealed until participants were enrolled and assigned to interventions?" },
    { id: "1.3", text: "Did baseline differences between intervention groups suggest a problem with the randomization process?" },
  ] },
  { id: "d2", name: "Bias due to deviations from intended interventions", questions: [
    { id: "2.1", text: "Were participants aware of their assigned intervention during the trial?" },
    { id: "2.2", text: "Were carers and people delivering the interventions aware of participants' assigned intervention during the trial?" },
    { id: "2.3", text: "If Y/PY/NI to 2.1 or 2.2: Were there deviations from the intended intervention that arose because of the trial context?" },
    { id: "2.4", text: "If Y/PY to 2.3: Were these deviations likely to have affected the outcome?" },
    { id: "2.5", text: "If Y/PY/NI to 2.4: Were these deviations from intended intervention balanced between groups?" },
    { id: "2.6", text: "Was an appropriate analysis used to estimate the effect of assignment to intervention?" },
    { id: "2.7", text: "If N/PN/NI to 2.6: Was there potential for a substantial impact (on the result) of the failure to analyse participants in the group to which they were randomized?" },
  ] },
  { id: "d3", name: "Bias due to missing outcome data", questions: [
    { id: "3.1", text: "Were data for this outcome available for all, or nearly all, participants randomized?" },
    { id: "3.2", text: "If N/PN/NI to 3.1: Is there evidence that the result was not biased by missing outcome data?" },
    { id: "3.3", text: "If N/PN to 3.2: Could missingness in the outcome depend on its true value?" },
    { id: "3.4", text: "If Y/PY/NI to 3.3: Is it likely that missingness in the outcome depended on its true value?" },
  ] },
  { id: "d4", name: "Bias in measurement of the outcome", questions: [
    { id: "4.1", text: "Was the method of measuring the outcome inappropriate?" },
    { id: "4.2", text: "Could measurement or ascertainment of the outcome have differed between intervention groups?" },
    { id: "4.3", text: "If N/PN/NI to 4.1 and 4.2: Were outcome assessors aware of the intervention received by study participants?" },
    { id: "4.4", text: "If Y/PY/NI to 4.3: Could assessment of the outcome have been influenced by knowledge of intervention received?" },
    { id: "4.5", text: "If Y/PY/NI to 4.4: Is it likely that assessment of the outcome was influenced by knowledge of intervention received?" },
  ] },
  { id: "d5", name: "Bias in selection of the reported result", questions: [
    { id: "5.1", text: "Were the data that produced this result analysed in accordance with a pre-specified analysis plan that was finalized before unblinded outcome data were available for analysis?" },
    { id: "5.2", text: "Is the numerical result being assessed likely to have been selected, on the basis of the results, from multiple eligible outcome measurements within the outcome domain?" },
    { id: "5.3", text: "Is the numerical result being assessed likely to have been selected, on the basis of the results, from multiple eligible analyses of the data?" },
  ] },
];

/** RoB 2 overall: Low if all domains low, High if any domain high, otherwise Some concerns. */
export function rob2Overall(j: Record<string, string>): string {
  const vals = ROB2.map((d) => j[d.id]).filter(Boolean);
  if (vals.length < ROB2.length) return "";
  if (vals.includes("High")) return "High";
  if (vals.every((v) => v === "Low")) return "Low";
  return "Some concerns";
}

/** Suggested domain 1 judgement following the RoB 2 algorithm. */
export function rob2SuggestD1(a: Record<string, string>): string {
  const yes = (v?: string) => v === "Y" || v === "PY";
  const no = (v?: string) => v === "N" || v === "PN";
  const q1 = a["1.1"], q2 = a["1.2"], q3 = a["1.3"];
  if (!q1 || !q2 || !q3) return "";
  if (no(q2)) return "High";
  if (q2 === "NI") return yes(q3) ? "High" : "Some concerns";
  // 1.2 Y/PY
  if (yes(q3)) return "Some concerns";
  if (no(q1)) return "Some concerns";
  return "Low";
}

// ---------------------------------------------------------------- ROBINS-I
export const ROBINS_JUDGEMENTS = ["Low", "Moderate", "Serious", "Critical", "No information"];
export const ROBINS_I: Domain[] = [
  { id: "d1", name: "Bias due to confounding", questions: [
    { id: "1.1", text: "Is there potential for confounding of the effect of intervention in this study?" },
    { id: "1.4", text: "Did the authors use an appropriate analysis method that controlled for all the important confounding domains?" },
    { id: "1.5", text: "Were confounding domains that were controlled for measured validly and reliably?" },
    { id: "1.6", text: "Did the authors control for any post-intervention variables that could have been affected by the intervention?" },
  ] },
  { id: "d2", name: "Bias in selection of participants into the study", questions: [
    { id: "2.1", text: "Was selection of participants into the study (or into the analysis) based on participant characteristics observed after the start of intervention?" },
    { id: "2.4", text: "Do start of follow-up and start of intervention coincide for most participants?" },
    { id: "2.5", text: "Were adjustment techniques used that are likely to correct for the presence of selection biases?" },
  ] },
  { id: "d3", name: "Bias in classification of interventions", questions: [
    { id: "3.1", text: "Were intervention groups clearly defined?" },
    { id: "3.2", text: "Was the information used to define intervention groups recorded at the start of the intervention?" },
    { id: "3.3", text: "Could classification of intervention status have been affected by knowledge of the outcome or risk of the outcome?" },
  ] },
  { id: "d4", name: "Bias due to deviations from intended interventions", questions: [
    { id: "4.1", text: "Were there deviations from the intended intervention beyond what would be expected in usual practice?" },
    { id: "4.2", text: "If Y/PY to 4.1: Were these deviations from intended intervention unbalanced between groups and likely to have affected the outcome?" },
    { id: "4.3", text: "Were important co-interventions balanced across intervention groups?" },
    { id: "4.5", text: "Did study participants adhere to the assigned intervention regimen?" },
  ] },
  { id: "d5", name: "Bias due to missing data", questions: [
    { id: "5.1", text: "Were outcome data available for all, or nearly all, participants?" },
    { id: "5.2", text: "Were participants excluded due to missing data on intervention status?" },
    { id: "5.3", text: "Were participants excluded due to missing data on other variables needed for the analysis?" },
    { id: "5.5", text: "Is there evidence that results were robust to the presence of missing data?" },
  ] },
  { id: "d6", name: "Bias in measurement of outcomes", questions: [
    { id: "6.1", text: "Could the outcome measure have been influenced by knowledge of the intervention received?" },
    { id: "6.2", text: "Were outcome assessors aware of the intervention received by study participants?" },
    { id: "6.3", text: "Were the methods of outcome assessment comparable across intervention groups?" },
    { id: "6.4", text: "Were any systematic errors in measurement of the outcome related to intervention received?" },
  ] },
  { id: "d7", name: "Bias in selection of the reported result", questions: [
    { id: "7.1", text: "Is the reported effect estimate likely to be selected, on the basis of the results, from multiple outcome measurements within the outcome domain?" },
    { id: "7.2", text: "…from multiple analyses of the intervention–outcome relationship?" },
    { id: "7.3", text: "…from different subgroups?" },
  ] },
];

/** ROBINS-I overall: the most severe domain judgement (No information only if nothing worse and some domains lack information). */
export function robinsOverall(j: Record<string, string>): string {
  const vals = ROBINS_I.map((d) => j[d.id]).filter(Boolean);
  if (vals.length < ROBINS_I.length) return "";
  for (const level of ["Critical", "Serious", "Moderate"]) if (vals.includes(level)) return level;
  if (vals.includes("No information")) return "No information";
  return "Low";
}

// ---------------------------------------------------------------- MMAT 2018
export const MMAT_RESPONSES = ["Yes", "No", "Can't tell"];
export const MMAT_SCREENING: SignalQ[] = [
  { id: "S1", text: "Are there clear research questions?" },
  { id: "S2", text: "Do the collected data allow to address the research questions?" },
];
export const MMAT: { id: string; label: string; questions: SignalQ[] }[] = [
  { id: "qualitative", label: "Qualitative", questions: [
    { id: "1.1", text: "Is the qualitative approach appropriate to answer the research question?" },
    { id: "1.2", text: "Are the qualitative data collection methods adequate to address the research question?" },
    { id: "1.3", text: "Are the findings adequately derived from the data?" },
    { id: "1.4", text: "Is the interpretation of results sufficiently substantiated by data?" },
    { id: "1.5", text: "Is there coherence between qualitative data sources, collection, analysis and interpretation?" },
  ] },
  { id: "rct", label: "Quantitative randomized controlled trial", questions: [
    { id: "2.1", text: "Is randomization appropriately performed?" },
    { id: "2.2", text: "Are the groups comparable at baseline?" },
    { id: "2.3", text: "Are there complete outcome data?" },
    { id: "2.4", text: "Are outcome assessors blinded to the intervention provided?" },
    { id: "2.5", text: "Did the participants adhere to the assigned intervention?" },
  ] },
  { id: "non_randomized", label: "Quantitative non-randomized", questions: [
    { id: "3.1", text: "Are the participants representative of the target population?" },
    { id: "3.2", text: "Are measurements appropriate regarding both the outcome and intervention (or exposure)?" },
    { id: "3.3", text: "Are there complete outcome data?" },
    { id: "3.4", text: "Are the confounders accounted for in the design and analysis?" },
    { id: "3.5", text: "During the study period, is the intervention administered (or exposure occurred) as intended?" },
  ] },
  { id: "descriptive", label: "Quantitative descriptive", questions: [
    { id: "4.1", text: "Is the sampling strategy relevant to address the research question?" },
    { id: "4.2", text: "Is the sample representative of the target population?" },
    { id: "4.3", text: "Are the measurements appropriate?" },
    { id: "4.4", text: "Is the risk of nonresponse bias low?" },
    { id: "4.5", text: "Is the statistical analysis appropriate to answer the research question?" },
  ] },
  { id: "mixed", label: "Mixed methods", questions: [
    { id: "5.1", text: "Is there an adequate rationale for using a mixed methods design to address the research question?" },
    { id: "5.2", text: "Are the different components of the study effectively integrated to answer the research question?" },
    { id: "5.3", text: "Are the outputs of the integration of qualitative and quantitative components adequately interpreted?" },
    { id: "5.4", text: "Are divergences and inconsistencies between quantitative and qualitative results adequately addressed?" },
    { id: "5.5", text: "Do the different components of the study adhere to the quality criteria of each tradition of the methods involved?" },
  ] },
];

export function mmatOverall(variant: string, a: Record<string, string>): string {
  const cat = MMAT.find((c) => c.id === variant);
  if (!cat) return "";
  if (a.S1 === "No" || a.S2 === "No") return "Not an empirical study";
  const answered = cat.questions.filter((q) => a[q.id]).length;
  if (answered < cat.questions.length) return "";
  const yes = cat.questions.filter((q) => a[q.id] === "Yes").length;
  return `${yes}/5 criteria met`;
}

// ---------------------------------------------------------------- Newcastle–Ottawa Scale
export interface NosItem { id: string; section: "Selection" | "Comparability" | "Outcome" | "Exposure"; text: string; options: { label: string; stars: number }[] }

const comparability: NosItem[] = [
  { id: "C1", section: "Comparability", text: "Study controls for the most important factor", options: [{ label: "Yes", stars: 1 }, { label: "No", stars: 0 }] },
  { id: "C2", section: "Comparability", text: "Study controls for any additional factor", options: [{ label: "Yes", stars: 1 }, { label: "No", stars: 0 }] },
];

export const NOS: { id: string; label: string; items: NosItem[] }[] = [
  { id: "cohort", label: "Cohort studies", items: [
    { id: "S1", section: "Selection", text: "Representativeness of the exposed cohort", options: [
      { label: "Truly representative of the average in the community", stars: 1 }, { label: "Somewhat representative", stars: 1 },
      { label: "Selected group (e.g. nurses, volunteers)", stars: 0 }, { label: "No description of derivation", stars: 0 }] },
    { id: "S2", section: "Selection", text: "Selection of the non-exposed cohort", options: [
      { label: "Drawn from the same community as the exposed cohort", stars: 1 }, { label: "Drawn from a different source", stars: 0 }, { label: "No description", stars: 0 }] },
    { id: "S3", section: "Selection", text: "Ascertainment of exposure", options: [
      { label: "Secure record (e.g. surgical records)", stars: 1 }, { label: "Structured interview", stars: 1 }, { label: "Written self report", stars: 0 }, { label: "No description", stars: 0 }] },
    { id: "S4", section: "Selection", text: "Demonstration that the outcome of interest was not present at start of study", options: [{ label: "Yes", stars: 1 }, { label: "No", stars: 0 }] },
    ...comparability,
    { id: "O1", section: "Outcome", text: "Assessment of outcome", options: [
      { label: "Independent blind assessment", stars: 1 }, { label: "Record linkage", stars: 1 }, { label: "Self report", stars: 0 }, { label: "No description", stars: 0 }] },
    { id: "O2", section: "Outcome", text: "Was follow-up long enough for outcomes to occur?", options: [{ label: "Yes", stars: 1 }, { label: "No", stars: 0 }] },
    { id: "O3", section: "Outcome", text: "Adequacy of follow-up of cohorts", options: [
      { label: "Complete follow-up, all subjects accounted for", stars: 1 }, { label: "Subjects lost unlikely to introduce bias", stars: 1 },
      { label: "Follow-up rate low and no description of those lost", stars: 0 }, { label: "No statement", stars: 0 }] },
  ] },
  { id: "case_control", label: "Case-control studies", items: [
    { id: "S1", section: "Selection", text: "Is the case definition adequate?", options: [
      { label: "Yes, with independent validation", stars: 1 }, { label: "Yes, e.g. record linkage or self reports", stars: 0 }, { label: "No description", stars: 0 }] },
    { id: "S2", section: "Selection", text: "Representativeness of the cases", options: [
      { label: "Consecutive or obviously representative series", stars: 1 }, { label: "Potential for selection bias or not stated", stars: 0 }] },
    { id: "S3", section: "Selection", text: "Selection of controls", options: [{ label: "Community controls", stars: 1 }, { label: "Hospital controls", stars: 0 }, { label: "No description", stars: 0 }] },
    { id: "S4", section: "Selection", text: "Definition of controls", options: [{ label: "No history of disease (endpoint)", stars: 1 }, { label: "No description of source", stars: 0 }] },
    ...comparability,
    { id: "E1", section: "Exposure", text: "Ascertainment of exposure", options: [
      { label: "Secure record", stars: 1 }, { label: "Structured interview blind to case/control status", stars: 1 },
      { label: "Interview not blinded to case/control status", stars: 0 }, { label: "Written self report or medical record only", stars: 0 }, { label: "No description", stars: 0 }] },
    { id: "E2", section: "Exposure", text: "Same method of ascertainment for cases and controls", options: [{ label: "Yes", stars: 1 }, { label: "No", stars: 0 }] },
    { id: "E3", section: "Exposure", text: "Non-response rate", options: [
      { label: "Same rate for both groups", stars: 1 }, { label: "Non-respondents described", stars: 0 }, { label: "Rate different and no designation", stars: 0 }] },
  ] },
  { id: "cross_sectional", label: "Cross-sectional studies (adapted)", items: [
    { id: "S1", section: "Selection", text: "Representativeness of the sample", options: [
      { label: "Truly representative of the average in the target population", stars: 1 }, { label: "Somewhat representative", stars: 1 },
      { label: "Selected group of users", stars: 0 }, { label: "No description of the sampling strategy", stars: 0 }] },
    { id: "S2", section: "Selection", text: "Sample size", options: [{ label: "Justified and satisfactory", stars: 1 }, { label: "Not justified", stars: 0 }] },
    { id: "S3", section: "Selection", text: "Non-respondents", options: [
      { label: "Comparability established and response rate satisfactory", stars: 1 }, { label: "Response rate or comparability unsatisfactory", stars: 0 }, { label: "No description", stars: 0 }] },
    { id: "S4", section: "Selection", text: "Ascertainment of the exposure (risk factor)", options: [
      { label: "Validated measurement tool", stars: 2 }, { label: "Non-validated tool, but described", stars: 1 }, { label: "No description of the tool", stars: 0 }] },
    ...comparability,
    { id: "O1", section: "Outcome", text: "Assessment of the outcome", options: [
      { label: "Independent blind assessment", stars: 2 }, { label: "Record linkage", stars: 2 }, { label: "Self report", stars: 1 }, { label: "No description", stars: 0 }] },
    { id: "O2", section: "Outcome", text: "Statistical test", options: [
      { label: "Appropriate and clearly described, with measures of association (CI, p value)", stars: 1 }, { label: "Not appropriate, not described or incomplete", stars: 0 }] },
  ] },
];

export function nosScore(variant: string, a: Record<string, string>) {
  const tool = NOS.find((t) => t.id === variant);
  const sums: Record<string, number> = { Selection: 0, Comparability: 0, Outcome: 0, Exposure: 0 };
  let answered = 0;
  for (const it of tool?.items ?? []) {
    const opt = it.options.find((o) => o.label === a[it.id]);
    if (opt) { answered++; sums[it.section] += opt.stars; }
  }
  const total = sums.Selection + sums.Comparability + sums.Outcome + sums.Exposure;
  return { sums, total, complete: !!tool && answered === tool.items.length };
}

/** AHRQ thresholds for cohort / case-control; Herzog et al. bands for the cross-sectional adaptation. */
export function nosOverall(variant: string, a: Record<string, string>): string {
  const { sums, total, complete } = nosScore(variant, a);
  if (!complete) return "";
  if (variant === "cross_sectional") {
    const band = total >= 9 ? "Very good" : total >= 7 ? "Good" : total >= 5 ? "Satisfactory" : "Unsatisfactory";
    return `${band} (${total}★)`;
  }
  const out = variant === "case_control" ? sums.Exposure : sums.Outcome;
  const sel = sums.Selection, comp = sums.Comparability;
  let q = "Poor";
  if (sel >= 3 && comp >= 1 && out >= 2) q = "Good";
  else if (sel === 2 && comp >= 1 && out >= 2) q = "Fair";
  return `${q} (${total}★)`;
}

// ---------------------------------------------------------------- shared
export const TOOL_LABEL: Record<ToolId, string> = {
  rob2: "RoB 2 (randomized trials)",
  robins_i: "ROBINS-I (2016)",
  mmat: "MMAT (2018)",
  nos: "Newcastle–Ottawa Scale",
};

export function variantLabel(tool: string, variant: string) {
  if (tool === "mmat") return MMAT.find((m) => m.id === variant)?.label ?? "";
  if (tool === "nos") return NOS.find((m) => m.id === variant)?.label ?? "";
  return "";
}

export function computeOverall(tool: string, variant: string, answers: Record<string, string>, judgements: Record<string, string>) {
  if (tool === "rob2") return rob2Overall(judgements);
  if (tool === "robins_i") return robinsOverall(judgements);
  if (tool === "mmat") return mmatOverall(variant, answers);
  if (tool === "nos") return nosOverall(variant, answers);
  return "";
}

export function riskTone(overall: string): "green" | "amber" | "red" | "stone" | "violet" {
  const o = overall.toLowerCase();
  if (!o) return "stone";
  if (o.startsWith("low") || o.startsWith("good") || o.startsWith("very good") || o.startsWith("5/5") || o.startsWith("4/5")) return "green";
  if (o.startsWith("some") || o.startsWith("moderate") || o.startsWith("fair") || o.startsWith("satisf") || o.startsWith("3/5")) return "amber";
  if (o.startsWith("critical")) return "violet";
  if (o.startsWith("no information")) return "stone";
  return "red";
}

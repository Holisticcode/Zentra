export const STAGES = [
  { key: "New", color: "#6366F1", hint: "Not called yet" },
  { key: "Contacted", color: "#0EA5E9", hint: "First touch made" },
  { key: "No answer", color: "#F59E0B", hint: "Tried, didn't connect" },
  { key: "Answered", color: "#8B5CF6", hint: "Spoke with them" },
  { key: "Interested", color: "#14B8A6", hint: "Wants to enrol" },
  { key: "Qualified", color: "#22C55E", hint: "Ready, paperwork in progress" },
  { key: "Enrolled", color: "#16A34A", hint: "Won" },
  { key: "Not interested", color: "#94A3B8", hint: "Closed – lost" },
] as const;

export type Stage = (typeof STAGES)[number]["key"];
export const STAGE_KEYS = STAGES.map((s) => s.key) as string[];
export const CLOSED_STAGES = ["Enrolled", "Not interested"];
export const OPEN_STAGES = STAGE_KEYS.filter((s) => !CLOSED_STAGES.includes(s));

export function stageColor(stage?: string | null) {
  return STAGES.find((s) => s.key === stage)?.color ?? "#94A3B8";
}

export const OUTCOME_REASONS = [
  "Enrolled",
  "Will enrol next intake",
  "Thinking about it",
  "Too expensive",
  "Timing doesn't suit",
  "Too far / can't attend",
  "No answer",
  "Wrong number / fake",
  "Not interested",
  "Already enrolled elsewhere",
  "Other",
];

export const OUTCOME_COLORS: Record<string, string> = {
  Enrolled: "#16A34A",
  "Will enrol next intake": "#14B8A6",
  "Thinking about it": "#8B5CF6",
  "Too expensive": "#EF4444",
  "Timing doesn't suit": "#F97316",
  "Too far / can't attend": "#EC4899",
  "No answer": "#38BDF8",
  "Wrong number / fake": "#EAB308",
  "Not interested": "#94A3B8",
  "Already enrolled elsewhere": "#A16207",
  Other: "#78716C",
};

export const SOURCES = ["Meta", "Google", "Website", "Referral", "Walk-in", "Import", "Manual"];

export const WHEN_TO_START = ["ASAP", "Within 2 weeks", "Next month", "Next intake", "Just researching"];
export const BEST_TIME = ["Morning", "Midday", "Afternoon", "Evening", "Weekend"];

/** Call outcomes from the quick "Log call" pad: label -> stage + outcome */
export const CALL_OUTCOMES = [
  { label: "No answer", stage: "No answer", outcome: "No answer", followUpDays: 1 },
  { label: "Spoke – thinking", stage: "Answered", outcome: "Thinking about it", followUpDays: 2 },
  { label: "Interested", stage: "Interested", outcome: "Will enrol next intake", followUpDays: 1 },
  { label: "Enrolled", stage: "Enrolled", outcome: "Enrolled", followUpDays: null },
  { label: "Not interested", stage: "Not interested", outcome: "Not interested", followUpDays: null },
  { label: "Wrong number", stage: "Not interested", outcome: "Wrong number / fake", followUpDays: null },
];

export const BRAND_PRESETS = [
  { name: "Zentra", value: "#5B47E0" },
  { name: "Eucalyptus", value: "#0F766E" },
  { name: "Harbour", value: "#1D4ED8" },
  { name: "Ultraviolet", value: "#6D28D9" },
  { name: "Ember", value: "#C2410C" },
  { name: "Rosella", value: "#BE123C" },
  { name: "Graphite", value: "#334155" },
];

/** Placeholders usable inside email templates */
export const TEMPLATE_VARS = [
  "first_name",
  "full_name",
  "email",
  "phone",
  "course",
  "company_name",
  "owner_name",
];

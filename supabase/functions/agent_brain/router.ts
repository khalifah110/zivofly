// Router: simple messages go to the fast, cheap model; hard ones (negotiation, complaints,
// long or picture messages) go to the strong model. Model names come from secrets so the
// owner can change them without new code:
//   agent_model_fast    default "gpt-6-luna"
//   agent_model_strong  default: same as fast, until the owner picks a stronger model

const HARD_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:discount|reduce|reduction|last price|best price|final price|cheaper|too (?:much|expensive|costly)|negotiate|bargain|lower the price|abeg (?:reduce|remove)|wetin be (?:your )?last|how much last|do (?:am|it) for)\b/i, "negotiation"],
  [/\b(?:refund|complain|complaint|angry|disappointed|scam|fraud|fake|damaged|broken|wrong (?:item|order)|not (?:delivered|received)|never (?:delivered|arrived)|report you)\b/i, "complaint"],
  [/\b(?:wholesale|bulk|cartons?|dozens?|contract|partnership|corporate order)\b/i, "large_order"],
];

export interface RouteDecision {
  tier: "fast" | "strong";
  model: string;
  reason: string;
}

export function routeModel(
  opts: { text: string; mediaType: string; toolCount: number },
  models: { fast: string; strong: string },
): RouteDecision {
  const text = String(opts.text ?? "");
  for (const [re, reason] of HARD_PATTERNS) {
    if (re.test(text)) return { tier: "strong", model: models.strong, reason };
  }
  if (opts.mediaType === "image") return { tier: "strong", model: models.strong, reason: "image" };
  if (text.length > 600) return { tier: "strong", model: models.strong, reason: "long_message" };
  return { tier: "fast", model: models.fast, reason: "simple" };
}

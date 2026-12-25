// Guardrails: checks every AI reply before it is sent to the customer.
// If a check fails, the reply is NOT sent; the customer gets the owner's holding message
// and the chat is passed to the team.

export interface GuardrailFailure {
  rule: "payment_confirmed" | "price_not_found" | "rude" | "reveals_ai" | "empty";
  detail: string;
}

export interface GuardrailResult {
  ok: boolean;
  failures: GuardrailFailure[];
}

const PAYMENT_CONFIRMED = [
  /\b(?:your |the )?payment (?:has been|have been|is|was|don|has|been) (?:successfully )?(?:received|confirmed|verified|approved|cleared)\b/i,
  /\bwe(?:'ve| have)? (?:successfully )?(?:received|confirmed|verified|seen) (?:your |the )?(?:payment|transfer|money)\b/i,
  /\bi(?:'ve| have)? (?:confirmed|verified|seen|received) (?:your |the )?(?:payment|transfer|money)\b/i,
  /\b(?:payment|transfer) (?:confirmed|received|successful)\b/i,
  /\bwe don (?:receive|see|confirm) (?:your |the )?(?:money|payment|transfer)\b/i,
];

const RUDE = /\b(?:stupid|idiot|fool|foolish|shut up|nonsense|useless|dumb|mumu|ode|olodo|ewu|bastard)\b/i;

const REVEALS_AI = [
  /\bas an ai\b/i,
  /\bi(?:'m| am) (?:just )?an? (?:ai|artificial intelligence|language model|chatbot|bot)\b/i,
  /\b(?:knowledge base|my instructions|system prompt|my prompt|embeddings?|retriev(?:al|ed context))\b/i,
];

/** Prices in the reply: ₦12,000 / N12000 / NGN 12,000 / $15 / 12,000 naira. Returns plain numbers like "12000". */
export function findPrices(text: string): string[] {
  const found = new Set<string>();
  const patterns = [
    /(?:₦|\bNGN\s?|\bN(?=\d)|\$|\bUSD\s?)\s?(\d[\d,]*(?:\.\d{1,2})?)/gi,
    /\b(\d[\d,]*(?:\.\d{1,2})?)\s?(?:naira|dollars?|k\b)/gi,
  ];
  for (const p of patterns) {
    for (const m of text.matchAll(p)) {
      let n = m[1].replace(/,/g, "");
      if (/k$/i.test(m[0].trim())) n = String(Number(n) * 1000);
      if (n && Number(n) > 0) found.add(String(Number(n)));
    }
  }
  return [...found];
}

/** All numbers in the grounding text (knowledge, tool results, chat), with commas removed. */
function groundingNumbers(grounding: string): Set<string> {
  const nums = new Set<string>();
  for (const m of grounding.matchAll(/\d[\d,]*(?:\.\d{1,2})?\s?k?\b/gi)) {
    const raw = m[0].trim();
    let n = raw.replace(/[,k\s]/gi, "");
    if (/k$/i.test(raw)) n = String(Number(n) * 1000);
    if (n) nums.add(String(Number(n)));
  }
  return nums;
}

/**
 * grounding = everything the AI was allowed to use: business knowledge, approved answers,
 * tool results and the chat so far. A price in the reply must appear somewhere in it.
 */
export function checkReply(answer: string, grounding: string): GuardrailResult {
  const failures: GuardrailFailure[] = [];
  const text = String(answer ?? "").trim();
  if (!text) failures.push({ rule: "empty", detail: "The AI reply was empty." });

  if (PAYMENT_CONFIRMED.some((r) => r.test(text))) {
    failures.push({ rule: "payment_confirmed", detail: "Reply says a payment was received or confirmed." });
  }

  const known = groundingNumbers(String(grounding ?? ""));
  const unknownPrices = findPrices(text).filter((p) => !known.has(p));
  if (unknownPrices.length) {
    failures.push({ rule: "price_not_found", detail: `Price not in business info: ${unknownPrices.join(", ")}` });
  }

  const rude = text.match(RUDE);
  if (rude) failures.push({ rule: "rude", detail: `Rude word: ${rude[0]}` });

  if (REVEALS_AI.some((r) => r.test(text))) {
    failures.push({ rule: "reveals_ai", detail: "Reply talks about being an AI or about its instructions." });
  }

  return { ok: failures.length === 0, failures };
}

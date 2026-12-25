// PII mask: hides personal numbers and emails before text is saved in AI logs (ai_traces).
// The real messages in the Inbox are not changed; only the log copy is masked.

function luhnOk(digits: string): boolean {
  let sum = 0, double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Replaces emails, card numbers, phone numbers and bank account numbers with labels like [email]. */
export function maskPII(text: string | null | undefined): string {
  let out = String(text ?? "");
  // Emails
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]");
  // Card numbers: 13-19 digits, spaces or dashes allowed, must pass the Luhn check
  out = out.replace(/\b(?:\d[ -]?){12,18}\d\b/g, (m) => {
    const digits = m.replace(/\D/g, "");
    return digits.length >= 13 && digits.length <= 19 && luhnOk(digits) ? "[card]" : m;
  });
  // Phone numbers: +234..., 234..., 0[7-9]0..., or other international numbers with a +
  out = out.replace(/(?:\+|\b)(?:234|0)[789][01]\d(?:[ -]?\d){7}\b/g, "[phone]");
  out = out.replace(/\+\d(?:[ -]?\d){7,14}\b/g, "[phone]");
  // Bank account numbers (Nigerian NUBAN is 10 digits) and any other long digit run
  out = out.replace(/\b\d{10,}\b/g, "[account]");
  return out;
}

/** Masks every string inside a JSON-like value (for tool arguments and results). */
export function maskDeep(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[...]";
  if (typeof value === "string") return maskPII(value).slice(0, 2000);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => maskDeep(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 50)) out[k] = maskDeep(v, depth + 1);
    return out;
  }
  return value;
}

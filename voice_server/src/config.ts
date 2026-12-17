// All settings come from environment variables (Render > Environment).
// Names are lowercase with underscores. Values are secrets: never log them.

function read(name: string, required = true): string {
  const value = process.env[name] ?? process.env[name.toUpperCase()] ?? "";
  if (required && !value) throw new Error(`Missing environment variable: ${name}`);
  return value.trim();
}

export const config = {
  port: Number(process.env.PORT || 3000),

  // Public https address of this server, for example https://zivofly-voice.onrender.com
  public_base_url: read("public_base_url").replace(/\/+$/, ""),

  supabase_url: read("supabase_url"),
  supabase_secret_role_key: read("supabase_secret_role_key"),

  // Phone line: "telnyx" (default) or "pressone". Both use TwiML-style call documents.
  phone_provider: (read("phone_provider", false) || "telnyx") === "pressone" ? "pressone" as const : "telnyx" as const,

  // Telnyx (TeXML). account_sid = the Telnyx account UUID that owns the API key.
  telnyx_account_sid: read("telnyx_account_sid", false),
  telnyx_api_key: read("telnyx_api_key", false),
  telnyx_public_key: read("telnyx_public_key", false),

  // PressOne Signals (Twilio-compatible API)
  pressone_api_base: read("pressone_api_base", false) || "https://api.helios.pressone.co",
  pressone_account_sid: read("pressone_account_sid", false),
  pressone_auth_token: read("pressone_auth_token", false),

  // Google Gemini speaks normal calls (text to speech). Same Gemini key as the voice_ai edge function.
  gemini_api_key: read("gemini_api_key"),
  gemini_api_base: read("gemini_api_base", false) || "https://generativelanguage.googleapis.com/v1beta",
  gemini_tts_model: read("gemini_tts_model", false) || "gemini-3.8-flash-tts",
  gemini_tts_voice: read("gemini_tts_voice", false) || "Kore",

  // How normal calls (no cloned voice) are answered:
  //   "live" (default): Gemini Live listens, thinks and speaks in one step (fast, can be interrupted).
  //   "text": Gemini hears and writes the answer, then Gemini text to speech says it.
  // Calls with a cloned voice always use the text way, because Plotweaver needs the text.
  voice_engine: (read("voice_engine", false) || "live") === "text" ? "text" as const : "live" as const,
  gemini_live_model: read("gemini_live_model", false) || "gemini-3.8-live",
  gemini_live_voice: read("gemini_live_voice", false) || "Kore",
  gemini_live_url: read("gemini_live_url", false) ||
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent",

  // Plotweaver: ONLY for businesses that turn on voice cloning. Optional.
  plotweaver_api_key: read("plotweaver_api_key", false),
  plotweaver_api_base: read("plotweaver_api_base", false) || "https://api.plotweaver.app/v1",

  // Hosted Redis (Upstash REST). Optional: without it the server still works, with no cache.
  upstash_redis_rest_url: read("upstash_redis_rest_url", false),
  upstash_redis_rest_token: read("upstash_redis_rest_token", false),

  // Edge function (Google Gemini) that hears the caller and writes answers. Separate from zivofy_ai on purpose.
  voice_ai_function: read("voice_ai_function", false) || "voice_ai",
};

const needed = config.phone_provider === "telnyx"
  ? ["telnyx_account_sid", "telnyx_api_key", "telnyx_public_key"] as const
  : ["pressone_account_sid", "pressone_auth_token"] as const;
for (const name of needed) if (!config[name]) throw new Error(`Missing environment variable: ${name}`);

// Defaults a business can change in its phone channel settings.
export const call_defaults = {
  holding_line_after_ms: 1500,
  owner_ring_seconds: 20,
  reconnect_window_minutes: 30,
  silence_end_ms: 700,
};

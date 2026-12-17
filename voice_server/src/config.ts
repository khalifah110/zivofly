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

  // Voice provider for Hausa, Yoruba, Igbo, Pidgin and English
  plotweaver_api_key: read("plotweaver_api_key"),
  plotweaver_api_base: read("plotweaver_api_base", false) || "https://api.plotweaver.app/v1",

  // OpenAI: hearing and speaking for English and Pidgin calls (cheaper than Plotweaver).
  openai_api_key: read("openai_api_key"),
  openai_voice: read("openai_voice", false) || "alloy",

  // Hosted Redis (Upstash REST). Optional: without it the server still works, with no cache.
  upstash_redis_rest_url: read("upstash_redis_rest_url", false),
  upstash_redis_rest_token: read("upstash_redis_rest_token", false),

  // Edge function that writes phone answers. Separate from zivofy_ai on purpose.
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

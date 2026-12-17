import { test } from "node:test";
import assert from "node:assert/strict";

// speech.ts reads settings when loaded, so give it test values.
for (const k of ["public_base_url", "supabase_url", "supabase_secret_role_key", "pressone_account_sid", "pressone_auth_token", "plotweaver_api_key", "openai_api_key", "telnyx_account_sid", "telnyx_api_key", "telnyx_public_key"]) {
  process.env[k] = process.env[k] || "https://test.local";
}
const { hearingProvider, speakingProvider, normalizeLanguage } = await import("./speech.js");

test("English and Pidgin use OpenAI, Nigerian languages use Plotweaver", () => {
  assert.equal(hearingProvider(null), "plotweaver");
  assert.equal(hearingProvider("en"), "openai");
  assert.equal(hearingProvider("pcm"), "openai");
  assert.equal(hearingProvider("ha"), "plotweaver");
  assert.equal(speakingProvider("en", null), "openai");
  assert.equal(speakingProvider("yo", null), "plotweaver");
  assert.equal(speakingProvider("en", "clone_123"), "plotweaver");
});

test("language names are normalised", () => {
  assert.equal(normalizeLanguage("Hausa"), "ha");
  assert.equal(normalizeLanguage("yo-NG"), "yo");
  assert.equal(normalizeLanguage("Nigerian Pidgin"), "pcm");
  assert.equal(normalizeLanguage("xx", "ig"), "ig");
});

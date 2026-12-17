import { test } from "node:test";
import assert from "node:assert/strict";

for (const k of ["public_base_url", "supabase_url", "supabase_secret_role_key", "plotweaver_api_key", "telnyx_account_sid", "telnyx_api_key", "telnyx_public_key"]) {
  process.env[k] = process.env[k] || "https://test.local";
}
const { voiceFor, normalizeLanguage } = await import("./speech.js");

test("cloned voice is used for every language when turned on", () => {
  assert.equal(voiceFor("ha", null), "maryam");
  assert.equal(voiceFor("en", null), "bisola");
  assert.equal(voiceFor("ha", "clone_1"), "clone_1");
  assert.equal(voiceFor("en", "clone_1"), "clone_1");
});

test("language names are normalised", () => {
  assert.equal(normalizeLanguage("Hausa"), "ha");
  assert.equal(normalizeLanguage("yo-NG"), "yo");
  assert.equal(normalizeLanguage("Nigerian Pidgin"), "pcm");
  assert.equal(normalizeLanguage("xx", "ig"), "ig");
});

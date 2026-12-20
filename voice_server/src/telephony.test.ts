import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { Telephony, verifyTelnyx } from "./telephony.js";

const base = { account_sid: "acc", api_key: "key", public_key: "", api_base: "https://api.telnyx.com", public_base_url: "https://voice.example" };

test("Telnyx signature: timestamp|body signed with Ed25519", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(12).toString("base64");
  const body = "CallSid=v3%3Aabc&From=%2B2348031112222&To=%2B2342010000000";
  const ts = "1797500000";
  const sig = sign(null, Buffer.from(`${ts}|${body}`), privateKey).toString("base64");
  assert.equal(verifyTelnyx(raw, sig, ts, body, 1797500010), true);
  assert.equal(verifyTelnyx(raw, sig, ts, body + "x", 1797500010), false);
  assert.equal(verifyTelnyx(raw, sig, ts, body, 1797500000 + 900), false); // too old
  assert.equal(verifyTelnyx(raw, "", ts, body, 1797500010), false);
});

test("Telnyx stream document holds the call open with a two-way PCMU stream", () => {
  const t = new Telephony({ ...base, name: "telnyx" });
  const xml = t.streamDoc("wss://voice.example/calls/media", { call_sid: "v3:abc", mode: "new" });
  assert.match(xml, /<Start><Stream url="wss:\/\/voice.example\/calls\/media\?call_sid=v3%3Aabc&amp;mode=new"/);
  assert.match(xml, /bidirectionalMode="rtp" codec="PCMU"/);
  assert.match(xml, /<Pause length="3600"\/>/);
});

test("PressOne stream document uses Connect", () => {
  const t = new Telephony({ ...base, name: "pressone" });
  assert.match(t.streamDoc("wss://v/calls/media", { a: "1" }), /<Connect><Stream url="wss:\/\/v\/calls\/media\?a=1"/);
});

test("WebSocket messages match each provider", () => {
  const tx = new Telephony({ ...base, name: "telnyx" });
  const p1 = new Telephony({ ...base, name: "pressone" });
  assert.deepEqual(JSON.parse(tx.mediaMessage("s1", "AAA")), { event: "media", media: { payload: "AAA" } });
  assert.deepEqual(JSON.parse(p1.mediaMessage("s1", "AAA")), { event: "media", streamSid: "s1", media: { payload: "AAA" } });
  assert.deepEqual(JSON.parse(tx.clearMessage("s1")), { event: "clear" });
  const start = tx.parseStart({ event: "start", stream_id: "st9", start: {} }, new URLSearchParams("call_sid=c1&token=t"));
  assert.deepEqual(start, { streamId: "st9", params: { call_sid: "c1", token: "t" } });
});

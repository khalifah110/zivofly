import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { dialOwner, isValidSignature, streamToAi, toE164 } from "./oneml.js";

test("stream document carries parameters, escaped", () => {
  const xml = streamToAi("wss://x.example/pressone/media", { call_sid: "CA1", note: 'a"<b>' });
  assert.match(xml, /<Connect><Stream url="wss:\/\/x.example\/pressone\/media"/);
  assert.match(xml, /<Parameter name="note" value="a&quot;&lt;b&gt;"\/>/);
});

test("owner dial records and reports back", () => {
  const xml = dialOwner({ ownerNumber: "+2349053334444", callerId: "+2342010000000", ringSeconds: 20, actionUrl: "https://x/a?c=1&d=2", recordingCallbackUrl: "https://x/r" });
  assert.match(xml, /timeout="20"/);
  assert.match(xml, /record="record-from-answer"/);
  assert.match(xml, /action="https:\/\/x\/a\?c=1&amp;d=2"/);
  assert.match(xml, /<Number>\+2349053334444<\/Number>/);
});

test("signature check matches the Twilio method", () => {
  const url = "https://voice.example/pressone/incoming";
  const params = { To: "+234201", From: "+234803", CallSid: "CA9" };
  const data = url + "CallSid" + "CA9" + "From" + "+234803" + "To" + "+234201";
  const sig = createHmac("sha1", "secret").update(data).digest("base64");
  assert.equal(isValidSignature("secret", sig, url, params), true);
  assert.equal(isValidSignature("secret", sig, url, { ...params, To: "+234999" }), false);
  assert.equal(isValidSignature("secret", "", url, params), false);
});

test("Nigerian numbers become +234", () => {
  assert.equal(toE164("08031112222"), "+2348031112222");
  assert.equal(toE164("2348031112222"), "+2348031112222");
  assert.equal(toE164("+2348031112222"), "+2348031112222");
});

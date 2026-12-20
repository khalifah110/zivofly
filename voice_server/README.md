# zivofly_voice_server

The AI answers every phone call first. When it cannot help, it rings the business's second number.
The call with the owner is recorded and turned into text, so the AI remembers it next time.

This server does not touch WhatsApp, Instagram or Messenger.

## How a call flows

1. The business forwards its SIM to its Zivofly cloud number (Telnyx by default, PressOne Signals also works): dial `**21*` + cloud number + `#`.
2. The phone provider calls `POST /calls/incoming`. We find the phone channel by the cloud number.
3. Live audio comes over the WebSocket `/calls/media`.
   - **Normal calls: Gemini Live** (`gemini-live-1`, the model tested in AI Studio) listens, thinks and speaks in one step. The caller can interrupt it.
     It looks up business information through the `voice_ai` function (`search_business_info` tool) and can
     ring the owner (`transfer_to_owner` tool). Both sides are written down (Live transcripts) and saved, so the AI
     remembers the caller next time.
   - **Cloned voice** (or `voice_engine=text`, or if Live can't start): `voice_ai` (Gemini) hears and writes the
     answer, then Gemini text to speech says it, or Plotweaver in the cloned voice.
4. If the answer is slow, the caller hears a short holding line after 1.5 seconds.
5. If the AI is stuck, it says "please hold" and rings the owner's second number (`/calls/dial_done`).
   If the owner does not answer in 20 seconds, the AI comes back, takes a message, and the owner gets a notification.
6. If the caller talked to the owner less than 30 minutes ago (for example the call cut), the AI connects them straight back.

## Environment variables (Render)

| Name | What it is |
| --- | --- |
| `public_base_url` | This server's https address |
| `supabase_url`, `supabase_secret_role_key` | Supabase project |
| `phone_provider` | `telnyx` (default) or `pressone` |
| `telnyx_account_sid`, `telnyx_api_key`, `telnyx_public_key` | Telnyx account UUID, API key, webhook public key |
| `pressone_account_sid`, `pressone_auth_token` | Only if `phone_provider` is `pressone` |
| `gemini_api_key` | Google Gemini: Gemini Live and text to speech |
| `voice_engine` (optional) | `live` (default) or `text` |
| `gemini_live_model` (optional) | Default `gemini-live-1` (the docs also name `gemini-3.8-live`) |
| `gemini_live_voice` (optional) | Live voice name, default `Kore` (try `Fola` for a Nigerian voice) |
| `gemini_tts_model` (optional) | Default `gemini-3.8-flash-tts` |
| `gemini_tts_voice` (optional) | Gemini voice name, default `Kore` |
| `plotweaver_api_key` (optional) | Plotweaver: ONLY for businesses with voice cloning turned on |
| `upstash_redis_rest_url`, `upstash_redis_rest_token` | Redis cache (optional) |

## Supabase secrets for `voice_ai`

- `gemini_api_key`: Google Gemini API key.
- `gemini_voice_model` (optional): defaults to `gemini-3.1-flash-lite`; set `gemini-3.5-flash` if answers need to be smarter.
- `gpt_api` (already exists): used only to search the saved business knowledge.

## Phone number settings (Telnyx TeXML app, or PressOne)

- Voice webhook: `POST {public_base_url}/calls/incoming`
- Status callback: `POST {public_base_url}/calls/status`

## Phone channel settings

One `channel_connections` row with `channel = 'phone'`, `status = 'connected'`, `agent_id`, and
`phone_number_e164` = the cloud number. Its `settings` can hold:
`owner_second_number_e164`, `owner_ring_seconds` (20), `reconnect_window_minutes` (30),
`voice_clone_enabled`, `voice_clone_id`, `default_language` (`en`, `ha`, `yo`, `ig`, `pcm`),
`greeting`, `recording_notice`.

## Build and test

```
npm install
npm run build
npm test
npm start
```

Before the first cloned-voice call, check every line marked `ASSUMED` in `src/speech.ts` against Plotweaver's API reference.

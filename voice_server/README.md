# zivofly_voice_server

The AI answers every phone call first. When it cannot help, it rings the business's second number.
The call with the owner is recorded and turned into text, so the AI remembers it next time.

This server does not touch WhatsApp, Instagram or Messenger.

## How a call flows

1. The business forwards its SIM to its Zivofly cloud number (PressOne Signals): dial `**21*` + cloud number + `#`.
2. PressOne calls `POST /pressone/incoming`. We find the phone channel by the cloud number.
3. Live audio comes over the WebSocket `/pressone/media`. We turn speech into text,
   ask the `voice_ai` edge function, and speak the answer back. To keep cost low:
   - the caller's first words go to Plotweaver, which tells us the language;
   - English and Pidgin then use OpenAI for hearing and speaking (cheaper);
   - Hausa, Yoruba, Igbo and any cloned voice use Plotweaver;
   - only the moments the caller speaks are sent, never silence, and fixed lines are cached.
4. If the answer is slow, the caller hears a short holding line after 1.5 seconds.
5. If the AI is stuck, it says "please hold" and rings the owner's second number (`/pressone/dial_done`).
   If the owner does not answer in 20 seconds, the AI comes back, takes a message, and the owner gets a notification.
6. If the caller talked to the owner less than 30 minutes ago (for example the call cut), the AI connects them straight back.

## Environment variables (Render)

| Name | What it is |
| --- | --- |
| `public_base_url` | This server's https address |
| `supabase_url`, `supabase_secret_role_key` | Supabase project |
| `pressone_account_sid`, `pressone_auth_token` | PressOne Signals account |
| `plotweaver_api_key` | Plotweaver voice API (Hausa, Yoruba, Igbo, cloned voice) |
| `openai_api_key`, `openai_voice` | OpenAI hearing and speaking for English and Pidgin (voice default `alloy`) |
| `upstash_redis_rest_url`, `upstash_redis_rest_token` | Redis cache (optional) |

## PressOne number settings

- Voice webhook: `POST {public_base_url}/pressone/incoming`
- Status callback: `POST {public_base_url}/pressone/status`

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

Before the first live call, check every line marked `ASSUMED` in `src/speech.ts` against Plotweaver's API reference.

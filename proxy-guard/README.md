# Proxy guard

Sign-in and rate limits for `socloudybro-livekit-token-proxy`, `-vt-proxy` and `-google-verify`.
For meetings it also writes the room size into each pass (30 for video calls, 50 for streams, 40 for
meetings), which the meeting server enforces. After deploying, run the "LiveKit check" workflow.

Deploy: upload `guard.js` as the main module with that Worker's current code as `worker.js`.
Keep its secrets (`keep_bindings: ["secret_text"]`), add `GUARD_MODE` and a `ratelimit`
binding `LIMITER` (per minute: meetings 20, scan 30, Google check 10).

Order: 1) deploy without `GUARD_ENFORCE`, 2) ship the app (it sends the sign-in),
3) set `GUARD_ENFORCE=1` on the meeting and scan Workers. Each step needs the owner's "do it".

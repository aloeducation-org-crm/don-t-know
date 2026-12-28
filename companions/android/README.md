# ALO BRAHMA — Android Companion

Owner-paired Android heartbeat companion for the BRAHMA dashboard.
Framework-only Kotlin (no AndroidX, no third-party libraries), so the
project builds with a plain Android SDK.

## Status (honest)

- **Source code: complete** — pairing UI + exact HMAC heartbeat protocol.
- **Build: BLOCKED in the BRAHMA sandbox** (no Android SDK there; this
  environment cannot fetch Gradle/Android SDK distributions). Build it with
  Android Studio or the Gradle wrapper on a machine with SDK 34 installed:
  `./gradlew :app:assembleDebug` (generate the wrapper with a local Gradle
  8.x first: `gradle wrapper`), then install the APK on the owner's phone.
- **Device acceptance: BLOCKED** — not installed or tested on a physical
  device yet. Do not claim otherwise.

## Protocol (must match `server/brahma/serverAgent.ts`)

1. Owner pairs the device in the dashboard
   (`POST /api/brahma/servers/pair {platform:"android"}`) and receives a
   one-time `secretOnce` + `deviceId`.
2. Heartbeat: `POST {server}/api/brahma/servers/heartbeat`
   `{deviceId, ts, proof, info}` where
   `proof = hex(HMAC-SHA256(key=UTF8(sha256_hex(secret)), "{deviceId}.{tsMs}"))`
   and `ts` is epoch milliseconds (±5 min window, replay-guarded server-side).
3. Revoked devices get HTTP 401 "Device revoked." and the app shows REVOKED
   and does not retry.

## Permissions & privacy

Manifest requests **INTERNET + ACCESS_NETWORK_STATE only**. No location,
contacts, call log, microphone, camera, SMS, or storage. No remote shell,
remote desktop, or command execution exists in this app — by design.
Cleartext traffic is disabled (`usesCleartextTraffic="false"`); the server
URL must be HTTPS.

## Known limitations / next steps (not faked)

- Secret is held in memory for the session only. Production hardening:
  store it via Android Keystore-backed encrypted preferences.
- Heartbeat is manual/foreground. Background periodic heartbeat needs a
  reviewed WorkManager or foreground-service design (with its own
  permission/notification obligations) — deliberately not included.
- No push notifications, file exchange, or voice features yet.

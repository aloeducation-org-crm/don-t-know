# ALO BRAHMA — Windows Companion Agent

Owner-paired Windows heartbeat agent. **Python standard library only** —
runs on any Windows 10/11 PC with Python 3.9+, nothing to install.

## Status (honest)

- **Source code: complete** and protocol-tested against the real BRAHMA
  server (pair → heartbeat 200 → revoke → agent stops), because the agent
  is platform-independent Python.
- **Windows acceptance: BLOCKED until tested on a real Windows PC** by the
  owner (this sandbox is Linux; Python protocol logic is identical, but
  "tested on Windows" is not claimed).

## Pair (owner, once)

In the BRAHMA dashboard (Ubuntu Servers → Pair as `windows`) or via API:

```
POST /api/brahma/servers/pair  {platform:"windows", name:"Alamin PC"}
→ {deviceId:"dev-...", secretOnce:"..."}   (secret shown exactly once)
```

## Run

```
:: cmd.exe
set BRAHMA_DEVICE_SECRET=<secretOnce>
python brahma_agent.py --server https://YOUR-BRAHMA-HOST --device-id dev-xxxx --once
python brahma_agent.py --server https://YOUR-BRAHMA-HOST --config agent.json --interval 60
```

`agent.json` (restrict its ACL to the owner account only):
```json
{"server":"https://YOUR-BRAHMA-HOST","deviceId":"dev-xxxx","secret":"<secretOnce>"}
```

To run at logon: create a shortcut to `pythonw.exe brahma_agent.py …`
in `shell:startup`, or register a Task Scheduler task. (Not automated by
this script — owner decision.)

## Security behaviour

- Outbound heartbeat only. **No remote shell, remote desktop, file access,
  or command execution exists in this agent — by design.**
- Proof: `hex(HMAC-SHA256(key=UTF8(sha256_hex(secret)), "{deviceId}.{tsMs}"))`,
  ±5 min server window (replay-guarded). Secret is never logged.
- Revoked by owner → HTTP 401 → agent exits permanently (code 3), tells the
  user to remove it. Network failures retry next interval; auth failures
  retry but never brute-force (same proof each time, server rate-limits).
- HTTPS required in production (agent warns on plain HTTP except localhost).

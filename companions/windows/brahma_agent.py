#!/usr/bin/env python3
"""ALO BRAHMA — Windows companion agent (stdlib-only, no dependencies).

Purpose: a small, owner-paired Windows heartbeat agent. It proves device
identity to the BRAHMA server with the documented pairing protocol and
reports basic local device info. It deliberately does NOT provide remote
shell, remote desktop, file access, or command execution — outbound
heartbeat only, exactly like the Android companion.

Protocol (must match server/brahma/serverAgent.ts):
  pair (owner, once, in dashboard): POST /api/brahma/servers/pair
       {platform:"windows", name} -> {deviceId, secretOnce}
  heartbeat: POST /api/brahma/servers/heartbeat
       {deviceId, ts, proof}
       ts    = current epoch milliseconds (string), server accepts ±5 min
       proof = hex(HMAC-SHA256(key=UTF8(sha256_hex(secret)),
                               msg="{deviceId}.{ts}"))
  revoked device -> HTTP 401 "Device revoked." -> this agent exits (code 3)
  and never retries that device again.

Secret handling: prefer env var BRAHMA_DEVICE_SECRET or a --config JSON file
restricted by Windows ACLs to the owner account (never commit it). The
secret is never logged.

Usage:
  set BRAHMA_DEVICE_SECRET=<secret from pairing>
  python brahma_agent.py --server https://YOUR-BRAHMA-HOST --device-id dev-xxxx --once
  python brahma_agent.py --server https://YOUR-BRAHMA-HOST --config agent.json --interval 60

Exit codes: 0 ok | 1 network/other failure | 2 auth failed | 3 revoked (stop)
"""
import argparse
import hashlib
import hmac
import json
import os
import platform
import socket
import sys
import time
import urllib.error
import urllib.request


def compute_proof(device_id: str, secret: str, ts_ms: str) -> str:
    secret_hash_hex = hashlib.sha256(secret.encode("utf-8")).hexdigest()
    return hmac.new(
        secret_hash_hex.encode("utf-8"),
        f"{device_id}.{ts_ms}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def local_info() -> dict:
    return {
        "hostname": socket.gethostname(),
        "os": platform.system() + " " + platform.release(),
        "osVersion": platform.version(),
        "python": platform.python_version(),
        "cpuCount": os.cpu_count(),
        "machine": platform.machine(),
        "agent": "brahma-windows-companion/1.0 (stdlib)",
    }


def heartbeat(server: str, device_id: str, secret: str) -> tuple[int, str]:
    """Returns (exit_code, message)."""
    ts = str(int(time.time() * 1000))
    proof = compute_proof(device_id, secret, ts)
    body = json.dumps({"deviceId": device_id, "ts": ts, "proof": proof, "info": local_info()}).encode("utf-8")
    req = urllib.request.Request(
        server.rstrip("/") + "/api/brahma/servers/heartbeat",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = resp.read().decode("utf-8", "ignore")[:300]
            return 0, f"HTTP {resp.status} {payload}"
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            detail = e.read().decode("utf-8", "ignore")[:300]
        except Exception:
            pass
        if "revoked" in detail.lower():
            return 3, f"HTTP {e.code} device revoked — agent stopping permanently. {detail}"
        return 2, f"HTTP {e.code} auth/heartbeat rejected: {detail}"
    except Exception as e:  # network down, DNS, TLS, timeout...
        return 1, f"network error: {e}"


def load_config(args) -> tuple[str, str, str]:
    server, device_id, secret = args.server or "", args.device_id or "", os.environ.get("BRAHMA_DEVICE_SECRET", "")
    if args.config:
        with open(args.config, "r", encoding="utf-8") as f:
            cfg = json.load(f)
        server = server or cfg.get("server", "")
        device_id = device_id or cfg.get("deviceId", "")
        secret = secret or cfg.get("secret", "")
    return server, device_id, secret


def main() -> int:
    ap = argparse.ArgumentParser(description="ALO BRAHMA Windows heartbeat companion")
    ap.add_argument("--server", default="", help="Base URL of BRAHMA server, e.g. https://brahma.example (no trailing path)")
    ap.add_argument("--device-id", default="", help="Device id issued at pairing (dev-...)")
    ap.add_argument("--secret", default="", help="Pairing secret (prefer BRAHMA_DEVICE_SECRET env or --config)")
    ap.add_argument("--config", default="", help="JSON config {server, deviceId, secret} (restrict ACLs!)")
    ap.add_argument("--interval", type=int, default=60, help="Heartbeat interval seconds (default 60)")
    ap.add_argument("--once", action="store_true", help="Send one heartbeat and exit")
    args = ap.parse_args()

    server, device_id, secret = load_config(args)
    if not server or not device_id or not secret:
        print("ERROR: --server, --device-id and secret (env/config) are all required. Pair first in the BRAHMA dashboard (Ubuntu Servers -> Pair).", file=sys.stderr)
        return 2
    if not server.lower().startswith("https://") and "127.0.0.1" not in server and "localhost" not in server:
        print("WARNING: non-HTTPS server URL — heartbeat proof is HMAC-protected but use HTTPS in production.", file=sys.stderr)

    secret_arg = args.secret
    if secret_arg:
        server, device_id, secret = server, device_id, secret_arg

    while True:
        code, msg = heartbeat(server, device_id, secret)
        print(f"[{time.strftime('%H:%M:%S')}] heartbeat device={device_id} -> {msg}")
        if code == 3:
            print("Revoked by owner. Remove this agent + its secret from this PC.", file=sys.stderr)
            return 3
        if args.once:
            return code
        if code == 2:
            print("Auth rejected — check device-id/secret or re-pair. Retrying next interval.", file=sys.stderr)
        time.sleep(max(10, args.interval))


if __name__ == "__main__":
    raise SystemExit(main())

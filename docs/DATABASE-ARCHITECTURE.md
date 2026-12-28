# Database Architecture
Current: Phase-1 JSON files (memory, skills, audit JSONL) + unified v2 store (data/brahma-store.json: conversations, agentTasks, devices, serverReports, customerSessions, customerKb, backups, providerUsage, agentConfigs) with schema-version migrate() (v1→v2 idempotent, non-destructive) and atomic tmp+rename writes. Owner/customer separation: customer collections in same file but separate namespace & code path (customerChat.ts imports no owner stores); production should split perms/DB.
Scale-out (Server A): PostgreSQL per ubuntuEvo compose (docs in ubuntuEvoData) — pool, least-privilege role for app, separate backup. No destructive migration without approved backup (snapshot endpoint exists).
Secrets: never in DB/frontend; env/systemd-creds 0600 only.

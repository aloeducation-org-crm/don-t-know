/**
 * ALO BRAHMA — fail-closed durable JSON state.
 *
 * Used for security state (capability revocation/replay ledger, approvals).
 * Rules:
 *  - A missing file is created from `create()` (atomic, 0600).
 *  - An unreadable or schema-invalid file is NEVER replaced with defaults: the
 *    caller receives an error, the bytes stay on disk, and operations that need
 *    the state are refused until an operator recovers the file (see
 *    docs/PRODUCTION-DEPLOYMENT.md, "Security state recovery").
 *  - Every mutation is read-modify-write against the committed file (no stale
 *    in-memory copy) and is persisted atomically before the caller sees success.
 */
import fs from 'node:fs';
import { atomicWriteFileSync, readJsonFile } from './paths.ts';

export type DurableResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface DurableSpec<T> {
  /** Human label used in error messages. */
  label: string;
  /** Resolved lazily so environment overrides apply to the current process. */
  file: () => string;
  create: () => T;
  validate: (value: unknown) => value is T;
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export class DurableJsonStore<T> {
  constructor(private readonly spec: DurableSpec<T>) {}

  /** Committed state from disk. Creates the file on first use. Fails closed. */
  read(): DurableResult<T> {
    const file = this.spec.file();
    if (!fs.existsSync(file)) {
      const fresh = this.spec.create();
      try {
        atomicWriteFileSync(file, JSON.stringify(fresh, null, 2));
      } catch (e) {
        return { ok: false, error: `${this.spec.label} cannot be created: ${message(e)}` };
      }
      return { ok: true, value: fresh };
    }
    const r = readJsonFile<unknown>(file);
    if (!r.ok) return { ok: false, error: `${this.spec.label} unreadable (${r.error}); recovery required, file preserved` };
    if (!this.spec.validate(r.value)) return { ok: false, error: `${this.spec.label} failed schema validation; recovery required, file preserved` };
    return { ok: true, value: r.value };
  }

  /** Apply `fn` to the committed state and persist atomically. Nothing is persisted if `fn` throws. */
  mutate<R>(fn: (state: T) => R): { ok: true; result: R } | { ok: false; error: string } {
    const cur = this.read();
    if (!cur.ok) return cur;
    let result: R;
    try {
      result = fn(cur.value);
    } catch (e) {
      return { ok: false, error: message(e) };
    }
    try {
      atomicWriteFileSync(this.spec.file(), JSON.stringify(cur.value, null, 2));
    } catch (e) {
      return { ok: false, error: `${this.spec.label} not persisted: ${message(e)}` };
    }
    return { ok: true, result };
  }
}

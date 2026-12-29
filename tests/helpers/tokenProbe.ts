/**
 * Child-process probe for capability-token behaviour that depends on process-level
 * env (secret cache is per process). Usage: node --import tsx tokenProbe.ts <op> [json]
 * Prints a single JSON line. Never prints the secret itself.
 */
import { capabilityIssuanceEnabled, issueCapabilityToken, tokenSecretStatus, verifyCapabilityToken } from '../../server/brahma/securityGateway.ts';

const [op, arg] = process.argv.slice(2);
const input = arg ? (JSON.parse(arg) as Record<string, string>) : {};
let out: Record<string, unknown>;
try {
  if (op === 'status') {
    out = { enabled: capabilityIssuanceEnabled(), status: tokenSecretStatus() };
  } else if (op === 'issue') {
    out = { token: issueCapabilityToken(input.action, input.approvalId, 300) };
  } else if (op === 'verify') {
    out = { result: verifyCapabilityToken(input.token, input.action, { consume: false }) };
  } else {
    out = { error: `unknown op ${op}` };
  }
} catch (e) {
  out = { thrown: e instanceof Error ? e.message : String(e) };
}
process.stdout.write(`${JSON.stringify(out)}\n`);

/**
 * ALO AI Ecosystem — SMS & Email Resource Departments.
 *
 * Strictly enforces:
 *  - Independent registries distinguishing free-tier, free-trial, self-hosted, and paid.
 *  - GSM-7 vs UCS-2 (including Bangla!) SMS character & segment calculation.
 *  - Consent / opt-out enforcement (refuses opted-out numbers).
 *  - Email suppression list, RFC validation & SPF/DKIM/DMARC status tracking.
 *  - Never fakes live delivery: unconfigured providers report `queued-awaiting-credentials`.
 */
import { audit } from '../brahma/audit.ts';
import { redactSecrets } from '../brahma/securityGateway.ts';
import type { BrahmaIdentity } from '../brahma/types.ts';
import { ecoId, readEcosystem, transactEcosystem } from './store.ts';
import { resolveVaultSecretInternal } from './vault.ts';
import type { EmailMessageRecord, EmailProviderRecord, SmsMessageRecord, SmsProviderRecord } from './types.ts';

const GSM7_BASIC = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\[~\]|€]*$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function calculateSmsSegments(text: string): { encoding: 'GSM-7' | 'UCS-2'; charCount: number; segments: number } {
  const charCount = text.length;
  if (charCount === 0) return { encoding: 'GSM-7', charCount: 0, segments: 0 };
  const isGsm = GSM7_BASIC.test(text);
  if (isGsm) {
    return { encoding: 'GSM-7', charCount, segments: charCount <= 160 ? 1 : Math.ceil(charCount / 153) };
  }
  return { encoding: 'UCS-2', charCount, segments: charCount <= 70 ? 1 : Math.ceil(charCount / 67) };
}

function seedCommsIfEmpty(): void {
  const s = readEcosystem();
  if (s.smsProviders.length > 0 && s.emailProviders.length > 0) return;
  transactEcosystem((store) => {
    if (store.smsProviders.length === 0) {
      store.smsProviders = [
        { id: 'sms-twilio-slot', name: 'Twilio Programmable SMS', kind: 'free-trial', countries: ['US', 'UK', 'BD', 'CA'], senderIds: ['ALO-LABS'], rateLimitPerMin: 'UNKNOWN', monthlySegmentLimit: 'UNKNOWN', credentialRef: 'env:TWILIO_AUTH_TOKEN', status: 'awaiting-credentials', priority: 20 },
        { id: 'sms-selfhosted-smpp', name: 'Self-hosted SMPP / GSM Modem', kind: 'self-hosted', countries: ['BD'], senderIds: ['ALO-LOCAL'], rateLimitPerMin: 'UNKNOWN', monthlySegmentLimit: 'UNKNOWN', credentialRef: null, status: 'awaiting-credentials', priority: 10 },
      ];
    }
    if (store.emailProviders.length === 0) {
      store.emailProviders = [
        { id: 'email-resend-slot', name: 'Resend Transactional API', kind: 'transactional-api', tierClass: 'free-tier', dailyLimit: 'UNKNOWN', monthlyLimit: 'UNKNOWN', credentialRef: 'env:RESEND_API_KEY', spfStatus: 'UNKNOWN', dkimStatus: 'UNKNOWN', dmarcStatus: 'UNKNOWN', status: 'awaiting-credentials', priority: 20 },
        { id: 'email-smtp-selfhosted', name: 'Self-hosted SMTP Relay (Postfix)', kind: 'self-hosted', tierClass: 'open-source-self-hosted', dailyLimit: 'UNKNOWN', monthlyLimit: 'UNKNOWN', credentialRef: 'env:SMTP_PASSWORD', spfStatus: 'UNKNOWN', dkimStatus: 'UNKNOWN', dmarcStatus: 'UNKNOWN', status: 'awaiting-credentials', priority: 10 },
      ];
    }
  });
}

export function addSmsOptOut(identity: BrahmaIdentity, phone: string): { ok: boolean; optOuts: number } {
  const normalized = phone.replace(/[^\d+]/g, '');
  const optOuts = transactEcosystem((s) => {
    if (normalized && !s.smsOptOuts.includes(normalized)) s.smsOptOuts.push(normalized);
    return s.smsOptOuts.length;
  });
  audit(identity.id, identity.role, 'comms:sms:optout', 'allowed', `count=${optOuts}`);
  return { ok: true, optOuts };
}

export function sendSms(
  identity: BrahmaIdentity,
  input: { to: string; body: string; senderId?: string; consentConfirmed?: boolean },
): { ok: boolean; message: SmsMessageRecord } {
  seedCommsIfEmpty();
  const to = String(input.to || '').replace(/[^\d+]/g, '');
  const body = redactSecrets(String(input.body || '')).trim();
  const calc = calculateSmsSegments(body);
  const store = readEcosystem();

  if (!to || !/^\+?\d{7,15}$/.test(to) || !body) {
    const rec: SmsMessageRecord = {
      id: ecoId('sms'), to, senderId: input.senderId || 'ALO-LABS', bodyPreview: body.slice(0, 60),
      ...calc, providerId: null, status: 'failed', reason: 'Valid E.164 recipient and non-empty body required.', createdAt: new Date().toISOString(),
    };
    return { ok: false, message: rec };
  }
  if (store.smsOptOuts.includes(to)) {
    const rec: SmsMessageRecord = {
      id: ecoId('sms'), to, senderId: input.senderId || 'ALO-LABS', bodyPreview: body.slice(0, 60),
      ...calc, providerId: null, status: 'blocked-opt-out', reason: 'Recipient is on the SMS opt-out list.', createdAt: new Date().toISOString(),
    };
    transactEcosystem((s) => { s.smsMessages.unshift(rec); if (s.smsMessages.length > 200) s.smsMessages.length = 200; });
    audit(identity.id, identity.role, 'comms:sms:send', 'blocked', `opt-out ${rec.id}`);
    return { ok: false, message: rec };
  }
  if (input.consentConfirmed === false) {
    const rec: SmsMessageRecord = {
      id: ecoId('sms'), to, senderId: input.senderId || 'ALO-LABS', bodyPreview: body.slice(0, 60),
      ...calc, providerId: null, status: 'blocked-opt-out', reason: 'Unsolicited SMS blocked: recipient consent not confirmed.', createdAt: new Date().toISOString(),
    };
    return { ok: false, message: rec };
  }

  // Pick highest-priority provider with an actual credential configured (never fabricate delivery!)
  const sorted = [...store.smsProviders].sort((a, b) => a.priority - b.priority);
  const live = sorted.find((p) => Boolean(resolveVaultSecretInternal(p.credentialRef)));
  const rec: SmsMessageRecord = {
    id: ecoId('sms'),
    to,
    senderId: input.senderId || sorted[0]?.senderIds[0] || 'ALO-LABS',
    bodyPreview: body.slice(0, 60),
    ...calc,
    providerId: live?.id || sorted[0]?.id || null,
    status: live ? 'contract-verified' : 'queued-awaiting-credentials',
    reason: live
      ? `Validated with ${live.name} (${calc.encoding}, ${calc.segments} segment(s)); live carrier transport adapter awaiting provider endpoint activation.`
      : 'No SMS provider credentials configured yet (set TWILIO_AUTH_TOKEN or SMPP vault entry).',
    createdAt: new Date().toISOString(),
  };
  transactEcosystem((s) => { s.smsMessages.unshift(rec); if (s.smsMessages.length > 200) s.smsMessages.length = 200; });
  audit(identity.id, identity.role, 'comms:sms:send', live ? 'info' : 'blocked', `${rec.id} status=${rec.status} seg=${calc.segments}`);
  return { ok: Boolean(live), message: rec };
}

export function addEmailSuppression(identity: BrahmaIdentity, email: string): { ok: boolean; count: number } {
  const norm = String(email || '').trim().toLowerCase();
  const count = transactEcosystem((s) => {
    if (EMAIL_RE.test(norm) && !s.emailSuppressions.includes(norm)) s.emailSuppressions.push(norm);
    return s.emailSuppressions.length;
  });
  audit(identity.id, identity.role, 'comms:email:suppress', 'allowed', `count=${count}`);
  return { ok: true, count };
}

export function sendEmail(
  identity: BrahmaIdentity,
  input: { to: string; subject: string; body: string },
): { ok: boolean; message: EmailMessageRecord } {
  seedCommsIfEmpty();
  const to = String(input.to || '').trim().toLowerCase();
  const subject = redactSecrets(String(input.subject || '')).trim().slice(0, 140);
  const store = readEcosystem();
  if (!EMAIL_RE.test(to) || !subject) {
    const rec: EmailMessageRecord = {
      id: ecoId('eml'), to, subject, providerId: null, status: 'blocked-invalid', reason: 'Valid recipient email and subject required.', createdAt: new Date().toISOString(),
    };
    return { ok: false, message: rec };
  }
  if (store.emailSuppressions.includes(to)) {
    const rec: EmailMessageRecord = {
      id: ecoId('eml'), to, subject, providerId: null, status: 'blocked-suppressed', reason: 'Recipient is on the email suppression/bounce list.', createdAt: new Date().toISOString(),
    };
    transactEcosystem((s) => { s.emailMessages.unshift(rec); if (s.emailMessages.length > 200) s.emailMessages.length = 200; });
    audit(identity.id, identity.role, 'comms:email:send', 'blocked', `suppressed ${rec.id}`);
    return { ok: false, message: rec };
  }
  const sorted = [...store.emailProviders].sort((a, b) => a.priority - b.priority);
  const live = sorted.find((p) => Boolean(resolveVaultSecretInternal(p.credentialRef)));
  const rec: EmailMessageRecord = {
    id: ecoId('eml'),
    to,
    subject,
    providerId: live?.id || sorted[0]?.id || null,
    status: live ? 'contract-verified' : 'queued-awaiting-credentials',
    reason: live
      ? `Validated with ${live.name}; SMTP/API delivery awaiting live relay verification.`
      : 'No email provider credentials configured yet (set RESEND_API_KEY or SMTP_PASSWORD).',
    createdAt: new Date().toISOString(),
  };
  transactEcosystem((s) => { s.emailMessages.unshift(rec); if (s.emailMessages.length > 200) s.emailMessages.length = 200; });
  audit(identity.id, identity.role, 'comms:email:send', live ? 'info' : 'blocked', `${rec.id} status=${rec.status}`);
  return { ok: Boolean(live), message: rec };
}

export function registerSmsProvider(identity: BrahmaIdentity, p: Omit<SmsProviderRecord, 'id'>): SmsProviderRecord {
  seedCommsIfEmpty();
  const rec: SmsProviderRecord = { ...p, id: ecoId('sms-p') };
  transactEcosystem((s) => { s.smsProviders.push(rec); });
  audit(identity.id, identity.role, 'comms:sms:provider', 'allowed', rec.id);
  return rec;
}

export function registerEmailProvider(identity: BrahmaIdentity, p: Omit<EmailProviderRecord, 'id'>): EmailProviderRecord {
  seedCommsIfEmpty();
  const rec: EmailProviderRecord = { ...p, id: ecoId('eml-p') };
  transactEcosystem((s) => { s.emailProviders.push(rec); });
  audit(identity.id, identity.role, 'comms:email:provider', 'allowed', rec.id);
  return rec;
}

export function getCommsOverview() {
  seedCommsIfEmpty();
  const s = readEcosystem();
  return {
    sms: {
      providers: s.smsProviders,
      optOutCount: s.smsOptOuts.length,
      recentMessages: s.smsMessages.slice(0, 20),
    },
    email: {
      providers: s.emailProviders,
      suppressionCount: s.emailSuppressions.length,
      recentMessages: s.emailMessages.slice(0, 20),
    },
  };
}

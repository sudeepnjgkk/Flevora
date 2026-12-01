import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config';

export type ReportTargetType = 'post' | 'reel' | 'comment' | 'story' | 'user';
export type ReportReasonKey = 'spam' | 'harassment' | 'impersonation' | 'scam' | 'hate' | 'ip_concern' | 'dangerous' | 'other';

export const REPORT_REASONS: { key: ReportReasonKey; label: string }[] = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment or Bullying' },
  { key: 'impersonation', label: 'Impersonation' },
  { key: 'scam', label: 'Scam or Fraud' },
  { key: 'hate', label: 'Hate or Abusive Behavior' },
  { key: 'ip_concern', label: 'Intellectual Property Concern' },
  { key: 'dangerous', label: 'Dangerous or Prohibited Content' },
  { key: 'other', label: 'Other' },
];

let cachedBase: string | null = null;
async function getBackendBase(): Promise<string> {
  if (cachedBase) return cachedBase;
  try {
    const snap = await getDoc(doc(db, 'app_config', 'live_config'));
    const tok = snap.data()?.tokenEndpoint;
    if (typeof tok === 'string' && tok.includes('/api/')) {
      cachedBase = tok.split('/api/')[0];
      return cachedBase;
    }
  } catch {}
  return 'https://flevora-backend.vercel.app';
}

async function authedFetch(path: string, options: RequestInit = {}) {
  const u = auth.currentUser;
  if (!u) throw new Error('Please sign in first.');
  const token = await u.getIdToken();
  const base = await getBackendBase();
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Request failed (${res.status})`);
  return json;
}

export async function submitServerReport(params: {
  targetType: ReportTargetType;
  targetId: string;
  targetOwnerUid?: string;
  reason: ReportReasonKey;
  description?: string;
}) {
  return authedFetch('/api/moderation', {
    method: 'POST',
    body: JSON.stringify({ action: 'submitReport', ...params }),
  });
}

export async function fetchAccountStatus() {
  return authedFetch('/api/moderation?view=accountStatus', { method: 'GET' });
}

export async function fetchMyReports() {
  return authedFetch('/api/moderation?view=myReports', { method: 'GET' });
}

export async function submitModerationAppeal(moderationActionId: string, explanation: string) {
  return authedFetch('/api/moderation', {
    method: 'POST',
    body: JSON.stringify({ action: 'submitAppeal', moderationActionId, explanation }),
  });
}

export async function respondAppealInfo(appealId: string, replyText: string) {
  return authedFetch('/api/moderation', {
    method: 'POST',
    body: JSON.stringify({ action: 'respondAppealInfo', appealId, replyText }),
  });
}

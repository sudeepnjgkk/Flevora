import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import type { MediaSlide } from './postCreationSystem';

export type ScheduledStatus = 'draft' | 'scheduled' | 'processing' | 'published' | 'failed' | 'cancelled';

export interface ScheduledContentItem {
  id: string;
  scheduleId: string;
  ownerUid: string;
  contentType: 'post' | 'reel';
  caption: string;
  slides: MediaSlide[];
  mediaUrls: string[];
  thumbnailUrl: string;
  aspectRatio: string;
  location: string;
  taggedUids: string[];
  collaboratorUids: string[];
  audience: 'everyone' | 'followers' | 'closeFriends';
  hideLikeCount: boolean;
  hideViewCount: boolean;
  commentsDisabled: boolean;
  allowReshare: boolean;
  scheduledAt: string;
  scheduledAtMs: number;
  timezone: string;
  status: ScheduledStatus;
  createdAtMs: number;
  updatedAtMs: number;
  publishedAtMs?: number;
  publishedContentId?: string;
  attemptCount?: number;
  failureCode?: string;
  safeFailureMessage?: string;
  lastStatusUpdate?: string;
}

let cachedBackendBase: string | null = null;
async function getBackendBaseUrl(): Promise<string> {
  if (cachedBackendBase) return cachedBackendBase;
  try {
    const snap = await getDoc(doc(db, 'app_config', 'live_config'));
    const tok = snap.data()?.tokenEndpoint;
    if (typeof tok === 'string' && tok.includes('/api/')) {
      cachedBackendBase = tok.split('/api/')[0];
      return cachedBackendBase;
    }
  } catch {}
  return 'https://flevora-backend.vercel.app';
}

async function authedFetch(path: string, options: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  const token = await user.getIdToken();
  const base = await getBackendBaseUrl();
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

export function getDeviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function formatScheduledLocal(ms: number, tz?: string): string {
  try {
    return new Date(ms).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: tz || getDeviceTimezone(),
    });
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export async function fetchMyScheduledContent(status = 'all'): Promise<ScheduledContentItem[]> {
  const q = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
  const data = await authedFetch(`/api/scheduled-content${q}`, { method: 'GET' });
  return Array.isArray(data?.items) ? data.items : [];
}

export async function createScheduledContent(payload: {
  contentType: 'post' | 'reel';
  caption: string;
  slides: MediaSlide[];
  aspectRatio: string;
  location: string;
  taggedUids: string[];
  collaboratorUids: string[];
  audience: 'everyone' | 'followers' | 'closeFriends';
  hideLikeCount: boolean;
  hideViewCount: boolean;
  commentsDisabled: boolean;
  allowReshare: boolean;
  remixOf?: { postId: string; username: string } | null;
  draftId?: string;
  scheduledAtMs: number;
  timezone: string;
  idempotencyKey: string;
}) {
  return authedFetch('/api/scheduled-content', {
    method: 'POST',
    body: JSON.stringify({ action: 'create', ...payload }),
  });
}

export async function updateScheduledContent(
  scheduleId: string,
  patch: Partial<{
    caption: string;
    location: string;
    audience: 'everyone' | 'followers' | 'closeFriends';
    hideLikeCount: boolean;
    hideViewCount: boolean;
    commentsDisabled: boolean;
    allowReshare: boolean;
    scheduledAtMs: number;
    timezone: string;
  }>
) {
  return authedFetch('/api/scheduled-content', {
    method: 'POST',
    body: JSON.stringify({ action: 'update', scheduleId, ...patch }),
  });
}

export async function rescheduleContent(scheduleId: string, scheduledAtMs: number, timezone: string) {
  return authedFetch('/api/scheduled-content', {
    method: 'POST',
    body: JSON.stringify({ action: 'reschedule', scheduleId, scheduledAtMs, timezone }),
  });
}

export async function cancelScheduledContent(scheduleId: string) {
  return authedFetch('/api/scheduled-content', {
    method: 'POST',
    body: JSON.stringify({ action: 'cancel', scheduleId }),
  });
}

export async function retryScheduledContent(scheduleId: string) {
  return authedFetch('/api/scheduled-content', {
    method: 'POST',
    body: JSON.stringify({ action: 'retry', scheduleId }),
  });
}

export async function triggerDueScheduledPublish() {
  return authedFetch('/api/scheduled-publisher', { method: 'POST', body: '{}' }).catch(() => null);
}

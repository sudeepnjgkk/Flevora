import {
  addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp,
  setDoc, updateDoc, where,
} from 'firebase/firestore';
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
  audioTrack?: any;
  audioTitle?: string;
  muteOriginalAudio?: boolean;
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
  try {
    const q = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    const data = await authedFetch(`/api/scheduled-content${q}`, { method: 'GET' });
    if (Array.isArray(data?.items)) return data.items;
  } catch {}

  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const snap = await getDocs(query(collection(db, 'scheduled_content'), where('ownerUid', '==', uid)));
  let items: ScheduledContentItem[] = snap.docs.map((d) => {
    const raw = d.data() as any;
    return {
      ...raw,
      id: d.id,
      scheduleId: raw.scheduleId || d.id,
    };
  });
  if (status && status !== 'all') {
    items = items.filter((i) => i.status === status);
  }
  return items.sort((a, b) => (a.scheduledAtMs || 0) - (b.scheduledAtMs || 0));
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
  audioTrack?: any;
  audioTitle?: string;
  muteOriginalAudio?: boolean;
}) {
  try {
    return await authedFetch('/api/scheduled-content', {
      method: 'POST',
      body: JSON.stringify({ action: 'create', ...payload }),
    });
  } catch {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Please sign in first.');
    const scheduleId = payload.idempotencyKey || `sched_${uid}_${Date.now()}`;
    const mediaUrls = (payload.slides || []).map((s) => s.uploadedUrl || s.uri).filter(Boolean);
    const thumbnailUrl = payload.slides?.[0]?.coverUri || mediaUrls[0] || '';
    const now = Date.now();
    const record: ScheduledContentItem = {
      id: scheduleId,
      scheduleId,
      ownerUid: uid,
      contentType: payload.contentType,
      caption: payload.caption || '',
      slides: payload.slides || [],
      mediaUrls,
      thumbnailUrl,
      aspectRatio: payload.aspectRatio || '1:1',
      location: payload.location || '',
      taggedUids: payload.taggedUids || [],
      collaboratorUids: payload.collaboratorUids || [],
      audience: payload.audience || 'everyone',
      hideLikeCount: Boolean(payload.hideLikeCount),
      hideViewCount: Boolean(payload.hideViewCount),
      commentsDisabled: Boolean(payload.commentsDisabled),
      allowReshare: payload.allowReshare !== false,
      scheduledAt: new Date(payload.scheduledAtMs).toISOString(),
      scheduledAtMs: payload.scheduledAtMs,
      timezone: payload.timezone || getDeviceTimezone(),
      status: 'scheduled',
      createdAtMs: now,
      updatedAtMs: now,
      ...(payload.audioTrack ? { audioTrack: payload.audioTrack } : {}),
      ...(payload.audioTitle ? { audioTitle: payload.audioTitle } : {}),
      ...(typeof payload.muteOriginalAudio === 'boolean' ? { muteOriginalAudio: payload.muteOriginalAudio } : {}),
    };
    await setDoc(doc(db, 'scheduled_content', scheduleId), record);
    return { ok: true, item: record };
  }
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
  try {
    return await authedFetch('/api/scheduled-content', {
      method: 'POST',
      body: JSON.stringify({ action: 'update', scheduleId, ...patch }),
    });
  } catch {
    await updateDoc(doc(db, 'scheduled_content', scheduleId), {
      ...patch,
      updatedAtMs: Date.now(),
    });
    return { ok: true };
  }
}

export async function rescheduleContent(scheduleId: string, scheduledAtMs: number, timezone: string) {
  try {
    return await authedFetch('/api/scheduled-content', {
      method: 'POST',
      body: JSON.stringify({ action: 'reschedule', scheduleId, scheduledAtMs, timezone }),
    });
  } catch {
    await updateDoc(doc(db, 'scheduled_content', scheduleId), {
      scheduledAtMs,
      scheduledAt: new Date(scheduledAtMs).toISOString(),
      timezone,
      status: 'scheduled',
      updatedAtMs: Date.now(),
    });
    return { ok: true };
  }
}

export async function cancelScheduledContent(scheduleId: string) {
  try {
    return await authedFetch('/api/scheduled-content', {
      method: 'POST',
      body: JSON.stringify({ action: 'cancel', scheduleId }),
    });
  } catch {
    await updateDoc(doc(db, 'scheduled_content', scheduleId), {
      status: 'cancelled',
      updatedAtMs: Date.now(),
    });
    return { ok: true };
  }
}

export async function retryScheduledContent(scheduleId: string) {
  try {
    return await authedFetch('/api/scheduled-content', {
      method: 'POST',
      body: JSON.stringify({ action: 'retry', scheduleId }),
    });
  } catch {
    await updateDoc(doc(db, 'scheduled_content', scheduleId), {
      status: 'scheduled',
      updatedAtMs: Date.now(),
    });
    return { ok: true };
  }
}

export async function triggerDueScheduledPublish() {
  authedFetch('/api/scheduled-publisher', { method: 'POST', body: '{}' }).catch(() => null);
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  try {
    const snap = await getDocs(query(collection(db, 'scheduled_content'), where('ownerUid', '==', uid)));
    const now = Date.now();
    const due = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((i) => i.status === 'scheduled' && Number(i.scheduledAtMs || 0) <= now);
    if (!due.length) return { published: 0 };

    const uSnap = await getDoc(doc(db, 'users', uid));
    const uData = uSnap.data() || {};
    let published = 0;

    for (const item of due) {
      const urls = Array.isArray(item.mediaUrls) && item.mediaUrls.length
        ? item.mediaUrls
        : (item.slides || []).map((s: any) => s.uploadedUrl || s.uri).filter(Boolean);
      const isReel = item.contentType === 'reel';
      const postRef = await addDoc(collection(db, 'posts'), {
        uid,
        username: uData.username || 'user',
        avatar: uData.avatar || uData.photoUrl || '',
        caption: item.caption || '',
        mediaType: isReel ? 'video' : 'image',
        mediaUrl: urls[0] || item.thumbnailUrl || '',
        media: urls,
        thumbnailUrl: item.thumbnailUrl || '',
        aspectRatio: item.aspectRatio || '1:1',
        location: item.location || '',
        taggedUids: item.taggedUids || [],
        collaborators: item.collaboratorUids || [],
        audience: item.audience || 'everyone',
        hideLikeCount: Boolean(item.hideLikeCount),
        hideViewCount: Boolean(item.hideViewCount),
        commentsDisabled: Boolean(item.commentsDisabled),
        allowReshare: item.allowReshare !== false,
        likes: [],
        reposts: [],
        commentsCount: 0,
        views: 0,
        createdAt: serverTimestamp(),
        ...(item.audioTrack ? { audioTrack: item.audioTrack } : {}),
        ...(item.audioTitle ? { audioTitle: item.audioTitle } : {}),
        ...(typeof item.muteOriginalAudio === 'boolean' ? { muteOriginalAudio: item.muteOriginalAudio } : {}),
      });
      await updateDoc(doc(db, 'scheduled_content', item.id), {
        status: 'published',
        publishedAtMs: Date.now(),
        publishedContentId: postRef.id,
        updatedAtMs: Date.now(),
      });
      await addDoc(collection(db, 'notifications'), {
        toUid: uid,
        fromUid: uid,
        fromUsername: uData.username || 'Flevora',
        type: 'scheduled_published',
        postId: postRef.id,
        message: `Your scheduled ${isReel ? 'Reel' : 'Post'} is now live!`,
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
      published += 1;
    }
    return { published };
  } catch {
    return null;
  }
}

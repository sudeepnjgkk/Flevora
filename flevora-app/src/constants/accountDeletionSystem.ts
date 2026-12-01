import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import { unregisterDevicePushToken } from './push';

export interface DeletionJobStatus {
  requestId: string;
  status:
    | 'confirmed'
    | 'processing_firestore'
    | 'processing_relationships'
    | 'processing_media'
    | 'processing_auth'
    | 'completed'
    | 'canceled'
    | 'failed';
  requestedAtMs: number;
  completedAtMs: number;
  deletedPosts: number;
  deletedStories: number;
  deletedMedia: number;
  pendingMediaCount: number;
  failedMediaCount: number;
  relationshipsCleaned: boolean;
  lastErrorSafe: string;
}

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

async function authedRequest(path: string, options: RequestInit = {}) {
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in.');
  const token = await u.getIdToken(true);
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
  if (!res.ok) {
    const err: any = new Error(json?.error || `Request failed (${res.status})`);
    err.code = json?.code || '';
    throw err;
  }
  return json;
}

export async function fetchDeletionStatus(): Promise<DeletionJobStatus | null> {
  const data = await authedRequest('/api/account-deletion', { method: 'GET' });
  return data?.job || null;
}

export async function requestAccountDeletion(confirmPhrase: string): Promise<{ requestId: string; status: string }> {
  return authedRequest('/api/account-deletion', {
    method: 'POST',
    body: JSON.stringify({ action: 'request', consentAccepted: true, confirmPhrase }),
  });
}

export async function stepAccountDeletion(): Promise<{ status: string; more?: boolean }> {
  return authedRequest('/api/account-deletion-worker', {
    method: 'POST',
    body: '{}',
  });
}

export async function cleanupLocalAccountData(uid: string): Promise<void> {
  if (!uid) return;
  await unregisterDevicePushToken(uid).catch(() => {});
  const keys = [
    `flevora_post_drafts_${uid}`,
    `flevora_reel_drafts_${uid}`,
    `flevora_searches_${uid}`,
  ];
  await Promise.all(keys.map((k) => AsyncStorage.removeItem(k).catch(() => {})));
}

import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config';

export type ExportStatus = 'requested' | 'collecting' | 'ready' | 'failed' | 'expired' | 'canceled';

export interface DataExportJob {
  exportId: string;
  status: ExportStatus;
  stage: string;
  categories: string[];
  counts: Record<string, number>;
  createdAtMs: number;
  readyAtMs: number;
  expiresAtMs: number;
  errorSafe: string;
}

export const EXPORT_CATEGORIES = [
  { key: 'account', label: 'Account & Profile' },
  { key: 'posts', label: 'Posts' },
  { key: 'reels', label: 'Reels' },
  { key: 'stories', label: 'Stories' },
  { key: 'scheduled', label: 'Scheduled Posts & Reels' },
  { key: 'interactions', label: 'Likes, Comments & Saves' },
  { key: 'relationships', label: 'Followers, Following & Close Friends' },
  { key: 'messages', label: 'Authored DMs & Conversations' },
  { key: 'activity', label: 'Notifications, Live & Call History' },
  { key: 'media', label: 'Cloudinary Media Manifest' },
] as const;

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

export async function fetchDataExports(): Promise<DataExportJob[]> {
  const data = await authedFetch('/api/data-export', { method: 'GET' });
  return Array.isArray(data?.exports) ? data.exports : [];
}

export async function requestDataExport(categories: string[]) {
  return authedFetch('/api/data-export', {
    method: 'POST',
    body: JSON.stringify({ action: 'request', categories }),
  });
}

export async function retryDataExport(exportId: string) {
  return authedFetch('/api/data-export', {
    method: 'POST',
    body: JSON.stringify({ action: 'retry', exportId }),
  });
}

export async function cancelDataExport(exportId: string) {
  return authedFetch('/api/data-export', {
    method: 'POST',
    body: JSON.stringify({ action: 'cancel', exportId }),
  });
}

export async function getSecureExportDownloadUrl(exportId: string): Promise<{ url: string; expiresAtMs: number }> {
  return authedFetch('/api/data-export', {
    method: 'POST',
    body: JSON.stringify({ action: 'download_link', exportId }),
  });
}

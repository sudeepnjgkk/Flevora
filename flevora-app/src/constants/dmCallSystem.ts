import { auth, db } from '../config';
import { doc, getDoc } from 'firebase/firestore';

export type DmCallType = 'voice' | 'video';
export type DmCallStatus =
  | 'ringing'
  | 'accepted'
  | 'connected'
  | 'declined'
  | 'canceled'
  | 'missed'
  | 'ended';

async function getCallBaseUrl(): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'live_config'));
    const tok = snap.data()?.tokenEndpoint;
    if (typeof tok === 'string' && tok.includes('/api/')) {
      return tok.split('/api/')[0];
    }
  } catch {}
  return '';
}

async function callBackend(path: string, body: Record<string, any>) {
  const user = auth.currentUser;
  if (!user) return { ok: false, error: 'Please sign in first.' };
  const base = await getCallBaseUrl();
  if (!base) return { ok: false, error: 'Call backend URL is not configured in app_config/live_config.' };
  try {
    const idToken = await user.getIdToken();
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return res.ok && json?.ok
      ? { ok: true, ...json }
      : { ok: false, busy: Boolean(json?.busy), error: json?.error || `HTTP ${res.status}` };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Network error.' };
  }
}

export const startDmCall = (targetUid: string, callType: DmCallType) =>
  callBackend('/api/dm-call', { action: 'start', targetUid, callType });

export const respondDmCall = (
  action: 'accept' | 'connected' | 'decline' | 'cancel' | 'timeout' | 'end',
  callId: string
) => callBackend('/api/dm-call', { action, callId });

export const requestDmCallToken = (callId: string) =>
  callBackend('/api/dm-call-token', { callId });

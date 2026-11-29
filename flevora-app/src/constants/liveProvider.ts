import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config';

export type StreamQuality = 'auto' | '720p' | '480p' | '360p';

export interface LiveProviderConfig {
  provider: 'livekit';
  wsUrl: string;
  tokenEndpoint: string;
  recordingSupported: boolean;
  maxGuests: number;
}

export interface LiveTokenResult {
  ok: boolean;
  token?: string;
  wsUrl?: string;
  roomName?: string;
  blockerReason?: string;
}

export const STREAM_QUALITY_OPTIONS: { key: StreamQuality; label: string; sub: string }[] = [
  { key: 'auto', label: 'Auto (Adaptive)', sub: 'Adjusts to your network speed' },
  { key: '720p', label: 'HD 720p', sub: 'Requires strong Wi-Fi / 5G' },
  { key: '480p', label: 'SD 480p', sub: 'Balanced quality & data' },
  { key: '360p', label: 'Data Saver 360p', sub: 'Best for weak mobile networks' },
];

export async function getLiveProviderConfig(): Promise<LiveProviderConfig> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'live_config'));
    if (snap.exists()) {
      const d = snap.data() || {};
      return {
        provider: 'livekit',
        wsUrl: typeof d.wsUrl === 'string' ? d.wsUrl.trim() : '',
        tokenEndpoint: typeof d.tokenEndpoint === 'string' ? d.tokenEndpoint.trim() : '',
        recordingSupported: Boolean(d.recordingSupported),
        maxGuests: typeof d.maxGuests === 'number' ? Math.min(3, Math.max(1, d.maxGuests)) : 3,
      };
    }
  } catch {}
  return {
    provider: 'livekit',
    wsUrl: '',
    tokenEndpoint: '',
    recordingSupported: false,
    maxGuests: 3,
  };
}

/**
 * Fetches a short-lived LiveKit participant token from a trusted backend endpoint.
 * NEVER generates or signs tokens on the client with API secrets.
 */
export async function requestLiveStreamToken(params: {
  liveId: string;
  role: 'host' | 'guest' | 'viewer';
}): Promise<LiveTokenResult> {
  const cfg = await getLiveProviderConfig();
  if (!cfg.tokenEndpoint || !cfg.wsUrl) {
    return {
      ok: false,
      blockerReason:
        'Remote WebRTC broadcast requires a trusted token server (e.g. Cloudflare Worker / Vercel or Firebase Blaze Cloud Function) and LiveKit native SDK. Spark Free Plan is active, so no secret keys are stored in the app.',
    };
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return { ok: false, blockerReason: 'Authentication required to join Live.' };
  }
  try {
    const idToken = await currentUser.getIdToken();
    const res = await fetch(cfg.tokenEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        liveId: params.liveId,
        role: params.role,
      }),
    });
    if (!res.ok) {
      return { ok: false, blockerReason: `Token server returned HTTP ${res.status}.` };
    }
    const json = await res.json();
    if (!json?.token) {
      return { ok: false, blockerReason: 'Token server did not return a valid token.' };
    }
    return {
      ok: true,
      token: json.token,
      wsUrl: json.wsUrl || cfg.wsUrl,
      roomName: json.roomName || `flevora_live_${params.liveId}`,
    };
  } catch (e: any) {
    return { ok: false, blockerReason: e?.message || 'Could not reach Live token server.' };
  }
}

export async function checkNetworkReachability(): Promise<{ online: boolean; label: string }> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const start = Date.now();
    const res = await fetch('https://clients3.google.com/generate_204', {
      method: 'HEAD',
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const ms = Date.now() - start;
    if (!res.ok && res.status !== 204) return { online: false, label: 'Limited connection' };
    if (ms < 350) return { online: true, label: `Good (${ms}ms)` };
    if (ms < 900) return { online: true, label: `Fair (${ms}ms)` };
    return { online: true, label: `Weak (${ms}ms)` };
  } catch {
    return { online: false, label: 'Offline / Unreachable' };
  }
}

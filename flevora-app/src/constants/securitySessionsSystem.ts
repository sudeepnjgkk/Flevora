import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import { getOrCreateDeviceId } from './push';

const SESSION_ID_KEY = 'flevora_security_session_id';

export interface SecuritySessionItem {
  sessionId: string;
  deviceName: string;
  operatingSystem: string;
  operatingSystemVersion: string;
  appVersion: string;
  status: 'active' | 'revoked' | 'expired';
  createdAtMs: number;
  lastActiveAtMs: number;
  twoFactorVerified: boolean;
  isCurrentDevice: boolean;
}

export interface TwoFactorStatus {
  enabled: boolean;
  email: string;
  recoveryCodesRemaining: number;
  emailProviderConfigured: boolean;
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

export async function getOrCreateSessionId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const created = `sess_${Platform.OS}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem(SESSION_ID_KEY, created);
    return created;
  } catch {
    return `sess_${Platform.OS}_${Date.now()}`;
  }
}

export async function clearLocalSessionId(): Promise<void> {
  await AsyncStorage.removeItem(SESSION_ID_KEY).catch(() => {});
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
  if (!res.ok) {
    const err: any = new Error(json?.error || `Request failed (${res.status})`);
    err.code = json?.code || '';
    throw err;
  }
  return json;
}

export async function registerCurrentSession(): Promise<{ sessionId: string; twoFactorRequired: boolean } | null> {
  try {
    if (!auth.currentUser) return null;
    const [sessionId, deviceId] = await Promise.all([getOrCreateSessionId(), getOrCreateDeviceId()]);
    const res = await authedFetch('/api/security-sessions', {
      method: 'POST',
      body: JSON.stringify({
        action: 'registerSession',
        sessionId,
        deviceId,
        deviceName: Device.modelName || Device.deviceName || `${Platform.OS} Device`,
        operatingSystem: Platform.OS,
        operatingSystemVersion: String(Platform.Version || ''),
        appVersion: Constants.expoConfig?.version || '1.0.0',
        deviceType: Device.deviceType === Device.DeviceType.TABLET ? 'tablet' : 'phone',
      }),
    });
    return { sessionId, twoFactorRequired: Boolean(res?.twoFactorRequired) };
  } catch {
    return null;
  }
}

export async function fetchSecurityOverview(): Promise<{
  sessions: SecuritySessionItem[];
  twoFactor: TwoFactorStatus;
}> {
  const sessionId = await getOrCreateSessionId();
  const data = await authedFetch(`/api/security-sessions?sessionId=${encodeURIComponent(sessionId)}`, { method: 'GET' });
  return {
    sessions: Array.isArray(data?.sessions) ? data.sessions : [],
    twoFactor: data?.twoFactor || { enabled: false, email: '', recoveryCodesRemaining: 0, emailProviderConfigured: false },
  };
}

export async function logoutTargetSession(targetSessionId: string) {
  return authedFetch('/api/security-sessions', {
    method: 'POST',
    body: JSON.stringify({ action: 'logoutSession', targetSessionId }),
  });
}

export async function logoutAllOtherSessions() {
  const currentSessionId = await getOrCreateSessionId();
  return authedFetch('/api/security-sessions', {
    method: 'POST',
    body: JSON.stringify({ action: 'logoutAllOtherSessions', currentSessionId }),
  });
}

export async function revokeAllSessionsGlobally() {
  return authedFetch('/api/security-sessions', {
    method: 'POST',
    body: JSON.stringify({ action: 'revokeAllSessions' }),
  });
}

export async function startEmail2FAEnrollment() {
  return authedFetch('/api/security-sessions', { method: 'POST', body: JSON.stringify({ action: 'startEmail2FAEnrollment' }) });
}

export async function verifyEmail2FAEnrollment(challengeId: string, code: string) {
  return authedFetch('/api/security-sessions', {
    method: 'POST',
    body: JSON.stringify({ action: 'verifyEmail2FAEnrollment', challengeId, code }),
  });
}

export async function disableEmail2FA() {
  return authedFetch('/api/security-sessions', { method: 'POST', body: JSON.stringify({ action: 'disableEmail2FA' }) });
}

export async function sendLoginOTP() {
  return authedFetch('/api/security-sessions', { method: 'POST', body: JSON.stringify({ action: 'sendLoginOTP' }) });
}

export async function verifyLoginOTP(challengeId: string, code: string) {
  const sessionId = await getOrCreateSessionId();
  return authedFetch('/api/security-sessions', {
    method: 'POST',
    body: JSON.stringify({ action: 'verifyLoginOTP', challengeId, code, sessionId }),
  });
}

export async function verifyRecoveryCode(code: string) {
  const sessionId = await getOrCreateSessionId();
  return authedFetch('/api/security-sessions', {
    method: 'POST',
    body: JSON.stringify({ action: 'verifyRecoveryCode', code, sessionId }),
  });
}

export async function regenerateRecoveryCodes() {
  return authedFetch('/api/security-sessions', { method: 'POST', body: JSON.stringify({ action: 'regenerateRecoveryCodes' }) });
}

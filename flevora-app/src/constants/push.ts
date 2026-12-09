import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../config';

const FALLBACK_PROJECT_ID = '7119d874-b3a1-4df4-bb62-c8c3829c9615';
const DEVICE_ID_KEY = 'flevora_push_device_id';
const PROMPT_ASKED_KEY = 'flevora_push_prompt_asked';

export type PushChannelId = 'default' | 'messages' | 'calls' | 'social' | 'comments' | 'stories_reels';

let activeForegroundScreen = '';
export function setActivePushContext(routeHint: string) {
  activeForegroundScreen = routeHint;
}

export function configureForegroundNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data: any = notification.request.content.data || {};
      const sameScreen =
        (activeForegroundScreen && data.route && activeForegroundScreen === data.route) ||
        (activeForegroundScreen && data.chatId && activeForegroundScreen === `chat:${data.chatId}`);
      return {
        shouldShowBanner: !sameScreen,
        shouldShowList: !sameScreen,
        shouldPlaySound: !sameScreen,
        shouldSetBadge: !sameScreen,
      };
    },
  });
}

export async function ensureAndroidChannels() {
  if (Platform.OS !== 'android') return;
  const channels: { id: PushChannelId; name: string; importance: Notifications.AndroidImportance }[] = [
    { id: 'calls', name: 'Voice & Video Calls', importance: Notifications.AndroidImportance.MAX },
    { id: 'messages', name: 'Direct Messages', importance: Notifications.AndroidImportance.MAX },
    { id: 'social', name: 'Followers & Requests', importance: Notifications.AndroidImportance.HIGH },
    { id: 'comments', name: 'Comments & Mentions', importance: Notifications.AndroidImportance.HIGH },
    { id: 'stories_reels', name: 'Stories, Reels & Live', importance: Notifications.AndroidImportance.DEFAULT },
    { id: 'default', name: 'General Activity', importance: Notifications.AndroidImportance.DEFAULT },
  ];
  for (const ch of channels) {
    await Notifications.setNotificationChannelAsync(ch.id, {
      name: ch.name,
      importance: ch.importance,
      vibrationPattern: [0, 220, 180, 220],
      lightColor: '#D9FF36',
      sound: 'default',
      showBadge: true,
    }).catch(() => {});
  }
}

export async function getOrCreateDeviceId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const created = `dev_${Platform.OS}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await AsyncStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `dev_${Platform.OS}_${Date.now()}`;
  }
}

export async function getPushPermissionState(): Promise<{
  status: 'granted' | 'denied' | 'undetermined';
  canAskAgain: boolean;
}> {
  const perm = await Notifications.getPermissionsAsync();
  return {
    status: perm.status,
    canAskAgain: perm.canAskAgain !== false,
  };
}

export async function shouldShowPushRationale(): Promise<boolean> {
  if (!Device.isDevice) return false;
  const perm = await getPushPermissionState();
  if (perm.status === 'granted') return false;
  const asked = await AsyncStorage.getItem(PROMPT_ASKED_KEY);
  return asked !== '1' && perm.canAskAgain;
}

export async function markPushRationaleSeen(): Promise<void> {
  await AsyncStorage.setItem(PROMPT_ASKED_KEY, '1').catch(() => {});
}

export async function openDeviceNotificationSettings(): Promise<void> {
  await Linking.openSettings().catch(() => {});
}

export async function syncDevicePushToken(uid: string, requestIfNeeded = false): Promise<string | null> {
  try {
    if (!uid || !Device.isDevice) return null;
    await ensureAndroidChannels();

    const perm = await getPushPermissionState();
    let finalStatus = perm.status;
    if (finalStatus !== 'granted' && requestIfNeeded && perm.canAskAgain) {
      const req = await Notifications.requestPermissionsAsync();
      finalStatus = req.status;
      await markPushRationaleSeen();
    }

    const deviceId = await getOrCreateDeviceId();
    if (finalStatus !== 'granted') {
      await setDoc(
        doc(db, 'users', uid, 'devices', deviceId),
        {
          deviceId,
          platform: Platform.OS,
          enabled: false,
          permissionStatus: finalStatus,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
      return null;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId ??
      FALLBACK_PROJECT_ID;

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenRes?.data || '';
    if (!token) return null;

    await setDoc(
      doc(db, 'users', uid, 'devices', deviceId),
      {
        deviceId,
        token,
        tokenType: 'expo',
        platform: Platform.OS,
        deviceName: Device.modelName || Device.deviceName || Platform.OS,
        enabled: true,
        permissionStatus: 'granted',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return token;
  } catch {
    return null;
  }
}

export async function registerPushToken(uid: string): Promise<string | null> {
  return syncDevicePushToken(uid, false);
}

export async function unregisterDevicePushToken(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const deviceId = await getOrCreateDeviceId();
    await deleteDoc(doc(db, 'users', uid, 'devices', deviceId)).catch(async () => {
      await updateDoc(doc(db, 'users', uid, 'devices', deviceId), {
        enabled: false,
        token: '',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    });
  } catch {}
}

export function resolvePushDestination(data: Record<string, any> | undefined): string | null {
  if (!data) return null;
  if (typeof data.route === 'string' && data.route.startsWith('/')) return data.route;
  if (data.liveId) return `/live/${data.liveId}`;
  if (data.type === 'dm' || data.type === 'group_dm' || data.type === 'call' || data.chatId) return '/messages';
  if (data.type === 'follow_request' || data.type === 'collab_invite' || data.type === 'scheduled_failed') return '/notification';
  if (data.type === 'scheduled_published') return '/profile';
  if (data.reelId || data.mediaType === 'video') return `/reels?startId=${data.reelId || data.postId}`;
  if (data.storyId || data.channelId) return '/notification';
  if (data.fromUid) return `/user/${data.fromUid}`;
  return '/notification';
}

export async function sendLocalPushPreview(title: string, body: string, channelId: PushChannelId = 'default', data: Record<string, any> = {}) {
  const perm = await getPushPermissionState();
  if (perm.status !== 'granted') return;
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data, sound: 'default' },
    trigger: null,
  }).catch(() => {});
}

let cachedDispatcherUrl: string | null = null;
async function getDispatcherUrl(): Promise<string> {
  if (cachedDispatcherUrl !== null) return cachedDispatcherUrl;
  try {
    const snap = await getDoc(doc(db, 'app_config', 'live_config'));
    const tok = snap.data()?.tokenEndpoint;
    if (typeof tok === 'string' && tok.includes('/api/')) {
      cachedDispatcherUrl = `${tok.split('/api/')[0]}/api/push-dispatcher`;
      return cachedDispatcherUrl;
    }
  } catch {}
  cachedDispatcherUrl = '';
  return '';
}

export async function dispatchPushEvent(params: {
  recipientUid: string;
  eventType: string;
  title: string;
  message: string;
  relatedEntityId?: string;
  dedupKey?: string;
  data?: Record<string, any>;
}): Promise<boolean> {
  try {
    const user = auth.currentUser;
    if (!user || !params.recipientUid || params.recipientUid === user.uid) return false;
    const url = await getDispatcherUrl();
    if (!url) return false;
    const idToken = await user.getIdToken();
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(params),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendPush(
  _toToken: string | undefined | null,
  _title: string,
  _body: string,
  _data?: Record<string, unknown>,
): Promise<boolean> {
  return false;
}

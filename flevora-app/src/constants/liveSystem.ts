import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs,
  increment, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { auth, db } from '../config';
import { StreamQuality } from './liveProvider';

const CLOUD_NAME = 'faqfo0lu';
const UPLOAD_PRESET = 'flevora_upload';

export type LiveAudience = 'public' | 'followers' | 'restricted';
export type LiveStatus = 'live' | 'ended' | 'expired';
export type LiveReactionType = '❤️' | '🔥' | '👏' | '😂' | '😮' | '🎉';

export const LIVE_REACTIONS: LiveReactionType[] = ['❤️', '🔥', '👏', '😂', '😮', '🎉'];
export const LIVE_CHAT_MAX_LEN = 220;
export const LIVE_CHAT_COOLDOWN_MS = 1800;
export const LIVE_REACTION_COOLDOWN_MS = 900;
export const LIVE_PRESENCE_TTL_MS = 45_000;
export const LIVE_HEARTBEAT_TTL_MS = 3 * 60_000;
export const LIVE_LEGACY_MAX_AGE_MS = 2 * 60 * 60_000;

export function isLiveSessionActive(live: any): boolean {
  if (!live || live.status !== 'live' || live.endedAtMs) return false;
  const now = Date.now();
  if (typeof live.lastHeartbeatMs === 'number' && live.lastHeartbeatMs > 0) {
    return now - live.lastHeartbeatMs <= LIVE_HEARTBEAT_TTL_MS;
  }
  if (typeof live.startedAtMs === 'number' && live.startedAtMs > 0) {
    return now - live.startedAtMs <= LIVE_LEGACY_MAX_AGE_MS;
  }
  return false;
}

export async function sendLiveHeartbeat(liveId: string): Promise<void> {
  if (!liveId) return;
  await updateDoc(doc(db, 'live_sessions', liveId), {
    lastHeartbeatMs: Date.now(),
  }).catch(() => {});
}

export function checkLiveEligibility(user: any): { eligible: boolean; reason?: string } {
  if (!user) return { eligible: false, reason: 'User profile not loaded.' };
  if (['suspended', 'banned', 'deactivated', 'deleted'].includes(user.status)) {
    return { eligible: false, reason: 'Your account status is currently restricted from going Live.' };
  }
  if (user.isMinor === true || user.liveRestricted === true) {
    return { eligible: false, reason: 'Live hosting is restricted for this account.' };
  }
  return { eligible: true };
}

export function canUserAccessLive(live: any, hostUser: any, me: any, myUid: string): { allowed: boolean; reason?: string } {
  if (!live) return { allowed: false, reason: 'Live session not found.' };
  if (!isLiveSessionActive(live)) {
    return { allowed: false, reason: 'This Live has ended.' };
  }
  if (live.hostUid === myUid) return { allowed: true };
  const removedUids: string[] = Array.isArray(live.removedUids) ? live.removedUids : [];
  if (removedUids.includes(myUid)) {
    return { allowed: false, reason: 'You were removed from this Live session.' };
  }
  const hostBlocked: string[] = Array.isArray(hostUser?.blockedUsers) ? hostUser.blockedUsers : [];
  const myBlocked: string[] = Array.isArray(me?.blockedUsers) ? me.blockedUsers : [];
  if (hostBlocked.includes(myUid) || myBlocked.includes(live.hostUid)) {
    return { allowed: false, reason: 'This Live is unavailable.' };
  }
  if (['suspended', 'banned', 'deactivated', 'deleted'].includes(hostUser?.status)) {
    return { allowed: false, reason: 'Host account is unavailable.' };
  }
  if (me?.isMinor === true && live.ageRestricted === true) {
    return { allowed: false, reason: 'This Live has age restrictions.' };
  }
  const followers: string[] = Array.isArray(hostUser?.followers) ? hostUser.followers : [];
  const isFollower = followers.includes(myUid);
  if (hostUser?.isPrivate && !isFollower) {
    return { allowed: false, reason: 'This account is private. Follow to watch Live.' };
  }
  if (live.audience === 'followers' && !isFollower) {
    return { allowed: false, reason: 'This Live is for followers only.' };
  }
  if (live.audience === 'restricted') {
    const allowedUids: string[] = Array.isArray(live.allowedUids) ? live.allowedUids : [];
    if (!allowedUids.includes(myUid)) {
      return { allowed: false, reason: 'You are not in the selected Live audience.' };
    }
  }
  return { allowed: true };
}

export async function uploadLiveCoverToCloudinary(uri: string): Promise<string> {
  const form = new FormData();
  form.append('file', { uri, type: 'image/jpeg', name: `live_cover_${Date.now()}.jpg` } as any);
  form.append('upload_preset', UPLOAD_PRESET);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
    method: 'POST',
    body: form,
  });
  const json = await res.json();
  if (!json?.secure_url) throw new Error('Cover upload failed.');
  return json.secure_url;
}

export async function createLiveSession(params: {
  hostUid: string;
  hostUsername: string;
  hostAvatar: string;
  title: string;
  description: string;
  coverUrl: string;
  audience: LiveAudience;
  allowedUids?: string[];
  quality: StreamQuality;
  recordingConsent: boolean;
  cameraEnabled: boolean;
  micEnabled: boolean;
  providerConnected: boolean;
  scheduleId?: string;
}): Promise<string> {
  try {
    const prevSnap = await getDocs(
      query(collection(db, 'live_sessions'), where('hostUid', '==', params.hostUid), where('status', '==', 'live'))
    );
    const nowClose = Date.now();
    await Promise.all(
      prevSnap.docs.map((d) =>
        updateDoc(d.ref, {
          status: 'ended' as LiveStatus,
          endedAtMs: nowClose,
          activeGuests: [],
          viewerCount: 0,
        }).catch(() => {})
      )
    );
  } catch {}

  const now = Date.now();
  const ref = await addDoc(collection(db, 'live_sessions'), {
    hostUid: params.hostUid,
    hostUsername: params.hostUsername,
    hostAvatar: params.hostAvatar || '',
    title: params.title.trim(),
    description: params.description.trim(),
    coverUrl: params.coverUrl || '',
    audience: params.audience,
    allowedUids: params.audience === 'restricted' ? (params.allowedUids || []) : [],
    quality: params.quality,
    status: 'live' as LiveStatus,
    provider: 'livekit',
    providerConnected: params.providerConnected,
    cameraEnabled: params.cameraEnabled,
    micEnabled: params.micEnabled,
    commentsDisabled: false,
    commentsRestricted: false,
    pinnedCommentId: null,
    pinnedCommentText: '',
    pinnedCommentAuthor: '',
    moderators: [],
    activeGuests: [],
    removedUids: [],
    mutedViewerUids: [],
    viewerCount: 0,
    peakViewers: 0,
    totalViewerJoins: 0,
    commentsCount: 0,
    reactionsCount: 0,
    sharesCount: 0,
    recordingConsent: params.recordingConsent,
    replayStatus: params.recordingConsent ? 'unavailable_on_spark' : 'disabled',
    replayUrl: '',
    replayVisibility: 'private',
    scheduleId: params.scheduleId || '',
    createdAt: serverTimestamp(),
    startedAtMs: now,
    lastHeartbeatMs: now,
    endedAtMs: null,
    durationSec: 0,
  });
  if (params.scheduleId) {
    await updateDoc(doc(db, 'live_schedules', params.scheduleId), {
      status: 'started',
      startedLiveId: ref.id,
    }).catch(() => {});
  }
  return ref.id;
}

export async function endLiveSession(liveId: string, startedAtMs: number): Promise<number> {
  const durationSec = Math.max(1, Math.round((Date.now() - (startedAtMs || Date.now())) / 1000));
  await updateDoc(doc(db, 'live_sessions', liveId), {
    status: 'ended' as LiveStatus,
    endedAtMs: Date.now(),
    durationSec,
    activeGuests: [],
    viewerCount: 0,
  });
  return durationSec;
}

export async function heartbeatViewerPresence(liveId: string, uid: string, username: string, avatar: string, isFirstJoin: boolean) {
  await setDoc(doc(db, 'live_sessions', liveId, 'presence', uid), {
    uid,
    username,
    avatar: avatar || '',
    lastSeenMs: Date.now(),
    active: true,
  }, { merge: true });
  if (isFirstJoin) {
    await updateDoc(doc(db, 'live_sessions', liveId), {
      totalViewerJoins: increment(1),
    }).catch(() => {});
  }
}

export async function leaveViewerPresence(liveId: string, uid: string) {
  await deleteDoc(doc(db, 'live_sessions', liveId, 'presence', uid)).catch(() => {});
}

export async function syncLiveViewerCount(liveId: string, currentPeak: number): Promise<number> {
  const snap = await getDocs(collection(db, 'live_sessions', liveId, 'presence'));
  const now = Date.now();
  let activeCount = 0;
  const staleDeletes: Promise<any>[] = [];
  snap.docs.forEach((d) => {
    const data = d.data();
    if (data.lastSeenMs && now - data.lastSeenMs <= LIVE_PRESENCE_TTL_MS && data.active !== false) {
      activeCount += 1;
    } else {
      staleDeletes.push(deleteDoc(d.ref).catch(() => {}));
    }
  });
  if (staleDeletes.length) await Promise.all(staleDeletes);
  const nextPeak = Math.max(currentPeak || 0, activeCount);
  await updateDoc(doc(db, 'live_sessions', liveId), {
    viewerCount: activeCount,
    peakViewers: nextPeak,
  }).catch(() => {});
  return activeCount;
}

let lastChatSentMs = 0;
let lastChatText = '';

export async function sendLiveChatMessage(params: {
  liveId: string;
  uid: string;
  username: string;
  avatar: string;
  text: string;
  isHost: boolean;
  isModerator: boolean;
}) {
  const clean = params.text.trim();
  if (!clean) throw new Error('Message cannot be empty.');
  if (clean.length > LIVE_CHAT_MAX_LEN) throw new Error(`Max ${LIVE_CHAT_MAX_LEN} characters allowed.`);
  const now = Date.now();
  if (now - lastChatSentMs < LIVE_CHAT_COOLDOWN_MS) {
    throw new Error('You are sending messages too fast. Wait a moment.');
  }
  if (clean.toLowerCase() === lastChatText.toLowerCase() && now - lastChatSentMs < 10_000) {
    throw new Error('Duplicate message blocked.');
  }
  lastChatSentMs = now;
  lastChatText = clean;
  await addDoc(collection(db, 'live_sessions', params.liveId, 'chat'), {
    uid: params.uid,
    username: params.username,
    avatar: params.avatar || '',
    text: clean,
    isHost: params.isHost,
    isModerator: params.isModerator,
    deleted: false,
    createdAt: serverTimestamp(),
    createdAtMs: now,
  });
  await updateDoc(doc(db, 'live_sessions', params.liveId), {
    commentsCount: increment(1),
  }).catch(() => {});
}

let lastReactionMs = 0;

export async function sendLiveReaction(liveId: string, uid: string, emoji: LiveReactionType): Promise<boolean> {
  const now = Date.now();
  if (now - lastReactionMs < LIVE_REACTION_COOLDOWN_MS) return false;
  lastReactionMs = now;
  await setDoc(doc(db, 'live_sessions', liveId, 'reactions', uid), {
    uid,
    emoji,
    sentAtMs: now,
  }, { merge: true });
  await updateDoc(doc(db, 'live_sessions', liveId), {
    reactionsCount: increment(1),
  }).catch(() => {});
  return true;
}

export async function pinLiveComment(liveId: string, msg: { id: string; text: string; username: string } | null) {
  await updateDoc(doc(db, 'live_sessions', liveId), {
    pinnedCommentId: msg ? msg.id : null,
    pinnedCommentText: msg ? msg.text : '',
    pinnedCommentAuthor: msg ? msg.username : '',
  });
}

export async function deleteLiveComment(liveId: string, msgId: string, actorUid: string) {
  await updateDoc(doc(db, 'live_sessions', liveId, 'chat', msgId), {
    deleted: true,
    deletedBy: actorUid,
  });
  await addDoc(collection(db, 'live_sessions', liveId, 'moderation_logs'), {
    action: 'delete_comment',
    targetId: msgId,
    actorUid,
    createdAt: serverTimestamp(),
  }).catch(() => {});
}

export async function toggleLiveComments(liveId: string, disabled: boolean, actorUid: string) {
  await updateDoc(doc(db, 'live_sessions', liveId), { commentsDisabled: disabled });
  await addDoc(collection(db, 'live_sessions', liveId, 'moderation_logs'), {
    action: disabled ? 'disable_comments' : 'enable_comments',
    actorUid,
    createdAt: serverTimestamp(),
  }).catch(() => {});
}

export async function toggleModerator(liveId: string, targetUid: string, targetUsername: string, makeMod: boolean, hostUid: string) {
  if (makeMod) {
    await setDoc(doc(db, 'live_sessions', liveId, 'moderators', targetUid), {
      uid: targetUid,
      username: targetUsername,
      assignedBy: hostUid,
      active: true,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'live_sessions', liveId), { moderators: arrayUnion(targetUid) });
  } else {
    await deleteDoc(doc(db, 'live_sessions', liveId, 'moderators', targetUid)).catch(() => {});
    await updateDoc(doc(db, 'live_sessions', liveId), { moderators: arrayRemove(targetUid) });
  }
}

export async function moderateViewer(params: {
  liveId: string;
  targetUid: string;
  actorUid: string;
  action: 'remove' | 'mute_chat' | 'unmute_chat';
}) {
  if (params.action === 'remove') {
    await updateDoc(doc(db, 'live_sessions', params.liveId), { removedUids: arrayUnion(params.targetUid) });
    await deleteDoc(doc(db, 'live_sessions', params.liveId, 'presence', params.targetUid)).catch(() => {});
  } else if (params.action === 'mute_chat') {
    await updateDoc(doc(db, 'live_sessions', params.liveId), { mutedViewerUids: arrayUnion(params.targetUid) });
  } else {
    await updateDoc(doc(db, 'live_sessions', params.liveId), { mutedViewerUids: arrayRemove(params.targetUid) });
  }
  await addDoc(collection(db, 'live_sessions', params.liveId, 'moderation_logs'), {
    action: params.action,
    targetUid: params.targetUid,
    actorUid: params.actorUid,
    createdAt: serverTimestamp(),
  }).catch(() => {});
}

export async function reportLiveContent(params: {
  reporterUid: string;
  targetType: 'live' | 'live_host' | 'live_guest' | 'live_viewer' | 'live_comment';
  liveId: string;
  targetUid?: string;
  messageId?: string;
  reason: string;
}) {
  await addDoc(collection(db, 'reports'), {
    type: params.targetType,
    liveId: params.liveId,
    targetUid: params.targetUid || '',
    messageId: params.messageId || '',
    reason: params.reason.trim() || 'Inappropriate Live activity',
    reporterUid: params.reporterUid,
    reportedBy: params.reporterUid,
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}

export async function requestToJoinLiveGuest(liveId: string, uid: string, username: string, avatar: string) {
  await setDoc(doc(db, 'live_sessions', liveId, 'guest_requests', uid), {
    uid,
    username,
    avatar: avatar || '',
    direction: 'viewer_request',
    status: 'pending',
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + 10 * 60_000,
  });
}

export async function inviteGuestToLive(liveId: string, uid: string, username: string, avatar: string) {
  await setDoc(doc(db, 'live_sessions', liveId, 'guest_requests', uid), {
    uid,
    username,
    avatar: avatar || '',
    direction: 'host_invite',
    status: 'pending',
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + 10 * 60_000,
  });
}

export async function respondGuestRequest(
  liveId: string,
  guestUid: string,
  status: 'accepted' | 'declined' | 'cancelled' | 'removed' | 'left'
) {
  await updateDoc(doc(db, 'live_sessions', liveId, 'guest_requests', guestUid), {
    status,
    updatedAtMs: Date.now(),
  }).catch(() => {});
  if (status === 'accepted') {
    await updateDoc(doc(db, 'live_sessions', liveId), {
      activeGuests: arrayUnion(guestUid),
    }).catch(() => {});
  } else {
    await updateDoc(doc(db, 'live_sessions', liveId), {
      activeGuests: arrayRemove(guestUid),
    }).catch(() => {});
  }
}

export interface LiveScheduleItem {
  id: string;
  hostUid: string;
  hostUsername: string;
  hostAvatar: string;
  title: string;
  description: string;
  coverUrl: string;
  scheduledAtMs: number;
  timezone: string;
  audience: LiveAudience;
  status: 'pending' | 'cancelled' | 'started' | 'ended' | 'expired';
  reminderUids: string[];
  startedLiveId?: string;
}

export async function createLiveSchedule(params: {
  hostUid: string;
  hostUsername: string;
  hostAvatar: string;
  title: string;
  description: string;
  coverUrl: string;
  scheduledAtMs: number;
  audience: LiveAudience;
}): Promise<string> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const ref = await addDoc(collection(db, 'live_schedules'), {
    hostUid: params.hostUid,
    hostUsername: params.hostUsername,
    hostAvatar: params.hostAvatar || '',
    title: params.title.trim(),
    description: params.description.trim(),
    coverUrl: params.coverUrl || '',
    scheduledAtMs: params.scheduledAtMs,
    timezone: tz,
    audience: params.audience,
    status: 'pending',
    reminderUids: [],
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function toggleLiveScheduleReminder(scheduleId: string, uid: string, wantReminder: boolean) {
  await updateDoc(doc(db, 'live_schedules', scheduleId), {
    reminderUids: wantReminder ? arrayUnion(uid) : arrayRemove(uid),
  });
}

export async function cancelLiveSchedule(scheduleId: string) {
  await updateDoc(doc(db, 'live_schedules', scheduleId), { status: 'cancelled' });
}

export async function fetchActiveLives(maxCount = 20): Promise<any[]> {
  const snap = await getDocs(
    query(collection(db, 'live_sessions'), where('status', '==', 'live'), orderBy('startedAtMs', 'desc'), limit(maxCount))
  );
  const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const active: any[] = [];
  const myUid = auth.currentUser?.uid || '';
  const now = Date.now();

  all.forEach((live: any) => {
    if (isLiveSessionActive(live)) {
      active.push(live);
    } else if (myUid && live.hostUid === myUid) {
      updateDoc(doc(db, 'live_sessions', live.id), {
        status: 'expired' as LiveStatus,
        endedAtMs: now,
        activeGuests: [],
        viewerCount: 0,
      }).catch(() => {});
    }
  });
  return active;
}

export async function fetchHostLiveHistory(hostUid: string, maxCount = 25): Promise<any[]> {
  const snap = await getDocs(
    query(collection(db, 'live_sessions'), where('hostUid', '==', hostUid), orderBy('startedAtMs', 'desc'), limit(maxCount))
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function fetchUpcomingSchedules(maxCount = 20): Promise<LiveScheduleItem[]> {
  const snap = await getDocs(
    query(collection(db, 'live_schedules'), where('status', '==', 'pending'), orderBy('scheduledAtMs', 'asc'), limit(maxCount))
  );
  const now = Date.now();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as LiveScheduleItem))
    .filter((s) => s.scheduledAtMs > now - 30 * 60_000);
}

export function computeLiveAnalytics(sessions: any[]) {
  const endedOrLive = sessions || [];
  let totalDurationSec = 0;
  let peakConcurrent = 0;
  let totalJoins = 0;
  let totalComments = 0;
  let totalReactions = 0;
  let totalShares = 0;
  endedOrLive.forEach((s) => {
    totalDurationSec += s.durationSec || 0;
    peakConcurrent = Math.max(peakConcurrent, s.peakViewers || 0);
    totalJoins += s.totalViewerJoins || 0;
    totalComments += s.commentsCount || 0;
    totalReactions += s.reactionsCount || 0;
    totalShares += s.sharesCount || 0;
  });
  return {
    liveCount: endedOrLive.length,
    totalDurationMin: Math.round(totalDurationSec / 60),
    peakConcurrent,
    totalJoins,
    totalComments,
    totalReactions,
    totalShares,
  };
}

export interface LiveQuestion {
  id: string;
  uid: string;
  username: string;
  text: string;
  status: 'pending' | 'selected' | 'answered';
  createdAtMs: number;
}

let lastQuestionMs = 0;

export async function submitLiveQuestion(liveId: string, uid: string, username: string, text: string) {
  const clean = text.trim();
  if (!clean) throw new Error('Question cannot be empty.');
  if (clean.length > 180) throw new Error('Max 180 characters allowed.');
  const now = Date.now();
  if (now - lastQuestionMs < 4000) throw new Error('Please wait a few seconds before asking again.');
  lastQuestionMs = now;
  await addDoc(collection(db, 'live_sessions', liveId, 'questions'), {
    uid,
    username,
    text: clean,
    status: 'pending',
    createdAtMs: now,
    createdAt: serverTimestamp(),
  });
}

export async function selectLiveQuestion(liveId: string, q: LiveQuestion | null) {
  await updateDoc(doc(db, 'live_sessions', liveId), {
    activeQuestion: q ? { id: q.id, uid: q.uid, username: q.username, text: q.text } : null,
  });
  if (q) {
    await updateDoc(doc(db, 'live_sessions', liveId, 'questions', q.id), { status: 'selected' }).catch(() => {});
  }
}

export async function markLiveQuestionAnswered(liveId: string, qId: string) {
  await updateDoc(doc(db, 'live_sessions', liveId, 'questions', qId), { status: 'answered' }).catch(() => {});
  await updateDoc(doc(db, 'live_sessions', liveId), { activeQuestion: null }).catch(() => {});
}

export async function dismissLiveQuestion(liveId: string, qId: string) {
  await deleteDoc(doc(db, 'live_sessions', liveId, 'questions', qId)).catch(() => {});
}

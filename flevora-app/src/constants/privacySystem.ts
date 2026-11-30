import { Share } from 'react-native';
import {
  addDoc, arrayRemove, arrayUnion, collection, doc, getDoc, getDocs,
  limit, orderBy, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { auth, db } from '../config';

export type Audience3 = 'everyone' | 'following' | 'none';
export type CommentAudience = 'everyone' | 'followers' | 'following' | 'off';
export type MessageAudience = 'everyone' | 'followers' | 'friends' | 'none';
export type SensitiveMode = 'less' | 'standard' | 'more';

export interface PrivacySafetyConfig {
  isPrivate: boolean;
  defaultPostAudience: 'everyone' | 'followers' | 'closeFriends';
  commentsControl: CommentAudience;
  allowMentions: Audience3;
  allowTags: Audience3;
  manualTagApproval: boolean;
  storyRepliesControl: 'everyone' | 'followers' | 'off';
  allowStorySharing: boolean;
  hideStoryFrom: string[];
  allowMessagesFrom: MessageAudience;
  allowGroupInvites: Audience3;
  filterMessageRequests: boolean;
  hideMessagePreviews: boolean;
  keywordSpamFilter: boolean;
  hiddenWords: string[];
  sensitiveContentMode: SensitiveMode;
  liveDefaultAudience: 'public' | 'followers' | 'restricted';
  liveAllowGuestRequests: boolean;
  liveAllowComments: boolean;
}

export function getPrivacyConfig(user: any): PrivacySafetyConfig {
  const isMinor = user?.isMinor === true;
  const rawSensitive: SensitiveMode = user?.sensitiveContentMode || 'standard';
  return {
    isPrivate: Boolean(user?.isPrivate),
    defaultPostAudience: user?.defaultPostAudience || (user?.isPrivate ? 'followers' : 'everyone'),
    commentsControl: user?.commentsControl || 'everyone',
    allowMentions: user?.allowMentions || 'everyone',
    allowTags: user?.allowTags || 'everyone',
    manualTagApproval: Boolean(user?.manualTagApproval),
    storyRepliesControl: user?.storyRepliesControl || 'everyone',
    allowStorySharing: user?.allowStorySharing !== false,
    hideStoryFrom: Array.isArray(user?.hideStoryFrom) ? user.hideStoryFrom : [],
    allowMessagesFrom: user?.allowMessagesFrom || 'everyone',
    allowGroupInvites: user?.allowGroupInvites || 'everyone',
    filterMessageRequests: user?.filterMessageRequests !== false,
    hideMessagePreviews: Boolean(user?.hideMessagePreviews),
    keywordSpamFilter: user?.keywordSpamFilter !== false,
    hiddenWords: Array.isArray(user?.hiddenWords) ? user.hiddenWords : [],
    sensitiveContentMode: isMinor ? 'less' : rawSensitive,
    liveDefaultAudience: user?.liveDefaultAudience || (user?.isPrivate ? 'followers' : 'public'),
    liveAllowGuestRequests: isMinor ? false : user?.liveAllowGuestRequests !== false,
    liveAllowComments: user?.liveAllowComments !== false,
  };
}

export function isRestrictedBetween(ownerUser: any, actorUid: string): boolean {
  if (!ownerUser || !actorUid) return false;
  return Array.isArray(ownerUser.restrictedUsers) && ownerUser.restrictedUsers.includes(actorUid);
}

export function isHiddenStoryViewer(ownerUser: any, viewerUid: string): boolean {
  if (!ownerUser || !viewerUid) return false;
  if (ownerUser.id === viewerUid) return false;
  return Array.isArray(ownerUser.hideStoryFrom) && ownerUser.hideStoryFrom.includes(viewerUid);
}

export function canUserMentionOrTag(
  targetUser: any,
  actorUid: string,
  mode: 'mention' | 'tag'
): boolean {
  if (!targetUser || !actorUid) return false;
  if (targetUser.id === actorUid) return true;
  const blocked = Array.isArray(targetUser.blockedUsers) && targetUser.blockedUsers.includes(actorUid);
  if (blocked) return false;
  const setting: Audience3 = mode === 'mention'
    ? (targetUser.allowMentions || 'everyone')
    : (targetUser.allowTags || 'everyone');
  if (setting === 'none') return false;
  if (setting === 'following') {
    return Array.isArray(targetUser.following) && targetUser.following.includes(actorUid);
  }
  return true;
}

export function canUserMessageTarget(targetUser: any, me: any, myUid: string): { allowed: boolean; reason?: string } {
  if (!targetUser || !myUid) return { allowed: false, reason: 'User unavailable.' };
  const targetBlocked = Array.isArray(targetUser.blockedUsers) && targetUser.blockedUsers.includes(myUid);
  const myBlocked = Array.isArray(me?.blockedUsers) && me.blockedUsers.includes(targetUser.id);
  if (targetBlocked || myBlocked) return { allowed: false, reason: 'Messaging is unavailable.' };
  const rule: MessageAudience = targetUser.allowMessagesFrom || 'everyone';
  if (rule === 'none') return { allowed: false, reason: 'This user does not accept new messages.' };
  const isFollower = Array.isArray(targetUser.followers) && targetUser.followers.includes(myUid);
  const isFollowing = Array.isArray(targetUser.following) && targetUser.following.includes(myUid);
  if (rule === 'followers' && !isFollower) {
    return { allowed: false, reason: `@${targetUser.username} only accepts messages from followers.` };
  }
  if (rule === 'friends' && !(isFollower && isFollowing)) {
    return { allowed: false, reason: `@${targetUser.username} only accepts messages from mutual friends.` };
  }
  return { allowed: true };
}

const SPAM_PATTERNS = [
  'free followers', 'buy followers', 'crypto giveaway', 'whatsapp me', 'dm for promo',
  'earn money fast', 'click link in bio', 'win cash', 'telegram.me/', 't.me/',
];

export function checkKeywordContentFilter(
  text: string,
  hiddenWords: string[],
  enableSpamFilter: boolean
): { filtered: boolean; reason: 'hidden_word' | 'keyword_spam' | null; matchedTerm?: string } {
  const clean = (text || '').trim().toLowerCase();
  if (!clean) return { filtered: false, reason: null };

  for (const w of (Array.isArray(hiddenWords) ? hiddenWords : [])) {
    const term = String(w || '').trim().toLowerCase();
    if (term && clean.includes(term)) {
      return { filtered: true, reason: 'hidden_word', matchedTerm: term };
    }
  }

  if (enableSpamFilter) {
    for (const p of SPAM_PATTERNS) {
      if (clean.includes(p)) {
        return { filtered: true, reason: 'keyword_spam', matchedTerm: p };
      }
    }
    const urlCount = (clean.match(/https?:\/\/|www\./g) || []).length;
    if (urlCount >= 2) {
      return { filtered: true, reason: 'keyword_spam', matchedTerm: 'multiple_links' };
    }
  }

  return { filtered: false, reason: null };
}

export async function blockAccountComplete(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  await updateDoc(doc(db, 'users', myUid), {
    blockedUsers: arrayUnion(targetUid),
    following: arrayRemove(targetUid),
    followers: arrayRemove(targetUid),
    followRequests: arrayRemove(targetUid),
  });
  await updateDoc(doc(db, 'users', targetUid), {
    followers: arrayRemove(myUid),
    following: arrayRemove(myUid),
    followRequests: arrayRemove(myUid),
  }).catch(() => {});
}

export async function unblockAccountComplete(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid) return;
  await updateDoc(doc(db, 'users', myUid), {
    blockedUsers: arrayRemove(targetUid),
  });
}

export async function toggleRestrictAccount(myUid: string, targetUid: string, restrict: boolean): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  await updateDoc(doc(db, 'users', myUid), {
    restrictedUsers: restrict ? arrayUnion(targetUid) : arrayRemove(targetUid),
  });
}

export async function logSecurityEvent(uid: string, eventType: string, detail: string): Promise<void> {
  if (!uid) return;
  await addDoc(collection(db, 'users', uid, 'security_events'), {
    eventType,
    detail,
    createdAt: serverTimestamp(),
    createdAtMs: Date.now(),
  }).catch(() => {});
}

export async function registerCurrentDeviceSession(uid: string, deviceName: string, platform: string): Promise<void> {
  if (!uid) return;
  const deviceId = `${platform}_${deviceName}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
  await setDoc(doc(db, 'users', uid, 'devices', deviceId), {
    deviceName,
    platform,
    lastActiveMs: Date.now(),
    updatedAt: serverTimestamp(),
  }, { merge: true }).catch(() => {});
}

export async function fetchSecurityLogsAndDevices(uid: string) {
  if (!uid) return { events: [], devices: [] };
  const [evSnap, devSnap] = await Promise.all([
    getDocs(query(collection(db, 'users', uid, 'security_events'), orderBy('createdAtMs', 'desc'), limit(20))).catch(() => null),
    getDocs(collection(db, 'users', uid, 'devices')).catch(() => null),
  ]);
  return {
    events: evSnap ? evSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
    devices: devSnap ? devSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
  };
}

export async function exportUserPersonalData(uid: string): Promise<void> {
  if (!uid) return;
  const [uSnap, pSnap, sSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    getDocs(query(collection(db, 'posts'), where('uid', '==', uid), limit(100))),
    getDocs(query(collection(db, 'stories'), where('uid', '==', uid), limit(100))),
  ]);
  const userData = uSnap.data() || {};
  const payload = {
    exportedAt: new Date().toISOString(),
    scopeNotice: 'Client-side JSON export on Spark plan (profile, up to 100 posts, up to 100 stories, privacy settings). Full archive ZIP & DM history export requires server infrastructure.',
    account: {
      uid,
      email: auth.currentUser?.email || '',
      username: userData.username || '',
      fullName: userData.fullName || '',
      bio: userData.bio || '',
      isPrivate: Boolean(userData.isPrivate),
      followersCount: Array.isArray(userData.followers) ? userData.followers.length : 0,
      followingCount: Array.isArray(userData.following) ? userData.following.length : 0,
    },
    privacySettings: getPrivacyConfig(userData),
    posts: pSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    stories: sSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
  await Share.share({
    title: 'Flevora Personal Data Export (JSON)',
    message: JSON.stringify(payload, null, 2),
  });
}

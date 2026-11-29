import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config';
import { PushChannelId } from './push';

export type NotifType =
  | 'like' | 'comment' | 'reply' | 'follow' | 'follow_request' | 'follow_accepted'
  | 'mention' | 'tag' | 'story_like' | 'story_reply' | 'story_reaction'
  | 'repost' | 'collab_invite' | 'dm' | 'group_dm' | 'dm_request' | 'live';

function isTypeAllowedByPrefs(u: any, type: NotifType, isReel: boolean): boolean {
  if (!u) return true;
  if (isReel && u.notifReels === false) return false;
  if (type === 'like' && u.notifLikes === false) return false;
  if (type === 'comment' && u.notifComments === false) return false;
  if (type === 'reply' && u.notifReplies === false) return false;
  if (type === 'follow' && u.notifFollows === false) return false;
  if ((type === 'follow_request' || type === 'follow_accepted') && u.notifFollowRequests === false) return false;
  if ((type === 'mention' || type === 'tag') && u.notifMentions === false) return false;
  if ((type === 'story_like' || type === 'story_reply' || type === 'story_reaction') && u.notifStories === false) return false;
  if ((type === 'dm' || type === 'group_dm' || type === 'dm_request') && u.notifDm === false) return false;
  if (type === 'collab_invite' && u.notifCollab === false) return false;
  return true;
}

function isQuietHoursActive(u: any): boolean {
  if (!u?.quietHoursEnabled) return false;
  const h = new Date().getHours();
  return h >= 23 || h < 7;
}

function channelForType(type: NotifType): PushChannelId {
  if (type === 'dm' || type === 'group_dm' || type === 'dm_request') return 'messages';
  if (type === 'follow' || type === 'follow_request' || type === 'follow_accepted') return 'social';
  if (type === 'comment' || type === 'reply' || type === 'mention' || type === 'tag') return 'comments';
  if (type === 'story_like' || type === 'story_reply' || type === 'story_reaction' || type === 'repost') return 'stories_reels';
  return 'default';
}

function safePushText(p: { fromUsername: string; type: NotifType }, hidePreview: boolean): { title: string; body: string } {
  const actor = `@${p.fromUsername || 'user'}`;
  if (p.type === 'dm' || p.type === 'group_dm' || p.type === 'dm_request') {
    return {
      title: 'Flevora',
      body: hidePreview ? 'You received a new message' : `${actor} sent you a message`,
    };
  }
  if (p.type === 'follow_request') return { title: 'Flevora', body: `${actor} requested to follow you` };
  if (p.type === 'follow') return { title: 'Flevora', body: `${actor} started following you` };
  if (p.type === 'follow_accepted') return { title: 'Flevora', body: `${actor} accepted your follow request` };
  if (p.type === 'collab_invite') return { title: 'Flevora', body: `${actor} invited you to collaborate` };
  if (p.type === 'story_reply' || p.type === 'story_reaction') return { title: 'Flevora', body: `${actor} reacted to your story` };
  if (p.type === 'comment' || p.type === 'reply') return { title: 'Flevora', body: `${actor} commented on your post` };
  if (p.type === 'mention' || p.type === 'tag') return { title: 'Flevora', body: `${actor} mentioned you` };
  return { title: 'Flevora', body: `${actor} interacted with your post` };
}

export async function sendNotification(p: {
  toUid: string;
  fromUid: string;
  fromUsername: string;
  fromAvatar?: string;
  type: NotifType;
  message: string;
  postId?: string;
  reelId?: string;
  commentId?: string;
  storyId?: string;
  chatId?: string;
  mediaUrl?: string;
  mediaType?: string;
}) {
  if (!p.toUid || !p.fromUid || p.toUid === p.fromUid) return;

  let targetData: any = {};
  try {
    const targetSnap = await getDoc(doc(db, 'users', p.toUid));
    if (!targetSnap.exists()) return;
    targetData = targetSnap.data() || {};
    if (Array.isArray(targetData.blockedUsers) && targetData.blockedUsers.includes(p.fromUid)) return;
    if (!isTypeAllowedByPrefs(targetData, p.type, Boolean(p.reelId || p.mediaType === 'video'))) return;
  } catch {
    return;
  }

  const isDmEvent = p.type === 'dm' || p.type === 'group_dm' || p.type === 'dm_request';
  const payload = {
    toUid: p.toUid,
    fromUid: p.fromUid,
    fromUsername: p.fromUsername || 'user',
    fromAvatar: p.fromAvatar || '',
    type: p.type,
    message: p.message,
    postId: p.postId || '',
    reelId: p.reelId || '',
    commentId: p.commentId || '',
    storyId: p.storyId || '',
    chatId: p.chatId || '',
    mediaUrl: p.mediaUrl || '',
    mediaType: p.mediaType || '',
    read: false,
    actionStatus: p.type === 'follow_request' || p.type === 'collab_invite' ? 'pending' : '',
    createdAt: serverTimestamp(),
  };

  let eventId = '';
  const dedup = ['like', 'follow', 'follow_request', 'repost', 'story_like', 'story_reaction'].includes(p.type);
  if (!isDmEvent) {
    if (dedup) {
      eventId = `${p.type}_${p.fromUid}_${p.toUid}_${p.postId || p.reelId || p.storyId || 'u'}`;
      await setDoc(doc(db, 'notifications', eventId), payload, { merge: true }).catch(() => {});
    } else {
      const ref = await addDoc(collection(db, 'notifications'), payload).catch(() => null);
      eventId = ref?.id || `ev_${Date.now()}`;
    }
  } else {
    eventId = `${p.type}_${p.fromUid}_${p.toUid}_${p.chatId || Date.now()}`;
  }

  const pushPaused = Boolean(targetData.pauseAllPush) || (typeof targetData.notifPausedUntil === 'number' && targetData.notifPausedUntil > Date.now());
  if (targetData.notifPush === false || pushPaused || isQuietHoursActive(targetData)) return;

  const { title, body } = safePushText(p, targetData.hidePushPreviews !== false);
  const route = isDmEvent
    ? '/messages'
    : (p.reelId || p.mediaType === 'video')
      ? `/reels?startId=${p.reelId || p.postId}`
      : (p.type === 'follow_request' || p.type === 'collab_invite')
        ? '/notification'
        : `/user/${p.fromUid}`;

  await setDoc(doc(db, 'push_events', eventId), {
    eventId,
    activityId: isDmEvent ? '' : eventId,
    type: p.type,
    actorUid: p.fromUid,
    recipientUid: p.toUid,
    channelId: channelForType(p.type),
    groupKey: `${p.type}_${p.postId || p.reelId || p.chatId || p.toUid}`,
    title,
    body,
    route,
    chatId: p.chatId || '',
    postId: p.postId || '',
    reelId: p.reelId || '',
    storyId: p.storyId || '',
    status: 'pending_server_dispatch',
    attempts: 0,
    createdAt: serverTimestamp(),
  }, { merge: true }).catch(() => {});
}

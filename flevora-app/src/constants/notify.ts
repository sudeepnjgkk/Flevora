import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config';

export type NotifType =
  | 'like' | 'comment' | 'reply' | 'follow' | 'follow_request' | 'follow_accepted'
  | 'mention' | 'tag' | 'story_like' | 'story_reply' | 'story_reaction'
  | 'repost' | 'collab_invite' | 'live';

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
  return true;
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
  mediaUrl?: string;
  mediaType?: string;
}) {
  if (!p.toUid || !p.fromUid || p.toUid === p.fromUid) return;

  try {
    const targetSnap = await getDoc(doc(db, 'users', p.toUid));
    if (!targetSnap.exists()) return;
    const targetData = targetSnap.data() || {};
    if (Array.isArray(targetData.blockedUsers) && targetData.blockedUsers.includes(p.fromUid)) return;
    if (!isTypeAllowedByPrefs(targetData, p.type, Boolean(p.reelId || p.mediaType === 'video'))) return;
  } catch {
    return;
  }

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
    mediaUrl: p.mediaUrl || '',
    mediaType: p.mediaType || '',
    read: false,
    actionStatus: p.type === 'follow_request' || p.type === 'collab_invite' ? 'pending' : '',
    createdAt: serverTimestamp(),
  };

  const dedup = ['like', 'follow', 'follow_request', 'repost', 'story_like', 'story_reaction'].includes(p.type);
  if (dedup) {
    const key = `${p.type}_${p.fromUid}_${p.toUid}_${p.postId || p.reelId || p.storyId || 'u'}`;
    await setDoc(doc(db, 'notifications', key), payload, { merge: true }).catch(() => {});
  } else {
    await addDoc(collection(db, 'notifications'), payload).catch(() => {});
  }
}

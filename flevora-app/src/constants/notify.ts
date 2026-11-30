import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config';
import { dispatchPushEvent } from './push';

export type NotifType =
  | 'like' | 'comment' | 'reply' | 'follow' | 'follow_request'
  | 'mention' | 'tag' | 'story_like' | 'story_reply' | 'story_reaction' | 'repost' | 'live';

export async function sendNotification(p: {
  toUid: string;
  fromUid: string;
  fromUsername: string;
  type: NotifType;
  message: string;
  postId?: string;
  reelId?: string;
  commentId?: string;
  storyId?: string;
  liveId?: string;
  mediaUrl?: string;
}) {
  if (!p.toUid || !p.fromUid || p.toUid === p.fromUid) return;
  const payload = {
    toUid: p.toUid,
    fromUid: p.fromUid,
    fromUsername: p.fromUsername || 'user',
    type: p.type,
    message: p.message,
    postId: p.postId || '',
    reelId: p.reelId || '',
    commentId: p.commentId || '',
    storyId: p.storyId || '',
    liveId: p.liveId || '',
    mediaUrl: p.mediaUrl || '',
    read: false,
    actionStatus: p.type === 'follow_request' ? 'pending' : '',
    createdAt: serverTimestamp(),
  };
  const dedup = ['like', 'follow', 'repost', 'story_like'].includes(p.type);
  const key = dedup ? `${p.type}_${p.fromUid}_${p.toUid}_${p.postId || p.storyId || 'u'}` : '';
  if (dedup) {
    await setDoc(doc(db, 'notifications', key), payload, { merge: true }).catch(() => {});
  } else {
    await addDoc(collection(db, 'notifications'), payload).catch(() => {});
  }

  dispatchPushEvent({
    recipientUid: p.toUid,
    eventType: p.type,
    title: 'Flevora',
    message: `@${p.fromUsername || 'Someone'} ${p.message}`,
    relatedEntityId: p.postId || p.reelId || p.storyId || p.liveId || '',
    dedupKey: key || undefined,
    data: {
      type: p.type,
      postId: p.postId || '',
      reelId: p.reelId || '',
      storyId: p.storyId || '',
      liveId: p.liveId || '',
      fromUid: p.fromUid,
    },
  }).catch(() => {});
}

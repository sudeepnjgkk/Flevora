import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryDocumentSnapshot,
  DocumentData,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../config';
import { dispatchPushEvent } from './push';

export type NotifType =
  | 'like'
  | 'comment'
  | 'reply'
  | 'follow'
  | 'follow_request'
  | 'follow_accepted'
  | 'mention'
  | 'tag'
  | 'collab_invite'
  | 'collab_accepted'
  | 'story_like'
  | 'story_reply'
  | 'story_reaction'
  | 'reaction'
  | 'repost'
  | 'live'
  | 'channel'
  | 'scheduled_published'
  | 'scheduled_failed'
  | 'moderation'
  | 'system';

export interface AppNotification {
  id: string;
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
  liveId?: string;
  channelId?: string;
  mediaType?: string;
  mediaUrl?: string;
  read: boolean;
  readAt?: any;
  actionStatus?: 'pending' | 'accepted' | 'declined' | '';
  status?: string;
  createdAt?: any;
  createdAtMs?: number;
  // Render-time grouping fields (never persisted)
  groupCount?: number;
  groupIds?: string[];
  groupActors?: { uid: string; username: string; avatar?: string }[];
}

function isInAppActivityAllowed(targetUser: any, fromUid: string, type: NotifType): boolean {
  if (!targetUser) return true;
  if (['suspended', 'banned', 'deactivated', 'deleted'].includes(targetUser.status)) return false;
  if (Array.isArray(targetUser.blockedUsers) && targetUser.blockedUsers.includes(fromUid)) return false;
  if (Array.isArray(targetUser.restrictedUsers) && targetUser.restrictedUsers.includes(fromUid)) return false;
  if (type === 'like' || type === 'story_like') return targetUser.notifLikes !== false;
  if (type === 'comment') return targetUser.notifComments !== false;
  if (type === 'reply') return targetUser.notifReplies !== false && targetUser.notifComments !== false;
  if (type === 'mention' || type === 'tag') return targetUser.notifMentions !== false;
  if (type === 'follow' || type === 'follow_accepted') return targetUser.notifFollows !== false;
  if (type === 'follow_request') return targetUser.notifFollowRequests !== false && targetUser.notifFollows !== false;
  if (type === 'collab_invite' || type === 'collab_accepted') return targetUser.notifCollab !== false;
  if (type === 'story_reply' || type === 'story_reaction' || type === 'reaction') return targetUser.notifStories !== false;
  if (type === 'live') return targetUser.notifLive !== false;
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
  liveId?: string;
  channelId?: string;
  mediaType?: string;
  mediaUrl?: string;
  actionStatus?: 'pending' | 'accepted' | 'declined' | '';
  targetUser?: any;
  skipPush?: boolean;
}) {
  if (!p.toUid || !p.fromUid || p.toUid === p.fromUid) return;

  let targetData = p.targetUser;
  if (!targetData) {
    const snap = await getDoc(doc(db, 'users', p.toUid)).catch(() => null);
    if (snap?.exists()) targetData = snap.data();
  }
  if (!isInAppActivityAllowed(targetData, p.fromUid, p.type)) return;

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
    liveId: p.liveId || '',
    channelId: p.channelId || '',
    mediaType: p.mediaType || '',
    mediaUrl: p.mediaUrl || '',
    read: false,
    actionStatus: p.actionStatus ?? (p.type === 'follow_request' || p.type === 'collab_invite' ? 'pending' : ''),
    createdAt: serverTimestamp(),
    createdAtMs: Date.now(),
  };

  const dedup = ['like', 'follow', 'repost', 'story_like', 'follow_request', 'collab_invite'].includes(p.type);
  const entityKey = p.postId || p.reelId || p.storyId || p.liveId || p.channelId || 'u';
  const key = dedup ? `${p.type}_${p.fromUid}_${p.toUid}_${entityKey}` : '';

  if (dedup) {
    await setDoc(doc(db, 'notifications', key), payload, { merge: true }).catch(() => {});
  } else {
    await addDoc(collection(db, 'notifications'), payload).catch(() => {});
  }

  if (!p.skipPush) {
    dispatchPushEvent({
      recipientUid: p.toUid,
      eventType: p.type,
      title: 'Flevora',
      message: `@${p.fromUsername || 'Someone'} ${p.message}`,
      relatedEntityId: p.postId || p.reelId || p.storyId || p.liveId || p.channelId || '',
      dedupKey: key || undefined,
      data: {
        type: p.type,
        postId: p.postId || '',
        reelId: p.reelId || '',
        commentId: p.commentId || '',
        storyId: p.storyId || '',
        liveId: p.liveId || '',
        channelId: p.channelId || '',
        mediaType: p.mediaType || '',
        fromUid: p.fromUid,
      },
    }).catch(() => {});
  }
}

export function subscribeToUnreadCount(uid: string, onCount: (count: number) => void): () => void {
  if (!uid) {
    onCount(0);
    return () => {};
  }
  const qRef = query(
    collection(db, 'notifications'),
    where('toUid', '==', uid),
    where('read', '==', false),
    limit(100)
  );
  return onSnapshot(qRef, (snap) => onCount(snap.size), () => {});
}

export function subscribeToRecentNotifications(
  uid: string,
  pageSize: number,
  onData: (items: AppNotification[], lastDoc: QueryDocumentSnapshot<DocumentData> | null) => void,
  onError?: () => void
): () => void {
  if (!uid) {
    onData([], null);
    return () => {};
  }
  const qRef = query(
    collection(db, 'notifications'),
    where('toUid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(pageSize)
  );
  return onSnapshot(
    qRef,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AppNotification));
      const last = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      onData(list, last);
    },
    () => onError?.()
  );
}

export async function fetchOlderNotifications(
  uid: string,
  cursor: QueryDocumentSnapshot<DocumentData> | null,
  pageSize = 25
): Promise<{
  items: AppNotification[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  if (!uid || !cursor) return { items: [], lastDoc: null, hasMore: false };
  const qRef = query(
    collection(db, 'notifications'),
    where('toUid', '==', uid),
    orderBy('createdAt', 'desc'),
    startAfter(cursor),
    limit(pageSize)
  );
  const snap = await getDocs(qRef);
  return {
    items: snap.docs.map((d) => ({ id: d.id, ...d.data() } as AppNotification)),
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === pageSize,
  };
}

// Read is NEVER delete — persists full notification history
export async function markNotificationRead(ids: string | string[]): Promise<void> {
  const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  await Promise.all(
    list.map((id) =>
      updateDoc(doc(db, 'notifications', id), { read: true, readAt: serverTimestamp() }).catch(() => {})
    )
  );
}

export async function markAllNotificationsRead(items: AppNotification[]): Promise<void> {
  const unread = items.filter((i) => !i.read && i.id);
  if (!unread.length) return;
  for (let i = 0; i < unread.length; i += 400) {
    const batch = writeBatch(db);
    unread.slice(i, i + 400).forEach((item) => {
      batch.update(doc(db, 'notifications', item.id), { read: true, readAt: serverTimestamp() });
    });
    await batch.commit().catch(() => {});
  }
}

// Explicit user-triggered delete only
export async function deleteNotification(ids: string | string[]): Promise<void> {
  const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  await Promise.all(list.map((id) => deleteDoc(doc(db, 'notifications', id)).catch(() => {})));
}

export function groupNotifications(items: AppNotification[]): AppNotification[] {
  const out: AppNotification[] = [];
  const likeGroups: Record<string, AppNotification> = {};
  let followGroup: AppNotification | null = null;

  for (const n of items) {
    // Never group actionable requests/invites
    if (n.type === 'follow_request' || n.type === 'collab_invite') {
      out.push(n);
      continue;
    }

    const likeTarget = n.postId || n.reelId || n.storyId;
    if ((n.type === 'like' || n.type === 'story_like') && likeTarget && !n.commentId) {
      const gKey = `${n.type}_${likeTarget}`;
      if (!likeGroups[gKey]) {
        likeGroups[gKey] = {
          ...n,
          groupCount: 1,
          groupIds: [n.id],
          groupActors: [{ uid: n.fromUid, username: n.fromUsername, avatar: n.fromAvatar }],
        };
        out.push(likeGroups[gKey]);
      } else {
        const grp = likeGroups[gKey];
        if (!grp.groupIds!.includes(n.id)) {
          grp.groupIds!.push(n.id);
          if (!grp.groupActors!.some((a) => a.uid === n.fromUid)) {
            grp.groupCount = (grp.groupCount || 1) + 1;
            grp.groupActors!.push({ uid: n.fromUid, username: n.fromUsername, avatar: n.fromAvatar });
          }
          if (!n.read) grp.read = false;
        }
      }
      continue;
    }

    if (n.type === 'follow') {
      if (!followGroup) {
        followGroup = {
          ...n,
          groupCount: 1,
          groupIds: [n.id],
          groupActors: [{ uid: n.fromUid, username: n.fromUsername, avatar: n.fromAvatar }],
        };
        out.push(followGroup);
      } else if (!followGroup.groupIds!.includes(n.id)) {
        followGroup.groupIds!.push(n.id);
        if (!followGroup.groupActors!.some((a) => a.uid === n.fromUid)) {
          followGroup.groupCount = (followGroup.groupCount || 1) + 1;
          followGroup.groupActors!.push({ uid: n.fromUid, username: n.fromUsername, avatar: n.fromAvatar });
        }
        if (!n.read) followGroup.read = false;
      }
      continue;
    }

    out.push(n);
  }

  return out;
}

import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';
import { db } from '../config';

export interface NotificationPrefs {
  notifLikes: boolean;
  notifComments: boolean;
  notifReplies: boolean;
  notifFollows: boolean;
  notifFollowRequests: boolean;
  notifMentions: boolean;
  notifStories: boolean;
  notifReels: boolean;
  notifPush: boolean;
}

export const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  notifLikes: true,
  notifComments: true,
  notifReplies: true,
  notifFollows: true,
  notifFollowRequests: true,
  notifMentions: true,
  notifStories: true,
  notifReels: true,
  notifPush: true,
};

export function getMutualFriendIds(user: any, excludeBlockedFrom?: any): string[] {
  const following: string[] = Array.isArray(user?.following) ? user.following : [];
  const followersSet = new Set(Array.isArray(user?.followers) ? user.followers : []);
  const myBlocks = new Set(Array.isArray(excludeBlockedFrom?.blockedUsers) ? excludeBlockedFrom.blockedUsers : []);
  const userBlocks = new Set(Array.isArray(user?.blockedUsers) ? user.blockedUsers : []);

  return Array.from(new Set(following)).filter(
    (id) => followersSet.has(id) && !myBlocks.has(id) && !userBlocks.has(id)
  );
}

export function isMutualFriend(userA: any, userBId: string): boolean {
  if (!userA || !userBId) return false;
  const following = Array.isArray(userA.following) && userA.following.includes(userBId);
  const follower = Array.isArray(userA.followers) && userA.followers.includes(userBId);
  return following && follower;
}

export async function loadMyCloseFriendsIds(myUid: string): Promise<string[]> {
  if (!myUid) return [];
  try {
    const snap = await getDocs(query(collection(db, 'users', myUid, 'closeFriends'), limit(250)));
    if (!snap.empty) return snap.docs.map((d) => d.id);
    const uSnap = await getDoc(doc(db, 'users', myUid));
    const legacy: string[] = Array.isArray(uSnap.data()?.closeFriends) ? uSnap.data()?.closeFriends : [];
    return Array.from(new Set(legacy));
  } catch {
    return [];
  }
}

export async function saveCloseFriendsList(myUid: string, prevIds: string[], nextIds: string[]): Promise<void> {
  if (!myUid) return;
  const cleanNext = Array.from(new Set(nextIds.filter((id) => id && id !== myUid)));
  const prevSet = new Set(prevIds);
  const nextSet = new Set(cleanNext);

  const batch = writeBatch(db);
  for (const id of cleanNext) {
    if (!prevSet.has(id)) {
      batch.set(doc(db, 'users', myUid, 'closeFriends', id), {
        uid: id,
        addedAt: serverTimestamp(),
      });
    }
  }
  for (const id of prevIds) {
    if (!nextSet.has(id)) {
      batch.delete(doc(db, 'users', myUid, 'closeFriends', id));
    }
  }
  // Keep user array synced for existing story creation allowedUids while subcollection enforces private reads
  batch.update(doc(db, 'users', myUid), { closeFriends: cleanNext });
  await batch.commit();
}

export async function checkIsInCloseFriends(ownerUid: string, myUid: string): Promise<boolean> {
  if (!ownerUid || !myUid) return false;
  if (ownerUid === myUid) return true;
  try {
    const snap = await getDoc(doc(db, 'users', ownerUid, 'closeFriends', myUid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function removeCloseFriendMember(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid) return;
  await deleteDoc(doc(db, 'users', myUid, 'closeFriends', targetUid)).catch(() => {});
  const cur = await loadMyCloseFriendsIds(myUid);
  await updateDoc(doc(db, 'users', myUid), { closeFriends: cur.filter((x) => x !== targetUid) }).catch(() => {});
}

export async function addCloseFriendMember(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  await setDoc(doc(db, 'users', myUid, 'closeFriends', targetUid), { uid: targetUid, addedAt: serverTimestamp() });
  const cur = await loadMyCloseFriendsIds(myUid);
  await updateDoc(doc(db, 'users', myUid), { closeFriends: Array.from(new Set([...cur, targetUid])) }).catch(() => {});
}

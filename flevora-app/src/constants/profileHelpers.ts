import {
  collection, query, where, limit, getDocs, getDoc,
  doc, updateDoc, arrayUnion, arrayRemove, documentId,
  QueryDocumentSnapshot, DocumentData,
} from 'firebase/firestore';
import { db } from '../config';
import { sendNotification } from './notify';

const CLOUD_NAME = 'faqfo0lu';
const UPLOAD_PRESET = 'flevora_upload';

export function uploadAvatarToCloudinary(
  uri: string,
  uid: string,
  onProgress: (pct: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const data = new FormData();
    data.append('file', { uri, type: 'image/jpeg', name: `avatar_${uid}_${Date.now()}.jpg` } as any);
    data.append('upload_preset', UPLOAD_PRESET);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText);
        if (json.secure_url) resolve(json.secure_url);
        else reject(new Error('Upload failed'));
      } catch {
        reject(new Error('Invalid response'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error'));
    xhr.send(data);
  });
}

export async function checkUsernameAvailable(rawUsername: string, myUid: string): Promise<{ ok: boolean; normalized: string; error?: string }> {
  const norm = rawUsername.trim().toLowerCase().replace(/^@/, '');
  if (!/^[a-z0-9._]{3,24}$/.test(norm)) {
    return { ok: false, normalized: norm, error: 'Username must be 3-24 chars (letters, numbers, . or _).' };
  }
  const snap = await getDocs(query(collection(db, 'users'), where('username', '==', norm), limit(2)));
  const takenByOther = snap.docs.some((d) => d.id !== myUid);
  if (takenByOther) {
    return { ok: false, normalized: norm, error: 'This username is already taken.' };
  }
  return { ok: true, normalized: norm };
}

export async function fetchUserPostsPage(
  targetUid: string,
  _cursor: QueryDocumentSnapshot<DocumentData> | null,
  pageSize = 50
) {
  if (!targetUid) return { items: [], lastDoc: null, hasMore: false };
  const snap = await getDocs(query(collection(db, 'posts'), where('uid', '==', targetUid), limit(pageSize)));
  let items = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p: any) => !p.isDeleted && p.status !== 'deleted');

  try {
    const collabSnap = await getDocs(query(collection(db, 'posts'), where('collaborators', 'array-contains', targetUid), limit(25)));
    const seen = new Set(items.map((x: any) => x.id));
    const collabItems = collabSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((p: any) => !seen.has(p.id) && !p.isDeleted && p.status !== 'deleted' && !p.isArchived);
    items = [...items, ...collabItems];
  } catch {}

  items.sort((a: any, b: any) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  return {
    items,
    lastDoc: null,
    hasMore: false,
  };
}

export async function fetchTaggedPostsPage(
  usernameLower: string,
  _cursor: QueryDocumentSnapshot<DocumentData> | null,
  pageSize = 50
) {
  if (!usernameLower) return { items: [], lastDoc: null, hasMore: false };
  const snap = await getDocs(query(collection(db, 'posts'), where('taggedUsers', 'array-contains', usernameLower), limit(pageSize)));
  const items = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((p: any) => !p.isDeleted && p.status !== 'deleted')
    .sort((a: any, b: any) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  return {
    items,
    lastDoc: null,
    hasMore: false,
  };
}

export async function fetchPostsByIds(ids: string[]): Promise<any[]> {
  if (!ids.length) return [];
  const unique = Array.from(new Set(ids)).slice(0, 30);
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 10) chunks.push(unique.slice(i, i + 10));
  const results = await Promise.all(
    chunks.map((c) => getDocs(query(collection(db, 'posts'), where(documentId(), 'in', c))))
  );
  const map: Record<string, any> = {};
  results.forEach((snap) => snap.docs.forEach((d) => { map[d.id] = { id: d.id, ...d.data() }; }));
  return unique.map((id) => map[id]).filter((p) => p && !p.isDeleted && p.status !== 'deleted');
}

export async function fetchUsersByIds(ids: string[]): Promise<any[]> {
  if (!ids.length) return [];
  const unique = Array.from(new Set(ids.filter(Boolean))).slice(0, 50);
  const byId: Record<string, any> = {};
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 10) chunks.push(unique.slice(i, i + 10));

  for (const c of chunks) {
    try {
      const snap = await getDocs(query(collection(db, 'users'), where(documentId(), 'in', c)));
      snap.docs.forEach((d) => { byId[d.id] = { id: d.id, ...d.data() }; });
    } catch {
      const singles = await Promise.all(c.map((id) => getDoc(doc(db, 'users', id)).catch(() => null)));
      singles.forEach((d) => {
        if (d && d.exists()) byId[d.id] = { id: d.id, ...d.data() };
      });
    }
  }
  return unique
    .map((id) => byId[id])
    .filter((u) => u && u.status !== 'deleted');
}

export async function removeFollower(myUid: string, followerUid: string) {
  await updateDoc(doc(db, 'users', myUid), { followers: arrayRemove(followerUid) });
  await updateDoc(doc(db, 'users', followerUid), { following: arrayRemove(myUid) }).catch(() => {});
}

export async function respondFollowRequest(myUid: string, requesterUid: string, accept: boolean) {
  await updateDoc(doc(db, 'users', myUid), { followRequests: arrayRemove(requesterUid) });
  if (accept) {
    await updateDoc(doc(db, 'users', myUid), { followers: arrayUnion(requesterUid) });
    await updateDoc(doc(db, 'users', requesterUid), { following: arrayUnion(myUid) });
    const me = await getDoc(doc(db, 'users', myUid)).catch(() => null);
    const meData = me?.data() || {};
    await sendNotification({
      toUid: requesterUid,
      fromUid: myUid,
      fromUsername: meData.username || 'user',
      fromAvatar: meData.photoUrl || meData.avatar || '',
      type: 'follow_accepted',
      message: 'accepted your follow request.',
    }).catch(() => {});
  }
}

export async function blockOrUnblockUser(myUid: string, targetUid: string, block: boolean) {
  await updateDoc(doc(db, 'users', myUid), {
    blockedUsers: block ? arrayUnion(targetUid) : arrayRemove(targetUid),
  });
  if (block) {
    await updateDoc(doc(db, 'users', myUid), {
      following: arrayRemove(targetUid),
      followers: arrayRemove(targetUid),
    }).catch(() => {});
    await updateDoc(doc(db, 'users', targetUid), {
      following: arrayRemove(myUid),
      followers: arrayRemove(myUid),
    }).catch(() => {});
  }
}

export async function muteOrRestrictUser(
  myUid: string,
  targetUid: string,
  field: 'mutedUsers' | 'restrictedUsers',
  enable: boolean
) {
  await updateDoc(doc(db, 'users', myUid), {
    [field]: enable ? arrayUnion(targetUid) : arrayRemove(targetUid),
  });
}

export async function fetchUserStories(uid: string): Promise<any[]> {
  if (!uid) return [];
  const snap = await getDocs(query(collection(db, 'stories'), where('uid', '==', uid), limit(30)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

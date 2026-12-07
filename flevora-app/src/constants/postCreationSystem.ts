import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addDoc, collection, doc, getDoc, runTransaction, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import { db } from '../config';
import type { Lang } from './i18n';

export const POST_CLOUD_NAME = 'faqfo0lu';
export const POST_UPLOAD_PRESET = 'flevora_upload';
export const POST_MAX_BYTES = 25 * 1024 * 1024;
export const POST_MAX_CAROUSEL = 20;

export interface PostCapabilities {
  planMode: 'spark' | 'blaze';
  cloudinaryUpload: boolean;
  musicProvider: boolean;
  placesProvider: boolean;
  videoTrimming: boolean;
}

export const DEFAULT_POST_CAPABILITIES: PostCapabilities = {
  planMode: 'spark',
  cloudinaryUpload: true,
  musicProvider: true,
  placesProvider: false,
  videoTrimming: false,
};

export async function detectPostCapabilities(): Promise<PostCapabilities> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'posts'));
    if (!snap.exists()) return DEFAULT_POST_CAPABILITIES;
    const d = snap.data() || {};
    return {
      planMode: d.blazeEnabled === true ? 'blaze' : 'spark',
      cloudinaryUpload: true,
      musicProvider: d.musicProvider !== false,
      placesProvider: Boolean(d.placesProvider),
      videoTrimming: false,
    };
  } catch {
    return DEFAULT_POST_CAPABILITIES;
  }
}

export const POST_FILTERS = [
  { name: 'Original', tint: 'transparent' },
  { name: 'Natural', tint: 'rgba(255,245,230,0.08)' },
  { name: 'Warm', tint: 'rgba(249,115,22,0.16)' },
  { name: 'Cool', tint: 'rgba(59,130,246,0.16)' },
  { name: 'Bright', tint: 'rgba(255,255,255,0.14)' },
  { name: 'Soft', tint: 'rgba(244,114,182,0.12)' },
  { name: 'Vivid', tint: 'rgba(234,179,8,0.16)' },
  { name: 'Vintage', tint: 'rgba(180,130,70,0.22)' },
  { name: 'Fade', tint: 'rgba(209,213,219,0.22)' },
  { name: 'B&W', tint: 'rgba(100,116,139,0.38)' },
  { name: 'Dramatic', tint: 'rgba(17,24,39,0.28)' },
  { name: 'Film', tint: 'rgba(16,185,129,0.14)' },
] as const;

export const ASPECT_RATIOS = [
  { key: '1:1', label: '1:1', ratio: 1 },
  { key: '4:5', label: '4:5', ratio: 1.25 },
  { key: '3:4', label: '3:4', ratio: 1.333 },
  { key: '16:9', label: '16:9', ratio: 0.5625 },
  { key: '9:16', label: '9:16', ratio: 1.777 },
  { key: '1.91:1', label: '1.91:1', ratio: 0.52 },
  { key: 'original', label: 'Original', ratio: 1.1 },
] as const;

export function getAspectHeightRatio(key?: string): number {
  const found = ASPECT_RATIOS.find((a) => a.key === key);
  return found ? found.ratio : 1.15;
}

export interface PhotoTagCoord {
  uid: string;
  username: string;
  x: number;
  y: number;
  slideIdx: number;
}

export interface MediaSlide {
  id: string;
  uri: string;
  uploadedUrl?: string;
  type: 'image' | 'video';
  filter: string;
  rotate: number;
  flip: boolean;
  muted: boolean;
  altText: string;
  coverUri?: string;
  coverSec?: number;
}

export interface PostDraft {
  id: string;
  slides: MediaSlide[];
  aspectRatio: string;
  caption: string;
  location: string;
  taggedUids: string[];
  photoTags?: PhotoTagCoord[];
  collaboratorUids: string[];
  audience: 'everyone' | 'followers' | 'closeFriends';
  hideLikeCount: boolean;
  hideViewCount: boolean;
  commentsDisabled: boolean;
  allowReshare: boolean;
  audioTrack?: any;
  audioTitle?: string;
  aiLabel?: boolean;
  textOverlays?: any[];
  stickers?: any[];
  updatedAt: number;
}

const POST_STRINGS = {
  English: {
    newPost: 'New post',
    newReel: 'New reel',
    gallery: 'Gallery',
    camera: 'Camera',
    crop: 'Crop',
    editMedia: 'Edit Media',
    preview: 'Preview',
    publish: 'Share',
    saveDraft: 'Save draft',
    drafts: 'Drafts',
    tagPeople: 'Tag people',
    advanced: 'More options',
    musicUnavailable: 'Music selection requires a licensed music provider (not configured yet).',
    publishedTitle: 'Shared!',
  },
  Hindi: {
    newPost: 'नई पोस्ट',
    newReel: 'नई रील',
    gallery: 'गैलरी',
    camera: 'कैमरा',
    crop: 'क्रॉप',
    editMedia: 'मीडिया एडिट करें',
    preview: 'प्रीव्यू',
    publish: 'शेयर करें',
    saveDraft: 'ड्राफ्ट सेव करें',
    drafts: 'ड्राफ्ट्स',
    tagPeople: 'लोगों को टैग करें',
    advanced: 'अधिक विकल्प',
    musicUnavailable: 'म्यूज़िक के लिए लाइसेंस्ड म्यूज़िक प्रोवाइडर ज़रूरी है।',
    publishedTitle: 'शेयर हो गया!',
  },
  Hinglish: {
    newPost: 'New post',
    newReel: 'New reel',
    gallery: 'Gallery',
    camera: 'Camera',
    crop: 'Crop',
    editMedia: 'Media Edit Karo',
    preview: 'Preview',
    publish: 'Share',
    saveDraft: 'Save draft',
    drafts: 'Drafts',
    tagPeople: 'Tag people',
    advanced: 'More options',
    musicUnavailable: 'Music ke liye licensed music provider configured hona zaroori hai.',
    publishedTitle: 'Share Ho Gaya!',
  },
};

export function postT(lang: Lang) {
  return POST_STRINGS[lang] || POST_STRINGS.English;
}

export function validatePostAsset(asset: { uri: string; fileSize?: number; type?: string }): string | null {
  if (!asset?.uri) return 'Invalid media file.';
  if (asset.fileSize && asset.fileSize > POST_MAX_BYTES) return 'Each photo/video must be under 25 MB.';
  return null;
}

export function uploadPostMediaToCloudinary(
  uri: string,
  type: 'image' | 'video',
  onProgress?: (pct: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const data = new FormData();
    data.append('file', {
      uri,
      type: type === 'video' ? 'video/mp4' : 'image/jpeg',
      name: `flevora_${Date.now()}.${type === 'video' ? 'mp4' : 'jpg'}`,
    } as any);
    data.append('upload_preset', POST_UPLOAD_PRESET);
    const xhr = new XMLHttpRequest();
    xhr.timeout = 90000;
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${POST_CLOUD_NAME}/${type}/upload`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0 && onProgress) {
        onProgress(Math.min(100, Math.max(0, Math.round((e.loaded / e.total) * 100))));
      }
    };
    xhr.onload = () => {
      try {
        const j = JSON.parse(xhr.responseText);
        if (j.secure_url) resolve(j.secure_url);
        else reject(new Error(j.error?.message || 'Cloudinary upload failed'));
      } catch {
        reject(new Error('Invalid upload response'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.ontimeout = () => reject(new Error('Upload timed out'));
    xhr.send(data);
  });
}

const draftKey = (uid: string) => `flevora_post_drafts_${uid}`;

export async function loadPostDrafts(uid: string): Promise<PostDraft[]> {
  if (!uid) return [];
  try {
    const raw = await AsyncStorage.getItem(draftKey(uid));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function savePostDraft(uid: string, draft: PostDraft): Promise<void> {
  if (!uid) return;
  const list = await loadPostDrafts(uid);
  const next = [draft, ...list.filter((d) => d.id !== draft.id)].slice(0, 12);
  await AsyncStorage.setItem(draftKey(uid), JSON.stringify(next));
}

export async function deletePostDraft(uid: string, draftId: string): Promise<void> {
  if (!uid) return;
  const list = await loadPostDrafts(uid);
  await AsyncStorage.setItem(draftKey(uid), JSON.stringify(list.filter((d) => d.id !== draftId)));
}

export async function publishPostToFirestore({
  uid, userData, slides, uploadedUrls, coverUrl = '', aspectRatio, caption, location,
  taggedUids, photoTags = [], collaboratorUids, audience, hideLikeCount, hideViewCount,
  commentsDisabled, allowReshare, remixOf, audioTrack = null, audioTitle = '',
  aiLabel = false, textOverlays = [], stickers = [], allUsers,
}: {
  uid: string; userData: any; slides: MediaSlide[]; uploadedUrls: string[]; coverUrl?: string;
  aspectRatio: string; caption: string; location: string;
  taggedUids: string[]; photoTags?: PhotoTagCoord[]; collaboratorUids: string[];
  audience: 'everyone' | 'followers' | 'closeFriends';
  hideLikeCount: boolean; hideViewCount: boolean;
  commentsDisabled: boolean; allowReshare: boolean;
  remixOf?: { postId: string; username: string } | null;
  audioTrack?: any; audioTitle?: string; aiLabel?: boolean;
  textOverlays?: any[]; stickers?: any[];
  allUsers: any[];
}) {
  const hashtags = Array.from(new Set((caption.match(/#\w+/g) || []).map((h) => h.toLowerCase())));
  const mentionNames = Array.from(new Set((caption.match(/@([a-zA-Z0-9_]+)/g) || []).map((m) => m.slice(1).toLowerCase())));
  const mentionedUids = allUsers.filter((u) => mentionNames.includes((u.username || '').toLowerCase())).map((u) => u.id);
  const allTagIds = Array.from(new Set([...taggedUids, ...photoTags.map((t) => t.uid)]));
  const taggedUsernames = allUsers.filter((u) => allTagIds.includes(u.id)).map((u) => (u.username || '').toLowerCase()).filter(Boolean);

  const firstVid = slides[0]?.type === 'video' ? uploadedUrls[0] : '';
  const coverSec = slides[0]?.coverSec || 0;
  const derivedCover = coverUrl || (firstVid && firstVid.includes('res.cloudinary.com') && firstVid.includes('/video/upload/')
    ? firstVid.replace('/video/upload/', `/video/upload/so_${coverSec},w_640,c_fill/`).replace(/\.(mp4|mov|webm|m4v)(\?.*)?$/i, '.jpg')
    : '');

  const ref = await addDoc(collection(db, 'posts'), {
    uid,
    username: userData.username || 'user',
    userAvatar: userData.photoUrl || userData.avatar || '',
    mediaUrl: uploadedUrls[0],
    media: uploadedUrls,
    ...(derivedCover ? { coverUrl: derivedCover } : {}),
    mediaTypes: slides.map((s) => s.type),
    mediaType: slides[0]?.type === 'video' ? 'video' : 'image',
    aspectRatio,
    filters: slides.map((s) => s.filter),
    altTexts: slides.map((s) => s.altText || ''),
    muteOriginalAudio: Boolean(slides[0]?.muted),
    mutedSlides: slides.map((s) => Boolean(s.muted)),
    caption: caption.trim(),
    hashtags,
    mentions: mentionedUids,
    taggedUids: allTagIds,
    taggedUsers: taggedUsernames,
    photoTags,
    pendingCollaborators: collaboratorUids.slice(0, 3),
    collaborators: [],
    location: location.trim(),
    audience,
    allowedUids: audience === 'closeFriends' ? (Array.isArray(userData.closeFriends) ? userData.closeFriends : []) : [],
    hideLikeCount,
    hideViewCount,
    commentsDisabled,
    allowReshare,
    aiLabel: Boolean(aiLabel),
    ...(audioTrack ? { audioTrack } : {}),
    ...(audioTitle.trim() ? { audioTitle: audioTitle.trim() } : audioTrack?.title ? { audioTitle: audioTrack.title } : {}),
    ...(textOverlays.length ? { textOverlays } : {}),
    ...(stickers.length ? { stickers } : {}),
    ...(remixOf ? { remixOf } : {}),
    likes: [],
    reposts: [],
    views: 0,
    status: 'published',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const notifyTargets = new Set([...allTagIds, ...mentionedUids]);
  for (const tid of notifyTargets) {
    if (tid && tid !== uid) {
      await addDoc(collection(db, 'notifications'), {
        toUid: tid, fromUid: uid, fromUsername: userData.username || 'user',
        type: allTagIds.includes(tid) ? 'tag' : 'mention',
        postId: ref.id,
        message: allTagIds.includes(tid) ? 'tagged you in a post.' : 'mentioned you in a post.',
        read: false, createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  }
  for (const cid of collaboratorUids.slice(0, 3)) {
    if (cid && cid !== uid) {
      await addDoc(collection(db, 'notifications'), {
        toUid: cid, fromUid: uid, fromUsername: userData.username || 'user',
        type: 'collab_invite', postId: ref.id,
        message: 'invited you to collaborate on a post.',
        read: false, createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  }
  return ref.id;
}

export async function respondCollabInvite(postId: string, myUid: string, accept: boolean): Promise<'accepted' | 'declined' | 'unavailable'> {
  if (!postId || !myUid) return 'unavailable';
  const postRef = doc(db, 'posts', postId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(postRef);
    if (!snap.exists()) return 'unavailable';
    const d = snap.data() || {};
    const pending: string[] = Array.isArray(d.pendingCollaborators) ? d.pendingCollaborators : [];
    const collabs: string[] = Array.isArray(d.collaborators) ? d.collaborators : [];
    if (!pending.includes(myUid)) return collabs.includes(myUid) ? 'accepted' : 'unavailable';
    const nextPending = pending.filter((x) => x !== myUid);
    const nextCollabs = accept ? Array.from(new Set([...collabs, myUid])) : collabs;
    tx.update(postRef, {
      pendingCollaborators: nextPending,
      collaborators: nextCollabs,
      updatedAt: serverTimestamp(),
    });
    return accept ? 'accepted' : 'declined';
  });
}

export async function updatePublishedPost(postId: string, patch: Record<string, any>) {
  await updateDoc(doc(db, 'posts', postId), { ...patch, updatedAt: serverTimestamp() });
}

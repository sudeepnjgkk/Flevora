import { doc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '../config';
import { BRAND } from './theme';

const CLOUD_NAME = 'faqfo0lu';
const UPLOAD_PRESET = 'flevora_upload';
export const MAX_BIO_LENGTH = 160;
export const MAX_PROFILE_LINKS = 5;
export const MAX_PINNED_POSTS = 3;
export const MAX_COVER_BYTES = 25 * 1024 * 1024;

export type CoverPosition = 'top' | 'center' | 'bottom';
export type LayoutStyle = 'classic' | 'compact' | 'showcase';
export type TextStyle = 'default' | 'editorial' | 'mono';
export type ProfileTabKey = 'posts' | 'reels' | 'reposts' | 'tagged';

export interface ProfileLinkItem {
  id: string;
  title: string;
  url: string;
  visible: boolean;
}

export interface ProfileAppearance {
  accentColor: string;
  layoutStyle: LayoutStyle;
  textStyle: TextStyle;
  gridColumns: 2 | 3;
  visibleTabs: ProfileTabKey[];
}

export const ACCENT_PALETTE: { label: string; hex: string }[] = [
  { label: 'Flevora Lime', hex: BRAND },
  { label: 'Sky Blue', hex: '#38BDF8' },
  { label: 'Neon Pink', hex: '#EC4899' },
  { label: 'Emerald', hex: '#10B981' },
  { label: 'Violet', hex: '#A855F7' },
  { label: 'Amber', hex: '#F59E0B' },
];

export const DEFAULT_PROFILE_APPEARANCE: ProfileAppearance = {
  accentColor: BRAND,
  layoutStyle: 'classic',
  textStyle: 'default',
  gridColumns: 3,
  visibleTabs: ['posts', 'reels', 'reposts', 'tagged'],
};

export function getProfileAppearance(user: any): ProfileAppearance {
  const raw = user?.profileAppearance || {};
  const validHex = ACCENT_PALETTE.some((p) => p.hex === raw.accentColor)
    ? raw.accentColor
    : BRAND;
  const layoutStyle: LayoutStyle = ['classic', 'compact', 'showcase'].includes(raw.layoutStyle)
    ? raw.layoutStyle
    : 'classic';
  const textStyle: TextStyle = ['default', 'editorial', 'mono'].includes(raw.textStyle)
    ? raw.textStyle
    : 'default';
  const gridColumns: 2 | 3 = raw.gridColumns === 2 ? 2 : 3;
  const visibleTabs: ProfileTabKey[] =
    Array.isArray(raw.visibleTabs) && raw.visibleTabs.length > 0
      ? raw.visibleTabs.filter((t: any) => ['posts', 'reels', 'reposts', 'tagged'].includes(t))
      : ['posts', 'reels', 'reposts', 'tagged'];
  return { accentColor: validHex, layoutStyle, textStyle, gridColumns, visibleTabs };
}

export function validateProfileUrl(rawUrl: string): { ok: boolean; normalized: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, normalized: '', error: 'URL cannot be empty.' };
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) {
      return { ok: false, normalized: candidate, error: 'Enter a valid http(s) website URL.' };
    }
    return { ok: true, normalized: parsed.toString() };
  } catch {
    return { ok: false, normalized: candidate, error: 'Invalid URL format.' };
  }
}

export function uploadCoverToCloudinary(
  uri: string,
  uid: string,
  onProgress: (pct: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const data = new FormData();
    data.append('file', { uri, type: 'image/jpeg', name: `cover_${uid}_${Date.now()}.jpg` } as any);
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
        else reject(new Error(json.error?.message || 'Cover upload failed'));
      } catch {
        reject(new Error('Invalid server response'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during cover upload'));
    xhr.send(data);
  });
}

export async function togglePinPostOnProfile(
  uid: string,
  postId: string,
  currentPinned: string[]
): Promise<{ ok: boolean; error?: string; next: string[] }> {
  const list = Array.isArray(currentPinned) ? currentPinned : [];
  const exists = list.includes(postId);
  if (!exists && list.length >= MAX_PINNED_POSTS) {
    return { ok: false, error: `You can pin up to ${MAX_PINNED_POSTS} posts or reels.`, next: list };
  }
  const next = exists ? list.filter((id) => id !== postId) : [postId, ...list];
  await updateDoc(doc(db, 'users', uid), { pinnedPostIds: next });
  return { ok: true, next };
}

export async function toggleHideGridItem(uid: string, postId: string, hide: boolean) {
  await updateDoc(doc(db, 'users', uid), {
    hiddenGridIds: hide ? arrayUnion(postId) : arrayRemove(postId),
  });
}

export async function saveCustomGridOrder(uid: string, orderedIds: string[]) {
  await updateDoc(doc(db, 'users', uid), { customGridOrder: orderedIds.slice(0, 60) });
}

export async function saveHighlightsOrder(uid: string, highlights: any[]) {
  await updateDoc(doc(db, 'users', uid), { highlights });
}

export async function resetProfileCustomization(
  uid: string,
  scope: 'appearance' | 'layout' | 'grid' | 'cover' | 'all_customization'
) {
  const patch: Record<string, any> = {};
  if (scope === 'appearance' || scope === 'all_customization') {
    patch.profileAppearance = DEFAULT_PROFILE_APPEARANCE;
  }
  if (scope === 'layout' || scope === 'all_customization') {
    patch.showBio = true;
    patch.showLinks = true;
    patch.showPronouns = true;
    patch.showLocation = true;
    patch.showHighlights = true;
    patch.showCover = true;
  }
  if (scope === 'grid' || scope === 'all_customization') {
    patch.customGridOrder = [];
    patch.hiddenGridIds = [];
    patch.pinnedPostIds = [];
  }
  if (scope === 'cover' || scope === 'all_customization') {
    patch.coverUrl = '';
    patch.coverPosition = 'center';
    patch.showCover = false;
  }
  await updateDoc(doc(db, 'users', uid), patch);
}

/**
 * Applies hiddenGridIds, customGridOrder, and pinnedPostIds cleanly
 * without modifying original post timestamps or Feed ordering.
 */
export function buildCustomizedGridList(items: any[], profileUser: any): any[] {
  const hiddenSet = new Set<string>(Array.isArray(profileUser?.hiddenGridIds) ? profileUser.hiddenGridIds : []);
  const pinnedIds: string[] = Array.isArray(profileUser?.pinnedPostIds) ? profileUser.pinnedPostIds : [];
  const customOrder: string[] = Array.isArray(profileUser?.customGridOrder) ? profileUser.customGridOrder : [];

  const visible = items.filter((item) => !hiddenSet.has(item.id));
  const orderMap = new Map<string, number>();
  customOrder.forEach((id, idx) => orderMap.set(id, idx));

  const pinnedSet = new Set(pinnedIds);
  const pinnedList = pinnedIds
    .map((id) => visible.find((x) => x.id === id))
    .filter(Boolean)
    .map((x) => ({ ...x, _isPinned: true }));

  const rest = visible.filter((x) => !pinnedSet.has(x.id));
  if (customOrder.length > 0) {
    rest.sort((a, b) => {
      const ia = orderMap.has(a.id) ? orderMap.get(a.id)! : 99999;
      const ib = orderMap.has(b.id) ? orderMap.get(b.id)! : 99999;
      return ia - ib;
    });
  }
  return [...pinnedList, ...rest];
}

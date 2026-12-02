import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '../config';

export interface GiphyItem {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
  width: number;
  height: number;
  isSticker: boolean;
  source: 'giphy';
}

export interface FlevoraSticker {
  id: string;
  label: string;
  emoji: string;
  bg: string;
  fg: string;
  category: 'Mood' | 'Vibes' | 'Love' | 'Hype';
}

export interface AudiusTrack {
  id: string;
  title: string;
  artist: string;
  handle: string;
  artworkUrl: string;
  streamUrl: string;
  durationSec: number;
  genre: string;
  permalink: string;
  provider: 'audius' | 'flevora_original';
}

export interface UserMediaPrefs {
  recentStickers: string[];
  favStickers: string[];
  recentTracks: AudiusTrack[];
  favTracks: AudiusTrack[];
  searchHistory: { gifs: string[]; music: string[]; stickers: string[] };
}

const EMPTY_PREFS: UserMediaPrefs = {
  recentStickers: [],
  favStickers: [],
  recentTracks: [],
  favTracks: [],
  searchHistory: { gifs: [], music: [], stickers: [] },
};

export const FLEVORA_STICKERS: FlevoraSticker[] = [
  { id: 'fl_fire', label: 'LIT', emoji: '🔥', bg: '#FFEDD5', fg: '#C2410C', category: 'Hype' },
  { id: 'fl_100', label: '100%', emoji: '💯', bg: '#FEE2E2', fg: '#B91C1C', category: 'Hype' },
  { id: 'fl_boom', label: 'BOOM', emoji: '💥', bg: '#FEF3C7', fg: '#B45309', category: 'Hype' },
  { id: 'fl_slay', label: 'SLAY', emoji: '✨', bg: '#F3E8FF', fg: '#7E22CE', category: 'Hype' },
  { id: 'fl_crown', label: 'KING', emoji: '👑', bg: '#FEF9C3', fg: '#A16207', category: 'Hype' },
  { id: 'fl_gg', label: 'OP!', emoji: '🚀', bg: '#DBEAFE', fg: '#1D4ED8', category: 'Hype' },
  { id: 'fl_lol', label: 'HAHA', emoji: '😂', bg: '#FEF3C7', fg: '#92400E', category: 'Mood' },
  { id: 'fl_shock', label: 'OMG', emoji: '😱', bg: '#E0E7FF', fg: '#3730A3', category: 'Mood' },
  { id: 'fl_cry', label: 'MOOD', emoji: '🥹', bg: '#FCE7F3', fg: '#9D174D', category: 'Mood' },
  { id: 'fl_cool', label: 'CHILL', emoji: '😎', bg: '#CCFBF1', fg: '#0F766E', category: 'Mood' },
  { id: 'fl_sleep', label: 'TIRED', emoji: '😴', bg: '#E5E7EB', fg: '#374151', category: 'Mood' },
  { id: 'fl_clap', label: 'WAH!', emoji: '👏', bg: '#DCFCE7', fg: '#15803D', category: 'Mood' },
  { id: 'fl_heart', label: 'LOVE', emoji: '❤️', bg: '#FFE4E6', fg: '#BE123C', category: 'Love' },
  { id: 'fl_hug', label: 'HUGS', emoji: '🫂', bg: '#FAE8FF', fg: '#86198F', category: 'Love' },
  { id: 'fl_kiss', label: 'XOXO', emoji: '😘', bg: '#FCE7F3', fg: '#BE185D', category: 'Love' },
  { id: 'fl_pookie', label: 'CUTIE', emoji: '🎀', bg: '#FFE4E6', fg: '#DB2777', category: 'Love' },
  { id: 'fl_star', label: 'STAR', emoji: '🌟', bg: '#FEF9C3', fg: '#854D0E', category: 'Vibes' },
  { id: 'fl_chai', label: 'CHAI', emoji: '☕', bg: '#F5EFE6', fg: '#78350F', category: 'Vibes' },
  { id: 'fl_music', label: 'VIBES', emoji: '🎧', bg: '#EDE9FE', fg: '#5B21B6', category: 'Vibes' },
  { id: 'fl_night', label: 'NIGHT', emoji: '🌙', bg: '#1E293B', fg: '#F8FAFC', category: 'Vibes' },
  { id: 'fl_sun', label: 'GLOW', emoji: '☀️', bg: '#FEF3C7', fg: '#D97706', category: 'Vibes' },
  { id: 'fl_party', label: 'PARTY', emoji: '🥳', bg: '#DCFCE7', fg: '#166534', category: 'Vibes' },
  { id: 'fl_gm', label: 'GM!', emoji: '🌅', bg: '#FFEDD5', fg: '#9A3412', category: 'Vibes' },
  { id: 'fl_gn', label: 'GN!', emoji: '✨', bg: '#111827', fg: '#FDE047', category: 'Vibes' },
];

export function getGiphyKey(overrideKey?: string): string {
  const envKey = typeof process !== 'undefined' ? (process.env?.EXPO_PUBLIC_GIPHY_API_KEY || '') : '';
  return (overrideKey || envKey || '').trim();
}

export async function fetchGiphyItems(
  kind: 'gifs' | 'stickers',
  queryText: string,
  dataSaver = false,
  overrideKey?: string,
  signal?: AbortSignal
): Promise<{ items: GiphyItem[]; missingKey?: boolean; error?: string }> {
  const key = getGiphyKey(overrideKey);
  if (!key) return { items: [], missingKey: true };

  const q = queryText.trim();
  const base = `https://api.giphy.com/v1/${kind}/${q ? 'search' : 'trending'}`;
  const params = new URLSearchParams({
    api_key: key,
    limit: '24',
    rating: 'pg',
  });
  if (q) params.set('q', q);

  try {
    const res = await fetch(`${base}?${params.toString()}`, { signal });
    if (!res.ok) return { items: [], error: `GIPHY error (${res.status})` };
    const json = await res.json();
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    const items: GiphyItem[] = list
      .map((d) => {
        const imgs = d?.images || {};
        const full = dataSaver
          ? imgs.fixed_width_small?.url || imgs.downsized?.url || imgs.fixed_width?.url
          : imgs.fixed_width?.url || imgs.downsized?.url || imgs.original?.url;
        const prev = imgs.fixed_width_small?.url || imgs.preview_gif?.url || full;
        if (!full) return null;
        return {
          id: String(d.id),
          title: String(d.title || 'GIF'),
          url: String(full),
          previewUrl: String(prev || full),
          width: Number(imgs.fixed_width?.width) || 200,
          height: Number(imgs.fixed_width?.height) || 200,
          isSticker: kind === 'stickers',
          source: 'giphy' as const,
        };
      })
      .filter(Boolean) as GiphyItem[];
    return { items };
  } catch (e: any) {
    if (e?.name === 'AbortError') return { items: [] };
    return { items: [], error: 'Could not reach GIPHY.' };
  }
}

export async function fetchAudiusTracks(
  queryText: string,
  signal?: AbortSignal
): Promise<{ tracks: AudiusTrack[]; error?: string }> {
  const q = queryText.trim();
  const url = q
    ? `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(q)}&limit=25`
    : 'https://api.audius.co/v1/tracks/trending?limit=25';

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return { tracks: [], error: `Music service error (${res.status})` };
    const json = await res.json();
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    const tracks: AudiusTrack[] = list
      .filter((t) => t?.id && t?.title)
      .map((t) => ({
        id: String(t.id),
        title: String(t.title),
        artist: String(t.user?.name || t.user?.handle || 'Artist'),
        handle: String(t.user?.handle || ''),
        artworkUrl: String(t.artwork?.['480x480'] || t.artwork?.['150x150'] || ''),
        streamUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(String(t.id))}/stream`,
        durationSec: Number(t.duration) || 30,
        genre: String(t.genre || 'Music'),
        permalink: t.permalink ? `https://audius.co${t.permalink}` : 'https://audius.co',
        provider: 'audius',
      }));
    return { tracks };
  } catch (e: any) {
    if (e?.name === 'AbortError') return { tracks: [] };
    return { tracks: [], error: 'Could not load music catalog.' };
  }
}

export async function fetchFlevoraOriginalAudios(queryText = ''): Promise<AudiusTrack[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'posts'), where('mediaType', '==', 'video'), orderBy('createdAt', 'desc'), limit(25))
    );
    const q = queryText.trim().toLowerCase();
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as any) }))
      .filter((p) => p.mediaUrl && p.audience !== 'closeFriends' && !p.isArchived && !p.isDeleted && p.status !== 'deleted')
      .map((p) => {
        const uname = p.username || 'creator';
        const title = p.audioTitle || `Original Audio • @${uname}`;
        const thumb = p.coverUrl || (String(p.mediaUrl).includes('/video/upload/') ? String(p.mediaUrl).replace('/video/upload/', '/video/upload/so_0,w_200,c_fill/').replace(/\.(mp4|mov|webm|m4v)(\?.*)?$/i, '.jpg') : '');
        return {
          id: `orig_${p.id}`,
          title,
          artist: `@${uname}`,
          handle: uname,
          artworkUrl: thumb || p.userAvatar || '',
          streamUrl: p.mediaUrl,
          durationSec: Number(p.duration) || 30,
          genre: 'Original Audio',
          permalink: `flevora://reels?startId=${p.id}`,
          provider: 'flevora_original' as const,
        };
      })
      .filter((t) => !q || t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q));
  } catch {
    return [];
  }
}

const prefsKey = (uid: string) => `flevora_media_prefs_${uid}`;

export async function getMediaPrefs(uid: string): Promise<UserMediaPrefs> {
  if (!uid) return EMPTY_PREFS;
  try {
    const raw = await AsyncStorage.getItem(prefsKey(uid));
    if (!raw) return EMPTY_PREFS;
    const p = JSON.parse(raw);
    return {
      recentStickers: Array.isArray(p.recentStickers) ? p.recentStickers : [],
      favStickers: Array.isArray(p.favStickers) ? p.favStickers : [],
      recentTracks: Array.isArray(p.recentTracks) ? p.recentTracks : [],
      favTracks: Array.isArray(p.favTracks) ? p.favTracks : [],
      searchHistory: {
        gifs: Array.isArray(p.searchHistory?.gifs) ? p.searchHistory.gifs : [],
        music: Array.isArray(p.searchHistory?.music) ? p.searchHistory.music : [],
        stickers: Array.isArray(p.searchHistory?.stickers) ? p.searchHistory.stickers : [],
      },
    };
  } catch {
    return EMPTY_PREFS;
  }
}

async function saveMediaPrefs(uid: string, prefs: UserMediaPrefs) {
  if (!uid) return;
  await AsyncStorage.setItem(prefsKey(uid), JSON.stringify(prefs)).catch(() => {});
}

export async function recordRecentSticker(uid: string, stickerId: string): Promise<UserMediaPrefs> {
  const prefs = await getMediaPrefs(uid);
  const next = { ...prefs, recentStickers: [stickerId, ...prefs.recentStickers.filter((x) => x !== stickerId)].slice(0, 16) };
  await saveMediaPrefs(uid, next);
  return next;
}

export async function toggleFavSticker(uid: string, stickerId: string): Promise<UserMediaPrefs> {
  const prefs = await getMediaPrefs(uid);
  const exists = prefs.favStickers.includes(stickerId);
  const favStickers = exists ? prefs.favStickers.filter((x) => x !== stickerId) : [stickerId, ...prefs.favStickers].slice(0, 24);
  const next = { ...prefs, favStickers };
  await saveMediaPrefs(uid, next);
  return next;
}

export async function recordRecentTrack(uid: string, track: AudiusTrack): Promise<UserMediaPrefs> {
  const prefs = await getMediaPrefs(uid);
  const next = { ...prefs, recentTracks: [track, ...prefs.recentTracks.filter((t) => t.id !== track.id)].slice(0, 15) };
  await saveMediaPrefs(uid, next);
  return next;
}

export async function toggleFavTrack(uid: string, track: AudiusTrack): Promise<UserMediaPrefs> {
  const prefs = await getMediaPrefs(uid);
  const exists = prefs.favTracks.some((t) => t.id === track.id);
  const favTracks = exists ? prefs.favTracks.filter((t) => t.id !== track.id) : [track, ...prefs.favTracks].slice(0, 25);
  const next = { ...prefs, favTracks };
  await saveMediaPrefs(uid, next);
  return next;
}

export async function recordSearchHistory(
  uid: string,
  kind: 'gifs' | 'music' | 'stickers',
  queryText: string
): Promise<UserMediaPrefs> {
  const q = queryText.trim();
  const prefs = await getMediaPrefs(uid);
  if (!q) return prefs;
  const cur = prefs.searchHistory[kind] || [];
  const next = {
    ...prefs,
    searchHistory: {
      ...prefs.searchHistory,
      [kind]: [q, ...cur.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8),
    },
  };
  await saveMediaPrefs(uid, next);
  return next;
}

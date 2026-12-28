import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Network from 'expo-network';

export const MAX_BATCH_SELECT = 150;
export const ALBUM_NAME = 'Flevora Downloads';

const WATERMARK_PUBLIC_ID = '1798459011325';

const SETTINGS_KEY = 'flevora_downloads_settings_v1';
const RECORDS_KEY = 'flevora_downloads_records_v1';

export type DownloadQuality = 'saver' | 'standard' | 'hd';

export interface DownloadSettings {
  quality: DownloadQuality;
  dataSaver: boolean;
  wifiOnly: boolean;
}

export interface DownloadedRecord {
  postId: string;
  assetId: string;
  albumName: string;
  username: string;
  caption: string;
  thumbnail: string;
  quality: DownloadQuality;
  sizeBytes: number;
  downloadedAt: number;
}

export type QueueStatus = 'queued' | 'downloading' | 'paused' | 'done' | 'failed' | 'canceled';

export interface DownloadQueueItem {
  postId: string;
  url: string;
  rawUrl: string;
  username: string;
  caption: string;
  thumbnail: string;
  quality: DownloadQuality;
  status: QueueStatus;
  progress: number;
  error?: string;
}

export const DEFAULT_DL_SETTINGS: DownloadSettings = {
  quality: 'saver',
  dataSaver: true,
  wifiOnly: false,
};

const AVG_MB_PER_REEL: Record<DownloadQuality, number> = {
  saver: 3,
  standard: 6.5,
  hd: 14,
};

export function estimateBatchMb(count: number, quality: DownloadQuality): number {
  return Math.round(Math.max(0, count) * AVG_MB_PER_REEL[quality] * 10) / 10;
}

export function formatStorageMb(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export function getDownloadUrl(rawUrl: string, quality: DownloadQuality): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.includes('res.cloudinary.com') && rawUrl.includes('/video/upload/')) {
    if (rawUrl.includes(`l_${WATERMARK_PUBLIC_ID}`)) {
      return rawUrl;
    }
    const transform =
      quality === 'saver'
        ? `w_480,c_limit,q_auto:low,vc_h264,ac_aac/l_${WATERMARK_PUBLIC_ID},w_120,o_38/fl_layer_apply,g_south_east,x_12,y_16/f_mp4/`
        : quality === 'standard'
          ? `w_720,c_limit,q_auto:good,vc_h264,ac_aac/l_${WATERMARK_PUBLIC_ID},w_165,o_38/fl_layer_apply,g_south_east,x_16,y_20/f_mp4/`
          : `vc_h264,ac_aac/l_${WATERMARK_PUBLIC_ID},w_210,o_38/fl_layer_apply,g_south_east,x_20,y_24/f_mp4/`;
    return rawUrl.replace('/video/upload/', `/video/upload/${transform}`);
  }
  return rawUrl;
}

export async function loadDownloadSettings(): Promise<DownloadSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_DL_SETTINGS;
    return { ...DEFAULT_DL_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_DL_SETTINGS;
  }
}

export async function saveDownloadSettings(s: DownloadSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {}
}

export async function loadDownloadRecords(): Promise<Record<string, DownloadedRecord>> {
  try {
    const raw = await AsyncStorage.getItem(RECORDS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export async function saveDownloadRecords(records: Record<string, DownloadedRecord>): Promise<void> {
  try {
    await AsyncStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {}
}

export async function isOnWifiConnection(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    if (!state.isConnected) return false;
    return state.type === Network.NetworkStateType.WIFI;
  } catch {
    return false;
  }
}

export async function ensureGalleryPermission(): Promise<boolean> {
  try {
    const current = await MediaLibrary.getPermissionsAsync();
    if (current.granted) return true;
    const req = await MediaLibrary.requestPermissionsAsync();
    return Boolean(req.granted);
  } catch {
    return false;
  }
}

export async function saveTempFileToFlevoraAlbum(localUri: string): Promise<string> {
  const info = await FileSystem.getInfoAsync(localUri);
  if (!info.exists || (info.size || 0) < 1024) {
    try {
      await FileSystem.deleteAsync(localUri, { idempotent: true });
    } catch {}
    throw new Error('Downloaded video file is empty or incomplete.');
  }
  const asset = await MediaLibrary.createAssetAsync(localUri);
  try {
    const existingAlbum = await MediaLibrary.getAlbumAsync(ALBUM_NAME);
    if (existingAlbum) {
      await MediaLibrary.addAssetsToAlbumAsync([asset], existingAlbum, false);
    } else {
      await MediaLibrary.createAlbumAsync(ALBUM_NAME, asset, false);
    }
  } catch {
    // Asset is still saved in Gallery even if album move fails on restricted OEMs
  } finally {
    try {
      await FileSystem.deleteAsync(localUri, { idempotent: true });
    } catch {}
  }
  return asset.id;
}

export async function deleteGalleryAssets(assetIds: string[]): Promise<boolean> {
  if (!assetIds.length) return true;
  try {
    return await MediaLibrary.deleteAssetsAsync(assetIds);
  } catch {
    return false;
  }
}

export function buildTempReelPath(postId: string): string {
  const safeId = postId.replace(/[^a-zA-Z0-9_-]/g, '');
  const base = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
  return `${base}flevora_dl_${safeId}_${Date.now()}.mp4`;
}

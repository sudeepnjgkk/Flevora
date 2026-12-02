import type { Lang } from './i18n';

export type PreloadLifecycleState =
  | 'not_requested'
  | 'eligible'
  | 'preloading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'cancelled'
  | 'failed'
  | 'evicted';

export interface VideoPolicy {
  dataSaverEnabled: boolean;
  wifiOnlyAutoplay: boolean;
  lowerQualityPreviews: boolean;
  preloadWindow: 0 | 1;
  maxConcurrentPreloads: 0 | 1;
  autoplayAllowed: boolean;
  preferLiteQuality: boolean;
}

const preloadStates = new Map<string, PreloadLifecycleState>();
const MAX_TRACKED = 60;

export function trackVideoPreloadState(key: string, state: PreloadLifecycleState) {
  if (!key) return;
  if (preloadStates.size >= MAX_TRACKED && !preloadStates.has(key)) {
    const firstKey = preloadStates.keys().next().value;
    if (firstKey) preloadStates.delete(firstKey);
  }
  preloadStates.set(key, state);
}

export function getVideoPreloadState(key: string): PreloadLifecycleState {
  return preloadStates.get(key) || 'not_requested';
}

export function clearVideoPreloadStates() {
  preloadStates.clear();
}

export function resolveVideoPolicy(me: any, isOffline = false): VideoPolicy {
  const dataSaverEnabled = Boolean(me?.dataSaverEnabled);
  const wifiOnlyAutoplay = Boolean(me?.wifiOnlyAutoplay);
  const lowerQualityPreviews = Boolean(me?.lowerQualityPreviews);

  if (isOffline || dataSaverEnabled) {
    return {
      dataSaverEnabled,
      wifiOnlyAutoplay,
      lowerQualityPreviews,
      preloadWindow: 0,
      maxConcurrentPreloads: 0,
      autoplayAllowed: false,
      preferLiteQuality: true,
    };
  }

  if (wifiOnlyAutoplay) {
    return {
      dataSaverEnabled: false,
      wifiOnlyAutoplay: true,
      lowerQualityPreviews,
      preloadWindow: 0,
      maxConcurrentPreloads: 0,
      autoplayAllowed: false,
      preferLiteQuality: lowerQualityPreviews,
    };
  }

  return {
    dataSaverEnabled: false,
    wifiOnlyAutoplay: false,
    lowerQualityPreviews,
    preloadWindow: 1,
    maxConcurrentPreloads: 1,
    autoplayAllowed: true,
    preferLiteQuality: lowerQualityPreviews,
  };
}

export function getOptimizedVideoUrl(rawUrl: string, preferLite: boolean): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (!preferLite) return rawUrl;
  if (
    rawUrl.includes('res.cloudinary.com') &&
    rawUrl.includes('/video/upload/') &&
    !rawUrl.includes('/video/upload/q_') &&
    !rawUrl.includes('/video/upload/w_')
  ) {
    return rawUrl.replace('/video/upload/', '/video/upload/q_auto:eco,w_720,c_limit/');
  }
  return rawUrl;
}

export function getVideoPosterUrl(post: any, lowerQualityPreviews: boolean): string {
  if (post?.coverUrl) return post.coverUrl;
  if (post?.thumbnailUrl) return post.thumbnailUrl;
  const raw = post?.mediaUrl || (Array.isArray(post?.media) ? post.media[0] : '') || '';
  if (!raw) return '';
  if (raw.includes('res.cloudinary.com') && raw.includes('/video/upload/')) {
    const tf = lowerQualityPreviews ? 'so_0,w_360,q_auto:eco,c_fill' : 'so_0,w_640,q_auto,c_fill';
    return raw
      .replace('/video/upload/', `/video/upload/${tf}/`)
      .replace(/\.(mp4|mov|webm|m4v)(\?.*)?$/i, '.jpg');
  }
  return '';
}

const VIDEO_STRINGS = {
  English: {
    tapToPlay: 'Data Saver • Tap to play',
    videoFailed: 'Video failed to load',
    retry: 'Retry',
    offlineMsg: 'Connection issue • Tap to retry',
  },
  Hindi: {
    tapToPlay: 'डेटा सेवर • चलाने के लिए टैप करें',
    videoFailed: 'वीडियो लोड नहीं हो सका',
    retry: 'फिर से कोशिश करें',
    offlineMsg: 'नेटवर्क समस्या • पुनः प्रयास करें',
  },
  Hinglish: {
    tapToPlay: 'Data Saver • Play karne ke liye tap karein',
    videoFailed: 'Video load nahi ho paya',
    retry: 'Retry Karo',
    offlineMsg: 'Network issue • Tap to retry',
  },
};

export function videoT(lang: Lang) {
  return VIDEO_STRINGS[lang] || VIDEO_STRINGS.English;
}

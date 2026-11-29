import {
  addDoc, collection, deleteDoc, doc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { db } from '../config';

export type AccountType = 'personal' | 'creator' | 'business';
export type DateRangeKey = '7d' | '14d' | '30d' | '90d';

export const PROFESSIONAL_CATEGORIES = [
  'Creator', 'Digital Creator', 'Video Creator', 'Artist', 'Photographer',
  'Blogger', 'Personal Blog', 'Gamer', 'Education', 'Entertainment',
  'Music & Audio', 'Fitness & Wellness', 'Food & Cooking', 'Travel',
  'Fashion & Beauty', 'Tech & Software', 'Business', 'Product/Service',
  'Entrepreneur', 'Community', 'Nonprofit', 'Sports',
] as const;

export const DATE_RANGES: { key: DateRangeKey; label: string; days: number }[] = [
  { key: '7d', label: 'Last 7 days', days: 7 },
  { key: '14d', label: 'Last 14 days', days: 14 },
  { key: '30d', label: 'Last 30 days', days: 30 },
  { key: '90d', label: 'Last 90 days', days: 90 },
];

export interface ScheduledSlot {
  id: string;
  title: string;
  contentType: 'post' | 'reel' | 'story';
  scheduledForMs: number;
  notes: string;
  status: 'reminder_only' | 'cancelled';
  createdAt?: any;
}

export function getItemTimeMs(item: any): number {
  if (typeof item?.createdAtMs === 'number') return item.createdAtMs;
  if (item?.createdAt?.toMillis) return item.createdAt.toMillis();
  if (item?.createdAt?.seconds) return item.createdAt.seconds * 1000;
  return 0;
}

export function getInteractionsCount(item: any): number {
  const likes = Array.isArray(item?.likes) ? item.likes.length : 0;
  const comments = typeof item?.commentsCount === 'number' ? item.commentsCount : (Array.isArray(item?.comments) ? item.comments.length : 0);
  const reposts = Array.isArray(item?.reposts) ? item.reposts.length : 0;
  const shares = typeof item?.sharesCount === 'number' ? item.sharesCount : 0;
  return likes + comments + reposts + shares;
}

export function getViewsCount(item: any): number {
  if (typeof item?.views === 'number') return item.views;
  if (Array.isArray(item?.viewers)) return item.viewers.length;
  return 0;
}

export function computeDashboardAnalytics(
  posts: any[],
  stories: any[],
  user: any,
  rangeKey: DateRangeKey
) {
  const days = DATE_RANGES.find((r) => r.key === rangeKey)?.days || 30;
  const now = Date.now();
  const startMs = now - days * 86400000;
  const prevStartMs = startMs - days * 86400000;

  const allItems = [
    ...posts.map((p) => ({ ...p, _kind: p.mediaType === 'video' ? 'reel' : 'post' })),
    ...stories.map((s) => ({ ...s, _kind: 'story' })),
  ];

  const curItems = allItems.filter((i) => getItemTimeMs(i) >= startMs);
  const prevItems = allItems.filter((i) => {
    const t = getItemTimeMs(i);
    return t >= prevStartMs && t < startMs;
  });

  const sumMetrics = (arr: any[]) => {
    let views = 0;
    let likes = 0;
    let comments = 0;
    let reposts = 0;
    let shares = 0;
    arr.forEach((i) => {
      views += getViewsCount(i);
      likes += Array.isArray(i.likes) ? i.likes.length : 0;
      comments += typeof i.commentsCount === 'number' ? i.commentsCount : (Array.isArray(i.comments) ? i.comments.length : 0);
      reposts += Array.isArray(i.reposts) ? i.reposts.length : 0;
      shares += typeof i.sharesCount === 'number' ? i.sharesCount : 0;
    });
    const interactions = likes + comments + reposts + shares;
    const engagementRate = views > 0 ? Number(((interactions / views) * 100).toFixed(1)) : null;
    return { views, likes, comments, reposts, shares, interactions, engagementRate, count: arr.length };
  };

  const current = sumMetrics(curItems);
  const previous = sumMetrics(prevItems);

  const pctDelta = (curVal: number, prevVal: number): number | null => {
    if (prevVal <= 0) return null;
    return Number((((curVal - prevVal) / prevVal) * 100).toFixed(1));
  };

  // Daily chart buckets (up to last 7 readable bars inside selected window)
  const bucketCount = 7;
  const bucketSpan = (days * 86400000) / bucketCount;
  const chart = Array.from({ length: bucketCount }, (_, idx) => {
    const bStart = startMs + idx * bucketSpan;
    const bEnd = bStart + bucketSpan;
    const slice = curItems.filter((i) => {
      const t = getItemTimeMs(i);
      return t >= bStart && t < bEnd;
    });
    const d = new Date(bEnd);
    return {
      label: `${d.getDate()}/${d.getMonth() + 1}`,
      views: slice.reduce((acc, x) => acc + getViewsCount(x), 0),
      interactions: slice.reduce((acc, x) => acc + getInteractionsCount(x), 0),
    };
  });

  const followersCount = Array.isArray(user?.followers) ? user.followers.length : 0;
  const followingCount = Array.isArray(user?.following) ? user.following.length : 0;
  const followersSet = new Set(Array.isArray(user?.followers) ? user.followers : []);
  const mutualFriendsCount = (Array.isArray(user?.following) ? user.following : []).filter((id: string) => followersSet.has(id)).length;

  return {
    current,
    previous,
    viewsDeltaPct: pctDelta(current.views, previous.views),
    interactionsDeltaPct: pctDelta(current.interactions, previous.interactions),
    chart,
    followersCount,
    followingCount,
    mutualFriendsCount,
    postsCount: posts.filter((p) => p.mediaType !== 'video' && !p.isArchived).length,
    reelsCount: posts.filter((p) => p.mediaType === 'video' && !p.isArchived).length,
    storiesCount: stories.length,
  };
}

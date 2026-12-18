import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, Image,
  ActivityIndicator, RefreshControl, Keyboard, ScrollView, BackHandler, Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { collection, doc, getDocs, limit, onSnapshot, query, where, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from '../constants/theme';
import { ExplorePostModal } from '../constants/ExplorePostModal';
import { AccountRow, ExploreSkeleton, ExploreTile, HighlightedText } from '../constants/SearchExploreViews';
import {
  ExploreFeedTab, SearchTab, canViewAccount, canViewPost, clearSearchHistoryAll,
  dismissCreatorBackend, extractRealHashtags, extractRealPlaces, fetchExploreBackendFeed,
  fetchExplorePostsPage, fetchHashtagBackend, fetchHashtagPostsPage, fetchReelsPage,
  fetchSuggestedCreatorsBackend, loadSearchHistory, removeSearchHistoryItem,
  saveSearchHistory, scorePostMatch, searchAccounts, searchExploreBackend, toggleFollowUser,
} from '../constants/searchHelpers';
import { canViewChannel, getChannelRole, joinChannelIdempotent } from '../constants/broadcastCapabilities';
import { BroadcastRoomModal } from '../constants/BroadcastRoomModal';
import { BroadcastChannelsHub } from '../constants/BroadcastChannelsHub';
import { LiveDiscoveryModal } from '../constants/LiveDiscoveryModal';
import { useTabFocused } from '../constants/CustomTabBar';

const EXPLORE_STRINGS: Record<string, Record<string, string>> = {
  en: {
    placeholder: 'Search people, channels, posts...', forYou: 'For You', trending: 'Trending',
    reels: 'Reels', recent: 'Recent', clearAll: 'Clear All', trendingSearch: 'Trending Searches',
    suggested: 'Suggested for you', follow: 'Follow', following: 'Following', requested: 'Requested',
    popular: 'Popular', recentSort: 'Recent', related: 'Related Tags', mutual: 'mutual',
  },
  hi: {
    placeholder: 'लोग, चैनल, पोस्ट खोजें...', forYou: 'आपके लिए', trending: 'ट्रेंडिंग',
    reels: 'रील्स', recent: 'हाल की खोज', clearAll: 'सब हटाएं', trendingSearch: 'ट्रेंडिंग खोज',
    suggested: 'आपके लिए सुझाव', follow: 'फॉलो', following: 'फॉलोइंग', requested: 'अनुरोध भेजा',
    popular: 'लोकप्रिय', recentSort: 'नवीनतम', related: 'संबंधित टैग्स', mutual: 'म्यूचुअल',
  },
  hinglish: {
    placeholder: 'Log, channels, posts search karein...', forYou: 'For You', trending: 'Trending',
    reels: 'Reels', recent: 'Recent', clearAll: 'Clear All', trendingSearch: 'Trending Searches',
    suggested: 'Suggested for you', follow: 'Follow', following: 'Following', requested: 'Requested',
    popular: 'Popular', recentSort: 'Recent', related: 'Related Tags', mutual: 'mutual',
  },
};

function GlossySlidingTabs<T extends string>({
  tabs,
  activeKey,
  onSelect,
  isDark,
  mutedColor,
  scrollable = false,
  fontSize = 12,
  padH = 14,
  padV = 7,
  gap = 8,
  containerStyle,
  contentStyle,
}: {
  tabs: ReadonlyArray<{ key: T; label: string }>;
  activeKey: T;
  onSelect: (key: T) => void;
  isDark: boolean;
  mutedColor: string;
  scrollable?: boolean;
  fontSize?: number;
  padH?: number;
  padV?: number;
  gap?: number;
  containerStyle?: any;
  contentStyle?: any;
}) {
  const layoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const scrollRef = useRef<ScrollView>(null);
  const pillX = useRef(new Animated.Value(0)).current;
  const pillW = useRef(new Animated.Value(0)).current;
  const hasInitRef = useRef(false);
  const [, setMeasureTick] = useState(0);

  const animateTo = useCallback((key: string, instant = false) => {
    const l = layoutsRef.current[key];
    if (!l || l.width <= 0) return;
    if (instant || !hasInitRef.current) {
      hasInitRef.current = true;
      pillX.setValue(l.x);
      pillW.setValue(l.width);
    } else {
      Animated.parallel([
        Animated.spring(pillX, {
          toValue: l.x,
          useNativeDriver: false,
          tension: 120,
          friction: 15,
        }),
        Animated.spring(pillW, {
          toValue: l.width,
          useNativeDriver: false,
          tension: 120,
          friction: 15,
        }),
      ]).start();
    }
    if (scrollable && scrollRef.current) {
      scrollRef.current.scrollTo({ x: Math.max(0, l.x - 40), animated: !instant });
    }
  }, [pillX, pillW, scrollable]);

  useEffect(() => {
    animateTo(activeKey);
  }, [activeKey, animateTo]);

  const glossyBg = isDark ? 'rgba(217, 255, 54, 0.24)' : 'rgba(217, 255, 54, 0.42)';
  const glossyBorder = isDark ? 'rgba(217, 255, 54, 0.50)' : 'rgba(155, 205, 0, 0.50)';
  const glossySheen = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.70)';

  const innerRow = (
    <View style={[styles.glossyTrack, { gap }, contentStyle]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glossyPill,
          {
            backgroundColor: glossyBg,
            borderColor: glossyBorder,
            transform: [{ translateX: pillX }],
            width: pillW,
          },
        ]}
      >
        <View style={[styles.glossyPillSheen, { backgroundColor: glossySheen }]} />
      </Animated.View>
      {tabs.map((tb) => {
        const active = activeKey === tb.key;
        return (
          <TouchableOpacity
            key={tb.key}
            activeOpacity={0.78}
            onPress={() => onSelect(tb.key)}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              const prev = layoutsRef.current[tb.key];
              if (!prev || Math.abs(prev.x - x) > 0.5 || Math.abs(prev.width - width) > 0.5) {
                layoutsRef.current[tb.key] = { x, width };
                if (tb.key === activeKey) animateTo(activeKey, !hasInitRef.current);
                setMeasureTick((v) => v + 1);
              }
            }}
            style={[styles.glossyTabBtn, { paddingHorizontal: padH, paddingVertical: padV }]}
          >
            <Text
              style={{
                color: active ? (isDark ? BRAND : '#111827') : mutedColor,
                fontWeight: active ? '800' : '600',
                fontSize,
              }}
            >
              {tb.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  if (scrollable) {
    return (
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={containerStyle}
        contentContainerStyle={{ paddingHorizontal: 12, alignItems: 'center' }}
      >
        {innerRow}
      </ScrollView>
    );
  }
  return <View style={containerStyle}>{innerRow}</View>;
}

export default function ExploreScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const { c, isDark } = useTheme();
  const myUid = auth.currentUser?.uid || '';
  const tabFocused = useTabFocused(3);
  const isExploreFocused = tabFocused === null ? true : tabFocused === 3;

  const [me, setMe] = useState<any>(null);
  const [feedTab, setFeedTab] = useState<ExploreFeedTab>('for_you');
  const [queryText, setQueryText] = useState(params.q || '');
  const [submittedQuery, setSubmittedQuery] = useState(params.q || '');
  const [isFocused, setIsFocused] = useState(false);
  const [activeTab, setActiveTab] = useState<SearchTab | 'channels'>('top');
  const [history, setHistory] = useState<string[]>([]);

  const [explorePosts, setExplorePosts] = useState<any[]>([]);
  const [exploreCursor, setExploreCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [backendCursor, setBackendCursor] = useState<string | null>(null);
  const [exploreHasMore, setExploreHasMore] = useState(true);
  const [exploreLoading, setExploreLoading] = useState(true);
  const [exploreMoreLoading, setExploreMoreLoading] = useState(false);
  const [exploreError, setExploreError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [userCache, setUserCache] = useState<Record<string, any>>({});
  const [backendCreators, setBackendCreators] = useState<any[]>([]);
  const [backendTags, setBackendTags] = useState<{ tag: string; count: number }[]>([]);
  const [suggestUsers, setSuggestUsers] = useState<any[]>([]);
  const [searchUsers, setSearchUsers] = useState<any[]>([]);
  const [searchPostsRes, setSearchPostsRes] = useState<any[] | null>(null);
  const [searchReels, setSearchReels] = useState<any[]>([]);
  const [searchTagsRes, setSearchTagsRes] = useState<{ tag: string; count: number }[] | null>(null);
  const [searchPlacesRes, setSearchPlacesRes] = useState<{ place: string; count: number }[] | null>(null);
  const [publicChannels, setPublicChannels] = useState<any[]>([]);
  const [activeCh, setActiveCh] = useState<any>(null);
  const [hubOpen, setHubOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [drillMode, setDrillMode] = useState<{ type: 'tag' | 'place'; value: string } | null>(null);
  const [tagSort, setTagSort] = useState<'popular' | 'recent'>('popular');
  const [relatedTags, setRelatedTags] = useState<{ tag: string; count: number }[]>([]);
  const [drillPosts, setDrillPosts] = useState<any[]>([]);
  const [drillCursor, setDrillCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [drillHasMore, setDrillHasMore] = useState(false);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillError, setDrillError] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<any | null>(null);
  const reqIdRef = useRef(0);

  const t = EXPLORE_STRINGS[me?.language || 'en'] || EXPLORE_STRINGS.en;

  useEffect(() => {
    if (params.q) { setQueryText(params.q); runSubmitSearch(params.q); }
  }, [params.q]);

  useEffect(() => {
    loadSearchHistory(myUid).then(setHistory);
    if (!myUid) return;
    return onSnapshot(doc(db, 'users', myUid), (s) => { if (s.exists()) setMe({ id: s.id, ...s.data() }); });
  }, [myUid]);

  useEffect(() => {
    if (!isExploreFocused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (drillMode) {
        setDrillMode(null);
        return true;
      }
      if (submittedQuery || isFocused) {
        setIsFocused(false);
        setQueryText('');
        setSubmittedQuery('');
        setSearchError(null);
        Keyboard.dismiss();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isExploreFocused, drillMode, submittedQuery, isFocused]);

  const loadInitialExplore = useCallback(async (tabOverride?: ExploreFeedTab) => {
    const useTab = tabOverride || feedTab;
    setExploreLoading(true);
    setExploreError(null);
    try {
      const [chRes, backendRes, creatorsSettled] = await Promise.allSettled([
        getDocs(query(collection(db, 'channels'), where('visibility', '==', 'public'), limit(30))),
        fetchExploreBackendFeed(useTab, '', null, 18),
        fetchSuggestedCreatorsBackend(12),
      ]);

      if (chRes.status === 'fulfilled' && chRes.value) {
        setPublicChannels(chRes.value.docs.map((d) => ({ id: d.id, ...d.data() })));
      }
      const backendFeed = backendRes.status === 'fulfilled' ? backendRes.value : null;
      const creatorsRes = creatorsSettled.status === 'fulfilled' ? creatorsSettled.value : null;

      if (creatorsRes?.creators?.length) {
        setBackendCreators(creatorsRes.creators);
        const cMap: Record<string, any> = {};
        creatorsRes.creators.forEach((u: any) => { cMap[u.id] = u; });
        setUserCache((prev) => ({ ...prev, ...cMap }));
      }

      if (backendFeed?.ok && Array.isArray(backendFeed.items)) {
        const uMap: Record<string, any> = {};
        backendFeed.items.forEach((p: any) => { if (p.author?.id) uMap[p.author.id] = p.author; });
        setUserCache((prev) => ({ ...prev, ...uMap }));
        setExplorePosts(backendFeed.items);
        setBackendCursor(backendFeed.nextCursor || null);
        setExploreCursor(null);
        setExploreHasMore(Boolean(backendFeed.hasMore));
        setBackendTags(Array.isArray(backendFeed.trendingTags) ? backendFeed.trendingTags : []);
      } else {
        const [pageRes, usersRes] = await Promise.allSettled([
          useTab === 'reels' ? fetchReelsPage(null, 18) : fetchExplorePostsPage(null, 18),
          searchAccounts('', 30),
        ]);
        const users = usersRes.status === 'fulfilled' ? usersRes.value : [];
        const uMap: Record<string, any> = {};
        users.forEach((u) => { uMap[u.id] = u; });
        setUserCache((prev) => ({ ...prev, ...uMap }));

        if (pageRes.status === 'fulfilled') {
          let items = pageRes.value.items;
          if (useTab === 'trending') {
            items = [...items].sort((a, b) => {
              const scoreA = (Array.isArray(a.likes) ? a.likes.length : 0) * 2 + (a.commentsCount || 0) * 3 + (a.views || 0) * 0.1;
              const scoreB = (Array.isArray(b.likes) ? b.likes.length : 0) * 2 + (b.commentsCount || 0) * 3 + (b.views || 0) * 0.1;
              return scoreB - scoreA;
            });
          }
          setExplorePosts(items);
          setExploreCursor(pageRes.value.lastDoc);
          setBackendCursor(null);
          setExploreHasMore(pageRes.value.hasMore);
        } else if (users.length === 0) {
          setExploreError('Could not load Explore right now. Check your connection.');
        }
      }
    } catch {
      setExploreError('Could not load Explore right now. Check your connection.');
    } finally {
      setExploreLoading(false);
      setRefreshing(false);
    }
  }, [feedTab]);

  useEffect(() => { loadInitialExplore(feedTab); }, [feedTab]);

  const loadMoreExplore = async () => {
    if (exploreMoreLoading || !exploreHasMore) return;
    setExploreMoreLoading(true);
    try {
      if (backendCursor) {
        const res = await fetchExploreBackendFeed(feedTab, '', backendCursor, 18);
        if (res?.items) {
          setExplorePosts((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            return [...prev, ...res.items!.filter((x: any) => !seen.has(x.id))];
          });
          setBackendCursor(res.nextCursor || null);
          setExploreHasMore(Boolean(res.hasMore));
        }
      } else if (exploreCursor) {
        const page = feedTab === 'reels' ? await fetchReelsPage(exploreCursor, 18) : await fetchExplorePostsPage(exploreCursor, 18);
        setExplorePosts((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...page.items.filter((x) => !seen.has(x.id))];
        });
        setExploreCursor(page.lastDoc);
        setExploreHasMore(page.hasMore);
      }
    } catch {} finally { setExploreMoreLoading(false); }
  };

  useEffect(() => {
    const clean = queryText.trim();
    if (!clean || submittedQuery === clean) { if (!clean) setSuggestUsers([]); return; }
    const currentId = ++reqIdRef.current;
    const timer = setTimeout(async () => {
      try {
        const users = await searchAccounts(clean, 8);
        if (reqIdRef.current !== currentId) return;
        const uMap: Record<string, any> = {};
        users.forEach((u) => { uMap[u.id] = u; });
        setUserCache((prev) => ({ ...prev, ...uMap }));
        setSuggestUsers(users.filter((u) => canViewAccount(u, me, myUid)).slice(0, 6));
      } catch {}
    }, 300);
    return () => clearTimeout(timer);
  }, [queryText, submittedQuery, me, myUid]);

  const runSubmitSearch = async (rawTerm: string) => {
    const clean = rawTerm.trim();
    if (!clean) return;
    Keyboard.dismiss(); setIsFocused(false); setDrillMode(null);
    setSubmittedQuery(clean); setQueryText(clean);
    setSearchLoading(true); setSearchError(null);
    const currentId = ++reqIdRef.current;
    setHistory(await saveSearchHistory(myUid, clean));
    try {
      const apiRes = await searchExploreBackend(clean, 18).catch(() => null);
      if (reqIdRef.current !== currentId) return;
      if (apiRes?.ok) {
        const uMap: Record<string, any> = {};
        (apiRes.accounts || []).forEach((u: any) => { uMap[u.id] = u; });
        (apiRes.posts || []).forEach((p: any) => { if (p.author?.id) uMap[p.author.id] = p.author; });
        setUserCache((prev) => ({ ...prev, ...uMap }));
        setSearchUsers(apiRes.accounts || []);
        setSearchPostsRes(apiRes.posts || []);
        setSearchReels(apiRes.reels || []);
        setSearchTagsRes(apiRes.hashtags || []);
        setSearchPlacesRes(apiRes.places || []);
      } else {
        setSearchPostsRes(null); setSearchTagsRes(null); setSearchPlacesRes(null);
        const [usersRes, reelsRes, postsRes] = await Promise.allSettled([
          searchAccounts(clean, 25),
          fetchReelsPage(null, 24),
          explorePosts.length === 0 ? fetchExplorePostsPage(null, 24) : Promise.resolve(null),
        ]);
        if (reqIdRef.current !== currentId) return;
        const users = usersRes.status === 'fulfilled' ? usersRes.value : [];
        const reelsItems = reelsRes.status === 'fulfilled' ? reelsRes.value.items : [];
        if (postsRes.status === 'fulfilled' && postsRes.value?.items?.length) {
          setExplorePosts((prev) => (prev.length > 0 ? prev : postsRes.value!.items));
        }
        const uMap: Record<string, any> = {};
        users.forEach((u) => { uMap[u.id] = u; });
        setUserCache((prev) => ({ ...prev, ...uMap }));
        setSearchUsers(users);
        setSearchReels(reelsItems);
        if (usersRes.status === 'rejected' && reelsRes.status === 'rejected') {
          setSearchError('Search failed. Please try again.');
        }
      }
    } catch {
      if (reqIdRef.current === currentId) setSearchError('Search failed. Please try again.');
    } finally {
      if (reqIdRef.current === currentId) setSearchLoading(false);
    }
  };
  const openHashtagView = async (rawTag: string, sortOverride?: 'popular' | 'recent') => {
    const norm = rawTag.trim().toLowerCase().startsWith('#') ? rawTag.trim().toLowerCase() : `#${rawTag.trim().toLowerCase()}`;
    const useSort = sortOverride || tagSort;
    setDrillMode({ type: 'tag', value: norm }); setDrillLoading(true); setDrillError(null);
    try {
      const apiRes = await fetchHashtagBackend(norm, useSort, 24).catch(() => null);
      if (apiRes?.ok) {
        const uMap: Record<string, any> = {};
        (apiRes.items || []).forEach((p: any) => { if (p.author?.id) uMap[p.author.id] = p.author; });
        setUserCache((prev) => ({ ...prev, ...uMap }));
        setDrillPosts(apiRes.items || []);
        setRelatedTags(apiRes.relatedTags || []);
        setDrillCursor(null); setDrillHasMore(false);
      } else {
        const page = await fetchHashtagPostsPage(norm, null, 18);
        setDrillPosts(page.items); setRelatedTags([]);
        setDrillCursor(page.lastDoc); setDrillHasMore(page.hasMore);
      }
    } catch { setDrillError('Failed to load hashtag posts.'); } finally { setDrillLoading(false); }
  };

  const loadMoreHashtag = async () => {
    if (!drillMode || drillMode.type !== 'tag' || drillLoading || !drillHasMore || !drillCursor) return;
    const page = await fetchHashtagPostsPage(drillMode.value, drillCursor, 18);
    setDrillPosts((prev) => { const seen = new Set(prev.map((x) => x.id)); return [...prev, ...page.items.filter((x) => !seen.has(x.id))]; });
    setDrillCursor(page.lastDoc); setDrillHasMore(page.hasMore);
  };

  const openPlaceView = (place: string) => {
    setDrillMode({ type: 'place', value: place }); setDrillError(null); setDrillHasMore(false); setRelatedTags([]);
    setDrillPosts(authorizedExplorePosts.filter((p) => (p.location || '').trim().toLowerCase() === place.toLowerCase()));
  };

  const authorizedExplorePosts = useMemo(() => explorePosts.filter((p) => canViewPost(p, userCache[p.uid], me, myUid)), [explorePosts, userCache, me, myUid]);
  const trendingTags = useMemo(() => (backendTags.length > 0 ? backendTags.slice(0, 10) : extractRealHashtags(authorizedExplorePosts).slice(0, 10)), [backendTags, authorizedExplorePosts]);
  const allPlaces = useMemo(() => extractRealPlaces(authorizedExplorePosts), [authorizedExplorePosts]);
  const suggestedCreators = useMemo(() => {
    const following: string[] = Array.isArray(me?.following) ? me.following : [];
    const base = backendCreators.length > 0 ? backendCreators : Object.values(userCache);
    return base.filter((u) => u.id !== myUid && !following.includes(u.id) && canViewAccount(u, me, myUid)).slice(0, 12);
  }, [backendCreators, userCache, me, myUid]);

  const qLower = submittedQuery.trim().toLowerCase();
  const matchedAccounts = useMemo(() => searchUsers.filter((u) => canViewAccount(u, me, myUid)), [searchUsers, me, myUid]);
  const matchedChannels = useMemo(() => publicChannels.filter((ch) => canViewChannel(ch, myUid, me) && ((ch.name || '').toLowerCase().includes(qLower) || (ch.description || '').toLowerCase().includes(qLower) || (ch.ownerUsername || '').toLowerCase().includes(qLower) || (ch.category || '').toLowerCase().includes(qLower))), [publicChannels, myUid, me, qLower]);
  const matchedPosts = useMemo(() => searchPostsRes ?? authorizedExplorePosts.map((p) => ({ post: p, score: scorePostMatch(p, qLower) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.post), [searchPostsRes, authorizedExplorePosts, qLower]);
  const matchedReels = useMemo(() => searchReels.filter((p) => canViewPost(p, userCache[p.uid], me, myUid)), [searchReels, userCache, me, myUid]);
  const matchedTags = useMemo(() => searchTagsRes ?? extractRealHashtags(authorizedExplorePosts, qLower), [searchTagsRes, authorizedExplorePosts, qLower]);
  const matchedPlaces = useMemo(() => searchPlacesRes ?? extractRealPlaces(authorizedExplorePosts, qLower), [searchPlacesRes, authorizedExplorePosts, qLower]);

  const tabs: { key: SearchTab | 'channels'; label: string }[] = useMemo(() => {
    const base: { key: SearchTab | 'channels'; label: string }[] = [
      { key: 'top', label: 'Top' }, { key: 'accounts', label: 'Accounts' }, { key: 'channels', label: 'Channels' },
      { key: 'posts', label: 'Posts' }, { key: 'reels', label: 'Reels' }, { key: 'tags', label: 'Tags' },
    ];
    if (allPlaces.length > 0 || (searchPlacesRes && searchPlacesRes.length > 0)) base.push({ key: 'places', label: 'Places' });
    return base;
  }, [allPlaces.length, searchPlacesRes]);

  const feedTabItems = useMemo(() => [
    { key: 'for_you' as ExploreFeedTab, label: t.forYou },
    { key: 'trending' as ExploreFeedTab, label: t.trending },
    { key: 'reels' as ExploreFeedTab, label: t.reels },
  ], [t.forYou, t.trending, t.reels]);

  const clearAllInput = () => { setQueryText(''); setSubmittedQuery(''); setDrillMode(null); setSearchError(null); };

  if (drillMode) {
    const safeDrillPosts = drillPosts.filter((p) => canViewPost(p, userCache[p.uid], me, myUid));
    return (
      <View style={[styles.container, { backgroundColor: c.background }]}>
        <View style={[styles.drillHeader, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={() => setDrillMode(null)} style={{ padding: 4 }}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>{drillMode.value}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{safeDrillPosts.length} posts</Text></View>
          {drillMode.type === 'tag' && (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['popular', 'recent'] as const).map((sKey) => (
                <TouchableOpacity key={sKey} onPress={() => { setTagSort(sKey); openHashtagView(drillMode.value, sKey); }} style={[styles.sortPill, { backgroundColor: tagSort === sKey ? BRAND : c.input }]}>
                  <Text style={{ color: tagSort === sKey ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 11 }}>{sKey === 'popular' ? t.popular : t.recentSort}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
        {relatedTags.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 46 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, alignItems: 'center' }}>
            <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>{t.related}:</Text>
            {relatedTags.map((rt) => <TouchableOpacity key={rt.tag} onPress={() => openHashtagView(rt.tag)} style={[styles.chip, { backgroundColor: c.input, borderColor: c.border }]}><Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{rt.tag}</Text></TouchableOpacity>)}
          </ScrollView>
        )}
        {drillLoading ? <ExploreSkeleton /> : drillError ? (
          <View style={styles.center}><Text style={{ color: c.muted, marginBottom: 10 }}>{drillError}</Text><TouchableOpacity onPress={() => drillMode.type === 'tag' ? openHashtagView(drillMode.value) : openPlaceView(drillMode.value)} style={[styles.retryBtn, { backgroundColor: BRAND }]}><Text style={{ color: BRAND_TEXT, fontWeight: '700' }}>Retry</Text></TouchableOpacity></View>
        ) : (
          <FlatList data={safeDrillPosts} numColumns={3} keyExtractor={(i) => i.id} windowSize={7} maxToRenderPerBatch={9} initialNumToRender={12} removeClippedSubviews onEndReached={loadMoreHashtag} onEndReachedThreshold={0.4} ListEmptyComponent={<Text style={[styles.emptyTxt, { color: c.muted }]}>No public posts found.</Text>} renderItem={({ item }) => <ExploreTile item={item} onPress={() => setSelectedPost(item)} />} />
        )}
        <ExplorePostModal post={selectedPost} author={selectedPost ? userCache[selectedPost.uid] : null} me={me} onClose={() => setSelectedPost(null)} onPressTag={openHashtagView} onPressPlace={openPlaceView} />
      </View>
    );
  }

  const showSuggestions = isFocused && !submittedQuery;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <View style={styles.searchBarRow}>
        {(isFocused || !!submittedQuery) && <TouchableOpacity onPress={() => { setIsFocused(false); clearAllInput(); Keyboard.dismiss(); }} style={{ paddingRight: 8 }}><Ionicons name="arrow-back" size={23} color={c.text} /></TouchableOpacity>}
        <View style={[styles.searchBox, { backgroundColor: c.input, borderColor: c.border }]}>
          <Ionicons name="search" size={18} color={c.muted} />
          <TextInput style={[styles.input, { color: c.text }]} placeholder={t.placeholder} placeholderTextColor={c.muted} value={queryText} returnKeyType="search" autoCapitalize="none" onFocus={() => setIsFocused(true)} onChangeText={(tVal) => { setQueryText(tVal); if (submittedQuery && tVal.trim() !== submittedQuery) setSubmittedQuery(''); }} onSubmitEditing={() => runSubmitSearch(queryText)} />
          {!!queryText && <TouchableOpacity onPress={clearAllInput}><Ionicons name="close-circle" size={18} color={c.muted} /></TouchableOpacity>}
        </View>
      </View>

      {showSuggestions ? (
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
          {!queryText.trim() && history.length > 0 && (
            <View style={{ paddingTop: 10 }}>
              <View style={styles.secHead}><Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{t.recent}</Text><TouchableOpacity onPress={async () => setHistory(await clearSearchHistoryAll(myUid))}><Text style={{ color: BRAND, fontWeight: '700', fontSize: 13 }}>{t.clearAll}</Text></TouchableOpacity></View>
              {history.map((term) => (
                <View key={term} style={styles.sugRow}>
                  <TouchableOpacity style={styles.sugLeft} onPress={() => runSubmitSearch(term)}><Ionicons name="time-outline" size={20} color={c.muted} /><Text style={{ color: c.text, fontSize: 14 }}>{term}</Text></TouchableOpacity>
                  <TouchableOpacity onPress={async () => setHistory(await removeSearchHistoryItem(myUid, term))}><Ionicons name="close" size={18} color={c.muted} /></TouchableOpacity>
                </View>
              ))}
            </View>
          )}
          {!queryText.trim() && trendingTags.length > 0 && (
            <View style={{ paddingTop: 12 }}>
              <Text style={[styles.subTitle, { color: c.muted }]}>{t.trendingSearch}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14 }}>
                {trendingTags.slice(0, 8).map((tg) => (
                  <TouchableOpacity key={tg.tag} onPress={() => runSubmitSearch(tg.tag)} style={[styles.chip, { backgroundColor: c.input, borderColor: c.border }]}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{tg.tag}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
          {!!queryText.trim() && (
            <View style={{ paddingTop: 6 }}>
              <TouchableOpacity style={styles.sugRow} onPress={() => runSubmitSearch(queryText)}><View style={styles.sugLeft}><Ionicons name="search" size={18} color={BRAND} /><Text style={{ color: BRAND, fontWeight: '700', fontSize: 14 }}>Search "{queryText.trim()}"</Text></View></TouchableOpacity>
              {suggestUsers.map((u) => (
                <TouchableOpacity key={u.id} style={styles.sugRow} onPress={() => { saveSearchHistory(myUid, `@${u.username}`).then(setHistory); router.push(`/user/${u.id}` as any); }}>
                  <View style={styles.sugLeft}>
                    {(u.avatar || u.avatarUrl) ? <Image source={{ uri: u.avatar || u.avatarUrl }} style={styles.sugAv} /> : <View style={[styles.sugAv, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}><Text style={{ color: BRAND_TEXT, fontWeight: '700', fontSize: 12 }}>{(u.username || 'U')[0].toUpperCase()}</Text></View>}
                    <View><HighlightedText text={`@${u.username}`} query={queryText} style={{ color: c.text, fontWeight: '600', fontSize: 14 }} />{!!u.fullName && <HighlightedText text={u.fullName} query={queryText} style={{ color: c.muted, fontSize: 12 }} />}</View>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      ) : submittedQuery ? (
        <View style={{ flex: 1 }}>
          <GlossySlidingTabs
            tabs={tabs}
            activeKey={activeTab}
            onSelect={(k) => setActiveTab(k)}
            isDark={isDark}
            mutedColor={c.muted}
            scrollable
            fontSize={13}
            padH={14}
            padV={7}
            gap={8}
            containerStyle={[styles.tabBar, { borderBottomColor: c.border }]}
          />
          {searchLoading ? <View style={styles.center}><ActivityIndicator size="large" color={BRAND} /></View> : searchError ? (
            <View style={styles.center}><Text style={{ color: c.muted, marginBottom: 10 }}>{searchError}</Text><TouchableOpacity onPress={() => runSubmitSearch(submittedQuery)} style={[styles.retryBtn, { backgroundColor: BRAND }]}><Text style={{ color: BRAND_TEXT, fontWeight: '700' }}>Retry</Text></TouchableOpacity></View>
          ) : activeTab === 'channels' ? (
            <FlatList data={matchedChannels} keyExtractor={(i) => i.id} ListEmptyComponent={<Text style={[styles.emptyTxt, { color: c.muted }]}>No channels found for "{submittedQuery}".</Text>} renderItem={({ item }) => {
              const isMem = getChannelRole(item, myUid) !== 'none';
              return (
                <TouchableOpacity style={styles.sugRow} onPress={() => setActiveCh(item)}>
                  <View style={styles.sugLeft}><Ionicons name="megaphone-outline" size={22} color={BRAND} /><View><Text style={{ color: c.text, fontWeight: '700' }}>{item.name}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{item.memberCount || 1} members</Text></View></View>
                  <TouchableOpacity onPress={async () => { if (!isMem) await joinChannelIdempotent(item, myUid); setActiveCh(item); }} style={{ backgroundColor: isMem ? c.input : BRAND, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 }}><Text style={{ color: isMem ? c.text : BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>{isMem ? 'Open' : 'Join'}</Text></TouchableOpacity>
                </TouchableOpacity>
              );
            }} />
          ) : activeTab === 'accounts' ? (
            <FlatList data={matchedAccounts} keyExtractor={(u) => u.id} ListEmptyComponent={<Text style={[styles.emptyTxt, { color: c.muted }]}>No accounts found.</Text>} renderItem={({ item }) => <AccountRow user={item} me={me} myUid={myUid} onPressProfile={() => router.push(`/user/${item.id}` as any)} onToggleFollow={() => toggleFollowUser(item, me, myUid)} />} />
          ) : activeTab === 'posts' ? (
            <FlatList data={matchedPosts} numColumns={3} keyExtractor={(i) => i.id} windowSize={7} maxToRenderPerBatch={9} initialNumToRender={12} removeClippedSubviews ListEmptyComponent={<Text style={[styles.emptyTxt, { color: c.muted }]}>No posts found.</Text>} renderItem={({ item }) => <ExploreTile item={item} onPress={() => setSelectedPost(item)} />} />
          ) : activeTab === 'reels' ? (
            <FlatList data={matchedReels} numColumns={3} keyExtractor={(i) => i.id} windowSize={7} maxToRenderPerBatch={9} initialNumToRender={12} removeClippedSubviews ListEmptyComponent={<Text style={[styles.emptyTxt, { color: c.muted }]}>No reels found.</Text>} renderItem={({ item }) => <ExploreTile item={item} tall onPress={() => setSelectedPost(item)} />} />
          ) : activeTab === 'tags' ? (
            <FlatList data={matchedTags} keyExtractor={(i) => i.tag} renderItem={({ item }) => <TouchableOpacity style={styles.sugRow} onPress={() => openHashtagView(item.tag)}><View style={styles.sugLeft}><View style={[styles.hashIcon, { borderColor: c.border }]}><Text style={{ color: c.text, fontWeight: '800' }}>#</Text></View><View><Text style={{ color: c.text, fontWeight: '700' }}>{item.tag}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{item.count} posts</Text></View></View></TouchableOpacity>} />
          ) : activeTab === 'places' ? (
            <FlatList data={matchedPlaces} keyExtractor={(i) => i.place} renderItem={({ item }) => <TouchableOpacity style={styles.sugRow} onPress={() => openPlaceView(item.place)}><View style={styles.sugLeft}><Ionicons name="location-outline" size={22} color={BRAND} /><View><Text style={{ color: c.text, fontWeight: '700' }}>{item.place}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{item.count} posts</Text></View></View></TouchableOpacity>} />
          ) : (
            <FlatList
              data={matchedPosts}
              numColumns={3}
              keyExtractor={(i) => i.id}
              windowSize={7}
              maxToRenderPerBatch={9}
              initialNumToRender={12}
              removeClippedSubviews
              ListHeaderComponent={matchedAccounts.length > 0 ? (
                <View style={{ paddingBottom: 8 }}>
                  {matchedAccounts.slice(0, 3).map((u) => (
                    <AccountRow key={u.id} user={u} me={me} myUid={myUid} onPressProfile={() => router.push(`/user/${u.id}` as any)} onToggleFollow={() => toggleFollowUser(u, me, myUid)} />
                  ))}
                </View>
              ) : undefined}
              ListEmptyComponent={matchedAccounts.length === 0 ? <Text style={[styles.emptyTxt, { color: c.muted }]}>No results found.</Text> : null}
              renderItem={({ item }) => <ExploreTile item={item} onPress={() => setSelectedPost(item)} />}
            />
          )}
        </View>
      ) : exploreLoading ? (
        <ExploreSkeleton />
      ) : exploreError ? (
        <View style={styles.center}>
          <Text style={{ color: c.muted, marginBottom: 10 }}>{exploreError}</Text>
          <TouchableOpacity onPress={() => loadInitialExplore(feedTab)} style={[styles.retryBtn, { backgroundColor: BRAND }]}><Text style={{ color: BRAND_TEXT, fontWeight: '700' }}>Retry</Text></TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={authorizedExplorePosts} numColumns={3} keyExtractor={(i) => i.id}
          windowSize={7} maxToRenderPerBatch={9} initialNumToRender={12} removeClippedSubviews
          onEndReached={loadMoreExplore} onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadInitialExplore(feedTab); }} tintColor={BRAND} />}
          ListHeaderComponent={
            <View style={{ paddingBottom: 8 }}>
              <GlossySlidingTabs
                tabs={feedTabItems}
                activeKey={feedTab}
                onSelect={(k) => setFeedTab(k)}
                isDark={isDark}
                mutedColor={c.muted}
                fontSize={12}
                padH={14}
                padV={7}
                gap={6}
                containerStyle={{ paddingHorizontal: 12, paddingTop: 4 }}
                contentStyle={{ backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)', borderRadius: 20, padding: 3, alignSelf: 'flex-start' }}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingVertical: 8 }}>
                <TouchableOpacity onPress={() => setLiveOpen(true)} style={[styles.chip, { backgroundColor: '#EF4444', borderColor: '#EF4444', flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                  <Ionicons name="radio" size={14} color="#fff" /><Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Live Now</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setHubOpen(true)} style={[styles.chip, { backgroundColor: BRAND, borderColor: BRAND, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                  <Ionicons name="megaphone-outline" size={14} color={BRAND_TEXT} /><Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Channels</Text>
                </TouchableOpacity>
                {trendingTags.map((tg) => <TouchableOpacity key={tg.tag} onPress={() => openHashtagView(tg.tag)} style={[styles.chip, { backgroundColor: c.input, borderColor: c.border }]}><Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{tg.tag}</Text></TouchableOpacity>)}
              </ScrollView>
              {suggestedCreators.length > 0 && (
                <View style={{ marginBottom: 6 }}>
                  <Text style={[styles.subTitle, { color: c.muted }]}>{t.suggested}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 10 }}>
                    {suggestedCreators.map((u) => {
                      const isFol = Array.isArray(me?.following) && me.following.includes(u.id);
                      const av = u.avatar || u.avatarUrl || u.profilePic;
                      return (
                        <TouchableOpacity key={u.id} style={[styles.creatorCard, { backgroundColor: c.card, borderColor: c.border }]} onPress={() => router.push(`/user/${u.id}` as any)}>
                          <TouchableOpacity onPress={() => { setBackendCreators((p) => p.filter((x) => x.id !== u.id)); dismissCreatorBackend(u.id).catch(() => {}); }} style={styles.dismissBtn}><Ionicons name="close" size={14} color={c.muted} /></TouchableOpacity>
                          {av ? <Image source={{ uri: av }} style={styles.creatorAv} /> : <View style={[styles.creatorAv, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}><Text style={{ color: BRAND_TEXT, fontWeight: '700' }}>{(u.username || 'U')[0].toUpperCase()}</Text></View>}
                          <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }} numberOfLines={1}>@{u.username}</Text>
                          {u.mutualCount > 0 && <Text style={{ color: c.muted, fontSize: 10 }} numberOfLines={1}>{u.mutualCount} {t.mutual}</Text>}
                          <TouchableOpacity onPress={() => toggleFollowUser(u, me, myUid)} style={[styles.miniFollow, { backgroundColor: isFol ? c.input : BRAND }]}>
                            <Text style={{ color: isFol ? c.text : BRAND_TEXT, fontWeight: '800', fontSize: 11 }}>{isFol ? t.following : t.follow}</Text>
                          </TouchableOpacity>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}
            </View>
          }
          ListFooterComponent={exploreMoreLoading ? <ActivityIndicator style={{ marginVertical: 14 }} color={BRAND} /> : null}
          ListEmptyComponent={<Text style={[styles.emptyTxt, { color: c.muted }]}>No public posts to explore yet.</Text>}
          renderItem={({ item }) => <ExploreTile item={item} onPress={() => setSelectedPost(item)} />}
        />
      )}

      <ExplorePostModal post={selectedPost} author={selectedPost ? userCache[selectedPost.uid] : null} me={me} onClose={() => setSelectedPost(null)} onPressTag={openHashtagView} onPressPlace={openPlaceView} />
      <BroadcastRoomModal visible={!!activeCh} channel={activeCh} myUid={myUid} me={me} onClose={() => setActiveCh(null)} />
      <BroadcastChannelsHub visible={hubOpen} myUid={myUid} me={me} onClose={() => setHubOpen(false)} />
      <LiveDiscoveryModal visible={liveOpen} onClose={() => setLiveOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 46 },
  searchBarRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 8 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, gap: 8, height: 42 },
  input: { flex: 1, fontSize: 14, paddingVertical: 0 },
  tabBar: { maxHeight: 46, borderBottomWidth: 1, paddingVertical: 4 },
  tabItem: { paddingVertical: 10, paddingHorizontal: 4 },
  glossyTrack: { position: 'relative', flexDirection: 'row', alignItems: 'center' },
  glossyPill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 18,
    borderWidth: 0.9,
    overflow: 'hidden',
  },
  glossyPillSheen: {
    position: 'absolute',
    top: 1,
    left: 5,
    right: 5,
    height: '44%',
    borderRadius: 12,
  },
  glossyTabBtn: { zIndex: 1, justifyContent: 'center', alignItems: 'center' },
  secHead: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 6 },
  sugRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 },
  sugLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sugAv: { width: 38, height: 38, borderRadius: 19 },
  hashIcon: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  subTitle: { fontSize: 12, fontWeight: '700', paddingHorizontal: 14, marginBottom: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  sortPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  creatorCard: { width: 108, padding: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center', gap: 4, position: 'relative' },
  dismissBtn: { position: 'absolute', top: 6, right: 6, padding: 2 },
  creatorAv: { width: 44, height: 44, borderRadius: 22 },
  miniFollow: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10, marginTop: 2 },
  drillHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingBottom: 10, borderBottomWidth: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  retryBtn: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: 8 },
  emptyTxt: { textAlign: 'center', marginTop: 40, fontSize: 14 },
});

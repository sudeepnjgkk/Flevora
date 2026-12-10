import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, Image,
  ActivityIndicator, RefreshControl, Keyboard, ScrollView, BackHandler,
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

export default function ExploreScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const { c } = useTheme();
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
    

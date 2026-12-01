import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, ScrollView, TextInput, Image,
  StyleSheet, ActivityIndicator, Alert, Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { getThumbUrl } from './searchHelpers';
import { loadPostDrafts, deletePostDraft } from './postCreationSystem';
import { loadReelDrafts, deleteReelDraft } from './reelsSystem';
import { ReelInsightsModal, ReelOwnerEditModal, ArchivedReelsModal } from './ReelsPart2Modals';
import {
  AccountType, DateRangeKey, ScheduledSlot,
  PROFESSIONAL_CATEGORIES, DATE_RANGES,
  getItemTimeMs, getInteractionsCount, getViewsCount,
  computeDashboardAnalytics, computeProfileChecklist, getMonetizationReadiness,
  fetchCreatorContentLibrary, updateBrandedDisclosure,
  loadScheduledSlots, addScheduledSlot, cancelScheduledSlot,
} from './creatorDashboardSystem';
import { fetchMyScheduledContent, triggerDueScheduledPublish } from './scheduledContentSystem';
import { ScheduledContentModal } from './ScheduledContentModal';

type TabKey = 'overview' | 'insights' | 'audience' | 'tools';
type ContentFilter = 'all' | 'post' | 'reel' | 'branded';
type SortKey = 'recent' | 'views' | 'likes' | 'interactions';

export function ProfessionalDashboardModal({
  visible, uid, user, posts, onClose,
}: {
  visible: boolean; uid: string; user: any; posts: any[]; onClose: () => void;
}) {
  const { c } = useTheme();
  const router = useRouter();

  const [tab, setTab] = useState<TabKey>('overview');
  const [range, setRange] = useState<DateRangeKey>('30d');
  const [loading, setLoading] = useState(false);

  const [libraryItems, setLibraryItems] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [collabItems, setCollabItems] = useState<any[]>([]);
  const [postDrafts, setPostDrafts] = useState<any[]>([]);
  const [reelDrafts, setReelDrafts] = useState<any[]>([]);
  const [scheduledSlots, setScheduledSlots] = useState<ScheduledSlot[]>([]);
  const [autoSchedCount, setAutoSchedCount] = useState(0);
  const [autoSchedModalOpen, setAutoSchedModalOpen] = useState(false);

  const [contentFilter, setContentFilter] = useState<ContentFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('recent');

  const [wizardOpen, setWizardOpen] = useState(false);
  const [acctType, setAcctType] = useState<AccountType>('creator');
  const [acctCategory, setAcctCategory] = useState<string>('Digital Creator');
  const [catSearch, setCatSearch] = useState('');
  const [showCatOnProfile, setShowCatOnProfile] = useState(true);
  const [savingAcct, setSavingAcct] = useState(false);

  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [reelInsightItem, setReelInsightItem] = useState<any | null>(null);
  const [reelEditItem, setReelEditItem] = useState<any | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);

  const [brandedItem, setBrandedItem] = useState<any | null>(null);
  const [brandedPaid, setBrandedPaid] = useState(false);
  const [brandedPartner, setBrandedPartner] = useState('');
  const [savingBranded, setSavingBranded] = useState(false);

  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedType, setSchedType] = useState<'post' | 'reel' | 'story'>('post');
  const [schedHours, setSchedHours] = useState('24');
  const [schedNotes, setSchedNotes] = useState('');
  const [savingSched, setSavingSched] = useState(false);

  const loadAll = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      await triggerDueScheduledPublish();
      const [lib, pd, rd, sc, autoList] = await Promise.all([
        fetchCreatorContentLibrary(uid).catch(() => ({ posts: posts || [], stories: [], collabPosts: [], appeals: [] })),
        loadPostDrafts(uid).catch(() => []),
        loadReelDrafts(uid).catch(() => []),
        loadScheduledSlots(uid).catch(() => []),
        fetchMyScheduledContent('scheduled').catch(() => []),
      ]);
      setLibraryItems(Array.isArray(lib.posts) && lib.posts.length ? lib.posts : (posts || []));
      setStories(Array.isArray(lib.stories) ? lib.stories : []);
      setCollabItems(Array.isArray(lib.collabPosts) ? lib.collabPosts : []);
      setPostDrafts(Array.isArray(pd) ? pd : []);
      setReelDrafts(Array.isArray(rd) ? rd : []);
      setScheduledSlots(Array.isArray(sc) ? sc : []);
      setAutoSchedCount(Array.isArray(autoList) ? autoList.length : 0);
    } finally {
      setLoading(false);
    }
  }, [uid, posts]);

  useEffect(() => {
    if (visible && user) {
      setAcctType((user.accountType as AccountType) || (user.isProfessional ? 'creator' : 'personal'));
      setAcctCategory(user.category || 'Digital Creator');
      setShowCatOnProfile(user.showCategoryOnProfile !== false);
      loadAll();
    }
  }, [visible, user, loadAll]);

  const analytics = useMemo(
    () => computeDashboardAnalytics(libraryItems || [], stories || [], user || {}, range),
    [libraryItems, stories, user, range]
  );

  const checklist = useMemo(
    () => computeProfileChecklist(user || {}, (libraryItems || []).length),
    [user, libraryItems]
  );

  const monetization = useMemo(
    () => getMonetizationReadiness(user || {}, libraryItems || []),
    [user, libraryItems]
  );

  const filteredCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return PROFESSIONAL_CATEGORIES;
    return PROFESSIONAL_CATEGORIES.filter((cat) => cat.toLowerCase().includes(q));
  }, [catSearch]);

  const filteredContent = useMemo(() => {
    const list = (libraryItems || []).filter((item) => {
      if (contentFilter === 'post') return item.mediaType !== 'video';
      if (contentFilter === 'reel') return item.mediaType === 'video';
      if (contentFilter === 'branded') return !!item.isBrandedContent;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'views') return getViewsCount(b) - getViewsCount(a);
      if (sortBy === 'likes') return (b.likes?.length || 0) - (a.likes?.length || 0);
      if (sortBy === 'interactions') return getInteractionsCount(b) - getInteractionsCount(a);
      return getItemTimeMs(b) - getItemTimeMs(a);
    });
  }, [libraryItems, contentFilter, sortBy]);

  const saveAccountConversion = async () => {
    if (!uid) return;
    setSavingAcct(true);
    try {
      const isPro = acctType === 'creator' || acctType === 'business';
      await updateDoc(doc(db, 'users', uid), {
        accountType: acctType,
        isProfessional: isPro,
        category: isPro ? acctCategory : '',
        showCategoryOnProfile: isPro ? showCatOnProfile : false,
      });
      setWizardOpen(false);
      Alert.alert(
        'Updated',
        isPro
          ? `Switched to ${acctType === 'business' ? 'Business' : 'Creator'} (${acctCategory}).`
          : 'Switched back to Personal account.'
      );
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not update account type.');
    } finally {
      setSavingAcct(false);
    }
  };

  const handleSaveBranded = async () => {
    if (!brandedItem) return;
    setSavingBranded(true);
    try {
      await updateBrandedDisclosure(brandedItem.id, brandedPaid, brandedPartner);
      setLibraryItems((prev) =>
        prev.map((it) =>
          it.id === brandedItem.id
            ? { ...it, isBrandedContent: brandedPaid, brandPartnerName: brandedPaid ? brandedPartner.trim() : '' }
            : it
        )
      );
      setBrandedItem(null);
      Alert.alert('Saved', 'Branded content disclosure updated.');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to update disclosure.');
    } finally {
      setSavingBranded(false);
    }
  };

  const handleCreateSchedule = async () => {
    if (!schedTitle.trim()) {
      Alert.alert('Required', 'Please enter a title.');
      return;
    }
    const hrs = Math.max(1, parseInt(schedHours, 10) || 24);
    const scheduledForMs = Date.now() + hrs * 3600_000;
    setSavingSched(true);
    try {
      const id = await addScheduledSlot(uid, {
        title: schedTitle.trim(),
        contentType: schedType,
        scheduledForMs,
        notes: schedNotes.trim(),
        status: 'reminder_only',
      });
      setScheduledSlots((prev) => [
        { id, title: schedTitle.trim(), contentType: schedType, scheduledForMs, notes: schedNotes.trim(), status: 'reminder_only' },
        ...prev,
      ]);
      setSchedTitle('');
      setSchedNotes('');
      setSchedModalOpen(false);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not save planned slot.');
    } finally {
      setSavingSched(false);
    }
  };

  const handleCancelSchedule = async (slotId: string) => {
    try {
      await cancelScheduledSlot(uid, slotId);
      setScheduledSlots((prev) => prev.filter((s) => s.id !== slotId));
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not remove slot.');
    }
  };

  const isProMode = user?.isProfessional || user?.accountType === 'creator' || user?.accountType === 'business';
  const currentAcctLabel = user?.accountType === 'business'
    ? 'Business'
    : user?.accountType === 'creator' || user?.isProfessional
      ? 'Creator'
      : 'Personal';

  const maxBucketVal = Math.max(1, ...analytics.chart.map((b) => b.views + b.interactions));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: c.background }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
            <Ionicons name="close" size={24} color={c.text} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Text style={[styles.headerTitle, { color: c.text }]}>Professional Dashboard</Text>
            <Text style={{ color: c.muted, fontSize: 11 }}>
              {currentAcctLabel} {user?.category ? `• ${user.category}` : ''}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setWizardOpen(true)} style={[styles.pillBtn, { backgroundColor: BRAND }]}>
            <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>
              {isProMode ? 'Account' : 'Switch'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.tabBar, { borderBottomColor: c.border }]}>
          {(['overview', 'insights', 'audience', 'tools'] as TabKey[]).map((k) => {
            const active = tab === k;
            return (
              <TouchableOpacity
                key={k}
                onPress={() => setTab(k)}
                style={[styles.tabItem, active && { borderBottomColor: c.accentText, borderBottomWidth: 2.5 }]}
              >
                <Text style={{ color: active ? c.text : c.muted, fontWeight: active ? '800' : '600', fontSize: 13, textTransform: 'capitalize' }}>
                  {k}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading && libraryItems.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={c.accentText} />
          </View>
        ) : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
            {tab === 'overview' && (
              <View>
                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.cardTitle, { color: c.text }]}>
                        {isProMode ? `${currentAcctLabel} Mode Active` : 'Personal Account'}
                      </Text>
                      <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                        {isProMode
                          ? `Category: ${user?.category || 'Digital Creator'} (${user?.showCategoryOnProfile !== false ? 'Visible on profile' : 'Hidden on profile'})`
                          : 'Switch to Creator or Business to display a category & unlock creator workflows.'}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setWizardOpen(true)} style={[styles.smBtn, { backgroundColor: c.input }]}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>Configure</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.rangeRow}>
                  {DATE_RANGES.map((r) => {
                    const active = range === r.key;
                    return (
                      <TouchableOpacity
                        key={r.key}
                        onPress={() => setRange(r.key)}
                        style={[styles.rangeChip, { backgroundColor: active ? BRAND : c.input }]}
                      >
                        <Text style={{ color: active ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>
                          {r.key.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.kpiGrid}>
                  <View style={[styles.kpiCard, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={[styles.kpiVal, { color: c.text }]}>{analytics.current.views}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>Views ({range})</Text>
                  </View>
                  <View style={[styles.kpiCard, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={[styles.kpiVal, { color: c.text }]}>{analytics.current.interactions}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>Interactions</Text>
                  </View>
                  <View style={[styles.kpiCard, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={[styles.kpiVal, { color: c.text }]}>{analytics.followersCount}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>Followers</Text>
                  </View>
                  <View style={[styles.kpiCard, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={[styles.kpiVal, { color: c.text }]}>{analytics.current.count}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>Published</Text>
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: c.muted, fontSize: 12 }}>Engagement Rate (Interactions / Views)</Text>
                    <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>
                      {analytics.current.engagementRate !== null ? `${analytics.current.engagementRate}%` : '—'}
                    </Text>
                  </View>
                  <View style={[styles.rowBetween, { marginTop: 8 }]}>
                    <Text style={{ color: c.muted, fontSize: 12 }}>Likes • Comments • Reposts • Shares</Text>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>
                      {analytics.current.likes} • {analytics.current.comments} • {analytics.current.reposts} • {analytics.current.shares}
                    </Text>
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={[styles.cardTitle, { color: c.text }]}>Activity Trend ({range})</Text>
                  <Text style={{ color: c.muted, fontSize: 11, marginBottom: 12 }}>
                    Views & interactions grouped across your published content in this window
                  </Text>
                  <View style={styles.chartWrap}>
                    {analytics.chart.map((b, idx) => {
                      const total = b.views + b.interactions;
                      const hPct = Math.max(8, Math.round((total / maxBucketVal) * 100));
                      return (
                        <View key={idx} style={styles.chartCol}>
                          <Text style={{ color: c.muted, fontSize: 10, marginBottom: 4 }}>{total}</Text>
                          <View style={[styles.chartTrack, { backgroundColor: c.input }]}>
                            <View style={[styles.chartBar, { height: `${hPct}%`, backgroundColor: BRAND }]} />
                          </View>
                          <Text style={{ color: c.muted, fontSize: 10, marginTop: 4 }} numberOfLines={1}>
                            {b.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: c.text }]}>Creator Setup Checklist</Text>
                    <Text style={{ color: BRAND_TEXT, backgroundColor: BRAND, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, fontSize: 11, fontWeight: '800' }}>
                      {checklist.completed}/{checklist.total}
                    </Text>
                  </View>
                  {checklist.checks.map((chk) => (
                    <View key={chk.key} style={styles.checkRow}>
                      <Ionicons
                        name={chk.done ? 'checkmark-circle' : 'ellipse-outline'}
                        size={18}
                        color={chk.done ? '#22c55e' : c.muted}
                      />
                      <Text style={{ color: c.text, fontSize: 13, marginLeft: 8, flex: 1 }}>{chk.label}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
                            {tab === 'insights' && (
              <View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                  {(['all', 'post', 'reel', 'branded'] as ContentFilter[]).map((f) => (
                    <TouchableOpacity
                      key={f}
                      onPress={() => setContentFilter(f)}
                      style={[styles.rangeChip, { backgroundColor: contentFilter === f ? BRAND : c.input, marginRight: 8 }]}
                    >
                      <Text style={{ color: contentFilter === f ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12, textTransform: 'capitalize' }}>
                        {f === 'all' ? 'All Content' : f === 'post' ? 'Posts' : f === 'reel' ? 'Reels' : 'Branded'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <View style={[styles.rowBetween, { marginBottom: 12 }]}>
                  <Text style={{ color: c.muted, fontSize: 12 }}>{filteredContent.length} items</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['recent', 'views', 'likes', 'interactions'] as SortKey[]).map((s) => (
                      <TouchableOpacity
                        key={s}
                        onPress={() => setSortBy(s)}
                        style={[styles.sortPill, { backgroundColor: sortBy === s ? c.text : c.input }]}
                      >
                        <Text style={{ color: sortBy === s ? c.background : c.muted, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }}>
                          {s}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: c.text }]}>Active Stories Insights</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>{stories.length} active</Text>
                  </View>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>
                    Total Story Views: {stories.reduce((acc, s) => acc + (s.viewers?.length || 0), 0)} • Reactions: {stories.reduce((acc, s) => acc + (s.reactions?.length || 0), 0)}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 11, marginTop: 4 }}>
                    Stories expire after 24h unless saved as a Highlight.
                  </Text>
                </View>

                {filteredContent.length === 0 ? (
                  <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center', paddingVertical: 28 }]}>
                    <Ionicons name="bar-chart-outline" size={32} color={c.muted} />
                    <Text style={{ color: c.muted, marginTop: 8, fontSize: 13 }}>No matching posts or reels found.</Text>
                  </View>
                ) : (
                  filteredContent.map((item) => {
                    const thumb = getThumbUrl(item);
                    const views = getViewsCount(item);
                    const inter = getInteractionsCount(item);
                    const isReel = item.mediaType === 'video';
                    return (
                      <TouchableOpacity
                        key={item.id}
                        onPress={() => setSelectedItem(item)}
                        style={[styles.contentRow, { backgroundColor: c.card, borderColor: c.border }]}
                      >
                        {thumb ? (
                          <Image source={{ uri: thumb }} style={styles.thumb} />
                        ) : (
                          <View style={[styles.thumb, { backgroundColor: c.input, justifyContent: 'center', alignItems: 'center' }]}>
                            <Ionicons name={isReel ? 'videocam' : 'image'} size={20} color={c.muted} />
                          </View>
                        )}
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ color: c.text, fontWeight: '700', fontSize: 13, flex: 1 }} numberOfLines={1}>
                              {item.caption || (isReel ? 'Reel' : 'Post')}
                            </Text>
                            {item.isBrandedContent && (
                              <View style={[styles.badge, { backgroundColor: BRAND }]}>
                                <Text style={{ color: BRAND_TEXT, fontSize: 9, fontWeight: '800' }}>PAID</Text>
                              </View>
                            )}
                          </View>
                          <Text style={{ color: c.muted, fontSize: 11, marginTop: 2 }}>
                            {isReel ? 'Reel' : 'Post'} • {views} views • {inter} interactions
                          </Text>
                          <Text style={{ color: c.muted, fontSize: 11, marginTop: 2 }}>
                            Likes {item.likes?.length || 0} • Comments {item.commentsCount || 0} • Saves {item.savedBy?.length || 0}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={c.muted} />
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            )}

            {tab === 'audience' && (
              <View>
                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={[styles.cardTitle, { color: c.text }]}>Audience Overview</Text>
                  <View style={[styles.kpiGrid, { marginTop: 10, marginBottom: 4 }]}>
                    <View style={[styles.kpiCard, { backgroundColor: c.input, borderColor: c.border }]}>
                      <Text style={[styles.kpiVal, { color: c.text }]}>{analytics.followersCount}</Text>
                      <Text style={{ color: c.muted, fontSize: 12 }}>Followers</Text>
                    </View>
                    <View style={[styles.kpiCard, { backgroundColor: c.input, borderColor: c.border }]}>
                      <Text style={[styles.kpiVal, { color: c.text }]}>{analytics.followingCount}</Text>
                      <Text style={{ color: c.muted, fontSize: 12 }}>Following</Text>
                    </View>
                  </View>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 8 }}>
                    Mutual Friends: {analytics.mutualFriendsCount} • Close Friends: {user?.closeFriends?.length || 0} • Requests: {user?.followRequests?.length || 0}
                  </Text>
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={[styles.cardTitle, { color: c.text }]}>Top Performing Content</Text>
                  {[...libraryItems]
                    .sort((a, b) => getInteractionsCount(b) - getInteractionsCount(a))
                    .slice(0, 3)
                    .map((top, i) => (
                      <TouchableOpacity
                        key={top.id}
                        onPress={() => setSelectedItem(top)}
                        style={[styles.rowBetween, { paddingVertical: 8, borderTopWidth: i > 0 ? 0.5 : 0, borderTopColor: c.border }]}
                      >
                        <Text style={{ color: c.text, fontSize: 13, flex: 1 }} numberOfLines={1}>
                          #{i + 1} {top.caption || (top.mediaType === 'video' ? 'Untitled Reel' : 'Untitled Post')}
                        </Text>
                        <Text style={{ color: c.accentText, fontWeight: '800', fontSize: 12, marginLeft: 8 }}>
                          {getInteractionsCount(top)} inter.
                        </Text>
                      </TouchableOpacity>
                    ))}
                  {libraryItems.length === 0 && (
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>Publish posts or reels to see top performers.</Text>
                  )}
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="information-circle-outline" size={20} color={c.accentText} />
                    <Text style={[styles.cardTitle, { color: c.text }]}>Demographics & Follower History</Text>
                  </View>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 6, lineHeight: 18 }}>
                    Age, gender, city breakdown, and daily follower/unfollow history require server-side scheduled analytics aggregation (Firebase Blaze Cloud Functions). On the current Spark Free Plan, Flevora shows real-time follower counts and live post/reel engagement only.
                  </Text>
                </View>
              </View>
            )}

            {tab === 'tools' && (
              <View>
                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.cardTitle, { color: c.text }]}>Auto-Scheduled Posts & Reels</Text>
                      <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                        {autoSchedCount} upcoming scheduled item(s) queued for automatic publishing.
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setAutoSchedModalOpen(true)} style={[styles.smBtn, { backgroundColor: BRAND }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 11 }}>Manage</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: c.text }]}>Saved Drafts</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>
                      {postDrafts.length} Posts • {reelDrafts.length} Reels
                    </Text>
                  </View>
                  {postDrafts.map((d) => (
                    <View key={d.id} style={[styles.rowBetween, { paddingVertical: 8, borderTopWidth: 0.5, borderTopColor: c.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>
                          Post Draft: {d.caption || 'No caption'}
                        </Text>
                        <Text style={{ color: c.muted, fontSize: 11 }}>{d.media?.length || 0} media item(s)</Text>
                      </View>
                      <TouchableOpacity
                        onPress={async () => {
                          await deletePostDraft(uid, d.id);
                          setPostDrafts((prev) => prev.filter((x) => x.id !== d.id));
                        }}
                        style={{ padding: 6 }}
                      >
                        <Ionicons name="trash-outline" size={18} color="#ef4444" />
                      </TouchableOpacity>
                    </View>
                  ))}
                  {reelDrafts.map((d) => (
                    <View key={d.id} style={[styles.rowBetween, { paddingVertical: 8, borderTopWidth: 0.5, borderTopColor: c.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>
                          Reel Draft: {d.caption || 'Untitled Reel'}
                        </Text>
                        <Text style={{ color: c.muted, fontSize: 11 }}>Saved in Reels Studio</Text>
                      </View>
                      <TouchableOpacity
                        onPress={async () => {
                          await deleteReelDraft(uid, d.id);
                          setReelDrafts((prev) => prev.filter((x) => x.id !== d.id));
                        }}
                        style={{ padding: 6 }}
                      >
                        <Ionicons name="trash-outline" size={18} color="#ef4444" />
                      </TouchableOpacity>
                    </View>
                  ))}
                  {postDrafts.length === 0 && reelDrafts.length === 0 && (
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>No saved drafts yet.</Text>
                  )}
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: c.text }]}>Content Planner / Reminders</Text>
                    <TouchableOpacity onPress={() => setSchedModalOpen(true)} style={[styles.smBtn, { backgroundColor: c.input }]}>
                      <Text style={{ color: c.text, fontWeight: '800', fontSize: 11 }}>+ Plan Slot</Text>
                    </TouchableOpacity>
                  </View>
                  {scheduledSlots.map((s) => (
                    <View key={s.id} style={[styles.rowBetween, { paddingVertical: 8, borderTopWidth: 0.5, borderTopColor: c.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: c.text, fontSize: 13, fontWeight: '700' }}>{s.title}</Text>
                        <Text style={{ color: c.muted, fontSize: 11 }}>
                          {s.contentType.toUpperCase()} • {new Date(s.scheduledForMs).toLocaleString()}
                        </Text>
                      </View>
                      <TouchableOpacity onPress={() => handleCancelSchedule(s.id)} style={{ padding: 6 }}>
                        <Ionicons name="close-circle-outline" size={18} color="#ef4444" />
                      </TouchableOpacity>
                    </View>
                  ))}
                  {scheduledSlots.length === 0 && (
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>No planned reminder slots yet.</Text>
                  )}
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: c.text }]}>Collaborations & Archive</Text>
                    <TouchableOpacity onPress={() => setArchivedOpen(true)} style={[styles.smBtn, { backgroundColor: c.input }]}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 11 }}>Archived Reels</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>
                    {collabItems.length} collaborative post(s)/reel(s) active.
                  </Text>
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: c.text }]}>Monetization Readiness</Text>
                    <Text style={{ color: c.muted, fontWeight: '800', fontSize: 11 }}>
                      {monetization.status}
                    </Text>
                  </View>
                  {monetization.items.map((m, idx) => (
                    <View key={idx} style={styles.checkRow}>
                      <Ionicons
                        name={m.ok ? 'checkmark-circle' : 'alert-circle-outline'}
                        size={17}
                        color={m.ok ? '#22c55e' : '#f59e0b'}
                      />
                      <Text style={{ color: c.text, fontSize: 12, marginLeft: 8, flex: 1 }}>{m.label}</Text>
                    </View>
                  ))}
                </View>

                <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={[styles.cardTitle, { color: c.text }]}>Account Status & Creator Tips</Text>
                  <Text style={{ color: '#22c55e', fontSize: 12, fontWeight: '700', marginTop: 6 }}>
                    Account Standing: Good (No active strikes)
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 6, lineHeight: 18 }}>
                    • Use Branded Content Disclosure on paid sponsorships (tap any post in Insights).{'\n'}
                    • Keep Reels under 60s with clear hooks in the first 3 seconds.{'\n'}
                    • Tag collaborators during upload to share reach across both audiences.
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      onClose();
                      router.push('/upload' as any);
                    }}
                    style={[styles.primaryBtn, { backgroundColor: BRAND, marginTop: 12 }]}
                  >
                    <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 13 }}>Create New Post</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        )}

        <Modal visible={wizardOpen} animationType="slide" onRequestClose={() => setWizardOpen(false)}>
          <View style={[styles.container, { backgroundColor: c.background }]}>
            <View style={[styles.header, { borderBottomColor: c.border }]}>
              <TouchableOpacity onPress={() => setWizardOpen(false)} style={styles.iconBtn}>
                <Ionicons name="close" size={24} color={c.text} />
              </TouchableOpacity>
              <Text style={[styles.headerTitle, { color: c.text, flex: 1, marginLeft: 8 }]}>
                Account Type & Category
              </Text>
              <TouchableOpacity onPress={saveAccountConversion} disabled={savingAcct} style={[styles.pillBtn, { backgroundColor: BRAND }]}>
                {savingAcct ? <ActivityIndicator size="small" color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Save</Text>}
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14 }}>
              <Text style={[styles.sectionLabel, { color: c.muted }]}>SELECT ACCOUNT TYPE</Text>
              {(['creator', 'business', 'personal'] as AccountType[]).map((type) => {
                const selected = acctType === type;
                return (
                  <TouchableOpacity
                    key={type}
                    onPress={() => setAcctType(type)}
                    style={[styles.card, { backgroundColor: c.card, borderColor: selected ? BRAND : c.border, borderWidth: selected ? 2 : 1 }]}
                  >
                    <Text style={{ color: c.text, fontWeight: '800', fontSize: 15, textTransform: 'capitalize' }}>
                      {type} Account
                    </Text>
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 3 }}>
                      {type === 'creator'
                        ? 'Best for public figures, content creators, artists, and influencers.'
                        : type === 'business'
                          ? 'Best for brands, shops, agencies, and local services.'
                          : 'Standard personal account without public category badge.'}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {acctType !== 'personal' && (
                <>
                  <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                    <View style={styles.rowBetween}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>Display Category on Profile</Text>
                      <Switch value={showCatOnProfile} onValueChange={setShowCatOnProfile} trackColor={{ true: BRAND }} />
                    </View>
                  </View>

                  <Text style={[styles.sectionLabel, { color: c.muted, marginTop: 8 }]}>SELECT CATEGORY</Text>
                  <TextInput
                    value={catSearch}
                    onChangeText={setCatSearch}
                    placeholder="Search category..."
                    placeholderTextColor={c.muted}
                    style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]}
                  />
                  {filteredCategories.map((cat) => {
                    const picked = acctCategory === cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => setAcctCategory(cat)}
                        style={[styles.catRow, { borderBottomColor: c.border }]}
                      >
                        <Text style={{ color: c.text, fontSize: 14, fontWeight: picked ? '800' : '500' }}>{cat}</Text>
                        {picked && <Ionicons name="checkmark-circle" size={20} color={c.accentText} />}
                      </TouchableOpacity>
                    );
                  })}
                </>
              )}
            </ScrollView>
          </View>
        </Modal>

        <Modal visible={!!selectedItem} transparent animationType="fade" onRequestClose={() => setSelectedItem(null)}>
          <View style={styles.overlay}>
            <View style={[styles.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, { color: c.text }]}>Content Insights</Text>
                <TouchableOpacity onPress={() => setSelectedItem(null)}>
                  <Ionicons name="close" size={22} color={c.text} />
                </TouchableOpacity>
              </View>
              {selectedItem && (
                <>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }} numberOfLines={2}>
                    {selectedItem.caption || (selectedItem.mediaType === 'video' ? 'Reel' : 'Post')}
                  </Text>
                  <View style={[styles.kpiGrid, { marginTop: 12 }]}>
                    <View style={[styles.kpiCard, { backgroundColor: c.input, borderColor: c.border }]}>
                      <Text style={[styles.kpiVal, { color: c.text }]}>{getViewsCount(selectedItem)}</Text>
                      <Text style={{ color: c.muted, fontSize: 11 }}>Views</Text>
                    </View>
                    <View style={[styles.kpiCard, { backgroundColor: c.input, borderColor: c.border }]}>
                      <Text style={[styles.kpiVal, { color: c.text }]}>{selectedItem.likes?.length || 0}</Text>
                      <Text style={{ color: c.muted, fontSize: 11 }}>Likes</Text>
                    </View>
                    <View style={[styles.kpiCard, { backgroundColor: c.input, borderColor: c.border }]}>
                      <Text style={[styles.kpiVal, { color: c.text }]}>{selectedItem.commentsCount || 0}</Text>
                      <Text style={{ color: c.muted, fontSize: 11 }}>Comments</Text>
                    </View>
                    <View style={[styles.kpiCard, { backgroundColor: c.input, borderColor: c.border }]}>
                      <Text style={[styles.kpiVal, { color: c.text }]}>{selectedItem.savedBy?.length || 0}</Text>
                      <Text style={{ color: c.muted, fontSize: 11 }}>Saves</Text>
                    </View>
                  </View>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>
                    Shares: {selectedItem.sharesCount || 0} • Reposts: {selectedItem.reposts?.length || 0}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                    <TouchableOpacity
                      onPress={() => {
                        setBrandedItem(selectedItem);
                        setBrandedPaid(!!selectedItem.isBrandedContent);
                        setBrandedPartner(selectedItem.brandPartnerName || '');
                        setSelectedItem(null);
                      }}
                      style={[styles.primaryBtn, { flex: 1, backgroundColor: BRAND }]}
                    >
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Branded Disclosure</Text>
                    </TouchableOpacity>
                    {selectedItem.mediaType === 'video' && (
                      <TouchableOpacity
                        onPress={() => {
                          setReelEditItem(selectedItem);
                          setSelectedItem(null);
                        }}
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: c.input }]}
                      >
                        <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>Edit Reel</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </>
              )}
            </View>
          </View>
        </Modal>

        <Modal visible={!!brandedItem} transparent animationType="fade" onRequestClose={() => setBrandedItem(null)}>
          <View style={styles.overlay}>
            <View style={[styles.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[styles.cardTitle, { color: c.text }]}>Branded Content Disclosure</Text>
              <View style={[styles.rowBetween, { marginTop: 12 }]}>
                <Text style={{ color: c.text, fontSize: 14 }}>Paid Partnership Label</Text>
                <Switch value={brandedPaid} onValueChange={setBrandedPaid} trackColor={{ true: BRAND }} />
              </View>
              {brandedPaid && (
                <TextInput
                  value={brandedPartner}
                  onChangeText={setBrandedPartner}
                  placeholder="Sponsor / Brand name (e.g. Nike)"
                  placeholderTextColor={c.muted}
                  style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border, marginTop: 10 }]}
                />
              )}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                <TouchableOpacity onPress={() => setBrandedItem(null)} style={[styles.primaryBtn, { flex: 1, backgroundColor: c.input }]}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleSaveBranded} disabled={savingBranded} style={[styles.primaryBtn, { flex: 1, backgroundColor: BRAND }]}>
                  {savingBranded ? <ActivityIndicator size="small" color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Save</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <Modal visible={schedModalOpen} transparent animationType="fade" onRequestClose={() => setSchedModalOpen(false)}>
          <View style={styles.overlay}>
            <View style={[styles.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[styles.cardTitle, { color: c.text }]}>Plan Content Slot</Text>
              <TextInput
                value={schedTitle}
                onChangeText={setSchedTitle}
                placeholder="Content title or idea"
                placeholderTextColor={c.muted}
                style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border, marginTop: 10 }]}
              />
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                {(['post', 'reel', 'story'] as const).map((tp) => (
                  <TouchableOpacity
                    key={tp}
                    onPress={() => setSchedType(tp)}
                    style={[styles.rangeChip, { flex: 1, alignItems: 'center', backgroundColor: schedType === tp ? BRAND : c.input }]}
                  >
                    <Text style={{ color: schedType === tp ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12, textTransform: 'capitalize' }}>
                      {tp}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                value={schedHours}
                onChangeText={setSchedHours}
                keyboardType="numeric"
                placeholder="Hours from now (e.g. 24)"
                placeholderTextColor={c.muted}
                style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]}
              />
              <TextInput
                value={schedNotes}
                onChangeText={setSchedNotes}
                placeholder="Notes (optional)"
                placeholderTextColor={c.muted}
                style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setSchedModalOpen(false)} style={[styles.primaryBtn, { flex: 1, backgroundColor: c.input }]}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleCreateSchedule} disabled={savingSched} style={[styles.primaryBtn, { flex: 1, backgroundColor: BRAND }]}>
                  {savingSched ? <ActivityIndicator size="small" color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Save Slot</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <ScheduledContentModal visible={autoSchedModalOpen} onClose={() => { setAutoSchedModalOpen(false); loadAll(); }} />
        <ReelInsightsModal visible={!!reelInsightItem} reel={reelInsightItem} onClose={() => setReelInsightItem(null)} />
        <ReelOwnerEditModal visible={!!reelEditItem} reel={reelEditItem} onClose={() => setReelEditItem(null)} onUpdated={loadAll} />
        <ArchivedReelsModal visible={archivedOpen} uid={uid} onClose={() => setArchivedOpen(false)} onRestored={loadAll} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: 48, paddingBottom: 12, paddingHorizontal: 14, borderBottomWidth: 0.5 },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  iconBtn: { padding: 4 },
  pillBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16 },
  tabBar: { flexDirection: 'row', borderBottomWidth: 0.5 },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rangeRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  rangeChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  kpiCard: { width: '48.4%', borderRadius: 14, borderWidth: 1, padding: 14 },
  kpiVal: { fontSize: 22, fontWeight: '900', marginBottom: 2 },
  chartWrap: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 140 },
  chartCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  chartTrack: { width: 18, height: 90, borderRadius: 9, justifyContent: 'hidden', overflow: 'hidden' },
  chartBar: { width: '100%', borderRadius: 9 },
  checkRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  sortPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  contentRow: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  thumb: { width: 54, height: 54, borderRadius: 10 },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  smBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  primaryBtn: { paddingVertical: 11, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
  catRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, borderBottomWidth: 0.5 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18 },
  sheet: { borderRadius: 16, borderWidth: 1, padding: 16 },
});

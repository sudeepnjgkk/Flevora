import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, Image, TouchableOpacity, FlatList, Modal, StyleSheet, Alert,
  Linking, Dimensions, ActivityIndicator, ScrollView, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, doc, onSnapshot, deleteDoc, query, where, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT, getReadableAccent } from '../constants/theme';
import { ExplorePostModal } from '../constants/ExplorePostModal';
import { getThumbUrl } from '../constants/searchHelpers';
import { fetchPostsByIds, fetchTaggedPostsPage, fetchUserPostsPage } from '../constants/profileHelpers';
import { fetchUserRepostsPage } from '../constants/repostSystem';
import { EditProfileModal, FollowListModal, HighlightModal, ProfessionalModal, shareProfileLink } from '../constants/ProfileSubModals';
import { ProfileSettingsModal } from '../constants/ProfileSettingsModal';
import { ProfileCustomizationModal } from '../constants/ProfileCustomizationModal';
import {
  buildCustomizedGridList, getProfileAppearance, ProfileLinkItem,
  toggleHideGridItem, togglePinPostOnProfile,
} from '../constants/profileCustomizationSystem';
import { FlevoraActionSheet, FlevoraConfirmSheet } from '../constants/FlevoraActionSheet';
import { SavedLibraryView } from '../constants/SaveModals';
import { NoteModal, NoteDetailModal, canSeeNote } from '../constants/NoteModal';
import { BroadcastRoomModal } from '../constants/BroadcastRoomModal';
import { BroadcastChannelsHub } from '../constants/BroadcastChannelsHub';
import { AccountSwitcherModal } from '../constants/AccountSwitcherModal';
import { triggerDueScheduledPublish } from '../constants/scheduledContentSystem';
import UploadScreen from './upload';

const SCREEN_W = Dimensions.get('window').width;

const formatViewCount = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.max(0, Math.floor(n)));
};

export default function ProfileScreen() {
  const router = useRouter();
  const { c, isDark } = useTheme();
  const uid = auth.currentUser?.uid || '';

  const [user, setUser] = useState<any>(null);
  const [myNote, setMyNote] = useState<any>(null);
  const [myChannels, setMyChannels] = useState<any[]>([]);
  const [activeCh, setActiveCh] = useState<any>(null);
  const [hubOpen, setHubOpen] = useState(false);
  const [myPosts, setMyPosts] = useState<any[]>([]);
  const [postsCursor, setPostsCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [postsHasMore, setPostsHasMore] = useState(false);

  const [repostPosts, setRepostPosts] = useState<any[]>([]);
  const [savedPosts, setSavedPosts] = useState<any[]>([]);
  const [taggedPosts, setTaggedPosts] = useState<any[]>([]);
  const [tab, setTab] = useState<'posts' | 'reels' | 'reposts' | 'saved' | 'tagged'>('posts');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [proOpen, setProOpen] = useState(false);
  const [colsOpen, setColsOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDetailOpen, setNoteDetailOpen] = useState(false);
  const [followMode, setFollowMode] = useState<'followers' | 'following' | 'requests' | 'friends' | null>(null);
  const [hlModal, setHlModal] = useState<{ open: boolean; item: any | null }>({ open: false, item: null });
  const [selectedPost, setSelectedPost] = useState<any | null>(null);
  const [gridMenuPost, setGridMenuPost] = useState<any | null>(null);
  const [deleteTargetPost, setDeleteTargetPost] = useState<any | null>(null);

  useEffect(() => {
    if (!uid) return;
    const u1 = onSnapshot(doc(db, 'users', uid), (s) => { if (s.exists()) setUser({ id: s.id, ...s.data() }); });
    const u2 = onSnapshot(doc(db, 'notes', uid), (s) => setMyNote(s.exists() ? { id: s.id, ...s.data() } : null), () => {});
    const u3 = onSnapshot(query(collection(db, 'channels'), where('ownerUid', '==', uid)), (s) => {
      setMyChannels(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((ch: any) => ch.status !== 'deleted'));
    }, () => {});
    return () => { u1(); u2(); u3(); };
  }, [uid]);

  const loadData = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      await triggerDueScheduledPublish().catch(() => null);
      const pPage = await fetchUserPostsPage(uid, null, 18);
      setMyPosts(pPage.items);
      setPostsCursor(pPage.lastDoc);
      setPostsHasMore(pPage.hasMore);
    } catch (e) {
      console.warn('profile loadData error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [uid]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    if (tab === 'saved' && Array.isArray(user?.savedPosts)) {
      fetchPostsByIds(user.savedPosts).then(setSavedPosts).catch(() => {});
    } else if (tab === 'tagged' && user?.username) {
      fetchTaggedPostsPage(user.username.toLowerCase(), null, 18).then((r) => setTaggedPosts(r.items)).catch(() => {});
    } else if (tab === 'reposts' && uid) {
      fetchUserRepostsPage(uid, null, 18).then((r) => setRepostPosts(r.items)).catch(() => {});
    }
  }, [tab, user?.savedPosts, user?.username, uid, selectedPost]);

  const loadMorePosts = async () => {
    if ((tab !== 'posts' && tab !== 'reels') || !postsHasMore || !postsCursor) return;
    const pPage = await fetchUserPostsPage(uid, postsCursor, 18);
    setMyPosts((prev) => {
      const seen = new Set(prev.map((x) => x.id));
      return [...prev, ...pPage.items.filter((x) => !seen.has(x.id))];
    });
    setPostsCursor(pPage.lastDoc);
    setPostsHasMore(pPage.hasMore);
  };

  const appearance = getProfileAppearance(user);
  const accent = appearance.accentColor || BRAND;
  const accentText = getReadableAccent(accent, isDark);
  const cols = appearance.gridColumns || 3;
  const cellW = (SCREEN_W - 4) / cols;
  const textFont = appearance.textStyle === 'mono' ? 'monospace' : appearance.textStyle === 'editorial' ? 'serif' : undefined;

  const baseGrid =
    tab === 'posts' ? buildCustomizedGridList(myPosts.filter((p) => p.mediaType !== 'video'), user) :
    tab === 'reels' ? buildCustomizedGridList(myPosts.filter((p) => p.mediaType === 'video'), user) :
    tab === 'reposts' ? repostPosts :
    tab === 'saved' ? savedPosts : taggedPosts;

  const friendIds: string[] = (user?.followers || []).filter((id: string) => (user?.following || []).includes(id));

  const followListIds =
    followMode === 'followers' ? (user?.followers || []) :
    followMode === 'following' ? (user?.following || []) :
    followMode === 'friends' ? friendIds :
    (user?.followRequests || []);

  const highlights: any[] = user?.showHighlights !== false && Array.isArray(user?.highlights) ? user.highlights : [];
  const visibleLinks: ProfileLinkItem[] = user?.showLinks !== false && Array.isArray(user?.links)
    ? user.links.filter((l: ProfileLinkItem) => l.visible)
    : [];
  const activeNote = canSeeNote(myNote, uid, uid, user, user) ? myNote : null;
  const isPro = user?.isProfessional || user?.accountType === 'creator' || user?.accountType === 'business';
  const pinnedIds: string[] = Array.isArray(user?.pinnedPostIds) ? user.pinnedPostIds : [];

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => setSwitcherOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} hitSlop={8}>
          {user?.isPrivate && <Ionicons name="lock-closed" size={16} color={c.text} />}
          <Text style={[styles.username, { color: c.text }]}>@{user?.username || 'profile'}</Text>
          {(user?.isVerified || user?.verified) && <Ionicons name="checkmark-circle" size={16} color="#3B82F6" />}
          <Ionicons name="chevron-down" size={16} color={c.text} />
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 15 }}>
          <TouchableOpacity onPress={() => setCustomOpen(true)}><Ionicons name="color-palette-outline" size={23} color={accentText} /></TouchableOpacity>
          <TouchableOpacity onPress={() => setCreateOpen(true)}><Ionicons name="add-circle-outline" size={26} color={c.text} /></TouchableOpacity>
          <TouchableOpacity onPress={() => setSettingsOpen(true)}><Ionicons name="menu-outline" size={28} color={c.text} /></TouchableOpacity>
        </View>
      </View>

      <FlatList
        key={`grid_${cols}`}
        data={baseGrid}
        numColumns={cols}
        keyExtractor={(item) => item.id}
        onEndReached={loadMorePosts}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} tintColor={accentText} />}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 14 }}>
            {user?.showCover !== false && !!user?.coverUrl && (
              <Image source={{ uri: user.coverUrl }} style={styles.coverBanner} resizeMode="cover" />
            )}

            <View style={styles.infoRow}>
              <View style={{ alignItems: 'center' }}>
                <TouchableOpacity onPress={() => (activeNote ? setNoteDetailOpen(true) : setNoteOpen(true))} style={[styles.noteChip, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={{ color: activeNote ? c.text : c.muted, fontSize: 11, fontWeight: '700' }} numberOfLines={1}>
                    {activeNote ? (activeNote.promptQuestion || activeNote.text || 'Note') : '+ Note...'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setEditOpen(true)}>
                  {user?.avatar ? <Image source={{ uri: user.avatar }} style={[styles.avatar, { borderWidth: 2, borderColor: accent }]} /> : (
                    <View style={[styles.avatar, { backgroundColor: accent, justifyContent: 'center', alignItems: 'center' }]}>
                      <Text style={{ color: BRAND_TEXT, fontSize: 26, fontWeight: '700' }}>{(user?.username || 'U')[0].toUpperCase()}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
              <View style={styles.statsRow}>
                <View style={styles.stat}><Text style={[styles.statNum, { color: c.text }]}>{myPosts.length}</Text><Text style={{ color: c.muted, fontSize: 12 }}>Posts</Text></View>
                <TouchableOpacity style={styles.stat} hitSlop={8} onPress={() => setFollowMode('followers')}><Text style={[styles.statNum, { color: c.text }]}>{user?.followers?.length || 0}</Text><Text style={{ color: c.muted, fontSize: 12 }}>Followers</Text></TouchableOpacity>
                <TouchableOpacity style={styles.stat} hitSlop={8} onPress={() => setFollowMode('following')}><Text style={[styles.statNum, { color: c.text }]}>{user?.following?.length || 0}</Text><Text style={{ color: c.muted, fontSize: 12 }}>Following</Text></TouchableOpacity>
                <TouchableOpacity style={styles.stat} hitSlop={8} onPress={() => setFollowMode('friends')}><Text style={[styles.statNum, { color: accentText }]}>{friendIds.length}</Text><Text style={{ color: c.muted, fontSize: 12 }}>Friends</Text></TouchableOpacity>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[styles.fullName, { color: c.text, fontFamily: textFont }]}>{user?.fullName || ''}</Text>
              {user?.showPronouns !== false && !!user?.pronouns && <Text style={{ color: c.muted, fontSize: 12 }}>{user.pronouns}</Text>}
            </View>
            {!!user?.category && user?.showCategoryOnProfile !== false && (
              <Text style={{ color: accentText, fontSize: 12, fontWeight: '700' }}>{user.category}</Text>
            )}
            {user?.showBio !== false && !!user?.bio && (
              <Text style={{ color: c.text, marginTop: 2, fontFamily: textFont }}>{user.bio}</Text>
            )}
            {user?.showLocation !== false && !!user?.location && (
              <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>📍 {user.location}</Text>
            )}
            {visibleLinks.length > 0 ? visibleLinks.map((lnk) => (
              <TouchableOpacity key={lnk.id} onPress={() => Linking.openURL(lnk.url)}>
                <Text style={{ color: accentText, marginTop: 3, fontWeight: '700', fontSize: 13 }}>🔗 {lnk.title}</Text>
              </TouchableOpacity>
            )) : user?.showLinks !== false && !!user?.website ? (
              <TouchableOpacity onPress={() => Linking.openURL(user.website.startsWith('http') ? user.website : `https://${user.website}`)}>
                <Text style={{ color: accentText, marginTop: 2, fontWeight: '600' }}>{user.website}</Text>
              </TouchableOpacity>
            ) : null}
            {!!user?.showContact && (!!user?.contactEmail || !!user?.contactPhone) && (
              <Text style={{ color: c.muted, fontSize: 12, marginTop: 3 }}>
                Contact: {user.contactEmail || user.contactPhone}
              </Text>
            )}

            <TouchableOpacity
              onPress={() => setProOpen(true)}
              style={[styles.proBanner, { backgroundColor: c.card, borderColor: c.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 13 }}>
                  {isPro ? 'Professional Dashboard' : 'Switch to Professional Account'}
                </Text>
                <Text style={{ color: c.muted, fontSize: 11, marginTop: 1 }}>
                  {isPro ? 'View analytics, insights, drafts & creator tools' : 'Unlock Creator/Business analytics & insights'}
                </Text>
              </View>
              <Ionicons name="bar-chart" size={18} color={accentText} />
            </TouchableOpacity>

            <View style={styles.btnRow}>
              <TouchableOpacity style={[styles.actBtn, { backgroundColor: c.input }]} onPress={() => setCustomOpen(true)}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>Customize</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actBtn, { backgroundColor: c.input }]} onPress={() => shareProfileLink(uid, user?.username || 'user')}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>Share</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actBtn, { backgroundColor: c.input }]} onPress={() => setProOpen(true)}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>Dashboard</Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
              <TouchableOpacity onPress={() => (myChannels[0] ? setActiveCh(myChannels[0]) : setHubOpen(true))} style={[styles.colBar, { flex: 1, marginVertical: 0, backgroundColor: c.input }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="megaphone-outline" size={17} color={accentText} />
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>
                    {myChannels[0] ? `${myChannels[0].name} (${myChannels.length})` : 'Broadcast Channels'}
                  </Text>
                </View>
                <Text style={{ color: accentText, fontWeight: '800', fontSize: 12 }}>{myChannels[0] ? 'Open' : 'Create'}</Text>
              </TouchableOpacity>
              {myChannels.length > 0 && (
                <TouchableOpacity onPress={() => setHubOpen(true)} style={{ backgroundColor: c.input, padding: 10, borderRadius: 10 }}>
                  <Ionicons name="list" size={18} color={c.text} />
                </TouchableOpacity>
              )}
            </View>

            {user?.showHighlights !== false && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 10 }}>
                <TouchableOpacity onPress={() => setHlModal({ open: true, item: null })} style={{ alignItems: 'center', width: 62 }}>
                  <View style={[styles.hlCircle, { borderColor: c.border }]}><Ionicons name="add" size={24} color={c.text} /></View>
                  <Text style={{ color: c.text, fontSize: 11, marginTop: 4 }} numberOfLines={1}>New</Text>
                </TouchableOpacity>
                {highlights.map((h) => (
                  <TouchableOpacity key={h.id} onPress={() => setHlModal({ open: true, item: h })} style={{ alignItems: 'center', width: 62 }}>
                    <Image source={{ uri: h.cover }} style={[styles.hlCircle, { borderColor: accent }]} />
                    <Text style={{ color: c.text, fontSize: 11, marginTop: 4 }} numberOfLines={1}>{h.title}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            <View style={[styles.tabs, { borderBottomColor: c.border }]}>
              {([
                { k: 'posts', icon: 'grid-outline' },
                { k: 'reels', icon: 'play-circle-outline' },
                { k: 'reposts', icon: 'repeat-outline' },
                { k: 'saved', icon: 'bookmark-outline' },
                { k: 'tagged', icon: 'person-outline' },
              ] as const)
                .filter((t) => t.k === 'saved' || appearance.visibleTabs.includes(t.k))
                .map((t) => (
                  <TouchableOpacity key={t.k} onPress={() => setTab(t.k)} style={[styles.tabBtn, tab === t.k && { borderBottomColor: accentText, borderBottomWidth: 2 }]}>
                    <Ionicons name={t.icon} size={22} color={tab === t.k ? c.text : c.muted} />
                  </TouchableOpacity>
                ))}
            </View>

            {tab === 'saved' && (
              <TouchableOpacity onPress={() => setColsOpen(true)} style={[styles.colBar, { backgroundColor: c.input }]}>
                <Ionicons name="folder-open-outline" size={18} color={c.text} />
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>Open Saved Library & Collections</Text>
                <Ionicons name="chevron-forward" size={16} color={c.muted} />
              </TouchableOpacity>
            )}
          </View>
        }
        ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: 30 }} color={accentText} /> : <Text style={{ color: c.muted, textAlign: 'center', marginTop: 40 }}>Nothing here yet.</Text>}
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => setSelectedPost(item)} onLongPress={() => item.uid === uid && setGridMenuPost(item)} style={{ margin: 0.6 }}>
            <Image source={{ uri: getThumbUrl(item) }} style={{ width: cellW, height: cellW }} />
            {item._isPinned && <Ionicons name="pin" size={15} color={accent} style={{ position: 'absolute', top: 6, left: 6 }} />}
            {item.mediaType === 'video' && <Ionicons name="play" size={16} color="#fff" style={styles.badge} />}
            {Array.isArray(item.media) && item.media.length > 1 && <Ionicons name="copy" size={14} color="#fff" style={styles.badge} />}
            {(tab === 'posts' || tab === 'reels') && (tab === 'reels' || item.mediaType === 'video' || (typeof item.views === 'number' && item.views > 0)) && (
              <View style={styles.viewsBadge}>
                <Ionicons name="eye-outline" size={13} color="#fff" />
                <Text style={styles.viewsTxt}>{formatViewCount(Number(item.views || 0))}</Text>
              </View>
            )}
          </TouchableOpacity>
        )}
      />

      <FlevoraActionSheet
        visible={!!gridMenuPost}
        title={gridMenuPost?.caption || 'Manage Post'}
        items={gridMenuPost ? [
          {
            key: 'pin',
            label: pinnedIds.includes(gridMenuPost.id) ? 'Unpin from Profile' : 'Pin to Profile',
            icon: 'pin-outline',
            onPress: async () => {
              const res = await togglePinPostOnProfile(uid, gridMenuPost.id, pinnedIds);
              if (!res.ok) Alert.alert('Pin Limit', res.error || 'Limit reached');
            },
          },
          {
            key: 'hide',
            label: 'Hide from Profile Grid',
            icon: 'eye-off-outline',
            onPress: () => toggleHideGridItem(uid, gridMenuPost.id, true),
          },
          {
            key: 'del',
            label: 'Delete Post',
            icon: 'trash-outline',
            destructive: true,
            dividerBefore: true,
            onPress: () => setDeleteTargetPost(gridMenuPost),
          },
        ] : []}
        onClose={() => setGridMenuPost(null)}
      />

      <FlevoraConfirmSheet
        visible={!!deleteTargetPost}
        title="Delete Post?"
        message="This post will be permanently deleted from your profile and feed."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (deleteTargetPost) {
            await deleteDoc(doc(db, 'posts', deleteTargetPost.id));
            setMyPosts((p) => p.filter((x) => x.id !== deleteTargetPost.id));
          }
        }}
        onClose={() => setDeleteTargetPost(null)}
      />

      <EditProfileModal visible={editOpen} user={user} uid={uid} onClose={() => setEditOpen(false)} onOpenCustomize={() => setCustomOpen(true)} />
      <ProfileCustomizationModal visible={customOpen} uid={uid} user={user} posts={myPosts} onClose={() => setCustomOpen(false)} onOpenHighlights={() => setHlModal({ open: true, item: null })} />
      <FollowListModal mode={followMode} ids={followListIds} ownerUid={uid} me={user} myUid={uid} onClose={() => setFollowMode(null)} />
      <HighlightModal visible={hlModal.open} uid={uid} user={user} activeHighlight={hlModal.item} onClose={() => setHlModal({ open: false, item: null })} />
      <ProfessionalModal visible={proOpen} uid={uid} user={user} posts={myPosts} onClose={() => setProOpen(false)} />
      <ProfileSettingsModal visible={settingsOpen} onClose={() => setSettingsOpen(false)} onOpenEdit={() => setEditOpen(true)} onOpenRequests={() => setFollowMode('requests')} onOpenPro={() => setProOpen(true)} onOpenCustomize={() => setCustomOpen(true)} />
      <AccountSwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} currentUid={uid} />
      <ExplorePostModal post={selectedPost} author={user} me={user} onClose={() => setSelectedPost(null)} onPressTag={(t) => router.navigate({ pathname: '/explore', params: { q: t } } as any)} onPressPlace={(p) => router.navigate({ pathname: '/explore', params: { q: p } } as any)} />
      <NoteModal visible={noteOpen} me={user} users={[]} activeNote={activeNote} onClose={() => setNoteOpen(false)} />
      <NoteDetailModal visible={noteDetailOpen} note={activeNote} owner={user} me={user} myUid={uid} onEditOwn={() => setNoteOpen(true)} onClose={() => setNoteDetailOpen(false)} />
      <BroadcastRoomModal visible={!!activeCh} channel={activeCh} myUid={uid} me={user} onClose={() => setActiveCh(null)} />
      <BroadcastChannelsHub visible={hubOpen} myUid={uid} me={user} onClose={() => setHubOpen(false)} />
      <Modal visible={colsOpen} animationType="slide" onRequestClose={() => setColsOpen(false)}>
        <View style={[styles.container, { backgroundColor: c.background }]}>
          <View style={[styles.topBar, { borderBottomWidth: 0.5, borderBottomColor: c.border }]}>
            <TouchableOpacity onPress={() => setColsOpen(false)}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>Saved & Collections</Text>
            <View style={{ width: 24 }} />
          </View>
          <SavedLibraryView user={user} myUid={uid} />
        </View>
      </Modal>
      <Modal visible={createOpen} animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <View style={{ flex: 1 }}>
          <TouchableOpacity onPress={() => setCreateOpen(false)} style={{ position: 'absolute', top: 46, right: 16, zIndex: 50, padding: 6 }}>
            <Ionicons name="close" size={26} color={c.text} />
          </TouchableOpacity>
          <UploadScreen />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 46 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 10 },
  username: { fontSize: 19, fontWeight: '800' },
  coverBanner: { width: '100%', height: 116, borderRadius: 14, marginBottom: 10 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 18, marginBottom: 10 },
  noteChip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, marginBottom: -8, zIndex: 5, maxWidth: 92 },
  avatar: { width: 82, height: 82, borderRadius: 41 },
  statsRow: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', paddingVertical: 4, paddingHorizontal: 6 },
  statNum: { fontSize: 17, fontWeight: '800' },
  fullName: { fontSize: 14, fontWeight: '700' },
  proBanner: { flexDirection: 'row', alignItems: 'center', padding: 11, borderRadius: 12, borderWidth: 1, marginTop: 10 },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  hlCircle: { width: 58, height: 58, borderRadius: 29, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, marginTop: 4 },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  colBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 11, borderRadius: 10, marginVertical: 8 },
  badge: { position: 'absolute', top: 6, right: 6 },
  viewsBadge: { position: 'absolute', bottom: 6, left: 6, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  viewsTxt: { color: '#fff', fontSize: 11, fontWeight: '700' },
});

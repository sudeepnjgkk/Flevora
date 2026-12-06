import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Image, TouchableOpacity, FlatList, Dimensions, StyleSheet, RefreshControl, Modal, TextInput, ActivityIndicator, AppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useFocusEffect, useRouter } from 'expo-router';
import { collection, query, orderBy, limit, onSnapshot, doc, updateDoc, arrayUnion, arrayRemove, addDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../config';
import { FeedHeader, CommentModal } from '../constants/FeedHeader';
import { ShareModal } from '../constants/ShareModal';
import { StoryViewerModal } from '../constants/StoryViewerModal';
import { useTheme, BRAND, BRAND_TEXT, NEON } from '../constants/theme';
import { useLang } from '../constants/i18n';
import { AnimatedLikeButton, DoubleTapHeartOverlay } from '../constants/LikeComponents';
import { formatLikesLabel, togglePostLike } from '../constants/likeSystem';
import { RepostButton, RepostSheetModal, RepostersModal } from '../constants/RepostModals';
import { saveRepostThought, toggleRepost } from '../constants/repostSystem';
import { SaveButton, SaveCollectionSheet } from '../constants/SaveModals';
import { toggleSavePost } from '../constants/saveSystem';
import { PhotoTagCoord, getAspectHeightRatio, updatePublishedPost } from '../constants/postCreationSystem';
import { FlevoraActionSheet, FlevoraConfirmSheet, SheetActionItem } from '../constants/FlevoraActionSheet';
import { HomeCarousel, RichCaption } from '../constants/HomeFeedExtras';
import { useTabFocused } from '../constants/CustomTabBar';
import {
  getOptimizedVideoUrl, getVideoPosterUrl, resolveVideoPolicy,
  trackVideoPreloadState, videoT,
} from '../constants/videoPreloadSystem';

const W = Dimensions.get('window').width;

const formatTime = (ts: any) => {
  const date = typeof ts?.toDate === 'function' ? ts.toDate() : null;
  if (!date || typeof date.getTime !== 'function') return 'Just now';
  const diff = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diff < 1) return 'Just now';
  if (diff < 60) return `${diff}m ago`;
  if (diff < 1440) return `${Math.floor(diff / 60)}h ago`;
  return `${Math.floor(diff / 1440)}d ago`;
};

function PostVideo({
  uri, posterUri, mediaHeight, active, isNext, focused, appActive, autoplayAllowed, preferLite,
  muted, onToggleMute, tapToPlayLabel, errorLabel, retryLabel, onOpenReel, onDoubleTap,
}: {
  uri: string; posterUri: string; mediaHeight: number; active: boolean; isNext: boolean; focused: boolean;
  appActive: boolean; autoplayAllowed: boolean; preferLite: boolean;
  muted: boolean; onToggleMute: () => void;
  tapToPlayLabel: string; errorLabel: string; retryLabel: string;
  onOpenReel: () => void; onDoubleTap: () => void;
}) {
  const [manualStarted, setManualStarted] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);

  const playUrl = useMemo(() => getOptimizedVideoUrl(uri, preferLite), [uri, preferLite]);
  const shouldMountPlayer = Boolean(playUrl && focused && appActive && ((active && (autoplayAllowed || manualStarted)) || (isNext && autoplayAllowed)));

  const player = useVideoPlayer(shouldMountPlayer ? playUrl : '', (p) => {
    p.loop = true;
    p.muted = active ? muted : true;
  });

  useEffect(() => {
    if (!active) setManualStarted(false);
  }, [active]);

  useEffect(() => {
    if (!shouldMountPlayer || typeof player?.addListener !== 'function') return;
    const sub = player.addListener('statusChange', ({ status }) => {
      setBuffering(status === 'loading');
      setFailed(status === 'error');
      if (status === 'readyToPlay') trackVideoPreloadState(uri, active ? 'playing' : 'ready');
      else if (status === 'error') trackVideoPreloadState(uri, 'failed');
    });
    return () => sub?.remove?.();
  }, [player, shouldMountPlayer, uri, active]);

  useEffect(() => {
    if (!shouldMountPlayer) return;
    player.muted = active ? muted : true;
    if (active && (autoplayAllowed || manualStarted)) {
      trackVideoPreloadState(uri, 'playing');
      player.play();
    } else {
      if (isNext && autoplayAllowed) trackVideoPreloadState(uri, 'preloading');
      else trackVideoPreloadState(uri, 'paused');
      player.pause();
    }
  }, [shouldMountPlayer, active, isNext, muted, autoplayAllowed, manualStarted, player, uri]);

  return (
    <View style={[s.mediaWrap, { height: mediaHeight }]}>
      {!!posterUri && <Image source={{ uri: posterUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
      <DoubleTapHeartOverlay
        onDoubleTap={onDoubleTap}
        onSingleTap={() => {
          if (!autoplayAllowed && !manualStarted) { setManualStarted(true); return; }
          try { player.pause(); } catch {}
          onOpenReel();
        }}
      >
        {shouldMountPlayer ? (
          <VideoView player={player} style={[s.media, { height: mediaHeight }]} surfaceType="textureView" nativeControls={false} contentFit="cover" />
        ) : (
          <View style={[s.media, { height: mediaHeight }]} />
        )}
      </DoubleTapHeartOverlay>

      {!autoplayAllowed && !manualStarted && active && !failed && (
        <TouchableOpacity onPress={() => setManualStarted(true)} style={s.dataSaverPill} activeOpacity={0.85}>
          <Ionicons name="play" size={16} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{tapToPlayLabel}</Text>
        </TouchableOpacity>
      )}

      {buffering && active && !failed && (
        <ActivityIndicator size="small" color={BRAND} style={s.loaderCenter} />
      )}

      {failed && active && (
        <View style={s.errOverlay}>
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{errorLabel}</Text>
          <TouchableOpacity onPress={() => { setFailed(false); setManualStarted(true); try { player.replace(playUrl); } catch {} }} style={s.retryBtn}>
            <Text style={{ color: BRAND_TEXT, fontSize: 12, fontWeight: '800' }}>{retryLabel}</Text>
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity onPress={onToggleMute} style={s.volBtn} hitSlop={10}>
        <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={17} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const { lang } = useLang();
  const VL = videoT(lang);
  const uid = auth.currentUser?.uid || '';
  const tabFocused = useTabFocused(0);
  const [focused, setFocused] = useState(true);
  const effectiveFocused = tabFocused !== null ? tabFocused : focused;
  const [appActive, setAppActive] = useState(true);
  const [feedMuted, setFeedMuted] = useState(false);
  const [posts, setPosts] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [userMap, setUserMap] = useState<Record<string, any>>({});
  const [me, setMe] = useState<any>(null);
  const [activeId, setActiveId] = useState('');
  const [limitCount, setLimitCount] = useState(10);
  const [showTagsFor, setShowTagsFor] = useState<Record<string, boolean>>({});
  const [commentPost, setCommentPost] = useState<any>(null);
  const [sharePost, setSharePost] = useState<any>(null);
  const [repostTarget, setRepostTarget] = useState<any>(null);
  const [repostersUids, setRepostersUids] = useState<string[] | null>(null);
  const [saveTarget, setSaveTarget] = useState<any>(null);
  const [editPost, setEditPost] = useState<any>(null);
  const [editCap, setEditCap] = useState('');
  const [editLoc, setEditLoc] = useState('');
  const [storyList, setStoryList] = useState<any[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [menuPost, setMenuPost] = useState<any>(null);
  const [deleteConfirmPost, setDeleteConfirmPost] = useState<any>(null);
  const [accountMenu, setAccountMenu] = useState<{ targetUid: string; stories: any[] } | null>(null);

  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setAppActive(st === 'active'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const u1 = onSnapshot(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(limitCount)), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setPosts(list);
      if (list[0] && !activeId) setActiveId(list[0].id);
    }, () => {});
    const u2 = onSnapshot(collection(db, 'users'), (snap) => {
      const m: Record<string, any> = {};
      snap.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; });
      setUserMap(m);
      if (uid && m[uid]) setMe(m[uid]);
    }, () => {});
    const u3 = onSnapshot(query(collection(db, 'stories'), orderBy('createdAt', 'desc')), (snap) => {
      const now = Date.now();
      setStories(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((st: any) => !st.expiresAt || st.expiresAt > now));
    }, () => {});
    return () => { u1(); u2(); u3(); };
  }, [uid, limitCount]);

  const toggleLike = (post: any, forceLike = false) => {
    const prevLikes: string[] = Array.isArray(post.likes) ? post.likes : [];
    togglePostLike({
      post, myUid: uid, me, targetUser: userMap[post.uid], forceLike,
      onOptimistic: (nextLiked) => {
        const nextLikes = nextLiked ? Array.from(new Set([...prevLikes, uid])) : prevLikes.filter((x) => x !== uid);
        setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, likes: nextLikes } : p)));
      },
      onRollback: () => {
        setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, likes: prevLikes } : p)));
      },
    });
  };

  const toggleSave = (post: any) => {
    const prevSaved: string[] = Array.isArray(me?.savedPosts) ? me.savedPosts : [];
    toggleSavePost({
      postId: post.id, myUid: uid, me,
      onOptimistic: (nextSaved) => {
        const nextList = nextSaved ? Array.from(new Set([...prevSaved, post.id])) : prevSaved.filter((x) => x !== post.id);
        setMe((prev: any) => (prev ? { ...prev, savedPosts: nextList } : prev));
      },
      onRollback: () => setMe((prev: any) => (prev ? { ...prev, savedPosts: prevSaved } : prev)),
    });
  };

  const openUserProfile = (targetUid: string) => {
    if (!targetUid) return;
    if (targetUid === uid) router.push('/profile' as any);
    else router.push(`/user/${targetUid}` as any);
  };

  const onView = useRef(({ viewableItems }: any) => { if (viewableItems[0]?.item?.id) setActiveId(viewableItems[0].item.id); }).current;

  const visiblePosts = posts.filter((p) => {
    if (p.uid === uid) return true;
    if (p.audience === 'closeFriends') return Array.isArray(p.allowedUids) && p.allowedUids.includes(uid);
    if (p.audience === 'followers') return Array.isArray(me?.following) && me.following.includes(p.uid);
    return true;
  });

  const policy = resolveVideoPolicy(me, false);
  const activeIdx = visiblePosts.findIndex((p) => p.id === activeId);
  const nextVideoPostId = policy.preloadWindow > 0 && activeIdx >= 0
    ? (visiblePosts.slice(activeIdx + 1).find((p) => p.mediaType === 'video' || (Array.isArray(p.mediaTypes) && p.mediaTypes.includes('video')))?.id || '')
    : '';

  const postSheetItems: SheetActionItem[] = menuPost ? [
    ...(menuPost.uid === uid ? [
      { key: 'edit', label: 'Edit Caption & Location', icon: 'create-outline' as const, onPress: () => { setEditPost(menuPost); setEditCap(menuPost.caption || ''); setEditLoc(menuPost.location || ''); } },
    ] : []),
    { key: 'save', label: 'Save to Collection', icon: 'bookmark-outline', onPress: () => setSaveTarget(menuPost) },
    { key: 'share', label: 'Share Post', icon: 'paper-plane-outline', onPress: () => setSharePost(menuPost) },
    ...(menuPost.uid !== uid ? [
      { key: 'report', label: 'Report Post', icon: 'flag-outline' as const, destructive: true, dividerBefore: true, onPress: () => addDoc(collection(db, 'reports'), { postId: menuPost.id, type: 'post', status: 'pending', reportedBy: uid, createdAt: serverTimestamp() }) },
    ] : [
      { key: 'delete', label: 'Delete Post', icon: 'trash-outline' as const, destructive: true, dividerBefore: true, onPress: () => setDeleteConfirmPost(menuPost) },
    ]),
  ] : [];

  const accountSheetItems: SheetActionItem[] = accountMenu ? [
    ...(accountMenu.stories.length > 0 ? [{ key: 'story', label: 'View Story', icon: 'radio-button-on-outline' as const, onPress: () => setStoryList(accountMenu.stories) }] : []),
    { key: 'profile', label: 'View Profile', icon: 'person-outline', onPress: () => openUserProfile(accountMenu.targetUid) },
    ...(accountMenu.targetUid !== uid ? [{
      key: 'mute',
      label: Array.isArray(me?.mutedUsers) && me.mutedUsers.includes(accountMenu.targetUid) ? 'Unmute Account' : 'Mute Account',
      icon: 'volume-mute-outline' as const,
      destructive: true,
      onPress: () => {
        const isMuted = Array.isArray(me?.mutedUsers) && me.mutedUsers.includes(accountMenu.targetUid);
        updateDoc(doc(db, 'users', uid), { mutedUsers: isMuted ? arrayRemove(accountMenu.targetUid) : arrayUnion(accountMenu.targetUid) });
      },
    }] : []),
  ] : [];

  const renderPhotoWithTags = (uri: string, post: any, slideIdx: number, mediaHeight: number) => {
    const tags: PhotoTagCoord[] = Array.isArray(post.photoTags)
      ? post.photoTags.filter((t: PhotoTagCoord) => t.slideIdx === slideIdx)
      : [];
    const tagsVisible = Boolean(showTagsFor[`${post.id}_${slideIdx}`]);

    return (
      <View style={{ width: W, height: mediaHeight }}>
        <DoubleTapHeartOverlay onDoubleTap={() => toggleLike(post, true)}>
          <Image source={{ uri }} style={[s.media, { height: mediaHeight }]} resizeMode="cover" />
        </DoubleTapHeartOverlay>
        {tags.length > 0 && (
          <TouchableOpacity
            onPress={() => setShowTagsFor((p) => ({ ...p, [`${post.id}_${slideIdx}`]: !p[`${post.id}_${slideIdx}`] }))}
            style={s.tagBadge}
            hitSlop={10}
          >
            <Ionicons name="person" size={13} color="#fff" />
          </TouchableOpacity>
        )}
        {tagsVisible && tags.map((tg) => (
          <TouchableOpacity
            key={`${tg.uid}_${tg.slideIdx}`}
            onPress={() => openUserProfile(tg.uid)}
            style={[s.floatingTag, { left: `${Math.round(tg.x * 100)}%`, top: `${Math.round(tg.y * 100)}%` }]}
          >
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>@{tg.username}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <FlatList
        data={visiblePosts}
        keyExtractor={(i) => i.id}
        ListHeaderComponent={<FeedHeader />}
        onViewableItemsChanged={onView}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        windowSize={5}
        maxToRenderPerBatch={3}
        initialNumToRender={4}
        removeClippedSubviews
        onEndReached={() => setLimitCount((n) => n + 10)}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setTimeout(() => setRefreshing(false), 600); }} />}
        renderItem={({ item }) => {
          try {
            const owner = userMap[item.uid];
            const dp = owner?.photoUrl || owner?.avatar || item.avatar || '';
            const uname = owner?.username || item.username || 'user';
            const collabs: any[] = Array.isArray(item.collaborators)
              ? item.collaborators.map((cid: string) => userMap[cid]).filter(Boolean)
              : [];
            const userStories = Array.isArray(stories) ? stories.filter((st) => st.uid === item.uid) : [];
            const hasStory = userStories.length > 0;
            const likesArr = Array.isArray(item.likes) ? item.likes : [];
            const liked = likesArr.includes(uid);
            const saved = Array.isArray(me?.savedPosts) && me.savedPosts.includes(item.id);
            const repostsArr = Array.isArray(item.reposts) ? item.reposts : [];
            const myFollowing = Array.isArray(me?.following) ? me.following : [];
            const reposted = repostsArr.includes(uid);
            const reposterFriendUid = repostsArr.find((rUid: string) => rUid !== uid && myFollowing.includes(rUid));
            const mediaArr: string[] = Array.isArray(item.media) && item.media.length > 0 ? item.media : [item.mediaUrl].filter(Boolean);
            const likesText = typeof formatLikesLabel === 'function' ? formatLikesLabel(likesArr.length) : `${likesArr.length} likes`;
            const posterUri = getVideoPosterUrl(item, policy.lowerQualityPreviews);
            const mediaHeight = W * Math.min(1.4, getAspectHeightRatio(item.aspectRatio));

            return (
              <View style={[s.card, { borderBottomColor: c.border }]}>
                {!!reposterFriendUid && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingTop: 8 }}>
                    <Ionicons name="repeat" size={14} color={c.success} />
                    <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>
                      @{userMap[reposterFriendUid]?.username || 'friend'} reposted
                      {item.repostThoughts?.[reposterFriendUid] ? ` • "${item.repostThoughts[reposterFriendUid]}"` : ''}
                    </Text>
                  </View>
                )}

                <View style={s.rowHead}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <TouchableOpacity onPress={() => (hasStory ? setStoryList(userStories) : openUserProfile(item.uid))} onLongPress={() => setAccountMenu({ targetUid: item.uid, stories: userStories })} style={[s.avRing, { borderColor: hasStory ? NEON.pink : 'transparent' }]}>
                      {dp ? <Image source={{ uri: dp }} style={s.av} /> : <View style={[s.av, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}><Ionicons name="person" size={18} color={BRAND_TEXT} /></View>}
                    </TouchableOpacity>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                        <TouchableOpacity onPress={() => openUserProfile(item.uid)} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                          <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>@{uname}</Text>
                          {owner?.verified && <Ionicons name="checkmark-circle" size={14} color="#3B82F6" />}
                        </TouchableOpacity>
                        {collabs.map((co) => (
                          <TouchableOpacity key={co.id} onPress={() => openUserProfile(co.id)}>
                            <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>& @{co.username}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      {!!item.location && <Text style={{ color: c.muted, fontSize: 11 }}>{item.location}</Text>}
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => setMenuPost(item)} hitSlop={8}><Ionicons name="ellipsis-vertical" size={18} color={c.muted} /></TouchableOpacity>
                </View>

                {mediaArr.length > 1 ? (
                  <HomeCarousel
                    mediaArr={mediaArr}
                    renderSlide={(uri, idx) => (
                      item.mediaTypes?.[idx] === 'video' ? (
                        <PostVideo
                          key={idx}
                          uri={uri}
                          posterUri={posterUri}
                          mediaHeight={mediaHeight}
                          active={item.id === activeId}
                          isNext={item.id === nextVideoPostId && idx === 0}
                          focused={effectiveFocused}
                          appActive={appActive}
                          autoplayAllowed={policy.autoplayAllowed}
                          preferLite={policy.preferLiteQuality}
                          muted={feedMuted}
                          onToggleMute={() => setFeedMuted((m) => !m)}
                          tapToPlayLabel={VL.tapToPlay}
                          errorLabel={VL.videoFailed}
                          retryLabel={VL.retry}
                          onOpenReel={() => router.push(`/reels?startId=${item.id}` as any)}
                          onDoubleTap={() => toggleLike(item, true)}
                        />
                      ) : (
                        <View key={idx}>{renderPhotoWithTags(uri, item, idx, mediaHeight)}</View>
                      )
                    )}
                  />
                ) : item.mediaType === 'video' ? (
                  <PostVideo
                    uri={item.mediaUrl}
                    posterUri={posterUri}
                    mediaHeight={mediaHeight}
                    active={item.id === activeId}
                    isNext={item.id === nextVideoPostId}
                    focused={effectiveFocused}
                    appActive={appActive}
                    autoplayAllowed={policy.autoplayAllowed}
                    preferLite={policy.preferLiteQuality}
                    muted={feedMuted}
                    onToggleMute={() => setFeedMuted((m) => !m)}
                    tapToPlayLabel={VL.tapToPlay}
                    errorLabel={VL.videoFailed}
                    retryLabel={VL.retry}
                    onOpenReel={() => router.push(`/reels?startId=${item.id}` as any)}
                    onDoubleTap={() => toggleLike(item, true)}
                  />
                ) : (
                  renderPhotoWithTags(item.mediaUrl, item, 0, mediaHeight)
                )}

                <View style={s.actions}>
                  <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
                    <AnimatedLikeButton liked={liked} onPress={() => toggleLike(item, false)} />
                    {!item.commentsDisabled && <TouchableOpacity onPress={() => setCommentPost(item)}><Ionicons name="chatbubble-outline" size={23} color={c.text} /></TouchableOpacity>}
                    {item.allowReshare !== false && (
                      <RepostButton reposted={reposted} count={repostsArr.length} onPress={() => setRepostTarget(item)} onLongPressCount={() => setRepostersUids(repostsArr)} />
                    )}
                    {item.allowReshare !== false && <TouchableOpacity onPress={() => setSharePost(item)}><Ionicons name="paper-plane-outline" size={23} color={c.text} /></TouchableOpacity>}
                  </View>
                  <SaveButton saved={saved} size={23} onPress={() => toggleSave(item)} onLongPress={() => setSaveTarget(item)} />
                </View>

                <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>
                    {item.hideLikeCount && item.uid !== uid ? 'Liked by others' : likesText}
                  </Text>
                  {!!item.repostThoughts?.[uid] && <Text style={{ color: c.success, fontSize: 12, fontWeight: '600', marginTop: 2 }}>Your thought: "{item.repostThoughts[uid]}"</Text>}
                  {!!item.caption && (
                    <RichCaption
                      authorUsername={uname}
                      caption={item.caption}
                      userMap={userMap}
                      onOpenUser={openUserProfile}
                      onOpenTag={(tag) => router.navigate({ pathname: '/explore', params: { q: tag } } as any)}
                    />
                  )}
                  {!item.commentsDisabled && !!item.commentsCount && <TouchableOpacity onPress={() => setCommentPost(item)}><Text style={{ color: c.muted, fontSize: 12, marginTop: 3 }}>View all {item.commentsCount} comments</Text></TouchableOpacity>}
                  <Text style={{ color: c.muted, fontSize: 11, marginTop: 3 }}>{formatTime(item.createdAt)}</Text>
                </View>
              </View>
            );
          } catch (err: any) {
            return (
              <View style={{ padding: 14, borderBottomWidth: 0.5, borderBottomColor: c.border }}>
                <Text style={{ color: c.muted, fontSize: 12 }}>Post unavailable ({err?.message || 'render error'})</Text>
              </View>
            );
          }
        }}
      />

      <FlevoraActionSheet
        visible={!!menuPost}
        title={menuPost?.uid === uid ? 'Your Post' : `@${userMap[menuPost?.uid]?.username || 'Post'}`}
        subtitle={menuPost?.caption || undefined}
        items={postSheetItems}
        onClose={() => setMenuPost(null)}
      />
      <FlevoraConfirmSheet
        visible={!!deleteConfirmPost}
        title="Delete Post?"
        message="This post will be permanently removed from your profile and feed."
        confirmLabel="Delete"
        onConfirm={() => { if (deleteConfirmPost) deleteDoc(doc(db, 'posts', deleteConfirmPost.id)); }}
        onClose={() => setDeleteConfirmPost(null)}
      />
      <FlevoraActionSheet
        visible={!!accountMenu}
        title="Account Options"
        items={accountSheetItems}
        onClose={() => setAccountMenu(null)}
      />

      <CommentModal postId={commentPost?.id || null} post={commentPost} onClose={() => setCommentPost(null)} />
      <ShareModal post={sharePost} onClose={() => setSharePost(null)} />
      <StoryViewerModal visible={!!storyList} stories={storyList || []} onClose={() => setStoryList(null)} onAddStory={() => {}} />
      <RepostSheetModal visible={!!repostTarget} post={repostTarget} myUid={uid} onClose={() => setRepostTarget(null)} onRepost={(th) => toggleRepost({ post: repostTarget, myUid: uid, me, owner: userMap[repostTarget.uid], thought: th })} onSaveThought={(th) => saveRepostThought(repostTarget.id, uid, th)} onRemoveRepost={() => toggleRepost({ post: repostTarget, myUid: uid, me, forceRemove: true })} onOpenReposters={() => setRepostersUids(Array.isArray(repostTarget.reposts) ? repostTarget.reposts : [])} />
      <RepostersModal visible={!!repostersUids} uids={repostersUids || []} me={me} myUid={uid} onClose={() => setRepostersUids(null)} />
      <SaveCollectionSheet visible={!!saveTarget} post={saveTarget} myUid={uid} me={me} onClose={() => setSaveTarget(null)} />

      <Modal visible={!!editPost} transparent animationType="slide" onRequestClose={() => setEditPost(null)}>
        <View style={s.eBg}><View style={[s.eCard, { backgroundColor: c.card }]}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>Edit Post</Text>
          <TextInput value={editCap} onChangeText={setEditCap} multiline placeholder="Caption..." placeholderTextColor={c.muted} style={[s.eInp, { backgroundColor: c.input, color: c.text }]} />
          <TextInput value={editLoc} onChangeText={setEditLoc} placeholder="Location..." placeholderTextColor={c.muted} style={[s.eInp, { backgroundColor: c.input, color: c.text }]} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity onPress={() => setEditPost(null)} style={[s.eBtn, { backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity onPress={async () => { const hashtags = Array.from(new Set((editCap.match(/#\w+/g) || []).map((h) => h.toLowerCase()))); await updatePublishedPost(editPost.id, { caption: editCap.trim(), location: editLoc.trim(), hashtags }); setEditPost(null); }} style={[s.eBtn, { backgroundColor: BRAND }]}><Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Save</Text></TouchableOpacity>
          </View>
        </View></View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderBottomWidth: 0.5 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  avRing: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, justifyContent: 'center', alignItems: 'center', padding: 2 },
  av: { width: 32, height: 32, borderRadius: 16 },
  mediaWrap: { width: W, height: W * 1.15, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  media: { width: W, height: W * 1.15, backgroundColor: '#000' },
  volBtn: { position: 'absolute', right: 12, bottom: 12, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', zIndex: 20, elevation: 20 },
  tagBadge: { position: 'absolute', left: 12, bottom: 12, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center', zIndex: 20 },
  floatingTag: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.78)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, transform: [{ translateX: -24 }, { translateY: -12 }], zIndex: 22 },
  dataSaverPill: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.72)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, zIndex: 18 },
  loaderCenter: { position: 'absolute', zIndex: 18 },
  errOverlay: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.78)', padding: 14, borderRadius: 12, alignItems: 'center', gap: 8, zIndex: 22 },
  retryBtn: { backgroundColor: BRAND, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10 },
  eBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  eCard: { borderRadius: 16, padding: 16, gap: 10 },
  eInp: { borderRadius: 10, padding: 12 },
  eBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
});

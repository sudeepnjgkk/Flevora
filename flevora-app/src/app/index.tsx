import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Image, TouchableOpacity, FlatList, ScrollView, Dimensions, StyleSheet, RefreshControl, Modal, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useFocusEffect, useRouter } from 'expo-router';
import { collection, query, orderBy, limit, onSnapshot, doc, updateDoc, arrayUnion, arrayRemove, addDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../config';
import { FeedHeader, CommentModal } from '../constants/FeedHeader';
import { ShareModal } from '../constants/ShareModal';
import { StoryViewerModal } from '../constants/StoryViewerModal';
import { useTheme, BRAND, BRAND_TEXT, NEON } from '../constants/theme';
import { AnimatedLikeButton, DoubleTapHeartOverlay } from '../constants/LikeComponents';
import { formatLikesLabel, togglePostLike } from '../constants/likeSystem';
import { RepostButton, RepostSheetModal, RepostersModal } from '../constants/RepostModals';
import { saveRepostThought, toggleRepost } from '../constants/repostSystem';
import { SaveButton, SaveCollectionSheet } from '../constants/SaveModals';
import { toggleSavePost } from '../constants/saveSystem';
import { updatePublishedPost } from '../constants/postCreationSystem';
import { FlevoraActionSheet, FlevoraConfirmSheet, SheetActionItem } from '../constants/FlevoraActionSheet';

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

function PostVideo({ uri, active, focused, onOpenReel, onDoubleTap }: { uri: string; active: boolean; focused: boolean; onOpenReel: () => void; onDoubleTap: () => void }) {
  const [muted, setMuted] = useState(false);
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.muted = false; });

  useEffect(() => { player.muted = muted; }, [muted, player]);
  useEffect(() => {
    if (focused && active) { player.muted = muted; player.play(); } else { player.pause(); }
  }, [focused, active, muted, player]);

  return (
    <View style={s.mediaWrap}>
      <DoubleTapHeartOverlay onDoubleTap={onDoubleTap} onSingleTap={() => { player.pause(); onOpenReel(); }}>
        <VideoView player={player} style={s.media} surfaceType="textureView" nativeControls={false} contentFit="cover" />
      </DoubleTapHeartOverlay>
      <TouchableOpacity onPress={() => setMuted((m) => !m)} style={s.volBtn} hitSlop={10}>
        <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={17} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';
  const [focused, setFocused] = useState(true);
  const [posts, setPosts] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [userMap, setUserMap] = useState<Record<string, any>>({});
  const [me, setMe] = useState<any>(null);
  const [activeId, setActiveId] = useState('');
  const [limitCount, setLimitCount] = useState(10);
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

  const onView = useRef(({ viewableItems }: any) => { if (viewableItems[0]?.item?.id) setActiveId(viewableItems[0].item.id); }).current;

  const visiblePosts = posts.filter((p) => {
    if (p.uid === uid) return true;
    if (p.audience === 'closeFriends') return Array.isArray(p.allowedUids) && p.allowedUids.includes(uid);
    if (p.audience === 'followers') return Array.isArray(me?.following) && me.following.includes(p.uid);
    return true;
  });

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
    { key: 'profile', label: 'View Profile', icon: 'person-outline', onPress: () => router.push(`/user/${accountMenu.targetUid}` as any) },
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

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <FlatList
        data={visiblePosts}
        keyExtractor={(i) => i.id}
        ListHeaderComponent={<FeedHeader />}
        onViewableItemsChanged={onView}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        onEndReached={() => setLimitCount((n) => n + 10)}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); setTimeout(() => setRefreshing(false), 600); }} />}
        renderItem={({ item }) => {
          try {
            const owner = userMap[item.uid];
            const dp = owner?.photoUrl || owner?.avatar || item.avatar || '';
            const uname = owner?.username || item.username || 'user';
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
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <TouchableOpacity onPress={() => (hasStory ? setStoryList(userStories) : router.push(`/user/${item.uid}` as any))} onLongPress={() => setAccountMenu({ targetUid: item.uid, stories: userStories })} style={[s.avRing, { borderColor: hasStory ? NEON.pink : 'transparent' }]}>
                      {dp ? <Image source={{ uri: dp }} style={s.av} /> : <View style={[s.av, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}><Ionicons name="person" size={18} color={BRAND_TEXT} /></View>}
                    </TouchableOpacity>
                    <View>
                      <TouchableOpacity onPress={() => router.push(`/user/${item.uid}` as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>@{uname}</Text>
                        {owner?.verified && <Ionicons name="checkmark-circle" size={14} color="#3B82F6" />}
                      </TouchableOpacity>
                      {!!item.location && <Text style={{ color: c.muted, fontSize: 11 }}>{item.location}</Text>}
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => setMenuPost(item)} hitSlop={8}><Ionicons name="ellipsis-vertical" size={18} color={c.muted} /></TouchableOpacity>
                </View>

                {mediaArr.length > 1 ? (
                  <View>
                    <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
                      {mediaArr.map((uri, idx) => (
                        item.mediaTypes?.[idx] === 'video' ? (
                          <PostVideo key={idx} uri={uri} active={item.id === activeId} focused={focused} onOpenReel={() => router.push(`/reels?startId=${item.id}` as any)} onDoubleTap={() => toggleLike(item, true)} />
                        ) : (
                          <DoubleTapHeartOverlay key={idx} onDoubleTap={() => toggleLike(item, true)}>
                            <Image source={{ uri }} style={s.media} resizeMode="cover" />
                          </DoubleTapHeartOverlay>
                        )
                      ))}
                    </ScrollView>
                    <View style={s.carBadge}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{mediaArr.length} slides</Text></View>
                  </View>
                ) : item.mediaType === 'video' ? (
                  <PostVideo uri={item.mediaUrl} active={item.id === activeId} focused={focused} onOpenReel={() => router.push(`/reels?startId=${item.id}` as any)} onDoubleTap={() => toggleLike(item, true)} />
                ) : (
                  <DoubleTapHeartOverlay onDoubleTap={() => toggleLike(item, true)}>
                    <Image source={{ uri: item.mediaUrl }} style={s.media} resizeMode="cover" />
                  </DoubleTapHeartOverlay>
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
                  {!!item.caption && <Text style={{ color: c.text, marginTop: 3 }}><Text style={{ fontWeight: '700' }}>@{uname} </Text>{item.caption}</Text>}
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
  mediaWrap: { width: W, height: W * 1.15, backgroundColor: '#000' },
  media: { width: W, height: W * 1.15, backgroundColor: '#000' },
  carBadge: { position: 'absolute', top: 12, right: 12, backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  volBtn: { position: 'absolute', right: 12, bottom: 12, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', zIndex: 20, elevation: 20 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10 },
  eBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  eCard: { borderRadius: 16, padding: 16, gap: 10 },
  eInp: { borderRadius: 10, padding: 12 },
  eBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
});
                

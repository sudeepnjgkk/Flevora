import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, FlatList, ScrollView, TouchableOpacity, Image,
  ActivityIndicator, Alert, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  doc, getDoc, onSnapshot, updateDoc, arrayUnion, arrayRemove,
  QueryDocumentSnapshot, DocumentData,
} from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from '../constants/theme';
import { useLang } from '../constants/i18n';
import { StoryViewerModal } from '../constants/StoryViewerModal';
import { NotificationSettingsModal } from '../constants/NotificationSettingsModal';
import { ScheduledContentModal } from '../constants/ScheduledContentModal';
import { respondCollabInvite } from '../constants/postCreationSystem';
import { fetchUsersByIds } from '../constants/profileHelpers';
import {
  AppNotification,
  deleteNotification,
  fetchOlderNotifications,
  groupNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sendNotification,
  subscribeToRecentNotifications,
} from '../constants/notify';

type FilterKey = 'all' | 'following' | 'mentions' | 'comments' | 'likes' | 'requests';

const FILTER_LABELS: Record<'English' | 'Hindi' | 'Hinglish', Record<FilterKey, string>> = {
  English: { all: 'All', following: 'Following', mentions: 'Mentions & Tags', comments: 'Comments', likes: 'Likes', requests: 'Requests' },
  Hindi: { all: 'सभी', following: 'फ़ॉलोइंग', mentions: 'मेंशन और टैग', comments: 'कमेंट्स', likes: 'लाइक्स', requests: 'रिक्वेस्ट्स' },
  Hinglish: { all: 'All', following: 'Following', mentions: 'Mentions & Tags', comments: 'Comments', likes: 'Likes', requests: 'Requests' },
};

const UI_STR = {
  English: {
    title: 'Activity', caughtUp: "You're all caught up!", emptySub: 'Likes, comments, follows and requests will appear here.',
    loadOlder: 'Load older activity', confirm: 'Confirm', del: 'Delete', accept: 'Accept', decline: 'Decline',
    followBack: 'Follow Back', following: 'Following', removeTitle: 'Remove Notification', removeMsg: 'Delete this notification from your history?',
  },
  Hindi: {
    title: 'एक्टिविटी', caughtUp: 'सब कुछ देख लिया!', emptySub: 'लाइक्स, कमेंट्स, फ़ॉलो और रिक्वेस्ट्स यहाँ दिखेंगे।',
    loadOlder: 'पुरानी एक्टिविटी लोड करें', confirm: 'कन्फ़र्म', del: 'हटाएं', accept: 'स्वीकार करें', decline: 'अस्वीकार',
    followBack: 'फ़ॉलो बैक', following: 'फ़ॉलोइंग', removeTitle: 'नोटिफिकेशन हटाएं', removeMsg: 'क्या इस नोटिफिकेशन को हिस्ट्री से हटाना है?',
  },
  Hinglish: {
    title: 'Activity', caughtUp: 'Sab dekh liya!', emptySub: 'Likes, comments, follows aur requests yahan dikhenge.',
    loadOlder: 'Purani activity load karo', confirm: 'Confirm', del: 'Delete', accept: 'Accept', decline: 'Decline',
    followBack: 'Follow Back', following: 'Following', removeTitle: 'Notification Hatayein', removeMsg: 'Kya is notification ko history se delete karna hai?',
  },
};

const relTime = (ts: any, msFallback?: number) => {
  const ms = ts?.toDate ? ts.toDate().getTime() : ts?.seconds ? ts.seconds * 1000 : msFallback || 0;
  if (!ms) return 'now';
  const m = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 1440)}d`;
};

export default function NotificationScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const { lang } = useLang();
  const L = UI_STR[lang] || UI_STR.English;
  const fLabels = FILTER_LABELS[lang] || FILTER_LABELS.English;
  const uid = auth.currentUser?.uid || '';

  const [filter, setFilter] = useState<FilterKey>('all');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [recentItems, setRecentItems] = useState<AppNotification[]>([]);
  const [olderItems, setOlderItems] = useState<AppNotification[]>([]);
  const cursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [me, setMe] = useState<any>({});
  const [usersMap, setUsersMap] = useState<Record<string, any>>({});
  const [postsMap, setPostsMap] = useState<Record<string, any>>({});
  const [storiesMap, setStoriesMap] = useState<Record<string, any>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewStory, setViewStory] = useState<any[] | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [schedModalOpen, setSchedModalOpen] = useState(false);

  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setOlderItems([]);
    setHasMore(true);

    const uMe = onSnapshot(doc(db, 'users', uid), (s) => {
      if (s.exists()) setMe({ id: s.id, ...s.data() });
    }, () => {});

    const uNotif = subscribeToRecentNotifications(
      uid,
      30,
      (list, last) => {
        setRecentItems(list);
        if (!cursorRef.current && last) cursorRef.current = last;
        if (list.length < 30) setHasMore(false);
        setLoading(false);
      },
      () => setLoading(false)
    );

    return () => {
      uMe();
      uNotif();
    };
  }, [uid]);

  const allItems = useMemo(() => {
    const map = new Map<string, AppNotification>();
    recentItems.forEach((n) => map.set(n.id, n));
    olderItems.forEach((n) => { if (!map.has(n.id)) map.set(n.id, n); });
    return Array.from(map.values());
  }, [recentItems, olderItems]);

  useEffect(() => {
    if (!allItems.length) return;
    const missingUids = Array.from(new Set(allItems.map((i) => i.fromUid).filter((id) => id && !usersMap[id])));
    if (missingUids.length) {
      fetchUsersByIds(missingUids.slice(0, 30)).then((list) => {
        if (!list.length) return;
        setUsersMap((prev) => {
          const next = { ...prev };
          list.forEach((u) => { next[u.id] = u; });
          return next;
        });
      }).catch(() => {});
    }

    const missingPosts = Array.from(new Set(allItems.map((i) => i.postId || i.reelId || '').filter((id) => id && !postsMap[id]))).slice(0, 15);
    missingPosts.forEach((pid) => {
      getDoc(doc(db, 'posts', pid)).then((s) => {
        if (s.exists()) setPostsMap((p) => ({ ...p, [pid]: { id: s.id, ...s.data() } }));
      }).catch(() => {});
    });

    const missingStories = Array.from(new Set(allItems.map((i) => i.storyId || '').filter((id) => id && !storiesMap[id]))).slice(0, 10);
    missingStories.forEach((sid) => {
      getDoc(doc(db, 'stories', sid)).then((s) => {
        if (s.exists()) setStoriesMap((p) => ({ ...p, [sid]: { id: s.id, ...s.data() } }));
      }).catch(() => {});
    });
  }, [allItems]);

  const loadOlder = useCallback(async () => {
    if (!uid || loadingMore || !hasMore || !cursorRef.current) return;
    setLoadingMore(true);
    try {
      const res = await fetchOlderNotifications(uid, cursorRef.current, 25);
      if (res.items.length) setOlderItems((prev) => [...prev, ...res.items]);
      if (res.lastDoc) cursorRef.current = res.lastDoc;
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }, [uid, loadingMore, hasMore]);

  const grouped = useMemo(() => {
    const filtered = allItems.filter((n) => {
      if (filter === 'following') return Array.isArray(me?.following) && me.following.includes(n.fromUid);
      if (filter === 'mentions') return n.type === 'mention' || n.type === 'tag';
      if (filter === 'comments') return n.type === 'comment' || n.type === 'reply';
      if (filter === 'likes') return n.type === 'like' || n.type === 'story_like';
      if (filter === 'requests') return n.type === 'follow_request' || n.type === 'collab_invite';
      return true;
    });
    return groupNotifications(filtered);
  }, [allItems, filter, me]);

  const handleFollowBack = async (targetUid: string) => {
    if (!uid || !targetUid) return;
    const isF = Array.isArray(me?.following) && me.following.includes(targetUid);
    await updateDoc(doc(db, 'users', uid), { following: isF ? arrayRemove(targetUid) : arrayUnion(targetUid) }).catch(() => {});
    await updateDoc(doc(db, 'users', targetUid), { followers: isF ? arrayRemove(uid) : arrayUnion(uid) }).catch(() => {});
    if (!isF) {
      sendNotification({
        toUid: targetUid,
        fromUid: uid,
        fromUsername: me?.username || 'user',
        fromAvatar: me?.photoUrl || me?.avatar || '',
        type: 'follow',
        message: 'started following you.',
      }).catch(() => {});
    }
  };

  const handleFollowReq = async (item: AppNotification, accept: boolean) => {
    if (!uid || busyId === item.id) return;
    setBusyId(item.id);
    try {
      await markNotificationRead(item.id);
      await updateDoc(doc(db, 'notifications', item.id), {
        actionStatus: accept ? 'accepted' : 'declined',
        status: accept ? 'accepted' : 'declined',
      }).catch(() => {});
      await updateDoc(doc(db, 'users', uid), accept
        ? { followers: arrayUnion(item.fromUid), followRequests: arrayRemove(item.fromUid) }
        : { followRequests: arrayRemove(item.fromUid) }
      ).catch(() => {});
      if (accept && item.fromUid) {
        await updateDoc(doc(db, 'users', item.fromUid), { following: arrayUnion(uid) }).catch(() => {});
        await sendNotification({
          toUid: item.fromUid,
          fromUid: uid,
          fromUsername: me?.username || 'user',
          fromAvatar: me?.photoUrl || me?.avatar || '',
          type: 'follow_accepted',
          message: 'accepted your follow request.',
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCollab = async (item: AppNotification, accept: boolean) => {
    if (!uid || !item.postId || busyId === item.id) return;
    setBusyId(item.id);
    try {
      await respondCollabInvite(item.postId, uid, accept);
      await updateDoc(doc(db, 'notifications', item.id), {
        actionStatus: accept ? 'accepted' : 'declined',
        status: accept ? 'accepted' : 'declined',
        read: true,
      }).catch(() => {});
      Alert.alert(accept ? 'Accepted' : 'Declined', accept ? 'You are now listed as a collaborator on this post.' : 'Collaborator invite declined.');
    } catch {
      Alert.alert('Error', 'Could not update collaborator invite.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = (item: AppNotification) => {
    Alert.alert(L.removeTitle, L.removeMsg, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: L.del,
        style: 'destructive',
        onPress: () => {
          const ids = item.groupIds?.length ? item.groupIds : [item.id];
          deleteNotification(ids);
          setRecentItems((prev) => prev.filter((x) => !ids.includes(x.id)));
          setOlderItems((prev) => prev.filter((x) => !ids.includes(x.id)));
        },
      },
    ]);
  };

  const handlePress = (item: AppNotification) => {
    markNotificationRead(item.groupIds?.length ? item.groupIds : item.id);
    if (item.type === 'scheduled_published') {
      router.push('/profile' as any);
      return;
    }
    if (item.type === 'scheduled_failed') {
      setSchedModalOpen(true);
      return;
    }
    if (item.storyId) {
      const st = storiesMap[item.storyId];
      if (st && (!st.expiresAt || st.expiresAt > Date.now())) setViewStory([st]);
      else Alert.alert('Story Unavailable', 'This story has expired or was deleted.');
      return;
    }
    if (item.liveId) router.push(`/live/${item.liveId}` as any);
    else if (item.postId || item.reelId) router.push(`/reels?startId=${item.postId || item.reelId}` as any);
    else if (item.fromUid) router.push(`/user/${item.fromUid}` as any);
  };

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <View style={[styles.header, { borderBottomColor: c.border }]}>
        <TouchableOpacity hitSlop={12} onPress={() => router.back()} accessibilityLabel="Back" accessibilityRole="button">
          <Ionicons name="arrow-back" size={24} color={c.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: c.text, flex: 1 }]}>{L.title}</Text>
        <TouchableOpacity
          onPress={() => markAllNotificationsRead(allItems)}
          hitSlop={10}
          style={{ marginRight: 10 }}
          accessibilityLabel="Mark all read"
          accessibilityRole="button"
        >
          <Ionicons name="checkmark-done" size={22} color={BRAND} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setSettingsOpen(true)} hitSlop={10} accessibilityLabel="Notification settings" accessibilityRole="button">
          <Ionicons name="settings-outline" size={22} color={c.text} />
        </TouchableOpacity>
      </View>

      <View style={{ paddingVertical: 10 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 8 }}>
          {(['all', 'following', 'mentions', 'comments', 'likes', 'requests'] as FilterKey[]).map((f) => (
            <TouchableOpacity
              key={f}
              onPress={() => setFilter(f)}
              style={[styles.chip, { backgroundColor: filter === f ? BRAND : c.input }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === f }}
            >
              <Text style={{ color: filter === f ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 13 }}>{fLabels[f]}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading ? <ActivityIndicator size="large" color={BRAND} style={{ marginTop: 40 }} /> : (
        <FlatList
          data={grouped}
          keyExtractor={(item) => item.id}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', marginTop: 80, paddingHorizontal: 28 }}>
              <Ionicons name="heart-outline" size={48} color={c.muted} />
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 16, marginTop: 12 }}>{L.caughtUp}</Text>
              <Text style={{ color: c.muted, fontSize: 13, marginTop: 4, textAlign: 'center' }}>{L.emptySub}</Text>
            </View>
          }
          ListFooterComponent={
            hasMore ? (
              <TouchableOpacity onPress={loadOlder} style={styles.loadMore} disabled={loadingMore}>
                {loadingMore ? <ActivityIndicator size="small" color={BRAND} /> : <Text style={{ color: BRAND, fontWeight: '700', fontSize: 13 }}>{L.loadOlder}</Text>}
              </TouchableOpacity>
            ) : <View style={{ height: 24 }} />
          }
          renderItem={({ item }) => {
            const u = usersMap[item.fromUid];
            const dp = u?.photoUrl || u?.avatar || item.fromAvatar || '';
            const post = postsMap[item.postId || item.reelId || ''];
            const st = storiesMap[item.storyId || ''];
            const thumb = item.mediaUrl || st?.mediaUrl || (post?.mediaType === 'video' ? post?.thumbnailUrl || post?.mediaUrl?.replace(/\.[^/.]+$/, '.jpg') : post?.mediaUrl);
            const isF = Array.isArray(me?.following) && me.following.includes(item.fromUid);
            const actStatus = item.actionStatus || item.status || '';
            const isPendingFollowReq = item.type === 'follow_request' && actStatus !== 'accepted' && actStatus !== 'declined';
            const isPendingCollab = item.type === 'collab_invite' && !!item.postId && actStatus !== 'accepted' && actStatus !== 'declined';

            let msg = item.message || 'interacted with you.';
            if ((item.groupCount || 1) > 1) {
              if (item.type === 'follow') msg = `and ${item.groupCount! - 1} others started following you.`;
              else if (item.type === 'story_like') msg = `and ${item.groupCount! - 1} others liked your story.`;
              else msg = `and ${item.groupCount! - 1} others liked your post.`;
            }

            return (
              <TouchableOpacity
                style={[styles.row, { borderBottomColor: c.border, backgroundColor: item.read ? c.background : `${BRAND}0F` }]}
                onPress={() => handlePress(item)}
                onLongPress={() => confirmDelete(item)}
                accessibilityLabel={`${item.fromUsername || 'User'} ${msg}`}
              >
                {!item.read && <View style={styles.unreadDot} />}
                <TouchableOpacity onPress={() => { if (item.fromUid) router.push(`/user/${item.fromUid}` as any); }}>
                  {dp ? (
                    <Image source={{ uri: dp }} style={styles.avImg} />
                  ) : (
                    <View style={[styles.av, { backgroundColor: c.input }]}>
                      <Ionicons
                        name={
                          item.type?.startsWith('scheduled_') ? 'calendar' :
                          item.type === 'collab_invite' ? 'people' :
                          item.type?.includes('follow') ? 'person-add' :
                          item.type === 'comment' || item.type === 'reply' ? 'chatbubble' : 'heart'
                        }
                        size={20}
                        color={BRAND}
                      />
                    </View>
                  )}
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 14, lineHeight: 19 }}>
                    <Text style={{ fontWeight: '800' }}>{u?.username || item.fromUsername || 'user'} </Text>
                    {msg} <Text style={{ color: c.muted, fontSize: 12 }}>{relTime(item.createdAt, item.createdAtMs)}</Text>
                  </Text>
                  {isPendingFollowReq && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                      <TouchableOpacity disabled={busyId === item.id} style={styles.accBtn} onPress={() => handleFollowReq(item, true)}>
                        <Text style={{ color: BRAND_TEXT, fontWeight: '700', fontSize: 12 }}>{L.confirm}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity disabled={busyId === item.id} style={[styles.rejBtn, { backgroundColor: c.input }]} onPress={() => handleFollowReq(item, false)}>
                        <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{L.del}</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  {isPendingCollab && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                      <TouchableOpacity disabled={busyId === item.id} style={styles.accBtn} onPress={() => handleCollab(item, true)}>
                        <Text style={{ color: BRAND_TEXT, fontWeight: '700', fontSize: 12 }}>{L.accept}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity disabled={busyId === item.id} style={[styles.rejBtn, { backgroundColor: c.input }]} onPress={() => handleCollab(item, false)}>
                        <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{L.decline}</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  {(item.type === 'follow_request' || item.type === 'collab_invite') && (actStatus === 'accepted' || actStatus === 'declined') && (
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 4, textTransform: 'capitalize' }}>
                      {actStatus}
                    </Text>
                  )}
                </View>

                {(item.type === 'follow' || item.type === 'follow_accepted') && item.fromUid ? (
                  <TouchableOpacity onPress={() => handleFollowBack(item.fromUid)} style={[styles.fBtn, { backgroundColor: isF ? c.input : BRAND }]}>
                    <Text style={{ color: isF ? c.text : BRAND_TEXT, fontWeight: '700', fontSize: 12 }}>{isF ? L.following : L.followBack}</Text>
                  </TouchableOpacity>
                ) : thumb ? (
                  <Image source={{ uri: thumb }} style={styles.thumb} />
                ) : null}

                <TouchableOpacity onPress={() => confirmDelete(item)} hitSlop={8} accessibilityLabel="Delete notification">
                  <Ionicons name="trash-outline" size={16} color={c.muted} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
        />
      )}

      <StoryViewerModal visible={!!viewStory} stories={viewStory || []} onClose={() => setViewStory(null)} />
      <NotificationSettingsModal visible={settingsOpen} uid={uid} onClose={() => setSettingsOpen(false)} />
      <ScheduledContentModal visible={schedModalOpen} onClose={() => setSchedModalOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 48 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, gap: 14 },
  title: { fontSize: 20, fontWeight: '800' },
  chip: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 18 },
  accBtn: { backgroundColor: BRAND, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8 },
  rejBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8 },
  fBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, gap: 10 },
  av: { width: 42, height: 42, borderRadius: 21, justifyContent: 'center', alignItems: 'center' },
  avImg: { width: 42, height: 42, borderRadius: 21 },
  thumb: { width: 44, height: 44, borderRadius: 6 },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#3B82F6' },
  loadMore: { alignItems: 'center', paddingVertical: 16 },
});

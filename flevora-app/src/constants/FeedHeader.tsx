import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Image, Modal, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, query, where, orderBy, onSnapshot, doc, limit } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, NEON } from './theme';
import { StoryCreatorModal } from './StoryCreatorModal';
import { StoryViewerModal } from './StoryViewerModal';
import { NotificationModal } from './NotificationModal';
import { CreateMenuModal } from './ProfileModals';
import { LiveSetupModal } from './LiveSetupModal';
import { LiveDiscoveryModal } from './LiveDiscoveryModal';
import { LiveViewerModal } from './LiveViewerModal';
import { canUserAccessLive } from './liveSystem';
import { subscribeToUnreadCount } from './notify';
import UploadScreen from '../app/upload';

export { CommentModal } from './CommentModal';

export function FeedHeader() {
  const router = useRouter();
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';
  const [me, setMe] = useState<any>(null);
  const [usersMap, setUsersMap] = useState<Record<string, any>>({});
  const [stories, setStories] = useState<any[]>([]);
  const [activeLives, setActiveLives] = useState<any[]>([]);
  const [viewStories, setViewStories] = useState<any[] | null>(null);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'POST' | 'REEL' | 'STORY' | null>(null);
  const [liveSetupOpen, setLiveSetupOpen] = useState(false);
  const [liveDiscoveryOpen, setLiveDiscoveryOpen] = useState(false);
  const [watchLiveId, setWatchLiveId] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const u1 = onSnapshot(query(collection(db, 'stories'), orderBy('createdAt', 'desc')), (snap) => {
      const now = Date.now();
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((st: any) => {
        if (st.expiresAt && st.expiresAt <= now) return false;
        if (st.closeFriendsOnly) return st.uid === uid || (Array.isArray(st.allowedUids) && st.allowedUids.includes(uid));
        return true;
      });
      setStories(list);
    }, () => {});
    const u2 = onSnapshot(collection(db, 'users'), (snap) => {
      const m: Record<string, any> = {};
      snap.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; });
      setUsersMap(m);
      if (uid && m[uid]) setMe(m[uid]);
    }, () => {});
    const uLive = onSnapshot(
      query(collection(db, 'live_sessions'), where('status', '==', 'live'), limit(12)),
      (snap) => setActiveLives(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    if (!uid) return () => { u1(); u2(); uLive(); };
    const u3 = subscribeToUnreadCount(uid, setUnreadCount);
    const u4 = onSnapshot(doc(db, 'users', uid), (d) => { if (d.exists()) setMe({ id: d.id, ...d.data() }); }, () => {});
    return () => { u1(); u2(); uLive(); u3(); u4(); };
  }, [uid]);

  const { myStories, otherGroups } = useMemo(() => {
    const mine = stories.filter((st) => st.uid === uid);
    const map: Record<string, any[]> = {};
    stories.filter((st) => st.uid !== uid).forEach((st) => {
      if (!map[st.uid]) map[st.uid] = [];
      map[st.uid].push(st);
    });
    return { myStories: mine, otherGroups: Object.values(map) };
  }, [stories, uid]);

  const visibleLives = useMemo(
    () => activeLives.filter((l) => l.hostUid !== uid && canUserAccessLive(l, usersMap[l.hostUid], me, uid).allowed),
    [activeLives, usersMap, me, uid]
  );

  const myDp = me?.photoUrl || me?.avatar || '';
  const hasMyStory = myStories.length > 0;
  const myRingColor = hasMyStory ? (myStories[0]?.closeFriendsOnly ? '#10B981' : NEON.magenta) : c.border;

  return (
    <View style={{ backgroundColor: c.background }}>
      <View style={[s.topBar, { borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => setMenuOpen(true)} hitSlop={10} style={s.sideBtn} accessibilityLabel="Create">
          <Ionicons name="add-outline" size={30} color={c.text} />
        </TouchableOpacity>

        <Text style={[s.brandTitle, { color: c.text }]}>Flevora</Text>

        <View style={s.rightGroup}>
          <TouchableOpacity onPress={() => router.push('/downloads' as any)} hitSlop={10} accessibilityLabel="Flevora Downloads">
            <Ionicons name="download-outline" size={24} color={c.text} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setNotifOpen(true)} hitSlop={10} accessibilityLabel="Activity notifications">
            <View>
              <Ionicons name={unreadCount > 0 ? 'heart' : 'heart-outline'} size={26} color={unreadCount > 0 ? NEON.pink : c.text} />
              {unreadCount > 0 && (
                <View style={[s.badge, { borderColor: c.background }]}>
                  <Text style={s.badgeTxt}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[s.storyBar, { borderBottomColor: c.border }]}>
        <View style={s.storyItem}>
          <TouchableOpacity activeOpacity={0.85} onPress={() => (hasMyStory ? setViewStories(myStories) : setCreatorOpen(true))}>
            <View style={[s.ring, { borderColor: myRingColor }]}>
              {myDp ? <Image source={{ uri: myDp }} style={s.avatar} /> : <View style={[s.avatar, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}><Ionicons name="person" size={26} color="#fff" /></View>}
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={[s.plusBadge, { borderColor: c.background }]} onPress={() => setCreatorOpen(true)} hitSlop={6}>
            <Ionicons name="add" size={14} color="#fff" />
          </TouchableOpacity>
          <Text style={[s.storyName, { color: c.text }]} numberOfLines={1}>Your story</Text>
        </View>

        {visibleLives.map((lv) => {
          const u = usersMap[lv.hostUid];
          const dp = u?.photoUrl || u?.avatar || lv.hostAvatar || lv.coverUrl;
          return (
            <TouchableOpacity key={`live_${lv.id}`} style={s.storyItem} onPress={() => setWatchLiveId(lv.id)}>
              <View style={[s.ring, { borderColor: '#EF4444' }]}>
                {dp ? <Image source={{ uri: dp }} style={s.avatar} /> : <View style={[s.avatar, { backgroundColor: '#EF4444', justifyContent: 'center', alignItems: 'center' }]}><Ionicons name="radio" size={24} color="#fff" /></View>}
              </View>
              <View style={s.liveTag}><Text style={s.liveTagTxt}>LIVE</Text></View>
              <Text style={[s.storyName, { color: c.text }]} numberOfLines={1}>@{lv.hostUsername}</Text>
            </TouchableOpacity>
          );
        })}

        {otherGroups.map((grp) => {
          const first = grp[0];
          const u = usersMap[first.uid];
          const dp = u?.photoUrl || u?.avatar || first.mediaUrl;
          return (
            <TouchableOpacity key={first.uid} style={s.storyItem} onPress={() => setViewStories(grp)}>
              <View style={[s.ring, { borderColor: first.closeFriendsOnly ? '#10B981' : NEON.pink }]}>
                <Image source={{ uri: dp }} style={s.avatar} />
              </View>
              <Text style={[s.storyName, { color: c.text }]} numberOfLines={1}>{u?.username || first.username}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <CreateMenuModal
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        c={c}
        onSelect={(k: string) => {
          const mode = k.toUpperCase();
          if (mode === 'LIVE') setLiveDiscoveryOpen(true);
          else if (mode === 'STORY') setCreatorOpen(true);
          else setUploadMode(mode as 'POST' | 'REEL');
        }}
      />
      <Modal visible={!!uploadMode} animationType="slide" onRequestClose={() => setUploadMode(null)}>
        <UploadScreen initialMode={uploadMode || 'POST'} onClose={() => setUploadMode(null)} />
      </Modal>
      {liveSetupOpen && <LiveSetupModal visible={liveSetupOpen} onClose={() => setLiveSetupOpen(false)} />}
      {liveDiscoveryOpen && <LiveDiscoveryModal visible={liveDiscoveryOpen} onClose={() => setLiveDiscoveryOpen(false)} />}
      {watchLiveId && <LiveViewerModal visible={!!watchLiveId} liveId={watchLiveId} onClose={() => setWatchLiveId(null)} />}
      <StoryCreatorModal visible={creatorOpen} onClose={() => setCreatorOpen(false)} />
      <StoryViewerModal visible={!!viewStories} stories={viewStories || []} onClose={() => setViewStories(null)} onAddStory={() => { setViewStories(null); setCreatorOpen(true); }} />
      <NotificationModal visible={notifOpen} onClose={() => setNotifOpen(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingTop: 48, paddingBottom: 10, borderBottomWidth: 0.5 },
  sideBtn: { width: 56, justifyContent: 'center', alignItems: 'flex-start' },
  rightGroup: { width: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12 },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -0.4,
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }),
  },
  badge: { position: 'absolute', top: -4, right: -6, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#EF4444', borderWidth: 1.5, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 },
  badgeTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
  storyBar: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 0.5 },
  storyItem: { alignItems: 'center', marginRight: 14, width: 70 },
  ring: { width: 68, height: 68, borderRadius: 34, borderWidth: 2.5, justifyContent: 'center', alignItems: 'center', padding: 2 },
  avatar: { width: 60, height: 60, borderRadius: 30 },
  plusBadge: { position: 'absolute', right: 2, bottom: 18, width: 22, height: 22, borderRadius: 11, backgroundColor: NEON.pink, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  liveTag: { position: 'absolute', bottom: 16, backgroundColor: '#EF4444', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 },
  liveTagTxt: { color: '#fff', fontSize: 9, fontWeight: '900' },
  storyName: { fontSize: 11, fontWeight: '600', marginTop: 4 },
});

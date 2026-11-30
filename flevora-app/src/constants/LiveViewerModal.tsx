import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, FlatList, Image,
  StyleSheet, Alert, BackHandler, KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  LiveKitRoom, VideoTrack, isTrackReference, useConnectionState, useTracks,
} from '@livekit/react-native';
import { ConnectionState, Track } from 'livekit-client';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { requestLiveStreamToken } from './liveProvider';
import {
  canUserAccessLive, deleteLiveComment, heartbeatViewerPresence, leaveViewerPresence,
  LIVE_REACTIONS, LiveReactionType, moderateViewer, reportLiveContent,
  requestToJoinLiveGuest, respondGuestRequest, sendLiveChatMessage, sendLiveReaction,
} from './liveSystem';
import { toggleFollowUser } from './searchHelpers';
import { ShareModal } from './ShareModal';

function ViewerLiveStage({ hostUid, coverUrl }: { hostUid: string; coverUrl?: string }) {
  const tracks = useTracks([Track.Source.Camera]);
  const connState = useConnectionState();
  const validTracks = tracks.filter(isTrackReference);
  const hostTrack = validTracks.find((t) => t.participant.identity === hostUid) || validTracks[0];
  const guestTracks = validTracks.filter((t) => t !== hostTrack).slice(0, 3);

  return (
    <View style={StyleSheet.absoluteFill}>
      {hostTrack ? (
        <VideoTrack trackRef={hostTrack} style={StyleSheet.absoluteFill} objectFit="cover" />
      ) : coverUrl ? (
        <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#111827', justifyContent: 'center', alignItems: 'center' }]}>
          <ActivityIndicator size="large" color={BRAND} />
          <Text style={{ color: '#D1D5DB', fontSize: 12, marginTop: 8 }}>
            {connState === ConnectionState.Connected ? 'Waiting for host video...' : `Connecting (${connState})...`}
          </Text>
        </View>
      )}
      {guestTracks.length > 0 && (
        <View style={styles.guestGrid}>
          {guestTracks.map((gt) => (
            <View key={gt.participant.identity} style={styles.guestTile}>
              <VideoTrack trackRef={gt} style={StyleSheet.absoluteFill} objectFit="cover" />
              <View style={styles.guestLabel}>
                <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }} numberOfLines={1}>
                  @{gt.participant.name || (gt.participant.isLocal ? 'You' : 'Guest')}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function LiveViewerModal({
  visible, liveId, onClose,
}: {
  visible: boolean;
  liveId: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';

  const [live, setLive] = useState<any>(null);
  const [hostUser, setHostUser] = useState<any>(null);
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [lkCreds, setLkCreds] = useState<{ token: string; wsUrl: string; role: 'viewer' | 'guest' } | null>(null);
  const [providerBlocker, setProviderBlocker] = useState<string | null>(null);

  const [messages, setMessages] = useState<any[]>([]);
  const [viewersCount, setViewersCount] = useState(0);
  const [myGuestReq, setMyGuestReq] = useState<any>(null);
  const [guestCamOn, setGuestCamOn] = useState(true);
  const [guestMicOn, setGuestMicOn] = useState(true);
  const [floatingEmoji, setFloatingEmoji] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [shareOpen, setShareOpen] = useState(false);

  const isAcceptedGuest = myGuestReq?.status === 'accepted';

  useEffect(() => {
    if (!visible || !liveId) return;
    setLoading(true);
    const u1 = onSnapshot(doc(db, 'live_sessions', liveId), (s) => {
      setLive(s.exists() ? { id: s.id, ...s.data() } : null);
      setLoading(false);
    }, () => setLoading(false));
    const u2 = uid ? onSnapshot(doc(db, 'users', uid), (s) => {
      if (s.exists()) setMe({ id: s.id, ...s.data() });
    }) : () => {};
    const u3 = onSnapshot(
      query(collection(db, 'live_sessions', liveId, 'chat'), orderBy('createdAtMs', 'desc'), limit(40)),
      (s) => setMessages(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m: any) => !m.deleted))
    );
    const u4 = onSnapshot(collection(db, 'live_sessions', liveId, 'presence'), (s) => {
      setViewersCount(s.size);
    });
    const u5 = uid ? onSnapshot(doc(db, 'live_sessions', liveId, 'guest_requests', uid), (s) => {
      setMyGuestReq(s.exists() ? s.data() : null);
    }) : () => {};

    return () => { u1(); u2(); u3(); u4(); u5(); };
  }, [visible, liveId, uid]);

  useEffect(() => {
    if (!visible || !liveId || !uid) return;
    const role = isAcceptedGuest ? 'guest' : 'viewer';
    requestLiveStreamToken({ liveId, role }).then((res) => {
      if (res.ok && res.token && res.wsUrl) {
        setLkCreds({ token: res.token, wsUrl: res.wsUrl, role: res.role === 'guest' ? 'guest' : 'viewer' });
        setProviderBlocker(null);
      } else {
        setProviderBlocker(res.blockerReason || null);
      }
    });
  }, [visible, liveId, uid, isAcceptedGuest]);

  useEffect(() => {
    if (!live?.hostUid) return;
    return onSnapshot(doc(db, 'users', live.hostUid), (s) => {
      if (s.exists()) setHostUser({ id: s.id, ...s.data() });
    });
  }, [live?.hostUid]);

  const access = useMemo(() => canUserAccessLive(live, hostUser, me, uid), [live, hostUser, me, uid]);

  useEffect(() => {
    if (!visible || !liveId || !uid || !me || !access.allowed) return;
    heartbeatViewerPresence(liveId, uid, me.username || 'viewer', me.avatar || '', true);
    const hb = setInterval(() => {
      heartbeatViewerPresence(liveId, uid, me.username || 'viewer', me.avatar || '', false);
    }, 18_000);
    return () => {
      clearInterval(hb);
      leaveViewerPresence(liveId, uid);
    };
  }, [visible, liveId, uid, me?.username, access.allowed]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  const isModerator = Array.isArray(live?.moderators) && live.moderators.includes(uid);
  const isMutedInChat = Array.isArray(live?.mutedViewerUids) && live.mutedViewerUids.includes(uid);
  const isFollowingHost = Array.isArray(hostUser?.followers) && hostUser.followers.includes(uid);

  const handleSendChat = async () => {
    if (!chatText.trim() || !uid || !me) return;
    if (isMutedInChat) return Alert.alert('Muted', 'You are muted from commenting in this Live.');
    try {
      await sendLiveChatMessage({
        liveId, uid, username: me.username || 'viewer', avatar: me.avatar || '',
        text: chatText, isHost: false, isModerator,
      });
      setChatText('');
    } catch (e: any) {
      Alert.alert('Chat', e?.message || 'Could not send message.');
    }
  };

  const handleReaction = async (emoji: LiveReactionType) => {
    if (!uid) return;
    const sent = await sendLiveReaction(liveId, uid, emoji);
    if (sent) {
      setFloatingEmoji(emoji);
      setTimeout(() => setFloatingEmoji(null), 900);
    }
  };

  const handleGuestAction = async () => {
    if (!uid || !me) return;
    if (myGuestReq?.status === 'accepted') {
      await respondGuestRequest(liveId, uid, 'left');
    } else if (myGuestReq?.status === 'pending') {
      await respondGuestRequest(liveId, uid, 'cancelled');
    } else {
      await requestToJoinLiveGuest(liveId, uid, me.username || 'viewer', me.avatar || '');
      Alert.alert('Requested', 'Sent request to join as a guest.');
    }
  };

  const openMenu = () => {
    Alert.alert('Live Options', undefined, [
      { text: 'Share Live', onPress: () => setShareOpen(true) },
      { text: 'Report Live', style: 'destructive', onPress: () => reportLiveContent({ reporterUid: uid, targetType: 'live', liveId, targetUid: live?.hostUid, reason: 'Reported Live stream' }) },
      { text: 'Report Host', style: 'destructive', onPress: () => reportLiveContent({ reporterUid: uid, targetType: 'live_host', liveId, targetUid: live?.hostUid, reason: 'Reported Live host' }) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  if (loading) {
    return (
      <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
        <View style={[styles.center, { backgroundColor: '#000' }]}>
          <ActivityIndicator size="large" color={BRAND} />
        </View>
      </Modal>
    );
  }

  if (!access.allowed) {
    return (
      <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
        <View style={[styles.center, { backgroundColor: c.background, padding: 24 }]}>
          <Ionicons name="radio-outline" size={44} color={c.muted} />
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 18, marginTop: 12, textAlign: 'center' }}>
            {access.reason || 'Live Unavailable'}
          </Text>
          <TouchableOpacity onPress={onClose} style={[styles.exitBtn, { backgroundColor: BRAND, marginTop: 20 }]}>
            <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap}>
        {lkCreds ? (
          <LiveKitRoom
            key={lkCreds.role}
            serverUrl={lkCreds.wsUrl}
            token={lkCreds.token}
            connect={true}
            audio={lkCreds.role === 'guest' ? guestMicOn : false}
            video={lkCreds.role === 'guest' ? guestCamOn : false}
            options={{ adaptiveStream: true }}
            onError={(e) => setProviderBlocker(e?.message || 'LiveKit connection error')}
          >
            <ViewerLiveStage hostUid={live?.hostUid || ''} coverUrl={live?.coverUrl} />
          </LiveKitRoom>
        ) : live?.coverUrl ? (
          <Image source={{ uri: live.coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#111827' }]} />
        )}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.22)' }]} pointerEvents="none" />

        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={() => { onClose(); router.push(`/user/${live.hostUid}` as any); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}
          >
            {live.hostAvatar ? (
              <Image source={{ uri: live.hostAvatar }} style={styles.av} />
            ) : (
              <View style={[styles.av, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
                <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>{(live.hostUsername || 'H')[0].toUpperCase()}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }} numberOfLines={1}>@{live.hostUsername}</Text>
              <Text style={{ color: '#D1D5DB', fontSize: 11 }} numberOfLines={1}>{live.title}</Text>
            </View>
          </TouchableOpacity>

          {live.hostUid !== uid && hostUser && (
            <TouchableOpacity
              onPress={() => toggleFollowUser(hostUser, me, uid)}
              style={[styles.followBtn, { backgroundColor: isFollowingHost ? 'rgba(255,255,255,0.2)' : BRAND }]}
            >
              <Text style={{ color: isFollowingHost ? '#fff' : BRAND_TEXT, fontWeight: '800', fontSize: 11 }}>
                {isFollowingHost ? 'Following' : 'Follow'}
              </Text>
            </TouchableOpacity>
          )}
          <View style={styles.liveBadge}><Text style={styles.liveTxt}>LIVE</Text></View>
          <View style={styles.viewPill}>
            <Ionicons name="eye" size={13} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 11 }}>{viewersCount}</Text>
          </View>
          <TouchableOpacity onPress={openMenu} style={{ padding: 4 }}><Ionicons name="ellipsis-vertical" size={20} color="#fff" /></TouchableOpacity>
          <TouchableOpacity onPress={onClose} style={{ padding: 4 }}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
        </View>

        {!!providerBlocker && (
          <View style={styles.centerCard}>
            <Ionicons name="videocam-off-outline" size={28} color={BRAND} />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13, marginTop: 6, textAlign: 'center' }}>{providerBlocker}</Text>
          </View>
        )}

        {!!floatingEmoji && (
          <View style={styles.floatEmoji}>
            <Text style={{ fontSize: 38 }}>{floatingEmoji}</Text>
          </View>
        )}

        {!!live?.pinnedCommentText && (
          <View style={styles.pinnedBox}>
            <Ionicons name="pin" size={14} color={BRAND} />
            <Text style={{ color: '#fff', fontSize: 12, flex: 1, marginLeft: 6 }} numberOfLines={2}>
              <Text style={{ fontWeight: '800' }}>@{live.pinnedCommentAuthor}: </Text>{live.pinnedCommentText}
            </Text>
          </View>
        )}

        <View style={styles.bottomArea}>
          <FlatList
            data={messages}
            inverted
            keyExtractor={(m) => m.id}
            style={{ maxHeight: 195 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                onLongPress={() => {
                  const btns: any[] = [
                    { text: 'Report Comment', style: 'destructive', onPress: () => reportLiveContent({ reporterUid: uid, targetType: 'live_comment', liveId, targetUid: item.uid, messageId: item.id, reason: 'Inappropriate comment' }) },
                  ];
                  if (isModerator) {
                    btns.unshift({ text: 'Delete Comment', style: 'destructive', onPress: () => deleteLiveComment(liveId, item.id, uid) });
                    if (item.uid !== live.hostUid) {
                      btns.unshift({ text: 'Mute User', onPress: () => moderateViewer({ liveId, targetUid: item.uid, actorUid: uid, action: 'mute_chat' }) });
                    }
                  }
                  btns.push({ text: 'Cancel', style: 'cancel' });
                  Alert.alert(`@${item.username}`, item.text, btns);
                }}
                style={styles.chatRow}
              >
                <Text style={{ color: item.isHost ? BRAND : item.isModerator ? '#38BDF8' : '#E5E7EB', fontWeight: '800', fontSize: 12 }}>
                  @{item.username}{item.isHost ? ' (Host)' : item.isModerator ? ' (Mod)' : ''}:{' '}
                  <Text style={{ color: '#fff', fontWeight: '500' }}>{item.text}</Text>
                </Text>
              </TouchableOpacity>
            )}
          />

          <View style={styles.reactRow}>
            {LIVE_REACTIONS.map((em) => (
              <TouchableOpacity key={em} onPress={() => handleReaction(em)} style={styles.reactBtn}>
                <Text style={{ fontSize: 20 }}>{em}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              onPress={handleGuestAction}
              style={[styles.guestBtn, { backgroundColor: isAcceptedGuest || myGuestReq?.status === 'pending' ? '#EF4444' : 'rgba(255,255,255,0.2)' }]}
            >
              <Ionicons name="person-add-outline" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700', marginLeft: 4 }}>
                {isAcceptedGuest ? 'Leave Co-Host' : myGuestReq?.status === 'pending' ? 'Cancel' : 'Join'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.ctrlRow}>
            <TextInput
              value={chatText}
              onChangeText={setChatText}
              placeholder={live?.commentsDisabled ? 'Comments turned off' : isMutedInChat ? 'You are muted' : 'Add a comment...'}
              placeholderTextColor="#9CA3AF"
              editable={!live?.commentsDisabled && !isMutedInChat}
              style={styles.chatInput}
            />
            <TouchableOpacity onPress={handleSendChat} style={[styles.sendBtn, { backgroundColor: BRAND }]}>
              <Ionicons name="send" size={16} color={BRAND_TEXT} />
            </TouchableOpacity>
            {isAcceptedGuest && (
              <>
                <TouchableOpacity onPress={() => setGuestCamOn((v) => !v)} style={[styles.roundCtrl, !guestCamOn && { backgroundColor: '#EF4444' }]}>
                  <Ionicons name={guestCamOn ? 'videocam' : 'videocam-off'} size={17} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setGuestMicOn((v) => !v)} style={[styles.roundCtrl, !guestMicOn && { backgroundColor: '#EF4444' }]}>
                  <Ionicons name={guestMicOn ? 'mic' : 'mic-off'} size={17} color="#fff" />
                </TouchableOpacity>
              </>
            )}
            <TouchableOpacity onPress={() => setShareOpen(true)} style={styles.roundCtrl}>
              <Ionicons name="paper-plane-outline" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        <ShareModal
          visible={shareOpen}
          post={{ id: liveId, caption: `LIVE: ${live?.title || ''}`, mediaType: 'live', mediaUrl: live?.coverUrl || '', liveId }}
          onClose={() => setShareOpen(false)}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000', justifyContent: 'space-between' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  exitBtn: { paddingHorizontal: 20, paddingVertical: 11, borderRadius: 12 },
  guestGrid: { position: 'absolute', right: 12, top: 100, gap: 8, width: 104, zIndex: 20 },
  guestTile: { width: 104, height: 140, borderRadius: 12, overflow: 'hidden', borderWidth: 1.5, borderColor: BRAND, backgroundColor: '#111827' },
  guestLabel: { position: 'absolute', bottom: 4, left: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 48, paddingHorizontal: 12, zIndex: 30 },
  av: { width: 34, height: 34, borderRadius: 17 },
  followBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  liveBadge: { backgroundColor: '#EF4444', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5 },
  liveTxt: { color: '#fff', fontWeight: '900', fontSize: 10 },
  viewPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  centerCard: { marginHorizontal: 22, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 16, padding: 14, alignItems: 'center' },
  floatEmoji: { position: 'absolute', right: 24, bottom: 160 },
  pinnedBox: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, backgroundColor: 'rgba(0,0,0,0.7)', padding: 9, borderRadius: 10 },
  bottomArea: { paddingHorizontal: 12, paddingBottom: 24, zIndex: 30 },
  chatRow: { backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, marginBottom: 5, alignSelf: 'flex-start', maxWidth: '88%' },
  reactRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 8 },
  reactBtn: { padding: 4 },
  guestBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  ctrlRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chatInput: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', color: '#fff', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, fontSize: 13 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  roundCtrl: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
});

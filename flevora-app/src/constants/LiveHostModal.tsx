import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, FlatList, StyleSheet,
  Alert, BackHandler, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView } from 'expo-camera';
import {
  LiveKitRoom, VideoTrack, isTrackReference, useConnectionState, useLocalParticipant, useTracks,
} from '@livekit/react-native';
import { ConnectionState, Track } from 'livekit-client';
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { requestLiveServerAction, requestLiveStreamToken } from './liveProvider';
import {
  deleteLiveComment, endLiveSession, moderateViewer, pinLiveComment,
  reportLiveContent, respondGuestRequest, sendLiveChatMessage,
  syncLiveViewerCount, toggleLiveComments, toggleModerator,
} from './liveSystem';
import { ShareModal } from './ShareModal';

function HostLiveStage({
  camOn, facing, onFlipCamera,
}: {
  camOn: boolean;
  facing: 'front' | 'back';
  onFlipCamera: () => void;
}) {
  const tracks = useTracks([Track.Source.Camera]);
  const connState = useConnectionState();
  const { localParticipant } = useLocalParticipant();
  const validTracks = tracks.filter(isTrackReference);
  const localTrack = validTracks.find((t) => t.participant.isLocal);
  const guestTracks = validTracks.filter((t) => !t.participant.isLocal).slice(0, 3);

  useEffect(() => {
    const pub = localParticipant?.getTrackPublication(Track.Source.Camera);
    const vidTrack: any = pub?.track;
    if (vidTrack && typeof vidTrack.restartTrack === 'function') {
      vidTrack.restartTrack({ facingMode: facing === 'front' ? 'user' : 'environment' }).catch(() => {});
    }
  }, [facing, localParticipant]);

  return (
    <View style={StyleSheet.absoluteFill}>
      {camOn && localTrack ? (
        <VideoTrack trackRef={localTrack} style={StyleSheet.absoluteFill} objectFit="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.camOffBg]}>
          <Ionicons name="videocam-off" size={44} color="#9CA3AF" />
          <Text style={{ color: '#D1D5DB', marginTop: 8, fontWeight: '700' }}>
            {camOn ? (connState === ConnectionState.Connected ? 'Starting camera...' : `LiveKit: ${connState}`) : 'Camera Paused'}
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
                  @{gt.participant.name || 'Guest'}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function LiveHostModal({
  visible, liveId, initialFacing, initialCameraOn, initialMicOn, providerBlocker, onClose,
}: {
  visible: boolean;
  liveId: string;
  initialFacing: 'front' | 'back';
  initialCameraOn: boolean;
  initialMicOn: boolean;
  providerBlocker: string | null;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';

  const [live, setLive] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [viewers, setViewers] = useState<any[]>([]);
  const [guestReqs, setGuestReqs] = useState<any[]>([]);

  const [lkCreds, setLkCreds] = useState<{ token: string; wsUrl: string } | null>(null);
  const [lkError, setLkError] = useState<string | null>(providerBlocker);

  const [facing, setFacing] = useState<'front' | 'back'>(initialFacing);
  const [camOn, setCamOn] = useState(initialCameraOn);
  const [micOn, setMicOn] = useState(initialMicOn);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [chatText, setChatText] = useState('');
  const [panel, setPanel] = useState<'none' | 'viewers' | 'guests'>('none');
  const [endedSummary, setEndedSummary] = useState<{ durationSec: number; peakViewers: number; joins: number; comments: number; reactions: number } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    if (!visible || !liveId) return;
    requestLiveStreamToken({ liveId, role: 'host' }).then((res) => {
      if (res.ok && res.token && res.wsUrl) {
        setLkCreds({ token: res.token, wsUrl: res.wsUrl });
        setLkError(null);
      } else {
        setLkError(res.blockerReason || 'LiveKit token unavailable.');
      }
    });
    const u1 = onSnapshot(doc(db, 'live_sessions', liveId), (s) => {
      if (s.exists()) setLive({ id: s.id, ...s.data() });
    });
    const u2 = onSnapshot(
      query(collection(db, 'live_sessions', liveId, 'chat'), orderBy('createdAtMs', 'desc'), limit(40)),
      (s) => setMessages(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m: any) => !m.deleted))
    );
    const u3 = onSnapshot(collection(db, 'live_sessions', liveId, 'presence'), (s) => {
      setViewers(s.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const u4 = onSnapshot(collection(db, 'live_sessions', liveId, 'guest_requests'), (s) => {
      setGuestReqs(s.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => { u1(); u2(); u3(); u4(); };
  }, [visible, liveId]);

  useEffect(() => {
    if (!visible || endedSummary) return;
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [visible, endedSummary]);

  useEffect(() => {
    if (!visible || !liveId || endedSummary) return;
    const syncTimer = setInterval(() => {
      syncLiveViewerCount(liveId, live?.peakViewers || 0);
    }, 15_000);
    return () => clearInterval(syncTimer);
  }, [visible, liveId, endedSummary, live?.peakViewers]);

  const confirmEndLive = () => {
    Alert.alert('End Live Video?', 'This will stop your Live session for all viewers.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Live',
        style: 'destructive',
        onPress: async () => {
          await requestLiveServerAction('end', { liveId });
          const dur = await endLiveSession(liveId, live?.startedAtMs || Date.now());
          setLkCreds(null);
          setEndedSummary({
            durationSec: dur,
            peakViewers: live?.peakViewers || viewers.length,
            joins: live?.totalViewerJoins || 0,
            comments: live?.commentsCount || 0,
            reactions: live?.reactionsCount || 0,
          });
        },
      },
    ]);
  };

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (endedSummary) { onClose(); return true; }
      confirmEndLive();
      return true;
    });
    return () => sub.remove();
  }, [visible, endedSummary]);

  const toggleCam = async () => {
    const next = !camOn;
    setCamOn(next);
    await updateDoc(doc(db, 'live_sessions', liveId), { cameraEnabled: next }).catch(() => {});
  };

  const toggleMic = async () => {
    const next = !micOn;
    setMicOn(next);
    await updateDoc(doc(db, 'live_sessions', liveId), { micEnabled: next }).catch(() => {});
  };

  const handleGuestDecision = async (guestUid: string, status: 'accepted' | 'declined' | 'removed') => {
    const serverRes = await requestLiveServerAction('guest_respond', { liveId, guestUid, status });
    if (!serverRes.ok) {
      await respondGuestRequest(liveId, guestUid, status);
    }
  };

  const handleSendChat = async () => {
    if (!chatText.trim()) return;
    try {
      await sendLiveChatMessage({
        liveId, uid, username: live?.hostUsername || 'host', avatar: live?.hostAvatar || '',
        text: chatText, isHost: true, isModerator: false,
      });
      setChatText('');
    } catch (e: any) {
      Alert.alert('Chat', e?.message || 'Could not send message.');
    }
  };

  const fmtDur = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  const pendingGuests = guestReqs.filter((g) => g.status === 'pending' && g.direction === 'viewer_request');
  const activeGuestList = guestReqs.filter((g) => g.status === 'accepted');
  const mods: string[] = Array.isArray(live?.moderators) ? live.moderators : [];

  if (endedSummary) {
    return (
      <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
        <View style={[styles.endWrap, { backgroundColor: c.background }]}>
          <Ionicons name="radio-outline" size={44} color={c.accentText} />
          <Text style={[styles.endTitle, { color: c.text }]}>Live Video Ended</Text>
          <Text style={{ color: c.muted, fontSize: 13, marginBottom: 20 }}>{live?.title || 'Live Session'}</Text>
          <View style={[styles.summaryCard, { backgroundColor: c.card, borderColor: c.border }]}>
            <View style={styles.sumRow}><Text style={{ color: c.muted }}>Duration</Text><Text style={{ color: c.text, fontWeight: '800' }}>{fmtDur(endedSummary.durationSec)}</Text></View>
            <View style={styles.sumRow}><Text style={{ color: c.muted }}>Peak Concurrent Viewers</Text><Text style={{ color: c.text, fontWeight: '800' }}>{endedSummary.peakViewers}</Text></View>
            <View style={styles.sumRow}><Text style={{ color: c.muted }}>Total Viewer Joins</Text><Text style={{ color: c.text, fontWeight: '800' }}>{endedSummary.joins}</Text></View>
            <View style={styles.sumRow}><Text style={{ color: c.muted }}>Comments</Text><Text style={{ color: c.text, fontWeight: '800' }}>{endedSummary.comments}</Text></View>
            <View style={styles.sumRow}><Text style={{ color: c.muted }}>Reactions</Text><Text style={{ color: c.text, fontWeight: '800' }}>{endedSummary.reactions}</Text></View>
          </View>
          <TouchableOpacity onPress={onClose} style={[styles.doneBtn, { backgroundColor: BRAND }]}>
            <Text style={{ color: BRAND_TEXT, fontWeight: '900', fontSize: 15 }}>Done</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={confirmEndLive}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.hostWrap}>
        {lkCreds ? (
          <LiveKitRoom
            serverUrl={lkCreds.wsUrl}
            token={lkCreds.token}
            connect={true}
            audio={micOn}
            video={camOn}
            options={{ adaptiveStream: true }}
            onError={(e) => setLkError(e?.message || 'LiveKit connection error')}
          >
            <HostLiveStage camOn={camOn} facing={facing} onFlipCamera={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))} />
          </LiveKitRoom>
        ) : camOn ? (
          <CameraView style={StyleSheet.absoluteFill} facing={facing} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.camOffBg]}>
            <Ionicons name="videocam-off" size={44} color="#9CA3AF" />
            <Text style={{ color: '#D1D5DB', marginTop: 8, fontWeight: '700' }}>Camera Paused</Text>
          </View>
        )}

        <View style={styles.topBar}>
          <View style={styles.liveBadge}><Text style={styles.liveBadgeTxt}>LIVE</Text></View>
          <View style={styles.pill}><Text style={styles.pillTxt}>{fmtDur(elapsedSec)}</Text></View>
          <TouchableOpacity onPress={() => setPanel('viewers')} style={styles.pill}>
            <Ionicons name="eye" size={14} color="#fff" />
            <Text style={styles.pillTxt}>{viewers.length}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          <TouchableOpacity onPress={confirmEndLive} style={styles.endBtn}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>End</Text>
          </TouchableOpacity>
        </View>

        {!!lkError && (
          <View style={styles.blockerBanner}>
            <Ionicons name="warning-outline" size={16} color="#FDE047" />
            <Text style={styles.blockerTxt}>{lkError}</Text>
          </View>
        )}

        {!!live?.pinnedCommentText && (
          <View style={styles.pinnedBox}>
            <Ionicons name="pin" size={14} color={BRAND} />
            <Text style={{ color: '#fff', fontSize: 12, flex: 1, marginLeft: 6 }} numberOfLines={2}>
              <Text style={{ fontWeight: '800' }}>@{live.pinnedCommentAuthor}: </Text>{live.pinnedCommentText}
            </Text>
            <TouchableOpacity onPress={() => pinLiveComment(liveId, null)}>
              <Ionicons name="close" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.bottomArea}>
          <FlatList
            data={messages}
            inverted
            keyExtractor={(m) => m.id}
            style={{ maxHeight: 210 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                onLongPress={() => {
                  Alert.alert(`@${item.username}`, item.text, [
                    { text: 'Pin Comment', onPress: () => pinLiveComment(liveId, { id: item.id, text: item.text, username: item.username }) },
                    { text: 'Delete Comment', style: 'destructive', onPress: () => deleteLiveComment(liveId, item.id, uid) },
                    { text: 'Report', onPress: () => reportLiveContent({ reporterUid: uid, targetType: 'live_comment', liveId, targetUid: item.uid, messageId: item.id, reason: 'Reported by host' }) },
                    { text: 'Cancel', style: 'cancel' },
                  ]);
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

          <View style={styles.ctrlRow}>
            <TextInput
              value={chatText}
              onChangeText={setChatText}
              placeholder={live?.commentsDisabled ? 'Comments disabled' : 'Say something...'}
              placeholderTextColor="#9CA3AF"
              editable={!live?.commentsDisabled}
              style={styles.chatInput}
            />
            <TouchableOpacity onPress={handleSendChat} style={[styles.sendBtn, { backgroundColor: BRAND }]}>
              <Ionicons name="send" size={16} color={BRAND_TEXT} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))} style={styles.roundCtrl}>
              <Ionicons name="camera-reverse" size={19} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleCam} style={[styles.roundCtrl, !camOn && { backgroundColor: '#EF4444' }]}>
              <Ionicons name={camOn ? 'videocam' : 'videocam-off'} size={19} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleMic} style={[styles.roundCtrl, !micOn && { backgroundColor: '#EF4444' }]}>
              <Ionicons name={micOn ? 'mic' : 'mic-off'} size={19} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => toggleLiveComments(liveId, !live?.commentsDisabled, uid)} style={styles.roundCtrl}>
              <Ionicons name={live?.commentsDisabled ? 'chatbubble-ellipses-outline' : 'chatbubble-outline'} size={19} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPanel('guests')} style={styles.roundCtrl}>
              <Ionicons name="people" size={19} color={pendingGuests.length ? BRAND : '#fff'} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShareOpen(true)} style={styles.roundCtrl}>
              <Ionicons name="share-social" size={19} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        <Modal visible={panel !== 'none'} transparent animationType="slide" onRequestClose={() => setPanel('none')}>
          <View style={styles.sheetBg}>
            <View style={[styles.sheet, { backgroundColor: c.card }]}>
              <View style={styles.sheetHdr}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>
                  {panel === 'viewers' ? `Viewers (${viewers.length})` : `Guests (${activeGuestList.length} active • ${pendingGuests.length} pending)`}
                </Text>
                <TouchableOpacity onPress={() => setPanel('none')}><Ionicons name="close" size={22} color={c.text} /></TouchableOpacity>
              </View>
              <ScrollView style={{ maxHeight: 340 }}>
                {panel === 'viewers' ? viewers.map((v) => {
                  const isMod = mods.includes(v.uid);
                  return (
                    <View key={v.uid} style={[styles.listRow, { borderBottomColor: c.border }]}>
                      <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>@{v.username} {isMod ? '• Mod' : ''}</Text>
                      {v.uid !== uid && (
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                          <TouchableOpacity onPress={() => toggleModerator(liveId, v.uid, v.username, !isMod, uid)} style={[styles.smBtn, { backgroundColor: c.input }]}>
                            <Text style={{ color: c.text, fontSize: 11, fontWeight: '700' }}>{isMod ? 'Unmod' : 'Make Mod'}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => moderateViewer({ liveId, targetUid: v.uid, actorUid: uid, action: 'remove' })} style={[styles.smBtn, { backgroundColor: '#EF4444' }]}>
                            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>Remove</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                }) : (
                  <>
                    {activeGuestList.map((g) => (
                      <View key={`act_${g.uid}`} style={[styles.listRow, { borderBottomColor: c.border }]}>
                        <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>@{g.username} (Live Co-Host)</Text>
                        <TouchableOpacity onPress={() => handleGuestDecision(g.uid, 'removed')} style={[styles.smBtn, { backgroundColor: '#EF4444' }]}>
                          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                    {pendingGuests.length === 0 && activeGuestList.length === 0 ? (
                      <Text style={{ color: c.muted, textAlign: 'center', marginVertical: 24 }}>No guest requests yet.</Text>
                    ) : pendingGuests.map((g) => (
                      <View key={g.uid} style={[styles.listRow, { borderBottomColor: c.border }]}>
                        <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>@{g.username}</Text>
                        <TouchableOpacity onPress={() => handleGuestDecision(g.uid, 'accepted')} style={[styles.smBtn, { backgroundColor: BRAND, marginRight: 6 }]}>
                          <Text style={{ color: BRAND_TEXT, fontSize: 11, fontWeight: '800' }}>Accept</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleGuestDecision(g.uid, 'declined')} style={[styles.smBtn, { backgroundColor: c.input }]}>
                          <Text style={{ color: c.text, fontSize: 11, fontWeight: '700' }}>Decline</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>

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
  hostWrap: { flex: 1, backgroundColor: '#000', justifyContent: 'space-between' },
  camOffBg: { backgroundColor: '#111827', justifyContent: 'center', alignItems: 'center' },
  guestGrid: { position: 'absolute', right: 12, top: 100, gap: 8, width: 104, zIndex: 20 },
  guestTile: { width: 104, height: 140, borderRadius: 12, overflow: 'hidden', borderWidth: 1.5, borderColor: BRAND, backgroundColor: '#111827' },
  guestLabel: { position: 'absolute', bottom: 4, left: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 48, paddingHorizontal: 14, zIndex: 30 },
  liveBadge: { backgroundColor: '#EF4444', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  liveBadgeTxt: { color: '#fff', fontWeight: '900', fontSize: 11 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14 },
  pillTxt: { color: '#fff', fontWeight: '700', fontSize: 12 },
  endBtn: { backgroundColor: '#EF4444', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14 },
  blockerBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, marginTop: 8, backgroundColor: 'rgba(0,0,0,0.72)', padding: 10, borderRadius: 10 },
  blockerTxt: { color: '#FDE047', fontSize: 11, flex: 1, lineHeight: 15 },
  pinnedBox: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 14, backgroundColor: 'rgba(0,0,0,0.72)', padding: 10, borderRadius: 10 },
  bottomArea: { paddingHorizontal: 12, paddingBottom: 24, zIndex: 30 },
  chatRow: { backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, marginBottom: 5, alignSelf: 'flex-start', maxWidth: '88%' },
  ctrlRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  chatInput: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', color: '#fff', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, fontSize: 13 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  roundCtrl: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  sheetBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
  sheetHdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 0.5 },
  smBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  endWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  endTitle: { fontSize: 22, fontWeight: '900', marginTop: 12 },
  summaryCard: { width: '100%', borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  doneBtn: { width: '100%', paddingVertical: 14, borderRadius: 14, alignItems: 'center', marginTop: 20 },
});

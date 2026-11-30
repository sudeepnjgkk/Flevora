import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, Image, StyleSheet, Alert, BackHandler, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AudioSession, LiveKitRoom, VideoTrack, isTrackReference, useConnectionState, useLocalParticipant, useTracks,
} from '@livekit/react-native';
import { ConnectionState, Track } from 'livekit-client';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../config';
import { BRAND, BRAND_TEXT } from './theme';
import { requestDmCallToken, respondDmCall } from './dmCallSystem';

function CallVideoStage({
  isVideo, otherName, otherAvatar, otherUid, muted, camOn, facing, connLabel, onConnState,
}: {
  isVideo: boolean;
  otherName: string;
  otherAvatar: string;
  otherUid: string;
  muted: boolean;
  camOn: boolean;
  facing: 'front' | 'back';
  connLabel: string;
  onConnState: (st: ConnectionState) => void;
}) {
  const tracks = useTracks([Track.Source.Camera]);
  const connState = useConnectionState();
  const { localParticipant } = useLocalParticipant();

  useEffect(() => {
    onConnState(connState);
  }, [connState]);

  useEffect(() => {
    localParticipant?.setMicrophoneEnabled(!muted).catch(() => {});
  }, [muted, localParticipant]);

  useEffect(() => {
    localParticipant?.setCameraEnabled(isVideo && camOn).catch(() => {});
  }, [isVideo, camOn, localParticipant]);

  useEffect(() => {
    const pub = localParticipant?.getTrackPublication(Track.Source.Camera);
    const vt: any = pub?.track;
    if (vt && typeof vt.restartTrack === 'function') {
      vt.restartTrack({ facingMode: facing === 'front' ? 'user' : 'environment' }).catch(() => {});
    }
  }, [facing, localParticipant]);

  const valid = tracks.filter(isTrackReference);
  const remoteVideo = valid.find((t) => !t.participant.isLocal && t.participant.identity === otherUid) || valid.find((t) => !t.participant.isLocal);
  const localVideo = valid.find((t) => t.participant.isLocal);

  if (!isVideo) {
    return (
      <View style={s.voiceCenter}>
        {otherAvatar ? (
          <Image source={{ uri: otherAvatar }} style={s.bigAv} />
        ) : (
          <View style={[s.bigAv, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
            <Text style={{ color: BRAND_TEXT, fontSize: 38, fontWeight: '800' }}>{(otherName || 'U')[0].toUpperCase()}</Text>
          </View>
        )}
        <Text style={s.nameTxt}>@{otherName}</Text>
        <Text style={s.statusTxt}>{connLabel}</Text>
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      {remoteVideo ? (
        <VideoTrack trackRef={remoteVideo} style={StyleSheet.absoluteFill} objectFit="cover" />
      ) : (
        <View style={s.voiceCenter}>
          {otherAvatar ? (
            <Image source={{ uri: otherAvatar }} style={s.bigAv} />
          ) : (
            <View style={[s.bigAv, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
              <Text style={{ color: BRAND_TEXT, fontSize: 38, fontWeight: '800' }}>{(otherName || 'U')[0].toUpperCase()}</Text>
            </View>
          )}
          <Text style={s.nameTxt}>@{otherName}</Text>
          <Text style={s.statusTxt}>{connLabel}</Text>
        </View>
      )}
      {camOn && localVideo && (
        <View style={s.pipWrap}>
          <VideoTrack trackRef={localVideo} style={StyleSheet.absoluteFill} objectFit="cover" />
        </View>
      )}
    </View>
  );
}

export function DmCallOverlayModal({
  visible, initialCall, myUid, onClose,
}: {
  visible: boolean;
  initialCall: any;
  myUid: string;
  onClose: () => void;
}) {
  const [call, setCall] = useState<any>(initialCall);
  const [lkCreds, setLkCreds] = useState<{ token: string; wsUrl: string } | null>(null);
  const [connState, setConnState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [muted, setMuted] = useState(false);
  const [camOn, setCamOn] = useState(initialCall?.callType === 'video');
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [speaker, setSpeaker] = useState(initialCall?.callType === 'video');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busyAction, setBusyAction] = useState(false);
  const [errText, setErrText] = useState<string | null>(null);

  useEffect(() => {
    setCall(initialCall);
    setCamOn(initialCall?.callType === 'video');
    setSpeaker(initialCall?.callType === 'video');
    setMuted(false);
    setElapsedSec(0);
    setLkCreds(null);
    setErrText(null);
  }, [initialCall?.callId]);

  const callId = call?.callId || initialCall?.callId || '';
  const isCaller = call?.callerUid === myUid;
  const isIncoming = !isCaller && call?.status === 'ringing';
  const isVideo = call?.callType === 'video' || camOn;
  const otherUid = isCaller ? call?.recipientUid : call?.callerUid;
  const otherName = (isCaller ? call?.recipientUsername : call?.callerUsername) || 'user';
  const otherAvatar = (isCaller ? call?.recipientAvatar : call?.callerAvatar) || '';

  useEffect(() => {
    if (!visible || !callId) return;
    return onSnapshot(doc(db, 'dm_calls', callId), (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      setCall(d);
      if (['declined', 'canceled', 'missed', 'ended'].includes(d.status)) {
        setLkCreds(null);
        setTimeout(() => onClose(), 800);
      }
    });
  }, [visible, callId]);

  useEffect(() => {
    if (!visible || !callId || call?.status !== 'ringing') return;
    const msLeft = Math.max(2000, (call?.expiresAtMs || Date.now() + 45000) - Date.now());
    const t = setTimeout(() => {
      respondDmCall('timeout', callId);
    }, msLeft);
    return () => clearTimeout(t);
  }, [visible, callId, call?.status]);

  useEffect(() => {
    if (!visible || !callId) return;
    if (!['accepted', 'connected'].includes(call?.status) || lkCreds) return;
    requestDmCallToken(callId).then((res) => {
      if (res.ok && res.token && res.wsUrl) {
        setLkCreds({ token: res.token, wsUrl: res.wsUrl });
        AudioSession.startAudioSession().catch(() => {});
      } else {
        setErrText(res.error || 'Could not connect call.');
      }
    });
  }, [visible, callId, call?.status]);

  useEffect(() => {
    if (!visible) return;
    return () => {
      AudioSession.stopAudioSession().catch(() => {});
    };
  }, [visible]);

  useEffect(() => {
    if (connState === ConnectionState.Connected && call?.status === 'accepted') {
      respondDmCall('connected', callId);
    }
  }, [connState, call?.status, callId]);

  useEffect(() => {
    if (!call?.connectedAtMs || call?.status !== 'connected') return;
    const t = setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - call.connectedAtMs) / 1000)));
    }, 1000);
    return () => clearInterval(t);
  }, [call?.connectedAtMs, call?.status]);

  const handleEndOrCancel = async () => {
    if (busyAction || !callId) return;
    setBusyAction(true);
    try {
      if (call?.status === 'ringing' && isCaller) await respondDmCall('cancel', callId);
      else await respondDmCall('end', callId);
    } finally {
      setBusyAction(false);
      onClose();
    }
  };

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      Alert.alert('End Call?', 'Do you want to end this call?', [
        { text: 'Stay', style: 'cancel' },
        { text: 'End', style: 'destructive', onPress: handleEndOrCancel },
      ]);
      return true;
    });
    return () => sub.remove();
  }, [visible, call?.status]);

  const fmtTimer = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  const statusLabel =
    errText ? errText :
    call?.status === 'ringing' ? (isCaller ? 'Ringing...' : `Incoming ${call?.callType === 'video' ? 'Video' : 'Voice'} Call`) :
    call?.status === 'accepted' ? (connState === ConnectionState.Connected ? 'Connected' : 'Connecting...') :
    call?.status === 'connected' ? (connState === ConnectionState.Reconnecting ? 'Reconnecting...' : fmtTimer(elapsedSec)) :
    call?.status === 'declined' ? 'Call Declined' :
    call?.status === 'canceled' ? 'Call Canceled' :
    call?.status === 'missed' ? 'No Answer' : 'Call Ended';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleEndOrCancel}>
      <View style={s.container}>
        {lkCreds ? (
          <LiveKitRoom
            serverUrl={lkCreds.wsUrl}
            token={lkCreds.token}
            connect={true}
            audio={!muted}
            video={isVideo && camOn}
            options={{ adaptiveStream: true }}
            onError={(e) => setErrText(e?.message || 'Call connection failed')}
            onDisconnected={() => { if (call?.status === 'connected') handleEndOrCancel(); }}
          >
            <CallVideoStage
              isVideo={isVideo}
              otherName={otherName}
              otherAvatar={otherAvatar}
              otherUid={otherUid}
              muted={muted}
              camOn={camOn}
              facing={facing}
              connLabel={statusLabel}
              onConnState={setConnState}
            />
          </LiveKitRoom>
        ) : (
          <View style={s.voiceCenter}>
            {otherAvatar ? (
              <Image source={{ uri: otherAvatar }} style={s.bigAv} />
            ) : (
              <View style={[s.bigAv, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
                <Text style={{ color: BRAND_TEXT, fontSize: 38, fontWeight: '800' }}>{(otherName || 'U')[0].toUpperCase()}</Text>
              </View>
            )}
            <Text style={s.nameTxt}>@{otherName}</Text>
            <Text style={s.statusTxt}>{statusLabel}</Text>
            {call?.status === 'accepted' && <ActivityIndicator color={BRAND} style={{ marginTop: 12 }} />}
          </View>
        )}

        <View style={s.topOverlay}>
          <Ionicons name={isVideo ? 'videocam' : 'call'} size={16} color={BRAND} />
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{statusLabel}</Text>
        </View>

        {isIncoming ? (
          <View style={s.incomingBar}>
            <TouchableOpacity
              disabled={busyAction}
              onPress={async () => { setBusyAction(true); await respondDmCall('decline', callId); setBusyAction(false); onClose(); }}
              style={[s.bigAction, { backgroundColor: '#EF4444' }]}
            >
              <Ionicons name="close" size={30} color="#fff" />
              <Text style={s.actLbl}>Decline</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={busyAction}
              onPress={async () => { setBusyAction(true); await respondDmCall('accept', callId); setBusyAction(false); }}
              style={[s.bigAction, { backgroundColor: '#10B981' }]}
            >
              <Ionicons name={call?.callType === 'video' ? 'videocam' : 'call'} size={28} color="#fff" />
              <Text style={s.actLbl}>Accept</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={s.ctrlBar}>
            <TouchableOpacity onPress={() => setMuted((m) => !m)} style={[s.ctrlBtn, muted && { backgroundColor: '#EF4444' }]}>
              <Ionicons name={muted ? 'mic-off' : 'mic'} size={23} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCamOn((v) => !v)} style={[s.ctrlBtn, !camOn && { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
              <Ionicons name={camOn ? 'videocam' : 'videocam-off'} size={23} color="#fff" />
            </TouchableOpacity>
            {camOn && (
              <TouchableOpacity onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))} style={s.ctrlBtn}>
                <Ionicons name="camera-reverse" size={23} color="#fff" />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => setSpeaker((sp) => !sp)} style={[s.ctrlBtn, speaker && { backgroundColor: BRAND }]}>
              <Ionicons name={speaker ? 'volume-high' : 'volume-medium'} size={23} color={speaker ? BRAND_TEXT : '#fff'} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleEndOrCancel} disabled={busyAction} style={[s.ctrlBtn, { backgroundColor: '#EF4444' }]}>
              <Ionicons name="call" size={23} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090612', justifyContent: 'space-between' },
  topOverlay: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 52, zIndex: 20 },
  voiceCenter: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  bigAv: { width: 112, height: 112, borderRadius: 56, borderWidth: 2.5, borderColor: BRAND },
  nameTxt: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 16 },
  statusTxt: { color: '#D1D5DB', fontSize: 14, marginTop: 6, fontWeight: '600' },
  pipWrap: { position: 'absolute', right: 16, top: 94, width: 110, height: 155, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: BRAND, zIndex: 25 },
  incomingBar: { flexDirection: 'row', justifyContent: 'space-around', paddingBottom: 48, paddingHorizontal: 30 },
  bigAction: { width: 74, height: 74, borderRadius: 37, justifyContent: 'center', alignItems: 'center' },
  actLbl: { color: '#fff', fontSize: 11, fontWeight: '700', marginTop: 2 },
  ctrlBar: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', paddingBottom: 40, paddingHorizontal: 16, zIndex: 30 },
  ctrlBtn: { width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.18)', justifyContent: 'center', alignItems: 'center' },
});
                                                              

import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, ScrollView, Image,
  StyleSheet, ActivityIndicator, Alert, Switch, Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { checkNetworkReachability, STREAM_QUALITY_OPTIONS, StreamQuality, requestLiveStreamToken } from './liveProvider';
import { checkLiveEligibility, createLiveSession, LiveAudience, uploadLiveCoverToCloudinary } from './liveSystem';
import { LiveHostModal } from './LiveHostModal';

export function LiveSetupModal({
  visible, onClose, scheduleItem,
}: {
  visible: boolean;
  onClose: () => void;
  scheduleItem?: any;
}) {
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';

  const [camPerm, requestCamPerm] = useCameraPermissions();
  const [micPerm, requestMicPerm] = useMicrophonePermissions();

  const [me, setMe] = useState<any>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);

  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [quality, setQuality] = useState<StreamQuality>('auto');
  const [audience, setAudience] = useState<LiveAudience>('public');
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [safetyAccepted, setSafetyAccepted] = useState(false);

  const [netStatus, setNetStatus] = useState<{ online: boolean; label: string }>({ online: true, label: 'Checking...' });
  const [starting, setStarting] = useState(false);
  const [activeLiveId, setActiveLiveId] = useState<string | null>(null);
  const [activeProviderBlocker, setActiveProviderBlocker] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !uid) return;
    getDoc(doc(db, 'users', uid)).then((s) => {
      if (s.exists()) setMe({ id: s.id, ...s.data() });
    }).catch(() => {});
    checkNetworkReachability().then(setNetStatus);
    if (scheduleItem) {
      setTitle(scheduleItem.title || '');
      setDescription(scheduleItem.description || '');
      setCoverUrl(scheduleItem.coverUrl || '');
      setAudience(scheduleItem.audience || 'public');
    } else {
      setTitle('');
      setDescription('');
      setCoverUrl('');
      setAudience('public');
    }
    setSafetyAccepted(false);
  }, [visible, uid, scheduleItem]);

  const askPermissions = async () => {
    await requestCamPerm();
    await requestMicPerm();
  };

  const pickCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 0.75 });
    if (res.canceled || !res.assets[0]) return;
    setUploadingCover(true);
    try {
      const url = await uploadLiveCoverToCloudinary(res.assets[0].uri);
      setCoverUrl(url);
    } catch (e: any) {
      Alert.alert('Upload Failed', e?.message || 'Could not upload cover image.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleStartLive = async () => {
    const elig = checkLiveEligibility(me);
    if (!elig.eligible) return Alert.alert('Not Eligible', elig.reason || 'Cannot go Live.');
    if (!camPerm?.granted || !micPerm?.granted) {
      return Alert.alert('Permissions Required', 'Camera and Microphone permissions are required to go Live.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Grant', onPress: askPermissions },
      ]);
    }
    if (!title.trim()) return Alert.alert('Title Required', 'Please enter a title for your Live.');
    if (!safetyAccepted) return Alert.alert('Safety Confirmation', 'Please confirm Flevora Live community & safety rules.');
    if (!netStatus.online) return Alert.alert('No Connection', 'Internet connection is required to start Live.');

    setStarting(true);
    try {
      const tempCheck = await requestLiveStreamToken({ liveId: 'preflight', role: 'host' });
      const liveId = await createLiveSession({
        hostUid: uid,
        hostUsername: me?.username || 'creator',
        hostAvatar: me?.avatar || me?.photoUrl || '',
        title,
        description,
        coverUrl,
        audience,
        quality,
        recordingConsent,
        cameraEnabled: cameraOn,
        micEnabled: micOn,
        providerConnected: tempCheck.ok,
        scheduleId: scheduleItem?.id,
      });
      setActiveProviderBlocker(tempCheck.ok ? null : (tempCheck.blockerReason || null));
      setActiveLiveId(liveId);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not start Live session.');
    } finally {
      setStarting(false);
    }
  };

  const permsGranted = Boolean(camPerm?.granted && micPerm?.granted);
  const permDeniedForever = Boolean((camPerm && !camPerm.granted && !camPerm.canAskAgain) || (micPerm && !micPerm.granted && !micPerm.canAskAgain));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: c.background }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
            <Ionicons name="close" size={25} color={c.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: c.text }]}>Go Live Setup</Text>
          <TouchableOpacity onPress={() => checkNetworkReachability().then(setNetStatus)}>
            <View style={[styles.netPill, { backgroundColor: netStatus.online ? '#10B98122' : '#EF444422' }]}>
              <View style={[styles.dot, { backgroundColor: netStatus.online ? '#10B981' : '#EF4444' }]} />
              <Text style={{ color: netStatus.online ? '#10B981' : '#EF4444', fontSize: 11, fontWeight: '700' }}>{netStatus.label}</Text>
            </View>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          {/* Camera Preview */}
          <View style={[styles.previewBox, { backgroundColor: '#111827', borderColor: c.border }]}>
            {permsGranted && cameraOn ? (
              <CameraView style={StyleSheet.absoluteFill} facing={facing} />
            ) : (
              <View style={styles.previewPlaceholder}>
                <Ionicons name={permsGranted ? 'videocam-off' : 'lock-closed-outline'} size={36} color="#9CA3AF" />
                <Text style={{ color: '#D1D5DB', fontSize: 13, fontWeight: '700', marginTop: 8, textAlign: 'center', paddingHorizontal: 20 }}>
                  {permsGranted
                    ? 'Camera is turned off'
                    : 'Camera & Microphone access needed for Live preview and broadcasting.'}
                </Text>
                {!permsGranted && (
                  <TouchableOpacity
                    onPress={permDeniedForever ? () => Linking.openSettings() : askPermissions}
                    style={[styles.permBtn, { backgroundColor: BRAND }]}
                  >
                    <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>
                      {permDeniedForever ? 'Open Android Settings' : 'Allow Camera & Mic'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            <View style={styles.previewControls}>
              <TouchableOpacity onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))} style={styles.camCtrlBtn}>
                <Ionicons name="camera-reverse-outline" size={20} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setCameraOn((v) => !v)} style={[styles.camCtrlBtn, !cameraOn && { backgroundColor: '#EF4444' }]}>
                <Ionicons name={cameraOn ? 'videocam-outline' : 'videocam-off-outline'} size={20} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setMicOn((v) => !v)} style={[styles.camCtrlBtn, !micOn && { backgroundColor: '#EF4444' }]}>
                <Ionicons name={micOn ? 'mic-outline' : 'mic-off-outline'} size={20} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Live title (required)..."
            placeholderTextColor={c.muted}
            maxLength={90}
            style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]}
          />
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Optional description or topic..."
            placeholderTextColor={c.muted}
            multiline
            maxLength={240}
            style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border, minHeight: 68 }]}
          />

          {/* Cover Image */}
          <TouchableOpacity onPress={pickCover} style={[styles.rowCard, { backgroundColor: c.card, borderColor: c.border }]}>
            {coverUrl ? (
              <Image source={{ uri: coverUrl }} style={{ width: 46, height: 46, borderRadius: 8 }} />
            ) : (
              <Ionicons name="image-outline" size={24} color={BRAND} />
            )}
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>
                {uploadingCover ? 'Uploading cover...' : coverUrl ? 'Cover image selected' : 'Add optional cover thumbnail'}
              </Text>
              <Text style={{ color: c.muted, fontSize: 11 }}>Shown in Live discovery & shared links</Text>
            </View>
            {uploadingCover && <ActivityIndicator size="small" color={BRAND} />}
          </TouchableOpacity>

          {/* Audience Privacy */}
          <Text style={[styles.secTitle, { color: c.muted }]}>AUDIENCE & PRIVACY</Text>
          <View style={styles.chipRow}>
            {([
              { k: 'public', label: 'Public' },
              { k: 'followers', label: 'Followers Only' },
              { k: 'restricted', label: 'Invite / Restricted' },
            ] as const).map((opt) => (
              <TouchableOpacity
                key={opt.k}
                onPress={() => setAudience(opt.k)}
                style={[styles.chip, { backgroundColor: audience === opt.k ? BRAND : c.input }]}
              >
                <Text style={{ color: audience === opt.k ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Stream Quality */}
          <Text style={[styles.secTitle, { color: c.muted }]}>STREAM QUALITY</Text>
          <View style={styles.chipRow}>
            {STREAM_QUALITY_OPTIONS.map((q) => (
              <TouchableOpacity
                key={q.key}
                onPress={() => setQuality(q.key)}
                style={[styles.chip, { backgroundColor: quality === q.key ? BRAND : c.input }]}
              >
                <Text style={{ color: quality === q.key ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>
                  {q.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Recording Consent & Safety Confirmation */}
          <View style={[styles.rowCard, { backgroundColor: c.card, borderColor: c.border }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>Replay / Recording Consent</Text>
              <Text style={{ color: c.muted, fontSize: 11 }}>
                Discloses recording intent to viewers. Server egress recording requires Blaze / LiveKit Egress.
              </Text>
            </View>
            <Switch value={recordingConsent} onValueChange={setRecordingConsent} trackColor={{ true: BRAND }} />
          </View>

          <TouchableOpacity
            onPress={() => setSafetyAccepted((v) => !v)}
            style={[styles.rowCard, { backgroundColor: c.card, borderColor: safetyAccepted ? BRAND : c.border }]}
          >
            <Ionicons name={safetyAccepted ? 'checkbox' : 'square-outline'} size={22} color={safetyAccepted ? BRAND : c.muted} />
            <Text style={{ color: c.text, fontSize: 12, flex: 1, marginLeft: 10 }}>
              I confirm this Live follows Flevora safety rules (no harassment, illegal content, or unsafe minor exposure).
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleStartLive}
            disabled={starting || uploadingCover}
            style={[styles.startBtn, { backgroundColor: '#EF4444', opacity: starting ? 0.7 : 1 }]}
          >
            {starting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="radio" size={20} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 15, marginLeft: 8 }}>Start Live</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>

        {activeLiveId && (
          <LiveHostModal
            visible={!!activeLiveId}
            liveId={activeLiveId}
            initialFacing={facing}
            initialCameraOn={cameraOn}
            initialMicOn={micOn}
            providerBlocker={activeProviderBlocker}
            onClose={() => {
              setActiveLiveId(null);
              onClose();
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 48, paddingBottom: 12, paddingHorizontal: 14, borderBottomWidth: 0.5 },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  netPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  previewBox: { height: 280, borderRadius: 16, overflow: 'hidden', borderWidth: 1, marginBottom: 14, justifyContent: 'center', alignItems: 'center' },
  previewPlaceholder: { alignItems: 'center', justifyContent: 'center', padding: 16 },
  permBtn: { marginTop: 12, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 10 },
  previewControls: { position: 'absolute', bottom: 12, right: 12, flexDirection: 'row', gap: 10 },
  camCtrlBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
  secTitle: { fontSize: 11, fontWeight: '800', marginTop: 6, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14 },
  rowCard: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 10 },
  startBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 14, marginTop: 8 },
});
              

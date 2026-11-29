import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, ScrollView, Image,
  StyleSheet, Alert, Switch, FlatList, PanResponder, AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { VideoView, useVideoPlayer } from 'expo-video';
import { AudioModule, RecordingPresets, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { LocationPickerModal } from './LocationPickerModal';
import { useUploadManager } from './uploadManager';
import {
  DEFAULT_REELS_CAPABILITIES, deleteReelDraft, detectReelsCapabilities,
  loadReelDrafts, REEL_DURATIONS, REEL_FILTERS, REEL_PREVIEW_SPEEDS,
  ReelAudience, ReelCaptionLine, ReelDraft, ReelStickerLayer, ReelTextLayer,
  saveReelDraft, validateReelVideoAsset,
} from './reelsSystem';

const STICKER_EMOJIS = ['🔥', '❤️', '😂', '✨', '🎵', '💯', '🇮🇳', '👏', '🤩', '⚡', '🎬', '🫶'];
const TEXT_COLORS = ['#FFFFFF', '#111827', '#D9FF36', '#EF4444', '#38BDF8', '#F59E0B'];
const TEXT_BGS = ['rgba(0,0,0,0.6)', 'rgba(217,255,54,0.88)', 'rgba(239,68,68,0.85)', 'transparent'];

const emptyDraft = (): ReelDraft => ({
  id: `rd_${Date.now()}`,
  videoUri: '',
  coverUri: '',
  durationSec: 15,
  trimStart: 0,
  trimEnd: 15,
  speed: 1,
  filter: 'Original',
  textLayers: [],
  stickers: [],
  captionsList: [],
  voiceoverUri: '',
  videoVolume: 1,
  voiceVolume: 1,
  audioName: '',
  caption: '',
  location: '',
  audience: 'everyone',
  commentsDisabled: false,
  allowRepost: true,
  allowRemix: true,
  allowDownload: false,
  hideLikeCount: false,
  updatedAt: Date.now(),
});

function DraggableOverlay({
  xPct, yPct, boxW, boxH, selected, onSelect, onMove, children,
}: {
  xPct: number; yPct: number; boxW: number; boxH: number;
  selected: boolean; onSelect: () => void;
  onMove: (nx: number, ny: number) => void;
  children: React.ReactNode;
}) {
  const startRef = useRef({ x: xPct, y: yPct });
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      startRef.current = { x: xPct, y: yPct };
      onSelect();
    },
    onPanResponderMove: (_, g) => {
      if (!boxW || !boxH) return;
      const nx = Math.max(4, Math.min(84, startRef.current.x + (g.dx / boxW) * 100));
      const ny = Math.max(6, Math.min(84, startRef.current.y + (g.dy / boxH) * 100));
      onMove(nx, ny);
    },
  }), [xPct, yPct, boxW, boxH]);

  return (
    <View
      {...pan.panHandlers}
      style={[
        s.dragItem,
        { left: `${xPct}\%`, top: `${yPct}%` },
        selected && { borderWidth: 1.5, borderStyle: 'dashed', borderColor: BRAND, borderRadius: 10 },
      ]}
    >
      {children}
    </View>
  );
}

export function ReelsStudioModal({
  visible, uid, me, allUsers, remixOf, onClose, onPublished,
}: {
  visible: boolean;
  uid: string;
  me: any;
  allUsers: any[];
  remixOf?: { postId: string; username: string } | null;
  onClose: () => void;
  onPublished?: (reelId: string) => void;
}) {
  const { c } = useTheme();
  const { busy: uploadBusy, startReelUpload } = useUploadManager();
  const [step, setStep] = useState<'pick' | 'edit' | 'details'>('pick');
  const [maxDuration, setMaxDuration] = useState<number>(30);
  const [draft, setDraft] = useState<ReelDraft>(emptyDraft);
  const [history, setHistory] = useState<ReelDraft[]>([]);
  const [redoStack, setRedoStack] = useState<ReelDraft[]>([]);
  const [drafts, setDrafts] = useState<ReelDraft[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const [caps, setCaps] = useState(DEFAULT_REELS_CAPABILITIES);
  const [editTab, setEditTab] = useState<'trim' | 'text' | 'sticker' | 'voiceover' | 'speed' | 'filter' | 'captions' | 'audio'>('trim');

  const [boxSize, setBoxSize] = useState({ w: 320, h: 480 });
  const [playing, setPlaying] = useState(true);
  const [curTime, setCurTime] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [newTxt, setNewTxt] = useState('');
  const [txtColor, setTxtColor] = useState('#FFFFFF');
  const [txtBg, setTxtBg] = useState('rgba(0,0,0,0.6)');
  const [newSub, setNewSub] = useState('');
  const [recordingVo, setRecordingVo] = useState(false);
  const [voSec, setVoSec] = useState(0);
  const [voPlaying, setVoPlaying] = useState(false);

  const player = useVideoPlayer(draft.videoUri || null, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.25;
  });
  const voPlayer = useAudioPlayer(draft.voiceoverUri || null);
  const voRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  useEffect(() => {
    if (!visible) return;
    detectReelsCapabilities().then(setCaps);
    if (uid) loadReelDrafts(uid).then(setDrafts);
  }, [visible, uid]);

  useEffect(() => {
    player.playbackRate = draft.speed || 1;
    player.volume = draft.videoVolume ?? 1;
  }, [draft.speed, draft.videoVolume]);

  useEffect(() => {
    if (step === 'edit' && draft.videoUri && playing) player.play();
    else player.pause();
  }, [step, draft.videoUri, playing]);

  useEffect(() => {
    const sub = player.addListener('timeUpdate', ({ currentTime }) => {
      setCurTime(currentTime);
      if (step === 'edit' && draft.trimEnd > draft.trimStart && currentTime >= draft.trimEnd) {
        player.currentTime = draft.trimStart;
      }
    });
    return () => sub.remove();
  }, [player, step, draft.trimStart, draft.trimEnd]);

  useEffect(() => {
    if (!recordingVo) return;
    const t = setInterval(() => setVoSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recordingVo]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') {
        setPlaying(false);
        if (voPlaying) { voPlayer.pause(); setVoPlaying(false); }
        if (recordingVo) { voRecorder.stop().catch(() => {}); setRecordingVo(false); }
      }
    });
    return () => sub.remove();
  }, [voPlaying, recordingVo]);
    const updateDraft = (patch: Partial<ReelDraft>, recordUndo = true) => {
    setDraft((prev) => {
      if (recordUndo) {
        setHistory((h) => [...h.slice(-12), prev]);
        setRedoStack([]);
      }
      return { ...prev, ...patch, updatedAt: Date.now() };
    });
  };

  const handleUndo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setRedoStack((r) => [draft, ...r.slice(0, 10)]);
    setDraft(prev);
  };

  const handleRedo = () => {
    if (!redoStack.length) return;
    const next = redoStack[0];
    setRedoStack((r) => r.slice(1));
    setHistory((h) => [...h, draft]);
    setDraft(next);
  };

  const loadSelectedAsset = (a: ImagePicker.ImagePickerAsset) => {
    const err = validateReelVideoAsset(a);
    if (err) return Alert.alert('Video Limit / Format', err);
    const dur = Math.max(1, Math.round((a.duration || 15000) / 1000));
    setDraft((prev) => ({
      ...prev,
      videoUri: a.uri,
      durationSec: dur,
      width: a.width,
      height: a.height,
      fileSize: a.fileSize,
      trimStart: 0,
      trimEnd: dur,
    }));
    setPlaying(true);
    setStep('edit');
  };

  const recordVideo = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Camera Permission', 'Please allow camera & microphone access in Settings.');
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], videoMaxDuration: maxDuration, quality: 0.75 });
    if (!res.canceled && res.assets[0]) loadSelectedAsset(res.assets[0]);
  };

  const pickGalleryVideo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Gallery Permission', 'Please allow photo/video library access in Settings.');
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 0.75 });
    if (!res.canceled && res.assets[0]) loadSelectedAsset(res.assets[0]);
  };

  const pickCoverImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [9, 16], quality: 0.8 });
    if (!res.canceled && res.assets[0]) updateDraft({ coverUri: res.assets[0].uri });
  };

  const toggleVoiceoverRec = async () => {
    if (voPlaying) { voPlayer.pause(); setVoPlaying(false); }
    try {
      if (!recordingVo) {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!perm.granted) return Alert.alert('Microphone Permission', 'Microphone access is required to record voiceover.');
        setVoSec(0);
        await voRecorder.prepareToRecordAsync();
        voRecorder.record();
        setRecordingVo(true);
      } else {
        await voRecorder.stop();
        setRecordingVo(false);
        if (voRecorder.uri) updateDraft({ voiceoverUri: voRecorder.uri });
      }
    } catch {
      setRecordingVo(false);
      Alert.alert('Voiceover Error', 'Could not record voiceover. Try again.');
    }
  };

  const toggleVoPlay = () => {
    if (!draft.voiceoverUri || recordingVo) return;
    if (voPlaying) { voPlayer.pause(); setVoPlaying(false); }
    else { voPlayer.play(); setVoPlaying(true); }
  };

  const handleSaveDraft = async () => {
    if (!uid) return Alert.alert('Sign In Required', 'Please sign in to save drafts.');
    await saveReelDraft(uid, draft);
    setDrafts(await loadReelDrafts(uid));
    Alert.alert('Draft Saved', 'Saved privately on this device.');
  };

  const handlePublish = () => {
    if (uploadBusy) return Alert.alert('Upload In Progress', 'Please wait for the current Reel upload to finish.');
    if (!uid || !draft.videoUri) return;
    startReelUpload({
      uid,
      me,
      allUsers,
      draft,
      remixOf,
      onSuccess: onPublished,
    });
    setDraft(emptyDraft());
    setStep('pick');
    onClose();
  };

  const activeFilter = useMemo(() => REEL_FILTERS.find((f) => f.name === draft.filter) || REEL_FILTERS[0], [draft.filter]);
  const selectedText = draft.textLayers.find((t) => t.id === selectedId);
  const selectedSticker = draft.stickers.find((st) => st.id === selectedId);
  const atMatch = draft.caption.match(/@([a-zA-Z0-9._]*)$/);
  const mentionList = atMatch
    ? allUsers.filter((u) => u.id !== uid && (u.username || '').toLowerCase().includes(atMatch[1].toLowerCase())).slice(0, 5)
    : [];

  const confirmClose = () => {
    if (voPlaying) { voPlayer.pause(); setVoPlaying(false); }
    if (draft.videoUri) {
      Alert.alert('Discard Reel?', 'Save as draft before closing or discard changes?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save Draft', onPress: async () => { await handleSaveDraft(); onClose(); } },
        { text: 'Discard', style: 'destructive', onPress: () => { setDraft(emptyDraft()); setStep('pick'); onClose(); } },
      ]);
    } else {
      setDraft(emptyDraft());
      setStep('pick');
      onClose();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={confirmClose}>
      <View style={[s.wrap, { backgroundColor: step === 'edit' ? '#0B0F17' : c.background }]}>
        <View style={[s.hdr, { borderBottomColor: step === 'edit' ? '#1F2937' : c.border }]}>
          <TouchableOpacity onPress={step === 'edit' ? () => setStep('pick') : step === 'details' ? () => setStep('edit') : confirmClose}>
            <Ionicons name={step === 'pick' ? 'close' : 'arrow-back'} size={24} color={step === 'edit' ? '#fff' : c.text} />
          </TouchableOpacity>
          <Text style={[s.hdrTitle, { color: step === 'edit' ? '#fff' : c.text }]}>
            {step === 'pick' ? 'Create Reel' : step === 'edit' ? 'Reels Studio' : 'Publish Reel'}
          </Text>
          {step === 'edit' ? (
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              {history.length > 0 && <TouchableOpacity onPress={handleUndo}><Ionicons name="arrow-undo" size={20} color="#fff" /></TouchableOpacity>}
              {redoStack.length > 0 && <TouchableOpacity onPress={handleRedo}><Ionicons name="arrow-redo" size={20} color="#fff" /></TouchableOpacity>}
              <TouchableOpacity onPress={() => { setSelectedId(null); setStep('details'); }} style={[s.nextPill, { backgroundColor: BRAND }]}>
                <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 13 }}>Next</Text>
              </TouchableOpacity>
            </View>
          ) : drafts.length > 0 && step === 'pick' ? (
            <TouchableOpacity onPress={() => setDraftsOpen(true)}><Text style={{ color: BRAND, fontWeight: '800' }}>Drafts ({drafts.length})</Text></TouchableOpacity>
          ) : <View style={{ width: 24 }} />}
        </View>

        {step === 'pick' && (
          <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
            {!!remixOf && (
              <View style={[s.card, { backgroundColor: c.input, borderColor: c.border }]}>
                <Text style={{ color: BRAND, fontWeight: '800' }}>Remixing @{remixOf.username}'s Reel</Text>
              </View>
            )}
            <Text style={{ color: c.muted, fontWeight: '700', fontSize: 12 }}>RECORDING DURATION</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {REEL_DURATIONS.map((d) => (
                <TouchableOpacity key={d} onPress={() => setMaxDuration(d)} style={[s.pill, { backgroundColor: maxDuration === d ? BRAND : c.input }]}>
                  <Text style={{ color: maxDuration === d ? BRAND_TEXT : c.text, fontWeight: '800' }}>{d}s</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity onPress={recordVideo} style={[s.bigBtn, { backgroundColor: BRAND }]}>
              <Ionicons name="videocam" size={24} color={BRAND_TEXT} />
              <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 16 }}>Record Reel ({maxDuration}s)</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={pickGalleryVideo} style={[s.bigBtn, { backgroundColor: c.input, borderWidth: 1, borderColor: c.border }]}>
              <Ionicons name="images-outline" size={24} color={c.text} />
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>Import Video from Gallery</Text>
            </TouchableOpacity>
            <Text style={{ color: c.muted, fontSize: 12, lineHeight: 18 }}>
              Max file size: 25 MB (MP4). Uses native camera & gallery picker for Expo SDK 58 compatibility.
            </Text>
          </ScrollView>
        )}

        {step === 'edit' && (
          <View style={{ flex: 1 }}>
            <View
              style={s.previewBox}
              onLayout={(e) => setBoxSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
            >
              <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
              {activeFilter.opacity > 0 && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: activeFilter.tint, opacity: activeFilter.opacity }]} />}
              <TouchableOpacity activeOpacity={1} onPress={() => { setSelectedId(null); setPlaying((p) => !p); }} style={StyleSheet.absoluteFill} />

              {!playing && <Ionicons name="play-circle" size={56} color="rgba(255,255,255,0.85)" pointerEvents="none" />}

              {draft.textLayers.map((t) => (
                <DraggableOverlay
                  key={t.id} xPct={t.xPct} yPct={t.yPct} boxW={boxSize.w} boxH={boxSize.h}
                  selected={selectedId === t.id} onSelect={() => setSelectedId(t.id)}
                  onMove={(nx, ny) => updateDraft({ textLayers: draft.textLayers.map((x) => x.id === t.id ? { ...x, xPct: nx, yPct: ny } : x) }, false)}
                >
                  <View style={{ backgroundColor: t.bg, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
                    <Text style={{ color: t.color, fontSize: t.size, fontWeight: '800', textAlign: t.align }}>{t.text}</Text>
                  </View>
                </DraggableOverlay>
              ))}

              {draft.stickers.map((st) => (
                <DraggableOverlay
                  key={st.id} xPct={st.xPct} yPct={st.yPct} boxW={boxSize.w} boxH={boxSize.h}
                  selected={selectedId === st.id} onSelect={() => setSelectedId(st.id)}
                  onMove={(nx, ny) => updateDraft({ stickers: draft.stickers.map((x) => x.id === st.id ? { ...x, xPct: nx, yPct: ny } : x) }, false)}
                >
                  <Text style={{ fontSize: st.size, transform: [{ rotate: `${st.rotate}deg` }] }}>{st.emoji}</Text>
                </DraggableOverlay>
              ))}

              {draft.captionsList[0] && (
                <View style={s.subBanner} pointerEvents="none"><Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{draft.captionsList[0].text}</Text></View>
              )}

              {(selectedText || selectedSticker) && (
                <View style={s.selBar}>
                  {selectedText && (
                    <>
                      <TouchableOpacity onPress={() => updateDraft({ textLayers: draft.textLayers.map((x) => x.id === selectedText.id ? { ...x, size: Math.max(12, x.size - 2) } : x) })}><Text style={s.selBtn}>A-</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => updateDraft({ textLayers: draft.textLayers.map((x) => x.id === selectedText.id ? { ...x, size: Math.min(36, x.size + 2) } : x) })}><Text style={s.selBtn}>A+</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => { setNewTxt(selectedText.text); updateDraft({ textLayers: draft.textLayers.filter((x) => x.id !== selectedText.id) }); setSelectedId(null); setEditTab('text'); }}><Ionicons name="create-outline" size={18} color="#fff" /></TouchableOpacity>
                    </>
                  )}
                  {selectedSticker && (
                    <>
                      <TouchableOpacity onPress={() => updateDraft({ stickers: draft.stickers.map((x) => x.id === selectedSticker.id ? { ...x, size: Math.max(20, x.size - 4) } : x) })}><Text style={s.selBtn}>-</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => updateDraft({ stickers: draft.stickers.map((x) => x.id === selectedSticker.id ? { ...x, size: Math.min(68, x.size + 4) } : x) })}><Text style={s.selBtn}>+</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => updateDraft({ stickers: draft.stickers.map((x) => x.id === selectedSticker.id ? { ...x, rotate: (x.rotate + 15) % 360 } : x) })}><Ionicons name="refresh" size={18} color="#fff" /></TouchableOpacity>
                    </>
                  )}
                  <TouchableOpacity onPress={() => {
                    updateDraft({
                      textLayers: draft.textLayers.filter((x) => x.id !== selectedId),
                      stickers: draft.stickers.filter((x) => x.id !== selectedId),
                    });
                    setSelectedId(null);
                  }}><Ionicons name="trash-outline" size={18} color="#EF4444" /></TouchableOpacity>
                </View>
              )}
            </View>
                        <View style={s.timelineBar}>
              <Text style={{ color: '#9CA3AF', fontSize: 11, fontWeight: '700' }}>{curTime.toFixed(1)}s</Text>
              <View style={s.tlTrack}>
                <View style={[s.tlRange, {
                  left: `${(draft.trimStart / Math.max(1, draft.durationSec)) * 100}%`,
                  width: `${Math.max(5, ((draft.trimEnd - draft.trimStart) / Math.max(1, draft.durationSec)) * 100)}%`,
                }]} />
              </View>
              <Text style={{ color: BRAND, fontSize: 11, fontWeight: '800' }}>{Math.max(1, draft.trimEnd - draft.trimStart)}s</Text>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.toolStrip} contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }}>
              {([
                { k: 'trim', icon: 'cut-outline', label: 'Trim' },
                { k: 'text', icon: 'text-outline', label: 'Text' },
                { k: 'sticker', icon: 'happy-outline', label: 'Stickers' },
                { k: 'voiceover', icon: 'mic-outline', label: 'Voiceover' },
                { k: 'speed', icon: 'speedometer-outline', label: 'Speed' },
                { k: 'filter', icon: 'color-wand-outline', label: 'Filters' },
                { k: 'captions', icon: 'chatbox-ellipses-outline', label: 'Captions' },
                { k: 'audio', icon: 'musical-notes-outline', label: 'Audio' },
              ] as const).map((tb) => (
                <TouchableOpacity key={tb.k} onPress={() => setEditTab(tb.k)} style={[s.toolBtn, editTab === tb.k && { backgroundColor: BRAND }]}>
                  <Ionicons name={tb.icon} size={17} color={editTab === tb.k ? BRAND_TEXT : '#fff'} />
                  <Text style={{ color: editTab === tb.k ? BRAND_TEXT : '#D1D5DB', fontWeight: '700', fontSize: 11 }}>{tb.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={s.bottomPanel}>
              {editTab === 'trim' && (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: '700' }}>Range: {draft.trimStart}s – {draft.trimEnd}s</Text>
                    <TouchableOpacity onPress={() => updateDraft({ trimStart: 0, trimEnd: draft.durationSec })}><Text style={{ color: BRAND, fontWeight: '800', fontSize: 12 }}>Reset</Text></TouchableOpacity>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity onPress={() => updateDraft({ trimStart: Math.max(0, draft.trimStart - 1) })} style={s.darkChip}><Text style={s.darkChipTxt}>Start -1s</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => updateDraft({ trimStart: Math.min(draft.trimEnd - 1, draft.trimStart + 1) })} style={s.darkChip}><Text style={s.darkChipTxt}>Start +1s</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => updateDraft({ trimEnd: Math.max(draft.trimStart + 1, draft.trimEnd - 1) })} style={s.darkChip}><Text style={s.darkChipTxt}>End -1s</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => updateDraft({ trimEnd: Math.min(draft.durationSec, draft.trimEnd + 1) })} style={s.darkChip}><Text style={s.darkChipTxt}>End +1s</Text></TouchableOpacity>
                  </View>
                  <Text style={{ color: '#9CA3AF', fontSize: 10 }}>Preview loops inside selected range. Physical MP4 trim export requires FFmpeg/server transcoding.</Text>
                </View>
              )}

              {editTab === 'speed' && (
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  {REEL_PREVIEW_SPEEDS.map((sp) => (
                    <TouchableOpacity key={sp} onPress={() => updateDraft({ speed: sp })} style={[s.darkChip, draft.speed === sp && { backgroundColor: BRAND }]}>
                      <Text style={[s.darkChipTxt, draft.speed === sp && { color: BRAND_TEXT }]}>{sp}x</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {editTab === 'filter' && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {REEL_FILTERS.map((f) => (
                    <TouchableOpacity key={f.name} onPress={() => updateDraft({ filter: f.name })} style={[s.darkChip, draft.filter === f.name && { backgroundColor: BRAND }]}>
                      <Text style={[s.darkChipTxt, draft.filter === f.name && { color: BRAND_TEXT }]}>{f.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {editTab === 'text' && (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput value={newTxt} onChangeText={setNewTxt} placeholder="Type text, then drag on video..." placeholderTextColor="#9CA3AF" style={[s.inp, { flex: 1, color: '#fff', backgroundColor: '#1F2937', borderColor: '#374151', paddingVertical: 8 }]} />
                    <TouchableOpacity onPress={() => {
                      if (!newTxt.trim()) return;
                      const layer: ReelTextLayer = { id: `t_${Date.now()}`, text: newTxt.trim(), color: txtColor, bg: txtBg, size: 20, align: 'center', xPct: 24, yPct: 35, startSec: 0, endSec: draft.durationSec };
                      updateDraft({ textLayers: [...draft.textLayers, layer] });
                      setSelectedId(layer.id);
                      setNewTxt('');
                    }} style={[s.nextPill, { backgroundColor: BRAND, justifyContent: 'center' }]}><Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Add</Text></TouchableOpacity>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    {TEXT_COLORS.map((col) => <TouchableOpacity key={col} onPress={() => setTxtColor(col)} style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: col, borderWidth: txtColor === col ? 2 : 0.5, borderColor: BRAND }} />)}
                    <View style={{ width: 10 }} />
                    {TEXT_BGS.map((bg, i) => <TouchableOpacity key={i} onPress={() => setTxtBg(bg)} style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: bg === 'transparent' ? '#374151' : bg, borderWidth: txtBg === bg ? 2 : 0.5, borderColor: BRAND }} />)}
                  </View>
                </View>
              )}

              {editTab === 'sticker' && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, alignItems: 'center' }}>
                  {STICKER_EMOJIS.map((em) => (
                    <TouchableOpacity key={em} onPress={() => {
                      const st: ReelStickerLayer = { id: `st_${Date.now()}`, emoji: em, size: 38, rotate: 0, xPct: 36, yPct: 36 };
                      updateDraft({ stickers: [...draft.stickers, st] });
                      setSelectedId(st.id);
                    }}><Text style={{ fontSize: 30 }}>{em}</Text></TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {editTab === 'voiceover' && (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <TouchableOpacity onPress={toggleVoiceoverRec} style={[s.darkChip, { flex: 1, backgroundColor: recordingVo ? '#EF4444' : BRAND, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}>
                      <Ionicons name={recordingVo ? 'stop' : 'mic'} size={16} color={recordingVo ? '#fff' : BRAND_TEXT} />
                      <Text style={{ color: recordingVo ? '#fff' : BRAND_TEXT, fontWeight: '800' }}>
                        {recordingVo ? `Stop (${voSec}s)` : draft.voiceoverUri ? 'Re-record' : 'Record Voiceover'}
                      </Text>
                    </TouchableOpacity>
                    {!!draft.voiceoverUri && !recordingVo && (
                      <>
                        <TouchableOpacity onPress={toggleVoPlay} style={s.darkChip}><Text style={s.darkChipTxt}>{voPlaying ? 'Pause' : 'Play'}</Text></TouchableOpacity>
                        <TouchableOpacity onPress={() => { if (voPlaying) { voPlayer.pause(); setVoPlaying(false); } updateDraft({ voiceoverUri: '' }); }} style={s.darkChip}><Ionicons name="trash-outline" size={16} color="#EF4444" /></TouchableOpacity>
                      </>
                    )}
                  </View>
                  <Text style={{ color: '#9CA3AF', fontSize: 10 }}>Tap Record, speak into mic, tap Stop, then tap Play to preview voiceover.</Text>
                </View>
              )}

              {editTab === 'captions' && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput value={newSub} onChangeText={setNewSub} placeholder="Add manual subtitle..." placeholderTextColor="#9CA3AF" style={[s.inp, { flex: 1, color: '#fff', backgroundColor: '#1F2937', borderColor: '#374151', paddingVertical: 8 }]} />
                  <TouchableOpacity onPress={() => {
                    if (!newSub.trim()) return;
                    const line: ReelCaptionLine = { id: `sub_${Date.now()}`, text: newSub.trim(), startSec: 0, endSec: draft.durationSec };
                    updateDraft({ captionsList: [...draft.captionsList, line] });
                    setNewSub('');
                  }} style={[s.nextPill, { backgroundColor: BRAND, justifyContent: 'center' }]}><Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Add</Text></TouchableOpacity>
                </View>
              )}

              {editTab === 'audio' && (
                <View style={{ gap: 8 }}>
                  <TextInput value={draft.audioName} onChangeText={(v) => updateDraft({ audioName: v }, false)} placeholder="Original / Licensed Audio Title..." placeholderTextColor="#9CA3AF" style={[s.inp, { color: '#fff', backgroundColor: '#1F2937', borderColor: '#374151', paddingVertical: 8 }]} />
                  <TouchableOpacity onPress={() => updateDraft({ videoVolume: draft.videoVolume > 0 ? 0 : 1 })} style={s.darkChip}>
                    <Text style={s.darkChipTxt}>Original Audio: {draft.videoVolume > 0 ? 'On (100%)' : 'Muted'}</Text>
                  </TouchableOpacity>
                  {!caps.licensedMusicProvider && <Text style={{ color: '#9CA3AF', fontSize: 10 }}>Licensed music catalogue requires an external music licensing provider.</Text>}
                </View>
              )}
            </View>
          </View>
        )}

        {step === 'details' && (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <TouchableOpacity onPress={pickCoverImage} style={[s.coverThumb, { backgroundColor: c.input }]}>
                {draft.coverUri ? <Image source={{ uri: draft.coverUri }} style={s.coverThumb} /> : <Ionicons name="image-outline" size={26} color={BRAND} />}
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '800' }}>Reel Cover</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>Tap to upload a custom 9:16 cover image or use video thumbnail.</Text>
              </View>
            </View>

            <TextInput value={draft.caption} onChangeText={(v) => updateDraft({ caption: v }, false)} placeholder="Write a caption, @mentions, #hashtags..." placeholderTextColor={c.muted} multiline maxLength={2200} style={[s.inp, { height: 96, textAlignVertical: 'top', color: c.text, backgroundColor: c.input, borderColor: c.border }]} />
            <Text style={{ color: c.muted, fontSize: 11, textAlign: 'right' }}>{draft.caption.length}/2200</Text>

            {mentionList.length > 0 && (
              <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                {mentionList.map((u) => (
                  <TouchableOpacity key={u.id} style={{ paddingVertical: 8 }} onPress={() => updateDraft({ caption: draft.caption.replace(/@([a-zA-Z0-9._]*)$/, `@${u.username} `) }, false)}>
                    <Text style={{ color: c.text, fontWeight: '700' }}>@{u.username}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <TouchableOpacity onPress={() => setLocOpen(true)} style={[s.card, { backgroundColor: c.input, borderColor: c.border, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
              <Ionicons name="location-outline" size={20} color={BRAND} />
              <Text style={{ color: draft.location ? c.text : c.muted, flex: 1, fontWeight: '600' }}>{draft.location || 'Add location (optional)'}</Text>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </TouchableOpacity>

            <Text style={{ color: c.muted, fontWeight: '700', fontSize: 12 }}>AUDIENCE</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['everyone', 'followers', 'closeFriends'] as ReelAudience[]).map((a) => (
                <TouchableOpacity key={a} onPress={() => updateDraft({ audience: a }, false)} style={[s.pill, { flex: 1, alignItems: 'center', backgroundColor: draft.audience === a ? BRAND : c.input }]}>
                  <Text style={{ color: draft.audience === a ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>{a === 'closeFriends' ? 'Close Friends' : a === 'followers' ? 'Followers' : 'Everyone'}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {[
              ['Disable Comments', draft.commentsDisabled, (v: boolean) => updateDraft({ commentsDisabled: v }, false)],
              ['Allow Reposting', draft.allowRepost, (v: boolean) => updateDraft({ allowRepost: v }, false)],
              ['Allow Remixing', draft.allowRemix, (v: boolean) => updateDraft({ allowRemix: v }, false)],
              ['Allow Downloads', draft.allowDownload, (v: boolean) => updateDraft({ allowDownload: v }, false)],
              ['Hide Like Count', draft.hideLikeCount, (v: boolean) => updateDraft({ hideLikeCount: v }, false)],
            ].map(([label, val, fn]: any) => (
              <View key={label} style={s.swRow}>
                <Text style={{ color: c.text, fontWeight: '600' }}>{label}</Text>
                <Switch value={val} onValueChange={fn} />
              </View>
            ))}

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6, marginBottom: 30 }}>
              <TouchableOpacity onPress={handleSaveDraft} style={[s.bigBtn, { flex: 1, backgroundColor: c.input }]}>
                <Text style={{ color: c.text, fontWeight: '800' }}>Save Draft</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handlePublish} style={[s.bigBtn, { flex: 2, backgroundColor: BRAND }]}>
                <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Publish Reel</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}
      </View>

      <LocationPickerModal visible={locOpen} selected={draft.location} onSelect={(loc) => updateDraft({ location: loc }, false)} onClose={() => setLocOpen(false)} />

      <Modal visible={draftsOpen} animationType="slide" onRequestClose={() => setDraftsOpen(false)}>
        <View style={[s.wrap, { backgroundColor: c.background }]}>
          <View style={[s.hdr, { borderBottomColor: c.border }]}>
            <TouchableOpacity onPress={() => setDraftsOpen(false)}><Ionicons name="close" size={24} color={c.text} /></TouchableOpacity>
            <Text style={[s.hdrTitle, { color: c.text }]}>Reel Drafts</Text>
            <View style={{ width: 24 }} />
          </View>
          <FlatList data={drafts} keyExtractor={(d) => d.id} contentContainerStyle={{ padding: 14 }} renderItem={({ item }) => (
            <View style={[s.card, { borderColor: c.border, flexDirection: 'row', alignItems: 'center', marginBottom: 10 }]}>
              <TouchableOpacity style={{ flex: 1 }} onPress={() => { setDraft(item); setDraftsOpen(false); setStep(item.videoUri ? 'edit' : 'pick'); }}>
                <Text style={{ color: c.text, fontWeight: '700' }}>{item.caption ? item.caption.slice(0, 40) : `Draft (${item.durationSec}s)`}</Text>
                <Text style={{ color: c.muted, fontSize: 11 }}>{new Date(item.updatedAt).toLocaleString()}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => Alert.alert('Delete Draft?', 'Remove this draft permanently?', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: async () => { await deleteReelDraft(uid, item.id); setDrafts(await loadReelDrafts(uid)); } },
              ])}><Ionicons name="trash-outline" size={20} color="#EF4444" /></TouchableOpacity>
            </View>
          )} />
        </View>
      </Modal>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 44 },
  hdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 10, borderBottomWidth: 0.5 },
  hdrTitle: { fontSize: 17, fontWeight: '800' },
  nextPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12 },
  pill: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
  bigBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 15, borderRadius: 14 },
  previewBox: { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  dragItem: { position: 'absolute', padding: 4, zIndex: 20 },
  subBanner: { position: 'absolute', bottom: 14, backgroundColor: 'rgba(0,0,0,0.72)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  selBar: { position: 'absolute', top: 10, flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.78)', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, zIndex: 30 },
  selBtn: { color: '#fff', fontWeight: '800', fontSize: 14 },
  timelineBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#111827' },
  tlTrack: { flex: 1, height: 6, backgroundColor: '#374151', borderRadius: 3, overflow: 'hidden' },
  tlRange: { position: 'absolute', top: 0, bottom: 0, backgroundColor: BRAND, borderRadius: 3 },
  toolStrip: { maxHeight: 58, backgroundColor: '#111827', borderTopWidth: 0.5, borderTopColor: '#1F2937', paddingVertical: 6 },
  toolBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: '#1F2937' },
  bottomPanel: { padding: 12, backgroundColor: '#111827', minHeight: 88, justifyContent: 'center' },
  darkChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: '#1F2937', alignItems: 'center' },
  darkChipTxt: { color: '#fff', fontWeight: '700', fontSize: 12 },
  inp: { borderWidth: 1, borderRadius: 12, padding: 12 },
  card: { borderWidth: 1, borderRadius: 12, padding: 12 },
  coverThumb: { width: 70, height: 110, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  swRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
});
              

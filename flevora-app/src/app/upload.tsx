import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, Image, StyleSheet, ScrollView,
  ActivityIndicator, Alert, Modal, FlatList, Switch, Dimensions,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { addDoc, collection, doc, getDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from '../constants/theme';
import { useLang } from '../constants/i18n';
import {
  ASPECT_RATIOS, deletePostDraft, loadPostDrafts, MediaSlide,
  PhotoTagCoord, POST_FILTERS, POST_MAX_CAROUSEL, PostDraft, postT,
  publishPostToFirestore, savePostDraft, uploadPostMediaToCloudinary, validatePostAsset,
} from '../constants/postCreationSystem';
import {
  AdvancedSettingsModal, EditCoverModal, PhotoVideoEditorModal,
  PostPreviewModal, TagAndCollabModal,
} from '../constants/PostEditorModals';
import {
  createScheduledContent, formatScheduledLocal, getDeviceTimezone, triggerDueScheduledPublish,
} from '../constants/scheduledContentSystem';
import { SchedulePickerModal } from '../constants/SchedulePickerModal';
import { ScheduledContentModal } from '../constants/ScheduledContentModal';
import {
  DEFAULT_STORIES_CAPABILITIES, detectStoriesCapabilities, STORY_TTL_MS,
} from '../constants/storiesCapabilities';
import { StickerPickerModal, StoryStickerItem, StoryStickerOverlay } from '../constants/StoryStickers';
import { StoryCreatorModal } from '../constants/StoryCreatorModal';
import { LiveSetupModal } from '../constants/LiveSetupModal';

const W = Dimensions.get('window').width;

export default function UploadScreen({ initialMode, onClose }: { initialMode?: string; onClose?: () => void }) {
  const router = useRouter();
  const { remixOfId, remixOfUser } = useLocalSearchParams<{ remixOfId?: string; remixOfUser?: string }>();
  const { c } = useTheme();
  const { lang } = useLang();
  const L = postT(lang);
  const uid = auth.currentUser?.uid || '';

  const [modeTab, setModeTab] = useState<'POST' | 'STORY' | 'REEL' | 'LIVE'>(initialMode === 'REEL' ? 'REEL' : 'POST');
  const [step, setStep] = useState<'pick' | 'editor' | 'details'>('pick');
  const [storyOpen, setStoryOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);

  const [me, setMe] = useState<any>(null);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [storyCaps, setStoryCaps] = useState(DEFAULT_STORIES_CAPABILITIES);
  const [draftId, setDraftId] = useState(`draft_${Date.now()}`);
  const [drafts, setDrafts] = useState<PostDraft[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);

  const [slides, setSlides] = useState<MediaSlide[]>([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [aspectRatio, setAspectRatio] = useState(initialMode === 'REEL' ? '9:16' : '4:5');
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [taggedUids, setTaggedUids] = useState<string[]>([]);
  const [photoTags, setPhotoTags] = useState<PhotoTagCoord[]>([]);
  const [collabUids, setCollabUids] = useState<string[]>([]);
  const [audience, setAudience] = useState<'everyone' | 'followers' | 'closeFriends'>('everyone');
  const [hideLikes, setHideLikes] = useState(false);
  const [hideViews, setHideViews] = useState(false);
  const [commentsOff, setCommentsOff] = useState(false);
  const [allowReshare, setAllowReshare] = useState(true);
  const [aiLabel, setAiLabel] = useState(false);
  const [alsoStory, setAlsoStory] = useState(false);

  const [audioTrack, setAudioTrack] = useState<any>(null);
  const [audioTitle, setAudioTitle] = useState('');
  const [audioPickerOpen, setAudioPickerOpen] = useState(false);
  const [audioTab, setAudioTab] = useState<'music' | 'gif' | 'sticker' | null>(null);
  const [stickers, setStickers] = useState<StoryStickerItem[]>([]);
  const [textOverlays, setTextOverlays] = useState<{ id: string; text: string; color: string }[]>([]);
  const [askText, setAskText] = useState(false);
  const [draftOverlayTxt, setDraftOverlayTxt] = useState('');
  const [editorToolPanel, setEditorToolPanel] = useState<'timeline' | 'filters' | 'ratio'>('timeline');
  const [videoPlaying, setVideoPlaying] = useState(true);
  const [videoPos, setVideoPos] = useState(0);
  const [videoDur, setVideoDur] = useState(0);

  const [publishMode, setPublishMode] = useState<'now' | 'schedule'>('now');
  const [scheduleAtMs, setScheduleAtMs] = useState<number | null>(null);
  const [scheduleTz, setScheduleTz] = useState<string>(getDeviceTimezone());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [schedListOpen, setSchedListOpen] = useState(false);

  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [advOpen, setAdvOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [status, setStatus] = useState<'idle' | 'uploading' | 'publishing' | 'published' | 'scheduled' | 'failed'>('idle');
  const [progress, setProgress] = useState(0);
  const [publishedId, setPublishedId] = useState('');

  const curSlide = slides[activeSlideIdx] || slides[0];
  const editorPlayer = useVideoPlayer('', (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.25;
  });
  const audioPlayer = useAudioPlayer('');

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  useEffect(() => {
    if (step !== 'editor' || curSlide?.type !== 'video' || !curSlide.uri) {
      try { editorPlayer.pause(); } catch {}
      return;
    }
    try {
      editorPlayer.replace(curSlide.uri);
      editorPlayer.loop = true;
      editorPlayer.muted = Boolean(curSlide.muted);
      if (videoPlaying) editorPlayer.play();
    } catch {}
  }, [step, curSlide?.uri, curSlide?.type]);

  useEffect(() => {
    if (step !== 'editor' || curSlide?.type !== 'video') return;
    try {
      editorPlayer.muted = Boolean(curSlide?.muted);
      if (videoPlaying) editorPlayer.play();
      else editorPlayer.pause();
    } catch {}
  }, [videoPlaying, curSlide?.muted, step]);

  useEffect(() => {
    if (typeof editorPlayer?.addListener !== 'function') return;
    const sub = editorPlayer.addListener('timeUpdate', ({ currentTime }) => {
      setVideoPos(currentTime || 0);
      if (editorPlayer.duration) setVideoDur(editorPlayer.duration);
    });
    return () => sub?.remove?.();
  }, [editorPlayer]);

  useEffect(() => {
    const url = audioTrack?.streamUrl || '';
    if (step !== 'editor' || !url || audioPickerOpen || !videoPlaying) {
      try { audioPlayer.pause(); } catch {}
      return;
    }
    try {
      audioPlayer.replace({ uri: url });
      audioPlayer.loop = true;
      if (audioTrack?.startSec) { try { audioPlayer.seekTo(audioTrack.startSec); } catch {} }
      audioPlayer.play();
    } catch {}
    return () => { try { audioPlayer.pause(); } catch {} };
  }, [step, audioTrack?.streamUrl, audioTrack?.startSec, audioPickerOpen, videoPlaying]);

  useEffect(() => {
    detectStoriesCapabilities().then(setStoryCaps);
    if (!uid) return;
    loadPostDrafts(uid).then(setDrafts);
    triggerDueScheduledPublish();
    const u1 = onSnapshot(doc(db, 'users', uid), (s) => { if (s.exists()) setMe({ id: s.id, ...s.data() }); });
    const u2 = onSnapshot(collection(db, 'users'), (s) => setAllUsers(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {});
    return () => { u1(); u2(); };
  }, [uid]);

  useEffect(() => {
    if (!uid || (!slides.length && !caption.trim())) return;
    const t = setTimeout(() => {
      savePostDraft(uid, {
        id: draftId, slides, aspectRatio, caption, location, taggedUids, photoTags,
        collaboratorUids: collabUids, audience, hideLikeCount: hideLikes,
        hideViewCount: hideViews, commentsDisabled: commentsOff, allowReshare,
        audioTrack, audioTitle, aiLabel, textOverlays, stickers, updatedAt: Date.now(),
      }).then(() => loadPostDrafts(uid).then(setDrafts));
    }, 900);
    return () => clearTimeout(t);
  }, [uid, draftId, slides, aspectRatio, caption, location, taggedUids, photoTags, collabUids, audience, hideLikes, hideViews, commentsOff, allowReshare, audioTrack, audioTitle, aiLabel, textOverlays, stickers]);

  const appendAssets = (picked: ImagePicker.ImagePickerAsset[], replace = false) => {
    const next: MediaSlide[] = [];
    for (const a of picked) {
      const err = validatePostAsset({ ...a, type: a.type ?? undefined });
      if (err) Alert.alert('Skipped Media', err);
      else next.push({ id: `sl_${Date.now()}_${Math.random()}`, uri: a.uri, type: a.type === 'video' ? 'video' : 'image', filter: 'Original', rotate: 0, flip: false, muted: false, altText: '' });
    }
    if (!next.length) return;
    if (next[0].type === 'video') {
      setModeTab('REEL');
      setAspectRatio('9:16');
    }
    setSlides((prev) => (replace ? next : [...prev, ...next]).slice(0, POST_MAX_CAROUSEL));
    setActiveSlideIdx(0);
    setStep('editor');
  };

  const pickGallery = async (onlyVideo = false) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Permission Needed', 'Please allow gallery access in Settings.');
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: onlyVideo ? ['videos'] : ['images', 'videos'],
      allowsMultipleSelection: !onlyVideo,
      selectionLimit: onlyVideo ? 1 : POST_MAX_CAROUSEL,
      quality: 0.8,
    });
    if (!res.canceled) appendAssets(res.assets, slides.length === 0);
  };

  const pickAndCrop = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
    if (!res.canceled && res.assets[0]) appendAssets([res.assets[0]], slides.length === 0);
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Permission Needed', 'Please allow camera access.');
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images', 'videos'], allowsEditing: true, quality: 0.8 });
    if (!res.canceled && res.assets[0]) appendAssets([res.assets[0]], slides.length === 0);
  };

  const uploadAllSlides = async () => {
    const urls: string[] = [];
    const updatedSlides = [...slides];
    for (let i = 0; i < updatedSlides.length; i++) {
      const sl = updatedSlides[i];
      if (sl.uploadedUrl) {
        urls.push(sl.uploadedUrl);
      } else {
        const u = await uploadPostMediaToCloudinary(sl.uri, sl.type, (p) => setProgress(Math.round(((i + p / 100) / updatedSlides.length) * 100)));
        updatedSlides[i] = { ...sl, uploadedUrl: u };
        setSlides([...updatedSlides]);
        urls.push(u);
      }
    }
    let customCoverUrl = '';
    if (updatedSlides[0]?.coverUri) {
      customCoverUrl = await uploadPostMediaToCloudinary(updatedSlides[0].coverUri, 'image');
    }
    return { urls, updatedSlides, customCoverUrl };
  };

  const handlePublish = async () => {
    if (status === 'uploading' || status === 'publishing') return;
    if (!slides.length) return Alert.alert('No Media', 'Please select at least 1 photo or video.');
    if (!uid) return Alert.alert('Sign In Required', 'Please sign in to publish.');
    if (publishMode === 'schedule') {
      if (!scheduleAtMs || scheduleAtMs < Date.now() + 120_000) {
        setPickerOpen(true);
        return;
      }
      if ((modeTab === 'REEL' || initialMode === 'REEL') && (slides.length !== 1 || slides[0].type !== 'video')) {
        return Alert.alert('Reel Schedule', 'A scheduled Reel must have 1 video.');
      }
    }

    setStatus('uploading');
    setProgress(0);
    try {
      const { urls, updatedSlides, customCoverUrl } = await uploadAllSlides();
      setStatus('publishing');

      if (publishMode === 'schedule' && scheduleAtMs) {
        const isReel = modeTab === 'REEL' || initialMode === 'REEL' || !!remixOfId || (updatedSlides.length === 1 && updatedSlides[0].type === 'video');
        const res = await createScheduledContent({
          contentType: isReel ? 'reel' : 'post',
          caption,
          slides: updatedSlides,
          aspectRatio,
          location,
          taggedUids,
          collaboratorUids: collabUids,
          audience,
          hideLikeCount: hideLikes,
          hideViewCount: hideViews,
          commentsDisabled: commentsOff,
          allowReshare,
          remixOf: remixOfId ? { postId: remixOfId, username: remixOfUser || '' } : null,
          draftId,
          scheduledAtMs: scheduleAtMs,
          timezone: scheduleTz,
          idempotencyKey: `${draftId}_${scheduleAtMs}`,
        });
        await deletePostDraft(uid, draftId);
        setDrafts(await loadPostDrafts(uid));
        setPublishedId(res?.scheduleId || '');
        setStatus('scheduled');
      } else {
        const userSnap = await getDoc(doc(db, 'users', uid));
        const userData = userSnap.exists() ? userSnap.data() : (me || {});
        const postId = await publishPostToFirestore({
          uid, userData, slides: updatedSlides, uploadedUrls: urls, coverUrl: customCoverUrl, aspectRatio, caption, location,
          taggedUids, photoTags, collaboratorUids: collabUids, audience, hideLikeCount: hideLikes,
          hideViewCount: hideViews, commentsDisabled: commentsOff, allowReshare,
          remixOf: remixOfId ? { postId: remixOfId, username: remixOfUser || '' } : null,
          audioTrack, audioTitle, aiLabel, textOverlays, stickers,
          allUsers,
        });
        if (alsoStory && audience !== 'closeFriends') {
          await addDoc(collection(db, 'stories'), {
            uid,
            username: userData.username || 'user',
            userPhoto: userData.photoUrl || userData.avatar || '',
            mediaUrl: urls[0],
            mediaType: updatedSlides[0]?.type === 'video' ? 'video' : 'image',
            textOverlay: caption.trim() ? caption.trim().slice(0, 80) : `New ${updatedSlides[0]?.type === 'video' ? 'Reel' : 'Post'}`,
            sharedPost: { id: postId, uid, username: userData.username || 'user', caption: caption.trim(), mediaType: updatedSlides[0]?.type || 'image', mediaUrl: urls[0] },
            audience: 'Everyone',
            closeFriendsOnly: false,
            allowedUids: [],
            viewers: [], viewerNames: [], likes: [], comments: [], reactions: [],
            expiresAt: Date.now() + STORY_TTL_MS,
            createdAtMs: Date.now(),
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
        await deletePostDraft(uid, draftId);
        setDrafts(await loadPostDrafts(uid));
        setPublishedId(postId);
        setStatus('published');
      }
    } catch (e: any) {
      setStatus('failed');
      Alert.alert('Upload Failed', e?.message || 'Network error. Already uploaded slides are cached.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Retry', onPress: handlePublish },
      ]);
    }
  };
    const resetForm = () => {
    try { editorPlayer.pause(); } catch {}
    try { audioPlayer.pause(); } catch {}
    setSlides([]); setCaption(''); setLocation(''); setTaggedUids([]); setPhotoTags([]); setCollabUids([]);
    setAudioTrack(null); setAudioTitle(''); setStickers([]); setTextOverlays([]); setAiLabel(false); setAlsoStory(false);
    setPublishMode('now'); setScheduleAtMs(null);
    setDraftId(`draft_${Date.now()}`); setStatus('idle'); setPublishedId(''); setStep('pick');
  };

  const confirmLeaveEditor = () => {
    Alert.alert('Save draft?', 'If you go back now, you will lose unsaved edits.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Start over', style: 'destructive', onPress: resetForm },
      {
        text: 'Save draft',
        onPress: async () => {
          await savePostDraft(uid, {
            id: draftId, slides, aspectRatio, caption, location, taggedUids, photoTags,
            collaboratorUids: collabUids, audience, hideLikeCount: hideLikes,
            hideViewCount: hideViews, commentsDisabled: commentsOff, allowReshare,
            audioTrack, audioTitle, aiLabel, textOverlays, stickers, updatedAt: Date.now(),
          });
          setDrafts(await loadPostDrafts(uid));
          resetForm();
        },
      },
    ]);
  };

  const isReel = modeTab === 'REEL' || initialMode === 'REEL' || (slides.length === 1 && slides[0]?.type === 'video');
  const atMatch = caption.match(/@([a-zA-Z0-9_]*)$/);
  const mentionList = atMatch
    ? allUsers.filter((u) => u.id !== uid && (u.username || '').toLowerCase().includes(atMatch[1].toLowerCase())).slice(0, 5)
    : [];

  if (status === 'published' || status === 'scheduled') {
    const isSched = status === 'scheduled';
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <Ionicons name={isSched ? 'calendar-check' as any : 'checkmark-circle'} size={68} color={BRAND} />
        <Text style={{ color: c.text, fontSize: 20, fontWeight: '800', marginTop: 12 }}>
          {isSched ? 'Scheduled Successfully!' : L.publishedTitle}
        </Text>
        <Text style={{ color: c.muted, marginTop: 4, textAlign: 'center' }}>
          {isSched && scheduleAtMs ? `${formatScheduledLocal(scheduleAtMs, scheduleTz)} (${scheduleTz})` : `ID: ${publishedId.slice(0, 8)}...`}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
          {isSched ? (
            <TouchableOpacity onPress={() => setSchedListOpen(true)} style={[styles.chipBtn, { backgroundColor: BRAND }]}>
              <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Manage Scheduled</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={() => { resetForm(); onClose ? onClose() : router.replace('/' as any); }} style={[styles.chipBtn, { backgroundColor: BRAND }]}>
              <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>View Feed</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => { resetForm(); onClose ? onClose() : router.replace('/profile' as any); }} style={[styles.chipBtn, { backgroundColor: c.input }]}>
            <Text style={{ color: c.text, fontWeight: '800' }}>Profile</Text>
          </TouchableOpacity>
        </View>
        <ScheduledContentModal visible={schedListOpen} onClose={() => setSchedListOpen(false)} />
      </View>
    );
  }

  if (step === 'editor' && slides.length > 0) {
    const filterTint = POST_FILTERS.find((f) => f.name === curSlide?.filter)?.tint || 'transparent';
    const fmtSec = (sec: number) => `0:${String(Math.floor(sec)).padStart(2, '0')}`;

    return (
      <View style={styles.darkWrap}>
        <View style={styles.edTopBar}>
          <TouchableOpacity onPress={confirmLeaveEditor} style={styles.darkCircleBtn}>
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity onPress={() => setEditorOpen(true)} style={styles.darkPillBtn}>
              <Ionicons name="options-outline" size={15} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Full Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setStep('details')} style={styles.nextBlueBtn}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Next</Text>
              <Ionicons name="arrow-forward" size={15} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.edCanvas}>
          {curSlide?.type === 'video' ? (
            <VideoView player={editorPlayer} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} surfaceType="textureView" />
          ) : (
            <Image
              source={{ uri: curSlide?.uri }}
              style={{ width: '100%', height: '100%', transform: [{ rotate: `${curSlide?.rotate || 0}deg` }, { scaleX: curSlide?.flip ? -1 : 1 }] }}
              resizeMode="contain"
            />
          )}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: filterTint }]} pointerEvents="none" />

          {textOverlays.map((tx, idx) => (
            <TouchableOpacity key={tx.id} onLongPress={() => setTextOverlays((p) => p.filter((x) => x.id !== tx.id))} style={[styles.edTextBadge, { top: 60 + idx * 44 }]}>
              <Text style={{ color: tx.color, fontWeight: '800', fontSize: 17 }}>{tx.text}</Text>
            </TouchableOpacity>
          ))}
          {stickers.map((st, idx) => (
            <TouchableOpacity key={st.id} onLongPress={() => setStickers((p) => p.filter((x) => x.id !== st.id))} style={{ position: 'absolute', top: 90 + idx * 50, alignSelf: 'center', zIndex: 15 }}>
              <StoryStickerOverlay story={{}} sticker={st} myUid={uid} isOwner previewOnly />
            </TouchableOpacity>
          ))}

          {slides.length > 1 && (
            <View style={styles.slideCountPill}>
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{activeSlideIdx + 1}/{slides.length}</Text>
            </View>
          )}
        </View>

        {askText && (
          <View style={styles.edTextInputBar}>
            <TextInput value={draftOverlayTxt} onChangeText={setDraftOverlayTxt} placeholder="Add text or captions..." placeholderTextColor="#9CA3AF" style={styles.edTextInput} />
            <TouchableOpacity
              onPress={() => {
                if (draftOverlayTxt.trim()) setTextOverlays((p) => [...p, { id: `tx_${Date.now()}`, text: draftOverlayTxt.trim(), color: '#FFFFFF' }]);
                setDraftOverlayTxt('');
                setAskText(false);
              }}
              style={{ backgroundColor: BRAND, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }}
            >
              <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Done</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.timelinePanel}>
          <View style={styles.tlHeader}>
            <TouchableOpacity onPress={() => setVideoPlaying((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name={videoPlaying ? 'pause' : 'play'} size={18} color="#fff" />
              <Text style={{ color: '#9CA3AF', fontSize: 12, fontWeight: '700' }}>
                {curSlide?.type === 'video' ? `${fmtSec(videoPos)} / ${fmtSec(videoDur || 15)}` : `${slides.length} slide(s)`}
              </Text>
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              {curSlide?.type === 'video' ? (
                <TouchableOpacity onPress={() => setSlides((p) => p.map((sl, i) => (i === activeSlideIdx ? { ...sl, muted: !sl.muted } : sl)))}>
                  <Ionicons name={curSlide?.muted ? 'volume-mute' : 'volume-high'} size={18} color="#fff" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={() => setSlides((p) => p.map((sl, i) => (i === activeSlideIdx ? { ...sl, rotate: (sl.rotate + 90) % 360 } : sl)))}>
                  <Ionicons name="refresh" size={18} color="#fff" />
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => setCoverModalOpen(true)}>
                <Ionicons name="image-outline" size={18} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>

          {editorToolPanel === 'timeline' && (
            <View style={{ gap: 7 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
                {slides.map((sl, i) => (
                  <TouchableOpacity
                    key={sl.id}
                    onPress={() => setActiveSlideIdx(i)}
                    onLongPress={() => { if (slides.length > 1) { setSlides((p) => p.filter((_, x) => x !== i)); setActiveSlideIdx(0); } }}
                    style={[styles.tlThumbWrap, activeSlideIdx === i && { borderColor: BRAND, borderWidth: 2 }]}
                  >
                    <Image source={{ uri: sl.coverUri || sl.uri }} style={styles.tlThumb} />
                  </TouchableOpacity>
                ))}
                <TouchableOpacity onPress={() => pickGallery(false)} style={styles.tlAddBtn}>
                  <Ionicons name="add" size={20} color="#fff" />
                </TouchableOpacity>
              </ScrollView>

              <TouchableOpacity onPress={() => { setAudioTab('music'); setAudioPickerOpen(true); }} style={styles.tlTrackRow}>
                <Ionicons name="musical-notes" size={14} color={audioTrack ? BRAND : '#9CA3AF'} />
                <Text style={{ color: audioTrack ? BRAND : '#D1D5DB', fontSize: 12, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                  {audioTrack ? `${audioTrack.title} • ${audioTrack.artist}` : '+ Add audio (Audius / Original)'}
                </Text>
                {!!audioTrack && <TouchableOpacity onPress={() => setAudioTrack(null)}><Ionicons name="close-circle" size={16} color="#9CA3AF" /></TouchableOpacity>}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setAskText((v) => !v)} style={styles.tlTrackRow}>
                <Ionicons name="text" size={14} color="#9CA3AF" />
                <Text style={{ color: '#D1D5DB', fontSize: 12, fontWeight: '700' }}>
                  {textOverlays.length ? `${textOverlays.length} text / caption overlay(s)` : '+ Add text'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {editorToolPanel === 'filters' && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
              {POST_FILTERS.map((f) => {
                const active = curSlide?.filter === f.name;
                return (
                  <TouchableOpacity key={f.name} onPress={() => setSlides((p) => p.map((sl, i) => (i === activeSlideIdx ? { ...sl, filter: f.name } : sl)))} style={[styles.darkChip, active && { borderColor: BRAND, backgroundColor: '#1F2937' }]}>
                    <Text style={{ color: active ? BRAND : '#fff', fontWeight: '700', fontSize: 12 }}>{f.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {editorToolPanel === 'ratio' && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
              {ASPECT_RATIOS.map((ar) => {
                const active = aspectRatio === ar.key;
                return (
                  <TouchableOpacity key={ar.key} onPress={() => setAspectRatio(ar.key)} style={[styles.darkChip, active && { borderColor: BRAND, backgroundColor: '#1F2937' }]}>
                    <Text style={{ color: active ? BRAND : '#fff', fontWeight: '700', fontSize: 12 }}>{ar.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingTop: 10 }}>
            {[
              { k: 'timeline', icon: 'film-outline', label: 'Edit video', onPress: () => setEditorToolPanel('timeline') },
              { k: 'audio', icon: 'musical-notes-outline', label: 'Audio', onPress: () => { setAudioTab('music'); setAudioPickerOpen(true); } },
              { k: 'text', icon: 'text', label: 'Text', onPress: () => setAskText((v) => !v) },
              { k: 'stickers', icon: 'happy-outline', label: 'Stickers', onPress: () => { setAudioTab('sticker'); setAudioPickerOpen(true); } },
              { k: 'gifs', icon: 'sparkles-outline', label: 'GIFs', onPress: () => { setAudioTab('gif'); setAudioPickerOpen(true); } },
              { k: 'filters', icon: 'color-filter-outline', label: 'Filters', onPress: () => setEditorToolPanel('filters') },
              { k: 'ratio', icon: 'crop-outline', label: 'Ratio', onPress: () => setEditorToolPanel('ratio') },
              { k: 'tag', icon: 'person-add-outline', label: 'Tag', onPress: () => setEditorOpen(true) },
            ].map((tb) => (
              <TouchableOpacity key={tb.k} onPress={tb.onPress} style={[styles.igToolBtn, editorToolPanel === tb.k && { borderColor: BRAND, borderWidth: 1 }]}>
                <Ionicons name={tb.icon as any} size={20} color="#fff" />
                <Text style={{ color: '#E5E7EB', fontSize: 10, fontWeight: '700', marginTop: 3 }}>{tb.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        <StickerPickerModal
          visible={audioPickerOpen}
          capabilities={storyCaps}
          allUsers={allUsers}
          myUid={uid}
          initialTab={audioTab}
          dataSaver={Boolean(me?.dataSaver)}
          onSelect={(st) => {
            if (st.type === 'music') {
              setAudioTrack(st.data);
              if (!audioTitle) setAudioTitle(st.data?.title || '');
            } else {
              setStickers((p) => [...p, st]);
            }
          }}
          onClose={() => { setAudioPickerOpen(false); setAudioTab(null); }}
        />
        <EditCoverModal
          visible={coverModalOpen}
          slide={slides[0]}
          onUpdate={(patch) => setSlides((p) => p.map((sl, i) => (i === 0 ? { ...sl, ...patch } : sl)))}
          onClose={() => setCoverModalOpen(false)}
        />
        <PhotoVideoEditorModal visible={editorOpen} slides={slides} setSlides={setSlides} aspectRatio={aspectRatio} setAspectRatio={setAspectRatio} users={allUsers} myUid={uid} photoTags={photoTags} setPhotoTags={setPhotoTags} onClose={() => setEditorOpen(false)} />
      </View>
    );
  }

  if (step === 'details' && slides.length > 0) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <View style={[styles.detHdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={() => setStep('editor')}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>{remixOfId ? 'Remix reel' : isReel ? L.newReel : L.newPost}</Text>
          <TouchableOpacity onPress={() => setPreviewOpen(true)}><Text style={{ color: BRAND, fontWeight: '700', fontSize: 13 }}>{L.preview}</Text></TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 110 }}>
          <View style={{ alignItems: 'center', marginBottom: 14 }}>
            <TouchableOpacity onPress={() => setCoverModalOpen(true)} style={styles.coverBox}>
              <Image source={{ uri: slides[0]?.coverUri || slides[0]?.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              <View style={styles.editCoverPill}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>Edit cover</Text></View>
            </TouchableOpacity>
          </View>

          <TextInput
            style={[styles.input, { backgroundColor: c.input, borderColor: c.border, color: c.text, height: 86 }]}
            placeholder="Write a caption and add hashtags..."
            placeholderTextColor={c.muted}
            multiline
            maxLength={2200}
            value={caption}
            onChangeText={setCaption}
          />
          {mentionList.length > 0 && (
            <View style={[styles.mBox, { backgroundColor: c.card, borderColor: c.border }]}>
              {mentionList.map((u) => (
                <TouchableOpacity key={u.id} style={{ padding: 10 }} onPress={() => setCaption((p) => p.replace(/@([a-zA-Z0-9_]*)$/, `@${u.username} `))}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>@{u.username}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            <TouchableOpacity onPress={() => setCaption((p) => `${p}${p ? ' ' : ''}#`)} style={[styles.quickTagChip, { backgroundColor: c.input }]}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}># Hashtags</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCaption((p) => `${p}${p ? ' ' : ''}@`)} style={[styles.quickTagChip, { backgroundColor: c.input }]}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>@ Mention</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={[styles.rowOpt, { borderColor: c.border }]} onPress={() => setTagOpen(true)}>
            <Ionicons name="person-add-outline" size={20} color={c.text} />
            <Text style={{ color: c.text, fontWeight: '600', flex: 1, fontSize: 15 }}>{L.tagPeople}</Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>{taggedUids.length + photoTags.length + collabUids.length || ''}</Text>
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </TouchableOpacity>

          <View style={[styles.rowOpt, { borderColor: c.border }]}>
            <Ionicons name="location-outline" size={20} color={c.text} />
            <TextInput value={location} onChangeText={setLocation} placeholder="Add location" placeholderTextColor={c.muted} style={{ flex: 1, color: c.text, fontSize: 15 }} />
          </View>

          {isReel && (
            <View style={[styles.rowOpt, { borderColor: c.border }]}>
              <Ionicons name="musical-notes-outline" size={20} color={c.text} />
              <TextInput value={audioTitle} onChangeText={setAudioTitle} placeholder="Rename audio (Original Audio)" placeholderTextColor={c.muted} style={{ flex: 1, color: c.text, fontSize: 15 }} />
            </View>
          )}

          <View style={[styles.rowOpt, { borderColor: c.border }]}>
            <Ionicons name="sparkles-outline" size={20} color={c.text} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '600', fontSize: 15 }}>Add AI label</Text>
              <Text style={{ color: c.muted, fontSize: 11 }}>Required if media is AI-generated.</Text>
            </View>
            <Switch value={aiLabel} onValueChange={setAiLabel} trackColor={{ true: BRAND }} />
          </View>

          <View style={{ marginVertical: 10 }}>
            <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>Audience</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['everyone', 'followers', 'closeFriends'] as const).map((a) => (
                <TouchableOpacity key={a} onPress={() => setAudience(a)} style={[styles.audChip, { backgroundColor: audience === a ? BRAND : c.input }]}>
                  <Text style={{ color: audience === a ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>{a === 'closeFriends' ? 'Close Friends' : a === 'followers' ? 'Followers' : 'Everyone'}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={[styles.rowOpt, { borderColor: c.border }]}>
            <Ionicons name="aperture-outline" size={20} color={c.text} />
            <Text style={{ color: c.text, fontWeight: '600', flex: 1, fontSize: 15 }}>Also share on Your story</Text>
            <Switch value={alsoStory} onValueChange={setAlsoStory} trackColor={{ true: BRAND }} />
          </View>

          <TouchableOpacity style={[styles.rowOpt, { borderColor: c.border }]} onPress={() => setAdvOpen(true)}>
            <Ionicons name="ellipsis-horizontal" size={20} color={c.text} />
            <Text style={{ color: c.text, fontWeight: '600', flex: 1, fontSize: 15 }}>{L.advanced}</Text>
            {publishMode === 'schedule' && scheduleAtMs && <Text style={{ color: BRAND, fontSize: 12, fontWeight: '700' }}>Scheduled</Text>}
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </TouchableOpacity>
        </ScrollView>

        <View style={[styles.stickyFooter, { backgroundColor: c.background, borderTopColor: c.border }]}>
          <TouchableOpacity
            onPress={async () => {
              await savePostDraft(uid, {
                id: draftId, slides, aspectRatio, caption, location, taggedUids, photoTags,
                collaboratorUids: collabUids, audience, hideLikeCount: hideLikes,
                hideViewCount: hideViews, commentsDisabled: commentsOff, allowReshare,
                audioTrack, audioTitle, aiLabel, textOverlays, stickers, updatedAt: Date.now(),
              });
              setDrafts(await loadPostDrafts(uid));
              Alert.alert('Saved', 'Saved to Drafts.');
            }}
            style={[styles.pubBtn, { flex: 1, backgroundColor: c.input }]}
          >
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>{L.saveDraft}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.pubBtn, { flex: 1.5 }]} onPress={handlePublish} disabled={status === 'uploading' || status === 'publishing'}>
            {status === 'uploading' || status === 'publishing' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ActivityIndicator color={BRAND_TEXT} />
                <Text style={styles.pubText}>{status === 'publishing' ? (publishMode === 'schedule' ? 'Scheduling...' : 'Sharing...') : `${progress}%`}</Text>
              </View>
            ) : (
              <Text style={styles.pubText}>{publishMode === 'schedule' ? 'Schedule' : L.publish}</Text>
            )}
          </TouchableOpacity>
        </View>

        <EditCoverModal visible={coverModalOpen} slide={slides[0]} onUpdate={(patch) => setSlides((p) => p.map((sl, i) => (i === 0 ? { ...sl, ...patch } : sl)))} onClose={() => setCoverModalOpen(false)} />
        <TagAndCollabModal visible={tagOpen} users={allUsers} myUid={uid} me={me} taggedUids={taggedUids} setTaggedUids={setTaggedUids} collabUids={collabUids} setCollabUids={setCollabUids} onClose={() => setTagOpen(false)} />
        <AdvancedSettingsModal
          visible={advOpen} slides={slides} setSlides={setSlides} hideLikes={hideLikes} setHideLikes={setHideLikes}
          hideViews={hideViews} setHideViews={setHideViews} commentsOff={commentsOff} setCommentsOff={setCommentsOff}
          allowReshare={allowReshare} setAllowReshare={setAllowReshare}
          publishMode={publishMode} setPublishMode={setPublishMode}
          onOpenSchedulePicker={() => setPickerOpen(true)}
          scheduleLabel={scheduleAtMs ? `${formatScheduledLocal(scheduleAtMs, scheduleTz)} (${scheduleTz})` : ''}
          onClose={() => setAdvOpen(false)}
        />
        <PostPreviewModal visible={previewOpen} user={me} slides={slides} aspectRatio={aspectRatio} caption={caption} location={location} audience={audience} collabCount={collabUids.length} onClose={() => setPreviewOpen(false)} onPublish={handlePublish} />
        <SchedulePickerModal visible={pickerOpen} initialMs={scheduleAtMs} onClear={() => { setScheduleAtMs(null); setPublishMode('now'); }} onClose={() => setPickerOpen(false)} onConfirm={(ms, tz) => { setScheduleAtMs(ms); setScheduleTz(tz); setPublishMode('schedule'); setPickerOpen(false); }} />
      </View>
    );
  }

  return (
    <View style={[styles.darkWrap, { justifyContent: 'space-between' }]}>
      <View style={styles.edTopBar}>
        <TouchableOpacity onPress={() => (onClose ? onClose() : router.back())}><Ionicons name="close" size={26} color="#fff" /></TouchableOpacity>
        <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }}>{remixOfId ? 'Remix reel' : modeTab === 'REEL' ? 'New reel' : 'New post'}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity onPress={() => setSchedListOpen(true)} style={styles.darkPillBtn}>
            <Ionicons name="calendar-outline" size={14} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Scheduled</Text>
          </TouchableOpacity>
          {drafts.length > 0 && (
            <TouchableOpacity onPress={() => setDraftsOpen(true)} style={styles.darkPillBtn}>
              <Text style={{ color: BRAND, fontWeight: '800', fontSize: 12 }}>{L.drafts} ({drafts.length})</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={{ paddingHorizontal: 20, gap: 14, alignItems: 'center' }}>
        {!!remixOfId && (
          <View style={[styles.remixBanner, { backgroundColor: '#1F2937', borderColor: '#374151', width: '100%' }]}>
            <Ionicons name="git-branch-outline" size={18} color={BRAND} />
            <Text style={{ color: '#fff', fontWeight: '700' }}>Remixing @{remixOfUser || 'creator'}'s Reel</Text>
          </View>
        )}
        <TouchableOpacity onPress={() => pickGallery(modeTab === 'REEL')} style={[styles.bigPickBtn, { backgroundColor: BRAND }]}>
          <Ionicons name={modeTab === 'REEL' ? 'videocam' : 'images'} size={22} color={BRAND_TEXT} />
          <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 15 }}>
            {modeTab === 'REEL' ? 'Select Video from Gallery' : 'Select Photos / Videos'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={takePhoto} style={styles.bigPickBtnDark}>
          <Ionicons name="camera" size={22} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Open Camera</Text>
        </TouchableOpacity>
        {modeTab === 'POST' && (
          <TouchableOpacity onPress={pickAndCrop} style={styles.bigPickBtnDark}>
            <Ionicons name="crop" size={22} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Pick & Crop (1:1)</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.modeBar}>
        {(['POST', 'STORY', 'REEL', 'LIVE'] as const).map((m) => {
          const active = modeTab === m;
          return (
            <TouchableOpacity
              key={m}
              onPress={() => {
                if (m === 'STORY') setStoryOpen(true);
                else if (m === 'LIVE') setLiveOpen(true);
                else {
                  setModeTab(m);
                  setAspectRatio(m === 'REEL' ? '9:16' : '4:5');
                }
              }}
              style={{ paddingHorizontal: 14, paddingVertical: 8 }}
            >
              <Text style={{ color: active ? '#fff' : '#6B7280', fontWeight: '800', fontSize: 13, letterSpacing: 0.6 }}>{m}</Text>
              {active && <View style={{ height: 2, backgroundColor: BRAND, marginTop: 4, borderRadius: 1 }} />}
            </TouchableOpacity>
          );
        })}
      </View>

      <ScheduledContentModal visible={schedListOpen} onClose={() => setSchedListOpen(false)} />
      <StoryCreatorModal visible={storyOpen} onClose={() => setStoryOpen(false)} uid={uid} me={me} user={me} />
      <LiveSetupModal visible={liveOpen} onClose={() => setLiveOpen(false)} />

      <Modal visible={draftsOpen} animationType="slide" onRequestClose={() => setDraftsOpen(false)}>
        <View style={[styles.container, { backgroundColor: c.background }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 }}>
            <Text style={[styles.title, { color: c.text }]}>{L.drafts}</Text>
            <TouchableOpacity onPress={() => setDraftsOpen(false)}><Ionicons name="close" size={26} color={c.text} /></TouchableOpacity>
          </View>
          <FlatList data={drafts} keyExtractor={(d) => d.id} renderItem={({ item }) => (
            <View style={[styles.rowOpt, { borderColor: c.border }]}>
              <TouchableOpacity style={{ flex: 1 }} onPress={() => {
                setDraftId(item.id); setSlides(item.slides || []); setAspectRatio(item.aspectRatio || '1:1');
                setCaption(item.caption || ''); setLocation(item.location || ''); setTaggedUids(item.taggedUids || []);
                setPhotoTags(item.photoTags || []); setCollabUids(item.collaboratorUids || []);
                setAudience(item.audience || 'everyone'); setAudioTrack(item.audioTrack || null);
                setAudioTitle(item.audioTitle || ''); setAiLabel(Boolean(item.aiLabel));
                setTextOverlays(item.textOverlays || []); setStickers(item.stickers || []);
                setDraftsOpen(false);
                if ((item.slides || []).length > 0) setStep('editor');
              }}>
                <Text style={{ color: c.text, fontWeight: '700' }}>{item.caption ? item.caption.slice(0, 36) : `${item.slides?.length || 0} media slide(s)`}</Text>
                <Text style={{ color: c.muted, fontSize: 11 }}>{new Date(item.updatedAt).toLocaleString()}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={async () => { await deletePostDraft(uid, item.id); setDrafts(await loadPostDrafts(uid)); }}><Ionicons name="trash-outline" size={20} color="#EF4444" /></TouchableOpacity>
            </View>
          )} />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  darkWrap: { flex: 1, backgroundColor: '#000' },
  edTopBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 48, paddingHorizontal: 14, paddingBottom: 10 },
  darkCircleBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.16)', justifyContent: 'center', alignItems: 'center' },
  darkPillBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.15)', paddingHorizontal: 11, paddingVertical: 7, borderRadius: 18 },
  nextBlueBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#3B82F6', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18 },
  edCanvas: { flex: 1, backgroundColor: '#0A0A0A', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  edTextBadge: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, zIndex: 14 },
  slideCountPill: { position: 'absolute', top: 12, right: 12, backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12 },
  edTextInputBar: { flexDirection: 'row', gap: 8, padding: 10, backgroundColor: '#111827' },
  edTextInput: { flex: 1, backgroundColor: '#1F2937', color: '#fff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  timelinePanel: { backgroundColor: '#111', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 22, borderTopWidth: 0.5, borderTopColor: '#222' },
  tlHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  tlThumbWrap: { borderRadius: 8, overflow: 'hidden', borderWidth: 1.5, borderColor: 'transparent' },
  tlThumb: { width: 46, height: 56, borderRadius: 6, backgroundColor: '#222' },
  tlAddBtn: { width: 42, height: 56, borderRadius: 8, backgroundColor: '#1F2937', justifyContent: 'center', alignItems: 'center' },
  tlTrackRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1A1A1A', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  darkChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: '#1F2937', borderWidth: 1.5, borderColor: 'transparent' },
  igToolBtn: { width: 64, height: 56, borderRadius: 12, backgroundColor: '#1A1A1A', justifyContent: 'center', alignItems: 'center' },
  bigPickBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, width: '100%', paddingVertical: 15, borderRadius: 24 },
  bigPickBtnDark: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, width: '100%', paddingVertical: 14, borderRadius: 24, backgroundColor: '#1F2937' },
  modeBar: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingBottom: 24, paddingTop: 10, backgroundColor: '#000' },
  detHdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 48, paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  coverBox: { width: 120, height: 180, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111' },
  editCoverPill: { position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.72)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  quickTagChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  stickyFooter: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', gap: 10, padding: 14, paddingBottom: 22, borderTopWidth: 0.5 },
  container: { flex: 1, padding: 16, paddingTop: 52 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  title: { fontSize: 22, fontWeight: '800', marginBottom: 16 },
  remixBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10, textAlignVertical: 'top' },
  mBox: { borderWidth: 1, borderRadius: 12, marginBottom: 10 },
  rowOpt: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 0.5 },
  audChip: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  chipBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12 },
  pubBtn: { backgroundColor: BRAND, padding: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pubText: { color: BRAND_TEXT, fontWeight: '800', fontSize: 15 },
});

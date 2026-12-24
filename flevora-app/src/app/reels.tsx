import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Image, Alert,
  StyleSheet, Dimensions, ActivityIndicator, AppState, Share, PanResponder,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  collection, query, where, orderBy, onSnapshot, doc, updateDoc, deleteDoc,
  arrayUnion, arrayRemove, deleteField, serverTimestamp, getDocs, limit,
} from 'firebase/firestore';
import { auth, db } from '../config';
import { CommentModal } from '../constants/CommentModal';
import { ShareModal } from '../constants/ShareModal';
import { LikesPlaysModal, RepostThoughtModal, ReelOptionsSheet } from '../constants/ReelModals';
import {
  AboutReelModal, AskFlevoraAIModal, AudioDetailModal, RemixSequenceModal,
  WhySeeingModal, NotInterestedModal, ReportReelModal,
} from '../constants/ReelMoreModals';
import { ReelInsightsModal, ReelOwnerEditModal } from '../constants/ReelsPart2Modals';
import { getAudioMeta, saveReelInterest } from '../constants/reelOptionsSystem';
import {
  canViewReelExtended, rankReelsForYou, recordDeduplicatedReelView, REEL_FILTERS,
} from '../constants/reelsSystem';
import { BRAND, NEON } from '../constants/theme';
import { useLang } from '../constants/i18n';
import { AnimatedLikeButton, DoubleTapHeartOverlay } from '../constants/LikeComponents';
import { formatLikeCount, togglePostLike } from '../constants/likeSystem';
import { SaveButton, SaveCollectionSheet } from '../constants/SaveModals';
import { toggleSavePost } from '../constants/saveSystem';
import { useTabFocused } from '../constants/CustomTabBar';
import {
  getOptimizedVideoUrl, getVideoPosterUrl, resolveVideoPolicy,
  trackVideoPreloadState, videoT,
} from '../constants/videoPreloadSystem';

const INITIAL_H = Dimensions.get('window').height - 100;
const SCREEN_W = Dimensions.get('window').width;

const formatSec = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
};

const ReelVideoSurface = React.memo(function ReelVideoSurface({
  posterUri,
  shouldMountPlayer,
  player,
  filterPreset,
}: {
  posterUri: string;
  shouldMountPlayer: boolean;
  player: any;
  filterPreset: any;
}) {
  return (
    <>
      {!!posterUri && <Image source={{ uri: posterUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
      {shouldMountPlayer && (
        <VideoView player={player} style={StyleSheet.absoluteFill} surfaceType="textureView" nativeControls={false} contentFit="cover" />
      )}
      {!!filterPreset && filterPreset.opacity > 0 && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: filterPreset.tint, opacity: filterPreset.opacity }]} />
      )}
    </>
  );
});

const ReelBgAudio = React.memo(function ReelBgAudio({
  songUrl,
  songStart,
  loop,
}: {
  songUrl: string;
  songStart: number;
  loop: boolean;
}) {
  const musicPlayer = useAudioPlayer(songUrl ? { uri: songUrl } : null);

  useEffect(() => {
    if (!songUrl || !musicPlayer) return;
    try {
      musicPlayer.loop = loop;
      if (songStart > 0) {
        try { musicPlayer.seekTo(songStart); } catch {}
      }
      musicPlayer.play();
    } catch {}
    return () => {
      try { musicPlayer.pause(); } catch {}
    };
  }, [musicPlayer, songUrl, songStart, loop]);

  return null;
});

const ReelItem = React.memo(function ReelItem({
  item, reelHeight, active, isNext, focused, appActive, autoplayAllowed, preferLite, lowerQualityPreviews,
  muted, onToggleMute, tapToPlayLabel, videoFailedLabel, retryLabel, me, owner, getUsersMap, autoScroll, onToggleAutoScroll, onNextReel,
  onComment, onShare, onLikes, onRepostToast, onSaveSheet, onOpenMoreModal, onInterested,
  onHideCreator, onArchiveReel, onDeleteReel,
}: any) {
  const router = useRouter();
  const uid = auth.currentUser?.uid || '';
  const [paused, setPaused] = useState(false);
  const [manualStarted, setManualStarted] = useState(false);
  const [screenLocked, setScreenLocked] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [videoErr, setVideoErr] = useState(false);
  const [progressRatio, setProgressRatio] = useState(0);
  const [duration, setDuration] = useState<number>(Number(item.duration) || 0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);
  const [capExpanded, setCapExpanded] = useState(false);

  const [liked, setLiked] = useState(Array.isArray(item.likes) && item.likes.includes(uid));
  const [likeCount, setLikeCount] = useState(Array.isArray(item.likes) ? item.likes.length : 0);
  const [reposted, setReposted] = useState(Array.isArray(item.reposts) && item.reposts.includes(uid));
  const [repostCount, setRepostCount] = useState(Array.isArray(item.reposts) ? item.reposts.length : 0);
  const [saved, setSaved] = useState(Array.isArray(me?.savedPosts) && me.savedPosts.includes(item.id));
  const [thoughtOpen, setThoughtOpen] = useState(false);
  const [optOpen, setOptOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [captions, setCaptions] = useState(false);

  const baseSpeed = item.playbackSpeed || 1;
  const [speed, setSpeed] = useState(baseSpeed);
  const [hold2x, setHold2x] = useState(false);
  const [locked2x, setLocked2x] = useState(false);
  const [slideLockReady, setSlideLockReady] = useState(false);

  const holdTimer = useRef<any>(null);
  const holdingRef = useRef(false);
  const slideReadyRef = useRef(false);
  const locked2xRef = useRef(false);
  locked2xRef.current = locked2x;
  const stateRef = useRef({ screenLocked, paused, videoErr, active, focused });
  stateRef.current = { screenLocked, paused, videoErr, active, focused };

  const viewedRef = useRef(false);
  const likeBusyRef = useRef(false);
  const likeResumeGuardRef = useRef(0);
  const likeTimersRef = useRef<any[]>([]);
  const mountedRef = useRef(true);
  const isDraggingRef = useRef(isDragging);
  isDraggingRef.current = isDragging;
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const playbackRef = useRef({ active, focused, appActive, paused, autoplayAllowed, manualStarted, origMuted: false, muted });

  const origMuted = Boolean(item.muteOriginalAudio || item.mutedSlides?.[0]);
  playbackRef.current = { active, focused, appActive, paused, autoplayAllowed, manualStarted, origMuted, muted };
  const songUrl = item.audioTrack?.streamUrl || '';
  const songStart = Number(item.audioTrack?.startSec || 0);

  const rawMediaUri = item.mediaUrl || (Array.isArray(item.media) ? item.media[0] : '') || '';
  const mediaUri = useMemo(() => getOptimizedVideoUrl(rawMediaUri, preferLite), [rawMediaUri, preferLite]);
  const posterUri = useMemo(() => getVideoPosterUrl(item, lowerQualityPreviews), [rawMediaUri, item.coverUrl, item.thumbnailUrl, lowerQualityPreviews]);

  const shouldMountPlayer = Boolean(
    mediaUri && focused && appActive && ((active && (autoplayAllowed || manualStarted)) || (isNext && autoplayAllowed))
  );

  const shouldPlaySong = Boolean(
    songUrl && focused && appActive && active && !paused && !muted && (autoplayAllowed || manualStarted)
  );

  const player = useVideoPlayer(shouldMountPlayer ? mediaUri : '', (p) => {
    p.loop = !autoScroll;
    p.preservesPitch = true;
    p.timeUpdateEventInterval = 0.25;
    p.muted = (active && !origMuted) ? muted : true;
  });

  useEffect(() => {
    mountedRef.current = true;
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    return () => {
      mountedRef.current = false;
      likeTimersRef.current.forEach((t) => clearTimeout(t));
      likeTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    setCapExpanded(false);
  }, [item.id]);

  const edgePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => {
          const st = stateRef.current;
          return !st.screenLocked && !st.paused && !st.videoErr && st.active && st.focused;
        },
        onMoveShouldSetPanResponder: () => holdingRef.current,
        onPanResponderGrant: () => {
          holdingRef.current = false;
          slideReadyRef.current = false;
          setSlideLockReady(false);
          if (holdTimer.current) clearTimeout(holdTimer.current);
          holdTimer.current = setTimeout(() => {
            holdingRef.current = true;
            setHold2x(true);
          }, 180);
        },
        onPanResponderMove: (_, g) => {
          if (!holdingRef.current) return;
          if (g.dy < -40) {
            slideReadyRef.current = false;
            setSlideLockReady(false);
            setHold2x(false);
            if (locked2xRef.current) setLocked2x(false);
            holdingRef.current = false;
            return;
          }
          const ready = g.dy > 40;
          if (ready !== slideReadyRef.current) {
            slideReadyRef.current = ready;
            setSlideLockReady(ready);
          }
        },
        onPanResponderRelease: () => {
          if (holdTimer.current) clearTimeout(holdTimer.current);
          if (holdingRef.current) {
            if (slideReadyRef.current) {
              setLocked2x(!locked2xRef.current);
            }
            holdingRef.current = false;
            slideReadyRef.current = false;
            setSlideLockReady(false);
            setHold2x(false);
          }
        },
        onPanResponderTerminate: () => {
          if (holdTimer.current) clearTimeout(holdTimer.current);
          holdingRef.current = false;
          slideReadyRef.current = false;
          setSlideLockReady(false);
          setHold2x(false);
        },
      }),
    []
  );

  const seekResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => durationRef.current >= 30,
        onMoveShouldSetPanResponder: () => durationRef.current >= 30,
        onPanResponderGrant: (_, g) => {
          setIsDragging(true);
          const ratio = Math.min(1, Math.max(0, (g.x0 - 14) / (SCREEN_W - 28)));
          setDragRatio(ratio);
        },
        onPanResponderMove: (_, g) => {
          const ratio = Math.min(1, Math.max(0, (g.moveX - 14) / (SCREEN_W - 28)));
          setDragRatio(ratio);
        },
        onPanResponderRelease: (_, g) => {
          const xPos = g.moveX > 0 ? g.moveX : g.x0;
          const ratio = Math.min(1, Math.max(0, (xPos - 14) / (SCREEN_W - 28)));
          setProgressRatio(ratio);
          setIsDragging(false);
          if (player && durationRef.current > 0) {
            try { player.currentTime = ratio * durationRef.current; } catch {}
          }
        },
        onPanResponderTerminate: () => setIsDragging(false),
      }),
    [player]
  );

  useEffect(() => {
    if (!active) setManualStarted(false);
  }, [active]);

  useEffect(() => {
    if (!likeBusyRef.current) {
      setLiked(Array.isArray(item.likes) && item.likes.includes(uid));
      setLikeCount(Array.isArray(item.likes) ? item.likes.length : 0);
    }
    setReposted(Array.isArray(item.reposts) && item.reposts.includes(uid));
    setRepostCount(Array.isArray(item.reposts) ? item.reposts.length : 0);
  }, [item.likes, item.reposts, uid]);

  useEffect(() => {
    setSaved(Array.isArray(me?.savedPosts) && me.savedPosts.includes(item.id));
  }, [me?.savedPosts, item.id]);

  const keepVideoPlayingIfNeeded = useCallback(() => {
    if (!mountedRef.current) return;
    const pb = playbackRef.current;
    if (shouldMountPlayer && player && pb.focused && pb.appActive && pb.active && !pb.paused && (pb.autoplayAllowed || pb.manualStarted)) {
      try {
        player.muted = pb.origMuted ? true : pb.muted;
        if (!player.playing) player.play();
      } catch {}
    }
  }, [shouldMountPlayer, player]);

  const scheduleKeepPlaying = useCallback(() => {
    keepVideoPlayingIfNeeded();
    requestAnimationFrame(() => keepVideoPlayingIfNeeded());
    const t1 = setTimeout(() => {
      if (Date.now() <= likeResumeGuardRef.current) keepVideoPlayingIfNeeded();
    }, 60);
    const t2 = setTimeout(() => {
      if (Date.now() <= likeResumeGuardRef.current) keepVideoPlayingIfNeeded();
    }, 220);
    likeTimersRef.current.push(t1, t2);
  }, [keepVideoPlayingIfNeeded]);

  useEffect(() => {
    if (!shouldMountPlayer || typeof player?.addListener !== 'function') return;
    const s1 = player.addListener('statusChange', ({ status }) => {
      setBuffering(status === 'loading');
      setVideoErr(status === 'error');
      if (status === 'readyToPlay') {
        if (player.duration && player.duration > 0) setDuration(player.duration);
        const pb = playbackRef.current;
        if (pb.focused && pb.appActive && pb.active && !pb.paused && (pb.autoplayAllowed || pb.manualStarted)) {
          try {
            player.muted = pb.origMuted ? true : pb.muted;
            player.play();
          } catch {}
        }
        trackVideoPreloadState(rawMediaUri, pb.active ? 'playing' : 'ready');
      } else if (status === 'error') {
        trackVideoPreloadState(rawMediaUri, 'failed');
        setHold2x(false);
        setLocked2x(false);
        setSpeed(baseSpeed);
      }
    });
    const s2 = player.addListener('timeUpdate', ({ currentTime }) => {
      const dur = (player.duration && player.duration > 0 ? player.duration : Number(item.duration)) || 1;
      if (dur > 1 && dur !== durationRef.current) setDuration(dur);
      if (!isDraggingRef.current) setProgressRatio(Math.min(1, Math.max(0, currentTime / dur)));
      if (!viewedRef.current && currentTime >= 2 && active && focused && appActive && typeof recordDeduplicatedReelView === 'function') {
        viewedRef.current = true;
        recordDeduplicatedReelView(item.id, uid, item.uid);
      }
    });
    const s3 = player.addListener('playingChange', ({ isPlaying }) => {
      if (!isPlaying && Date.now() < likeResumeGuardRef.current) {
        keepVideoPlayingIfNeeded();
      }
    });
    return () => { s1?.remove?.(); s2?.remove?.(); s3?.remove?.(); };
  }, [player, shouldMountPlayer, active, focused, appActive, item.id, item.uid, item.duration, uid, baseSpeed, rawMediaUri, keepVideoPlayingIfNeeded]);

  useEffect(() => {
    if (!active || !focused || !appActive || paused) {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      holdingRef.current = false;
      slideReadyRef.current = false;
      setSlideLockReady(false);
      setHold2x(false);
      setLocked2x(false);
      setSpeed(baseSpeed);
      if (!active) setScreenLocked(false);
    }
  }, [active, focused, appActive, paused, baseSpeed]);

  useEffect(() => { if (shouldMountPlayer && player) player.loop = !autoScroll; }, [shouldMountPlayer, autoScroll, player]);
  useEffect(() => { if (shouldMountPlayer && player) player.playbackRate = (hold2x || locked2x) ? 2 : speed; }, [shouldMountPlayer, speed, hold2x, locked2x, player]);
  useEffect(() => { if (shouldMountPlayer && player) player.muted = (active && !origMuted) ? muted : true; }, [shouldMountPlayer, active, origMuted, muted, player]);
  useEffect(() => {
    if (!shouldMountPlayer || !autoScroll || !active || !focused || typeof player?.addListener !== 'function') return;
    const sub = player.addListener('playToEnd', () => onNextReel?.(item.id));
    return () => sub?.remove?.();
  }, [shouldMountPlayer, autoScroll, active, focused, player, item.id]);

  useEffect(() => {
    if (!shouldMountPlayer || !player) return;
    if (focused && appActive && active && !paused && (autoplayAllowed || manualStarted)) {
      trackVideoPreloadState(rawMediaUri, 'playing');
      player.muted = origMuted ? true : muted;
      player.play();
    } else {
      if (isNext && autoplayAllowed) trackVideoPreloadState(rawMediaUri, 'preloading');
      else trackVideoPreloadState(rawMediaUri, 'paused');
      player.muted = true;
      player.pause();
    }
  }, [shouldMountPlayer, focused, appActive, active, isNext, paused, origMuted, muted, autoplayAllowed, manualStarted, player, rawMediaUri]);

  const isOwner = !!uid && item.uid === uid;
  const following = Array.isArray(me?.following) && me.following.includes(item.uid);
  const isInterested = Array.isArray(me?.interestedPosts) && me.interestedPosts.includes(item.id);
  const myThought = item.repostThoughts?.[uid] || '';
  const myAv = me?.photoUrl || me?.avatar || '';
  const ownerAv = owner?.photoUrl || owner?.avatar || item.avatar || '';
  const audioMeta = typeof getAudioMeta === 'function' ? getAudioMeta(item, owner) : { title: 'Original Audio', artist: owner?.username || 'creator' };
  const filterPreset = Array.isArray(REEL_FILTERS) ? REEL_FILTERS.find((f) => f.name === item.filter) : undefined;
onPanResponderTerminate: () => setIsDragging(false),
      }),
    [player]
  );

  useEffect(() => {
    if (!active) setManualStarted(false);
  }, [active]);

  useEffect(() => {
    if (!likeBusyRef.current) {
      setLiked(Array.isArray(item.likes) && item.likes.includes(uid));
      setLikeCount(Array.isArray(item.likes) ? item.likes.length : 0);
    }
    setReposted(Array.isArray(item.reposts) && item.reposts.includes(uid));
    setRepostCount(Array.isArray(item.reposts) ? item.reposts.length : 0);
  }, [item.likes, item.reposts, uid]);

  useEffect(() => {
    setSaved(Array.isArray(me?.savedPosts) && me.savedPosts.includes(item.id));
  }, [me?.savedPosts, item.id]);

  const keepVideoPlayingIfNeeded = useCallback(() => {
    if (!mountedRef.current) return;
    const pb = playbackRef.current;
    if (shouldMountPlayer && player && pb.focused && pb.appActive && pb.active && !pb.paused && (pb.autoplayAllowed || pb.manualStarted)) {
      try {
        player.muted = pb.origMuted ? true : pb.muted;
        if (!player.playing) player.play();
      } catch {}
    }
  }, [shouldMountPlayer, player]);

  const scheduleKeepPlaying = useCallback(() => {
    keepVideoPlayingIfNeeded();
    requestAnimationFrame(() => keepVideoPlayingIfNeeded());
    const t1 = setTimeout(() => {
      if (Date.now() <= likeResumeGuardRef.current) keepVideoPlayingIfNeeded();
    }, 60);
    const t2 = setTimeout(() => {
      if (Date.now() <= likeResumeGuardRef.current) keepVideoPlayingIfNeeded();
    }, 220);
    likeTimersRef.current.push(t1, t2);
  }, [keepVideoPlayingIfNeeded]);

  useEffect(() => {
    if (!shouldMountPlayer || typeof player?.addListener !== 'function') return;
    const s1 = player.addListener('statusChange', ({ status }) => {
      setBuffering(status === 'loading');
      setVideoErr(status === 'error');
      if (status === 'readyToPlay') {
        if (player.duration && player.duration > 0) setDuration(player.duration);
        const pb = playbackRef.current;
        if (pb.focused && pb.appActive && pb.active && !pb.paused && (pb.autoplayAllowed || pb.manualStarted)) {
          try {
            player.muted = pb.origMuted ? true : pb.muted;
            player.play();
          } catch {}
        }
        trackVideoPreloadState(rawMediaUri, pb.active ? 'playing' : 'ready');
      } else if (status === 'error') {
        trackVideoPreloadState(rawMediaUri, 'failed');
        setHold2x(false);
        setLocked2x(false);
        setSpeed(baseSpeed);
      }
    });
    const s2 = player.addListener('timeUpdate', ({ currentTime }) => {
      const dur = (player.duration && player.duration > 0 ? player.duration : Number(item.duration)) || 1;
      if (dur > 1 && dur !== durationRef.current) setDuration(dur);
      if (!isDraggingRef.current) setProgressRatio(Math.min(1, Math.max(0, currentTime / dur)));
      if (!viewedRef.current && currentTime >= 2 && active && focused && appActive && typeof recordDeduplicatedReelView === 'function') {
        viewedRef.current = true;
        recordDeduplicatedReelView(item.id, uid, item.uid);
      }
    });
    const s3 = player.addListener('playingChange', ({ isPlaying }) => {
      if (!isPlaying && Date.now() < likeResumeGuardRef.current) {
        keepVideoPlayingIfNeeded();
      }
    });
    return () => { s1?.remove?.(); s2?.remove?.(); s3?.remove?.(); };
  }, [player, shouldMountPlayer, active, focused, appActive, item.id, item.uid, item.duration, uid, baseSpeed, rawMediaUri, keepVideoPlayingIfNeeded]);

  useEffect(() => {
    if (!active || !focused || !appActive || paused) {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      holdingRef.current = false;
      slideReadyRef.current = false;
      setSlideLockReady(false);
      setHold2x(false);
      setLocked2x(false);
      setSpeed(baseSpeed);
      if (!active) setScreenLocked(false);
    }
  }, [active, focused, appActive, paused, baseSpeed]);

  useEffect(() => { if (shouldMountPlayer && player) player.loop = !autoScroll; }, [shouldMountPlayer, autoScroll, player]);
  useEffect(() => { if (shouldMountPlayer && player) player.playbackRate = (hold2x || locked2x) ? 2 : speed; }, [shouldMountPlayer, speed, hold2x, locked2x, player]);
  useEffect(() => { if (shouldMountPlayer && player) player.muted = (active && !origMuted) ? muted : true; }, [shouldMountPlayer, active, origMuted, muted, player]);
  useEffect(() => {
    if (!shouldMountPlayer || !autoScroll || !active || !focused || typeof player?.addListener !== 'function') return;
    const sub = player.addListener('playToEnd', () => onNextReel?.(item.id));
    return () => sub?.remove?.();
  }, [shouldMountPlayer, autoScroll, active, focused, player, item.id]);

  useEffect(() => {
    if (!shouldMountPlayer || !player) return;
    if (focused && appActive && active && !paused && (autoplayAllowed || manualStarted)) {
      trackVideoPreloadState(rawMediaUri, 'playing');
      player.muted = origMuted ? true : muted;
      player.play();
    } else {
      if (isNext && autoplayAllowed) trackVideoPreloadState(rawMediaUri, 'preloading');
      else trackVideoPreloadState(rawMediaUri, 'paused');
      player.muted = true;
      player.pause();
    }
  }, [shouldMountPlayer, focused, appActive, active, isNext, paused, origMuted, muted, autoplayAllowed, manualStarted, player, rawMediaUri]);

  const isOwner = !!uid && item.uid === uid;
  const following = Array.isArray(me?.following) && me.following.includes(item.uid);
  const isInterested = Array.isArray(me?.interestedPosts) && me.interestedPosts.includes(item.id);
  const myThought = item.repostThoughts?.[uid] || '';
  const myAv = me?.photoUrl || me?.avatar || '';
  const ownerAv = owner?.photoUrl || owner?.avatar || item.avatar || '';
  const audioMeta = typeof getAudioMeta === 'function' ? getAudioMeta(item, owner) : { title: 'Original Audio', artist: owner?.username || 'creator' };
  const filterPreset = Array.isArray(REEL_FILTERS) ? REEL_FILTERS.find((f) => f.name === item.filter) : undefined;

  const triggerLike = async (forceLike = false) => {
    if (screenLocked || likeBusyRef.current) return;
    const prevCount = likeCount;
    likeBusyRef.current = true;
    likeResumeGuardRef.current = Date.now() + 800;
    scheduleKeepPlaying();
    try {
      await togglePostLike({
        post: item,
        myUid: uid,
        me,
        targetUser: owner,
        forceLike,
        onOptimistic: (nextLiked) => {
          setLiked(nextLiked);
          setLikeCount(Math.max(0, prevCount + (nextLiked ? 1 : -1)));
          scheduleKeepPlaying();
        },
        onRollback: (wasLiked) => {
          setLiked(wasLiked);
          setLikeCount(prevCount);
          scheduleKeepPlaying();
        },
      });
    } finally {
      likeBusyRef.current = false;
      likeResumeGuardRef.current = Date.now() + 450;
      scheduleKeepPlaying();
    }
  };
  const toggleRepost = async () => {
    if (!uid || screenLocked) return;
    if (item.allowRepost === false && !isOwner) return Alert.alert('Disabled', 'Reposting is turned off for this Reel.');
    const next = !reposted; setReposted(next); setRepostCount((c) => Math.max(0, c + (next ? 1 : -1)));
    try {
      if (next) { await updateDoc(doc(db, 'posts', item.id), { reposts: arrayUnion(uid) }); onRepostToast(item.id); }
      else await updateDoc(doc(db, 'posts', item.id), { reposts: arrayRemove(uid), [`repostThoughts.${uid}`]: deleteField() });
    } catch { setReposted(!next); setRepostCount((c) => Math.max(0, c + (next ? -1 : 1))); }
  };

  const saveThought = async (txt: string) => { setThoughtOpen(false); if (uid) await updateDoc(doc(db, 'posts', item.id), { [`repostThoughts.${uid}`]: txt || deleteField() }).catch(() => {}); };
  const deleteRepost = async () => { setThoughtOpen(false); if (!uid) return; setReposted(false); setRepostCount((c) => Math.max(0, c - 1)); await updateDoc(doc(db, 'posts', item.id), { reposts: arrayRemove(uid), [`repostThoughts.${uid}`]: deleteField() }).catch(() => {}); };
  const toggleSave = () => !screenLocked && toggleSavePost({ postId: item.id, myUid: uid, me, onOptimistic: setSaved, onRollback: setSaved });
  const toggleFollow = async () => {
    if (!uid || uid === item.uid || screenLocked) return;
    await updateDoc(doc(db, 'users', uid), { following: following ? arrayRemove(item.uid) : arrayUnion(item.uid) }).catch(() => {});
    await updateDoc(doc(db, 'users', item.uid), { followers: following ? arrayRemove(uid) : arrayUnion(uid) }).catch(() => {});
  };

  const openMentionProfile = async (rawUsername: string) => {
    if (screenLocked) return;
    const uname = rawUsername.trim().toLowerCase();
    if (!uname) return;
    try {
      const usersMap = getUsersMap?.() || {};
      const cached = Object.values(usersMap).find(
        (u: any) => String(u?.username || '').toLowerCase() === uname
      ) as any;
      if (cached?.id) {
        if (['deleted', 'suspended', 'deactivated', 'banned'].includes(cached.status)) {
          Alert.alert('Unavailable', 'This account is no longer available.');
        } else {
          router.push(`/user/${cached.id}` as any);
        }
        return;
      }
      const snap = await getDocs(query(collection(db, 'users'), where('username', '==', uname), limit(1)));
      if (!snap.empty) {
        const d = snap.docs[0].data() || {};
        if (['deleted', 'suspended', 'deactivated', 'banned'].includes(d.status)) {
          Alert.alert('Unavailable', 'This account is no longer available.');
        } else {
          router.push(`/user/${snap.docs[0].id}` as any);
        }
        return;
      }
      Alert.alert('User Not Found', `@${uname} does not exist.`);
    } catch {
      Alert.alert('Error', 'Could not open profile.');
    }
  };

  const renderCaption = (txt: any) => {
    const str = typeof txt === 'string' ? txt : String(txt || '');
    const isLong = str.length > 75 || str.includes('\n');
    return (
      <View style={{ marginTop: 6 }}>
        <Text style={[s.capTxt, { marginTop: 0 }]} numberOfLines={capExpanded ? undefined : 2}>
          {str.split(/([@#][a-zA-Z0-9._]+)/g).map((part, idx) =>
            part.startsWith('#') ? (
              <Text key={idx} style={{ color: BRAND, fontWeight: '700' }} onPress={() => !screenLocked && router.navigate({ pathname: '/explore', params: { q: part } } as any)}>{part}</Text>
            ) : part.startsWith('@') ? (
              <Text key={idx} style={{ color: '#93C5FD', fontWeight: '700' }} onPress={() => openMentionProfile(part.slice(1))}>{part}</Text>
            ) : (
              <Text key={idx}>{part}</Text>
            )
          )}
        </Text>
        {isLong && (
          <TouchableOpacity onPress={() => setCapExpanded((v) => !v)} hitSlop={6} style={{ alignSelf: 'flex-start', marginTop: 2 }}>
            <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 12, fontWeight: '700' }}>
              {capExpanded ? 'less' : '... more'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const shownRatio = isDragging ? dragRatio : progressRatio;
  const showTimeline = duration >= 30;
  const is2xActive = hold2x || locked2x;

  return (
    <View style={[s.reel, { height: reelHeight }]}>
      <ReelVideoSurface
        posterUri={posterUri}
        shouldMountPlayer={shouldMountPlayer}
        player={player}
        filterPreset={filterPreset}
      />

      {shouldPlaySong && (
        <ReelBgAudio songUrl={songUrl} songStart={songStart} loop={!autoScroll} />
      )}
            <DoubleTapHeartOverlay
        onDoubleTap={() => {
          if (screenLocked) return;
          if (!autoplayAllowed && !manualStarted) {
            setManualStarted(true);
            setPaused(false);
            return;
          }
          triggerLike(true);
        }}
        onSingleTap={() => {
          if (screenLocked) return;
          if (Date.now() < likeResumeGuardRef.current) return;
          if (!autoplayAllowed && !manualStarted) {
            setManualStarted(true);
            setPaused(false);
            return;
          }
          setPaused((p) => !p);
        }}
        style={[StyleSheet.absoluteFill, { zIndex: 1 }]}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="none" />
      </DoubleTapHeartOverlay>

      {!screenLocked && (
        <>
          <View {...edgePanResponder.panHandlers} style={[s.edgeZone, { left: 0 }]} />
          <View {...edgePanResponder.panHandlers} style={[s.edgeZone, { right: 0, bottom: 260 }]} />
        </>
      )}

      {!autoplayAllowed && !manualStarted && active && !videoErr && (
        <TouchableOpacity onPress={() => { setManualStarted(true); setPaused(false); }} style={[s.centerIcon, s.dataSaverPill]} activeOpacity={0.85}>
          <Ionicons name="play" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{tapToPlayLabel}</Text>
        </TouchableOpacity>
      )}

      {buffering && !videoErr && active && <ActivityIndicator size="large" color={BRAND} style={s.centerIcon} />}
      {videoErr && (
        <View style={[s.centerIcon, { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.75)', padding: 16, borderRadius: 14 }]}>
          <Ionicons name="alert-circle-outline" size={34} color="#EF4444" />
          <Text style={{ color: '#fff', fontWeight: '700', marginTop: 6 }}>{videoFailedLabel}</Text>
          <TouchableOpacity onPress={() => { setVideoErr(false); setBuffering(true); setManualStarted(true); try { player.replace(mediaUri); } catch {} }} style={{ marginTop: 8, backgroundColor: BRAND, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8 }}>
            <Text style={{ color: '#111', fontWeight: '800' }}>{retryLabel}</Text>
          </TouchableOpacity>
        </View>
      )}
      {paused && !videoErr && (autoplayAllowed || manualStarted) && <Ionicons name="play" size={56} color="rgba(255,255,255,0.85)" style={s.centerIcon} pointerEvents="none" />}

      {is2xActive && (
        <View style={s.hintPill} pointerEvents="none">
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12.5 }}>
            {locked2x ? 'Locked at 2x speed' : '2x Speed'}
          </Text>
        </View>
      )}

      {(hold2x || locked2x) && (
        <View style={s.slideHintPill} pointerEvents="none">
          <Ionicons name={slideLockReady ? 'lock-open-outline' : 'arrow-down'} size={13} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
            {hold2x
              ? slideLockReady
                ? (locked2x ? 'Release for normal speed' : 'Release to lock 2x speed')
                : (locked2x ? 'Slide down for normal speed' : 'Slide down to lock 2x speed')
              : 'Slide down for normal speed'}
          </Text>
        </View>
      )}

      {captions && (!!item.captionsList?.[0]?.text || !!item.caption) && (
        <View style={s.ccBox}><Text style={{ color: '#fff', fontSize: 13 }}>{item.captionsList?.[0]?.text || item.caption}</Text></View>
      )}

      <TouchableOpacity onPress={() => setScreenLocked((l) => !l)} style={[s.lockBtn, screenLocked && { backgroundColor: BRAND }]}>
        <Ionicons name={screenLocked ? 'lock-closed' : 'lock-open-outline'} size={17} color={screenLocked ? '#111' : '#fff'} />
        {screenLocked && <Text style={{ color: '#111', fontWeight: '800', fontSize: 11 }}>Unlock</Text>}
      </TouchableOpacity>

      {!fullscreen && !screenLocked && (
        <>
          <TouchableOpacity onPress={onToggleMute} style={s.muteBtn}>
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={18} color="#fff" />
          </TouchableOpacity>

          <View style={[s.bottomInfo, { paddingBottom: showTimeline ? 34 : 12 }]} pointerEvents="box-none">
            {reposted && (
              <TouchableOpacity onPress={() => setThoughtOpen(true)} style={s.thoughtTrigger}>
                <View style={s.thoughtPill}><Text style={{ color: '#111', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{myThought || 'Tag a friend...'}</Text></View>
                {myAv ? <Image source={{ uri: myAv }} style={s.thoughtMiniAv} /> : <View style={[s.thoughtMiniAv, { backgroundColor: BRAND }]} />}
              </TouchableOpacity>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity onPress={() => router.push(`/user/${item.uid}` as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {ownerAv ? <Image source={{ uri: ownerAv }} style={s.userAv} /> : <View style={[s.userAv, { backgroundColor: BRAND }]} />}
                <Text style={s.userTxt}>@{owner?.username || item.username}</Text>
                {(owner?.isVerified || owner?.verified) && <Ionicons name="checkmark-circle" size={14} color="#3B82F6" />}
              </TouchableOpacity>
              {item.uid !== uid && <TouchableOpacity onPress={toggleFollow} style={s.followPill}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{following ? 'Following' : 'Follow'}</Text></TouchableOpacity>}
            </View>
            {!!item.caption && renderCaption(item.caption)}
            <TouchableOpacity onPress={() => onOpenMoreModal('audio', item)} style={s.audioPill}>
              <Ionicons name="musical-notes" size={13} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{audioMeta.title} • {audioMeta.artist}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => onComment(item)} activeOpacity={0.8} style={s.addCommentBar}>
              <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13 }}>{item.commentsDisabled ? 'Comments disabled' : 'Add comment...'}</Text>
            </TouchableOpacity>
          </View>

          <View style={[s.rightCol, { bottom: showTimeline ? 36 : 14 }]}>
            <View style={s.actBtn}>
              <AnimatedLikeButton liked={liked} onPress={() => triggerLike(false)} size={30} inactiveColor="#fff" />
              <TouchableOpacity onPress={() => onLikes(item)} hitSlop={8}>
                <Text style={s.actTxt}>{item.hideLikeCount && !isOwner ? 'Likes' : (typeof formatLikeCount === 'function' ? formatLikeCount(likeCount) : String(likeCount))}</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={() => onComment(item)} style={s.actBtn} hitSlop={8}><Ionicons name="chatbubble-outline" size={28} color="#fff" /><Text style={s.actTxt}>{item.commentsCount || 0}</Text></TouchableOpacity>
            <TouchableOpacity onPress={toggleRepost} style={s.actBtn} hitSlop={8}><Ionicons name="repeat" size={29} color={reposted ? BRAND : '#fff'} /><Text style={s.actTxt}>{repostCount}</Text></TouchableOpacity>
            <View style={s.actBtn}><SaveButton saved={saved} size={27} color="#fff" onPress={toggleSave} onLongPress={() => onSaveSheet(item)} /></View>
            <TouchableOpacity onPress={() => onShare(item)} style={s.actBtn} hitSlop={8}><Ionicons name="paper-plane-outline" size={26} color="#fff" /></TouchableOpacity>
            <TouchableOpacity onPress={() => setOptOpen(true)} style={s.actBtn} hitSlop={10}><Ionicons name="ellipsis-vertical" size={23} color="#fff" /></TouchableOpacity>
          </View>

          {showTimeline && (
            <View style={s.scrubWrap} {...seekResponder.panHandlers}>
              {isDragging && (
                <View style={s.dragTimePill}>
                  <Text style={s.dragTimeTxt}>{formatSec(shownRatio * duration)} / {formatSec(duration)}</Text>
                </View>
              )}
              <View style={[s.progTrack, isDragging && { height: 5, backgroundColor: 'rgba(255,255,255,0.4)' }]}>
                <View style={[s.progFill, { width: `${Math.round(shownRatio * 100)}%` }, isDragging && { height: 5, backgroundColor: '#FFFFFF' }]} />
                {isDragging && <View style={[s.scrubThumb, { left: `${Math.round(shownRatio * 100)}%` }]} />}
              </View>
            </View>
          )}
        </>
      )}

      <RepostThoughtModal visible={thoughtOpen} avatar={myAv} initialText={myThought} onSave={saveThought} onDelete={deleteRepost} onClose={() => setThoughtOpen(false)} />
      <ReelOptionsSheet
        visible={optOpen}
        onClose={() => setOptOpen(false)}
        isOwner={isOwner}
        isArchived={Boolean(item.isArchived)}
        fullscreen={fullscreen}
        onToggleFullscreen={() => setFullscreen((f) => !f)}
        paused={paused}
        onTogglePause={() => setPaused((p) => !p)}
        muted={muted}
        onToggleMute={onToggleMute}
        speed={speed}
        onChangeSpeed={(sp: number) => { setLocked2x(false); setSpeed(sp); }}
        autoScroll={autoScroll}
        onToggleAutoScroll={onToggleAutoScroll}
        captions={captions}
        onToggleCaptions={() => setCaptions((c) => !c)}
        isInterested={isInterested}
        onOpenAbout={() => onOpenMoreModal('about', item)}
        onOpenAskAI={() => onOpenMoreModal('ai', item)}
        onOpenAudio={() => onOpenMoreModal('audio', item)}
        onOpenRemix={() => onOpenMoreModal('remix', item)}
        onCopyLink={() => Share.share({ message: `flevora://reels?startId=${item.id}` })}
        onOpenWhy={() => onOpenMoreModal('why', item)}
        onInterested={() => onInterested(item)}
        onNotInterested={() => onOpenMoreModal('notInterested', item)}
        onHideCreator={() => onHideCreator(item.uid)}
        onEditReel={() => onOpenMoreModal('edit', item)}
        onInsights={() => onOpenMoreModal('insights', item)}
        onArchive={() => onArchiveReel(item)}
        onDelete={() => onDeleteReel(item)}
        onReport={() => onOpenMoreModal('report', item)}
      />
    </View>
  );
}, (prev, next) => {
  return (
    prev.reelHeight === next.reelHeight &&
    prev.active === next.active &&
    prev.isNext === next.isNext &&
    prev.focused === next.focused &&
    prev.appActive === next.appActive &&
    prev.autoplayAllowed === next.autoplayAllowed &&
    prev.preferLite === next.preferLite &&
    prev.lowerQualityPreviews === next.lowerQualityPreviews &&
    prev.muted === next.muted &&
    prev.autoScroll === next.autoScroll &&
    prev.item.id === next.item.id &&
    prev.item.caption === next.item.caption &&
    prev.item.commentsCount === next.item.commentsCount &&
    prev.item.isArchived === next.item.isArchived &&
    prev.item.likes?.length === next.item.likes?.length &&
    prev.item.reposts?.length === next.item.reposts?.length &&
    prev.owner?.username === next.owner?.username &&
    prev.owner?.avatar === next.owner?.avatar &&
    prev.owner?.photoUrl === next.owner?.photoUrl &&
    prev.me?.following?.length === next.me?.following?.length &&
    prev.me?.savedPosts?.length === next.me?.savedPosts?.length
  );
});

export default function ReelsScreen() {
  const { startId } = useLocalSearchParams<{ startId?: string }>();
  const insets = useSafeAreaInsets();
  const { lang } = useLang();
  const VL = videoT(lang);
  const uid = auth.currentUser?.uid || '';
  const listRef = useRef<FlatList>(null);
  const tabFocused = useTabFocused(1);
  const [focused, setFocused] = useState(true);
  const effectiveFocused = tabFocused !== null ? tabFocused : focused;
  const [appActive, setAppActive] = useState(true);
  const [reelsMuted, setReelsMuted] = useState(false);
  const [autoScroll, setAutoScroll] = useState(false);
  const [feedTab, setFeedTab] = useState<'forYou' | 'following'>('forYou');
  const [reels, setReels] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [usersMap, setUsersMap] = useState<Record<string, any>>({});
  const usersMapRef = useRef<Record<string, any>>({});
  usersMapRef.current = usersMap;
  const [activeId, setActiveId] = useState('');
  const [containerH, setContainerH] = useState(INITIAL_H);
  const [commentPost, setCommentPost] = useState<any>(null);
  const [shareReel, setShareReel] = useState<any>(null);
  const [likesPost, setLikesPost] = useState<any>(null);
  const [saveTarget, setSaveTarget] = useState<any>(null);
  const [moreModal, setMoreModal] = useState<{ type: string; reel: any } | null>(null);
  const [toastReelId, setToastReelId] = useState<string | null>(null);
  const timerRef = useRef<any>(null);
  const stableOrderRef = useRef<string[]>([]);

  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setAppActive(st === 'active'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    stableOrderRef.current = [];
  }, [feedTab, startId]);

  useEffect(() => {
    if (startId) {
      setActiveId(startId);
      setTimeout(() => {
        try { listRef.current?.scrollToIndex({ index: 0, animated: false }); } catch {}
      }, 60);
    }
  }, [startId]);

  useEffect(() => {
    const q = query(collection(db, 'posts'), where('mediaType', '==', 'video'), orderBy('createdAt', 'desc'));
    const u1 = onSnapshot(q, (snap) => {
      let list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (startId) { const idx = list.findIndex((r) => r.id === startId); if (idx > 0) list = [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)]; }
      setReels(list);
      if (list[0] && !activeId) setActiveId(startId || list[0].id);
    }, () => {});
    const u2 = onSnapshot(collection(db, 'users'), (snap) => {
      const m: Record<string, any> = {}; snap.docs.forEach((d) => { m[d.id] = { id: d.id, ...d.data() }; });
      setUsersMap(m); if (uid && m[uid]) setMe(m[uid]);
    }, () => {});
    return () => { u1(); u2(); };
  }, [uid, startId]);

  const hiddenIds = new Set(Array.isArray(me?.notInterestedPosts) ? me.notInterestedPosts : []);
  const shownReels = useMemo(() => {
    const filtered = reels.filter((r) => {
      if (hiddenIds.has(r.id)) return false;
      if (typeof canViewReelExtended === 'function' && !canViewReelExtended(r, usersMap[r.uid], me, uid)) return false;
      if (feedTab === 'following') return Array.isArray(me?.following) && me.following.includes(r.uid);
      return true;
    });
    if (feedTab === 'forYou' && !startId && typeof rankReelsForYou === 'function') {
      if (stableOrderRef.current.length === 0 && filtered.length > 0) {
        const ranked = rankReelsForYou(filtered, me);
        stableOrderRef.current = ranked.map((r) => r.id);
        return ranked;
      }
      const byId = new Map(filtered.map((r) => [r.id, r]));
      const ordered: any[] = [];
      stableOrderRef.current.forEach((id) => {
        const found = byId.get(id);
        if (found) { ordered.push(found); byId.delete(id); }
      });
      byId.forEach((r) => {
        ordered.push(r);
        stableOrderRef.current.push(r.id);
      });
      return ordered;
    }
    return filtered;
  }, [reels, usersMap, me, uid, feedTab, startId]);

  const shownReelsRef = useRef(shownReels);
  shownReelsRef.current = shownReels;

  const policy = resolveVideoPolicy(me, false);
  const activeIdx = shownReels.findIndex((r) => r.id === activeId);
  const nextReelId = policy.preloadWindow > 0 && activeIdx >= 0 && activeIdx + 1 < shownReels.length
    ? shownReels[activeIdx + 1].id
    : '';

  const getUsersMap = useCallback(() => usersMapRef.current, []);
  const onToggleMute = useCallback(() => setReelsMuted((m) => !m), []);
  const onToggleAutoScroll = useCallback(() => setAutoScroll((v) => !v), []);
  const goNext = useCallback((curId: string) => {
    const list = shownReelsRef.current;
    const idx = list.findIndex((r) => r.id === curId);
    if (idx >= 0 && idx + 1 < list.length) listRef.current?.scrollToIndex({ index: idx + 1, animated: true });
  }, []);
  const showRepostToast = useCallback((rid: string) => {
    setToastReelId(rid);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setToastReelId(null), 4000);
  }, []);
  const undoRepost = async () => { if (!uid || !toastReelId) return; const r = toastReelId; setToastReelId(null); await updateDoc(doc(db, 'posts', r), { reposts: arrayRemove(uid), [`repostThoughts.${uid}`]: deleteField() }).catch(() => {}); };
  const onView = useRef(({ viewableItems }: any) => { if (viewableItems[0]?.item?.id) setActiveId(viewableItems[0].item.id); }).current;

  const openCommentSafe = useCallback((reel: any) => {
    setCommentPost((prev: any) => (prev?.id === reel.id ? prev : reel));
  }, []);
  const onOpenMoreModal = useCallback((type: string, reel: any) => setMoreModal({ type, reel }), []);

  const handleInterested = useCallback(async (reel: any) => {
    try {
      const res = await saveReelInterest({ reel, myUid: uid, me, interested: true });
      Alert.alert('Preference Saved', res.alreadyMarked ? 'Already marked as Interested.' : 'We will show more Reels like this.');
    } catch (e: any) { Alert.alert('Error', e?.message || 'Could not save preference.'); }
  }, [uid, me]);

  const handleNotInterested = async (reason: string) => {
    if (!moreModal?.reel) return;
    try {
      await saveReelInterest({ reel: moreModal.reel, myUid: uid, me, interested: false, reason });
      goNext(moreModal.reel.id);
      Alert.alert('Feedback Recorded', 'We will show fewer Reels like this.');
    } catch (e: any) { Alert.alert('Error', e?.message || 'Could not record feedback.'); }
  };

  const handleHideCreator = useCallback(async (targetUid: string) => {
    if (!uid || !targetUid || targetUid === uid) return;
    await updateDoc(doc(db, 'users', uid), { hiddenCreators: arrayUnion(targetUid) }).catch(() => {});
    Alert.alert('Creator Hidden', 'You can unhide creators anytime in Settings & Privacy → Hidden Creators.');
  }, [uid]);

  const handleArchiveReel = useCallback(async (reel: any) => {
    await updateDoc(doc(db, 'posts', reel.id), { isArchived: !reel.isArchived, updatedAt: serverTimestamp() }).catch(() => {});
    Alert.alert(reel.isArchived ? 'Restored' : 'Archived', reel.isArchived ? 'Reel restored to feed.' : 'Reel moved to your private Archive.');
  }, []);

  const handleDeleteReel = useCallback((reel: any) => {
    Alert.alert('Delete Reel?', 'This permanently removes the Reel from Flevora.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteDoc(doc(db, 'posts', reel.id)).catch(() => Alert.alert('Error', 'Could not delete Reel.')) },
    ]);
  }, []);

  const bottomBlackH = Math.max(insets.bottom, 8) + 64;

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <View style={{ height: insets.top, backgroundColor: '#000000' }} />

      <View
        style={{ flex: 1, backgroundColor: '#000000', overflow: 'hidden' }}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0 && h !== containerH) setContainerH(h);
        }}
      >
        <View style={s.topTabs}>
          {(['forYou', 'following'] as const).map((t) => (
            <TouchableOpacity key={t} onPress={() => setFeedTab(t)} style={{ paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ color: feedTab === t ? '#fff' : 'rgba(255,255,255,0.6)', fontWeight: '800', fontSize: 15 }}>{t === 'forYou' ? 'For You' : 'Following'}</Text>
              {feedTab === t && <View style={{ height: 2, backgroundColor: BRAND, marginTop: 3, borderRadius: 1 }} />}
            </TouchableOpacity>
          ))}
        </View>
        <FlatList
          ref={listRef}
          data={shownReels}
          pagingEnabled
          snapToInterval={containerH}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum={true}
          overScrollMode="never"
          bounces={false}
          windowSize={3}
          maxToRenderPerBatch={2}
          initialNumToRender={2}
          removeClippedSubviews={false}
          getItemLayout={(_, index) => ({ length: containerH, offset: containerH * index, index })}
          showsVerticalScrollIndicator={false}
          keyExtractor={(i) => i.id}
          onViewableItemsChanged={onView}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          renderItem={({ item }) => (
            <ReelItem
              item={item}
              reelHeight={containerH}
              active={item.id === activeId}
              isNext={item.id === nextReelId}
              focused={effectiveFocused}
              appActive={appActive}
              autoplayAllowed={policy.autoplayAllowed}
              preferLite={policy.preferLiteQuality}
              lowerQualityPreviews={policy.lowerQualityPreviews}
              muted={reelsMuted}
              onToggleMute={onToggleMute}
              tapToPlayLabel={VL.tapToPlay}
              videoFailedLabel={VL.videoFailed}
              retryLabel={VL.retry}
              me={me}
              owner={usersMap[item.uid]}
              getUsersMap={getUsersMap}
              autoScroll={autoScroll}
              onToggleAutoScroll={onToggleAutoScroll}
              onNextReel={goNext}
              onComment={openCommentSafe}
              onShare={setShareReel}
              onLikes={setLikesPost}
              onRepostToast={showRepostToast}
              onSaveSheet={setSaveTarget}
              onOpenMoreModal={onOpenMoreModal}
              onInterested={handleInterested}
              onHideCreator={handleHideCreator}
              onArchiveReel={handleArchiveReel}
              onDeleteReel={handleDeleteReel}
            />
          )}
          ListEmptyComponent={<View style={[s.empty, { height: containerH }]}><Ionicons name="videocam-outline" size={48} color="#666" /><Text style={{ color: '#888', marginTop: 10 }}>No reels yet</Text></View>}
        />
        {!!toastReelId && (
          <View style={s.toast}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ionicons name="repeat" size={18} color="#fff" /><Text style={{ color: '#fff', fontWeight: '600' }}>Reposted</Text></View>
            <TouchableOpacity onPress={undoRepost}><Text style={{ color: NEON.pink, fontWeight: '800' }}>Undo</Text></TouchableOpacity>
          </View>
        )}
      </View>

      <View style={{ height: bottomBlackH, backgroundColor: '#000000' }} />

      <CommentModal postId={commentPost?.id || null} post={commentPost} onClose={() => setCommentPost(null)} />
      <ShareModal post={shareReel} onClose={() => setShareReel(null)} />
      <LikesPlaysModal post={likesPost} onClose={() => setLikesPost(null)} />
      <SaveCollectionSheet visible={!!saveTarget} post={saveTarget} myUid={uid} me={me} onClose={() => setSaveTarget(null)} />
      <AboutReelModal visible={moreModal?.type === 'about'} reel={moreModal?.reel} owner={usersMap[moreModal?.reel?.uid]} onClose={() => setMoreModal(null)} />
      <AskFlevoraAIModal visible={moreModal?.type === 'ai'} reel={moreModal?.reel} onClose={() => setMoreModal(null)} />
      <AudioDetailModal visible={moreModal?.type === 'audio'} reel={moreModal?.reel} owner={usersMap[moreModal?.reel?.uid]} me={me} myUid={uid} usersMap={usersMap} onSelectReel={(rid: string) => { const idx = shownReels.findIndex((r) => r.id === rid); if (idx >= 0) listRef.current?.scrollToIndex({ index: idx, animated: true }); }} onClose={() => setMoreModal(null)} />
      <RemixSequenceModal visible={moreModal?.type === 'remix'} reel={moreModal?.reel} owner={usersMap[moreModal?.reel?.uid]} me={me} myUid={uid} onClose={() => setMoreModal(null)} />
      <WhySeeingModal visible={moreModal?.type === 'why'} reel={moreModal?.reel} owner={usersMap[moreModal?.reel?.uid]} me={me} feedTab={feedTab} onClose={() => setMoreModal(null)} />
      <NotInterestedModal visible={moreModal?.type === 'notInterested'} onSubmit={handleNotInterested} onClose={() => setMoreModal(null)} />
      <ReportReelModal visible={moreModal?.type === 'report'} reel={moreModal?.reel} myUid={uid} onClose={() => setMoreModal(null)} />
      <ReelOwnerEditModal visible={moreModal?.type === 'edit'} reel={moreModal?.reel} onClose={() => setMoreModal(null)} />
      <ReelInsightsModal visible={moreModal?.type === 'insights'} reel={moreModal?.reel} onClose={() => setMoreModal(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  topTabs: { position: 'absolute', top: 10, alignSelf: 'center', flexDirection: 'row', gap: 14, zIndex: 40 },
  reel: { backgroundColor: '#000', justifyContent: 'flex-end', overflow: 'hidden' },
  edgeZone: { position: 'absolute', top: 56, bottom: 170, width: 72, zIndex: 12 },
  centerIcon: { position: 'absolute', alignSelf: 'center', top: '44%', zIndex: 15 },
  dataSaverPill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.72)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 24 },
  lockBtn: { position: 'absolute', top: 10, left: 14, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 18, zIndex: 45 },
  muteBtn: { position: 'absolute', top: 10, right: 14, backgroundColor: 'rgba(0,0,0,0.45)', padding: 8, borderRadius: 18, zIndex: 40 },
  hintPill: { position: 'absolute', top: 50, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.72)', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 18, zIndex: 45 },
  slideHintPill: { position: 'absolute', bottom: 16, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.68)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, zIndex: 45 },
  ccBox: { position: 'absolute', bottom: 150, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.75)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, maxWidth: '80%', zIndex: 25 },
  rightCol: { position: 'absolute', right: 12, alignItems: 'center', gap: 16, zIndex: 40, elevation: 40 },
  actBtn: { alignItems: 'center' },
  actTxt: { color: '#fff', fontSize: 12, fontWeight: '700', marginTop: 2, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 },
  bottomInfo: { paddingHorizontal: 14, paddingTop: 14, paddingRight: 74, zIndex: 30, elevation: 30 },
  thoughtTrigger: { alignSelf: 'flex-start', alignItems: 'center', marginBottom: 8 },
  thoughtPill: { backgroundColor: '#fff', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, marginBottom: 4, maxWidth: 180 },
  thoughtMiniAv: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: '#fff' },
  userAv: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: '#fff' },
  userTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },
  followPill: { borderWidth: 1, borderColor: '#fff', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3 },
  capTxt: { color: '#fff', fontSize: 14, marginTop: 6 },
  audioPill: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, backgroundColor: 'rgba(0,0,0,0.45)', alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, maxWidth: '85%' },
  addCommentBar: { marginTop: 10, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 },
  scrubWrap: { position: 'absolute', left: 14, right: 14, bottom: 0, height: 30, justifyContent: 'center', zIndex: 65, elevation: 65 },
  dragTimePill: { position: 'absolute', top: -28, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.75)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  dragTimeTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  progTrack: { height: 2.5, backgroundColor: 'rgba(255,255,255,0.28)', width: '100%', borderRadius: 2 },
  progFill: { height: 2.5, backgroundColor: 'rgba(255,255,255,0.85)', borderRadius: 2 },
  scrubThumb: { position: 'absolute', top: -4, width: 13, height: 13, borderRadius: 6.5, backgroundColor: '#FFFFFF', marginLeft: -6.5 },
  toast: { position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: '#262626', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 13, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 50, elevation: 50 },
  empty: { justifyContent: 'center', alignItems: 'center' },
});

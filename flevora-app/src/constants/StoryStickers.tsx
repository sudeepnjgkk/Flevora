import React, { useEffect, useRef, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, TextInput, ScrollView, StyleSheet, Alert, Linking, Image, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer } from 'expo-audio';
import { useRouter } from 'expo-router';
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { useLang } from './i18n';
import { isValidHttpUrl, StoriesCapabilities, storyT } from './storiesCapabilities';
import {
  AudiusTrack, FLEVORA_STICKERS, FlevoraSticker, GiphyItem, UserMediaPrefs,
  fetchAudiusTracks, fetchGiphyItems, getMediaPrefs, recordRecentSticker,
  recordRecentTrack, recordSearchHistory, toggleFavSticker, toggleFavTrack,
} from './mediaProviders';

export type StickerType =
  | 'mention' | 'hashtag' | 'location' | 'link' | 'poll'
  | 'question' | 'slider' | 'quiz' | 'countdown' | 'addYours' | 'datetime'
  | 'sticker' | 'gif' | 'music';

export interface StoryStickerItem {
  id: string;
  type: StickerType;
  x: number;
  y: number;
  data: Record<string, any>;
}

export function StickerPickerModal({
  visible, capabilities, allUsers, myUid, initialTab, dataSaver = false, onSelect, onClose,
}: {
  visible: boolean; capabilities: StoriesCapabilities; allUsers: any[]; myUid: string;
  initialTab?: StickerType | null; dataSaver?: boolean;
  onSelect: (st: StoryStickerItem) => void; onClose: () => void;
}) {
  const { c } = useTheme();
  const { lang } = useLang();
  const L = storyT(lang);
  const [activeType, setActiveType] = useState<StickerType | null>(initialTab || null);
  const [text1, setText1] = useState('');
  const [text2, setText2] = useState('');
  const [text3, setText3] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);

  const [prefs, setPrefs] = useState<UserMediaPrefs | null>(null);
  const [gifTab, setGifTab] = useState<'gifs' | 'stickers'>('gifs');
  const [gifItems, setGifItems] = useState<GiphyItem[]>([]);
  const [gifBusy, setGifBusy] = useState(false);
  const [gifMsg, setGifMsg] = useState('');
  const [tracks, setTracks] = useState<AudiusTrack[]>([]);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicMsg, setMusicMsg] = useState('');
  const [previewTrack, setPreviewTrack] = useState<AudiusTrack | null>(null);
  const [clipStart, setClipStart] = useState(0);
  const [musicFilter, setMusicFilter] = useState<'trending' | 'recent' | 'favorites'>('trending');

  const previewPlayer = useAudioPlayer(previewTrack?.streamUrl || '');

  useEffect(() => {
    if (!visible) {
      try { previewPlayer.pause(); } catch {}
      setPreviewTrack(null);
      return;
    }
    setActiveType(initialTab || null);
    if (myUid) getMediaPrefs(myUid).then(setPrefs);
  }, [visible, initialTab, myUid]);

  useEffect(() => {
    if (!previewTrack) return;
    try {
      previewPlayer.play();
    } catch {}
    return () => {
      try { previewPlayer.pause(); } catch {}
    };
  }, [previewTrack?.id]);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!visible || activeType !== 'gif') return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const t = setTimeout(async () => {
      setGifBusy(true);
      setGifMsg('');
      const res = await fetchGiphyItems(gifTab, text1, dataSaver, capabilities.giphyApiKey, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setGifItems(res.items);
        if (res.missingKey) setGifMsg('Add EXPO_PUBLIC_GIPHY_API_KEY or app_config/stories.giphyApiKey to enable GIPHY.');
        else if (res.error) setGifMsg(res.error);
        else if (!res.items.length) setGifMsg('No results found.');
        setGifBusy(false);
        if (text1.trim() && myUid) recordSearchHistory(myUid, 'gifs', text1).then(setPrefs);
      }
    }, 350);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [visible, activeType, gifTab, text1, dataSaver, capabilities.giphyApiKey]);

  useEffect(() => {
    if (!visible || activeType !== 'music') return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const t = setTimeout(async () => {
      setMusicBusy(true);
      setMusicMsg('');
      const res = await fetchAudiusTracks(text1, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setTracks(res.tracks);
        if (res.error) setMusicMsg(res.error);
        else if (!res.tracks.length) setMusicMsg('No songs found.');
        setMusicBusy(false);
        if (text1.trim() && myUid) recordSearchHistory(myUid, 'music', text1).then(setPrefs);
      }
    }, 350);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [visible, activeType, text1]);

  const reset = () => {
    try { previewPlayer.pause(); } catch {}
    setPreviewTrack(null);
    setActiveType(null);
    setText1('');
    setText2('');
    setText3('');
    setCorrectIdx(0);
    setClipStart(0);
  };

  const addSticker = (type: StickerType, data: Record<string, any>) => {
    onSelect({ id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type, x: 40, y: 180, data });
    reset();
    onClose();
  };

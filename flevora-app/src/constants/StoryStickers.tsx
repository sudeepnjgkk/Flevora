import React, { useEffect, useRef, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, TextInput, ScrollView, StyleSheet, Alert, Linking, Image, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { useRouter } from 'expo-router';
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { useLang } from './i18n';
import { isValidHttpUrl, StoriesCapabilities, storyT } from './storiesCapabilities';
import {
  AudiusTrack, FLEVORA_STICKERS, FlevoraSticker, GiphyItem, UserMediaPrefs,
  fetchAudiusTracks, fetchFlevoraOriginalAudios, fetchGiphyItems, getMediaPrefs, recordRecentSticker,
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
  scale?: number;
  data: Record<string, any>;
}

const STICKER_THEMES = [
  { bg: '#FFFFFF', fg: '#111827', sub: '#4B5563', chipBg: '#F3F4F6' },
  { bg: '#111827', fg: '#FFFFFF', sub: '#D1D5DB', chipBg: '#1F2937' },
  { bg: BRAND, fg: BRAND_TEXT, sub: '#1F2937', chipBg: 'rgba(0,0,0,0.12)' },
  { bg: 'rgba(0,0,0,0.62)', fg: '#FFFFFF', sub: '#E5E7EB', chipBg: 'rgba(255,255,255,0.18)' },
];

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
  const [origTracks, setOrigTracks] = useState<AudiusTrack[]>([]);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicMsg, setMusicMsg] = useState('');
  const [previewTrack, setPreviewTrack] = useState<AudiusTrack | null>(null);
  const [clipStart, setClipStart] = useState(0);
  const [musicFilter, setMusicFilter] = useState<'trending' | 'original' | 'recent' | 'favorites'>('trending');

  const previewPlayer = useAudioPlayer('');

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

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
    if (!previewTrack?.streamUrl) {
      try { previewPlayer.pause(); } catch {}
      return;
    }
    try {
      previewPlayer.replace({ uri: previewTrack.streamUrl });
      previewPlayer.loop = true;
      previewPlayer.play();
    } catch {}
    return () => { try { previewPlayer.pause(); } catch {} };
  }, [previewTrack?.id, previewTrack?.streamUrl]);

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
      if (musicFilter === 'original') {
        const list = await fetchFlevoraOriginalAudios(text1);
        if (!ctrl.signal.aborted) {
          setOrigTracks(list);
          if (!list.length) setMusicMsg('No creator original audios found.');
          setMusicBusy(false);
        }
        return;
      }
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
  }, [visible, activeType, text1, musicFilter]);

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
    onSelect({
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      x: 40,
      y: 180,
      scale: 1,
      data: { themeIdx: 0, musicStyle: 'card', ...data },
    });
    reset();
    onClose();
  };
    const renderBuilder = () => {
    if (activeType === 'sticker') {
      const q = text1.trim().toLowerCase();
      const filtered = FLEVORA_STICKERS.filter(
        (st) => !q || st.label.toLowerCase().includes(q) || st.category.toLowerCase().includes(q) || st.emoji.includes(q)
      );
      const recentList = (prefs?.recentStickers || []).map((id) => FLEVORA_STICKERS.find((x) => x.id === id)).filter(Boolean) as FlevoraSticker[];
      const favIds = prefs?.favStickers || [];

      return (
        <View style={{ gap: 10 }}>
          <TextInput
            style={[s.inp, { backgroundColor: c.input, color: c.text }]}
            placeholder={L.searchStickers}
            placeholderTextColor={c.muted}
            value={text1}
            onChangeText={setText1}
          />
          <ScrollView style={{ maxHeight: 310 }} showsVerticalScrollIndicator={false}>
            {!q && recentList.length > 0 && (
              <View style={{ marginBottom: 10 }}>
                <Text style={{ color: c.muted, fontSize: 11, fontWeight: '800', marginBottom: 6 }}>{L.recent.toUpperCase()}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {recentList.map((st) => (
                    <TouchableOpacity key={`rec_${st.id}`} style={[s.flBadge, { backgroundColor: st.bg }]} onPress={async () => {
                      if (myUid) await recordRecentSticker(myUid, st.id);
                      addSticker('sticker', st);
                    }}>
                      <Text style={{ fontSize: 18 }}>{st.emoji}</Text>
                      <Text style={{ color: st.fg, fontWeight: '900', fontSize: 12 }}>{st.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
            <View style={s.grid}>
              {filtered.map((st) => {
                const isFav = favIds.includes(st.id);
                return (
                  <TouchableOpacity
                    key={st.id}
                    style={[s.flCard, { backgroundColor: st.bg }]}
                    onPress={async () => {
                      if (myUid) await recordRecentSticker(myUid, st.id);
                      addSticker('sticker', st);
                    }}
                    onLongPress={async () => {
                      if (myUid) setPrefs(await toggleFavSticker(myUid, st.id));
                    }}
                  >
                    <Text style={{ fontSize: 24 }}>{st.emoji}</Text>
                    <Text style={{ color: st.fg, fontWeight: '900', fontSize: 12 }}>{st.label}</Text>
                    {isFav && <Ionicons name="heart" size={11} color="#EF4444" style={{ position: 'absolute', top: 6, right: 6 }} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      );
    }

    if (activeType === 'gif') {
      const history = prefs?.searchHistory?.gifs || [];
      return (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['gifs', 'stickers'] as const).map((tab) => (
              <TouchableOpacity
                key={tab}
                onPress={() => setGifTab(tab)}
                style={[s.chip, { backgroundColor: gifTab === tab ? BRAND : c.input }]}
              >
                <Text style={{ color: gifTab === tab ? BRAND_TEXT : c.text, fontWeight: '800', fontSize: 12 }}>
                  {tab === 'gifs' ? 'GIPHY GIFs' : 'GIPHY Stickers'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={[s.inp, { backgroundColor: c.input, color: c.text }]}
            placeholder={L.searchGifs}
            placeholderTextColor={c.muted}
            value={text1}
            onChangeText={setText1}
          />
          {!text1.trim() && history.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {history.map((h) => (
                <TouchableOpacity key={h} onPress={() => setText1(h)} style={[s.chip, { backgroundColor: c.input }]}>
                  <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700' }}>🕒 {h}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
          {gifBusy ? (
            <ActivityIndicator color={BRAND} style={{ marginVertical: 24 }} />
          ) : gifMsg ? (
            <Text style={{ color: c.muted, textAlign: 'center', marginVertical: 20, fontSize: 13 }}>{gifMsg}</Text>
          ) : (
            <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={s.grid}>
              {gifItems.map((g) => (
                <TouchableOpacity
                  key={g.id}
                  style={s.gifTile}
                  onPress={() => addSticker('gif', { url: g.url, previewUrl: g.previewUrl, title: g.title, isSticker: g.isSticker, source: 'giphy' })}
                >
                  <Image source={{ uri: g.previewUrl }} style={{ width: '100%', height: 90, borderRadius: 10 }} resizeMode="cover" />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
          <Text style={{ color: c.muted, fontSize: 10, fontWeight: '800', textAlign: 'right' }}>Powered By GIPHY</Text>
        </View>
      );
    }

    if (activeType === 'music') {
      const displayTracks =
        musicFilter === 'original' ? origTracks
        : musicFilter === 'recent' ? (prefs?.recentTracks || [])
        : musicFilter === 'favorites' ? (prefs?.favTracks || [])
        : tracks;
      const favIds = new Set((prefs?.favTracks || []).map((t) => t.id));

      return (
        <View style={{ gap: 10 }}>
          <TextInput
            style={[s.inp, { backgroundColor: c.input, color: c.text }]}
            placeholder={L.searchMusic}
            placeholderTextColor={c.muted}
            value={text1}
            onChangeText={(v) => { setText1(v); if (v.trim() && musicFilter !== 'original') setMusicFilter('trending'); }}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {(['trending', 'original', 'recent', 'favorites'] as const).map((tab) => (
              <TouchableOpacity
                key={tab}
                onPress={() => setMusicFilter(tab)}
                style={[s.chip, { backgroundColor: musicFilter === tab ? BRAND : c.input }]}
              >
                <Text style={{ color: musicFilter === tab ? BRAND_TEXT : c.text, fontWeight: '800', fontSize: 12 }}>
                  {tab === 'trending' ? L.trending : tab === 'original' ? 'Original Audio' : tab === 'recent' ? L.recent : L.favorites}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          {previewTrack && (
            <View style={[s.previewBar, { backgroundColor: c.input }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{previewTrack.title}</Text>
                <Text style={{ color: c.muted, fontSize: 11 }} numberOfLines={1}>{previewTrack.artist} • {L.clipStart}: {clipStart}s</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                  {[0, 15, 30, 45].map((sec) => (
                    <TouchableOpacity key={sec} onPress={() => setClipStart(sec)} style={[s.chip, { paddingVertical: 3, backgroundColor: clipStart === sec ? BRAND : c.card }]}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: clipStart === sec ? BRAND_TEXT : c.text }}>{sec}s</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              <TouchableOpacity
                style={[s.btn, { backgroundColor: BRAND, paddingHorizontal: 14, paddingVertical: 8 }]}
                onPress={async () => {
                  if (myUid) await recordRecentTrack(myUid, previewTrack);
                  addSticker('music', { ...previewTrack, startSec: clipStart });
                }}
              >
                <Text style={{ color: BRAND_TEXT, fontWeight: '900', fontSize: 12 }}>{L.useTrack}</Text>
              </TouchableOpacity>
            </View>
          )}
          {musicBusy && (musicFilter === 'trending' || musicFilter === 'original') ? (
            <ActivityIndicator color={BRAND} style={{ marginVertical: 24 }} />
          ) : musicMsg && (musicFilter === 'trending' || musicFilter === 'original') ? (
            <Text style={{ color: c.muted, textAlign: 'center', marginVertical: 20, fontSize: 13 }}>{musicMsg}</Text>
          ) : (
            <ScrollView style={{ maxHeight: 230 }}>
              {displayTracks.map((tr) => {
                const isPrev = previewTrack?.id === tr.id;
                const isFav = favIds.has(tr.id);
                return (
                  <View key={tr.id} style={s.trackRow}>
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
                      onPress={() => {
                        if (isPrev) {
                          try { previewPlayer.pause(); } catch {}
                          setPreviewTrack(null);
                        } else {
                          setPreviewTrack(tr);
                        }
                      }}
                    >
                      {tr.artworkUrl ? (
                        <Image source={{ uri: tr.artworkUrl }} style={s.art} />
                      ) : (
                        <View style={[s.art, { backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center' }]}>
                          <Ionicons name="musical-notes" size={18} color={BRAND_TEXT} />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: c.text, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{tr.title}</Text>
                        <Text style={{ color: c.muted, fontSize: 11 }} numberOfLines={1}>
                          {tr.artist} • {tr.provider === 'flevora_original' ? 'Flevora Original' : 'Audius'}
                        </Text>
                      </View>
                      <Ionicons name={isPrev ? 'pause-circle' : 'play-circle-outline'} size={24} color={BRAND} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={async () => { if (myUid) setPrefs(await toggleFavTrack(myUid, tr)); }} style={{ padding: 6 }}>
                      <Ionicons name={isFav ? 'heart' : 'heart-outline'} size={18} color={isFav ? '#EF4444' : c.muted} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          )}
          <Text style={{ color: c.muted, fontSize: 10, fontWeight: '700', textAlign: 'right' }}>
            {musicFilter === 'original' ? 'Creator Original Audios' : 'Free Open Catalog via Audius'}
          </Text>
        </View>
      );
    }

    if (activeType === 'mention') {
      const list = allUsers.filter((u) => u.id !== myUid && (u.username || '').toLowerCase().includes(text1.toLowerCase()));
      return (
        <View style={{ gap: 10 }}>
          <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder="Search @username..." placeholderTextColor={c.muted} value={text1} onChangeText={setText1} />
          <ScrollView style={{ maxHeight: 220 }}>
            {list.slice(0, 15).map((u) => (
              <TouchableOpacity key={u.id} style={s.row} onPress={() => addSticker('mention', { uid: u.id, username: u.username })}>
                <Ionicons name="at" size={18} color={BRAND} />
                <Text style={{ color: c.text, fontWeight: '700' }}>@{u.username}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      );
    }
    if (activeType === 'hashtag' || activeType === 'location' || activeType === 'addYours') {
      const ph = activeType === 'hashtag' ? '#flevora' : activeType === 'location' ? 'Enter city or place' : 'Prompt (e.g. Today’s fit)';
      return (
        <View style={{ gap: 10 }}>
          <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder={ph} placeholderTextColor={c.muted} value={text1} onChangeText={setText1} />
          <TouchableOpacity style={[s.btn, { backgroundColor: BRAND }]} onPress={() => {
            const v = text1.trim();
            if (!v) return;
            if (activeType === 'hashtag') addSticker('hashtag', { tag: v.startsWith('#') ? v : `#${v}` });
            else if (activeType === 'location') addSticker('location', { place: v });
            else addSticker('addYours', { prompt: v, participants: [myUid] });
          }}><Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Add Sticker</Text></TouchableOpacity>
        </View>
      );
    }
    if (activeType === 'link') {
      return (
        <View style={{ gap: 10 }}>
          <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder="https://example.com" placeholderTextColor={c.muted} value={text1} onChangeText={setText1} autoCapitalize="none" />
          <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder="Label (optional)" placeholderTextColor={c.muted} value={text2} onChangeText={setText2} />
          <TouchableOpacity style={[s.btn, { backgroundColor: BRAND }]} onPress={() => {
            if (!isValidHttpUrl(text1)) return Alert.alert('Invalid URL', 'Enter a valid http:// or https:// URL.');
            addSticker('link', { url: text1.trim(), label: text2.trim() || text1.trim() });
          }}><Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Add Link</Text></TouchableOpacity>
        </View>
      );
    }
    if (activeType === 'poll' || activeType === 'quiz') {
      return (
        <View style={{ gap: 10 }}>
          <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder="Ask a question..." placeholderTextColor={c.muted} value={text1} onChangeText={setText1} />
          <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder="Option 1" placeholderTextColor={c.muted} value={text2} onChangeText={setText2} />
          <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder="Option 2" placeholderTextColor={c.muted} value={text3} onChangeText={setText3} />
          {activeType === 'quiz' && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[0, 1].map((i) => (
                <TouchableOpacity key={i} onPress={() => setCorrectIdx(i)} style={[s.chip, { backgroundColor: correctIdx === i ? BRAND : c.input }]}>
                  <Text style={{ color: correctIdx === i ? BRAND_TEXT : c.text, fontWeight: '700' }}>Correct: Option {i + 1}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <TouchableOpacity style={[s.btn, { backgroundColor: BRAND }]} onPress={() => {
            if (!text1.trim()) return;
            addSticker(activeType, {
              question: text1.trim(),
              options: [text2.trim() || 'Yes', text3.trim() || 'No'],
              ...(activeType === 'quiz' ? { correctIndex: correctIdx } : {}),
            });
          }}><Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Add {activeType === 'poll' ? 'Poll' : 'Quiz'}</Text></TouchableOpacity>
        </View>
      );
    }
    if (activeType === 'question' || activeType === 'slider' || activeType === 'countdown') {
      const ph = activeType === 'question' ? 'Ask me anything...' : activeType === 'slider' ? 'Rate this...' : 'Event title (e.g. Live Drop)';
      return (
        <View style={{ gap: 10 }}>
          <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder={ph} placeholderTextColor={c.muted} value={text1} onChangeText={setText1} />
          {activeType === 'countdown' && (
            <TextInput style={[s.inp, { backgroundColor: c.input, color: c.text }]} placeholder="Hours from now (e.g. 24)" placeholderTextColor={c.muted} keyboardType="numeric" value={text2} onChangeText={setText2} />
          )}
          <TouchableOpacity style={[s.btn, { backgroundColor: BRAND }]} onPress={() => {
            if (!text1.trim()) return;
            if (activeType === 'question') addSticker('question', { prompt: text1.trim() });
            else if (activeType === 'slider') addSticker('slider', { prompt: text1.trim(), emoji: '🔥' });
            else {
              const hrs = Math.max(1, Number(text2) || 24);
              addSticker('countdown', { title: text1.trim(), targetAt: Date.now() + hrs * 3600000 });
            }
          }}><Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Add Sticker</Text></TouchableOpacity>
        </View>
      );
    }
    return null;
  };

  const STICKERS: { k: StickerType | 'weather'; label: string; icon: any; disabled?: boolean }[] = [
    { k: 'sticker', label: L.stickers, icon: 'happy' },
    { k: 'gif', label: L.gifs, icon: 'sparkles-outline' },
    { k: 'music', label: L.music, icon: 'musical-notes' },
    { k: 'mention', label: '@Mention', icon: 'at' },
    { k: 'hashtag', label: '#Hashtag', icon: 'pricetag-outline' },
    { k: 'location', label: 'Location', icon: 'location-outline' },
    { k: 'link', label: 'Link', icon: 'link-outline' },
    { k: 'poll', label: 'Poll', icon: 'stats-chart-outline' },
    { k: 'question', label: 'Questions', icon: 'help-circle-outline' },
    { k: 'slider', label: 'Emoji Slider', icon: 'happy-outline' },
    { k: 'quiz', label: 'Quiz', icon: 'checkmark-done-circle-outline' },
    { k: 'countdown', label: 'Countdown', icon: 'time-outline' },
    { k: 'addYours', label: 'Add Yours', icon: 'copy-outline' },
    { k: 'datetime', label: 'Date & Time', icon: 'calendar-outline' },
    { k: 'weather', label: 'Weather (Soon)', icon: 'partly-sunny-outline', disabled: !capabilities.weatherProvider },
  ];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { reset(); onClose(); }}>
      <View style={s.bg}>
        <View style={[s.sheet, { backgroundColor: c.card }]}>
          <View style={s.head}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>{activeType ? activeType.toUpperCase() : L.stickers}</Text>
            <TouchableOpacity onPress={() => (activeType && !initialTab ? reset() : (reset(), onClose()))}><Ionicons name="close" size={22} color={c.text} /></TouchableOpacity>
          </View>
          {activeType ? renderBuilder() : (
            <ScrollView contentContainerStyle={s.grid}>
              {STICKERS.map((item) => (
                <TouchableOpacity
                  key={item.k}
                  style={[s.stCard, { backgroundColor: c.input, opacity: item.disabled ? 0.45 : 1 }]}
                  onPress={() => {
                    if (item.disabled) return Alert.alert('Unavailable', L.unavailableSticker);
                    if (item.k === 'datetime') return addSticker('datetime', { label: new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) });
                    setActiveType(item.k as StickerType);
                  }}
                >
                  <Ionicons name={item.icon} size={22} color={BRAND} />
                  <Text style={{ color: c.text, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

export function StoryStickerOverlay({
  story, sticker, myUid, isOwner, previewOnly = false, onAddYours,
}: {
  story: any; sticker: StoryStickerItem; myUid: string; isOwner: boolean; previewOnly?: boolean; onAddYours?: (prompt: string) => void;
}) {
  const router = useRouter();
  const [qText, setQText] = useState('');
  const votes: Record<string, number> = story?.stickerVotes?.[sticker.id] || {};
  const myVote = myUid ? votes[myUid] : undefined;
  const themeIdx = Number(sticker.data?.themeIdx || 0) % STICKER_THEMES.length;
  const th = STICKER_THEMES[themeIdx];

  const castVote = async (idx: number) => {
    if (previewOnly || !myUid || myVote !== undefined || !story?.id) return;
    await updateDoc(doc(db, 'stories', story.id), { [`stickerVotes.${sticker.id}.${myUid}`]: idx }).catch(() => {});
  };

  const sendQuestion = async () => {
    if (previewOnly || !myUid || !qText.trim() || !story?.id) return;
    await updateDoc(doc(db, 'stories', story.id), {
      questionResponses: arrayUnion({ id: `qr_${Date.now()}`, uid: myUid, text: qText.trim(), createdAt: Date.now() }),
    }).catch(() => {});
    setQText('');
    Alert.alert('Sent', 'Your private response was sent to the creator.');
  };

  if (sticker.type === 'sticker') {
    return (
      <View style={[s.flBadge, { backgroundColor: themeIdx === 0 ? (sticker.data.bg || '#FFF') : th.bg }]}>
        <Text style={{ fontSize: 22 }}>{sticker.data.emoji || '✨'}</Text>
        <Text style={{ color: themeIdx === 0 ? (sticker.data.fg || '#111') : th.fg, fontWeight: '900', fontSize: 14 }}>{sticker.data.label}</Text>
      </View>
    );
  }
  if (sticker.type === 'gif') {
    return (
      <View style={{ alignItems: 'flex-end' }}>
        <Image source={{ uri: sticker.data.url }} style={{ width: 140, height: 140, borderRadius: 14 }} resizeMode="contain" />
        <Text style={s.giphyMark}>GIPHY</Text>
      </View>
    );
  }
  if (sticker.type === 'music') {
    const mStyle = sticker.data?.musicStyle || 'card';
    if (mStyle === 'vinyl') {
      return (
        <View style={[s.musicVinyl, { backgroundColor: th.bg }]}>
          {sticker.data.artworkUrl ? (
            <Image source={{ uri: sticker.data.artworkUrl }} style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: th.fg }} />
          ) : (
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="disc" size={28} color={BRAND_TEXT} />
            </View>
          )}
          <Text style={{ color: th.fg, fontWeight: '800', fontSize: 12, marginTop: 4 }} numberOfLines={1}>{sticker.data.title}</Text>
          <Text style={{ color: th.sub, fontSize: 10 }} numberOfLines={1}>{sticker.data.artist}</Text>
        </View>
      );
    }
    if (mStyle === 'pill') {
      return (
        <View style={[s.pill, { backgroundColor: th.bg }]}>
          <Ionicons name="musical-notes" size={14} color={th.fg} />
          <Text style={[s.pillTxt, { color: th.fg, maxWidth: 190 }]} numberOfLines={1}>{sticker.data.title} • {sticker.data.artist}</Text>
        </View>
      );
    }
    return (
      <TouchableOpacity
        disabled={previewOnly}
        style={[s.musicCard, { backgroundColor: th.bg }]}
        onPress={() => Alert.alert(sticker.data.title || 'Music', `${sticker.data.artist || 'Artist'} • ${sticker.data.provider === 'flevora_original' ? 'Flevora Original Audio' : 'Audius Open Catalog'}`)}
      >
        {sticker.data.artworkUrl ? (
          <Image source={{ uri: sticker.data.artworkUrl }} style={{ width: 38, height: 38, borderRadius: 8 }} />
        ) : (
          <View style={{ width: 38, height: 38, borderRadius: 8, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="musical-notes" size={18} color={BRAND_TEXT} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={{ color: th.fg, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{sticker.data.title}</Text>
          <Text style={{ color: th.sub, fontSize: 11 }} numberOfLines={1}>
            {sticker.data.artist} • {sticker.data.provider === 'flevora_original' ? 'Original' : 'Audius'}
          </Text>
        </View>
        <Ionicons name="volume-high" size={16} color={th.fg} />
      </TouchableOpacity>
    );
  }
  if (sticker.type === 'mention') {
    return (
      <TouchableOpacity disabled={previewOnly} style={[s.pill, { backgroundColor: th.bg }]} onPress={() => router.push(`/user/${sticker.data.uid}` as any)}>
        <Text style={[s.pillTxt, { color: th.fg }]}>@{sticker.data.username}</Text>
      </TouchableOpacity>
    );
  }
  if (sticker.type === 'hashtag') {
    return (
      <TouchableOpacity disabled={previewOnly} style={[s.pill, { backgroundColor: th.bg }]} onPress={() => router.push('/explore' as any)}>
        <Text style={[s.pillTxt, { color: th.fg }]}>{sticker.data.tag}</Text>
      </TouchableOpacity>
    );
  }
  if (sticker.type === 'location') {
    return <View style={[s.pill, { backgroundColor: th.bg }]}><Ionicons name="location" size={14} color={th.fg} /><Text style={[s.pillTxt, { color: th.fg }]}>{sticker.data.place}</Text></View>;
  }
  if (sticker.type === 'datetime') {
    return <View style={[s.pill, { backgroundColor: th.bg }]}><Text style={[s.pillTxt, { color: th.fg }]}>{sticker.data.label}</Text></View>;
  }
  if (sticker.type === 'link') {
    return (
      <TouchableOpacity disabled={previewOnly} style={[s.pill, { backgroundColor: th.bg }]} onPress={() => isValidHttpUrl(sticker.data.url) && Linking.openURL(sticker.data.url)}>
        <Ionicons name="link" size={14} color={themeIdx === 0 ? '#2563EB' : th.fg} />
        <Text style={[s.pillTxt, { color: themeIdx === 0 ? '#2563EB' : th.fg }]}>{sticker.data.label}</Text>
      </TouchableOpacity>
    );
  }
  if (sticker.type === 'poll' || sticker.type === 'quiz') {
    const total = Object.keys(votes).length;
    const opts: string[] = sticker.data.options || ['Yes', 'No'];
    return (
      <View style={[s.card, { backgroundColor: th.bg }]}>
        <Text style={[s.cardQ, { color: th.fg }]}>{sticker.data.question}</Text>
        {opts.map((opt, idx) => {
          const cnt = Object.values(votes).filter((v) => v === idx).length;
          const pct = total ? Math.round((cnt / total) * 100) : 0;
          const isCorrect = sticker.type === 'quiz' && sticker.data.correctIndex === idx;
          return (
            <TouchableOpacity key={idx} disabled={previewOnly} onPress={() => castVote(idx)} style={[s.optBtn, { backgroundColor: th.chipBg }, myVote === idx && { borderColor: BRAND, borderWidth: 2 }]}>
              <Text style={{ fontWeight: '700', color: th.fg, flex: 1 }}>{opt}</Text>
              {myVote !== undefined && <Text style={{ fontWeight: '800', color: isCorrect ? '#10B981' : th.fg }}>{pct}%</Text>}
            </TouchableOpacity>
          );
        })}
      </View>
    );
  }
  if (sticker.type === 'question') {
    const resps: any[] = Array.isArray(story?.questionResponses) ? story.questionResponses : [];
    return (
      <View style={[s.card, { backgroundColor: th.bg }]}>
        <Text style={[s.cardQ, { color: th.fg }]}>{sticker.data.prompt}</Text>
        {isOwner || previewOnly ? (
          <Text style={{ color: th.sub, fontSize: 12, textAlign: 'center' }}>{previewOnly ? 'Type something...' : `${resps.length} private responses (view in Activity)`}</Text>
        ) : (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TextInput value={qText} onChangeText={setQText} placeholder="Type reply..." placeholderTextColor={th.sub} style={[s.qInp, { backgroundColor: th.chipBg, color: th.fg }]} />
            <TouchableOpacity onPress={sendQuestion} style={[s.qSend, { backgroundColor: BRAND }]}><Ionicons name="send" size={14} color={BRAND_TEXT} /></TouchableOpacity>
          </View>
        )}
      </View>
    );
  }
  if (sticker.type === 'slider') {
    const vals = Object.values(votes);
    const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
    return (
      <View style={[s.card, { backgroundColor: th.bg }]}>
        <Text style={[s.cardQ, { color: th.fg }]}>{sticker.data.prompt} ({vals.length ? `${avg}%` : sticker.data.emoji})</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[25, 50, 75, 100].map((v) => (
            <TouchableOpacity key={v} disabled={previewOnly} onPress={() => castVote(v)} style={[s.chip, { backgroundColor: myVote === v ? BRAND : th.chipBg }]}>
              <Text style={{ fontWeight: '700', color: myVote === v ? BRAND_TEXT : th.fg, fontSize: 12 }}>{v}% {sticker.data.emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  }
  if (sticker.type === 'countdown') {
    const hrs = Math.max(0, Math.floor(((sticker.data.targetAt || Date.now()) - Date.now()) / 3600000));
    return <View style={[s.card, { backgroundColor: th.bg }]}><Text style={[s.cardQ, { color: th.fg }]}>⏳ {sticker.data.title}</Text><Text style={{ textAlign: 'center', fontWeight: '800', color: th.fg }}>{hrs}h remaining</Text></View>;
  }
  if (sticker.type === 'addYours') {
    return (
      <TouchableOpacity disabled={previewOnly} style={[s.card, { backgroundColor: th.bg }]} onPress={() => onAddYours?.(sticker.data.prompt)}>
        <Text style={[s.cardQ, { color: th.fg }]}>{sticker.data.prompt}</Text>
        <Text style={{ textAlign: 'center', color: themeIdx === 0 ? '#2563EB' : th.fg, fontWeight: '800', fontSize: 12 }}>+ Add Yours</Text>
      </TouchableOpacity>
    );
  }
  return null;
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '78%' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stCard: { width: '30.5%', padding: 12, borderRadius: 12, alignItems: 'center', gap: 6 },
  flCard: { width: '22.5%', paddingVertical: 10, borderRadius: 12, alignItems: 'center', gap: 4 },
  flBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  gifTile: { width: '31%', borderRadius: 10, overflow: 'hidden', backgroundColor: '#111' },
  giphyMark: { backgroundColor: 'rgba(0,0,0,0.65)', color: '#fff', fontSize: 9, fontWeight: '800', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, marginTop: 2 },
  musicCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, padding: 8, width: 225 },
  musicVinyl: { alignItems: 'center', borderRadius: 16, padding: 10, width: 150 },
  previewBar: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12 },
  trackRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 6 },
  art: { width: 42, height: 42, borderRadius: 8 },
  inp: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  btn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  pillTxt: { color: '#111', fontWeight: '800', fontSize: 14 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 12, width: 220, gap: 6 },
  cardQ: { color: '#111', fontWeight: '800', textAlign: 'center', fontSize: 14 },
  optBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3F4F6', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  qInp: { flex: 1, backgroundColor: '#F3F4F6', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, color: '#111' },
  qSend: { paddingHorizontal: 10, justifyContent: 'center', borderRadius: 8 },
});

import React, { useEffect, useRef, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, TextInput, ScrollView, Image, ActivityIndicator, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer } from 'expo-audio';
import { BRAND, BRAND_TEXT } from './theme';
import { useLang } from './i18n';
import { detectStoriesCapabilities, storyT } from './storiesCapabilities';
import {
  AudiusTrack, FLEVORA_STICKERS, FlevoraSticker, GiphyItem, UserMediaPrefs,
  fetchAudiusTracks, fetchFlevoraOriginalAudios, fetchGiphyItems, getMediaPrefs, recordRecentSticker,
  recordRecentTrack, recordSearchHistory, toggleFavSticker, toggleFavTrack,
} from './mediaProviders';

export function DmMediaPickerModal({
  visible, onClose, myUid, dataSaver = false, c, onSendGif, onSendSticker, onSendMusic,
}: {
  visible: boolean; onClose: () => void; myUid: string; dataSaver?: boolean; c: any;
  onSendGif: (item: GiphyItem) => void;
  onSendSticker: (st: FlevoraSticker | GiphyItem) => void;
  onSendMusic: (track: AudiusTrack) => void;
}) {
  const { lang } = useLang();
  const L = storyT(lang);
  const [tab, setTab] = useState<'gifs' | 'stickers' | 'music'>('gifs');
  const [query, setQuery] = useState('');
  const [giphyKey, setGiphyKey] = useState('');
  const [prefs, setPrefs] = useState<UserMediaPrefs | null>(null);

  const [gifItems, setGifItems] = useState<GiphyItem[]>([]);
  const [gifBusy, setGifBusy] = useState(false);
  const [gifMsg, setGifMsg] = useState('');
  const [stickerMode, setStickerMode] = useState<'flevora' | 'giphy'>('flevora');

  const [tracks, setTracks] = useState<AudiusTrack[]>([]);
  const [origTracks, setOrigTracks] = useState<AudiusTrack[]>([]);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicMsg, setMusicMsg] = useState('');
  const [musicFilter, setMusicFilter] = useState<'trending' | 'original' | 'recent' | 'favorites'>('trending');
  const [previewTrack, setPreviewTrack] = useState<AudiusTrack | null>(null);

  const player = useAudioPlayer(previewTrack?.streamUrl || '');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!visible) {
      try { player.pause(); } catch {}
      setPreviewTrack(null);
      return;
    }
    detectStoriesCapabilities().then((caps) => setGiphyKey(caps.giphyApiKey || ''));
    if (myUid) getMediaPrefs(myUid).then(setPrefs);
  }, [visible, myUid]);

  useEffect(() => {
    if (!previewTrack) return;
    try { player.play(); } catch {}
    return () => { try { player.pause(); } catch {} };
  }, [previewTrack?.id]);

  useEffect(() => {
    if (!visible) return;
    const isGiphy = tab === 'gifs' || (tab === 'stickers' && stickerMode === 'giphy');
    if (!isGiphy) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const kind = tab === 'gifs' ? 'gifs' : 'stickers';
    const t = setTimeout(async () => {
      setGifBusy(true);
      setGifMsg('');
      const res = await fetchGiphyItems(kind, query, dataSaver, giphyKey, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setGifItems(res.items);
        if (res.missingKey) setGifMsg('Add EXPO_PUBLIC_GIPHY_API_KEY or app_config/stories.giphyApiKey to enable GIPHY.');
        else if (res.error) setGifMsg(res.error);
        else if (!res.items.length) setGifMsg('No results found.');
        setGifBusy(false);
        if (query.trim() && myUid) recordSearchHistory(myUid, kind, query).then(setPrefs);
      }
    }, 350);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [visible, tab, stickerMode, query, dataSaver, giphyKey]);

  useEffect(() => {
    if (!visible || tab !== 'music') return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const t = setTimeout(async () => {
      setMusicBusy(true);
      setMusicMsg('');
      if (musicFilter === 'original') {
        const list = await fetchFlevoraOriginalAudios(query);
        if (!ctrl.signal.aborted) {
          setOrigTracks(list);
          if (!list.length) setMusicMsg('No creator original audios found.');
          setMusicBusy(false);
        }
        return;
      }
      const res = await fetchAudiusTracks(query, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setTracks(res.tracks);
        if (res.error) setMusicMsg(res.error);
        else if (!res.tracks.length) setMusicMsg('No songs found.');
        setMusicBusy(false);
        if (query.trim() && myUid) recordSearchHistory(myUid, 'music', query).then(setPrefs);
      }
    }, 350);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [visible, tab, query, musicFilter]);

  const closeSafe = () => {
    try { player.pause(); } catch {}
    setPreviewTrack(null);
    onClose();
  };

  const q = query.trim().toLowerCase();
  const flevoraList = FLEVORA_STICKERS.filter(
    (st) => !q || st.label.toLowerCase().includes(q) || st.category.toLowerCase().includes(q) || st.emoji.includes(q)
  );
  const recentStickers = (prefs?.recentStickers || []).map((id) => FLEVORA_STICKERS.find((x) => x.id === id)).filter(Boolean) as FlevoraSticker[];
  const favStickerIds = prefs?.favStickers || [];
  const favTrackIds = new Set((prefs?.favTracks || []).map((t) => t.id));
  const displayTracks =
    musicFilter === 'original' ? origTracks
    : musicFilter === 'recent' ? (prefs?.recentTracks || [])
    : musicFilter === 'favorites' ? (prefs?.favTracks || [])
    : tracks;
  const activeHistory = prefs?.searchHistory?.[tab] || [];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={closeSafe}>
      <View style={s.bg}>
        <View style={[s.sheet, { backgroundColor: c.card }]}>
          <View style={s.head}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['gifs', 'stickers', 'music'] as const).map((t) => (
                <TouchableOpacity key={t} onPress={() => { setTab(t); setQuery(''); }} style={[s.tabBtn, { backgroundColor: tab === t ? BRAND : c.input }]}>
                  <Text style={{ color: tab === t ? BRAND_TEXT : c.text, fontWeight: '800', fontSize: 12 }}>
                    {t === 'gifs' ? L.gifs : t === 'stickers' ? L.stickers : L.music}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity onPress={closeSafe}><Ionicons name="close" size={22} color={c.text} /></TouchableOpacity>
          </View>

          <TextInput
            value={query}
            onChangeText={(v) => { setQuery(v); if (tab === 'music' && v.trim() && musicFilter !== 'original') setMusicFilter('trending'); }}
            placeholder={tab === 'gifs' ? L.searchGifs : tab === 'stickers' ? L.searchStickers : L.searchMusic}
            placeholderTextColor={c.muted}
            style={[s.inp, { backgroundColor: c.input, color: c.text }]}
          />

          {!query.trim() && activeHistory.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }} style={{ maxHeight: 30 }}>
              {activeHistory.map((h) => (
                <TouchableOpacity key={h} onPress={() => setQuery(h)} style={[s.subTab, { backgroundColor: c.input }]}>
                  <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700' }}>🕒 {h}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {tab === 'stickers' && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <TouchableOpacity onPress={() => setStickerMode('flevora')} style={[s.subTab, { backgroundColor: stickerMode === 'flevora' ? BRAND : c.input }]}>
                <Text style={{ color: stickerMode === 'flevora' ? BRAND_TEXT : c.text, fontSize: 11, fontWeight: '800' }}>Flevora Pack</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setStickerMode('giphy')} style={[s.subTab, { backgroundColor: stickerMode === 'giphy' ? BRAND : c.input }]}>
                <Text style={{ color: stickerMode === 'giphy' ? BRAND_TEXT : c.text, fontSize: 11, fontWeight: '800' }}>GIPHY Stickers</Text>
              </TouchableOpacity>
            </View>
          )}

          {(tab === 'gifs' || (tab === 'stickers' && stickerMode === 'giphy')) && (
            <View style={{ flex: 1, marginTop: 10 }}>
              {gifBusy ? (
                <ActivityIndicator color={BRAND} style={{ marginVertical: 28 }} />
              ) : gifMsg ? (
                <Text style={{ color: c.muted, textAlign: 'center', marginVertical: 24, fontSize: 13 }}>{gifMsg}</Text>
              ) : (
                <ScrollView contentContainerStyle={s.grid} showsVerticalScrollIndicator={false}>
                  {gifItems.map((g) => (
                    <TouchableOpacity
                      key={g.id}
                      style={s.gifTile}
                      onPress={() => {
                        if (tab === 'gifs') onSendGif(g);
                        else onSendSticker(g);
                        closeSafe();
                      }}
                    >
                      <Image source={{ uri: g.previewUrl }} style={{ width: '100%', height: 92, borderRadius: 10 }} resizeMode="cover" />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
              <Text style={{ color: c.muted, fontSize: 10, fontWeight: '800', textAlign: 'right', marginTop: 6 }}>Powered By GIPHY</Text>
            </View>
          )}

          {tab === 'stickers' && stickerMode === 'flevora' && (
            <ScrollView style={{ marginTop: 10 }} showsVerticalScrollIndicator={false}>
              {!q && recentStickers.length > 0 && (
                <View style={{ marginBottom: 10 }}>
                  <Text style={{ color: c.muted, fontSize: 11, fontWeight: '800', marginBottom: 6 }}>{L.recent.toUpperCase()}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {recentStickers.map((st) => (
                      <TouchableOpacity key={`rec_${st.id}`} style={[s.flPill, { backgroundColor: st.bg }]} onPress={async () => {
                        if (myUid) await recordRecentSticker(myUid, st.id);
                        onSendSticker(st); closeSafe();
                      }}>
                        <Text style={{ fontSize: 18 }}>{st.emoji}</Text>
                        <Text style={{ color: st.fg, fontWeight: '900', fontSize: 12 }}>{st.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}
              <View style={s.grid}>
                {flevoraList.map((st) => (
                  <TouchableOpacity
                    key={st.id}
                    style={[s.flCard, { backgroundColor: st.bg }]}
                    onPress={async () => {
                      if (myUid) await recordRecentSticker(myUid, st.id);
                      onSendSticker(st); closeSafe();
                    }}
                    onLongPress={async () => { if (myUid) setPrefs(await toggleFavSticker(myUid, st.id)); }}
                  >
                    <Text style={{ fontSize: 24 }}>{st.emoji}</Text>
                    <Text style={{ color: st.fg, fontWeight: '900', fontSize: 12 }}>{st.label}</Text>
                    {favStickerIds.includes(st.id) && <Ionicons name="heart" size={11} color="#EF4444" style={{ position: 'absolute', top: 6, right: 6 }} />}
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          )}

          {tab === 'music' && (
            <View style={{ flex: 1, marginTop: 10 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 8 }} style={{ maxHeight: 32 }}>
                {(['trending', 'original', 'recent', 'favorites'] as const).map((f) => (
                  <TouchableOpacity key={f} onPress={() => setMusicFilter(f)} style={[s.subTab, { backgroundColor: musicFilter === f ? BRAND : c.input }]}>
                    <Text style={{ color: musicFilter === f ? BRAND_TEXT : c.text, fontSize: 11, fontWeight: '800' }}>
                      {f === 'trending' ? L.trending : f === 'original' ? 'Original Audio' : f === 'recent' ? L.recent : L.favorites}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {musicBusy && (musicFilter === 'trending' || musicFilter === 'original') ? (
                <ActivityIndicator color={BRAND} style={{ marginVertical: 28 }} />
              ) : musicMsg && (musicFilter === 'trending' || musicFilter === 'original') ? (
                <Text style={{ color: c.muted, textAlign: 'center', marginVertical: 24, fontSize: 13 }}>{musicMsg}</Text>
              ) : (
                <ScrollView showsVerticalScrollIndicator={false}>
                  {displayTracks.map((tr) => {
                    const isPrev = previewTrack?.id === tr.id;
                    const isFav = favTrackIds.has(tr.id);
                    return (
                      <View key={tr.id} style={s.trackRow}>
                        <TouchableOpacity
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
                          onPress={() => {
                            if (isPrev) { try { player.pause(); } catch {} setPreviewTrack(null); }
                            else setPreviewTrack(tr);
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
                        <TouchableOpacity
                          style={[s.sendBtn, { backgroundColor: BRAND }]}
                          onPress={async () => {
                            if (myUid) await recordRecentTrack(myUid, tr);
                            onSendMusic(tr);
                            closeSafe();
                          }}
                        >
                          <Ionicons name="send" size={14} color={BRAND_TEXT} />
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </ScrollView>
              )}
              <Text style={{ color: c.muted, fontSize: 10, fontWeight: '700', textAlign: 'right', marginTop: 4 }}>
                {musicFilter === 'original' ? 'Creator Original Audios' : 'Free Open Catalog via Audius'}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, height: '68%' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  tabBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  subTab: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  inp: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gifTile: { width: '31.5%', borderRadius: 10, overflow: 'hidden', backgroundColor: '#111' },
  flCard: { width: '23%', paddingVertical: 10, borderRadius: 12, alignItems: 'center', gap: 4 },
  flPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  trackRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 6 },
  art: { width: 42, height: 42, borderRadius: 8 },
  sendBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});

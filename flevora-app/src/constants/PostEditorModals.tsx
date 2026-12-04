import React, { useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, TextInput, ScrollView, FlatList,
  Image, Switch, StyleSheet, Dimensions, Pressable,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { ASPECT_RATIOS, MediaSlide, POST_FILTERS, PhotoTagCoord, getAspectHeightRatio } from './postCreationSystem';

const W = Dimensions.get('window').width;

function EditorVideo({ uri, muted }: { uri: string; muted: boolean }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.muted = muted; p.play(); });
  React.useEffect(() => { player.muted = muted; }, [muted, player]);
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls />;
}

export function EditCoverModal({
  visible, slide, onUpdate, onClose,
}: {
  visible: boolean; slide?: MediaSlide; onUpdate: (patch: Partial<MediaSlide>) => void; onClose: () => void;
}) {
  if (!visible || !slide) return null;
  const pickFromRoll = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [9, 16], quality: 0.85 });
    if (!res.canceled && res.assets[0]) onUpdate({ coverUri: res.assets[0].uri });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: '#000' }]}>
        <View style={[s.hdr, { borderBottomColor: '#222' }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color="#fff" /></TouchableOpacity>
          <Text style={[s.title, { color: '#fff' }]}>Edit cover</Text>
          <TouchableOpacity onPress={onClose}><Text style={{ color: '#60A5FA', fontWeight: '800', fontSize: 15 }}>Done</Text></TouchableOpacity>
        </View>
        <Text style={{ color: '#9CA3AF', fontSize: 12, textAlign: 'center', marginTop: 10 }}>
          Select a cover image from your video or camera roll.
        </Text>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: 220, height: 360, borderRadius: 16, overflow: 'hidden', backgroundColor: '#111', borderWidth: 1, borderColor: '#333' }}>
            {slide.coverUri ? (
              <Image source={{ uri: slide.coverUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : slide.type === 'video' ? (
              <EditorVideo uri={slide.uri} muted />
            ) : (
              <Image source={{ uri: slide.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            )}
          </View>
        </View>
        {slide.type === 'video' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 20, marginBottom: 14 }}>
            {[0, 2, 5, 10].map((sec) => {
              const active = !slide.coverUri && (slide.coverSec || 0) === sec;
              return (
                <TouchableOpacity
                  key={sec}
                  onPress={() => onUpdate({ coverUri: undefined, coverSec: sec })}
                  style={[s.chip, { backgroundColor: active ? BRAND : '#1F2937', borderWidth: 1.5, borderColor: active ? BRAND : '#374151' }]}
                >
                  <Text style={{ color: active ? BRAND_TEXT : '#fff', fontWeight: '800', fontSize: 12 }}>Frame {sec}s</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
        <View style={{ padding: 16, paddingBottom: 30 }}>
          <TouchableOpacity onPress={pickFromRoll} style={{ backgroundColor: '#3B82F6', paddingVertical: 14, borderRadius: 12, alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>Add from camera roll</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

export function PhotoVideoEditorModal({
  visible, slides, setSlides, aspectRatio, setAspectRatio,
  users = [], myUid = '', photoTags = [], setPhotoTags, onClose,
}: {
  visible: boolean; slides: MediaSlide[]; setSlides: (fn: (p: MediaSlide[]) => MediaSlide[]) => void;
  aspectRatio: string; setAspectRatio: (r: string) => void;
  users?: any[]; myUid?: string; photoTags?: PhotoTagCoord[]; setPhotoTags?: (fn: (p: PhotoTagCoord[]) => PhotoTagCoord[]) => void;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [idx, setIdx] = useState(0);
  const [tagPoint, setTagPoint] = useState<{ x: number; y: number } | null>(null);
  const [tagQuery, setTagQuery] = useState('');

  if (!visible || !slides.length) return null;
  const cur = slides[idx] || slides[0];
  const ratioObj = ASPECT_RATIOS.find((a) => a.key === aspectRatio) || ASPECT_RATIOS[0];
  const boxH = W * ratioObj.ratio;
  const filterTint = POST_FILTERS.find((f) => f.name === cur.filter)?.tint || 'transparent';
  const curTags = (photoTags || []).filter((t) => t.slideIdx === idx);

  const updateCur = (patch: Partial<MediaSlide>) => {
    setSlides((prev) => prev.map((sl, i) => (i === idx ? { ...sl, ...patch } : sl)));
  };

  const moveSlide = (dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setIdx(target);
  };

  const pickCustomCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [9, 16], quality: 0.8 });
    if (!res.canceled && res.assets[0]) updateCur({ coverUri: res.assets[0].uri });
  };

  const filteredTagUsers = (users || [])
    .filter((u) => u.id !== myUid && (u.username || '').toLowerCase().includes(tagQuery.trim().toLowerCase()))
    .slice(0, 12);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Edit ({idx + 1}/{slides.length})</Text>
          <TouchableOpacity onPress={onClose}><Text style={{ color: BRAND, fontWeight: '800', fontSize: 15 }}>Done</Text></TouchableOpacity>
        </View>

        <View style={{ width: W, height: boxH, maxHeight: W * 1.4, backgroundColor: '#000', alignSelf: 'center', overflow: 'hidden' }}>
          {cur.type === 'video' ? (
            <EditorVideo uri={cur.uri} muted={cur.muted} />
          ) : (
            <Pressable
              style={{ width: '100%', height: '100%' }}
              onPress={(e) => {
                if (!setPhotoTags) return;
                const nx = Math.min(0.92, Math.max(0.08, e.nativeEvent.locationX / W));
                const ny = Math.min(0.92, Math.max(0.08, e.nativeEvent.locationY / Math.min(boxH, W * 1.4)));
                setTagPoint({ x: nx, y: ny });
              }}
            >
              <Image
                source={{ uri: cur.uri }}
                style={{
                  width: '100%', height: '100%',
                  transform: [{ rotate: `${cur.rotate}deg` }, { scaleX: cur.flip ? -1 : 1 }],
                }}
                resizeMode="cover"
              />
            </Pressable>
          )}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: filterTint }]} pointerEvents="none" />

          {cur.type === 'image' && curTags.map((tg) => (
            <TouchableOpacity
              key={`${tg.uid}_${tg.slideIdx}`}
              onPress={() => setPhotoTags?.((p) => p.filter((x) => !(x.uid === tg.uid && x.slideIdx === tg.slideIdx)))}
              style={[s.tagPill, { left: `${Math.round(tg.x * 100)}%`, top: `${Math.round(tg.y * 100)}%` }]}
            >
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>@{tg.username} ✕</Text>
            </TouchableOpacity>
          ))}
        </View>

        {cur.type === 'image' && !!setPhotoTags && (
          <Text style={{ color: c.muted, fontSize: 11, textAlign: 'center', marginTop: 4 }}>
            Tap anywhere on the photo to tag a person • Tap a tag to remove
          </Text>
        )}

        <ScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {ASPECT_RATIOS.map((ar) => (
              <TouchableOpacity key={ar.key} onPress={() => setAspectRatio(ar.key)} style={[s.chip, { backgroundColor: aspectRatio === ar.key ? BRAND : c.input }]}>
                <Text style={{ color: aspectRatio === ar.key ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>{ar.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {cur.type === 'image' ? (
              <>
                <TouchableOpacity onPress={() => updateCur({ rotate: (cur.rotate + 90) % 360 })} style={[s.chip, { backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>↻ Rotate</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => updateCur({ flip: !cur.flip })} style={[s.chip, { backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>⇄ Flip</Text></TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity onPress={() => updateCur({ muted: !cur.muted })} style={[s.chip, { backgroundColor: c.input }]}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{cur.muted ? '🔇 Muted' : '🔊 Sound On'}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={pickCustomCover} style={[s.chip, { backgroundColor: cur.coverUri ? BRAND : c.input }]}>
                  <Text style={{ color: cur.coverUri ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>{cur.coverUri ? '✓ Custom Cover' : '🖼 Pick Cover'}</Text>
                </TouchableOpacity>
                {!cur.coverUri && [0, 2, 5, 10].map((sec) => (
                  <TouchableOpacity key={sec} onPress={() => updateCur({ coverSec: sec })} style={[s.chip, { backgroundColor: (cur.coverSec || 0) === sec ? BRAND : c.input }]}>
                    <Text style={{ color: (cur.coverSec || 0) === sec ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>Frame {sec}s</Text>
                  </TouchableOpacity>
                ))}
              </>
            )}
          </View>

          {slides.length > 1 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity onPress={() => moveSlide(-1)} style={[s.chip, { backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700' }}>← Move</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => moveSlide(1)} style={[s.chip, { backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700' }}>Move →</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => { setSlides((p) => p.filter((_, i) => i !== idx)); setIdx(0); }} style={[s.chip, { backgroundColor: '#EF4444' }]}><Text style={{ color: '#fff', fontWeight: '700' }}>Remove</Text></TouchableOpacity>
            </View>
          )}

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>FILTERS</Text>
            {slides.length > 1 && (
              <TouchableOpacity onPress={() => setSlides((p) => p.map((sl) => ({ ...sl, filter: cur.filter })))}>
                <Text style={{ color: BRAND, fontWeight: '700', fontSize: 12 }}>Apply to All Slides</Text>
              </TouchableOpacity>
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {POST_FILTERS.map((f) => (
              <TouchableOpacity key={f.name} onPress={() => updateCur({ filter: f.name })} style={[s.chip, { backgroundColor: cur.filter === f.name ? BRAND : c.input }]}>
                <Text style={{ color: cur.filter === f.name ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>{f.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </ScrollView>

        <Modal visible={!!tagPoint} transparent animationType="slide" onRequestClose={() => setTagPoint(null)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
            <View style={{ backgroundColor: c.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '60%' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>Tag a Person</Text>
                <TouchableOpacity onPress={() => setTagPoint(null)}><Ionicons name="close" size={22} color={c.text} /></TouchableOpacity>
              </View>
              <TextInput value={tagQuery} onChangeText={setTagQuery} placeholder="Search @username..." placeholderTextColor={c.muted} style={[s.inp, { backgroundColor: c.input, color: c.text, marginBottom: 8 }]} />
              <FlatList
                data={filteredTagUsers}
                keyExtractor={(u) => u.id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[s.uRow, { borderBottomColor: c.border }]}
                    onPress={() => {
                      if (!tagPoint || !setPhotoTags) return;
                      setPhotoTags((prev) => [
                        ...prev.filter((x) => !(x.uid === item.id && x.slideIdx === idx)),
                        { uid: item.id, username: item.username || 'user', x: tagPoint.x, y: tagPoint.y, slideIdx: idx },
                      ]);
                      setTagPoint(null);
                      setTagQuery('');
                    }}
                  >
                    <Text style={{ color: c.text, fontWeight: '700' }}>@{item.username}</Text>
                  </TouchableOpacity>
                )}
              />
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

export function TagAndCollabModal({
  visible, users, myUid, me, taggedUids, setTaggedUids, collabUids, setCollabUids, onClose,
}: any) {
  const { c } = useTheme();
  const [mode, setMode] = useState<'tag' | 'collab'>('tag');
  const [q, setQ] = useState('');
  const blocked: string[] = Array.isArray(me?.blockedUsers) ? me.blockedUsers : [];
  const filtered = (users || []).filter(
    (u: any) => u.id !== myUid && !blocked.includes(u.id) && (u.username || '').toLowerCase().includes(q.trim().toLowerCase())
  );
  const activeList = mode === 'tag' ? taggedUids : collabUids;
  const setActiveList = mode === 'tag' ? setTaggedUids : setCollabUids;

  const toggle = (id: string) => setActiveList((p: string[]) => {
    if (p.includes(id)) return p.filter((x) => x !== id);
    if (mode === 'collab' && p.length >= 3) return p;
    return [...p, id];
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Tag & Collaborators</Text>
          <TouchableOpacity onPress={onClose}><Text style={{ color: BRAND, fontWeight: '800' }}>Done</Text></TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, padding: 12 }}>
          <TouchableOpacity onPress={() => setMode('tag')} style={[s.chip, { flex: 1, alignItems: 'center', backgroundColor: mode === 'tag' ? BRAND : c.input }]}>
            <Text style={{ color: mode === 'tag' ? BRAND_TEXT : c.text, fontWeight: '700' }}>Tag People ({taggedUids.length})</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMode('collab')} style={[s.chip, { flex: 1, alignItems: 'center', backgroundColor: mode === 'collab' ? BRAND : c.input }]}>
            <Text style={{ color: mode === 'collab' ? BRAND_TEXT : c.text, fontWeight: '700' }}>Collaborator ({collabUids.length}/3)</Text>
          </TouchableOpacity>
        </View>
        <TextInput value={q} onChangeText={setQ} placeholder="Search Flevora users..." placeholderTextColor={c.muted} style={[s.inp, { marginHorizontal: 12, backgroundColor: c.input, color: c.text }]} />
        <FlatList
          data={filtered}
          keyExtractor={(u) => u.id}
          renderItem={({ item }) => {
            const sel = activeList.includes(item.id);
            return (
              <TouchableOpacity style={[s.uRow, { borderBottomColor: c.border }]} onPress={() => toggle(item.id)}>
                <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>@{item.username}</Text>
                <Ionicons name={sel ? 'checkbox' : 'square-outline'} size={22} color={sel ? BRAND : c.muted} />
              </TouchableOpacity>
            );
          }}
        />
      </View>
    </Modal>
  );
}

export function AdvancedSettingsModal({
  visible, slides, setSlides, hideLikes, setHideLikes, hideViews, setHideViews,
  commentsOff, setCommentsOff, allowReshare, setAllowReshare,
  publishMode, setPublishMode, onOpenSchedulePicker, scheduleLabel, onClose,
}: any) {
  const { c } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>More options</Text>
          <View style={{ width: 24 }} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
          {typeof setPublishMode === 'function' && (
            <View style={{ gap: 8 }}>
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>SHARING PREFERENCES</Text>
              <View style={s.swRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>Schedule this post / reel</Text>
                  {publishMode === 'schedule' && !!scheduleLabel && (
                    <Text style={{ color: BRAND, fontSize: 12, fontWeight: '700' }}>{scheduleLabel}</Text>
                  )}
                </View>
                <Switch
                  value={publishMode === 'schedule'}
                  onValueChange={(v) => {
                    if (v) { setPublishMode('schedule'); onOpenSchedulePicker?.(); }
                    else setPublishMode('now');
                  }}
                  trackColor={{ true: BRAND }}
                />
              </View>
            </View>
          )}
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>HOW OTHERS CAN INTERACT</Text>
          {[
            ['Hide like count on this post', hideLikes, setHideLikes],
            ['Hide view count on this post', hideViews, setHideViews],
            ['Turn off commenting', commentsOff, setCommentsOff],
            ['Allow reshare & remix', allowReshare, setAllowReshare],
          ].map(([label, val, setter]: any) => (
            <View key={String(label)} style={s.swRow}>
              <Text style={{ color: c.text, fontSize: 15, flex: 1 }}>{label}</Text>
              <Switch value={Boolean(val)} onValueChange={setter} trackColor={{ true: BRAND }} />
            </View>
          ))}
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700', marginTop: 8 }}>ALT TEXT (ACCESSIBILITY)</Text>
          {(slides || []).map((sl: MediaSlide, i: number) => (
            <TextInput
              key={sl.id}
              value={sl.altText}
              onChangeText={(txt) => setSlides((p: MediaSlide[]) => p.map((x, idx) => (idx === i ? { ...x, altText: txt } : x)))}
              placeholder={`Alt text for slide #${i + 1}...`}
              placeholderTextColor={c.muted}
              style={[s.inp, { backgroundColor: c.input, color: c.text }]}
            />
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

export function PostPreviewModal({
  visible, user, slides, aspectRatio = '1:1', caption, location, audience, collabCount, onClose, onPublish,
}: any) {
  const { c } = useTheme();
  if (!visible) return null;
  const h = W * getAspectHeightRatio(aspectRatio);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Final Preview ({aspectRatio})</Text>
          <TouchableOpacity onPress={() => { onClose(); onPublish(); }}><Text style={{ color: BRAND, fontWeight: '800', fontSize: 15 }}>Share</Text></TouchableOpacity>
        </View>
        <ScrollView>
          <View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }}><Ionicons name="person" size={18} color={BRAND_TEXT} /></View>
            <View>
              <Text style={{ color: c.text, fontWeight: '800' }}>@{user?.username || 'you'}</Text>
              {!!location && <Text style={{ color: c.muted, fontSize: 12 }}>{location}</Text>}
            </View>
          </View>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
            {(slides || []).map((sl: MediaSlide) => (
              <Image key={sl.id} source={{ uri: sl.coverUri || sl.uri }} style={{ width: W, height: h, backgroundColor: '#000' }} resizeMode="cover" />
            ))}
          </ScrollView>
          <View style={{ padding: 14, gap: 6 }}>
            <Text style={{ color: c.muted, fontSize: 12 }}>Audience: {audience} {collabCount > 0 ? `• ${collabCount} pending collaborator(s)` : ''}</Text>
            {!!caption && <Text style={{ color: c.text, fontSize: 14 }}><Text style={{ fontWeight: '800' }}>@{user?.username || 'you'} </Text>{caption}</Text>}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  title: { fontSize: 16, fontWeight: '800' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  inp: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  uRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 0.5 },
  swRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tagPill: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.78)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, transform: [{ translateX: -30 }, { translateY: -12 }] },
});

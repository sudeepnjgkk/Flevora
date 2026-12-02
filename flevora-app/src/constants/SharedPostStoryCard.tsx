import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BRAND, useTheme } from './theme';
import { useLang } from './i18n';
import { storyT } from './storiesCapabilities';

const W = Dimensions.get('window').width;
const CARD_W = Math.min(280, Math.round(W * 0.72));

export type SharedPostRef = {
  id: string;
  uid: string;
  username: string;
  userAvatar?: string;
  mediaType?: string;
  isReel?: boolean;
  thumbUrl?: string;
  caption?: string;
  slideCount?: number;
};

export function SharedPostStoryCard({
  sharedPost,
  unavailable = false,
  onPress,
}: {
  sharedPost: SharedPostRef;
  unavailable?: boolean;
  onPress?: () => void;
}) {
  const { c } = useTheme();
  const { lang } = useLang();
  const L = storyT(lang);

  if (unavailable) {
    return (
      <View style={[s.card, { backgroundColor: c.card, borderColor: c.border, padding: 18, alignItems: 'center', gap: 8 }]}>
        <Ionicons name="lock-closed-outline" size={32} color={c.muted} />
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 13, textAlign: 'center' }}>{L.contentUnavailable}</Text>
      </View>
    );
  }

  const isVideo = sharedPost.isReel || sharedPost.mediaType === 'video';
  const Container: any = onPress ? TouchableOpacity : View;

  return (
    <Container
      activeOpacity={0.92}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${isVideo ? L.sharedReel : L.sharedPost} by @${sharedPost.username}`}
      style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}
    >
      <View style={s.head}>
        {sharedPost.userAvatar ? (
          <Image source={{ uri: sharedPost.userAvatar }} style={s.av} />
        ) : (
          <View style={[s.av, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
            <Text style={{ color: '#111', fontWeight: '800', fontSize: 11 }}>{(sharedPost.username || 'U')[0].toUpperCase()}</Text>
          </View>
        )}
        <Text style={[s.uname, { color: c.text }]} numberOfLines={1}>@{sharedPost.username || 'user'}</Text>
        <View style={[s.typePill, { backgroundColor: c.input }]}>
          <Ionicons name={isVideo ? 'play-circle' : 'image'} size={12} color={c.text} />
          <Text style={{ color: c.text, fontSize: 10, fontWeight: '800' }}>{isVideo ? 'Reel' : 'Post'}</Text>
        </View>
      </View>

      <View style={s.mediaBox}>
        {sharedPost.thumbUrl ? (
          <Image source={{ uri: sharedPost.thumbUrl }} style={s.thumb} resizeMode="cover" />
        ) : (
          <View style={[s.thumb, { backgroundColor: c.input, justifyContent: 'center', alignItems: 'center' }]}>
            <Ionicons name="image-outline" size={34} color={c.muted} />
          </View>
        )}
        {isVideo && (
          <View style={s.playBadge}><Ionicons name="play" size={18} color="#fff" /></View>
        )}
        {(sharedPost.slideCount || 0) > 1 && (
          <View style={s.slideBadge}><Ionicons name="copy-outline" size={12} color="#fff" /><Text style={s.slideTxt}>1/{sharedPost.slideCount}</Text></View>
        )}
      </View>

      <View style={s.foot}>
        {!!sharedPost.caption && (
          <Text style={{ color: c.text, fontSize: 12 }} numberOfLines={2}>
            <Text style={{ fontWeight: '700' }}>@{sharedPost.username} </Text>
            {sharedPost.caption}
          </Text>
        )}
        <Text style={{ color: c.muted, fontSize: 11, fontWeight: '600', marginTop: sharedPost.caption ? 4 : 0 }}>
          {L.tapToViewPost}
        </Text>
      </View>
    </Container>
  );
}

const s = StyleSheet.create({
  card: { width: CARD_W, borderRadius: 18, borderWidth: 1, overflow: 'hidden', elevation: 8, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 },
  av: { width: 24, height: 24, borderRadius: 12 },
  uname: { flex: 1, fontWeight: '800', fontSize: 12 },
  typePill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 10 },
  mediaBox: { width: '100%', height: CARD_W * 1.05, backgroundColor: '#111', position: 'relative' },
  thumb: { width: '100%', height: '100%' },
  playBadge: { position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.6)', padding: 6, borderRadius: 16 },
  slideBadge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 10 },
  slideTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
  foot: { paddingHorizontal: 10, paddingVertical: 8 },
});

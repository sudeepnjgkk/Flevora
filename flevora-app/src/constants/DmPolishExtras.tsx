import React, { useEffect, useRef } from 'react';
import {
  View, Text, Modal, TouchableOpacity, Image, Animated, PanResponder, StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../config';

export type DmChatTheme = {
  id: string;
  name: string;
  accent: string;
  wallpaperLight: string;
  wallpaperDark: string;
};

export const DM_CHAT_THEMES: DmChatTheme[] = [
  { id: 'default', name: 'Flevora Purple', accent: '#8B5CF6', wallpaperLight: '', wallpaperDark: '' },
  { id: 'ocean', name: 'Ocean Breeze', accent: '#0EA5E9', wallpaperLight: '#E0F2FE', wallpaperDark: '#0C2336' },
  { id: 'rose', name: 'Soft Rose', accent: '#EC4899', wallpaperLight: '#FCE7F3', wallpaperDark: '#2E1023' },
  { id: 'emerald', name: 'Mint Aura', accent: '#10B981', wallpaperLight: '#D1FAE5', wallpaperDark: '#092B22' },
  { id: 'sunset', name: 'Warm Sunset', accent: '#F97316', wallpaperLight: '#FFEDD5', wallpaperDark: '#2E1A0D' },
  { id: 'midnight', name: 'Midnight Indigo', accent: '#6366F1', wallpaperLight: '#E0E7FF', wallpaperDark: '#171738' },
  { id: 'lemon', name: 'Flevora Neon', accent: '#65A30D', wallpaperLight: '#F7FEE7', wallpaperDark: '#1C260B' },
];

const themeKey = (uid: string, chatId: string) => `flevora_chat_theme_${uid}_${chatId}`;

export async function loadPersonalChatTheme(uid: string, chatId: string, me?: any): Promise<DmChatTheme> {
  const fromDoc = me?.chatThemes?.[chatId];
  if (fromDoc) {
    const found = DM_CHAT_THEMES.find((t) => t.id === fromDoc);
    if (found) return found;
  }
  try {
    const raw = await AsyncStorage.getItem(themeKey(uid, chatId));
    const found = DM_CHAT_THEMES.find((t) => t.id === raw);
    if (found) return found;
  } catch {}
  return DM_CHAT_THEMES[0];
}

export async function savePersonalChatTheme(uid: string, chatId: string, themeId: string): Promise<DmChatTheme> {
  const theme = DM_CHAT_THEMES.find((t) => t.id === themeId) || DM_CHAT_THEMES[0];
  await AsyncStorage.setItem(themeKey(uid, chatId), theme.id).catch(() => {});
  if (uid && chatId) {
    await updateDoc(doc(db, 'users', uid), { [`chatThemes.${chatId}`]: theme.id }).catch(() => {});
  }
  return theme;
}

export function SwipeableMessageRow({
  mine,
  onSwipeReply,
  children,
}: {
  mine: boolean;
  onSwipeReply: () => void;
  children: React.ReactNode;
}) {
  const tx = useRef(new Animated.Value(0)).current;
  const triggered = useRef(false);
  const cbRef = useRef(onSwipeReply);
  cbRef.current = onSwipeReply;

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        const horiz = Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5;
        if (!horiz) return false;
        return mine ? g.dx < -10 : g.dx > 10;
      },
      onPanResponderMove: (_, g) => {
        const clamped = mine ? Math.max(-64, Math.min(0, g.dx)) : Math.min(64, Math.max(0, g.dx));
        tx.setValue(clamped);
        if (!triggered.current && Math.abs(clamped) >= 42) {
          triggered.current = true;
        }
      },
      onPanResponderRelease: () => {
        const shouldReply = triggered.current;
        triggered.current = false;
        Animated.spring(tx, { toValue: 0, friction: 6, tension: 180, useNativeDriver: true }).start();
        if (shouldReply) cbRef.current?.();
      },
      onPanResponderTerminate: () => {
        triggered.current = false;
        Animated.spring(tx, { toValue: 0, useNativeDriver: true }).start();
      },
    })
  ).current;

  const iconOpacity = tx.interpolate({ inputRange: [-55, -18, 0, 18, 55], outputRange: [1, 0.3, 0, 0.3, 1], extrapolate: 'clamp' });

  return (
    <View style={{ position: 'relative', justifyContent: 'center' }} {...pan.panHandlers}>
      <Animated.View pointerEvents="none" style={[s.replyCue, mine ? { right: 12 } : { left: 12 }, { opacity: iconOpacity }]}>
        <Ionicons name="arrow-undo" size={18} color="#9CA3AF" />
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: tx }] }}>{children}</Animated.View>
    </View>
  );
}

export function TypingBubbleRow({ label, cardBg, borderCol, textCol }: { label: string; cardBg: string; borderCol: string; textCol: string }) {
  const pulse = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 480, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.35, duration: 480, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={{ alignItems: 'flex-start', marginBottom: 10 }}>
      <Animated.View style={[s.typingPill, { backgroundColor: cardBg, borderColor: borderCol, opacity: pulse }]}>
        <Ionicons name="ellipsis-horizontal" size={18} color={textCol} />
        <Text style={{ color: textCol, fontSize: 12, fontWeight: '600' }}>{label}</Text>
      </Animated.View>
    </View>
  );
}

export function ViewOnceMediaModal({
  visible,
  uri,
  mediaType,
  onClose,
}: {
  visible: boolean;
  uri: string;
  mediaType: 'image' | 'video';
  onClose: () => void;
}) {
  const player = useVideoPlayer(visible && mediaType === 'video' ? uri : '', (p) => {
    p.loop = false;
    if (visible && mediaType === 'video') p.play();
  });

  if (!visible || !uri) return null;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={s.voWrap}>
        <View style={s.voTop}>
          <View style={s.voBadge}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>1 • View Once</Text></View>
          <TouchableOpacity onPress={onClose} style={s.voClose}><Ionicons name="close" size={26} color="#fff" /></TouchableOpacity>
        </View>
        {mediaType === 'video' ? (
          <VideoView player={player} style={{ flex: 1, width: '100%' }} contentFit="contain" nativeControls={false} />
        ) : (
          <Image source={{ uri }} style={{ flex: 1, width: '100%' }} resizeMode="contain" />
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  replyCue: { position: 'absolute', zIndex: 1 },
  typingPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  voWrap: { flex: 1, backgroundColor: '#000' },
  voTop: { position: 'absolute', top: 46, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 20 },
  voBadge: { backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  voClose: { backgroundColor: 'rgba(0,0,0,0.65)', padding: 6, borderRadius: 20 },
});

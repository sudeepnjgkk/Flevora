import React, { useRef, useState } from 'react';
import {
  View, Text, ScrollView, Dimensions, StyleSheet, Animated, Alert, TouchableOpacity,
} from 'react-native';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND } from './theme';

const W = Dimensions.get('window').width;

export type CaptionToken =
  | { type: 'text'; value: string }
  | { type: 'mention'; value: string; username: string }
  | { type: 'hashtag'; value: string; tag: string };

// Deterministic tokenizer: preserves whitespace/emojis/Hindi, ignores emails & URL #fragments
export function tokenizeCaption(raw: string): CaptionToken[] {
  const input = typeof raw === 'string' ? raw : String(raw || '');
  if (!input) return [];
  const regex = /(^|[\s(\[{"'])((?:@[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*)|(?:#[a-zA-Z0-9_\u0900-\u097F]+))/g;
  const tokens: CaptionToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    const prefix = match[1] || '';
    const tokenStr = match[2];
    const tokenStart = match.index + prefix.length;
    if (tokenStart > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, tokenStart) });
    }
    if (tokenStr.startsWith('@')) {
      tokens.push({ type: 'mention', value: tokenStr, username: tokenStr.slice(1).toLowerCase() });
    } else {
      tokens.push({ type: 'hashtag', value: tokenStr, tag: tokenStr.toLowerCase() });
    }
    lastIndex = tokenStart + tokenStr.length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return tokens;
}

export function RichCaption({
  authorUsername,
  caption,
  userMap,
  onOpenUser,
  onOpenTag,
}: {
  authorUsername: string;
  caption: string;
  userMap: Record<string, any>;
  onOpenUser: (uid: string) => void;
  onOpenTag: (tag: string) => void;
}) {
  const { c, isDark } = useTheme();
  const navLockRef = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const tokens = tokenizeCaption(caption);
  const linkColor = isDark ? BRAND : (c.accentText || '#2563EB');
  const rawStr = typeof caption === 'string' ? caption : String(caption || '');
  const isLong = rawStr.length > 85 || rawStr.includes('\n');

  const handleMentionPress = async (username: string) => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    try {
      const cached = Object.values(userMap || {}).find(
        (u: any) => String(u?.username || '').toLowerCase() === username
      );
      if (cached) {
        if (['deleted', 'suspended', 'deactivated', 'banned'].includes(cached.status)) {
          Alert.alert('Unavailable', 'This account is no longer available.');
        } else {
          onOpenUser(cached.id);
        }
        return;
      }
      const snap = await getDocs(query(collection(db, 'users'), where('username', '==', username), limit(1)));
      if (snap.empty) {
        Alert.alert('User Not Found', `@${username} does not exist or was deleted.`);
        return;
      }
      const docData = snap.docs[0].data() || {};
      if (['deleted', 'suspended', 'deactivated', 'banned'].includes(docData.status)) {
        Alert.alert('Unavailable', 'This account is no longer available.');
        return;
      }
      onOpenUser(snap.docs[0].id);
    } catch {
      Alert.alert('Error', 'Could not open profile right now.');
    } finally {
      setTimeout(() => { navLockRef.current = false; }, 400);
    }
  };

  const handleTagPress = (tag: string) => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    onOpenTag(tag);
    setTimeout(() => { navLockRef.current = false; }, 400);
  };

  return (
    <View style={{ marginTop: 3 }}>
      <Text style={{ color: c.text, lineHeight: 19 }} numberOfLines={expanded ? undefined : 2}>
        <Text style={{ fontWeight: '700' }}>@{authorUsername} </Text>
        {tokens.map((tk, idx) => {
          if (tk.type === 'mention') {
            return (
              <Text
                key={`m_${idx}`}
                accessibilityRole="link"
                accessibilityLabel={`Open profile ${tk.value}`}
                style={{ color: linkColor, fontWeight: '700' }}
                onPress={() => handleMentionPress(tk.username)}
              >
                {tk.value}
              </Text>
            );
          }
          if (tk.type === 'hashtag') {
            return (
              <Text
                key={`h_${idx}`}
                accessibilityRole="link"
                accessibilityLabel={`Explore hashtag ${tk.value}`}
                style={{ color: linkColor, fontWeight: '700' }}
                onPress={() => handleTagPress(tk.tag)}
              >
                {tk.value}
              </Text>
            );
          }
          return <Text key={`t_${idx}`}>{tk.value}</Text>;
        })}
      </Text>
      {isLong && (
        <TouchableOpacity onPress={() => setExpanded((v) => !v)} hitSlop={6} style={{ alignSelf: 'flex-start', marginTop: 2 }}>
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>
            {expanded ? 'less' : '... more'}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function HomeCarousel({
  mediaArr,
  renderSlide,
}: {
  mediaArr: string[];
  renderSlide: (uri: string, idx: number) => React.ReactNode;
}) {
  const { c, isDark } = useTheme();
  const [activeIdx, setActiveIdx] = useState(0);
  const scrollX = useRef(new Animated.Value(0)).current;
  const total = mediaArr.length;

  const updateIndexFromOffset = (x: number) => {
    const next = Math.max(0, Math.min(total - 1, Math.round(x / W)));
    if (next !== activeIdx) setActiveIdx(next);
  };

  // Visible 5-dot sliding window for long carousels
  const maxDots = 5;
  let startDot = 0;
  if (total > maxDots) {
    startDot = Math.max(0, Math.min(total - maxDots, activeIdx - 2));
  }
  const visibleIndices = Array.from({ length: Math.min(total, maxDots) }, (_, i) => startDot + i);
  const activeDotColor = isDark ? BRAND : '#3B82F6';

  return (
    <View>
      <View style={{ position: 'relative' }}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
            useNativeDriver: false,
            listener: (e: any) => updateIndexFromOffset(e?.nativeEvent?.contentOffset?.x || 0),
          })}
          onMomentumScrollEnd={(e) => updateIndexFromOffset(e.nativeEvent.contentOffset.x)}
        >
          {mediaArr.map((uri, idx) => renderSlide(uri, idx))}
        </ScrollView>

        {total > 1 && (
          <View
            pointerEvents="none"
            accessibilityLabel={`Slide ${activeIdx + 1} of ${total}`}
            style={styles.counterBadge}
          >
            <Text style={styles.counterTxt}>{activeIdx + 1}/{total}</Text>
          </View>
        )}
      </View>

      {total > 1 && (
        <View style={styles.dotsRow} accessibilityLabel={`Page ${activeIdx + 1} of ${total}`}>
          {visibleIndices.map((idx) => {
            const inputRange = [(idx - 1) * W, idx * W, (idx + 1) * W];
            const scale = scrollX.interpolate({ inputRange, outputRange: [0.85, 1.35, 0.85], extrapolate: 'clamp' });
            const opacity = scrollX.interpolate({ inputRange, outputRange: [0.4, 1, 0.4], extrapolate: 'clamp' });
            const isActive = idx === activeIdx;
            return (
              <Animated.View
                key={`dot_${idx}`}
                style={[
                  styles.dot,
                  {
                    backgroundColor: isActive ? activeDotColor : c.muted,
                    opacity,
                    transform: [{ scale }],
                  },
                ]}
              />
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  counterBadge: {
    position: 'absolute', top: 12, right: 12,
    backgroundColor: 'rgba(17, 24, 39, 0.72)',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, zIndex: 25,
  },
  counterTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  dotsRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingTop: 8, paddingBottom: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});

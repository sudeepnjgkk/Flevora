import React, { useEffect, useRef, useState } from 'react';
import { Animated, TouchableOpacity, Pressable, View, StyleSheet, AccessibilityInfo, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from './theme';

const INSTA_HEART_COLORS = ['#FF2A7A', '#E1306C', '#FF4D6D', '#FF6B35'];

export function AnimatedLikeButton({
  liked,
  onPress,
  size = 25,
  inactiveColor,
}: {
  liked: boolean;
  onPress: () => void;
  size?: number;
  inactiveColor?: string;
}) {
  const { c } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const prevLiked = useRef(liked);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);

  useEffect(() => {
    if (prevLiked.current !== liked && !reduceMotion) {
      scale.setValue(liked ? 0.72 : 0.88);
      Animated.spring(scale, {
        toValue: 1,
        friction: 4,
        tension: 220,
        useNativeDriver: true,
      }).start();
    }
    prevLiked.current = liked;
  }, [liked, reduceMotion, scale]);

  return (
    <TouchableOpacity
      onPress={() => onPress?.()}
      activeOpacity={0.75}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      accessibilityRole="button"
      accessibilityLabel={liked ? 'Unlike' : 'Like'}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons
          name={liked ? 'heart' : 'heart-outline'}
          size={size}
          color={liked ? '#FF3040' : (inactiveColor || c.text)}
        />
      </Animated.View>
    </TouchableOpacity>
  );
}

type HeartBurstItem = {
  id: number;
  x: number;
  y: number;
  tilt: string;
  color: string;
  scale: Animated.Value;
  opacity: Animated.Value;
  translateY: Animated.Value;
};

export function DoubleTapHeartOverlay({
  onDoubleTap,
  onSingleTap,
  onLongPress,
  delayLongPress = 450,
  disabled = false,
  children,
  style,
}: {
  onDoubleTap: () => void;
  onSingleTap?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  disabled?: boolean;
  children: React.ReactNode;
  style?: any;
}) {
  const lastTapRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const burstIdRef = useRef(0);
  const [bursts, setBursts] = useState<HeartBurstItem[]>([]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const spawnHeartAt = (x: number, y: number) => {
    const id = ++burstIdRef.current;
    const scale = new Animated.Value(0.25);
    const opacity = new Animated.Value(0);
    const translateY = new Animated.Value(0);
    const tiltDeg = (id % 2 === 0 ? 1 : -1) * (8 + (id % 9));
    const color = INSTA_HEART_COLORS[id % INSTA_HEART_COLORS.length];

    setBursts((prev) => [...prev.slice(-4), { id, x, y, tilt: `${tiltDeg}deg`, color, scale, opacity, translateY }]);

    Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 70, useNativeDriver: true }),
        Animated.delay(260),
        Animated.timing(opacity, { toValue: 0, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
      Animated.sequence([
        Animated.spring(scale, { toValue: 1.18, friction: 4, tension: 210, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 0.96, friction: 6, tension: 140, useNativeDriver: true }),
      ]),
      Animated.timing(translateY, {
        toValue: -46,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    });
  };

  const handlePress = (e: any) => {
    if (disabled) return;
    const { locationX, locationY } = e?.nativeEvent || {};
    const now = Date.now();
    if (now - lastTapRef.current < 270) {
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
      lastTapRef.current = 0;
      if (typeof locationX === 'number' && typeof locationY === 'number') {
        spawnHeartAt(locationX, locationY);
      }
      onDoubleTap?.();
    } else {
      lastTapRef.current = now;
      if (onSingleTap) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          onSingleTap();
        }, 270);
      }
    }
  };

  return (
    <Pressable onPress={handlePress} onLongPress={disabled ? undefined : onLongPress} delayLongPress={delayLongPress} style={[styles.wrap, style]}>
      {children}
      {bursts.map((b) => (
        <Animated.View
          key={b.id}
          pointerEvents="none"
          style={[
            styles.tapHeart,
            {
              left: b.x - 46,
              top: b.y - 46,
              opacity: b.opacity,
              transform: [{ translateY: b.translateY }, { scale: b.scale }, { rotate: b.tilt }],
            },
          ]}
        >
          <Ionicons name="heart" size={92} color={b.color} />
        </Animated.View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', justifyContent: 'center' },
  tapHeart: { position: 'absolute', width: 92, height: 92, justifyContent: 'center', alignItems: 'center', zIndex: 35, elevation: 35 },
});

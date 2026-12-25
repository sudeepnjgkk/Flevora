import React, { useEffect, useRef, useState } from 'react';
import {
  Animated, TouchableOpacity, Pressable, StyleSheet, AccessibilityInfo,
  GestureResponderEvent, Easing, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Stop, Path } from 'react-native-svg';
import { useTheme } from './theme';

const HEART_PALETTES: [string, string][] = [
  ['#FF2D75', '#FF6B4A'],
  ['#D6249F', '#7B2FF7'],
  ['#FF512F', '#F09819'],
  ['#FF1744', '#FF5287'],
  ['#C837AB', '#FF543E'],
];

const HEART_SIZE = 92;

interface HeartParticle {
  id: number;
  x: number;
  y: number;
  tiltDeg: number;
  driftX: number;
  colors: [string, string];
  scale: Animated.Value;
  translateY: Animated.Value;
  translateX: Animated.Value;
  opacity: Animated.Value;
}

function GradientHeart({ colors, id, size = HEART_SIZE }: { colors: [string, string]; id: number; size?: number }) {
  const gradId = `fhg_${id}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor={colors[0]} />
          <Stop offset="100%" stopColor={colors[1]} />
        </LinearGradient>
      </Defs>
      <Path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        fill={`url(#${gradId})`}
      />
    </Svg>
  );
}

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
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);

  const triggerPress = (e?: GestureResponderEvent) => {
    e?.stopPropagation?.();
    if (!reduceMotion) {
      scale.setValue(liked ? 0.78 : 0.7);
      Animated.sequence([
        Animated.spring(scale, {
          toValue: liked ? 1 : 1.32,
          friction: 4,
          tension: 260,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          friction: 5,
          tension: 220,
          useNativeDriver: true,
        }),
      ]).start();
    }
    onPress?.();
  };

  return (
    <View onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false}>
      <TouchableOpacity
        onPressIn={(e) => e?.stopPropagation?.()}
        onPress={triggerPress}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
        accessibilityLabel={liked ? 'Unlike' : 'Like'}
      >
        <Animated.View style={{ transform: [{ scale }] }}>
          <Ionicons
            name={liked ? 'heart' : 'heart-outline'}
            size={size}
            color={liked ? '#FF2D55' : (inactiveColor || c.text)}
          />
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
}

export function DoubleTapHeartOverlay({
  onDoubleTap,
  onSingleTap,
  children,
  style,
}: {
  onDoubleTap: () => void;
  onSingleTap?: () => void;
  children: React.ReactNode;
  style?: any;
}) {
  const lastTapRef = useRef(0);
  const lastDoubleTapRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idCounter = useRef(1);
  const paletteIdx = useRef(0);
  const mountedRef = useRef(true);
  const [hearts, setHearts] = useState<HeartParticle[]>([]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const spawnHeart = (x: number, y: number) => {
    const id = idCounter.current++;
    const colors = HEART_PALETTES[paletteIdx.current % HEART_PALETTES.length];
    paletteIdx.current += 1;
    const tiltDeg = (Math.random() * 30 - 15);
    const driftX = (Math.random() * 34 - 17);

    const particle: HeartParticle = {
      id,
      x,
      y,
      tiltDeg,
      driftX,
      colors,
      scale: new Animated.Value(0.2),
      translateY: new Animated.Value(0),
      translateX: new Animated.Value(0),
      opacity: new Animated.Value(1),
    };

    setHearts((prev) => [...prev.slice(-5), particle]);

    Animated.parallel([
      Animated.sequence([
        Animated.spring(particle.scale, {
          toValue: 1.16,
          friction: 4.5,
          tension: 210,
          useNativeDriver: true,
        }),
        Animated.spring(particle.scale, {
          toValue: 0.96,
          friction: 6,
          tension: 180,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(particle.translateY, {
        toValue: -92,
        duration: 760,
        delay: 110,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(particle.translateX, {
        toValue: driftX,
        duration: 760,
        delay: 110,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(particle.opacity, {
        toValue: 0,
        duration: 300,
        delay: 520,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(() => {
      if (mountedRef.current) {
        setHearts((prev) => prev.filter((h) => h.id !== id));
      }
    });
  };

  const handlePress = (e: GestureResponderEvent) => {
    const now = Date.now();
    const { locationX, locationY } = e.nativeEvent;

    if (now - lastTapRef.current < 320 || now - lastDoubleTapRef.current < 280) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      lastTapRef.current = 0;
      lastDoubleTapRef.current = now;
      spawnHeart(locationX, locationY);
      onDoubleTap?.();
    } else {
      lastTapRef.current = now;
      if (onSingleTap) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          if (Date.now() - lastDoubleTapRef.current < 480) return;
          onSingleTap();
        }, 320);
      }
    }
  };

  return (
    <Pressable onPress={handlePress} style={[styles.wrap, style]}>
      {children}
      {hearts.map((h) => (
        <Animated.View
          key={h.id}
          pointerEvents="none"
          style={[
            styles.floatingHeart,
            {
              left: h.x - HEART_SIZE / 2,
              top: h.y - HEART_SIZE / 2,
              opacity: h.opacity,
              transform: [
                { translateX: h.translateX },
                { translateY: h.translateY },
                { rotate: `${h.tiltDeg}deg` },
                { scale: h.scale },
              ],
            },
          ]}
        >
          <GradientHeart id={h.id} colors={h.colors} size={HEART_SIZE} />
        </Animated.View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', justifyContent: 'center', overflow: 'visible' },
  floatingHeart: {
    position: 'absolute',
    width: HEART_SIZE,
    height: HEART_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 30,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});

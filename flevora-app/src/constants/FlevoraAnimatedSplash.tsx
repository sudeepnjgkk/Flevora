import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, Easing, Modal, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Svg, { Path } from 'react-native-svg';
import { BRAND, BRAND_TEXT } from './theme';

const { width: SCREEN_W } = Dimensions.get('window');
const LOGO_SIZE = 152;

interface Props {
  isReady: boolean;
  onFinish: () => void;
}

export function FlevoraAnimatedSplash({ isReady, onFinish }: Props) {
  const topLeftX = useRef(new Animated.Value(-SCREEN_W * 0.72)).current;
  const bottomRightX = useRef(new Animated.Value(SCREEN_W * 0.72)).current;
  const topOpacity = useRef(new Animated.Value(0)).current;
  const bottomOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(1)).current;
  const wordOpacity = useRef(new Animated.Value(0)).current;
  const wordY = useRef(new Animated.Value(12)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const overlayScale = useRef(new Animated.Value(1)).current;

  const animDoneRef = useRef(false);
  const readyRef = useRef(isReady);
  const exitingRef = useRef(false);
  const mountedRef = useRef(true);
  readyRef.current = isReady;

  const tryExit = (force = false) => {
    if (exitingRef.current) return;
    if (!force && (!animDoneRef.current || !readyRef.current)) return;
    exitingRef.current = true;
    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(overlayScale, {
        toValue: 1.06,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      if (mountedRef.current) onFinish?.();
    });
  };

  useEffect(() => {
    mountedRef.current = true;

    const anim = Animated.sequence([
      Animated.parallel([
        Animated.timing(topOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(bottomOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(topLeftX, {
          toValue: 0,
          tension: 62,
          friction: 9,
          useNativeDriver: true,
        }),
        Animated.spring(bottomRightX, {
          toValue: 0,
          tension: 62,
          friction: 9,
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.sequence([
          Animated.timing(logoScale, {
            toValue: 1.06,
            duration: 130,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.spring(logoScale, {
            toValue: 1,
            tension: 140,
            friction: 10,
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(wordOpacity, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(wordY, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(460),
    ]);

    anim.start(() => {
      animDoneRef.current = true;
      tryExit();
    });

    const safetyTimer = setTimeout(() => {
      tryExit(true);
    }, 2600);

    return () => {
      mountedRef.current = false;
      clearTimeout(safetyTimer);
      anim.stop();
    };
  }, []);

  useEffect(() => {
    if (isReady) tryExit();
  }, [isReady]);

  return (
    <Modal
      visible={true}
      transparent
      animationType="none"
      statusBarTranslucent
      hardwareAccelerated
      onRequestClose={() => {}}
    >
      <Animated.View
        pointerEvents="auto"
        style={[
          styles.overlay,
          {
            opacity: overlayOpacity,
            transform: [{ scale: overlayScale }],
          },
        ]}
      >
        <StatusBar style="dark" backgroundColor={BRAND} />

        <Animated.View style={[styles.logoBox, { transform: [{ scale: logoScale }] }]}>
          {/* Top/Left curved wing of original F — slides in from LEFT */}
          <Animated.View
            style={[
              styles.piece,
              {
                opacity: topOpacity,
                transform: [{ translateX: topLeftX }],
              },
            ]}
          >
            <Svg width={LOGO_SIZE} height={LOGO_SIZE} viewBox="0 0 100 100">
              <Path
                d="M24 78 L24 47 C24 30 33 21 52 21 C63 21 73 20 82 15 C78 29 68 37 52 37 C42 37 37 41 34 50 Z"
                fill={BRAND_TEXT}
              />
            </Svg>
          </Animated.View>

          {/* Bottom/Right teardrop + play triangle of original F — slides in from RIGHT */}
          <Animated.View
            style={[
              styles.piece,
              {
                opacity: bottomOpacity,
                transform: [{ translateX: bottomRightX }],
              },
            ]}
          >
            <Svg width={LOGO_SIZE} height={LOGO_SIZE} viewBox="0 0 100 100">
              <Path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M29 86 C35 63 39 48 48 42 H63 C72 42 79 48 79 57 C79 66 71 73 59 73 C49 73 39 76 29 86 Z M52 50.8 C52 49.4 53.5 48.6 54.7 49.3 L62.5 53.8 C63.7 54.5 63.7 56.3 62.5 57.0 L54.7 61.5 C53.5 62.2 52 61.4 52 60.0 Z"
                fill={BRAND_TEXT}
              />
            </Svg>
          </Animated.View>
        </Animated.View>

        <Animated.View
          style={[
            styles.wordWrap,
            {
              opacity: wordOpacity,
              transform: [{ translateY: wordY }],
            },
          ]}
        >
          <View>
            <Text style={styles.wordmark}>Flevora</Text>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: BRAND,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoBox: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    position: 'relative',
  },
  piece: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
  wordWrap: {
    marginTop: 6,
  },
  wordmark: {
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -0.6,
    color: BRAND_TEXT,
  },
});

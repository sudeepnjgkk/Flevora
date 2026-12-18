import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  View, TouchableOpacity, Image, Text, StyleSheet, Keyboard, Platform, Animated, LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from './theme';

export const TabFocusContext = createContext<number | null>(null);
export const TabBarHiddenContext = createContext<(hidden: boolean) => void>(() => {});

export function useTabFocused(tabIndex: number): boolean | null {
  const active = useContext(TabFocusContext);
  if (active === null) return null;
  return active === tabIndex;
}

export function useSetTabBarHidden() {
  return useContext(TabBarHiddenContext);
}

interface CustomTabBarProps {
  activeIndex: number;
  onSelectTab: (index: number) => void;
  onLongPressProfile: () => void;
  avatar: string;
  unreadCount?: number;
  hidden?: boolean;
  scrollPosition?: Animated.Value;
}

const TAB_COUNT = 5;
const BAR_PAD_H = 8;

function HomeIcon({ focused, color }: { focused: boolean; color: string }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 10.6C3 9.7 3.42 8.85 4.14 8.31L10.35 3.65C11.33 2.91 12.67 2.91 13.65 3.65L19.86 8.31C20.58 8.85 21 9.7 21 10.6V18.2C21 19.75 19.75 21 18.2 21H15.2C14.65 21 14.2 20.55 14.2 20V15.5C14.2 14.28 13.22 13.3 12 13.3C10.78 13.3 9.8 14.28 9.8 15.5V20C9.8 20.55 9.35 21 8.8 21H5.8C4.25 21 3 19.75 3 18.2V10.6Z"
        fill={focused ? color : 'none'}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ReelsIcon({ focused, color, cutout }: { focused: boolean; color: string; cutout: string }) {
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Rect
        x={3}
        y={3}
        width={18}
        height={18}
        rx={5.5}
        fill={focused ? color : 'none'}
        stroke={color}
        strokeWidth={2}
      />
      <Path
        d="M10.2 8.95C10.2 8.38 10.82 8.03 11.3 8.33L15.75 11.08C16.21 11.36 16.21 12.04 15.75 12.32L11.3 15.07C10.82 15.37 10.2 15.02 10.2 14.45V8.95Z"
        fill={focused ? cutout : color}
      />
    </Svg>
  );
}

function DmIcon({ focused, color, cutout }: { focused: boolean; color: string; cutout: string }) {
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20.4 3.6L3.7 9.85C3 10.11 3.03 11.1 3.74 11.32L10.35 13.38L12.41 19.99C12.63 20.7 13.62 20.73 13.88 20.03L20.4 3.6Z"
        fill={focused ? color : 'none'}
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M10.35 13.38L20.1 3.9"
        stroke={focused ? cutout : color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function SearchIcon({ focused, color }: { focused: boolean; color: string }) {
  return (
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <Circle
        cx={11}
        cy={11}
        r={7.1}
        stroke={color}
        strokeWidth={focused ? 2.6 : 2}
      />
      <Path
        d="M16.35 16.35L20.5 20.5"
        stroke={color}
        strokeWidth={focused ? 2.6 : 2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function CustomTabBar({
  activeIndex,
  onSelectTab,
  onLongPressProfile,
  avatar,
  unreadCount = 0,
  hidden = false,
  scrollPosition,
}: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const [kbOpen, setKbOpen] = useState(false);
  const [barWidth, setBarWidth] = useState(0);
  const fallbackAnim = useRef(new Animated.Value(activeIndex)).current;

  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEv, () => setKbOpen(true));
    const s2 = Keyboard.addListener(hideEv, () => setKbOpen(false));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  useEffect(() => {
    if (!scrollPosition) {
      Animated.spring(fallbackAnim, {
        toValue: activeIndex,
        useNativeDriver: true,
        tension: 120,
        friction: 14,
      }).start();
    }
  }, [activeIndex, scrollPosition, fallbackAnim]);

  if (hidden || kbOpen) return null;

  const isReelsDark = isDark || activeIndex === 1;
  const pillBg = isReelsDark ? 'rgba(18, 18, 20, 0.96)' : 'rgba(255, 255, 255, 0.97)';
  const pillBorder = isReelsDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)';
  const activeColor = isReelsDark ? '#FFFFFF' : '#111111';
  const inactiveColor = isReelsDark ? '#D4D4D8' : '#262626';
  const cutoutColor = isReelsDark ? '#121214' : '#FFFFFF';

  // Flevora Lemon Green (#D9FF36) glossy active capsule
  const glossyBg = isReelsDark ? 'rgba(217, 255, 54, 0.24)' : 'rgba(217, 255, 54, 0.38)';
  const glossyBorder = isReelsDark ? 'rgba(217, 255, 54, 0.48)' : 'rgba(155, 205, 0, 0.48)';
  const glossySheen = isReelsDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(255, 255, 255, 0.68)';

  const innerWidth = Math.max(0, barWidth - BAR_PAD_H * 2);
  const tabWidth = innerWidth / TAB_COUNT;
  const anim = scrollPosition || fallbackAnim;

  const translateX = anim.interpolate({
    inputRange: [0, TAB_COUNT - 1],
    outputRange: [0, tabWidth * (TAB_COUNT - 1)],
    extrapolate: 'clamp',
  });

  const stretchX = anim.interpolate({
    inputRange: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4],
    outputRange: [1, 1.18, 1, 1.18, 1, 1.18, 1, 1.18, 1],
    extrapolate: 'clamp',
  });

  const compressY = anim.interpolate({
    inputRange: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4],
    outputRange: [1, 0.96, 1, 0.96, 1, 0.96, 1, 0.96, 1],
    extrapolate: 'clamp',
  });

  const handleBarLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - barWidth) > 0.5) setBarWidth(w);
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(insets.bottom, 8) + 6 }]}
    >
      <View
        onLayout={handleBarLayout}
        style={[
          styles.pill,
          {
            backgroundColor: pillBg,
            borderColor: pillBorder,
          },
        ]}
      >
        {tabWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.glossySlot,
              {
                width: tabWidth,
                transform: [{ translateX }, { scaleX: stretchX }, { scaleY: compressY }],
              },
            ]}
          >
            <View
              style={[
                styles.glossyCapsule,
                {
                  backgroundColor: glossyBg,
                  borderColor: glossyBorder,
                },
              ]}
            >
              <View style={[styles.glossySheen, { backgroundColor: glossySheen }]} />
            </View>
          </Animated.View>
        )}

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => onSelectTab(0)}
          style={styles.tabBtn}
        >
          <HomeIcon focused={activeIndex === 0} color={activeIndex === 0 ? activeColor : inactiveColor} />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => onSelectTab(1)}
          style={styles.tabBtn}
        >
          <ReelsIcon
            focused={activeIndex === 1}
            color={activeIndex === 1 ? activeColor : inactiveColor}
            cutout={cutoutColor}
          />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => onSelectTab(2)}
          style={styles.tabBtn}
        >
          <View style={styles.iconWrap}>
            <DmIcon
              focused={activeIndex === 2}
              color={activeIndex === 2 ? activeColor : inactiveColor}
              cutout={cutoutColor}
            />
            {unreadCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => onSelectTab(3)}
          style={styles.tabBtn}
        >
          <SearchIcon focused={activeIndex === 3} color={activeIndex === 3 ? activeColor : inactiveColor} />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => onSelectTab(4)}
          onLongPress={onLongPressProfile}
          delayLongPress={280}
          style={styles.tabBtn}
        >
          <View
            style={[
              styles.avatarRing,
              activeIndex === 4 && { borderColor: activeColor, borderWidth: 2 },
            ]}
          >
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} />
            ) : (
              <Ionicons
                name={activeIndex === 4 ? 'person-circle' : 'person-circle-outline'}
                size={25}
                color={activeIndex === 4 ? activeColor : inactiveColor}
              />
            )}
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 50,
  },
  pill: {
    height: 54,
    borderRadius: 27,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: BAR_PAD_H,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 10,
  },
  glossySlot: {
    position: 'absolute',
    left: BAR_PAD_H,
    top: 6,
    bottom: 6,
    paddingHorizontal: 5,
    zIndex: 0,
  },
  glossyCapsule: {
    flex: 1,
    borderRadius: 21,
    borderWidth: 0.9,
    overflow: 'hidden',
  },
  glossySheen: {
    position: 'absolute',
    top: 1,
    left: 6,
    right: 6,
    height: '42%',
    borderRadius: 12,
  },
  tabBtn: {
    flex: 1,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  iconWrap: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge: {
    position: 'absolute',
    bottom: -3,
    right: -6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FF3040',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  avatarRing: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(128,128,128,0.25)',
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
});

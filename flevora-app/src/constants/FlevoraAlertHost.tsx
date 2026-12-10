import React, { useEffect, useRef, useState } from 'react';
import {
  Alert, AlertButton, AlertOptions, Animated, BackHandler,
  Modal, Pressable, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, BRAND } from './theme';

interface AlertPayload {
  title: string;
  message?: string;
  buttons?: AlertButton[];
  options?: AlertOptions;
}

type AlertListener = (payload: AlertPayload) => void;

const originalAlert = Alert.alert.bind(Alert);
let activeListener: AlertListener | null = null;

if (!(Alert as any).__flevoraPatched) {
  (Alert as any).__flevoraPatched = true;
  Alert.alert = (
    title: string,
    message?: string,
    buttons?: AlertButton[],
    options?: AlertOptions
  ) => {
    if (activeListener) {
      activeListener({
        title: title != null ? String(title) : '',
        message: message != null ? String(message) : undefined,
        buttons: Array.isArray(buttons) && buttons.length > 0 ? buttons : undefined,
        options,
      });
    } else {
      originalAlert(title, message, buttons, options);
    }
  };
}

export function FlevoraAlertHost() {
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<AlertPayload[]>([]);
  const slideY = useRef(new Animated.Value(320)).current;
  const fade = useRef(new Animated.Value(0)).current;

  const current = queue[0] || null;

  useEffect(() => {
    activeListener = (payload) => {
      setQueue((prev) => [...prev, payload]);
    };
    return () => {
      activeListener = null;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    slideY.setValue(280);
    fade.setValue(0);
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.spring(slideY, {
        toValue: 0,
        damping: 22,
        stiffness: 240,
        mass: 0.85,
        useNativeDriver: true,
      }),
    ]).start();
  }, [current, fade, slideY]);

  const dismissWith = (cb?: () => void) => {
    Animated.parallel([
      Animated.timing(fade, { toValue: 0, duration: 140, useNativeDriver: true }),
      Animated.timing(slideY, { toValue: 260, duration: 150, useNativeDriver: true }),
    ]).start(() => {
      setQueue((prev) => prev.slice(1));
      if (cb) setTimeout(cb, 20);
    });
  };

  useEffect(() => {
    if (!current) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (current.options?.cancelable === false) return true;
      const cancelBtn = current.buttons?.find((b) => b.style === 'cancel');
      dismissWith(cancelBtn?.onPress);
      return true;
    });
    return () => sub.remove();
  }, [current]);

  if (!current) return null;

  const btns: AlertButton[] =
    current.buttons && current.buttons.length > 0
      ? current.buttons
      : [{ text: 'OK', style: 'default' }];

  const cancelButtons = btns.filter((b) => b.style === 'cancel');
  const actionButtons = btns.filter((b) => b.style !== 'cancel');
  const orderedActions = actionButtons.length > 0 ? actionButtons : cancelButtons;
  const showSeparateCancel = actionButtons.length > 0 && cancelButtons.length > 0;

  const sheetBg = isDark ? '#1C1C1E' : '#FFFFFF';
  const dividerColor = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.08)';
  const cancelBg = isDark ? '#2C2C2E' : '#F3F4F6';

  const handleBackdropPress = () => {
    if (current.options?.cancelable === false) return;
    const cancelBtn = current.buttons?.find((b) => b.style === 'cancel');
    dismissWith(cancelBtn?.onPress);
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleBackdropPress}
    >
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: fade }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdropPress} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: sheetBg,
              paddingBottom: Math.max(insets.bottom, 14) + 8,
              transform: [{ translateY: slideY }],
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: isDark ? '#48484A' : '#D1D5DB' }]} />

          {(!!current.title || !!current.message) && (
            <View style={[styles.header, { borderBottomColor: dividerColor }]}>
              {!!current.title && (
                <Text style={[styles.title, { color: c.text }]}>{current.title}</Text>
              )}
              {!!current.message && (
                <Text style={[styles.message, { color: c.muted }]}>{current.message}</Text>
              )}
            </View>
          )}

          <View style={styles.actionsWrap}>
            {orderedActions.map((btn, idx) => {
              const isDestructive = btn.style === 'destructive';
              const isPrimarySingle = orderedActions.length === 1 && !isDestructive;
              return (
                <TouchableOpacity
                  key={`${btn.text || 'btn'}-${idx}`}
                  activeOpacity={0.75}
                  onPress={() => dismissWith(btn.onPress)}
                  style={[
                    styles.actionBtn,
                    idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: dividerColor },
                  ]}
                >
                  <Text
                    style={[
                      styles.actionText,
                      {
                        color: isDestructive
                          ? '#EF4444'
                          : isPrimarySingle
                            ? BRAND
                            : c.text,
                      },
                    ]}
                  >
                    {btn.text || 'OK'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {showSeparateCancel && (
            <View style={styles.cancelWrap}>
              {cancelButtons.map((btn, idx) => (
                <TouchableOpacity
                  key={`cancel-${idx}`}
                  activeOpacity={0.75}
                  onPress={() => dismissWith(btn.onPress)}
                  style={[styles.cancelBtn, { backgroundColor: cancelBg }]}
                >
                  <Text style={[styles.cancelText, { color: c.text }]}>
                    {btn.text || 'Cancel'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.48)',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 10,
    paddingHorizontal: 16,
    elevation: 24,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
  },
  handle: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    paddingHorizontal: 8,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
  },
  actionsWrap: {
    marginTop: 4,
  },
  actionBtn: {
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 16,
    fontWeight: '700',
  },
  cancelWrap: {
    marginTop: 8,
    gap: 8,
  },
  cancelBtn: {
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 15.5,
    fontWeight: '700',
  },
});

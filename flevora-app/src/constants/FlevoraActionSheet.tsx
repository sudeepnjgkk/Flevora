import React, { useEffect } from 'react';
import {
  View, Text, Modal, TouchableOpacity, ScrollView, StyleSheet,
  BackHandler, ActivityIndicator, Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, BRAND, BRAND_TEXT } from './theme';

export interface SheetActionItem {
  key: string;
  label: string;
  description?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
  selected?: boolean;
  disabled?: boolean;
  loading?: boolean;
  dividerBefore?: boolean;
  onPress: () => void;
}

export function FlevoraActionSheet({
  visible, title, subtitle, thumbUrl, items, onClose, cancelLabel = 'Cancel',
}: {
  visible: boolean;
  title?: string;
  subtitle?: string;
  thumbUrl?: string;
  items: SheetActionItem[];
  onClose: () => void;
  cancelLabel?: string;
}) {
  const { c } = useTheme();

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu">
        <TouchableOpacity activeOpacity={1} style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[s.handle, { backgroundColor: c.border }]} />

          {(!!title || !!thumbUrl) && (
            <View style={[s.hdr, { borderBottomColor: c.border }]}>
              {!!thumbUrl && <Image source={{ uri: thumbUrl }} style={s.thumb} />}
              <View style={{ flex: 1 }}>
                {!!title && <Text style={[s.title, { color: c.text }]} numberOfLines={1}>{title}</Text>}
                {!!subtitle && <Text style={[s.sub, { color: c.muted }]} numberOfLines={1}>{subtitle}</Text>}
              </View>
            </View>
          )}

          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            {items.map((it) => {
              const txtColor = it.disabled
                ? c.muted
                : it.destructive
                  ? c.danger
                  : it.selected
                    ? c.accentText
                    : c.text;
              return (
                <View key={it.key}>
                  {it.dividerBefore && <View style={[s.divider, { backgroundColor: c.border }]} />}
                  <TouchableOpacity
                    disabled={it.disabled || it.loading}
                    onPress={() => {
                      onClose();
                      it.onPress();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={it.label}
                    style={[s.row, it.disabled && { opacity: 0.5 }]}
                  >
                    {it.icon && (
                      <Ionicons
                        name={it.icon}
                        size={20}
                        color={it.destructive ? c.danger : it.selected ? c.accentText : c.text}
                        style={{ marginRight: 14 }}
                      />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[s.rowLabel, { color: txtColor }]}>{it.label}</Text>
                      {!!it.description && <Text style={{ color: c.muted, fontSize: 12, marginTop: 1 }}>{it.description}</Text>}
                    </View>
                    {it.loading ? (
                      <ActivityIndicator size="small" color={c.accentText} />
                    ) : it.selected ? (
                      <Ionicons name="checkmark" size={20} color={c.accentText} />
                    ) : null}
                  </TouchableOpacity>
                </View>
              );
            })}
          </ScrollView>

          <TouchableOpacity onPress={onClose} style={[s.cancelBtn, { backgroundColor: c.surface }]} accessibilityRole="button">
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{cancelLabel}</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

export function FlevoraConfirmSheet({
  visible, title, message, confirmLabel = 'Delete', cancelLabel = 'Cancel',
  destructive = true, loading = false, onConfirm, onClose,
}: {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { c } = useTheme();

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} style={[s.sheet, { backgroundColor: c.card, borderColor: c.border, paddingHorizontal: 16 }]}>
          <View style={[s.handle, { backgroundColor: c.border }]} />
          <Text style={[s.confirmTitle, { color: c.text }]}>{title}</Text>
          {!!message && <Text style={[s.confirmMsg, { color: c.muted }]}>{message}</Text>}
          <TouchableOpacity
            disabled={loading}
            onPress={() => {
              onClose();
              onConfirm();
            }}
            style={[s.confirmBtn, { backgroundColor: destructive ? c.danger : BRAND }]}
          >
            {loading ? (
              <ActivityIndicator color={destructive ? '#fff' : BRAND_TEXT} />
            ) : (
              <Text style={{ color: destructive ? '#fff' : BRAND_TEXT, fontWeight: '800', fontSize: 15 }}>{confirmLabel}</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} style={[s.confirmBtn, { backgroundColor: c.surface, marginTop: 8 }]}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{cancelLabel}</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.48)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 0.5, paddingTop: 10, paddingBottom: 28 },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 10 },
  hdr: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 0.5, marginBottom: 4 },
  thumb: { width: 42, height: 42, borderRadius: 10 },
  title: { fontSize: 15, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  divider: { height: 0.5, marginVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14 },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  cancelBtn: { marginHorizontal: 16, marginTop: 8, paddingVertical: 13, borderRadius: 14, alignItems: 'center' },
  confirmTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center', marginTop: 6 },
  confirmMsg: { fontSize: 13, textAlign: 'center', marginTop: 6, marginBottom: 18, lineHeight: 19 },
  confirmBtn: { paddingVertical: 13, borderRadius: 14, alignItems: 'center' },
});

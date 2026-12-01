import React, { useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, ScrollView, TextInput,
  StyleSheet, ActivityIndicator, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { REPORT_REASONS, ReportReasonKey, ReportTargetType, submitServerReport } from './moderationSystem';

export function ReportContentModal({
  visible,
  targetType,
  targetId,
  targetOwnerUid,
  onClose,
}: {
  visible: boolean;
  targetType: ReportTargetType;
  targetId: string;
  targetOwnerUid?: string;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [reason, setReason] = useState<ReportReasonKey>('spam');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async () => {
    if (!targetId) return;
    setBusy(true);
    try {
      const res = await submitServerReport({
        targetType,
        targetId,
        targetOwnerUid,
        reason,
        description: desc.trim(),
      });
      Alert.alert(
        res?.deduplicated ? 'Already Reported' : 'Report Submitted',
        res?.deduplicated
          ? 'You already have an open report for this item.'
          : 'Thank you. Our moderation team will review this safely without sharing your identity.'
      );
      setDesc('');
      onClose();
    } catch (e: any) {
      Alert.alert('Report Failed', e?.message || 'Could not submit report.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={s.hdr}>
            <Text style={[s.title, { color: c.text }]}>Report {targetType}</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={c.text} /></TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 340 }}>
            {REPORT_REASONS.map((r) => {
              const active = reason === r.key;
              return (
                <TouchableOpacity key={r.key} onPress={() => setReason(r.key)} style={[s.row, { borderBottomColor: c.border }]}>
                  <Text style={{ color: c.text, fontWeight: active ? '800' : '500', flex: 1 }}>{r.label}</Text>
                  <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? BRAND : c.muted} />
                </TouchableOpacity>
              );
            })}
            <TextInput
              value={desc}
              onChangeText={setDesc}
              placeholder="Optional details (max 500 chars)..."
              placeholderTextColor={c.muted}
              multiline
              maxLength={500}
              style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]}
            />
          </ScrollView>
          <TouchableOpacity onPress={handleSubmit} disabled={busy} style={[s.btn, { backgroundColor: '#ef4444' }]}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '800' }}>Submit Report</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, padding: 18, paddingBottom: 32 },
  hdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  title: { fontSize: 17, fontWeight: '800', textTransform: 'capitalize' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 0.5 },
  inp: { borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 72, marginTop: 10, textAlignVertical: 'top' },
  btn: { paddingVertical: 13, borderRadius: 12, alignItems: 'center', marginTop: 12 },
});

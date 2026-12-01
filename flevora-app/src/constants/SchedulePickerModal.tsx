import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { formatScheduledLocal, getDeviceTimezone } from './scheduledContentSystem';

export function SchedulePickerModal({
  visible,
  initialMs,
  onClear,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  initialMs?: number | null;
  onClear?: () => void;
  onClose: () => void;
  onConfirm: (ms: number, timezone: string) => void;
}) {
  const { c } = useTheme();
  const timezone = useMemo(() => getDeviceTimezone(), []);
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date(Date.now() + 3600_000));

  useEffect(() => {
    if (visible) {
      const base = initialMs && initialMs > Date.now() + 120_000 ? new Date(initialMs) : new Date(Date.now() + 3600_000);
      base.setSeconds(0, 0);
      setSelectedDate(base);
    }
  }, [visible, initialMs]);

  const dayOptions = useMemo(() => {
    const arr: Date[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 0; i < 30; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      arr.push(d);
    }
    return arr;
  }, [visible]);

  const setDay = (day: Date) => {
    const next = new Date(selectedDate);
    next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
    setSelectedDate(next);
  };

  const adjustHours = (delta: number) => {
    const next = new Date(selectedDate.getTime() + delta * 3600_000);
    setSelectedDate(next);
  };

  const adjustMinutes = (delta: number) => {
    const next = new Date(selectedDate.getTime() + delta * 60_000);
    setSelectedDate(next);
  };

  const applyPreset = (hoursFromNow: number, fixedHour?: number) => {
    const d = new Date(Date.now() + hoursFromNow * 3600_000);
    if (typeof fixedHour === 'number') {
      d.setHours(fixedHour, 0, 0, 0);
    } else {
      d.setSeconds(0, 0);
    }
    setSelectedDate(d);
  };

  const handleSave = () => {
    const ms = selectedDate.getTime();
    if (ms < Date.now() + 120_000) {
      Alert.alert('Invalid Time', 'Please pick a time at least 2 minutes in the future.');
      return;
    }
    onConfirm(ms, timezone);
  };

  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={s.rowBetween}>
            <Text style={[s.title, { color: c.text }]}>Schedule Date & Time</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={c.text} />
            </TouchableOpacity>
          </View>
          <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>
            Local Timezone: {timezone}
          </Text>

          <View style={s.presetRow}>
            <TouchableOpacity onPress={() => applyPreset(1)} style={[s.chip, { backgroundColor: c.input }]}>
              <Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>+1 Hour</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => applyPreset(3)} style={[s.chip, { backgroundColor: c.input }]}>
              <Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>+3 Hours</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => applyPreset(24, 9)} style={[s.chip, { backgroundColor: c.input }]}>
              <Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>Tmrw 9 AM</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => applyPreset(24, 18)} style={[s.chip, { backgroundColor: c.input }]}>
              <Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>Tmrw 6 PM</Text>
            </TouchableOpacity>
          </View>

          <Text style={[s.label, { color: c.muted }]}>SELECT DATE</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 6 }}>
            {dayOptions.map((d, idx) => {
              const active = isSameDay(d, selectedDate);
              return (
                <TouchableOpacity
                  key={idx}
                  onPress={() => setDay(d)}
                  style={[s.dayBox, { backgroundColor: active ? BRAND : c.input, borderColor: active ? BRAND : c.border }]}
                >
                  <Text style={{ color: active ? BRAND_TEXT : c.muted, fontSize: 11, fontWeight: '700' }}>
                    {d.toLocaleDateString(undefined, { weekday: 'short' })}
                  </Text>
                  <Text style={{ color: active ? BRAND_TEXT : c.text, fontSize: 16, fontWeight: '900' }}>
                    {d.getDate()}
                  </Text>
                  <Text style={{ color: active ? BRAND_TEXT : c.muted, fontSize: 10 }}>
                    {d.toLocaleDateString(undefined, { month: 'short' })}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={[s.label, { color: c.muted, marginTop: 10 }]}>ADJUST TIME</Text>
          <View style={[s.timeBox, { backgroundColor: c.input, borderColor: c.border }]}>
            <View style={s.stepCol}>
              <TouchableOpacity onPress={() => adjustHours(1)} style={s.stepBtn}>
                <Ionicons name="chevron-up" size={20} color={c.text} />
              </TouchableOpacity>
              <Text style={[s.timeVal, { color: c.text }]}>
                {selectedDate.toLocaleTimeString(undefined, { hour: '2-digit', hour12: true }).split(' ')[0]}
              </Text>
              <TouchableOpacity onPress={() => adjustHours(-1)} style={s.stepBtn}>
                <Ionicons name="chevron-down" size={20} color={c.text} />
              </TouchableOpacity>
            </View>
            <Text style={[s.timeVal, { color: c.text }]}>:</Text>
            <View style={s.stepCol}>
              <TouchableOpacity onPress={() => adjustMinutes(5)} style={s.stepBtn}>
                <Ionicons name="chevron-up" size={20} color={c.text} />
              </TouchableOpacity>
              <Text style={[s.timeVal, { color: c.text }]}>
                {String(selectedDate.getMinutes()).padStart(2, '0')}
              </Text>
              <TouchableOpacity onPress={() => adjustMinutes(-5)} style={s.stepBtn}>
                <Ionicons name="chevron-down" size={20} color={c.text} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={() => adjustHours(12)} style={[s.ampmBtn, { backgroundColor: BRAND }]}>
              <Text style={{ color: BRAND_TEXT, fontWeight: '900', fontSize: 13 }}>
                {selectedDate.getHours() >= 12 ? 'PM' : 'AM'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[s.previewPill, { backgroundColor: c.input }]}>
            <Ionicons name="calendar-outline" size={16} color={BRAND} />
            <Text style={{ color: c.text, fontSize: 13, fontWeight: '700', flex: 1 }}>
              {formatScheduledLocal(selectedDate.getTime(), timezone)}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            {!!onClear && (
              <TouchableOpacity onPress={() => { onClear(); onClose(); }} style={[s.btn, { flex: 1, backgroundColor: c.input }]}>
                <Text style={{ color: c.text, fontWeight: '700' }}>Clear</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={handleSave} style={[s.btn, { flex: 2, backgroundColor: BRAND }]}>
              <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Confirm Schedule</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, padding: 18, paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, marginBottom: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  dayBox: { width: 58, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center', gap: 2 },
  timeBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 12, borderRadius: 14, borderWidth: 1, marginTop: 6 },
  stepCol: { alignItems: 'center' },
  stepBtn: { padding: 6 },
  timeVal: { fontSize: 22, fontWeight: '900' },
  ampmBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, marginLeft: 8 },
  previewPill: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, marginTop: 12 },
  btn: { paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
});

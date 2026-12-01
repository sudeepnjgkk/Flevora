import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, FlatList, Image, StyleSheet,
  ActivityIndicator, Alert, TextInput, Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  ScheduledContentItem, ScheduledStatus, cancelScheduledContent,
  fetchMyScheduledContent, formatScheduledLocal, rescheduleContent,
  retryScheduledContent, triggerDueScheduledPublish, updateScheduledContent,
} from './scheduledContentSystem';
import { SchedulePickerModal } from './SchedulePickerModal';

type FilterTab = 'scheduled' | 'processing' | 'published' | 'failed' | 'cancelled';

export function ScheduledContentModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [tab, setTab] = useState<FilterTab>('scheduled');
  const [items, setItems] = useState<ScheduledContentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [editItem, setEditItem] = useState<ScheduledContentItem | null>(null);
  const [editCaption, setEditCaption] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editAudience, setEditAudience] = useState<'everyone' | 'followers' | 'closeFriends'>('everyone');
  const [editCommentsOff, setEditCommentsOff] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const [reschedItem, setReschedItem] = useState<ScheduledContentItem | null>(null);
  const [previewItem, setPreviewItem] = useState<ScheduledContentItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      await triggerDueScheduledPublish();
      const list = await fetchMyScheduledContent(tab);
      setItems(list);
    } catch (e: any) {
      setError(e?.message || 'Could not load scheduled content.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const handleCancel = (item: ScheduledContentItem) => {
    Alert.alert('Cancel Scheduled Content', 'This will stop automatic publishing. Your media stays safe.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Schedule',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelScheduledContent(item.scheduleId);
            load();
          } catch (e: any) {
            Alert.alert('Cannot Cancel', e?.message || 'Status already changed.');
          }
        },
      },
    ]);
  };

  const handleRetry = async (item: ScheduledContentItem) => {
    try {
      await retryScheduledContent(item.scheduleId);
      Alert.alert('Queued', 'Scheduled item has been queued for retry.');
      load();
    } catch (e: any) {
      Alert.alert('Retry Failed', e?.message || 'Cannot retry this item.');
    }
  };

  const openEdit = (item: ScheduledContentItem) => {
    setEditItem(item);
    setEditCaption(item.caption || '');
    setEditLocation(item.location || '');
    setEditAudience(item.audience || 'everyone');
    setEditCommentsOff(Boolean(item.commentsDisabled));
  };

  const saveEdit = async () => {
    if (!editItem) return;
    setSavingEdit(true);
    try {
      await updateScheduledContent(editItem.scheduleId, {
        caption: editCaption,
        location: editLocation,
        audience: editAudience,
        commentsDisabled: editCommentsOff,
      });
      setEditItem(null);
      load();
    } catch (e: any) {
      Alert.alert('Update Failed', e?.message || 'Could not save changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  const statusColor = (st: ScheduledStatus) => {
    if (st === 'published') return '#22c55e';
    if (st === 'failed') return '#ef4444';
    if (st === 'processing') return '#f59e0b';
    if (st === 'cancelled') return c.muted;
    return BRAND;
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Scheduled Posts & Reels</Text>
          <TouchableOpacity onPress={load}><Ionicons name="refresh" size={21} color={c.text} /></TouchableOpacity>
        </View>

        <View style={[s.tabs, { borderBottomColor: c.border }]}>
          {(['scheduled', 'processing', 'published', 'failed', 'cancelled'] as FilterTab[]).map((t) => {
            const active = tab === t;
            return (
              <TouchableOpacity key={t} onPress={() => setTab(t)} style={[s.tab, active && { borderBottomColor: BRAND, borderBottomWidth: 2 }]}>
                <Text style={{ color: active ? c.text : c.muted, fontWeight: active ? '800' : '600', fontSize: 12, textTransform: 'capitalize' }}>
                  {t === 'scheduled' ? 'Upcoming' : t}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading && items.length === 0 ? (
          <View style={s.center}><ActivityIndicator size="large" color={BRAND} /></View>
        ) : error ? (
          <View style={s.center}>
            <Text style={{ color: '#ef4444', marginBottom: 10 }}>{error}</Text>
            <TouchableOpacity onPress={load} style={[s.btn, { backgroundColor: BRAND, paddingHorizontal: 18 }]}>
              <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(i) => i.scheduleId}
            refreshing={loading}
            onRefresh={load}
            contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
            ListEmptyComponent={
              <View style={s.center}>
                <Ionicons name="calendar-outline" size={40} color={c.muted} />
                <Text style={{ color: c.muted, marginTop: 8 }}>No {tab === 'scheduled' ? 'upcoming' : tab} scheduled items.</Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <TouchableOpacity onPress={() => setPreviewItem(item)} style={{ flexDirection: 'row', gap: 12 }}>
                  <Image source={{ uri: item.thumbnailUrl }} style={s.thumb} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={[s.badge, { backgroundColor: statusColor(item.status) }]}>
                        <Text style={{ color: item.status === 'scheduled' ? BRAND_TEXT : '#fff', fontSize: 10, fontWeight: '800', textTransform: 'uppercase' }}>
                          {item.contentType} • {item.status}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ color: c.text, fontWeight: '700', marginTop: 4 }} numberOfLines={2}>
                      {item.caption || 'No caption'}
                    </Text>
                    <Text style={{ color: c.muted, fontSize: 11, marginTop: 4 }}>
                      {formatScheduledLocal(item.scheduledAtMs, item.timezone)} ({item.timezone})
                    </Text>
                    {item.status === 'failed' && !!item.safeFailureMessage && (
                      <Text style={{ color: '#ef4444', fontSize: 11, marginTop: 3 }}>{item.safeFailureMessage}</Text>
                    )}
                    {item.status === 'published' && !!item.publishedAtMs && (
                      <Text style={{ color: '#22c55e', fontSize: 11, marginTop: 3 }}>
                        Published: {formatScheduledLocal(item.publishedAtMs, item.timezone)}
                      </Text>
                    )}
                  </View>
                </TouchableOpacity>

                {(item.status === 'scheduled' || item.status === 'failed') && (
                  <View style={s.actions}>
                    <TouchableOpacity onPress={() => openEdit(item)} style={[s.actBtn, { backgroundColor: c.input }]}>
                      <Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setReschedItem(item)} style={[s.actBtn, { backgroundColor: c.input }]}>
                      <Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>Reschedule</Text>
                    </TouchableOpacity>
                    {item.status === 'failed' && item.failureCode !== 'PERMANENT_VALIDATION_ERROR' && (
                      <TouchableOpacity onPress={() => handleRetry(item)} style={[s.actBtn, { backgroundColor: BRAND }]}>
                        <Text style={{ color: BRAND_TEXT, fontSize: 12, fontWeight: '800' }}>Retry</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity onPress={() => handleCancel(item)} style={[s.actBtn, { backgroundColor: '#fee2e2' }]}>
                      <Text style={{ color: '#dc2626', fontSize: 12, fontWeight: '700' }}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          />
        )}

        <Modal visible={!!editItem} transparent animationType="fade" onRequestClose={() => setEditItem(null)}>
          <View style={s.overlay}>
            <View style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[s.title, { color: c.text, marginBottom: 10 }]}>Edit Scheduled {editItem?.contentType === 'reel' ? 'Reel' : 'Post'}</Text>
              <TextInput value={editCaption} onChangeText={setEditCaption} multiline placeholder="Caption..." placeholderTextColor={c.muted} style={[s.inp, { backgroundColor: c.input, color: c.text, height: 80 }]} />
              <TextInput value={editLocation} onChangeText={setEditLocation} placeholder="Location..." placeholderTextColor={c.muted} style={[s.inp, { backgroundColor: c.input, color: c.text }]} />
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                {(['everyone', 'followers', 'closeFriends'] as const).map((a) => (
                  <TouchableOpacity key={a} onPress={() => setEditAudience(a)} style={[s.actBtn, { backgroundColor: editAudience === a ? BRAND : c.input }]}>
                    <Text style={{ color: editAudience === a ? BRAND_TEXT : c.text, fontSize: 11, fontWeight: '700' }}>{a}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ color: c.text }}>Turn off comments</Text>
                <Switch value={editCommentsOff} onValueChange={setEditCommentsOff} trackColor={{ true: BRAND }} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setEditItem(null)} style={[s.btn, { flex: 1, backgroundColor: c.input }]}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>Close</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={saveEdit} disabled={savingEdit} style={[s.btn, { flex: 1, backgroundColor: BRAND }]}>
                  {savingEdit ? <ActivityIndicator size="small" color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Save</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <Modal visible={!!previewItem} transparent animationType="fade" onRequestClose={() => setPreviewItem(null)}>
          <View style={s.overlay}>
            <View style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
                <Text style={[s.title, { color: c.text }]}>Scheduled Preview</Text>
                <TouchableOpacity onPress={() => setPreviewItem(null)}><Ionicons name="close" size={22} color={c.text} /></TouchableOpacity>
              </View>
              {previewItem && (
                <>
                  <Image source={{ uri: previewItem.thumbnailUrl }} style={{ width: '100%', height: 220, borderRadius: 12 }} resizeMode="cover" />
                  <Text style={{ color: c.text, marginTop: 10, fontWeight: '700' }}>{previewItem.caption || 'No caption'}</Text>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>
                    Scheduled: {formatScheduledLocal(previewItem.scheduledAtMs, previewItem.timezone)} • Audience: {previewItem.audience}
                  </Text>
                </>
              )}
            </View>
          </View>
        </Modal>

        <SchedulePickerModal
          visible={!!reschedItem}
          initialMs={reschedItem?.scheduledAtMs}
          onClose={() => setReschedItem(null)}
          onConfirm={async (ms, tz) => {
            if (!reschedItem) return;
            try {
              await rescheduleContent(reschedItem.scheduleId, ms, tz);
              setReschedItem(null);
              load();
            } catch (e: any) {
              Alert.alert('Reschedule Failed', e?.message || 'Could not reschedule.');
            }
          }}
        />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  title: { fontSize: 17, fontWeight: '800' },
  tabs: { flexDirection: 'row', borderBottomWidth: 0.5 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28 },
  card: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 10 },
  thumb: { width: 68, height: 68, borderRadius: 10, backgroundColor: '#111' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18 },
  sheet: { borderRadius: 16, borderWidth: 1, padding: 16 },
  inp: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10, textAlignVertical: 'top' },
  btn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
});
  

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, ScrollView, TextInput, Image,
  StyleSheet, ActivityIndicator, Alert, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  cancelLiveSchedule, canUserAccessLive, createLiveSchedule, fetchActiveLives,
  fetchHostLiveHistory, fetchUpcomingSchedules, LiveAudience, LiveScheduleItem,
  toggleLiveScheduleReminder,
} from './liveSystem';
import { LiveSetupModal } from './LiveSetupModal';
import { LiveViewerModal } from './LiveViewerModal';

export function LiveDiscoveryModal({
  visible, onClose, initialTab = 'live',
}: {
  visible: boolean;
  onClose: () => void;
  initialTab?: 'live' | 'upcoming' | 'history';
}) {
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';

  const [tab, setTab] = useState<'live' | 'upcoming' | 'history'>(initialTab);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [me, setMe] = useState<any>(null);
  const [activeLives, setActiveLives] = useState<any[]>([]);
  const [hostUsers, setHostUsers] = useState<Record<string, any>>({});
  const [schedules, setSchedules] = useState<LiveScheduleItem[]>([]);
  const [history, setHistory] = useState<any[]>([]);

  const [watchLiveId, setWatchLiveId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupSchedule, setSetupSchedule] = useState<LiveScheduleItem | undefined>(undefined);

  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDesc, setSchedDesc] = useState('');
  const [schedHoursFromNow, setSchedHoursFromNow] = useState('24');
  const [schedAudience, setSchedAudience] = useState<LiveAudience>('public');
  const [savingSched, setSavingSched] = useState(false);

  const loadAll = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const [meSnap, lives, upc, hist] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        fetchActiveLives(20).catch(() => []),
        fetchUpcomingSchedules(20).catch(() => []),
        fetchHostLiveHistory(uid, 20).catch(() => []),
      ]);
      if (meSnap.exists()) setMe({ id: meSnap.id, ...meSnap.data() });
      const uniqueHostIds = Array.from(new Set(lives.map((l) => l.hostUid).filter(Boolean)));
      const hMap: Record<string, any> = {};
      await Promise.all(uniqueHostIds.map(async (hid) => {
        const s = await getDoc(doc(db, 'users', hid)).catch(() => null);
        if (s?.exists()) hMap[hid] = { id: s.id, ...s.data() };
      }));
      setHostUsers(hMap);
      setActiveLives(lives);
      setSchedules(upc);
      setHistory(hist);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [uid]);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
      loadAll();
    }
  }, [visible, initialTab, loadAll]);

  const visibleLives = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeLives.filter((l) => {
      const access = canUserAccessLive(l, hostUsers[l.hostUid], me, uid);
      if (!access.allowed) return false;
      if (!q) return true;
      return (l.title || '').toLowerCase().includes(q) || (l.hostUsername || '').toLowerCase().includes(q);
    });
  }, [activeLives, hostUsers, me, uid, search]);

  const handleCreateSchedule = async () => {
    if (!schedTitle.trim()) return Alert.alert('Title Required', 'Please enter a Live title.');
    const hrs = Math.max(1, parseInt(schedHoursFromNow, 10) || 24);
    setSavingSched(true);
    try {
      await createLiveSchedule({
        hostUid: uid,
        hostUsername: me?.username || 'creator',
        hostAvatar: me?.avatar || me?.photoUrl || '',
        title: schedTitle,
        description: schedDesc,
        coverUrl: '',
        scheduledAtMs: Date.now() + hrs * 3600_000,
        audience: schedAudience,
      });
      setSchedTitle('');
      setSchedDesc('');
      setSchedModalOpen(false);
      loadAll();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not schedule Live.');
    } finally {
      setSavingSched(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: c.background }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[styles.headerTitle, { color: c.text }]}>Live & Schedules</Text>
          <TouchableOpacity onPress={() => { setSetupSchedule(undefined); setSetupOpen(true); }} style={[styles.goLiveBtn, { backgroundColor: '#EF4444' }]}>
            <Ionicons name="radio" size={14} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12, marginLeft: 4 }}>Go Live</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.tabBar, { borderBottomColor: c.border }]}>
          {([
            { k: 'live', label: `Live Now (${visibleLives.length})` },
            { k: 'upcoming', label: `Upcoming (${schedules.length})` },
            { k: 'history', label: `My Lives (${history.length})` },
          ] as const).map((t) => (
            <TouchableOpacity key={t.k} onPress={() => setTab(t.k)} style={[styles.tabItem, tab === t.k && { borderBottomColor: c.accentText, borderBottomWidth: 2.5 }]}>
              <Text style={{ color: tab === t.k ? c.text : c.muted, fontWeight: tab === t.k ? '800' : '600', fontSize: 13 }}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'live' && (
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search active Lives..."
            placeholderTextColor={c.muted}
            style={[styles.searchIn, { backgroundColor: c.input, color: c.text, borderColor: c.border }]}
          />
        )}

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadAll(); }} tintColor={c.accentText} />}
        >
          {loading && activeLives.length === 0 ? (
            <ActivityIndicator size="large" color={c.accentText} style={{ marginTop: 40 }} />
          ) : tab === 'live' ? (
            visibleLives.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="radio-outline" size={38} color={c.muted} />
                <Text style={{ color: c.muted, marginTop: 8, textAlign: 'center' }}>No active Live streams right now.</Text>
              </View>
            ) : visibleLives.map((l) => (
              <TouchableOpacity key={l.id} onPress={() => setWatchLiveId(l.id)} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.row}>
                  {l.hostAvatar ? <Image source={{ uri: l.hostAvatar }} style={styles.av} /> : <View style={[styles.av, { backgroundColor: BRAND }]} />}
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>{l.title}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>@{l.hostUsername} • {l.viewerCount || 0} watching</Text>
                  </View>
                  <View style={styles.liveTag}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>LIVE</Text></View>
                </View>
              </TouchableOpacity>
            ))
          ) : tab === 'upcoming' ? (
            <View>
              <TouchableOpacity onPress={() => setSchedModalOpen(true)} style={[styles.schedBtn, { backgroundColor: BRAND }]}>
                <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 13 }}>+ Schedule Upcoming Live</Text>
              </TouchableOpacity>
              {schedules.length === 0 ? (
                <Text style={{ color: c.muted, textAlign: 'center', marginTop: 30 }}>No upcoming scheduled Lives.</Text>
              ) : schedules.map((s) => {
                const reminded = Array.isArray(s.reminderUids) && s.reminderUids.includes(uid);
                return (
                  <View key={s.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>{s.title}</Text>
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                      @{s.hostUsername} • {new Date(s.scheduledAtMs).toLocaleString()} ({s.timezone})
                    </Text>
                    <View style={[styles.row, { marginTop: 10, gap: 8 }]}>
                      {s.hostUid === uid ? (
                        <>
                          <TouchableOpacity onPress={() => { setSetupSchedule(s); setSetupOpen(true); }} style={[styles.smBtn, { backgroundColor: BRAND, flex: 1 }]}>
                            <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Start Now</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={async () => { await cancelLiveSchedule(s.id); loadAll(); }} style={[styles.smBtn, { backgroundColor: c.input }]}>
                            <Text style={{ color: c.danger, fontWeight: '700', fontSize: 12 }}>Cancel</Text>
                          </TouchableOpacity>
                        </>
                      ) : (
                        <TouchableOpacity onPress={async () => { await toggleLiveScheduleReminder(s.id, uid, !reminded); loadAll(); }} style={[styles.smBtn, { backgroundColor: reminded ? c.input : BRAND, flex: 1 }]}>
                          <Text style={{ color: reminded ? c.text : BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>
                            {reminded ? 'Reminder Saved' : 'Remind Me'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          ) : (
            history.length === 0 ? (
              <Text style={{ color: c.muted, textAlign: 'center', marginTop: 30 }}>You have not hosted any Live streams yet.</Text>
            ) : history.map((h) => (
              <View key={h.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.row}>
                  <Text style={{ color: c.text, fontWeight: '800', fontSize: 14, flex: 1 }}>{h.title}</Text>
                  <Text style={{ color: h.status === 'live' ? c.danger : c.muted, fontWeight: '800', fontSize: 11, textTransform: 'uppercase' }}>{h.status}</Text>
                </View>
                <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>
                  Peak Viewers: {h.peakViewers || 0} • Joins: {h.totalViewerJoins || 0} • Comments: {h.commentsCount || 0} • Duration: {Math.round((h.durationSec || 0) / 60)}m
                </Text>
              </View>
            ))
          )}
        </ScrollView>

        <Modal visible={schedModalOpen} transparent animationType="fade" onRequestClose={() => setSchedModalOpen(false)}>
          <View style={styles.overlay}>
            <View style={[styles.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 16, marginBottom: 10 }}>Schedule Live</Text>
              <TextInput value={schedTitle} onChangeText={setSchedTitle} placeholder="Live title..." placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
              <TextInput value={schedDesc} onChangeText={setSchedDesc} placeholder="Description (optional)..." placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
              <TextInput value={schedHoursFromNow} onChangeText={setSchedHoursFromNow} keyboardType="numeric" placeholder="Hours from now (e.g. 24)" placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
              <Text style={{ color: c.muted, fontSize: 11, marginBottom: 10 }}>
                Automatic push reminders require Firebase Blaze Cloud Functions; on Spark Free Plan, reminders are saved in Firestore.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setSchedModalOpen(false)} style={[styles.smBtn, { flex: 1, backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity onPress={handleCreateSchedule} disabled={savingSched} style={[styles.smBtn, { flex: 1, backgroundColor: BRAND }]}>
                  {savingSched ? <ActivityIndicator size="small" color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Schedule</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <LiveSetupModal visible={setupOpen} scheduleItem={setupSchedule} onClose={() => { setSetupOpen(false); loadAll(); }} />
        {watchLiveId && <LiveViewerModal visible={!!watchLiveId} liveId={watchLiveId} onClose={() => { setWatchLiveId(null); loadAll(); }} />}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 48, paddingBottom: 12, paddingHorizontal: 14, borderBottomWidth: 0.5 },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  goLiveBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  tabBar: { flexDirection: 'row', borderBottomWidth: 0.5 },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 11 },
  searchIn: { margin: 12, marginBottom: 2, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  emptyBox: { alignItems: 'center', marginTop: 48 },
  card: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center' },
  av: { width: 42, height: 42, borderRadius: 21 },
  liveTag: { backgroundColor: '#EF4444', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  schedBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginBottom: 12 },
  smBtn: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18 },
  sheet: { borderRadius: 16, borderWidth: 1, padding: 16 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
});
      

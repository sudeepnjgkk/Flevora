import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, FlatList, Image,
  ActivityIndicator, Alert, StyleSheet, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { db } from '../config';
import { useTheme } from './theme';
import { loadMyCloseFriendsIds, saveCloseFriendsList } from './friendsSystem';

const CF_GREEN = '#10B981';

export function CloseFriendsModal({
  visible, myUid, me, onClose, onSaved,
}: {
  visible: boolean;
  myUid: string;
  me: any;
  onClose: () => void;
  onSaved?: (ids: string[]) => void;
}) {
  const { c } = useTheme();
  const [users, setUsers] = useState<any[]>([]);
  const [initialIds, setInitialIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [pageLim, setPageLim] = useState(40);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const loadData = async () => {
    if (!myUid) return;
    setErr('');
    try {
      const [cfIds, uSnap] = await Promise.all([
        loadMyCloseFriendsIds(myUid),
        getDocs(query(collection(db, 'users'), limit(pageLim))),
      ]);
      const blocked = new Set(Array.isArray(me?.blockedUsers) ? me.blockedUsers : []);
      const list = uSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((u: any) =>
          u.id !== myUid &&
          !blocked.has(u.id) &&
          !['deleted', 'suspended', 'deactivated'].includes(u.status)
        );
      setUsers(list);
      setInitialIds(cfIds);
      setSelectedIds(cfIds);
    } catch {
      setErr('Could not load Close Friends list. Pull to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    setQ('');
    loadData();
  }, [visible, myUid, pageLim]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const followersSet = useMemo(() => new Set(Array.isArray(me?.followers) ? me.followers : []), [me?.followers]);
  const followingSet = useMemo(() => new Set(Array.isArray(me?.following) ? me.following : []), [me?.following]);

  const sortedFiltered = useMemo(() => {
    const sLower = q.trim().toLowerCase();
    return [...users]
      .filter((u) => !sLower || (u.username || '').toLowerCase().includes(sLower) || (u.fullName || '').toLowerCase().includes(sLower))
      .sort((a, b) => {
        const aSel = selectedSet.has(a.id) ? 2 : (followersSet.has(a.id) || followingSet.has(a.id)) ? 1 : 0;
        const bSel = selectedSet.has(b.id) ? 2 : (followersSet.has(b.id) || followingSet.has(b.id)) ? 1 : 0;
        return bSel - aSel;
      });
  }, [users, q, selectedSet, followersSet, followingSet]);

  const toggleUser = (uid: string) => {
    setSelectedIds((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveCloseFriendsList(myUid, initialIds, selectedIds);
      onSaved?.(selectedIds);
      onClose();
    } catch {
      Alert.alert('Save Failed', 'Could not update Close Friends. Check your connection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Text style={{ color: c.muted, fontSize: 15 }}>Cancel</Text></TouchableOpacity>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={s.starBadge}><Ionicons name="star" size={13} color="#fff" /></View>
            <Text style={[s.title, { color: c.text }]}>Close Friends ({selectedIds.length})</Text>
          </View>
          <TouchableOpacity disabled={saving} onPress={handleSave}>
            {saving ? <ActivityIndicator size="small" color={CF_GREEN} /> : <Text style={{ color: CF_GREEN, fontWeight: '800', fontSize: 15 }}>Done</Text>}
          </TouchableOpacity>
        </View>

        <View style={[s.infoBox, { backgroundColor: `${CF_GREEN}18`, borderColor: `${CF_GREEN}44` }]}>
          <Ionicons name="lock-closed-outline" size={16} color={CF_GREEN} />
          <Text style={{ color: c.text, fontSize: 12, flex: 1 }}>
            Only you can see your Close Friends list. People are never notified when added or removed.
          </Text>
        </View>

        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search people..."
          placeholderTextColor={c.muted}
          style={[s.search, { backgroundColor: c.input, color: c.text }]}
        />

        {loading ? <ActivityIndicator size="large" color={CF_GREEN} style={{ marginTop: 40 }} /> : err ? (
          <View style={{ alignItems: 'center', marginTop: 40 }}>
            <Text style={{ color: c.muted }}>{err}</Text>
            <TouchableOpacity onPress={loadData} style={{ marginTop: 10 }}><Text style={{ color: CF_GREEN, fontWeight: '800' }}>Retry</Text></TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={sortedFiltered}
            keyExtractor={(u) => u.id}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} tintColor={CF_GREEN} />}
            onEndReached={() => users.length >= pageLim && setPageLim((p) => p + 30)}
            onEndReachedThreshold={0.4}
            ListEmptyComponent={<Text style={{ color: c.muted, textAlign: 'center', marginTop: 40 }}>No users found.</Text>}
            renderItem={({ item }) => {
              const checked = selectedSet.has(item.id);
              const dp = item.photoUrl || item.avatar || '';
              return (
                <TouchableOpacity onPress={() => toggleUser(item.id)} style={[s.row, { borderBottomColor: c.border }]}>
                  {dp ? <Image source={{ uri: dp }} style={s.av} /> : (
                    <View style={[s.av, { backgroundColor: CF_GREEN, justifyContent: 'center', alignItems: 'center' }]}>
                      <Text style={{ color: '#fff', fontWeight: '800' }}>{(item.username || 'U')[0].toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '700' }}>@{item.username}</Text>
                    {!!item.fullName && <Text style={{ color: c.muted, fontSize: 12 }}>{item.fullName}</Text>}
                  </View>
                  <View style={[s.checkCircle, { borderColor: checked ? CF_GREEN : c.muted, backgroundColor: checked ? CF_GREEN : 'transparent' }]}>
                    {checked && <Ionicons name="checkmark" size={15} color="#fff" />}
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  starBadge: { width: 22, height: 22, borderRadius: 11, backgroundColor: CF_GREEN, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '800' },
  infoBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 14, marginTop: 10, padding: 10, borderRadius: 12, borderWidth: 1 },
  search: { margin: 14, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 0.5 },
  av: { width: 44, height: 44, borderRadius: 22 },
  checkCircle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
});

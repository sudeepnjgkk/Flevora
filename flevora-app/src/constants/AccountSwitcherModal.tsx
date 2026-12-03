import React, { useEffect, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, Image, ScrollView, StyleSheet, Alert, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { signOut } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { useLang } from './i18n';
import { useUploadManager } from './uploadManager';
import {
  SavedAccountEntry, loadSavedAccounts, removeSavedAccount, setPendingSwitchIntent, switcherT,
} from './accountSwitcherSystem';

export function AccountSwitcherModal({
  visible, onClose, currentUid,
}: {
  visible: boolean; onClose: () => void; currentUid: string;
}) {
  const { c } = useTheme();
  const { lang } = useLang();
  const L = switcherT(lang);
  const uploadCtx: any = useUploadManager();
  const jobs: any[] = Array.isArray(uploadCtx?.jobs) ? uploadCtx.jobs : [];
  const [accounts, setAccounts] = useState<SavedAccountEntry[]>([]);
  const [busy, setBusy] = useState(false);

  const hasActiveUpload =
    jobs.some((j: any) => j.status === 'uploading' || j.status === 'queued') ||
    uploadCtx?.state?.status === 'uploading';

  useEffect(() => {
    if (visible) loadSavedAccounts().then(setAccounts);
  }, [visible, currentUid]);

  const performSignOutForSwitch = async (intent: { mode: 'add' | 'switch'; acc?: SavedAccountEntry }) => {
    if (hasActiveUpload) return Alert.alert('Upload Active', L.uploadBusy);
    if (busy) return;
    setBusy(true);
    try {
      if (intent.mode === 'switch' && intent.acc) {
        setPendingSwitchIntent({
          mode: 'switch',
          targetUid: intent.acc.uid,
          targetEmail: intent.acc.email,
          targetUsername: intent.acc.username,
          provider: intent.acc.provider,
        });
      } else {
        setPendingSwitchIntent({ mode: 'add' });
      }
      if (currentUid) {
        await updateDoc(doc(db, 'users', currentUid), { isOnline: false }).catch(() => {});
      }
      onClose();
      await signOut(auth);
    } catch {
      setPendingSwitchIntent(null);
      Alert.alert('Error', 'Could not switch account right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectAccount = (acc: SavedAccountEntry) => {
    if (acc.uid === currentUid) {
      onClose();
      return;
    }
    Alert.alert(
      L.switchTitle.replace('%u', acc.username),
      L.switchMsg.replace('%u', acc.username),
      [
        { text: L.cancel, style: 'cancel' },
        { text: L.switchBtn, onPress: () => performSignOutForSwitch({ mode: 'switch', acc }) },
      ]
    );
  };

  const handleRemove = (acc: SavedAccountEntry) => {
    if (acc.uid === currentUid) {
      return Alert.alert(L.title, L.removeActiveErr);
    }
    Alert.alert(
      L.removeTitle,
      L.removeMsg.replace('%u', acc.username),
      [
        { text: L.cancel, style: 'cancel' },
        {
          text: L.remove,
          style: 'destructive',
          onPress: async () => {
            const next = await removeSavedAccount(acc.uid);
            setAccounts(next);
          },
        },
      ]
    );
  };

  const handleSignOutOnly = () => {
    if (hasActiveUpload) return Alert.alert('Upload Active', L.uploadBusy);
    Alert.alert(L.signOut, 'Are you sure you want to log out?', [
      { text: L.cancel, style: 'cancel' },
      {
        text: L.signOut,
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          setPendingSwitchIntent(null);
          try {
            if (currentUid) await updateDoc(doc(db, 'users', currentUid), { isOnline: false }).catch(() => {});
            onClose();
            await signOut(auth);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.bg}>
        <View style={[s.sheet, { backgroundColor: c.card }]}>
          <View style={s.handle} />
          <View style={s.head}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>{L.title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}><Ionicons name="close" size={22} color={c.text} /></TouchableOpacity>
          </View>

          {busy ? (
            <ActivityIndicator color={BRAND} style={{ marginVertical: 30 }} />
          ) : (
            <ScrollView style={{ maxHeight: 310 }} showsVerticalScrollIndicator={false}>
              {accounts.map((acc) => {
                const isActive = acc.uid === currentUid;
                return (
                  <View key={acc.uid} style={[s.row, { borderBottomColor: c.border }]}>
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}
                      onPress={() => handleSelectAccount(acc)}
                    >
                      {acc.avatar ? (
                        <Image source={{ uri: acc.avatar }} style={s.av} />
                      ) : (
                        <View style={[s.av, { backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center' }]}>
                          <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 16 }}>
                            {(acc.username || 'U')[0].toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>
                            @{acc.username}
                          </Text>
                          <Ionicons name={acc.provider === 'google' ? 'logo-google' : 'mail-outline'} size={13} color={c.muted} />
                        </View>
                        {!!acc.fullName && (
                          <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>{acc.fullName}</Text>
                        )}
                      </View>
                      {isActive ? (
                        <View style={s.activePill}>
                          <Ionicons name="checkmark-circle" size={18} color="#10B981" />
                          <Text style={{ color: '#10B981', fontSize: 11, fontWeight: '800' }}>{L.active}</Text>
                        </View>
                      ) : (
                        <Ionicons name="swap-horizontal" size={19} color={c.muted} />
                      )}
                    </TouchableOpacity>
                    {!isActive && (
                      <TouchableOpacity onPress={() => handleRemove(acc)} style={{ padding: 6 }} hitSlop={8}>
                        <Ionicons name="close-circle-outline" size={20} color={c.muted} />
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          )}

          <Text style={{ color: c.muted, fontSize: 11, marginTop: 10 }}>{L.reauthNote}</Text>

          <View style={{ gap: 10, marginTop: 14 }}>
            <TouchableOpacity
              disabled={busy}
              onPress={() => performSignOutForSwitch({ mode: 'add' })}
              style={[s.addBtn, { backgroundColor: BRAND }]}
            >
              <Ionicons name="add-circle-outline" size={20} color={BRAND_TEXT} />
              <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 14 }}>{L.addAccount}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={busy}
              onPress={handleSignOutOnly}
              style={[s.outBtn, { borderColor: c.border }]}
            >
              <Ionicons name="log-out-outline" size={18} color="#EF4444" />
              <Text style={{ color: '#EF4444', fontWeight: '800', fontSize: 14 }}>{L.signOut}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 28 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#9CA3AF', alignSelf: 'center', marginBottom: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 0.5, gap: 6 },
  av: { width: 44, height: 44, borderRadius: 22 },
  activePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(16,185,129,0.12)' },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 14 },
  outBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 11, borderRadius: 14, borderWidth: 1 },
});

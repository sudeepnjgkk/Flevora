import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, ScrollView, TextInput,
  StyleSheet, ActivityIndicator, Alert, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  fetchAccountStatus, fetchMyReports, respondAppealInfo, submitModerationAppeal,
} from './moderationSystem';

type Tab = 'status' | 'appeals' | 'reports';

export function AccountStatusModal({
  visible,
  uid,
  onClose,
}: {
  visible: boolean;
  uid: string;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [tab, setTab] = useState<Tab>('status');
  const [loading, setLoading] = useState(false);
  const [account, setAccount] = useState<any>({ status: 'active', isVerified: false, suspensionReason: '' });
  const [actions, setActions] = useState<any[]>([]);
  const [appeals, setAppeals] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);

  const [appealTargetId, setAppealTargetId] = useState<string | null>(null);
  const [appealText, setAppealText] = useState('');
  const [replyAppealId, setReplyAppealId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const [st, rp] = await Promise.all([fetchAccountStatus(), fetchMyReports()]);
      if (st?.account) setAccount(st.account);
      setActions(Array.isArray(st?.actions) ? st.actions : []);
      setAppeals(Array.isArray(st?.appeals) ? st.appeals : []);
      setReports(Array.isArray(rp?.reports) ? rp.reports : []);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not load account status.');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const handleSubmitAppeal = async () => {
    if (!appealText.trim()) return Alert.alert('Required', 'Please explain why you are appealing.');
    setBusy(true);
    try {
      await submitModerationAppeal(appealTargetId || '', appealText.trim());
      setAppealTargetId(null);
      setAppealText('');
      Alert.alert('Appeal Submitted', 'Your appeal has been submitted for review.');
      load();
    } catch (e: any) {
      Alert.alert('Appeal Failed', e?.message || 'Could not submit appeal.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendInfo = async () => {
    if (!replyAppealId || !replyText.trim()) return;
    setBusy(true);
    try {
      await respondAppealInfo(replyAppealId, replyText.trim());
      setReplyAppealId(null);
      setReplyText('');
      load();
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not send response.');
    } finally {
      setBusy(false);
    }
  };

  const standingGood = account.status === 'active' && actions.filter((a) => a.status === 'active').length === 0;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Account Status & Appeals</Text>
          <TouchableOpacity onPress={load}><Ionicons name="refresh" size={21} color={c.text} /></TouchableOpacity>
        </View>

        <View style={[s.tabs, { borderBottomColor: c.border }]}>
          {(['status', 'appeals', 'reports'] as Tab[]).map((t) => (
            <TouchableOpacity key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && { borderBottomColor: BRAND, borderBottomWidth: 2 }]}>
              <Text style={{ color: tab === t ? c.text : c.muted, fontWeight: tab === t ? '800' : '600', textTransform: 'capitalize', fontSize: 13 }}>
                {t === 'status' ? 'Account Status' : t === 'appeals' ? `Appeals (${appeals.length})` : `My Reports (${reports.length})`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        >
          {tab === 'status' && (
            <View>
              <View style={[s.card, { backgroundColor: c.card, borderColor: standingGood ? '#22c55e' : '#ef4444' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name={standingGood ? 'checkmark-circle' : 'alert-circle'} size={28} color={standingGood ? '#22c55e' : '#ef4444'} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>
                      {account.status === 'banned' ? 'Account Banned' : account.status === 'suspended' ? 'Account Suspended' : standingGood ? 'Account in Good Standing' : 'Content Enforcement Notice'}
                    </Text>
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                      Verified Badge: {account.isVerified ? 'Verified ✓' : 'Standard Account'}
                    </Text>
                  </View>
                </View>
                {!!account.suspensionReason && (
                  <Text style={{ color: '#ef4444', fontSize: 12, marginTop: 8 }}>Reason: {account.suspensionReason}</Text>
                )}
              </View>

              <Text style={[s.sec, { color: c.muted }]}>MODERATION ACTIONS ({actions.length})</Text>
              {actions.length === 0 ? (
                <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={{ color: c.muted, fontSize: 13 }}>No content removals or account restrictions.</Text>
                </View>
              ) : actions.map((act) => (
                <View key={act.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={{ color: c.text, fontWeight: '800', textTransform: 'capitalize' }}>
                    {act.targetType} {act.action} ({act.status})
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>Reason: {act.reason}</Text>
                  <Text style={{ color: c.muted, fontSize: 11, marginTop: 2 }}>{new Date(act.createdAtMs || 0).toLocaleString()}</Text>
                  {act.appealEligible && act.status === 'active' && (
                    <TouchableOpacity onPress={() => { setAppealTargetId(act.id); setAppealText(''); }} style={[s.smBtn, { backgroundColor: BRAND, marginTop: 10 }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Appeal Decision</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          )}

          {tab === 'appeals' && (
            <View>
              {appeals.length === 0 ? (
                <Text style={{ color: c.muted, textAlign: 'center', marginTop: 30 }}>No appeals submitted.</Text>
              ) : appeals.map((ap) => (
                <View key={ap.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={{ color: c.text, fontWeight: '800', textTransform: 'uppercase', fontSize: 12 }}>{ap.status}</Text>
                  <Text style={{ color: c.text, marginTop: 4 }}>{ap.reason || ap.message}</Text>
                  {!!ap.decisionReason && <Text style={{ color: BRAND, fontSize: 12, marginTop: 4 }}>Decision: {ap.decisionReason}</Text>}
                  {ap.status === 'more_info_requested' && (
                    <TouchableOpacity onPress={() => { setReplyAppealId(ap.id); setReplyText(''); }} style={[s.smBtn, { backgroundColor: BRAND, marginTop: 10 }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Provide Additional Info</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          )}

          {tab === 'reports' && (
            <View>
              {reports.length === 0 ? (
                <Text style={{ color: c.muted, textAlign: 'center', marginTop: 30 }}>You haven't submitted any reports.</Text>
              ) : reports.map((rp) => (
                <View key={rp.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={{ color: c.text, fontWeight: '800', textTransform: 'capitalize' }}>
                    {rp.targetType} • {rp.reason}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>Status: {rp.status}</Text>
                  {!!rp.publicResolution && <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>Update: {rp.publicResolution}</Text>}
                </View>
              ))}
            </View>
          )}
        </ScrollView>

        <Modal visible={appealTargetId !== null} transparent animationType="fade" onRequestClose={() => setAppealTargetId(null)}>
          <View style={s.overlay}>
            <View style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[s.title, { color: c.text, marginBottom: 8 }]}>Submit Appeal</Text>
              <TextInput value={appealText} onChangeText={setAppealText} placeholder="Explain why this decision should be reviewed..." placeholderTextColor={c.muted} multiline style={[s.inp, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setAppealTargetId(null)} style={[s.smBtn, { flex: 1, backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity onPress={handleSubmitAppeal} disabled={busy} style={[s.smBtn, { flex: 1, backgroundColor: BRAND }]}>
                  {busy ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Submit</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <Modal visible={replyAppealId !== null} transparent animationType="fade" onRequestClose={() => setReplyAppealId(null)}>
          <View style={s.overlay}>
            <View style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[s.title, { color: c.text, marginBottom: 8 }]}>Additional Information</Text>
              <TextInput value={replyText} onChangeText={setReplyText} placeholder="Provide requested details..." placeholderTextColor={c.muted} multiline style={[s.inp, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setReplyAppealId(null)} style={[s.smBtn, { flex: 1, backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity onPress={handleSendInfo} disabled={busy} style={[s.smBtn, { flex: 1, backgroundColor: BRAND }]}>
                  {busy ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Send</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  title: { fontSize: 17, fontWeight: '800' },
  tabs: { flexDirection: 'row', borderBottomWidth: 0.5 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 11 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  sec: { fontSize: 11, fontWeight: '800', marginBottom: 8, marginTop: 4 },
  smBtn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18 },
  sheet: { borderRadius: 16, borderWidth: 1, padding: 16 },
  inp: { borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 90, marginBottom: 12, textAlignVertical: 'top' },
});

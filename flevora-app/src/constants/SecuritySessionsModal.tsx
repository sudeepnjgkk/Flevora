import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, ScrollView, TextInput,
  StyleSheet, ActivityIndicator, Alert, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { signOut } from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { unregisterDevicePushToken } from './push';
import {
  SecuritySessionItem, TwoFactorStatus, clearLocalSessionId, disableEmail2FA,
  fetchSecurityOverview, logoutAllOtherSessions, logoutTargetSession,
  regenerateRecoveryCodes, revokeAllSessionsGlobally, sendLoginOTP,
  startEmail2FAEnrollment, verifyEmail2FAEnrollment, verifyLoginOTP, verifyRecoveryCode,
} from './securitySessionsSystem';

export function SecuritySessionsModal({
  visible,
  uid,
  onClose,
}: {
  visible: boolean;
  uid: string;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [sessions, setSessions] = useState<SecuritySessionItem[]>([]);
  const [twoFa, setTwoFa] = useState<TwoFactorStatus>({
    enabled: false, email: '', recoveryCodesRemaining: 0, emailProviderConfigured: false,
  });
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [busyOtp, setBusyOtp] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const res = await fetchSecurityOverview();
      setSessions(res.sessions);
      setTwoFa(res.twoFactor);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not load sessions.');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    if (!visible || !uid) return;
    load();
    const unsub = onSnapshot(
      query(collection(db, 'users', uid, 'security_events'), orderBy('createdAtMs', 'desc'), limit(15)),
      (snap) => setEvents(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    return unsub;
  }, [visible, uid, load]);

  const handleLogoutOther = () => {
    Alert.alert('Log Out Other Devices', 'Revoke all other active Flevora sessions except this device?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out Others',
        style: 'destructive',
        onPress: async () => {
          try {
            const res = await logoutAllOtherSessions();
            Alert.alert('Done', `Logged out ${res?.revokedCount || 0} other session(s).`);
            load();
          } catch (e: any) {
            Alert.alert('Failed', e?.message || 'Could not log out other devices.');
          }
        },
      },
    ]);
  };

  const handleLogoutAllGlobal = () => {
    Alert.alert('Log Out All Devices', 'This revokes Firebase tokens globally and signs out EVERY device including this one.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out All',
        style: 'destructive',
        onPress: async () => {
          try {
            await revokeAllSessionsGlobally();
            await unregisterDevicePushToken(uid);
            await clearLocalSessionId();
            onClose();
            await signOut(auth);
          } catch (e: any) {
            Alert.alert('Failed', e?.message || 'Could not revoke all sessions.');
          }
        },
      },
    ]);
  };

  const handleStart2FA = async () => {
    if (!twoFa.emailProviderConfigured) {
      Alert.alert('Email Provider Not Configured', 'Admin must set RESEND_API_KEY and SECURITY_EMAIL_FROM in Vercel before enabling Email OTP 2FA.');
      return;
    }
    setBusyOtp(true);
    try {
      const res = await startEmail2FAEnrollment();
      setChallengeId(res.challengeId);
      setOtpCode('');
      setOtpModalOpen(true);
    } catch (e: any) {
      Alert.alert('2FA Setup', e?.message || 'Could not start Email 2FA.');
    } finally {
      setBusyOtp(false);
    }
  };

  const handleVerifyEnroll = async () => {
    if (!otpCode.trim()) return;
    setBusyOtp(true);
    try {
      const res = await verifyEmail2FAEnrollment(challengeId, otpCode.trim());
      setOtpModalOpen(false);
      setRecoveryCodes(res.recoveryCodes || []);
      load();
    } catch (e: any) {
      Alert.alert('Verification Failed', e?.message || 'Invalid or expired code.');
    } finally {
      setBusyOtp(false);
    }
  };

  const handleDisable2FA = () => {
    Alert.alert('Disable Email 2FA', 'Are you sure you want to turn off Two-Factor Authentication?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Disable',
        style: 'destructive',
        onPress: async () => {
          try {
            await disableEmail2FA();
            load();
          } catch (e: any) {
            Alert.alert('Error', e?.message || 'Please sign in again before disabling 2FA.');
          }
        },
      },
    ]);
  };

  const activeCount = sessions.filter((x) => x.status === 'active').length;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Sessions & 2FA Security</Text>
          <TouchableOpacity onPress={load}><Ionicons name="refresh" size={21} color={c.text} /></TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        >
          <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[s.secTitle, { color: c.text }]}>Where You're Logged In ({activeCount} active)</Text>
            {sessions.map((sess) => (
              <View key={sess.sessionId} style={[s.sessRow, { borderBottomColor: c.border }]}>
                <Ionicons name={sess.operatingSystem === 'ios' ? 'phone-portrait-outline' : 'logo-android'} size={22} color={sess.status === 'active' ? BRAND : c.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>
                    {sess.deviceName} {sess.isCurrentDevice ? '• This Device' : ''}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 11 }}>
                    {sess.operatingSystem} {sess.operatingSystemVersion} • {sess.status.toUpperCase()} • {new Date(sess.lastActiveAtMs).toLocaleString()}
                  </Text>
                </View>
                {sess.status === 'active' && !sess.isCurrentDevice && (
                  <TouchableOpacity onPress={async () => { await logoutTargetSession(sess.sessionId); load(); }} style={[s.smBtn, { backgroundColor: '#fee2e2' }]}>
                    <Text style={{ color: '#dc2626', fontSize: 11, fontWeight: '800' }}>Log Out</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity onPress={handleLogoutOther} style={[s.btn, { flex: 1, backgroundColor: c.input }]}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 12 }}>Log Out Others</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleLogoutAllGlobal} style={[s.btn, { flex: 1, backgroundColor: '#ef4444' }]}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>Log Out All Devices</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[s.secTitle, { color: c.text }]}>Two-Factor Authentication (Email OTP)</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>
              Status: {twoFa.enabled ? `Enabled (${twoFa.email})` : 'Off'} • Recovery codes left: {twoFa.recoveryCodesRemaining}
            </Text>
            {!twoFa.emailProviderConfigured && (
              <Text style={{ color: '#f59e0b', fontSize: 11, marginTop: 4 }}>
                Email delivery requires RESEND_API_KEY + SECURITY_EMAIL_FROM on Vercel.
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              {twoFa.enabled ? (
                <>
                  <TouchableOpacity onPress={async () => { const r = await regenerateRecoveryCodes(); setRecoveryCodes(r.recoveryCodes || []); load(); }} style={[s.btn, { flex: 1, backgroundColor: c.input }]}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>New Recovery Codes</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={handleDisable2FA} style={[s.btn, { flex: 1, backgroundColor: '#fee2e2' }]}>
                    <Text style={{ color: '#dc2626', fontWeight: '800', fontSize: 12 }}>Disable 2FA</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity onPress={handleStart2FA} disabled={busyOtp} style={[s.btn, { flex: 1, backgroundColor: BRAND }]}>
                  {busyOtp ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Enable Email OTP 2FA</Text>}
                </TouchableOpacity>
              )}
            </View>
          </View>

          <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[s.secTitle, { color: c.text }]}>Recent Security Events</Text>
            {events.length === 0 ? (
              <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>No security events recorded yet.</Text>
            ) : events.map((ev) => (
              <View key={ev.id} style={[s.sessRow, { borderBottomColor: c.border }]}>
                <Ionicons name="shield-checkmark-outline" size={18} color={BRAND} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>{ev.summary || ev.type}</Text>
                  <Text style={{ color: c.muted, fontSize: 11 }}>{new Date(ev.createdAtMs || 0).toLocaleString()}</Text>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>

        <Modal visible={otpModalOpen} transparent animationType="fade" onRequestClose={() => setOtpModalOpen(false)}>
          <View style={s.overlay}>
            <View style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[s.secTitle, { color: c.text }]}>Enter 6-Digit Email Code</Text>
              <TextInput value={otpCode} onChangeText={setOtpCode} keyboardType="numeric" maxLength={6} placeholder="123456" placeholderTextColor={c.muted} style={[s.inp, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => setOtpModalOpen(false)} style={[s.btn, { flex: 1, backgroundColor: c.input }]}><Text style={{ color: c.text, fontWeight: '700' }}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity onPress={handleVerifyEnroll} disabled={busyOtp} style={[s.btn, { flex: 1, backgroundColor: BRAND }]}>
                  {busyOtp ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Verify</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <Modal visible={!!recoveryCodes} transparent animationType="fade" onRequestClose={() => setRecoveryCodes(null)}>
          <View style={s.overlay}>
            <View style={[s.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[s.secTitle, { color: c.text }]}>Save Your Backup Recovery Codes</Text>
              <Text style={{ color: c.muted, fontSize: 12, marginTop: 4, marginBottom: 10 }}>
                Shown ONCE. Keep them safe — each code can be used once if you lose email access.
              </Text>
              {(recoveryCodes || []).map((rc) => (
                <Text key={rc} style={{ color: BRAND, fontWeight: '900', fontSize: 15, letterSpacing: 1.5, marginVertical: 2 }}>{rc}</Text>
              ))}
              <TouchableOpacity onPress={() => setRecoveryCodes(null)} style={[s.btn, { backgroundColor: BRAND, marginTop: 14 }]}>
                <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>I Saved Them</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

export function TwoFactorChallengeModal({ visible, onVerified }: { visible: boolean; onVerified: () => void }) {
  const { c } = useTheme();
  const [challengeId, setChallengeId] = useState('');
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [busy, setBusy] = useState(false);

  const sendCode = async () => {
    setBusy(true);
    try {
      const res = await sendLoginOTP();
      setChallengeId(res.challengeId);
      Alert.alert('Code Sent', 'Check your registered email for the 6-digit code.');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not send OTP.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (visible && !useRecovery && !challengeId) sendCode();
  }, [visible]);

  const submit = async () => {
    if (!code.trim()) return;
    setBusy(true);
    try {
      if (useRecovery) await verifyRecoveryCode(code.trim());
      else await verifyLoginOTP(challengeId, code.trim());
      onVerified();
    } catch (e: any) {
      Alert.alert('Verification Failed', e?.message || 'Invalid code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide">
      <View style={[s.wrap, { backgroundColor: c.background, padding: 20, justifyContent: 'center' }]}>
        <Text style={[s.secTitle, { color: c.text, fontSize: 20 }]}>Two-Factor Verification</Text>
        <Text style={{ color: c.muted, fontSize: 13, marginTop: 6, marginBottom: 14 }}>
          {useRecovery ? 'Enter one of your 8-character backup recovery codes.' : 'Enter the 6-digit code sent to your email.'}
        </Text>
        <TextInput value={code} onChangeText={setCode} placeholder={useRecovery ? 'XXXX-XXXX' : '123456'} placeholderTextColor={c.muted} style={[s.inp, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
        <TouchableOpacity onPress={submit} disabled={busy} style={[s.btn, { backgroundColor: BRAND }]}>
          {busy ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Verify & Continue</Text>}
        </TouchableOpacity>
        {!useRecovery && (
          <TouchableOpacity onPress={sendCode} disabled={busy} style={[s.btn, { backgroundColor: c.input, marginTop: 10 }]}>
            <Text style={{ color: c.text, fontWeight: '700' }}>Resend Email Code</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => { setUseRecovery(!useRecovery); setCode(''); }} style={{ marginTop: 14, alignItems: 'center' }}>
          <Text style={{ color: BRAND, fontWeight: '700' }}>{useRecovery ? 'Use Email OTP Instead' : 'Use Backup Recovery Code'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => signOut(auth)} style={{ marginTop: 18, alignItems: 'center' }}>
          <Text style={{ color: '#ef4444', fontWeight: '700' }}>Sign Out</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  title: { fontSize: 17, fontWeight: '800' },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  secTitle: { fontSize: 15, fontWeight: '800' },
  sessRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 0.5 },
  smBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  btn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18 },
  sheet: { borderRadius: 16, borderWidth: 1, padding: 16 },
  inp: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginVertical: 10, fontSize: 16 },
});
            

import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, Switch, Alert, ActivityIndicator, StyleSheet, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Device from 'expo-device';
import { sendEmailVerification, sendPasswordResetEmail } from 'firebase/auth';
import { deleteDoc, doc } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  exportUserPersonalData, fetchSecurityLogsAndDevices, logSecurityEvent, registerCurrentDeviceSession,
} from './privacySystem';

export function HiddenWordsManagerView({
  words, spamFilter, onSaveWords, onToggleSpam,
}: {
  words: string[];
  spamFilter: boolean;
  onSaveWords: (next: string[]) => Promise<void>;
  onToggleSpam: (val: boolean) => Promise<void>;
}) {
  const { c } = useTheme();
  const [list, setList] = useState<string[]>(words);
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => { setList(words); }, [words]);

  const addTerm = async () => {
    const clean = input.trim().toLowerCase();
    if (!clean) return;
    if (list.includes(clean)) return Alert.alert('Already Added', `"${clean}" is already in your list.`);
    const next = [clean, ...list];
    setList(next);
    setInput('');
    await onSaveWords(next);
  };

  const removeTerm = async (term: string) => {
    const next = list.filter((w) => w !== term);
    setList(next);
    await onSaveWords(next);
  };

  const filtered = list.filter((w) => !search.trim() || w.includes(search.trim().toLowerCase()));

  return (
    <ScrollView contentContainerStyle={s.pad}>
      <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={s.rowBetween}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>Keyword-Based Spam Filter</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
              Automatically hides comments & message requests matching common spam phrases or multiple links (keyword-based only, no AI moderation).
            </Text>
          </View>
          <Switch value={spamFilter} onValueChange={onToggleSpam} trackColor={{ true: BRAND }} />
        </View>
      </View>

      <Text style={[s.sec, { color: c.muted }]}>ADD CUSTOM WORD OR PHRASE</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          style={[s.input, { flex: 1, backgroundColor: c.input, borderColor: c.border, color: c.text }]}
          placeholder="Add word or phrase..."
          placeholderTextColor={c.muted}
          value={input}
          onChangeText={setInput}
          autoCapitalize="none"
        />
        <TouchableOpacity onPress={addTerm} style={[s.addBtn, { backgroundColor: BRAND }]}>
          <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Add</Text>
        </TouchableOpacity>
      </View>

      <TextInput
        style={[s.input, { backgroundColor: c.input, borderColor: c.border, color: c.text, marginTop: 10 }]}
        placeholder="Search hidden words..."
        placeholderTextColor={c.muted}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
      />

      <Text style={[s.sec, { color: c.muted, marginTop: 12 }]}>CUSTOM HIDDEN WORDS ({list.length})</Text>
      {filtered.length === 0 ? (
        <Text style={{ color: c.muted, textAlign: 'center', marginTop: 20 }}>
          {list.length === 0 ? 'No custom hidden words yet.' : 'No words match your search.'}
        </Text>
      ) : filtered.map((term) => (
        <View key={term} style={[s.wordRow, { borderBottomColor: c.border }]}>
          <Text style={{ color: c.text, fontWeight: '600', flex: 1 }}>{term}</Text>
          <TouchableOpacity onPress={() => removeTerm(term)} hitSlop={8}>
            <Ionicons name="trash-outline" size={18} color={c.danger} />
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
}

export function AccountSecurityCenterView({ uid }: { uid: string }) {
  const { c } = useTheme();
  const user = auth.currentUser;
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [sendingVerify, setSendingVerify] = useState(false);

  const loadSecurity = async () => {
    setLoading(true);
    const devName = Device.modelName || Device.deviceName || 'Mobile Device';
    await registerCurrentDeviceSession(uid, devName, Platform.OS);
    const data = await fetchSecurityLogsAndDevices(uid);
    setEvents(data.events);
    setDevices(data.devices);
    setLoading(false);
  };

  useEffect(() => { loadSecurity(); }, [uid]);

  const handleVerifyEmail = async () => {
    if (!user) return;
    setSendingVerify(true);
    try {
      await sendEmailVerification(user);
      await logSecurityEvent(uid, 'email_verification_sent', `Sent verification email to ${user.email}`);
      Alert.alert('Email Sent', `Verification link sent to ${user.email}.`);
    } catch {
      Alert.alert('Error', 'Could not send verification email right now.');
    } finally {
      setSendingVerify(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!user?.email) return Alert.alert('Unavailable', 'No email linked to this account.');
    try {
      await sendPasswordResetEmail(auth, user.email);
      await logSecurityEvent(uid, 'password_reset_requested', `Reset link sent to ${user.email}`);
      Alert.alert('Email Sent', `Password reset link sent to ${user.email}.`);
    } catch {
      Alert.alert('Error', 'Could not send reset email.');
    }
  };

  const removeDeviceRecord = async (devId: string) => {
    await deleteDoc(doc(db, 'users', uid, 'devices', devId)).catch(() => {});
    setDevices((prev) => prev.filter((d) => d.id !== devId));
  };

  const providers = (user?.providerData || []).map((p) => p.providerId).join(', ') || 'email/password';

  return (
    <ScrollView contentContainerStyle={s.pad}>
      <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>Authentication Status</Text>
        <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>Email: {user?.email || 'Not set'}</Text>
        <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>Sign-in Provider(s): {providers}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
          <Ionicons name={user?.emailVerified ? 'checkmark-circle' : 'alert-circle'} size={16} color={user?.emailVerified ? c.success : '#F59E0B'} />
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>
            {user?.emailVerified ? 'Email Verified' : 'Email Not Verified'}
          </Text>
        </View>
        {!user?.emailVerified && (
          <TouchableOpacity onPress={handleVerifyEmail} disabled={sendingVerify} style={[s.btn, { backgroundColor: BRAND, marginTop: 10 }]}>
            {sendingVerify ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Send Verification Email</Text>}
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={handlePasswordReset} style={[s.btn, { backgroundColor: c.input, marginTop: 8 }]}>
          <Text style={{ color: c.text, fontWeight: '700' }}>Send Password Reset Email</Text>
        </TouchableOpacity>
      </View>

      <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>Two-Factor Authentication (2FA / MFA)</Text>
        <Text style={{ color: c.muted, fontSize: 12, marginTop: 4, lineHeight: 17 }}>
          Status: Not Enabled. Real SMS/TOTP MFA requires Firebase Identity Platform (Blaze) + server verification. Flevora does not simulate fake 2FA toggles.
        </Text>
      </View>

      <Text style={[s.sec, { color: c.muted }]}>REGISTERED DEVICES ({devices.length})</Text>
      {loading ? <ActivityIndicator color={c.accentText} /> : devices.map((d) => (
        <View key={d.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={s.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '700' }}>{d.deviceName || 'Device'} ({d.platform || 'mobile'})</Text>
              <Text style={{ color: c.muted, fontSize: 11, marginTop: 2 }}>
                Last seen: {d.lastActiveMs ? new Date(d.lastActiveMs).toLocaleString() : 'Active'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => removeDeviceRecord(d.id)}>
              <Text style={{ color: c.danger, fontWeight: '700', fontSize: 12 }}>Remove</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
      <Text style={{ color: c.muted, fontSize: 11, marginBottom: 10 }}>
        Note: Remote session token revocation requires Firebase Admin SDK (Blaze). Removing a device clears its local record only.
      </Text>

      <Text style={[s.sec, { color: c.muted }]}>RECENT SECURITY ACTIVITY</Text>
      {events.length === 0 ? (
        <Text style={{ color: c.muted, fontSize: 12 }}>No recent security events recorded.</Text>
      ) : events.map((ev) => (
        <View key={ev.id} style={[s.wordRow, { borderBottomColor: c.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>{ev.eventType}</Text>
            <Text style={{ color: c.muted, fontSize: 11 }}>{ev.detail}</Text>
          </View>
          <Text style={{ color: c.muted, fontSize: 10 }}>
            {ev.createdAtMs ? new Date(ev.createdAtMs).toLocaleDateString() : ''}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

export function DataPrivacyExportView({ uid }: { uid: string }) {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);

  const runExport = async () => {
    setBusy(true);
    try {
      await exportUserPersonalData(uid);
      await logSecurityEvent(uid, 'data_export', 'Exported personal JSON summary');
    } catch {
      Alert.alert('Export Failed', 'Could not export data.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={s.pad}>
      <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>Download Personal Information</Text>
        <Text style={{ color: c.muted, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
          Exports a JSON summary of your profile, privacy settings, and up to 100 posts/stories directly from your device. Full ZIP media archives and complete DM history exports require backend infrastructure (Blaze).
        </Text>
        <TouchableOpacity onPress={runExport} disabled={busy} style={[s.btn, { backgroundColor: BRAND, marginTop: 12 }]}>
          {busy ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Export My Data (JSON)</Text>}
        </TouchableOpacity>
      </View>

      <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>Data Retention & Deletion Policy</Text>
        <Text style={{ color: c.muted, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
          • Deactivating hides your profile until you log back in.{'\n'}
          • Deleting your account removes your user profile, posts, and stories.{'\n'}
          • Safety reports, shared DM messages, and comment subcollections may persist unless cleaned by server-side administration.
        </Text>
      </View>
    </ScrollView>
  );
}

export function UserSafetyGuideView() {
  const { c } = useTheme();
  const tips = [
    { t: 'Unwanted Interactions & Harassment', d: 'Use Restrict to hide a user’s comments from others without alerting them, or Block to stop all profile, DM, Live, and content access.' },
    { t: 'Private Account & Follow Requests', d: 'Turn on Private Account so only approved followers see your posts, reels, stories, and Live streams.' },
    { t: 'Message & Group Safety', d: 'Limit who can send message requests or add you to groups in Privacy Hub → Messages & Groups.' },
    { t: 'Account Protection', d: 'Never share your password or verification links. Keep your email verified in the Security Center.' },
    { t: 'Reporting Content', d: 'Reports are stored in Firestore for review. Flevora Spark Plan does not guarantee automated or 24/7 human moderation.' },
  ];
  return (
    <ScrollView contentContainerStyle={s.pad}>
      {tips.map((tip) => (
        <View key={tip.t} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>{tip.t}</Text>
          <Text style={{ color: c.muted, fontSize: 12, marginTop: 4, lineHeight: 18 }}>{tip.d}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  pad: { padding: 14, gap: 10, paddingBottom: 40 },
  sec: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  addBtn: { paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  btn: { paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  wordRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 0.5 },
});

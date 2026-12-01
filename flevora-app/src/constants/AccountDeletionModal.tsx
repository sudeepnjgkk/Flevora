import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, ScrollView, TextInput,
  StyleSheet, ActivityIndicator, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EmailAuthProvider, reauthenticateWithCredential, signOut } from 'firebase/auth';
import { auth } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  DeletionJobStatus, cleanupLocalAccountData, fetchDeletionStatus,
  requestAccountDeletion, stepAccountDeletion,
} from './accountDeletionSystem';

export function AccountDeletionModal({
  visible,
  uid,
  onExportData,
  onClose,
}: {
  visible: boolean;
  uid: string;
  onExportData?: () => void;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const user = auth.currentUser;
  const hasPasswordProvider = Boolean(user?.providerData?.some((p) => p.providerId === 'password'));

  const [step, setStep] = useState<'info' | 'confirm' | 'progress'>('info');
  const [password, setPassword] = useState('');
  const [confirmWord, setConfirmWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<DeletionJobStatus | null>(null);
  const [errMsg, setErrMsg] = useState('');

  const refreshJob = useCallback(async () => {
    try {
      const st = await fetchDeletionStatus();
      if (st) {
        setJob(st);
        setStep('progress');
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (visible) {
      setErrMsg('');
      setPassword('');
      setConfirmWord('');
      setStep('info');
      refreshJob();
    }
  }, [visible, refreshJob]);

  const handleConfirmDelete = async () => {
    if (!user) return;
    if (confirmWord.trim().toUpperCase() !== 'DELETE') {
      Alert.alert('Confirmation Required', 'Please type DELETE in capital letters to confirm.');
      return;
    }
    setBusy(true);
    setErrMsg('');
    try {
      if (hasPasswordProvider && user.email) {
        if (!password) {
          setBusy(false);
          Alert.alert('Password Required', 'Please enter your current password to verify your identity.');
          return;
        }
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
        setPassword('');
      }
      await requestAccountDeletion('DELETE');
      setStep('progress');
      await runWorkerLoop();
    } catch (e: any) {
      if (e?.code === 'REAUTH_REQUIRED' || String(e?.message || '').includes('Recent authentication')) {
        Alert.alert('Re-authentication Required', 'For security, please log out and sign in again (or enter your password) before deleting.');
      } else {
        setErrMsg(e?.message || 'Could not start deletion. Check your password and try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const runWorkerLoop = async () => {
    setBusy(true);
    setErrMsg('');
    try {
      for (let i = 0; i < 8; i++) {
        const res = await stepAccountDeletion();
        const latest = await fetchDeletionStatus().catch(() => null);
        if (latest) setJob(latest);
        if (res.status === 'completed') {
          await cleanupLocalAccountData(uid);
          await signOut(auth).catch(() => {});
          Alert.alert('Account Deleted', 'Your account and owned media have been permanently deleted.');
          onClose();
          return;
        }
        if (!res.more) break;
      }
    } catch (e: any) {
      setErrMsg(e?.message || 'Cleanup paused. Tap Continue Cleanup to resume.');
    } finally {
      setBusy(false);
    }
  };

  const phaseLabel = (st?: string) => {
    if (st === 'confirmed') return 'Deletion queued';
    if (st === 'processing_firestore') return 'Removing your posts, reels, stories & scheduled content...';
    if (st === 'processing_relationships') return 'Updating followers, DMs & broadcast channels...';
    if (st === 'processing_media') return 'Deleting your Cloudinary photos & videos...';
    if (st === 'processing_auth') return 'Finalizing Firebase Authentication removal...';
    if (st === 'completed') return 'Account deletion completed';
    return 'Processing...';
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose} disabled={busy}>
            <Ionicons name="arrow-back" size={24} color={c.text} />
          </TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Delete Account</Text>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          {step === 'info' && (
            <View>
              <View style={[s.card, { backgroundColor: c.card, borderColor: '#ef4444' }]}>
                <Text style={{ color: '#ef4444', fontSize: 16, fontWeight: '800' }}>Permanent Account Deletion</Text>
                <Text style={{ color: c.muted, fontSize: 13, marginTop: 8, lineHeight: 20 }}>
                  • Your profile, posts, reels, stories, highlights, notes, and scheduled posts will be permanently deleted.{'\n'}
                  • Your uploaded photos and videos on Cloudinary will be verified and deleted.{'\n'}
                  • Your device push tokens and follower relationships will be removed.{'\n'}
                  • Shared DMs & group messages for other participants remain intact, with your membership removed.{'\n'}
                  • This action cannot be undone once processing starts.
                </Text>
              </View>

              {!!onExportData && (
                <TouchableOpacity onPress={onExportData} style={[s.card, { backgroundColor: c.card, borderColor: c.border, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                  <Ionicons name="download-outline" size={20} color={BRAND} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '700' }}>Export Your Information First</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>Download a copy of your profile & posts before deleting.</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.muted} />
                </TouchableOpacity>
              )}

              <TouchableOpacity onPress={() => setStep('confirm')} style={[s.btn, { backgroundColor: '#ef4444', marginTop: 10 }]}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Continue to Deletion</Text>
              </TouchableOpacity>
            </View>
          )}

          {step === 'confirm' && (
            <View>
              <Text style={{ color: c.text, fontSize: 15, fontWeight: '800', marginBottom: 6 }}>Verify & Confirm</Text>
              <Text style={{ color: c.muted, fontSize: 12, marginBottom: 12 }}>
                {hasPasswordProvider
                  ? 'Enter your current password and type DELETE below.'
                  : 'Signed in with Google. Type DELETE below (if your session is older than 10 minutes, please sign out and sign in again).'}
              </Text>

              {hasPasswordProvider && (
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Current Password"
                  placeholderTextColor={c.muted}
                  secureTextEntry
                  style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]}
                />
              )}

              <TextInput
                value={confirmWord}
                onChangeText={setConfirmWord}
                placeholder='Type "DELETE" to confirm'
                placeholderTextColor={c.muted}
                autoCapitalize="characters"
                style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]}
              />

              {!!errMsg && <Text style={{ color: '#ef4444', fontSize: 12, marginBottom: 10 }}>{errMsg}</Text>}

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <TouchableOpacity onPress={() => setStep('info')} disabled={busy} style={[s.btn, { flex: 1, backgroundColor: c.input }]}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>Back</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleConfirmDelete} disabled={busy} style={[s.btn, { flex: 2, backgroundColor: '#ef4444' }]}>
                  {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '800' }}>Delete Forever</Text>}
                </TouchableOpacity>
              </View>
            </View>
          )}

          {step === 'progress' && (
            <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>Account Deletion Status</Text>
              <Text style={{ color: BRAND, fontWeight: '700', fontSize: 13, marginTop: 6 }}>{phaseLabel(job?.status)}</Text>
              {!!job?.requestId && <Text style={{ color: c.muted, fontSize: 11, marginTop: 4 }}>Request ID: {job.requestId}</Text>}
              <Text style={{ color: c.muted, fontSize: 12, marginTop: 10, lineHeight: 20 }}>
                Posts/Reels removed: {job?.deletedPosts || 0}{'\n'}
                Stories removed: {job?.deletedStories || 0}{'\n'}
                Cloudinary media deleted: {job?.deletedMedia || 0}{'\n'}
                Pending media: {job?.pendingMediaCount || 0}
                {(job?.failedMediaCount || 0) > 0 ? `\nMedia retry needed: ${job?.failedMediaCount}` : ''}
              </Text>
              {!!errMsg && <Text style={{ color: '#ef4444', fontSize: 12, marginTop: 8 }}>{errMsg}</Text>}

              {job?.status !== 'completed' && (
                <TouchableOpacity onPress={runWorkerLoop} disabled={busy} style={[s.btn, { backgroundColor: BRAND, marginTop: 14 }]}>
                  {busy ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Continue Cleanup</Text>}
                </TouchableOpacity>
              )}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  title: { fontSize: 17, fontWeight: '800' },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  inp: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, marginBottom: 10, fontSize: 14 },
  btn: { paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
});
                  

import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, ScrollView, StyleSheet,
  ActivityIndicator, Alert, RefreshControl, Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  DataExportJob, EXPORT_CATEGORIES, cancelDataExport, fetchDataExports,
  getSecureExportDownloadUrl, requestDataExport, retryDataExport,
} from './dataExportSystem';

export function DataExportModal({
  visible,
  uid,
  isDeleting,
  onClose,
}: {
  visible: boolean;
  uid: string;
  isDeleting?: boolean;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [selected, setSelected] = useState<string[]>(EXPORT_CATEGORIES.map((x) => x.key));
  const [exportsList, setExportsList] = useState<DataExportJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    setError('');
    try {
      const list = await fetchDataExports();
      setExportsList(list);
    } catch (e: any) {
      setError(e?.message || 'Could not load export history.');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const toggleCat = (key: string) => {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleRequest = () => {
    if (isDeleting) {
      Alert.alert('Unavailable', 'Data export is unavailable while account deletion is active.');
      return;
    }
    if (selected.length === 0) {
      Alert.alert('Select Categories', 'Please select at least 1 category to export.');
      return;
    }
    Alert.alert(
      'Confirm Data Export',
      'Your archive will include sensitive personal information in JSON/HTML format inside a ZIP file. Ready archives expire after 7 days, and download links expire after 10 minutes.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Request Export',
          onPress: async () => {
            setSubmitting(true);
            try {
              await requestDataExport(selected);
              await load();
              Alert.alert('Export Requested', 'Your personal data archive is being prepared.');
            } catch (e: any) {
              Alert.alert('Export Failed', e?.message || 'Could not create export request.');
            } finally {
              setSubmitting(false);
            }
          },
        },
      ]
    );
  };

  const handleDownload = async (job: DataExportJob) => {
    setDownloadingId(job.exportId);
    try {
      const { url } = await getSecureExportDownloadUrl(job.exportId);
      await WebBrowser.openBrowserAsync(url).catch(async () => {
        await Linking.openURL(url);
      });
    } catch (e: any) {
      Alert.alert('Download Unavailable', e?.message || 'Could not generate secure download link.');
      load();
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRetry = async (exportId: string) => {
    try {
      await retryDataExport(exportId);
      load();
    } catch (e: any) {
      Alert.alert('Retry Failed', e?.message || 'Could not retry export.');
    }
  };

  const handleCancel = async (exportId: string) => {
    try {
      await cancelDataExport(exportId);
      load();
    } catch (e: any) {
      Alert.alert('Cancel Failed', e?.message || 'Could not cancel export.');
    }
  };

  const statusColor = (st: string) => {
    if (st === 'ready') return '#22c55e';
    if (st === 'failed') return '#ef4444';
    if (st === 'expired' || st === 'canceled') return c.muted;
    return BRAND;
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Download Your Information</Text>
          <TouchableOpacity onPress={load}><Ionicons name="refresh" size={21} color={c.text} /></TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        >
          <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>Request a Copy of Your Flevora Data</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
              Generates a ZIP archive with your profile, posts, reels, stories, relationships, authored DMs, and activity. Other users' private info and auth secrets are never included.
            </Text>
          </View>

          <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <View style={s.rowBetween}>
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>Select Categories ({selected.length}/{EXPORT_CATEGORIES.length})</Text>
              <TouchableOpacity onPress={() => setSelected(selected.length === EXPORT_CATEGORIES.length ? [] : EXPORT_CATEGORIES.map((x) => x.key))}>
                <Text style={{ color: BRAND, fontWeight: '700', fontSize: 12 }}>
                  {selected.length === EXPORT_CATEGORIES.length ? 'Clear All' : 'Select All'}
                </Text>
              </TouchableOpacity>
            </View>
            {EXPORT_CATEGORIES.map((cat) => {
              const checked = selected.includes(cat.key);
              return (
                <TouchableOpacity key={cat.key} onPress={() => toggleCat(cat.key)} style={[s.catRow, { borderBottomColor: c.border }]}>
                  <Text style={{ color: c.text, fontSize: 13, flex: 1 }}>{cat.label}</Text>
                  <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={20} color={checked ? BRAND : c.muted} />
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity onPress={handleRequest} disabled={submitting || isDeleting} style={[s.btn, { backgroundColor: isDeleting ? c.muted : BRAND, marginTop: 12 }]}>
              {submitting ? <ActivityIndicator color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Request Export</Text>}
            </TouchableOpacity>
          </View>

          <Text style={{ color: c.muted, fontSize: 12, fontWeight: '800', marginBottom: 8, marginTop: 4 }}>EXPORT HISTORY</Text>
          {!!error && <Text style={{ color: '#ef4444', fontSize: 12, marginBottom: 8 }}>{error}</Text>}
          {exportsList.length === 0 && !loading ? (
            <View style={[s.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center', paddingVertical: 24 }]}>
              <Ionicons name="archive-outline" size={32} color={c.muted} />
              <Text style={{ color: c.muted, fontSize: 13, marginTop: 6 }}>No export requests yet.</Text>
            </View>
          ) : (
            exportsList.map((job) => (
              <View key={job.exportId} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={s.rowBetween}>
                  <View style={[s.badge, { backgroundColor: statusColor(job.status) }]}>
                    <Text style={{ color: job.status === 'collecting' || job.status === 'requested' ? BRAND_TEXT : '#fff', fontSize: 10, fontWeight: '800', textTransform: 'uppercase' }}>
                      {job.status}
                    </Text>
                  </View>
                  <Text style={{ color: c.muted, fontSize: 11 }}>{new Date(job.createdAtMs).toLocaleString()}</Text>
                </View>
                <Text style={{ color: c.muted, fontSize: 11, marginTop: 6 }}>
                  Categories: {job.categories?.length || 0} {job.status === 'ready' && job.expiresAtMs ? `• Expires ${new Date(job.expiresAtMs).toLocaleDateString()}` : ''}
                </Text>
                {job.status === 'expired' && (
                  <Text style={{ color: c.muted, fontSize: 11, marginTop: 4 }}>This download has expired. Request a new export above.</Text>
                )}
                {job.status === 'failed' && !!job.errorSafe && (
                  <Text style={{ color: '#ef4444', fontSize: 11, marginTop: 4 }}>{job.errorSafe}</Text>
                )}

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  {job.status === 'ready' && (
                    <TouchableOpacity onPress={() => handleDownload(job)} disabled={downloadingId === job.exportId} style={[s.smBtn, { backgroundColor: BRAND, flex: 1 }]}>
                      {downloadingId === job.exportId ? <ActivityIndicator size="small" color={BRAND_TEXT} /> : <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Download ZIP</Text>}
                    </TouchableOpacity>
                  )}
                  {job.status === 'failed' && (
                    <TouchableOpacity onPress={() => handleRetry(job.exportId)} style={[s.smBtn, { backgroundColor: BRAND, flex: 1 }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Retry</Text>
                    </TouchableOpacity>
                  )}
                  {(job.status === 'requested' || job.status === 'collecting') && (
                    <TouchableOpacity onPress={() => handleCancel(job.exportId)} style={[s.smBtn, { backgroundColor: '#fee2e2', flex: 1 }]}>
                      <Text style={{ color: '#dc2626', fontWeight: '700', fontSize: 12 }}>Cancel</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 0.5 },
  btn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  smBtn: { paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
});
                      

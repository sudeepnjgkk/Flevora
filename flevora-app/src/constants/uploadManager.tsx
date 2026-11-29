import React, { createContext, useContext, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  deleteReelDraft, publishReelToFirestore, ReelDraft, uploadFileWithProgress,
} from './reelsSystem';

interface UploadTaskParams {
  uid: string;
  me: any;
  allUsers: any[];
  draft: ReelDraft;
  remixOf?: { postId: string; username: string } | null;
  onSuccess?: (reelId: string) => void;
}

interface UploadCtx {
  busy: boolean;
  startReelUpload: (params: UploadTaskParams) => void;
}

const UploadContext = createContext<UploadCtx>({ busy: false, startReelUpload: () => {} });

export function UploadManagerProvider({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  const [status, setStatus] = useState<'idle' | 'uploading' | 'processing' | 'done' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [label, setLabel] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const lastTaskRef = useRef<UploadTaskParams | null>(null);
  const cachedUrlsRef = useRef<{ videoUrl?: string; coverUrl?: string; voiceUrl?: string }>({});
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const lockRef = useRef(false);

  const runUpload = async (params: UploadTaskParams, isRetry = false) => {
    if (lockRef.current) return;
    lockRef.current = true;
    lastTaskRef.current = params;
    if (!isRetry) cachedUrlsRef.current = {};

    setStatus('uploading');
    setErrMsg('');
    setProgress(0);
    setLabel('Uploading Reel...');

    try {
      const { uid, me, allUsers, draft, remixOf, onSuccess } = params;
      if (!cachedUrlsRef.current.videoUrl) {
        cachedUrlsRef.current.videoUrl = await uploadFileWithProgress(
          draft.videoUri, 'video', (p) => setProgress(Math.round(p * 0.7)), (x) => { xhrRef.current = x; }
        );
      }
      if (draft.coverUri && !cachedUrlsRef.current.coverUrl) {
        setLabel('Uploading cover...');
        cachedUrlsRef.current.coverUrl = await uploadFileWithProgress(
          draft.coverUri, 'image', (p) => setProgress(70 + Math.round(p * 0.15)), (x) => { xhrRef.current = x; }
        );
      }
      if (draft.voiceoverUri && !cachedUrlsRef.current.voiceUrl) {
        setLabel('Uploading voiceover...');
        cachedUrlsRef.current.voiceUrl = await uploadFileWithProgress(
          draft.voiceoverUri, 'raw', (p) => setProgress(85 + Math.round(p * 0.1)), (x) => { xhrRef.current = x; }
        );
      }
      setStatus('processing');
      setLabel('Processing...');
      setProgress(96);

      const reelId = await publishReelToFirestore({
        uid,
        userData: me || {},
        videoUrl: cachedUrlsRef.current.videoUrl,
        coverUrl: cachedUrlsRef.current.coverUrl || '',
        voiceoverUrl: cachedUrlsRef.current.voiceUrl || '',
        draft,
        remixOf,
        allUsers,
      });

      await deleteReelDraft(uid, draft.id);
      setStatus('done');
      setProgress(100);
      setLabel('Published');
      onSuccess?.(reelId);
      setTimeout(() => setStatus('idle'), 3500);
    } catch (e: any) {
      if (e?.message === 'Upload cancelled.') {
        setStatus('idle');
      } else {
        setStatus('error');
        setErrMsg(e?.message || 'Upload failed');
      }
    } finally {
      lockRef.current = false;
      xhrRef.current = null;
    }
  };

  return (
    <UploadContext.Provider value={{ busy: status === 'uploading' || status === 'processing', startReelUpload: (p) => runUpload(p, false) }}>
      {children}
      {status !== 'idle' && (
        <View style={[s.banner, { backgroundColor: c.card, borderColor: c.border }]}>
          {status === 'uploading' || status === 'processing' ? (
            <ActivityIndicator size="small" color={BRAND} />
          ) : (
            <Ionicons
              name={status === 'done' ? 'checkmark-circle' : 'alert-circle'}
              size={20}
              color={status === 'done' ? BRAND : '#EF4444'}
            />
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>
              {status === 'error' ? `Failed: ${errMsg}` : `${label} ${status === 'uploading' ? `${progress}%` : ''}`}
            </Text>
            {(status === 'uploading' || status === 'processing') && (
              <View style={[s.track, { backgroundColor: c.input }]}>
                <View style={[s.fill, { width: `${progress}%`, backgroundColor: BRAND }]} />
              </View>
            )}
          </View>
          {status === 'uploading' && (
            <TouchableOpacity onPress={() => xhrRef.current?.abort()} style={s.actBtn}>
              <Text style={{ color: '#EF4444', fontWeight: '800', fontSize: 12 }}>Cancel</Text>
            </TouchableOpacity>
          )}
          {status === 'error' && (
            <>
              <TouchableOpacity onPress={() => lastTaskRef.current && runUpload(lastTaskRef.current, true)} style={[s.actBtn, { backgroundColor: BRAND }]}>
                <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Retry</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setStatus('idle')} style={{ padding: 4 }}>
                <Ionicons name="close" size={18} color={c.muted} />
              </TouchableOpacity>
            </>
          )}
        </View>
      )}
    </UploadContext.Provider>
  );
}

export const useUploadManager = () => useContext(UploadContext);

const s = StyleSheet.create({
  banner: {
    position: 'absolute', top: 48, left: 14, right: 14, zIndex: 999, elevation: 20,
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10,
    borderRadius: 14, borderWidth: 1,
  },
  track: { height: 3, borderRadius: 2, marginTop: 5, overflow: 'hidden' },
  fill: { height: 3 },
  actBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
});

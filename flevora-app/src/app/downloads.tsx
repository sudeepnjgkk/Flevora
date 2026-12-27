import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Image, StyleSheet,
  Dimensions, Alert, Switch, ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as FileSystem from 'expo-file-system/legacy';
import { collection, query, where, orderBy, onSnapshot, limit } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from '../constants/theme';
import {
  ALBUM_NAME, MAX_BATCH_SELECT, DownloadQuality, DownloadSettings,
  DownloadedRecord, DownloadQueueItem, DEFAULT_DL_SETTINGS,
  buildTempReelPath, deleteGalleryAssets, ensureGalleryPermission,
  estimateBatchMb, formatBytes, formatStorageMb, getDownloadUrl,
  isOnWifiConnection, loadDownloadRecords, loadDownloadSettings,
  saveDownloadRecords, saveDownloadSettings, saveTempFileToFlevoraAlbum,
} from '../constants/downloadsSystem';

const SCREEN_W = Dimensions.get('window').width;
const TILE_GAP = 3;
const TILE_W = Math.floor((SCREEN_W - TILE_GAP * 4) / 3);
const TILE_H = Math.round(TILE_W * 1.42);

type ScreenTab = 'discover' | 'queue' | 'saved';

export default function DownloadsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();

  const [tab, setTab] = useState<ScreenTab>('discover');
  const [reels, setReels] = useState<any[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [settings, setSettings] = useState<DownloadSettings>(DEFAULT_DL_SETTINGS);
  const [records, setRecords] = useState<Record<string, DownloadedRecord>>({});
  const [queue, setQueue] = useState<DownloadQueueItem[]>([]);
  const [running, setRunning] = useState(false);
  const [pausedAll, setPausedAll] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [savedSelectIds, setSavedSelectIds] = useState<string[]>([]);

  const queueRef = useRef<DownloadQueueItem[]>([]);
  queueRef.current = queue;
  const pausedAllRef = useRef(pausedAll);
  pausedAllRef.current = pausedAll;
  const activeDownloadRef = useRef<any>(null);
  const workerActiveRef = useRef(false);
  const mountedRef = useRef(true);
  const recordsRef = useRef<Record<string, DownloadedRecord>>(records);
  recordsRef.current = records;

  useEffect(() => {
    mountedRef.current = true;
    loadDownloadSettings().then(setSettings);
    loadDownloadRecords().then(setRecords);
    return () => {
      mountedRef.current = false;
      try { activeDownloadRef.current?.cancelAsync?.(); } catch {}
    };
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, 'posts'),
      where('mediaType', '==', 'video'),
      orderBy('createdAt', 'desc'),
      limit(180)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setReels(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoadingFeed(false);
      },
      () => setLoadingFeed(false)
    );
    return () => unsub();
  }, []);

  const updateSettings = (patch: Partial<DownloadSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.dataSaver === true) next.quality = 'saver';
      saveDownloadSettings(next);
      return next;
    });
  };

  const toggleSelect = (reel: any) => {
    if (reel.allowDownload === false) {
      Alert.alert('Download Disabled', 'This creator turned off downloads for this Reel.');
      return;
    }
    if (records[reel.id]) {
      Alert.alert('Already Downloaded', 'This Reel is already saved in your Flevora Downloads album.');
      return;
    }
    setSelectedIds((prev) => {
      if (prev.includes(reel.id)) return prev.filter((id) => id !== reel.id);
      if (prev.length >= MAX_BATCH_SELECT) {
        Alert.alert('Limit Reached', `You can select up to ${MAX_BATCH_SELECT} Reels in one batch.`);
        return prev;
      }
      return [...prev, reel.id];
    });
  };

  const selectableReels = useMemo(
    () => reels.filter((r) => r.allowDownload !== false && !records[r.id] && (r.mediaUrl || r.media?.[0])),
    [reels, records]
  );

  const selectAllBatch = () => {
    const ids = selectableReels.slice(0, MAX_BATCH_SELECT).map((r) => r.id);
    setSelectedIds(ids);
  };

  const patchQueueItem = useCallback((postId: string, patch: Partial<DownloadQueueItem>) => {
    setQueue((prev) => prev.map((it) => (it.postId === postId ? { ...it, ...patch } : it)));
  }, []);

  const runQueueWorker = useCallback(async () => {
    if (workerActiveRef.current) return;
    workerActiveRef.current = true;
    setRunning(true);

    try {
      while (mountedRef.current && !pausedAllRef.current) {
        const nextItem = queueRef.current.find((it) => it.status === 'queued');
        if (!nextItem) break;

        if (settings.wifiOnly) {
          const onWifi = await isOnWifiConnection();
          if (!onWifi) {
            setPausedAll(true);
            Alert.alert('Wi-Fi Required', 'Wi-Fi-only downloads is ON. Connect to Wi-Fi and tap Resume.');
            break;
          }
        }

        const localUri = buildTempReelPath(nextItem.postId);
        patchQueueItem(nextItem.postId, { status: 'downloading', progress: 0, error: undefined });

        try {
          const resumable = FileSystem.createDownloadResumable(
            nextItem.url,
            localUri,
            {},
            (dp) => {
              if (!mountedRef.current) return;
              const total = dp.totalBytesExpectedToWrite > 0 ? dp.totalBytesExpectedToWrite : 1;
              const ratio = Math.min(1, Math.max(0, dp.totalBytesWritten / total));
              patchQueueItem(nextItem.postId, { progress: ratio });
            }
          );
          activeDownloadRef.current = resumable;
          const result = await resumable.downloadAsync();
          activeDownloadRef.current = null;

          if (pausedAllRef.current) {
            try { await FileSystem.deleteAsync(localUri, { idempotent: true }); } catch {}
            patchQueueItem(nextItem.postId, { status: 'paused' });
            break;
          }

          const currentState = queueRef.current.find((q) => q.postId === nextItem.postId);
          if (currentState?.status === 'canceled') {
            try { await FileSystem.deleteAsync(localUri, { idempotent: true }); } catch {}
            continue;
          }

          if (!result || result.status < 200 || result.status >= 300) {
            try { await FileSystem.deleteAsync(localUri, { idempotent: true }); } catch {}
            throw new Error(`HTTP ${result?.status || 'error'}`);
          }

          let fileSize = 0;
          try {
            const info = await FileSystem.getInfoAsync(result.uri);
            if (info.exists && 'size' in info) fileSize = Number((info as any).size || 0);
          } catch {}

          const assetId = await saveTempFileToFlevoraAlbum(result.uri);
          const rec: DownloadedRecord = {
            postId: nextItem.postId,
            assetId,
            albumName: ALBUM_NAME,
            username: nextItem.username,
            caption: nextItem.caption,
            thumbnail: nextItem.thumbnail,
            quality: nextItem.quality,
            sizeBytes: fileSize,
            downloadedAt: Date.now(),
          };

          const updated = { ...recordsRef.current, [nextItem.postId]: rec };
          recordsRef.current = updated;
          if (mountedRef.current) setRecords(updated);
          await saveDownloadRecords(updated);

          patchQueueItem(nextItem.postId, { status: 'done', progress: 1 });
        } catch (err: any) {
          activeDownloadRef.current = null;
          try { await FileSystem.deleteAsync(localUri, { idempotent: true }); } catch {}
          if (pausedAllRef.current) {
            patchQueueItem(nextItem.postId, { status: 'paused' });
            break;
          }
          const currentState = queueRef.current.find((q) => q.postId === nextItem.postId);
          if (currentState?.status !== 'canceled') {
            patchQueueItem(nextItem.postId, {
              status: 'failed',
              error: err?.message || 'Download failed',
            });
          }
        }
      }
    } finally {
      workerActiveRef.current = false;
      activeDownloadRef.current = null;
      if (mountedRef.current) setRunning(false);
    }
  }, [patchQueueItem, settings.wifiOnly]);

  const startBatchDownload = async () => {
    if (!selectedIds.length) return;
    const hasPerm = await ensureGalleryPermission();
    if (!hasPerm) {
      Alert.alert('Permission Needed', 'Please allow Gallery permission to save Reels to Flevora Downloads.');
      return;
    }
    if (settings.wifiOnly) {
      const onWifi = await isOnWifiConnection();
      if (!onWifi) {
        Alert.alert('Wi-Fi Only is ON', 'Connect to Wi-Fi or turn off Wi-Fi-only mode to download now.');
        return;
      }
    }

    const qMode: DownloadQuality = settings.dataSaver ? 'saver' : settings.quality;
    const toAdd: DownloadQueueItem[] = [];
    selectedIds.forEach((id) => {
      if (records[id]) return;
      if (queueRef.current.some((q) => q.postId === id && (q.status === 'queued' || q.status === 'downloading'))) return;
      const reel = reels.find((r) => r.id === id);
      if (!reel || reel.allowDownload === false) return;
      const rawUrl = reel.mediaUrl || (Array.isArray(reel.media) ? reel.media[0] : '') || '';
      if (!rawUrl) return;
      toAdd.push({
        postId: reel.id,
        rawUrl,
        url: getDownloadUrl(rawUrl, qMode),
        username: reel.username || 'creator',
        caption: reel.caption || '',
        thumbnail: reel.coverUrl || reel.thumbnailUrl || '',
        quality: qMode,
        status: 'queued',
        progress: 0,
      });
    });

    if (!toAdd.length) {
      Alert.alert('Nothing to Download', 'Selected Reels are already downloaded or unavailable.');
      return;
    }

    setQueue((prev) => [...toAdd, ...prev.filter((p) => p.status !== 'done')]);
    setSelectedIds([]);
    setPausedAll(false);
    pausedAllRef.current = false;
    setTab('queue');
    setTimeout(() => runQueueWorker(), 80);
  };

  const pauseQueue = () => {
    setPausedAll(true);
    pausedAllRef.current = true;
    try { activeDownloadRef.current?.cancelAsync?.(); } catch {}
    setQueue((prev) => prev.map((it) => (it.status === 'downloading' ? { ...it, status: 'paused' } : it)));
  };

  const resumeQueue = () => {
    setPausedAll(false);
    pausedAllRef.current = false;
    setQueue((prev) => prev.map((it) => (it.status === 'paused' ? { ...it, status: 'queued' } : it)));
    setTimeout(() => runQueueWorker(), 80);
  };

  const cancelItem = (postId: string) => {
    setQueue((prev) => prev.map((it) => (it.postId === postId ? { ...it, status: 'canceled' } : it)));
    const active = queueRef.current.find((q) => q.postId === postId && q.status === 'downloading');
    if (active) {
      try { activeDownloadRef.current?.cancelAsync?.(); } catch {}
    }
  };

  const retryItem = (postId: string) => {
    setPausedAll(false);
    pausedAllRef.current = false;
    patchQueueItem(postId, { status: 'queued', progress: 0, error: undefined });
    setTimeout(() => runQueueWorker(), 80);
  };

  const clearCompletedQueue = () => {
    setQueue((prev) => prev.filter((it) => it.status === 'queued' || it.status === 'downloading' || it.status === 'paused'));
  };

  const deleteSingleSaved = (rec: DownloadedRecord) => {
    Alert.alert('Delete Download?', 'Remove this Reel from your phone Gallery (Flevora Downloads)?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteGalleryAssets([rec.assetId]);
          const next = { ...recordsRef.current };
          delete next[rec.postId];
          setRecords(next);
          await saveDownloadRecords(next);
          setSavedSelectIds((prev) => prev.filter((id) => id !== rec.postId));
        },
      },
    ]);
  };

  const bulkDeleteSaved = () => {
    if (!savedSelectIds.length) return;
    Alert.alert('Delete Selected?', `Remove ${savedSelectIds.length} downloaded Reels from your Gallery?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete All',
        style: 'destructive',
        onPress: async () => {
          const assetIds = savedSelectIds.map((id) => recordsRef.current[id]?.assetId).filter(Boolean);
          await deleteGalleryAssets(assetIds);
          const next = { ...recordsRef.current };
          savedSelectIds.forEach((id) => delete next[id]);
          setRecords(next);
          await saveDownloadRecords(next);
          setSavedSelectIds([]);
        },
      },
    ]);
  };

  const savedList = useMemo(
    () => Object.values(records).sort((a, b) => b.downloadedAt - a.downloadedAt),
    [records]
  );

  const effectiveQuality: DownloadQuality = settings.dataSaver ? 'saver' : settings.quality;
  const estimatedMb = estimateBatchMb(selectedIds.length, effectiveQuality);
  const doneCount = queue.filter((q) => q.status === 'done').length;
  const activeCount = queue.filter((q) => q.status === 'queued' || q.status === 'downloading' || q.status === 'paused').length;

  return (
    <View style={[s.root, { backgroundColor: c.background, paddingTop: insets.top }]}>
      <View style={[s.header, { borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={s.iconBtn}>
          <Ionicons name="arrow-back" size={24} color={c.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: c.text }]}>Flevora Downloads</Text>
          <Text style={{ color: c.muted, fontSize: 11 }}>Saves directly to Gallery → {ALBUM_NAME}</Text>
        </View>
        <TouchableOpacity onPress={() => setShowSettings((v) => !v)} hitSlop={10} style={s.iconBtn}>
          <Ionicons name={showSettings ? 'options' : 'options-outline'} size={22} color={c.text} />
        </TouchableOpacity>
      </View>

      {showSettings && (
        <View style={[s.settingsBox, { backgroundColor: c.card, borderBottomColor: c.border }]}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 13, marginBottom: 8 }}>Download Quality</Text>
          <View style={s.qualRow}>
            {(['saver', 'standard', 'hd'] as DownloadQuality[]).map((q) => {
              const active = effectiveQuality === q;
              const label = q === 'saver' ? 'Data Saver (480p)' : q === 'standard' ? 'Standard (720p)' : 'HD (Original)';
              return (
                <TouchableOpacity
                  key={q}
                  onPress={() => updateSettings({ quality: q, dataSaver: q === 'saver' })}
                  style={[s.qualPill, { backgroundColor: active ? BRAND : c.input }]}
                >
                  <Text style={{ color: active ? BRAND_TEXT : c.text, fontSize: 11.5, fontWeight: '700' }}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={s.switchRow}>
            <Text style={{ color: c.text, fontWeight: '600', fontSize: 13 }}>Data Saver Mode</Text>
            <Switch value={settings.dataSaver} onValueChange={(v) => updateSettings({ dataSaver: v })} />
          </View>
          <View style={s.switchRow}>
            <Text style={{ color: c.text, fontWeight: '600', fontSize: 13 }}>Wi-Fi Only Downloads</Text>
            <Switch value={settings.wifiOnly} onValueChange={(v) => updateSettings({ wifiOnly: v })} />
          </View>
        </View>
      )}

      <View style={[s.tabs, { borderBottomColor: c.border }]}>
        {([
          { key: 'discover', label: 'Discover' },
          { key: 'queue', label: activeCount > 0 ? `Queue (${activeCount})` : 'Queue' },
          { key: 'saved', label: `Saved (${savedList.length})` },
        ] as { key: ScreenTab; label: string }[]).map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity key={t.key} onPress={() => setTab(t.key)} style={s.tabBtn}>
              <Text style={{ color: active ? c.text : c.muted, fontWeight: active ? '800' : '600', fontSize: 13.5 }}>{t.label}</Text>
              {active && <View style={[s.tabLine, { backgroundColor: BRAND }]} />}
            </TouchableOpacity>
          );
        })}
      </View>

      {tab === 'discover' && (
        <View style={{ flex: 1 }}>
          <View style={[s.selectBar, { borderBottomColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 12.5 }}>
              {selectedIds.length} / {MAX_BATCH_SELECT} selected
              {selectedIds.length > 0 ? ` • ~${formatStorageMb(estimatedMb)}` : ''}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity onPress={selectAllBatch}>
                <Text style={{ color: c.accentText || '#3F6212', fontWeight: '800', fontSize: 12 }}>Select All</Text>
              </TouchableOpacity>
              {selectedIds.length > 0 && (
                <TouchableOpacity onPress={() => setSelectedIds([])}>
                  <Text style={{ color: c.muted, fontWeight: '700', fontSize: 12 }}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {loadingFeed ? (
            <View style={s.center}><ActivityIndicator size="large" color={BRAND} /></View>
          ) : (
            <FlatList
              data={reels}
              numColumns={3}
              keyExtractor={(i) => i.id}
              contentContainerStyle={{ padding: TILE_GAP, paddingBottom: 110 }}
              columnWrapperStyle={{ gap: TILE_GAP, marginBottom: TILE_GAP }}
              renderItem={({ item }) => {
                const isSelected = selectedIds.includes(item.id);
                const isDone = Boolean(records[item.id]);
                const disabledByCreator = item.allowDownload === false;
                const thumb = item.coverUrl || item.thumbnailUrl || item.mediaUrl || '';
                return (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => toggleSelect(item)}
                    onLongPress={() => router.push(`/reel/${item.id}` as any)}
                    style={[s.tile, isSelected && { borderColor: BRAND, borderWidth: 3 }]}
                  >
                    {thumb ? (
                      <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    ) : (
                      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#111', justifyContent: 'center', alignItems: 'center' }]}>
                        <Ionicons name="film-outline" size={24} color="#888" />
                      </View>
                    )}
                    <View style={s.tileOverlay}>
                      <Text style={s.tileUser} numberOfLines={1}>@{item.username || 'user'}</Text>
                    </View>
                    <View style={[
                      s.checkBadge,
                      isDone ? { backgroundColor: '#10B981' } : isSelected ? { backgroundColor: BRAND } : { backgroundColor: 'rgba(0,0,0,0.55)' },
                    ]}>
                      <Ionicons
                        name={disabledByCreator ? 'lock-closed' : isDone ? 'checkmark-done' : isSelected ? 'checkmark' : 'ellipse-outline'}
                        size={14}
                        color={isSelected ? BRAND_TEXT : '#fff'}
                      />
                    </View>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={s.center}>
                  <Ionicons name="videocam-outline" size={42} color={c.muted} />
                  <Text style={{ color: c.muted, marginTop: 8 }}>No Reels available yet</Text>
                </View>
              }
            />
          )}

          {selectedIds.length > 0 && (
            <View style={[s.bottomBar, { backgroundColor: c.card, borderTopColor: c.border, paddingBottom: Math.max(insets.bottom, 12) }]}>
              <TouchableOpacity onPress={startBatchDownload} style={[s.dlBtn, { backgroundColor: BRAND }]} activeOpacity={0.88}>
                <Ionicons name="download-outline" size={20} color={BRAND_TEXT} />
                <Text style={{ color: BRAND_TEXT, fontWeight: '900', fontSize: 15 }}>
                  Download Selected ({selectedIds.length}) • ~{formatStorageMb(estimatedMb)}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {tab === 'queue' && (
        <View style={{ flex: 1 }}>
          <View style={[s.selectBar, { borderBottomColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 12.5 }}>
              Done: {doneCount} • Remaining: {activeCount}
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {running || activeCount > 0 ? (
                <TouchableOpacity onPress={pausedAll ? resumeQueue : pauseQueue}>
                  <Text style={{ color: c.accentText || '#3F6212', fontWeight: '800', fontSize: 12.5 }}>
                    {pausedAll ? 'Resume' : 'Pause'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {doneCount > 0 && (
                <TouchableOpacity onPress={clearCompletedQueue}>
                  <Text style={{ color: c.muted, fontWeight: '700', fontSize: 12.5 }}>Clear Done</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          <FlatList
            data={queue}
            keyExtractor={(i) => i.postId}
            contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
            renderItem={({ item }) => (
              <View style={[s.qCard, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 13.5, flex: 1 }} numberOfLines={1}>
                    @{item.username} {item.caption ? `• ${item.caption}` : ''}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700', marginLeft: 8 }}>
                    {item.status.toUpperCase()}
                  </Text>
                </View>

                <View style={[s.progBg, { backgroundColor: c.input }]}>
                  <View style={[s.progFill, { width: `${Math.round(item.progress * 100)}%`, backgroundColor: item.status === 'failed' ? '#EF4444' : BRAND }]} />
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: c.muted, fontSize: 11 }}>
                    {item.status === 'downloading'
                      ? `${Math.round(item.progress * 100)}%`
                      : item.status === 'failed'
                        ? item.error || 'Failed'
                        : item.status === 'done'
                          ? `Saved to ${ALBUM_NAME}`
                          : item.quality.toUpperCase()}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    {(item.status === 'failed' || item.status === 'canceled') && (
                      <TouchableOpacity onPress={() => retryItem(item.postId)}>
                        <Text style={{ color: '#2563EB', fontWeight: '800', fontSize: 12 }}>Retry</Text>
                      </TouchableOpacity>
                    )}
                    {(item.status === 'queued' || item.status === 'downloading' || item.status === 'paused') && (
                      <TouchableOpacity onPress={() => cancelItem(item.postId)}>
                        <Text style={{ color: '#EF4444', fontWeight: '800', fontSize: 12 }}>Cancel</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            )}
            ListEmptyComponent={
              <View style={s.center}>
                <Ionicons name="cloud-download-outline" size={44} color={c.muted} />
                <Text style={{ color: c.muted, marginTop: 8 }}>No active downloads</Text>
              </View>
            }
          />
        </View>
      )}

      {tab === 'saved' && (
        <View style={{ flex: 1 }}>
          {savedSelectIds.length > 0 && (
            <View style={[s.selectBar, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 12.5 }}>{savedSelectIds.length} selected</Text>
              <View style={{ flexDirection: 'row', gap: 14 }}>
                <TouchableOpacity onPress={() => setSavedSelectIds([])}>
                  <Text style={{ color: c.muted, fontWeight: '700', fontSize: 12.5 }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={bulkDeleteSaved}>
                  <Text style={{ color: '#EF4444', fontWeight: '800', fontSize: 12.5 }}>Delete Selected</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          <FlatList
            data={savedList}
            keyExtractor={(i) => i.postId}
            contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
            renderItem={({ item }) => {
              const sel = savedSelectIds.includes(item.postId);
              return (
                <TouchableOpacity
                  onPress={() => {
                    if (savedSelectIds.length > 0) {
                      setSavedSelectIds((p) => (p.includes(item.postId) ? p.filter((x) => x !== item.postId) : [...p, item.postId]));
                    } else {
                      router.push(`/reel/${item.postId}` as any);
                    }
                  }}
                  onLongPress={() => setSavedSelectIds((p) => (p.includes(item.postId) ? p : [...p, item.postId]))}
                  style={[s.qCard, { backgroundColor: c.card, borderColor: sel ? BRAND : c.border, flexDirection: 'row', alignItems: 'center', gap: 12 }]}
                >
                  {item.thumbnail ? (
                    <Image source={{ uri: item.thumbnail }} style={{ width: 50, height: 70, borderRadius: 8 }} />
                  ) : (
                    <View style={{ width: 50, height: 70, borderRadius: 8, backgroundColor: '#111', justifyContent: 'center', alignItems: 'center' }}>
                      <Ionicons name="film" size={20} color="#fff" />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>@{item.username}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>{item.caption || 'Saved Reel'}</Text>
                    <Text style={{ color: c.muted, fontSize: 11, marginTop: 3 }}>
                      {ALBUM_NAME} • {formatBytes(item.sizeBytes)} • {item.quality.toUpperCase()}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => deleteSingleSaved(item)} hitSlop={10}>
                    <Ionicons name="trash-outline" size={20} color="#EF4444" />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={
              <View style={s.center}>
                <Ionicons name="folder-open-outline" size={44} color={c.muted} />
                <Text style={{ color: c.muted, marginTop: 8 }}>Saved Reels appear in Gallery → {ALBUM_NAME}</Text>
              </View>
            }
          />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 0.5 },
  iconBtn: { padding: 4 },
  title: { fontSize: 17, fontWeight: '900' },
  settingsBox: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 0.5 },
  qualRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 8 },
  qualPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  tabs: { flexDirection: 'row', borderBottomWidth: 0.5 },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 11 },
  tabLine: { position: 'absolute', bottom: 0, height: 2.5, width: '60%', borderRadius: 2 },
  selectBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 0.5 },
  tile: { width: TILE_W, height: TILE_H, borderRadius: 8, overflow: 'hidden', backgroundColor: '#111' },
  tileOverlay: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 6, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.48)' },
  tileUser: { color: '#fff', fontSize: 10.5, fontWeight: '700' },
  checkBadge: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, justifyContent: 'center', alignItems: 'center' },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 10, borderTopWidth: 0.5 },
  dlBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 14, borderRadius: 14 },
  qCard: { borderWidth: 0.5, borderRadius: 12, padding: 12, gap: 6 },
  progBg: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progFill: { height: 6, borderRadius: 3 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 80 },
});

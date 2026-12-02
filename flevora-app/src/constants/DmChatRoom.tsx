import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, Image, StyleSheet, Alert, AppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { useRouter } from 'expo-router';
import { doc, setDoc, updateDoc, deleteDoc, collection, arrayUnion, serverTimestamp, writeBatch, runTransaction } from 'firebase/firestore';
import { db } from '../config';
import { BRAND, BRAND_TEXT, useTheme } from './theme';
import { useLang } from './i18n';
import { dmT } from './dmCapabilities';
import { dispatchPushEvent } from './push';
import { ChatInfoModal } from './ChatInfoModal';
import { DmCallOverlayModal } from './DmCallOverlayModal';
import { DmCallType, startDmCall } from './dmCallSystem';
import {
  DM_CHAT_THEMES, DmChatTheme, SwipeableMessageRow, TypingBubbleRow,
  ViewOnceMediaModal, loadPersonalChatTheme, savePersonalChatTheme,
} from './DmPolishExtras';

const CLOUD = 'faqfo0lu';
const PRESET = 'flevora_upload';
const REACTS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];

function VoiceBubble({ uri, mine, textColor }: { uri: string; mine: boolean; textColor: string }) {
  const player = useAudioPlayer(uri);
  const [playing, setPlaying] = useState(false);
  const toggle = () => {
    if (playing) { player.pause(); setPlaying(false); }
    else { player.play(); setPlaying(true); }
  };
  return (
    <TouchableOpacity onPress={toggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 130 }}>
      <Ionicons name={playing ? 'pause-circle' : 'play-circle'} size={28} color={mine ? '#fff' : BRAND} />
      <Text style={{ color: mine ? '#fff' : textColor, fontWeight: '700', fontSize: 13 }}>Voice message</Text>
    </TouchableOpacity>
  );
}

export function DmChatRoom({
  myUid, me, chatId: propChatId, convo, targetUid, targetName, otherUser, allUsers = [], msgs, onBack, onForward, onLoadMore, c,
}: any) {
  const router = useRouter();
  const { isDark } = useTheme();
  const { lang } = useLang();
  const L = dmT(lang);

  const listRef = useRef<FlatList>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [menuMsg, setMenuMsg] = useState<any>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [chatTheme, setChatTheme] = useState<DmChatTheme>(DM_CHAT_THEMES[0]);
  const [viewOnceMode, setViewOnceMode] = useState(false);
  const [voPreview, setVoPreview] = useState<{ uri: string; type: 'image' | 'video' } | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [callingBusy, setCallingBusy] = useState(false);
  const [activeCall, setActiveCall] = useState<any>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const typingLastWrite = useRef(0);
  const typingClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatId = propChatId || [myUid, targetUid].sort().join('_');
  const isGroup = convo?.type === 'group';
  const blocked = !isGroup && ((me?.blockedUsers || []).includes(targetUid) || (otherUser?.blockedUsers || []).includes(myUid));
  const online = !isGroup && (otherUser?.isOnline || (otherUser?.lastSeen?.toDate ? Date.now() - otherUser.lastSeen.toDate().getTime() < 300000 : false));
  const dp = otherUser?.photoUrl || otherUser?.avatar || '';
  const chatColor = chatTheme.accent;
  const wallpaperBg = (isDark ? chatTheme.wallpaperDark : chatTheme.wallpaperLight) || c.background;

  useEffect(() => {
    loadPersonalChatTheme(myUid, chatId, me).then(setChatTheme);
  }, [myUid, chatId]);

  const setTypingState = (isTyping: boolean) => {
    if (!myUid || !chatId || blocked) return;
    if (!isTyping) {
      if (typingClearTimer.current) { clearTimeout(typingClearTimer.current); typingClearTimer.current = null; }
      if (typingLastWrite.current > 0) {
        typingLastWrite.current = 0;
        setDoc(doc(db, 'conversations', chatId), { typing: { [myUid]: null } }, { merge: true }).catch(() => {});
      }
      return;
    }
    const now = Date.now();
    if (now - typingLastWrite.current > 2500) {
      typingLastWrite.current = now;
      setDoc(doc(db, 'conversations', chatId), { typing: { [myUid]: { atMs: now, name: me?.username || 'user' } } }, { merge: true }).catch(() => {});
    }
    if (typingClearTimer.current) clearTimeout(typingClearTimer.current);
    typingClearTimer.current = setTimeout(() => setTypingState(false), 4000);
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active') setTypingState(false); });
    return () => { sub.remove(); setTypingState(false); };
  }, [chatId, myUid]);

  const activeTypers = useMemo(() => {
    const now = Date.now();
    const map = convo?.typing || {};
    const names = Object.entries(map)
      .filter(([uid, val]: any) => uid !== myUid && val?.atMs && now - val.atMs < 6500)
      .map(([, val]: any) => `@${val.name || 'user'}`);
    return Array.from(new Set(names));
  }, [convo?.typing, myUid]);

  const typingLabel = activeTypers.length === 1
    ? `${activeTypers[0]} ${L.isTyping}`
    : activeTypers.length > 1
    ? `${activeTypers.slice(0, 2).join(', ')} ${L.areTyping}`
    : (!isGroup && otherUser?.typingTo === myUid ? L.typing : '');

  const sub = typingLabel || (isGroup ? `${convo?.participants?.length || 0} members` : online ? L.activeNow : L.offline);

  const initiateCall = async (type: DmCallType) => {
    if (isGroup) return Alert.alert('Unavailable', 'Calls are supported in 1-on-1 DMs only.');
    if (blocked || !targetUid) return Alert.alert('Unavailable', 'Cannot call this user.');
    if (callingBusy || activeCall) return;
    setCallingBusy(true);
    try {
      const res = await startDmCall(targetUid, type);
      if (!res.ok || !res.call) { Alert.alert(res.busy ? 'Line Busy' : 'Call Unavailable', res.error || 'Could not start call.'); return; }
      setActiveCall(res.call);
    } finally { setCallingBusy(false); }
  };

  const sendMsg = async (mediaUrl = '', mediaType = 'text') => {
    const body = text.trim();
    if (blocked || (!body && !mediaUrl)) return;
    setTypingState(false);
    if (editing) {
      await updateDoc(doc(db, 'conversations', chatId, 'messages', editing.id), { text: body, editedAt: serverTimestamp() }).catch(() => Alert.alert('Error', 'Could not edit message.'));
      setEditing(null); setText(''); return;
    }
    setText('');
    const isVO = mediaType === 'view_once_image' || mediaType === 'view_once_video';
    const replySnapshot = replyTo ? {
      id: replyTo.id,
      text: replyTo.viewOnce ? '1 View Once' : (replyTo.text || (replyTo.mediaType === 'audio' ? 'Voice' : 'Media')),
      senderUid: replyTo.senderUid,
      senderName: replyTo.senderName || 'user',
    } : null;
    setReplyTo(null);

    try {
      const batch = writeBatch(db);
      const convoRef = doc(db, 'conversations', chatId);
      const msgRef = doc(collection(db, 'conversations', chatId, 'messages'));
      batch.set(convoRef, {
        participants: convo?.participants || [myUid, targetUid],
        updatedAt: serverTimestamp(),
        lastMessage: isVO ? '🔒 View Once Media' : (body || (mediaType === 'audio' ? '🎤 Voice message' : '📷 Media')),
        lastSenderUid: myUid,
      }, { merge: true });
      batch.set(msgRef, {
        senderUid: myUid,
        senderName: me?.username || 'user',
        text: body,
        mediaUrl,
        mediaType,
        ...(isVO ? { viewOnce: true, viewOnceState: 'available', viewedBy: {} } : {}),
        replyTo: replySnapshot,
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      if (!isGroup && targetUid && !(me?.mutedMsgChats?.[targetUid])) {
        dispatchPushEvent({
          recipientUid: targetUid, eventType: 'dm', title: `@${me?.username || 'Message'}`,
          message: isVO ? 'Sent a View Once media' : (body || (mediaType === 'audio' ? 'Sent a voice message' : 'Sent media')),
          relatedEntityId: chatId, data: { type: 'dm', chatId, fromUid: myUid },
        });
      }
    } catch { Alert.alert('Failed', 'Message could not be sent.'); }
  };

  const uploadToCloud = async (uri: string, type: 'image' | 'video' | 'audio') => {
    const data = new FormData();
    data.append('file', { uri, type: type === 'audio' ? 'audio/m4a' : type === 'video' ? 'video/mp4' : 'image/jpeg', name: `dm_${Date.now()}` } as any);
    data.append('upload_preset', PRESET);
    const endpoint = type === 'image' ? 'image' : 'video';
    const r = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/${endpoint}/upload`, { method: 'POST', body: data });
    const j = await r.json();
    if (j.secure_url) {
      const finalType = viewOnceMode && type !== 'audio' ? (type === 'video' ? 'view_once_video' : 'view_once_image') : type;
      setViewOnceMode(false);
      await sendMsg(j.secure_url, finalType);
    }
  };

  const pickMedia = async (useCam: boolean) => {
    if (blocked) return;
    const res = useCam ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images', 'videos'], quality: 0.7 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.7 });
    if (!res.canceled && res.assets[0]) uploadToCloud(res.assets[0].uri, res.assets[0].type === 'video' ? 'video' : 'image').catch(() => Alert.alert('Failed', 'Upload failed.'));
  };

  const openViewOnce = async (item: any) => {
    if (!item?.id || item.senderUid === myUid) return;
    const alreadyViewed = Boolean(item.viewedBy?.[myUid]) || (!isGroup && item.viewOnceState === 'consumed');
    if (alreadyViewed) return;
    const msgRef = doc(db, 'conversations', chatId, 'messages', item.id);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(msgRef);
        if (!snap.exists()) throw new Error('missing');
        const d = snap.data() || {};
        if (Boolean(d.viewedBy?.[myUid]) || (!isGroup && d.viewOnceState === 'consumed')) throw new Error('consumed');
        tx.update(msgRef, {
          [`viewedBy.${myUid}`]: Date.now(),
          ...(!isGroup ? { viewOnceState: 'consumed' } : {}),
        });
      });
      setVoPreview({ uri: item.mediaUrl, type: item.mediaType === 'view_once_video' ? 'video' : 'image' });
    } catch {
      Alert.alert(L.opened, 'This View Once media has already been opened.');
    }
  };
    const startVoice = async () => {
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) return Alert.alert('Mic Permission', 'Please allow microphone access.');
    await recorder.prepareToRecordAsync();
    recorder.record();
    setRecording(true);
  };

  const stopVoice = async (send: boolean) => {
    await recorder.stop();
    setRecording(false);
    if (send && recorder.uri) uploadToCloud(recorder.uri, 'audio').catch(() => Alert.alert('Failed', 'Voice upload failed.'));
  };

  const visibleMsgs = (msgs || []).filter((m: any) => !(Array.isArray(m.deletedFor) && m.deletedFor.includes(myUid)));

  const scrollToOriginal = (origId?: string) => {
    if (!origId) return;
    const idx = visibleMsgs.findIndex((m: any) => m.id === origId);
    if (idx < 0) return Alert.alert('Unavailable', L.originalUnavailable);
    listRef.current?.scrollToIndex({ index: idx, animated: true });
    setHighlightId(origId);
    setTimeout(() => setHighlightId(null), 1500);
  };

  return (
    <View style={{ flex: 1, backgroundColor: wallpaperBg }}>
      <View style={[s.hdr, { borderBottomColor: c.border, backgroundColor: c.background }]}>
        <TouchableOpacity onPress={() => { setTypingState(false); onBack(); }} hitSlop={10}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
        <TouchableOpacity onPress={() => !isGroup && targetUid && router.push(`/user/${targetUid}` as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <View>{dp ? <Image source={{ uri: dp }} style={s.av} /> : <View style={[s.av, s.ph]}><Ionicons name={isGroup ? 'people' : 'person'} size={18} color={BRAND_TEXT} /></View>}{online && <View style={[s.dot, { borderColor: c.background }]} />}</View>
          <View style={{ flex: 1 }}><Text style={{ fontSize: 16, fontWeight: '800', color: c.text }} numberOfLines={1}>{isGroup ? convo?.groupName : (otherUser?.username || targetName)}</Text><Text style={{ fontSize: 12, color: typingLabel ? chatColor : online ? '#10B981' : c.muted, fontWeight: typingLabel ? '700' : '400' }}>{sub}</Text></View>
        </TouchableOpacity>
        {!isGroup && (
          <>
            <TouchableOpacity disabled={callingBusy} onPress={() => initiateCall('voice')} style={s.hIcon}><Ionicons name="call-outline" size={21} color={c.text} /></TouchableOpacity>
            <TouchableOpacity disabled={callingBusy} onPress={() => initiateCall('video')} style={s.hIcon}><Ionicons name="videocam-outline" size={23} color={c.text} /></TouchableOpacity>
          </>
        )}
        <TouchableOpacity onPress={() => setInfoOpen(true)} style={s.hIcon}><Ionicons name="information-circle-outline" size={23} color={c.text} /></TouchableOpacity>
      </View>

      <FlatList
        ref={listRef}
        inverted
        data={visibleMsgs}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: 14 }}
        onEndReached={onLoadMore}
        onEndReachedThreshold={0.4}
        onScrollToIndexFailed={() => {}}
        ListHeaderComponent={typingLabel ? <TypingBubbleRow label={typingLabel} cardBg={c.card} borderCol={c.border} textCol={c.muted} /> : null}
        ListEmptyComponent={<Text style={{ color: c.muted, textAlign: 'center', marginTop: 40 }}>Say hi to start the conversation!</Text>}
        renderItem={({ item }) => {
          const mine = item.senderUid === myUid;
          if (item.mediaType === 'call_event') {
            const isMissed = item.callStatus === 'missed' || item.callStatus === 'declined';
            return (
              <TouchableOpacity
                onPress={() => initiateCall(item.callType === 'video' ? 'video' : 'voice')}
                style={[s.callCard, { backgroundColor: c.card, borderColor: c.border, alignSelf: mine ? 'flex-end' : 'flex-start' }]}
              >
                <Ionicons name={item.callType === 'video' ? 'videocam' : 'call'} size={18} color={isMissed ? '#EF4444' : c.accentText} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: isMissed ? '#EF4444' : c.text, fontWeight: '700', fontSize: 13 }}>{item.text}</Text>
                  <Text style={{ color: c.muted, fontSize: 11 }}>Tap to call back</Text>
                </View>
              </TouchableOpacity>
            );
          }

          const isVO = item.viewOnce || item.mediaType === 'view_once_image' || item.mediaType === 'view_once_video';
          const voConsumed = isVO && (mine ? Object.keys(item.viewedBy || {}).length > 0 || item.viewOnceState === 'consumed' : Boolean(item.viewedBy?.[myUid]) || (!isGroup && item.viewOnceState === 'consumed'));
          const reactList = item.reactions && Object.keys(item.reactions).length ? Object.values(item.reactions).join(' ') : item.reaction || '';

          return (
            <SwipeableMessageRow mine={mine} onSwipeReply={() => setReplyTo(item)}>
              <View style={[{ alignItems: mine ? 'flex-end' : 'flex-start', marginBottom: 12 }, highlightId === item.id && { backgroundColor: 'rgba(217,255,54,0.18)', borderRadius: 14, padding: 4 }]}>
                {isGroup && !mine && <Text style={{ color: c.muted, fontSize: 11, marginBottom: 2 }}>@{item.senderName || 'user'}</Text>}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <TouchableOpacity
                    onPress={() => {
                      if (isVO) openViewOnce(item);
                      else if (item.postId) router.push(`/reels?startId=${item.postId}` as any);
                    }}
                    onLongPress={() => setMenuMsg(item)}
                    activeOpacity={0.85}
                    style={[s.bubble, mine ? { backgroundColor: chatColor } : { backgroundColor: c.card, borderWidth: 1, borderColor: c.border }]}
                  >
                    {!!item.replyTo && (
                      <TouchableOpacity onPress={() => scrollToOriginal(item.replyTo.id)} style={s.repBox}>
                        {!!item.replyTo.senderName && <Text style={{ color: mine ? '#fff' : chatColor, fontSize: 10, fontWeight: '800' }}>@{item.replyTo.senderName}</Text>}
                        <Text style={{ color: mine ? '#eee' : c.muted, fontSize: 11 }} numberOfLines={1}>↩ {item.replyTo.text}</Text>
                      </TouchableOpacity>
                    )}

                    {isVO ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 }}>
                        <View style={[s.voCircle, { borderColor: mine ? '#fff' : chatColor, opacity: voConsumed ? 0.5 : 1 }]}>
                          <Text style={{ color: mine ? '#fff' : chatColor, fontWeight: '900', fontSize: 11 }}>1</Text>
                        </View>
                        <View>
                          <Text style={{ color: mine ? '#fff' : c.text, fontWeight: '700', fontSize: 13 }}>
                            {voConsumed ? L.opened : (item.mediaType === 'view_once_video' ? L.viewOnceVideo : L.viewOncePhoto)}
                          </Text>
                          {!mine && !voConsumed && <Text style={{ color: c.muted, fontSize: 11 }}>{L.tapToView}</Text>}
                        </View>
                      </View>
                    ) : item.mediaType === 'audio' && !!item.mediaUrl ? (
                      <VoiceBubble uri={item.mediaUrl} mine={mine} textColor={c.text} />
                    ) : !!item.mediaUrl ? (
                      <Image source={{ uri: item.mediaType === 'video' ? item.mediaUrl.replace(/\.mp4.*$/, '.jpg') : item.mediaUrl }} style={s.media} />
                    ) : null}

                    {!!item.text && <Text style={{ color: mine ? '#fff' : c.text, fontSize: 14 }}>{item.text}{item.editedAt ? ' (edited)' : ''}</Text>}
                    {!!reactList && <Text style={{ fontSize: 13, marginTop: 2 }}>{reactList}</Text>}
                  </TouchableOpacity>
                  {!!item.mediaUrl && !isVO && <TouchableOpacity onPress={() => onForward?.(item)}><Ionicons name="paper-plane-outline" size={16} color={c.text} /></TouchableOpacity>}
                </View>
                {mine && <Text style={{ color: c.muted, fontSize: 10, marginTop: 2 }}>{item.read ? '✓✓ Seen' : '✓ Sent'}</Text>}
              </View>
            </SwipeableMessageRow>
          );
        }}
      />

      {!!menuMsg && (
        <View style={[s.reactBar, { backgroundColor: c.card, borderColor: c.border }]}>
          {REACTS.map((e) => <TouchableOpacity key={e} onPress={() => { updateDoc(doc(db, 'conversations', chatId, 'messages', menuMsg.id), { [`reactions.${myUid}`]: e }).catch(() => {}); setMenuMsg(null); }}><Text style={{ fontSize: 21 }}>{e}</Text></TouchableOpacity>)}
          <TouchableOpacity onPress={() => { setReplyTo(menuMsg); setMenuMsg(null); }}><Ionicons name="arrow-undo" size={19} color={c.text} /></TouchableOpacity>
          {menuMsg.senderUid === myUid && !!menuMsg.text && <TouchableOpacity onPress={() => { setEditing(menuMsg); setText(menuMsg.text); setMenuMsg(null); }}><Ionicons name="create-outline" size={19} color={c.text} /></TouchableOpacity>}
          <TouchableOpacity onPress={() => { updateDoc(doc(db, 'conversations', chatId, 'messages', menuMsg.id), { deletedFor: arrayUnion(myUid) }).catch(() => {}); setMenuMsg(null); }}><Ionicons name="eye-off-outline" size={19} color={c.muted} /></TouchableOpacity>
          {menuMsg.senderUid === myUid && <TouchableOpacity onPress={() => { deleteDoc(doc(db, 'conversations', chatId, 'messages', menuMsg.id)).catch(() => {}); setMenuMsg(null); }}><Ionicons name="trash" size={19} color="#EF4444" /></TouchableOpacity>}
          <TouchableOpacity onPress={() => setMenuMsg(null)}><Ionicons name="close" size={19} color={c.muted} /></TouchableOpacity>
        </View>
      )}

      {(replyTo || editing) && (
        <View style={[s.repBanner, { backgroundColor: c.surface }]}>
          <Text style={{ color: c.text, fontSize: 12, flex: 1 }} numberOfLines={1}>
            {editing ? `Editing: ${editing.text}` : `${L.replyingTo} @${replyTo.senderName || 'user'}: ${replyTo.viewOnce ? 'View Once' : (replyTo.text || 'Media')}`}
          </Text>
          <TouchableOpacity onPress={() => { setReplyTo(null); setEditing(null); }}><Ionicons name="close" size={18} color={c.muted} /></TouchableOpacity>
        </View>
      )}

      {viewOnceMode && (
        <View style={[s.repBanner, { backgroundColor: c.card }]}>
          <Text style={{ color: chatColor, fontSize: 12, fontWeight: '700', flex: 1 }}>{L.viewOnceOn}</Text>
          <TouchableOpacity onPress={() => setViewOnceMode(false)}><Ionicons name="close" size={16} color={c.muted} /></TouchableOpacity>
        </View>
      )}

      {recording ? (
        <View style={[s.inpBar, { borderTopColor: c.border, backgroundColor: c.card }]}>
          <Ionicons name="mic" size={22} color="#EF4444" />
          <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>{L.recording}</Text>
          <TouchableOpacity onPress={() => stopVoice(false)}><Text style={{ color: '#EF4444', fontWeight: '700', marginRight: 14 }}>{L.cancel}</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => stopVoice(true)} style={{ backgroundColor: chatColor, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 }}><Text style={{ color: '#fff', fontWeight: '700' }}>{L.send}</Text></TouchableOpacity>
        </View>
      ) : (
        <View style={[s.inpBar, { borderTopColor: c.border, backgroundColor: c.background }]}>
          <TouchableOpacity onPress={() => pickMedia(true)}><Ionicons name="camera" size={24} color={chatColor} /></TouchableOpacity>
          <TextInput
            value={text}
            onChangeText={(v) => { setText(v); setTypingState(v.trim().length > 0); }}
            placeholder={blocked ? L.blockedPlaceholder : L.msgPlaceholder}
            editable={!blocked}
            multiline
            placeholderTextColor={c.muted}
            style={[s.inp, { color: c.text, backgroundColor: c.input, borderColor: c.border }]}
          />
          <TouchableOpacity onPress={() => setViewOnceMode((v) => !v)} style={[s.voToggle, { borderColor: viewOnceMode ? chatColor : c.muted, backgroundColor: viewOnceMode ? chatColor : 'transparent' }]}>
            <Text style={{ color: viewOnceMode ? '#fff' : c.muted, fontSize: 11, fontWeight: '900' }}>1</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={startVoice}><Ionicons name="mic-outline" size={23} color={c.text} /></TouchableOpacity>
          <TouchableOpacity onPress={() => pickMedia(false)}><Ionicons name="image-outline" size={23} color={c.text} /></TouchableOpacity>
          <TouchableOpacity onPress={() => sendMsg()}><Ionicons name="send" size={22} color={chatColor} /></TouchableOpacity>
        </View>
      )}

      <ChatInfoModal
        visible={infoOpen} onClose={() => setInfoOpen(false)} myUid={myUid} me={me} chatId={chatId}
        convo={convo} otherUser={otherUser} allUsers={allUsers} msgs={visibleMsgs} c={c}
        chatTheme={chatTheme}
        onSelectTheme={async (id: string) => setChatTheme(await savePersonalChatTheme(myUid, chatId, id))}
        onLeaveOrDelete={() => { updateDoc(doc(db, 'users', myUid), { hiddenChats: arrayUnion(targetUid || chatId) }); onBack(); }}
      />
      <ViewOnceMediaModal visible={!!voPreview} uri={voPreview?.uri || ''} mediaType={voPreview?.type || 'image'} onClose={() => setVoPreview(null)} />
      {activeCall && <DmCallOverlayModal visible={!!activeCall} initialCall={activeCall} myUid={myUid} onClose={() => setActiveCall(null)} />}
    </View>
  );
}

const s = StyleSheet.create({
  hdr: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 48, paddingBottom: 12, paddingHorizontal: 14, borderBottomWidth: 0.5 },
  av: { width: 38, height: 38, borderRadius: 19 }, ph: { backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#10B981', position: 'absolute', right: 0, bottom: 0, borderWidth: 2 },
  hIcon: { padding: 5 },
  bubble: { maxWidth: 245, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  callCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 12, minWidth: 190, maxWidth: 245 },
  repBox: { borderLeftWidth: 2, borderColor: 'rgba(255,255,255,0.6)', paddingLeft: 6, marginBottom: 4 },
  voCircle: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  voToggle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
  media: { width: 200, height: 210, borderRadius: 12, marginBottom: 4 },
  reactBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', marginHorizontal: 12, marginBottom: 8, paddingVertical: 8, borderRadius: 24, borderWidth: 1 },
  repBanner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 7 },
  inpBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 0.5 },
  inp: { flex: 1, borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 8, fontSize: 14, maxHeight: 90 },
});
            

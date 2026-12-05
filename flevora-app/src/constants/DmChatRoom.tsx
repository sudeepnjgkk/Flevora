import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, Image, StyleSheet, Alert, Linking, KeyboardAvoidingView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { useRouter } from 'expo-router';
import { doc, updateDoc, deleteDoc, collection, arrayUnion, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../config';
import { BRAND, BRAND_TEXT, NEON } from './theme';
import { dispatchPushEvent } from './push';
import { ChatInfoModal } from './ChatInfoModal';
import { DmCallOverlayModal } from './DmCallOverlayModal';
import { DmCallType, startDmCall } from './dmCallSystem';
import { DmMediaPickerModal } from './DmMediaPickerModal';
import { isValidHttpUrl } from './storiesCapabilities';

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

function MusicClipBubble({ track, mine, c }: { track: any; mine: boolean; c: any }) {
  const player = useAudioPlayer(track?.streamUrl || '');
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    return () => { try { player.pause(); } catch {} };
  }, []);

  const toggle = () => {
    if (!track?.streamUrl) return;
    if (playing) { try { player.pause(); } catch {} setPlaying(false); }
    else { try { player.play(); } catch {} setPlaying(true); }
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 205 }}>
      {track?.artworkUrl ? (
        <Image source={{ uri: track.artworkUrl }} style={{ width: 42, height: 42, borderRadius: 8 }} />
      ) : (
        <View style={{ width: 42, height: 42, borderRadius: 8, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="musical-notes" size={18} color={BRAND_TEXT} />
        </View>
      )}
      <TouchableOpacity style={{ flex: 1 }} onPress={() => isValidHttpUrl(track?.permalink) && Linking.openURL(track.permalink)}>
        <Text style={{ color: mine ? '#fff' : c.text, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{track?.title || 'Music Clip'}</Text>
        <Text style={{ color: mine ? '#E5E7EB' : c.muted, fontSize: 11 }} numberOfLines={1}>{track?.artist || 'Artist'} • Audius</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={toggle}>
        <Ionicons name={playing ? 'pause-circle' : 'play-circle'} size={30} color={mine ? '#fff' : BRAND} />
      </TouchableOpacity>
    </View>
  );
}

export function DmChatRoom({ myUid, me, chatId: propChatId, convo, targetUid, targetName, otherUser, msgs, onBack, onForward, c }: any) {
  const router = useRouter();
  const listRef = useRef<FlatList>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [menuMsg, setMenuMsg] = useState<any>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState('');
  const [chatColor, setChatColor] = useState(NEON.purple);
  const [recording, setRecording] = useState(false);
  const [callingBusy, setCallingBusy] = useState(false);
  const [activeCall, setActiveCall] = useState<any>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const chatId = propChatId || [myUid, targetUid].sort().join('_');
  const isGroup = convo?.type === 'group';
  const blocked = !isGroup && ((me?.blockedUsers || []).includes(targetUid) || (otherUser?.blockedUsers || []).includes(myUid));
  const online = !isGroup && (otherUser?.isOnline || (otherUser?.lastSeen?.toDate ? Date.now() - otherUser.lastSeen.toDate().getTime() < 300000 : false));
  const sub = isGroup ? `${convo?.participants?.length || 0} members` : otherUser?.typingTo === myUid ? 'Typing...' : online ? 'Active now' : 'Offline';
  const dp = otherUser?.photoUrl || otherUser?.avatar || '';

  const initiateCall = async (type: DmCallType) => {
    if (isGroup) return Alert.alert('Unavailable', 'Calls are supported in 1-on-1 DMs only.');
    if (blocked || !targetUid) return Alert.alert('Unavailable', 'Cannot call this user.');
    if (callingBusy || activeCall) return;
    setCallingBusy(true);
    try {
      const res = await startDmCall(targetUid, type);
      if (!res.ok || !res.call) {
        Alert.alert(res.busy ? 'Line Busy' : 'Call Unavailable', res.error || 'Could not start call.');
        return;
      }
      setActiveCall(res.call);
    } finally {
      setCallingBusy(false);
    }
  };

  const sendMsg = async (mediaUrl = '', mediaType = 'text', extraData?: Record<string, any>) => {
    const body = extraData?.textOverride !== undefined ? extraData.textOverride : text.trim();
    if (blocked || (!body && !mediaUrl && !extraData?.stickerData && !extraData?.musicData)) return;
    if (editing) {
      await updateDoc(doc(db, 'conversations', chatId, 'messages', editing.id), { text: body, editedAt: serverTimestamp() }).catch(() => Alert.alert('Error', 'Could not edit message.'));
      setEditing(null); setText(''); return;
    }
    if (!extraData) setText('');
    const replySnapshot = replyTo ? { id: replyTo.id, text: replyTo.text || 'Media', senderUid: replyTo.senderUid } : null;
    setReplyTo(null);

    const previewLabel =
      mediaType === 'audio' ? '🎤 Voice message'
      : mediaType === 'gif' ? '🎞️ GIF'
      : mediaType === 'sticker' ? '✨ Sticker'
      : mediaType === 'music' ? `🎵 ${extraData?.musicData?.title || 'Music Clip'}`
      : body || '📷 Media';

    try {
      const batch = writeBatch(db);
      const convoRef = doc(db, 'conversations', chatId);
      const msgRef = doc(collection(db, 'conversations', chatId, 'messages'));
      batch.set(convoRef, {
        participants: convo?.participants || [myUid, targetUid],
        updatedAt: serverTimestamp(),
        lastMessage: previewLabel,
        lastSenderUid: myUid,
      }, { merge: true });
      batch.set(msgRef, {
        senderUid: myUid,
        senderName: me?.username || 'user',
        text: body,
        mediaUrl,
        mediaType,
        ...(extraData?.stickerData ? { stickerData: extraData.stickerData } : {}),
        ...(extraData?.musicData ? { musicData: extraData.musicData } : {}),
        replyTo: replySnapshot,
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      if (!isGroup && targetUid && !(me?.mutedMsgChats?.[targetUid])) {
        dispatchPushEvent({
          recipientUid: targetUid,
          eventType: 'dm',
          title: `@${me?.username || 'Message'}`,
          message: previewLabel,
          relatedEntityId: chatId,
          data: { type: 'dm', chatId, fromUid: myUid },
        });
      }
    } catch {
      Alert.alert('Failed', 'Message could not be sent.');
    }
  };

  const uploadToCloud = async (uri: string, type: 'image' | 'video' | 'audio') => {
    const data = new FormData();
    data.append('file', { uri, type: type === 'audio' ? 'audio/m4a' : type === 'video' ? 'video/mp4' : 'image/jpeg', name: `dm_${Date.now()}` } as any);
    data.append('upload_preset', PRESET);
    const endpoint = type === 'image' ? 'image' : 'video';
    const r = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/${endpoint}/upload`, { method: 'POST', body: data });
    const j = await r.json();
    if (j.secure_url) await sendMsg(j.secure_url, type);
  };

  const pickMedia = async (useCam: boolean) => {
    if (blocked) return;
    const res = useCam ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images', 'videos'], quality: 0.7 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.7 });
    if (!res.canceled && res.assets[0]) uploadToCloud(res.assets[0].uri, res.assets[0].type === 'video' ? 'video' : 'image').catch(() => Alert.alert('Failed', 'Upload failed.'));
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

  const jumpToMessage = (msgId: string) => {
    const idx = visibleMsgs.findIndex((m: any) => m.id === msgId);
    if (idx < 0) return Alert.alert('Not Loaded', 'This older message is outside the currently loaded chat window.');
    setHighlightedMsgId(msgId);
    setTimeout(() => setHighlightedMsgId(''), 2500);
    try { listRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 }); } catch {}
  };
    return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[s.hdr, { borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={onBack} hitSlop={10}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
        <TouchableOpacity onPress={() => !isGroup && targetUid && router.push(`/user/${targetUid}` as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <View>{dp ? <Image source={{ uri: dp }} style={s.av} /> : <View style={[s.av, s.ph]}><Ionicons name={isGroup ? 'people' : 'person'} size={18} color={BRAND_TEXT} /></View>}{online && <View style={[s.dot, { borderColor: c.background }]} />}</View>
          <View style={{ flex: 1 }}><Text style={{ fontSize: 16, fontWeight: '800', color: c.text }} numberOfLines={1}>{isGroup ? convo?.groupName : (otherUser?.username || targetName)}</Text><Text style={{ fontSize: 12, color: online ? '#10B981' : c.muted }}>{sub}</Text></View>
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
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 14 }}
        onScrollToIndexFailed={() => {}}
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
          const reactList = item.reactions && Object.keys(item.reactions).length ? Object.values(item.reactions).join(' ') : item.reaction || '';
          const isTransparentSticker = item.mediaType === 'sticker' && item.stickerData?.emoji;
          const isHighlighted = highlightedMsgId === item.id;
          return (
            <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
              {isGroup && !mine && <Text style={{ color: c.muted, fontSize: 11, marginBottom: 2 }}>@{item.senderName || 'user'}</Text>}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TouchableOpacity
                  onPress={() => item.postId && router.push(`/reels?startId=${item.postId}` as any)}
                  onLongPress={() => setMenuMsg(item)}
                  activeOpacity={0.85}
                  style={[
                    s.bubble,
                    isTransparentSticker
                      ? { backgroundColor: item.stickerData.bg || '#FFF', paddingHorizontal: 14, paddingVertical: 10 }
                      : mine ? { backgroundColor: chatColor } : { backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
                    isHighlighted && { borderWidth: 2.5, borderColor: BRAND },
                  ]}
                >
                  {!!item.replyTo && <View style={s.repBox}><Text style={{ color: mine ? '#eee' : c.muted, fontSize: 11 }} numberOfLines={1}>↩ {item.replyTo.text}</Text></View>}
                  {item.mediaType === 'audio' && !!item.mediaUrl ? (
                    <VoiceBubble uri={item.mediaUrl} mine={mine} textColor={c.text} />
                  ) : item.mediaType === 'music' && !!item.musicData ? (
                    <MusicClipBubble track={item.musicData} mine={mine} c={c} />
                  ) : isTransparentSticker ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontSize: 26 }}>{item.stickerData.emoji}</Text>
                      <Text style={{ color: item.stickerData.fg || '#111', fontWeight: '900', fontSize: 15 }}>{item.stickerData.label}</Text>
                    </View>
                  ) : (item.mediaType === 'gif' || item.mediaType === 'sticker') && !!item.mediaUrl ? (
                    <View>
                      <Image source={{ uri: item.mediaUrl }} style={s.media} resizeMode="contain" />
                      <Text style={{ color: mine ? '#E5E7EB' : c.muted, fontSize: 9, fontWeight: '800', alignSelf: 'flex-end' }}>GIPHY</Text>
                    </View>
                  ) : !!item.mediaUrl ? (
                    <Image source={{ uri: item.mediaType === 'video' ? item.mediaUrl.replace(/\.mp4.*$/, '.jpg') : item.mediaUrl }} style={s.media} />
                  ) : null}
                  {!!item.text && item.mediaType !== 'music' && (
                    <Text style={{ color: mine ? '#fff' : c.text, fontSize: 14 }}>{item.text}{item.editedAt ? ' (edited)' : ''}</Text>
                  )}
                  {!!reactList && <Text style={{ fontSize: 13, marginTop: 2 }}>{reactList}</Text>}
                </TouchableOpacity>
                {!!item.mediaUrl && <TouchableOpacity onPress={() => onForward?.(item)}><Ionicons name="paper-plane-outline" size={16} color={c.text} /></TouchableOpacity>}
              </View>
              {mine && <Text style={{ color: c.muted, fontSize: 10, marginTop: 2 }}>{item.read ? '✓✓ Seen' : '✓ Sent'}</Text>}
            </View>
          );
        }}
      />

      {!!menuMsg && (
        <View style={[s.reactBar, { backgroundColor: c.card, borderColor: c.border }]}>
          {REACTS.map((e) => <TouchableOpacity key={e} onPress={() => { updateDoc(doc(db, 'conversations', chatId, 'messages', menuMsg.id), { [`reactions.${myUid}`]: e }).catch(() => {}); setMenuMsg(null); }}><Text style={{ fontSize: 21 }}>{e}</Text></TouchableOpacity>)}
          <TouchableOpacity onPress={() => { setReplyTo(menuMsg); setMenuMsg(null); }}><Ionicons name="arrow-undo" size={19} color={c.text} /></TouchableOpacity>
          {menuMsg.senderUid === myUid && !!menuMsg.text && menuMsg.mediaType === 'text' && <TouchableOpacity onPress={() => { setEditing(menuMsg); setText(menuMsg.text); setMenuMsg(null); }}><Ionicons name="create-outline" size={19} color={c.text} /></TouchableOpacity>}
          <TouchableOpacity onPress={() => { updateDoc(doc(db, 'conversations', chatId, 'messages', menuMsg.id), { deletedFor: arrayUnion(myUid) }).catch(() => {}); setMenuMsg(null); }}><Ionicons name="eye-off-outline" size={19} color={c.muted} /></TouchableOpacity>
          {menuMsg.senderUid === myUid && <TouchableOpacity onPress={() => { deleteDoc(doc(db, 'conversations', chatId, 'messages', menuMsg.id)).catch(() => {}); setMenuMsg(null); }}><Ionicons name="trash" size={19} color="#EF4444" /></TouchableOpacity>}
          <TouchableOpacity onPress={() => setMenuMsg(null)}><Ionicons name="close" size={19} color={c.muted} /></TouchableOpacity>
        </View>
      )}

      {(replyTo || editing) && (
        <View style={[s.repBanner, { backgroundColor: c.surface }]}>
          <Text style={{ color: c.text, fontSize: 12, flex: 1 }} numberOfLines={1}>{editing ? `Editing: ${editing.text}` : `Replying to: ${replyTo.text || 'Media'}`}</Text>
          <TouchableOpacity onPress={() => { setReplyTo(null); setEditing(null); }}><Ionicons name="close" size={18} color={c.muted} /></TouchableOpacity>
        </View>
      )}

      {recording ? (
        <View style={[s.inpBar, { borderTopColor: c.border, backgroundColor: c.card }]}>
          <Ionicons name="mic" size={22} color="#EF4444" />
          <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>Recording voice...</Text>
          <TouchableOpacity onPress={() => stopVoice(false)}><Text style={{ color: '#EF4444', fontWeight: '700', marginRight: 14 }}>Cancel</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => stopVoice(true)} style={{ backgroundColor: chatColor, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 }}><Text style={{ color: '#fff', fontWeight: '700' }}>Send</Text></TouchableOpacity>
        </View>
      ) : (
        <View style={[s.inpBar, { borderTopColor: c.border, backgroundColor: c.background }]}>
          <TouchableOpacity onPress={() => pickMedia(true)}><Ionicons name="camera" size={24} color={chatColor} /></TouchableOpacity>
          <TextInput value={text} onChangeText={setText} placeholder={blocked ? 'Blocked' : 'Message...'} editable={!blocked} multiline placeholderTextColor={c.muted} style={[s.inp, { color: c.text, backgroundColor: c.input, borderColor: c.border }]} />
          <TouchableOpacity disabled={blocked} onPress={() => setMediaPickerOpen(true)}><Ionicons name="happy-outline" size={23} color={c.text} /></TouchableOpacity>
          <TouchableOpacity onPress={startVoice}><Ionicons name="mic-outline" size={23} color={c.text} /></TouchableOpacity>
          <TouchableOpacity onPress={() => pickMedia(false)}><Ionicons name="image-outline" size={23} color={c.text} /></TouchableOpacity>
          <TouchableOpacity onPress={() => sendMsg()}><Ionicons name="send" size={22} color={chatColor} /></TouchableOpacity>
        </View>
      )}

      <DmMediaPickerModal
        visible={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        myUid={myUid}
        dataSaver={Boolean(me?.dataSaverEnabled || me?.dataSaver)}
        c={c}
        onSendGif={(g) => sendMsg(g.url, 'gif', { textOverride: '' })}
        onSendSticker={(st: any) => {
          if (st?.emoji) sendMsg('', 'sticker', { textOverride: '', stickerData: st });
          else if (st?.url) sendMsg(st.url, 'sticker', { textOverride: '' });
        }}
        onSendMusic={(tr) => sendMsg('', 'music', { textOverride: tr.title, musicData: tr })}
      />

      <ChatInfoModal
        visible={infoOpen}
        onClose={() => setInfoOpen(false)}
        myUid={myUid}
        me={me}
        chatId={chatId}
        convo={convo}
        otherUser={otherUser}
        msgs={visibleMsgs}
        c={c}
        chatColor={chatColor}
        onChangeColor={setChatColor}
        onJumpToMessage={jumpToMessage}
        onLeaveOrDelete={() => { updateDoc(doc(db, 'users', myUid), { hiddenChats: arrayUnion(targetUid || chatId) }); onBack(); }}
      />
      {activeCall && <DmCallOverlayModal visible={!!activeCall} initialCall={activeCall} myUid={myUid} onClose={() => setActiveCall(null)} />}
    </KeyboardAvoidingView>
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
  media: { width: 200, height: 210, borderRadius: 12, marginBottom: 4 },
  reactBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', marginHorizontal: 12, marginBottom: 8, paddingVertical: 8, borderRadius: 24, borderWidth: 1 },
  repBanner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 7 },
  inpBar: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 0.5 },
  inp: { flex: 1, borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 8, fontSize: 14, maxHeight: 90 },
});
        

import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, Image, Modal, TextInput, FlatList, StyleSheet, Share, Alert, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, onSnapshot, addDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { STORY_TTL_MS } from './storiesCapabilities';

export function ShareModal({ visible, post, onClose }: { visible?: boolean; post: any | null; onClose: () => void }) {
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';
  const [users, setUsers] = useState<any[]>([]);
  const [me, setMe] = useState<any>({});
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<any[]>([]);
  const [sending, setSending] = useState(false);
  const isOpen = visible !== undefined ? Boolean(visible && post) : Boolean(post);

  useEffect(() => {
    if (!isOpen) {
      setSelected([]);
      setQ('');
      return;
    }
    return onSnapshot(collection(db, 'users'), (s) => {
      const list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      const mine = list.find((u) => u.id === uid);
      if (mine) setMe(mine);
      setUsers(list.filter((u) => u.id !== uid));
    }, () => {});
  }, [isOpen, uid]);

  const toggleSelect = (user: any) => {
    setSelected((prev) =>
      prev.some((x) => x.id === user.id) ? prev.filter((x) => x.id !== user.id) : [...prev, user]
    );
  };

  const handleConfirmSend = async () => {
    if (!uid || !post || !selected.length || sending) return;
    if (post.isPrivate && post.uid !== uid) {
      return Alert.alert('Private Content', 'Private Reels cannot be shared to other users.');
    }
    setSending(true);
    try {
      const thumb = post.thumbnailUrl || (post.mediaType === 'video' ? post.mediaUrl?.replace(/\.[^/.]+$/, '.jpg') : post.mediaUrl) || '';
      for (const targetUser of selected) {
        const blocked = (me?.blockedUsers || []).includes(targetUser.id) || (targetUser?.blockedUsers || []).includes(uid);
        if (blocked) continue;
        const chatId = [uid, targetUser.id].sort().join('_');
        await setDoc(doc(db, 'conversations', chatId), {
          participants: [uid, targetUser.id],
          updatedAt: serverTimestamp(),
          lastMessage: post.mediaType === 'video' ? '🎬 Shared a Reel' : '📷 Shared a post',
          lastSenderUid: uid,
        }, { merge: true });
        await addDoc(collection(db, 'conversations', chatId, 'messages'), {
          senderUid: uid,
          senderName: me?.username || 'user',
          text: post.caption || (post.mediaType === 'video' ? `Shared @${post.username || 'user'}'s Reel` : 'Shared a post'),
          mediaUrl: post.mediaUrl || '',
          mediaType: post.mediaType || 'image',
          postId: post.id,
          sharedPostId: post.id,
          sharedThumbnail: thumb,
          sharedCreator: post.username || 'user',
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      Alert.alert('Sent', `Shared with ${selected.length} ${selected.length === 1 ? 'person' : 'people'}!`);
      onClose();
    } catch {
      Alert.alert('Send Failed', 'Could not send right now. Please retry.');
    } finally {
      setSending(false);
    }
  };

  const addToStory = async () => {
    if (!uid || !post) return;
    if (post.isPrivate || post.allowReshare === false) {
      return Alert.alert('Not Allowed', 'This content cannot be shared to Story.');
    }
    try {
      const meSnap = await getDoc(doc(db, 'users', uid));
      const curMe = meSnap.data() || {};
      await addDoc(collection(db, 'stories'), {
        uid,
        username: curMe.username || 'user',
        userPhoto: curMe.photoUrl || curMe.avatar || '',
        mediaUrl: post.mediaUrl || '',
        mediaType: post.mediaType === 'video' ? 'video' : 'image',
        textOverlay: post.username ? `Shared from @${post.username}` : '',
        sharedPost: { id: post.id, uid: post.uid, username: post.username || 'user', caption: post.caption || '' },
        audience: 'Everyone',
        closeFriendsOnly: false,
        allowedUids: [],
        viewers: [], viewerNames: [], likes: [], comments: [], reactions: [],
        expiresAt: Date.now() + STORY_TTL_MS,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      Alert.alert('Added to Story', 'Shared to your story!');
      onClose();
    } catch {
      Alert.alert('Error', 'Could not share to story.');
    }
  };

  const filtered = users.filter((u) => {
    const blocked = (me?.blockedUsers || []).includes(u.id) || (u?.blockedUsers || []).includes(uid);
    return !blocked && (u.username || '').toLowerCase().includes(q.trim().toLowerCase());
  });

  const deepLink = post?.mediaType === 'video' ? `flevora://reels?startId=${post?.id}` : `flevora://post/${post?.id}`;

  return (
    <Modal visible={isOpen} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.bg}>
        <View style={[styles.card, { backgroundColor: c.background }]}>
          <View style={[styles.head, { borderBottomColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>Send to</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={24} color={c.text} /></TouchableOpacity>
          </View>
          <TextInput style={[styles.input, { backgroundColor: c.input, color: c.text }]} placeholder="Search users..." placeholderTextColor={c.muted} value={q} onChangeText={setQ} />

          {selected.length > 0 && (
            <FlatList
              horizontal
              data={selected}
              keyExtractor={(i) => i.id}
              showsHorizontalScrollIndicator={false}
              style={{ maxHeight: 40, marginBottom: 6 }}
              contentContainerStyle={{ gap: 8 }}
              renderItem={({ item }) => (
                <TouchableOpacity onPress={() => toggleSelect(item)} style={[styles.selChip, { backgroundColor: BRAND }]}>
                  <Text style={{ color: BRAND_TEXT, fontWeight: '700', fontSize: 12 }}>@{item.username} ✕</Text>
                </TouchableOpacity>
              )}
            />
          )}

          <FlatList
            data={filtered}
            numColumns={3}
            keyExtractor={(i) => i.id}
            renderItem={({ item }) => {
              const isSel = selected.some((x) => x.id === item.id);
              return (
                <TouchableOpacity style={styles.user} onPress={() => toggleSelect(item)}>
                  <View style={[isSel && { borderWidth: 2.5, borderColor: BRAND, borderRadius: 31, padding: 2 }]}>
                    {item.photoUrl || item.avatar ? <Image source={{ uri: item.photoUrl || item.avatar }} style={styles.av} /> : (
                      <View style={[styles.av, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
                        <Text style={{ color: BRAND_TEXT, fontWeight: '700', fontSize: 18 }}>{(item.username || 'U')[0].toUpperCase()}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={{ color: isSel ? BRAND : c.text, fontSize: 12, marginTop: 4, fontWeight: isSel ? '800' : '500' }} numberOfLines={1}>@{item.username}</Text>
                </TouchableOpacity>
              );
            }}
          />

          {selected.length > 0 && (
            <TouchableOpacity disabled={sending} onPress={handleConfirmSend} style={[styles.sendBtn, { backgroundColor: BRAND }]}>
              {sending ? <ActivityIndicator color={BRAND_TEXT} /> : (
                <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 15 }}>Send ({selected.length})</Text>
              )}
            </TouchableOpacity>
          )}

          {!!post?.mediaUrl && !post?.expiresAt && (
            <TouchableOpacity style={[styles.extBtn, { borderTopColor: c.border }]} onPress={addToStory}>
              <Ionicons name="add-circle-outline" size={20} color={BRAND} />
              <Text style={{ color: c.text, fontWeight: '700' }}>Add to Your Story</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={[styles.extBtn, { borderTopColor: c.border }]} onPress={() => Share.share({ message: `${post?.caption || 'Check this on Flevora!'} ${deepLink}` })}>
            <Ionicons name="share-social-outline" size={20} color={BRAND} />
            <Text style={{ color: c.text, fontWeight: '700' }}>Copy Link / Share to Other Apps</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  card: { height: '74%', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 10, borderBottomWidth: 1 },
  input: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, marginVertical: 10 },
  selChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, justifyContent: 'center' },
  user: { width: '33%', alignItems: 'center', marginVertical: 10 },
  av: { width: 56, height: 56, borderRadius: 28 },
  sendBtn: { paddingVertical: 13, borderRadius: 12, alignItems: 'center', marginVertical: 8 },
  extBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 11, borderTopWidth: 1 },
});

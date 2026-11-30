import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Image, Modal, TextInput, FlatList, StyleSheet, Share, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, onSnapshot, addDoc, doc, getDoc, updateDoc, increment, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { STORY_TTL_MS } from './storiesCapabilities';
import { canUserMessageTarget } from './privacySystem';
import { isBlockedBetween } from './searchHelpers';

export function ShareModal({ visible, post, onClose }: { visible?: boolean; post: any | null; onClose: () => void }) {
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';
  const [me, setMe] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const isOpen = visible !== undefined ? Boolean(visible && post) : Boolean(post);

  useEffect(() => {
    if (!isOpen) {
      setSelectedUids([]);
      return;
    }
    return onSnapshot(collection(db, 'users'), (s) => {
      const list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      const myDoc = list.find((u) => u.id === uid) || null;
      setMe(myDoc);
      setUsers(list.filter((u) => u.id !== uid && !isBlockedBetween(myDoc, u, uid) && !['deleted', 'suspended', 'deactivated'].includes(u.status)));
    }, () => {});
  }, [isOpen, uid]);

  const toggleSelect = (target: any) => {
    const check = canUserMessageTarget(target, me, uid);
    if (!check.allowed) {
      Alert.alert('Cannot Share', check.reason || 'Messaging restricted.');
      return;
    }
    setSelectedUids((prev) => (prev.includes(target.id) ? prev.filter((x) => x !== target.id) : [...prev, target.id]));
  };

  const sendSelected = async () => {
    if (!uid || !post || selectedUids.length === 0) return;
    if (post.isPrivate || post.audience === 'closeFriends') {
      Alert.alert('Private Content', 'Private or Close Friends content cannot be forwarded to others.');
      return;
    }
    const isLive = post.mediaType === 'live' || Boolean(post.liveId);
    const liveLink = isLive ? `flevora://live/${post.liveId || post.id}` : '';
    await Promise.all(
      selectedUids.map((targetUid) => {
        const chatId = [uid, targetUid].sort().join('_');
        return addDoc(collection(db, 'conversations', chatId, 'messages'), {
          senderUid: uid,
          text: isLive ? `${post.caption || 'Watch this Live on Flevora'} ${liveLink}` : (post.caption || 'Shared a post'),
          mediaUrl: post.mediaUrl || '',
          mediaType: post.mediaType || 'image',
          liveId: post.liveId || '',
          read: false,
          createdAt: serverTimestamp(),
        });
      })
    );
    if (isLive && (post.liveId || post.id)) {
      await updateDoc(doc(db, 'live_sessions', post.liveId || post.id), { sharesCount: increment(1) }).catch(() => {});
    }
    Alert.alert('Sent', `Shared with ${selectedUids.length} recipient(s)!`);
    onClose();
  };

  const addToStory = async () => {
    if (!uid || !post) return;
    if (post.isPrivate || post.allowReshare === false || post.audience === 'closeFriends') {
      return Alert.alert('Not Allowed', 'This content cannot be shared to Story.');
    }
    try {
      const meSnap = await getDoc(doc(db, 'users', uid));
      const m = meSnap.data() || {};
      await addDoc(collection(db, 'stories'), {
        uid,
        username: m.username || 'user',
        userPhoto: m.photoUrl || m.avatar || '',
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

  const filtered = users.filter((u) => (u.username || '').toLowerCase().includes(q.trim().toLowerCase()));
  const isLive = post?.mediaType === 'live' || Boolean(post?.liveId);
  const shareUrl = isLive ? `flevora://live/${post?.liveId || post?.id}` : (post?.mediaUrl || '');

  return (
    <Modal visible={isOpen} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.bg}>
        <View style={[styles.card, { backgroundColor: c.background }]}>
          <View style={[styles.head, { borderBottomColor: c.border }]}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>Send to</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={24} color={c.text} /></TouchableOpacity>
          </View>
          <TextInput style={[styles.input, { backgroundColor: c.input, color: c.text }]} placeholder="Search users..." placeholderTextColor={c.muted} value={q} onChangeText={setQ} />
          <FlatList
            data={filtered}
            numColumns={3}
            keyExtractor={(i) => i.id}
            renderItem={({ item }) => {
              const picked = selectedUids.includes(item.id);
              return (
                <TouchableOpacity style={styles.user} onPress={() => toggleSelect(item)}>
                  <View>
                    {item.photoUrl || item.avatar ? <Image source={{ uri: item.photoUrl || item.avatar }} style={[styles.av, picked && { borderWidth: 2.5, borderColor: BRAND }]} /> : (
                      <View style={[styles.av, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }, picked && { borderWidth: 2.5, borderColor: '#fff' }]}>
                        <Text style={{ color: BRAND_TEXT, fontWeight: '700', fontSize: 18 }}>{(item.username || 'U')[0].toUpperCase()}</Text>
                      </View>
                    )}
                    {picked && (
                      <View style={[styles.pickDot, { backgroundColor: BRAND }]}>
                        <Ionicons name="checkmark" size={12} color={BRAND_TEXT} />
                      </View>
                    )}
                  </View>
                  <Text style={{ color: c.text, fontSize: 12, marginTop: 4 }} numberOfLines={1}>@{item.username}</Text>
                </TouchableOpacity>
              );
            }}
          />
          {selectedUids.length > 0 && (
            <TouchableOpacity style={[styles.sendBtn, { backgroundColor: BRAND }]} onPress={sendSelected}>
              <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 14 }}>Send ({selectedUids.length})</Text>
            </TouchableOpacity>
          )}
          {!!post?.mediaUrl && !post?.expiresAt && !isLive && (
            <TouchableOpacity style={[styles.extBtn, { borderTopColor: c.border }]} onPress={addToStory}>
              <Ionicons name="add-circle-outline" size={20} color={c.accentText} />
              <Text style={{ color: c.text, fontWeight: '700' }}>Add to Your Story</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.extBtn, { borderTopColor: c.border }]}
            onPress={() => {
              if (post?.isPrivate || post?.audience === 'closeFriends') {
                return Alert.alert('Private Content', 'Private content cannot be shared externally.');
              }
              Share.share({ message: `${post?.caption || 'Check this on Flevora!'} ${shareUrl}` });
            }}
          >
            <Ionicons name="share-social-outline" size={20} color={c.accentText} />
            <Text style={{ color: c.text, fontWeight: '700' }}>Share to WhatsApp / Other Apps</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  card: { height: '70%', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 10, borderBottomWidth: 1 },
  input: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, marginVertical: 10 },
  user: { width: '33%', alignItems: 'center', marginVertical: 10 },
  av: { width: 56, height: 56, borderRadius: 28 },
  pickDot: { position: 'absolute', bottom: 0, right: 0, width: 20, height: 20, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  sendBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginBottom: 8 },
  extBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 11, borderTopWidth: 1 },
});

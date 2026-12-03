import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, Image, Modal, TextInput, FlatList,
  StyleSheet, Share, Alert, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, onSnapshot, addDoc, doc, getDoc, updateDoc, increment, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { useLang } from './i18n';
import { canResharePostToStory, STORY_TTL_MS, storyT } from './storiesCapabilities';
import { canUserMessageTarget } from './privacySystem';
import { isBlockedBetween } from './searchHelpers';

export function ShareModal({ visible, post, onClose }: { visible?: boolean; post: any | null; onClose: () => void }) {
  const { c } = useTheme();
  const { lang } = useLang();
  const L = storyT(lang);
  const uid = auth.currentUser?.uid || '';
  const [me, setMe] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [authorDoc, setAuthorDoc] = useState<any>(null);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [storyPreviewOpen, setStoryPreviewOpen] = useState(false);
  const [storyNote, setStoryNote] = useState('');
  const [publishingStory, setPublishingStory] = useState(false);
  const isOpen = visible !== undefined ? Boolean(visible && post) : Boolean(post);

  useEffect(() => {
    if (!isOpen) {
      setSelectedUids([]);
      setAuthorDoc(null);
      setStoryPreviewOpen(false);
      setStoryNote('');
      return;
    }
    if (post?.uid) {
      getDoc(doc(db, 'users', post.uid)).then((s) => {
        if (s.exists()) setAuthorDoc({ id: s.id, ...s.data() });
      }).catch(() => {});
    }
    return onSnapshot(collection(db, 'users'), (s) => {
      const list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      const myDoc = list.find((u) => u.id === uid) || null;
      setMe(myDoc);
      setUsers(list.filter((u) => u.id !== uid && !isBlockedBetween(myDoc, u, uid) && !['deleted', 'suspended', 'deactivated'].includes(u.status)));
    }, () => {});
  }, [isOpen, uid, post?.uid]);

  const toggleSelect = (target: any) => {
    const check = canUserMessageTarget(target, me, uid);
    if (!check.allowed) return Alert.alert('Cannot Share', check.reason || 'Messaging restricted.');
    setSelectedUids((prev) => (prev.includes(target.id) ? prev.filter((x) => x !== target.id) : [...prev, target.id]));
  };

  const sendSelected = async () => {
    if (!uid || !post || selectedUids.length === 0) return;
    if (post.isPrivate || authorDoc?.isPrivate || post.audience === 'closeFriends') {
      return Alert.alert('Private Content', 'Private or Close Friends content cannot be forwarded to others.');
    }
    const isLive = post.mediaType === 'live' || Boolean(post.liveId);
    const liveLink = isLive ? `flevora://live/${post.liveId || post.id}` : '';
    await Promise.all(
      selectedUids.map((targetUid) => {
        const chatId = [uid, targetUid].sort().join('_');
        return addDoc(collection(db, 'conversations', chatId, 'messages'), {
          senderUid: uid,
          text: isLive ? `${post.caption || 'Watch this Live on Flevora'} ${liveLink}` : (post.caption || 'Shared a post'),
          mediaUrl: post.mediaUrl || (Array.isArray(post.media) ? post.media[0] : '') || '',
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

  const isLive = post?.mediaType === 'live' || Boolean(post?.liveId);
  const reshareCheck = canResharePostToStory(post, authorDoc);
  const canShowStoryBtn = Boolean(post && !post?.expiresAt && !isLive && (post.mediaUrl || (Array.isArray(post.media) && post.media.length > 0)));
  const previewMedia = post?.mediaUrl || (Array.isArray(post?.media) ? post.media[0] : '') || '';
  const ownerUsername = authorDoc?.username || post?.username || 'creator';

  const handleOpenStoryCreator = () => {
    if (!reshareCheck.allowed) {
      const k = reshareCheck.reasonKey;
      const msg = k === 'reshareDisabled' ? L.reshareDisabled : k === 'privateNoShare' ? L.privateNoShare : L.contentUnavailable;
      return Alert.alert('Cannot Share to Story', msg);
    }
    setStoryPreviewOpen(true);
  };

  const publishSharedStory = async (audience: 'Everyone' | 'Close Friends') => {
    if (!uid || !post || publishingStory) return;
    setPublishingStory(true);
    try {
      const m = me || {};
      const closeFriendsIds = audience === 'Close Friends' && Array.isArray(m.closeFriends) ? m.closeFriends : [];
      await addDoc(collection(db, 'stories'), {
        uid,
        username: m.username || 'user',
        userPhoto: m.photoUrl || m.avatar || '',
        mediaUrl: previewMedia,
        mediaType: post.mediaType === 'video' ? 'video' : 'image',
        textOverlay: storyNote.trim()
          ? `@${ownerUsername}: ${storyNote.trim()}`
          : `Shared from @${ownerUsername}`,
        sharedPost: {
          id: post.id,
          uid: post.uid,
          username: ownerUsername,
          caption: post.caption || '',
          mediaType: post.mediaType || 'image',
          mediaUrl: previewMedia,
        },
        audience,
        closeFriendsOnly: audience === 'Close Friends',
        allowedUids: closeFriendsIds,
        viewers: [],
        viewerNames: [],
        likes: [],
        comments: [],
        reactions: [],
        expiresAt: Date.now() + STORY_TTL_MS,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      setStoryPreviewOpen(false);
      Alert.alert('Added to Story', `Shared @${ownerUsername}'s ${post.mediaType === 'video' ? 'Reel' : 'Post'} to your story!`);
      onClose();
    } catch {
      Alert.alert('Error', 'Could not share to story.');
    } finally {
      setPublishingStory(false);
    }
  };

  const filtered = users.filter((u) => (u.username || '').toLowerCase().includes(q.trim().toLowerCase()));
  const shareUrl = isLive ? `flevora://live/${post?.liveId || post?.id}` : previewMedia;

  return (
    <>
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
                      {picked && <View style={[styles.pickDot, { backgroundColor: BRAND }]}><Ionicons name="checkmark" size={12} color={BRAND_TEXT} /></View>}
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
            {canShowStoryBtn && (
              <TouchableOpacity style={[styles.extBtn, { borderTopColor: c.border, opacity: reshareCheck.allowed ? 1 : 0.55 }]} onPress={handleOpenStoryCreator}>
                <Ionicons name="add-circle-outline" size={20} color={c.accentText || BRAND} />
                <Text style={{ color: c.text, fontWeight: '700' }}>{L.shareToStory}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.extBtn, { borderTopColor: c.border }]}
              onPress={() => {
                if (post?.isPrivate || authorDoc?.isPrivate || post?.audience === 'closeFriends') {
                  return Alert.alert('Private Content', 'Private content cannot be shared externally.');
                }
                Share.share({ message: `${post?.caption || 'Check this on Flevora!'} ${shareUrl}` });
              }}
            >
              <Ionicons name="share-social-outline" size={20} color={c.accentText || BRAND} />
              <Text style={{ color: c.text, fontWeight: '700' }}>Share to WhatsApp / Other Apps</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={storyPreviewOpen} animationType="slide" transparent onRequestClose={() => setStoryPreviewOpen(false)}>
        <View style={styles.bg}>
          <View style={[styles.storySheet, { backgroundColor: c.card }]}>
            <View style={[styles.head, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>{L.shareToStory}</Text>
              <TouchableOpacity onPress={() => setStoryPreviewOpen(false)}><Ionicons name="close" size={24} color={c.text} /></TouchableOpacity>
            </View>
            <View style={[styles.storyCardPreview, { backgroundColor: c.background, borderColor: c.border }]}>
              {!!(post?.thumbnailUrl || previewMedia) && (
                <Image source={{ uri: post?.thumbnailUrl || previewMedia }} style={styles.storyThumb} resizeMode="cover" />
              )}
              <View style={{ padding: 10 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 13 }}>@{ownerUsername} • {post?.mediaType === 'video' ? L.sharedReel : L.sharedPost}</Text>
                {!!post?.caption && <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }} numberOfLines={2}>{post.caption}</Text>}
              </View>
            </View>
            <TextInput
              value={storyNote}
              onChangeText={setStoryNote}
              placeholder="Add text to your story (optional)..."
              placeholderTextColor={c.muted}
              style={[styles.input, { backgroundColor: c.input, color: c.text, marginTop: 12 }]}
            />
            {publishingStory ? (
              <ActivityIndicator color={BRAND} style={{ marginVertical: 14 }} />
            ) : (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <TouchableOpacity onPress={() => publishSharedStory('Close Friends')} style={[styles.storyBtn, { backgroundColor: '#10B981' }]}>
                  <Ionicons name="star" size={16} color="#fff" />
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{L.closeFriends}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => publishSharedStory('Everyone')} style={[styles.storyBtn, { backgroundColor: BRAND }]}>
                  <Ionicons name="add-circle" size={16} color={BRAND_TEXT} />
                  <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 13 }}>{L.everyone}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  card: { height: '70%', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
  storySheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 28 },
  storyCardPreview: { borderRadius: 14, borderWidth: 1, overflow: 'hidden', marginTop: 12 },
  storyThumb: { width: '100%', height: 220, backgroundColor: '#111' },
  storyBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 12 },
  head: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 10, borderBottomWidth: 1 },
  input: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, marginVertical: 10 },
  user: { width: '33%', alignItems: 'center', marginVertical: 10 },
  av: { width: 56, height: 56, borderRadius: 28 },
  pickDot: { position: 'absolute', bottom: 0, right: 0, width: 20, height: 20, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  sendBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginBottom: 8 },
  extBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 11, borderTopWidth: 1 },
});

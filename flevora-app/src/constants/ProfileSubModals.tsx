import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, Image, FlatList, ScrollView,
  StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Share, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { arrayRemove, doc, updateDoc } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  checkUsernameAvailable, fetchUserStories,
  fetchUsersByIds, removeFollower, respondFollowRequest, uploadAvatarToCloudinary,
} from './profileHelpers';
import { isBlockedBetween, toggleFollowUser } from './searchHelpers';
import { ProfessionalDashboardModal } from './ProfessionalDashboardModal';
import { uploadCoverToCloudinary } from './profileCustomizationSystem';
import { FlevoraConfirmSheet } from './FlevoraActionSheet';

export function EditProfileModal({
  visible, user, uid, onClose, onOpenCustomize,
}: {
  visible: boolean; user: any; uid: string; onClose: () => void; onOpenCustomize?: () => void;
}) {
  const { c } = useTheme();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [website, setWebsite] = useState('');
  const [category, setCategory] = useState('');
  const [avatar, setAvatar] = useState('');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && user) {
      setFullName(user.fullName || '');
      setUsername(user.username || '');
      setBio(user.bio || '');
      setPronouns(user.pronouns || '');
      setWebsite(user.website || '');
      setCategory(user.category || '');
      setAvatar(user.avatar || '');
      setUploadPct(null);
    }
  }, [visible, user]);

  const pickPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.75 });
    if (res.canceled || !res.assets[0]) return;
    try {
      setUploadPct(1);
      const url = await uploadAvatarToCloudinary(res.assets[0].uri, uid, setUploadPct);
      setAvatar(url);
      setUploadPct(null);
    } catch {
      setUploadPct(null);
      Alert.alert('Upload Failed', 'Could not upload profile photo.');
    }
  };

  const handleSave = async () => {
    if (saving || uploadPct !== null) return;
    setSaving(true);
    try {
      const check = await checkUsernameAvailable(username, uid);
      if (!check.ok) {
        Alert.alert('Invalid Username', check.error || 'Try another username.');
        setSaving(false);
        return;
      }
      await updateDoc(doc(db, 'users', uid), {
        fullName: fullName.trim(),
        username: check.normalized,
        bio: bio.trim(),
        pronouns: pronouns.trim(),
        website: website.trim(),
        category: category.trim(),
        avatar,
        photoUrl: avatar,
      });
      onClose();
    } catch {
      Alert.alert('Error', 'Failed to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.wrap, { backgroundColor: c.background }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Text style={{ color: c.muted, fontSize: 15 }}>Cancel</Text></TouchableOpacity>
          <Text style={[styles.title, { color: c.text }]}>Edit Profile</Text>
          <TouchableOpacity onPress={handleSave} disabled={saving || uploadPct !== null}>
            {saving ? <ActivityIndicator size="small" color={c.accentText} /> : <Text style={{ color: c.accentText, fontWeight: '800', fontSize: 15 }}>Save</Text>}
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          {onOpenCustomize && (
            <TouchableOpacity
              onPress={() => { onClose(); onOpenCustomize(); }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: `${BRAND}22`, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.accentText }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 13 }}>Full Profile Customization</Text>
                <Text style={{ color: c.muted, fontSize: 11 }}>Cover, Multiple Links, Theme, Layout, Grid & Pins</Text>
              </View>
              <Ionicons name="color-palette-outline" size={20} color={c.accentText} />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={pickPhoto} style={{ alignItems: 'center', marginBottom: 6 }}>
            {avatar ? <Image source={{ uri: avatar }} style={styles.editAv} /> : (
              <View style={[styles.editAv, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
                <Text style={{ color: BRAND_TEXT, fontSize: 28, fontWeight: '700' }}>{(username || 'U')[0].toUpperCase()}</Text>
              </View>
            )}
            <Text style={{ color: c.accentText, fontWeight: '700', marginTop: 8 }}>
              {uploadPct !== null ? `Uploading ${uploadPct}%...` : 'Change profile photo'}
            </Text>
          </TouchableOpacity>
          {[
            { label: 'Display Name', val: fullName, set: setFullName, ph: 'Your name' },
            { label: 'Username', val: username, set: setUsername, ph: 'username', low: true },
            { label: 'Pronouns', val: pronouns, set: setPronouns, ph: 'e.g. he/him, she/her' },
            { label: 'Bio', val: bio, set: setBio, ph: 'Tell people about yourself', multi: true },
            { label: 'Website', val: website, set: setWebsite, ph: 'https://...', low: true },
            { label: 'Category', val: category, set: setCategory, ph: 'Creator, Artist, Blogger...' },
          ].map((f) => (
            <View key={f.label}>
              <Text style={{ color: c.muted, fontSize: 12, marginBottom: 4, fontWeight: '600' }}>{f.label}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: c.input, borderColor: c.border, color: c.text, minHeight: f.multi ? 72 : 42 }]}
                placeholder={f.ph}
                placeholderTextColor={c.muted}
                value={f.val}
                onChangeText={f.set}
                multiline={!!f.multi}
                autoCapitalize={f.low ? 'none' : 'sentences'}
              />
            </View>
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const FOLLOW_PAGE_SIZE = 25;

export function FollowListModal({
  mode, ids, ownerUid, me, myUid, onClose,
}: {
  mode: 'followers' | 'following' | 'requests' | 'friends' | null;
  ids: string[];
  ownerUid: string;
  me: any;
  myUid: string;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const router = useRouter();
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pageLimit, setPageLimit] = useState(FOLLOW_PAGE_SIZE);
  const [q, setQ] = useState('');
  const [removeTarget, setRemoveTarget] = useState<any | null>(null);

  const cleanIds = useMemo(() => (Array.isArray(ids) ? ids.filter(Boolean) : []), [ids]);

  const loadList = useCallback(async (limitCount = FOLLOW_PAGE_SIZE) => {
    if (!mode) return;
    setErrorMsg(null);
    if (cleanIds.length === 0) {
      setUsers([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const slice = cleanIds.slice(0, limitCount);
      const fetched = await fetchUsersByIds(slice);
      setUsers(fetched);
    } catch {
      setErrorMsg('Could not load list. Pull to refresh.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mode, cleanIds]);

  useEffect(() => {
    if (!mode) return;
    setQ('');
    setPageLimit(FOLLOW_PAGE_SIZE);
    setLoading(true);
    loadList(FOLLOW_PAGE_SIZE);
  }, [mode, cleanIds.join(','), loadList]);

  if (!mode) return null;
  const isOwner = ownerUid === myUid;

  const filtered = users.filter((u) => {
    if (isBlockedBetween(me, u, myUid)) return false;
    if (['deleted', 'suspended', 'deactivated'].includes(u.status)) return false;
    const s = q.trim().toLowerCase();
    return !s || (u.username || '').toLowerCase().includes(s) || (u.fullName || '').toLowerCase().includes(s);
  });

  const hasMore = cleanIds.length > pageLimit;

  const cleanUnavailableIds = async () => {
    if (!isOwner || (mode !== 'following' && mode !== 'followers')) return;
    const loadedSet = new Set(users.map((u) => u.id));
    const missing = cleanIds.filter((id) => !loadedSet.has(id));
    if (!missing.length) return;
    await updateDoc(doc(db, 'users', myUid), {
      [mode]: arrayRemove(...missing),
    }).catch(() => {});
  };

  return (
    <Modal visible={!!mode} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.wrap, { backgroundColor: c.background }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose} hitSlop={8}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[styles.title, { color: c.text, textTransform: 'capitalize' }]}>
            {mode} ({cleanIds.length})
          </Text>
          <View style={{ width: 24 }} />
        </View>
        <TextInput
          style={[styles.searchIn, { backgroundColor: c.input, color: c.text }]}
          placeholder={`Search ${mode}...`}
          placeholderTextColor={c.muted}
          value={q}
          onChangeText={setQ}
          autoCapitalize="none"
        />
        {loading ? (
          <ActivityIndicator style={{ marginTop: 30 }} color={c.accentText} />
        ) : errorMsg ? (
          <View style={{ alignItems: 'center', marginTop: 40 }}>
            <Text style={{ color: c.muted, marginBottom: 10 }}>{errorMsg}</Text>
            <TouchableOpacity onPress={() => { setLoading(true); loadList(pageLimit); }} style={[styles.smBtn, { backgroundColor: BRAND }]}>
              <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(u) => u.id}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadList(pageLimit); }} tintColor={c.accentText} />}
            onEndReached={() => {
              if (hasMore && !loading) {
                const next = pageLimit + FOLLOW_PAGE_SIZE;
                setPageLimit(next);
                loadList(next);
              }
            }}
            onEndReachedThreshold={0.4}
            ListEmptyComponent={
              <View style={{ alignItems: 'center', marginTop: 40, paddingHorizontal: 24 }}>
                <Text style={{ color: c.muted, textAlign: 'center' }}>
                  {q.trim()
                    ? `No ${mode} match "${q.trim()}".`
                    : cleanIds.length > 0
                      ? 'This account is unavailable or deleted.'
                      : `No ${mode} yet.`}
                </Text>
                {!q.trim() && cleanIds.length > 0 && isOwner && (mode === 'following' || mode === 'followers') && (
                  <TouchableOpacity onPress={cleanUnavailableIds} style={[styles.smBtn, { backgroundColor: c.input, marginTop: 12 }]}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>Clean up unavailable</Text>
                  </TouchableOpacity>
                )}
              </View>
            }
            renderItem={({ item }) => {
              const iFollow = Array.isArray(me?.following) && me.following.includes(item.id);
              const followsMe = Array.isArray(me?.followers) && me.followers.includes(item.id);
              const isReq = Array.isArray(item.followRequests) && item.followRequests.includes(myUid);
              const isFriend = iFollow && followsMe;
              const btnLabel = iFollow ? 'Following' : isReq ? 'Requested' : followsMe ? 'Follow Back' : 'Follow';
              return (
                <TouchableOpacity
                  style={[styles.row, { borderBottomColor: c.border }]}
                  onPress={() => { onClose(); router.navigate(`/user/${item.id}` as any); }}
                >
                  {item.avatar || item.photoUrl ? <Image source={{ uri: item.avatar || item.photoUrl }} style={styles.rowAv} /> : (
                    <View style={[styles.rowAv, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '700' }}>{(item.username || 'U')[0].toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ color: c.text, fontWeight: '700' }}>@{item.username}</Text>
                      {isFriend && (
                        <View style={{ backgroundColor: BRAND, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 }}>
                          <Text style={{ color: BRAND_TEXT, fontSize: 10, fontWeight: '800' }}>Friend</Text>
                        </View>
                      )}
                    </View>
                    {!!item.fullName && <Text style={{ color: c.muted, fontSize: 12 }}>{item.fullName}</Text>}
                  </View>
                  {mode === 'requests' && isOwner ? (
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity onPress={() => respondFollowRequest(myUid, item.id, true)} style={[styles.smBtn, { backgroundColor: BRAND }]}>
                        <Text style={{ color: BRAND_TEXT, fontWeight: '700', fontSize: 12 }}>Confirm</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => respondFollowRequest(myUid, item.id, false)} style={[styles.smBtn, { backgroundColor: c.input }]}>
                        <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  ) : mode === 'followers' && isOwner ? (
                    <TouchableOpacity onPress={() => setRemoveTarget(item)} style={[styles.smBtn, { backgroundColor: c.input }]}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>Remove</Text>
                    </TouchableOpacity>
                  ) : item.id !== myUid ? (
                    <TouchableOpacity onPress={() => toggleFollowUser(item, me, myUid)} style={[styles.smBtn, { backgroundColor: iFollow || isReq ? c.input : BRAND }]}>
                      <Text style={{ color: iFollow || isReq ? c.text : BRAND_TEXT, fontWeight: '700', fontSize: 12 }}>{btnLabel}</Text>
                    </TouchableOpacity>
                  ) : null}
                </TouchableOpacity>
              );
            }}
          />
        )}
                <FlevoraConfirmSheet
          visible={!!removeTarget}
          title={`Remove @${removeTarget?.username}?`}
          message="They will no longer follow you or see your private posts."
          confirmLabel="Remove"
          onConfirm={() => {
            if (removeTarget) {
              removeFollower(myUid, removeTarget.id);
              setUsers((p) => p.filter((x) => x.id !== removeTarget.id));
            }
          }}
          onClose={() => setRemoveTarget(null)}
        />
      </View>
    </Modal>
  );
}

export function HighlightModal({
  visible, uid, user, activeHighlight, onClose,
}: {
  visible: boolean; uid: string; user: any; activeHighlight: any | null; onClose: () => void;
}) {
  const { c } = useTheme();
  const [stories, setStories] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [customCover, setCustomCover] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!visible || !uid) return;
    fetchUserStories(uid).then((all) => setStories(all.filter((s: any) => !s.closeFriendsOnly)));
    if (activeHighlight) {
      setName(activeHighlight.title || '');
      setCustomCover(activeHighlight.cover || '');
      setSelectedIds(activeHighlight.storyIds || []);
    } else {
      setName('');
      setCustomCover('');
      setSelectedIds([]);
    }
  }, [visible, uid, activeHighlight]);

  const pickCustomCover = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.75 });
    if (res.canceled || !res.assets[0]) return;
    try {
      const url = await uploadCoverToCloudinary(res.assets[0].uri, uid, () => {});
      setCustomCover(url);
    } catch {
      Alert.alert('Upload Failed', 'Could not upload highlight cover.');
    }
  };

  const saveHighlight = async () => {
    if (!name.trim() || selectedIds.length === 0) return Alert.alert('Missing Info', 'Enter a name and pick at least 1 story.');
    const cover = customCover || stories.find((s) => s.id === selectedIds[0])?.mediaUrl || '';
    const existing: any[] = Array.isArray(user?.highlights) ? user.highlights : [];
    const nextItem = { id: activeHighlight?.id || `hl_${Date.now()}`, title: name.trim(), cover, storyIds: selectedIds };
    const next = activeHighlight
      ? existing.map((h) => (h.id === activeHighlight.id ? nextItem : h))
      : [...existing, nextItem];
    await updateDoc(doc(db, 'users', uid), { highlights: next });
    onClose();
  };

  const deleteHighlight = async () => {
    if (!activeHighlight) return;
    const next = (user?.highlights || []).filter((h: any) => h.id !== activeHighlight.id);
    await updateDoc(doc(db, 'users', uid), { highlights: next });
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.wrap, { backgroundColor: c.background }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="close" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[styles.title, { color: c.text }]}>{activeHighlight ? 'Edit Highlight' : 'New Highlight'}</Text>
          <TouchableOpacity onPress={saveHighlight}><Text style={{ color: c.accentText, fontWeight: '800' }}>Save</Text></TouchableOpacity>
        </View>
        <View style={{ padding: 14, gap: 10 }}>
          <TextInput
            style={[styles.input, { backgroundColor: c.input, borderColor: c.border, color: c.text }]}
            placeholder="Highlight title"
            placeholderTextColor={c.muted}
            value={name}
            onChangeText={setName}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <TouchableOpacity onPress={pickCustomCover} style={[styles.smBtn, { backgroundColor: c.input }]}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{customCover ? 'Change Cover' : 'Custom Cover'}</Text>
            </TouchableOpacity>
            {activeHighlight && (
              <TouchableOpacity onPress={deleteHighlight}>
                <Text style={{ color: c.danger, fontWeight: '700' }}>Delete Highlight</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={{ color: c.muted, fontSize: 11 }}>Close Friends-only stories are excluded to protect privacy.</Text>
        </View>
        <FlatList
          data={stories}
          numColumns={3}
          keyExtractor={(s) => s.id}
          ListEmptyComponent={<Text style={{ color: c.muted, textAlign: 'center', marginTop: 30 }}>No public stories found to add.</Text>}
          renderItem={({ item }) => {
            const picked = selectedIds.includes(item.id);
            return (
              <TouchableOpacity
                onPress={() => setSelectedIds((p) => (picked ? p.filter((x) => x !== item.id) : [...p, item.id]))}
                style={{ width: '32.5%', margin: 1, height: 150, position: 'relative' }}
              >
                <Image source={{ uri: item.mediaUrl }} style={{ width: '100%', height: '100%' }} />
                <View style={[styles.checkDot, { backgroundColor: picked ? BRAND : 'rgba(0,0,0,0.4)' }]}>
                  {picked && <Ionicons name="checkmark" size={14} color={BRAND_TEXT} />}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      </View>
    </Modal>
  );
}

export function ProfessionalModal({
  visible, uid, user, posts, onClose,
}: {
  visible: boolean; uid: string; user: any; posts: any[]; onClose: () => void;
}) {
  return (
    <ProfessionalDashboardModal
      visible={visible}
      uid={uid}
      user={user}
      posts={posts}
      onClose={onClose}
    />
  );
}

export function shareProfileLink(uid: string, username: string) {
  const link = `flevora://user/${uid}`;
  Share.share({ message: `Check out @${username} on Flevora: ${link}`, title: `@${username} on Flevora` }).catch(() => {});
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 1 },
  title: { fontSize: 16, fontWeight: '800' },
  editAv: { width: 84, height: 84, borderRadius: 42 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  searchIn: { margin: 12, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 0.5 },
  rowAv: { width: 42, height: 42, borderRadius: 21 },
  smBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  checkDot: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, justifyContent: 'center', alignItems: 'center', borderWidth: 1.5, borderColor: '#fff' },
});

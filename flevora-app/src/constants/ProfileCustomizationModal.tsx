import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, ScrollView, TextInput, Image,
  StyleSheet, ActivityIndicator, Alert, Switch, Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { checkUsernameAvailable, uploadAvatarToCloudinary } from './profileHelpers';
import { getThumbUrl } from './searchHelpers';
import { PROFESSIONAL_CATEGORIES } from './creatorDashboardSystem';
import {
  ACCENT_PALETTE, buildCustomizedGridList, CoverPosition, DEFAULT_PROFILE_APPEARANCE,
  getProfileAppearance, LayoutStyle, MAX_BIO_LENGTH, MAX_PINNED_POSTS, MAX_PROFILE_LINKS,
  ProfileAppearance, ProfileLinkItem, ProfileTabKey, resetProfileCustomization,
  saveCustomGridOrder, saveHighlightsOrder, TextStyle, toggleHideGridItem,
  togglePinPostOnProfile, uploadCoverToCloudinary, validateProfileUrl,
} from './profileCustomizationSystem';

type CustomTab = 'info' | 'links' | 'style' | 'grid' | 'preview';
type PreviewPerspective = 'public' | 'private' | 'professional' | 'visitor';

export function ProfileCustomizationModal({
  visible, uid, user, posts, onClose, onOpenHighlights,
}: {
  visible: boolean;
  uid: string;
  user: any;
  posts: any[];
  onClose: () => void;
  onOpenHighlights?: () => void;
}) {
  const { c } = useTheme();
  const [tab, setTab] = useState<CustomTab>('info');
  const [saving, setSaving] = useState(false);

  // Staged Info fields
  const [avatar, setAvatar] = useState('');
  const [avatarPct, setAvatarPct] = useState<number | null>(null);
  const [coverUrl, setCoverUrl] = useState('');
  const [coverPct, setCoverPct] = useState<number | null>(null);
  const [coverPos, setCoverPos] = useState<CoverPosition>('center');
  const [showCover, setShowCover] = useState(true);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [showBio, setShowBio] = useState(true);
  const [pronouns, setPronouns] = useState('');
  const [showPronouns, setShowPronouns] = useState(true);
  const [location, setLocation] = useState('');
  const [showLocation, setShowLocation] = useState(true);
  const [category, setCategory] = useState('');
  const [showCategory, setShowCategory] = useState(true);
  const [catSearch, setCatSearch] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [showContact, setShowContact] = useState(false);

  // Links
  const [links, setLinks] = useState<ProfileLinkItem[]>([]);
  const [showLinks, setShowLinks] = useState(true);
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  // Appearance & Layout
  const [appearance, setAppearance] = useState<ProfileAppearance>(DEFAULT_PROFILE_APPEARANCE);
  const [showHighlights, setShowHighlights] = useState(true);

  // Grid & Preview
  const [previewMode, setPreviewMode] = useState<PreviewPerspective>('public');
  const [gridBusy, setGridBusy] = useState(false);

  useEffect(() => {
    if (!visible || !user) return;
    setAvatar(user.avatar || user.photoUrl || '');
    setAvatarPct(null);
    setCoverUrl(user.coverUrl || '');
    setCoverPct(null);
    setCoverPos((user.coverPosition as CoverPosition) || 'center');
    setShowCover(user.showCover !== false);

    setFullName(user.fullName || '');
    setUsername(user.username || '');
    setBio(user.bio || '');
    setShowBio(user.showBio !== false);
    setPronouns(user.pronouns || '');
    setShowPronouns(user.showPronouns !== false);
    setLocation(user.location || '');
    setShowLocation(user.showLocation !== false);
    setCategory(user.category || '');
    setShowCategory(user.showCategoryOnProfile !== false);
    setContactEmail(user.contactEmail || '');
    setContactPhone(user.contactPhone || '');
    setShowContact(Boolean(user.showContact));

    const existingLinks: ProfileLinkItem[] = Array.isArray(user.links)
      ? user.links
      : user.website
        ? [{ id: 'legacy_web', title: 'Website', url: user.website, visible: true }]
        : [];
    setLinks(existingLinks);
    setShowLinks(user.showLinks !== false);
    setAppearance(getProfileAppearance(user));
    setShowHighlights(user.showHighlights !== false);
  }, [visible, user]);

  const pickAvatar = async (fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return Alert.alert('Permission Required', 'Allow camera/gallery access to update profile photo.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Settings', onPress: () => Linking.openSettings() },
      ]);
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.75 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.75 });
    if (res.canceled || !res.assets[0]) return;
    try {
      setAvatarPct(1);
      const url = await uploadAvatarToCloudinary(res.assets[0].uri, uid, setAvatarPct);
      setAvatar(url);
      setAvatarPct(null);
    } catch (e: any) {
      setAvatarPct(null);
      Alert.alert('Upload Failed', e?.message || 'Could not upload avatar. Tap to retry.');
    }
  };

  const pickCover = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return Alert.alert('Permission Required', 'Allow gallery access to pick a cover image.');
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 0.8 });
    if (res.canceled || !res.assets[0]) return;
    try {
      setCoverPct(1);
      const url = await uploadCoverToCloudinary(res.assets[0].uri, uid, setCoverPct);
      setCoverUrl(url);
      setShowCover(true);
      setCoverPct(null);
    } catch (e: any) {
      setCoverPct(null);
      Alert.alert('Cover Upload Failed', e?.message || 'Could not upload cover image.');
    }
  };

  const addProfileLink = () => {
    if (links.length >= MAX_PROFILE_LINKS) {
      return Alert.alert('Limit Reached', `Maximum ${MAX_PROFILE_LINKS} links allowed.`);
    }
    const check = validateProfileUrl(newLinkUrl);
    if (!check.ok) return Alert.alert('Invalid URL', check.error || 'Enter a valid URL.');
    setLinks((prev) => [
      ...prev,
      { id: `lnk_${Date.now()}`, title: newLinkTitle.trim() || check.normalized, url: check.normalized, visible: true },
    ]);
    setNewLinkTitle('');
    setNewLinkUrl('');
  };

  const moveItem = <T,>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return arr;
    const copy = [...arr];
    const [el] = copy.splice(idx, 1);
    copy.splice(target, 0, el);
    return copy;
  };

  const handleSaveAll = async () => {
    if (saving || avatarPct !== null || coverPct !== null) return;
    setSaving(true);
    try {
      const unameCheck = await checkUsernameAvailable(username, uid);
      if (!unameCheck.ok) {
        setSaving(false);
        return Alert.alert('Invalid Username', unameCheck.error || 'Choose another username.');
      }
      const primaryWebsite = links.find((l) => l.visible)?.url || links[0]?.url || '';
      await updateDoc(doc(db, 'users', uid), {
        avatar,
        photoUrl: avatar,
        coverUrl,
        coverPosition: coverPos,
        showCover,
        fullName: fullName.trim(),
        username: unameCheck.normalized,
        bio: bio.slice(0, MAX_BIO_LENGTH),
        showBio,
        pronouns: pronouns.trim(),
        showPronouns,
        location: location.trim(),
        showLocation,
        category: category.trim(),
        showCategoryOnProfile: showCategory,
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim(),
        showContact,
        links,
        website: primaryWebsite,
        showLinks,
        profileAppearance: appearance,
        showHighlights,
      });
      Alert.alert('Saved', 'Profile customization updated.');
      onClose();
    } catch (e: any) {
      Alert.alert('Save Failed', e?.message || 'Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const confirmReset = (scope: 'appearance' | 'layout' | 'grid' | 'cover' | 'all_customization', label: string) => {
    Alert.alert(`Reset ${label}?`, 'This only resets selected customization settings. Your posts, reels, stories, and followers stay untouched.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: async () => {
          await resetProfileCustomization(uid, scope);
          if (scope === 'appearance' || scope === 'all_customization') setAppearance(DEFAULT_PROFILE_APPEARANCE);
          if (scope === 'cover' || scope === 'all_customization') { setCoverUrl(''); setCoverPos('center'); setShowCover(false); }
          if (scope === 'layout' || scope === 'all_customization') {
            setShowBio(true); setShowLinks(true); setShowPronouns(true); setShowLocation(true); setShowHighlights(true);
          }
          Alert.alert('Reset Done', `${label} restored to default.`);
        },
      },
    ]);
  };

  const filteredCats = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return q ? PROFESSIONAL_CATEGORIES.filter((cat) => cat.toLowerCase().includes(q)) : PROFESSIONAL_CATEGORIES.slice(0, 8);
  }, [catSearch]);

  const orderedGrid = useMemo(() => buildCustomizedGridList(posts || [], user), [posts, user]);
  const hiddenSet = new Set<string>(Array.isArray(user?.hiddenGridIds) ? user.hiddenGridIds : []);
  const pinnedIds: string[] = Array.isArray(user?.pinnedPostIds) ? user.pinnedPostIds : [];
  const highlights: any[] = Array.isArray(user?.highlights) ? user.highlights : [];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.wrap, { backgroundColor: c.background }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Text style={{ color: c.muted, fontSize: 15 }}>Cancel</Text></TouchableOpacity>
          <Text style={[styles.title, { color: c.text }]}>Customize Profile</Text>
          <TouchableOpacity onPress={handleSaveAll} disabled={saving || avatarPct !== null || coverPct !== null}>
            {saving ? <ActivityIndicator size="small" color={BRAND} /> : <Text style={{ color: BRAND, fontWeight: '800', fontSize: 15 }}>Save</Text>}
          </TouchableOpacity>
        </View>

        <View style={[styles.tabBar, { borderBottomColor: c.border }]}>
          {([
            { k: 'info', label: 'Info' },
            { k: 'links', label: 'Links' },
            { k: 'style', label: 'Style' },
            { k: 'grid', label: 'Grid' },
            { k: 'preview', label: 'Preview' },
          ] as const).map((t) => (
            <TouchableOpacity key={t.k} onPress={() => setTab(t.k)} style={[styles.tabItem, tab === t.k && { borderBottomColor: appearance.accentColor, borderBottomWidth: 2.5 }]}>
              <Text style={{ color: tab === t.k ? c.text : c.muted, fontWeight: tab === t.k ? '800' : '600', fontSize: 13 }}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 44 }}>
                    {tab === 'info' && (
            <View>
              {/* Avatar Section */}
              <Text style={[styles.secTitle, { color: c.muted }]}>PROFILE PHOTO</Text>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center' }]}>
                {avatar ? (
                  <Image source={{ uri: avatar }} style={styles.avatarLg} />
                ) : (
                  <View style={[styles.avatarLg, { backgroundColor: appearance.accentColor, justifyContent: 'center', alignItems: 'center' }]}>
                    <Text style={{ color: BRAND_TEXT, fontSize: 30, fontWeight: '900' }}>{(username || 'U')[0].toUpperCase()}</Text>
                  </View>
                )}
                {avatarPct !== null && <Text style={{ color: BRAND, fontWeight: '700', marginTop: 6 }}>Uploading {avatarPct}%...</Text>}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <TouchableOpacity onPress={() => pickAvatar(false)} style={[styles.smBtn, { backgroundColor: c.input }]}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>Gallery</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => pickAvatar(true)} style={[styles.smBtn, { backgroundColor: c.input }]}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>Camera</Text>
                  </TouchableOpacity>
                  {!!avatar && (
                    <TouchableOpacity onPress={() => setAvatar('')} style={[styles.smBtn, { backgroundColor: '#EF444422' }]}>
                      <Text style={{ color: '#EF4444', fontWeight: '700', fontSize: 12 }}>Remove</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Cover Section */}
              <Text style={[styles.secTitle, { color: c.muted }]}>COVER / BANNER</Text>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                {coverUrl ? (
                  <Image source={{ uri: coverUrl }} style={styles.coverPrev} resizeMode="cover" />
                ) : (
                  <View style={[styles.coverPrev, { backgroundColor: c.input, justifyContent: 'center', alignItems: 'center' }]}>
                    <Ionicons name="image-outline" size={28} color={c.muted} />
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>No cover selected</Text>
                  </View>
                )}
                {coverPct !== null && <Text style={{ color: BRAND, fontWeight: '700', marginTop: 6 }}>Uploading cover {coverPct}%...</Text>}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <TouchableOpacity onPress={pickCover} style={[styles.smBtn, { backgroundColor: BRAND, flex: 1 }]}>
                    <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>Select Cover</Text>
                  </TouchableOpacity>
                  {!!coverUrl && (
                    <TouchableOpacity onPress={() => setCoverUrl('')} style={[styles.smBtn, { backgroundColor: '#EF444422' }]}>
                      <Text style={{ color: '#EF4444', fontWeight: '700', fontSize: 12 }}>Remove</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {!!coverUrl && (
                  <>
                    <View style={[styles.rowBetween, { marginTop: 10 }]}>
                      <Text style={{ color: c.text, fontSize: 13 }}>Show Cover on Profile</Text>
                      <Switch value={showCover} onValueChange={setShowCover} trackColor={{ true: BRAND }} />
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                      {(['top', 'center', 'bottom'] as CoverPosition[]).map((pos) => (
                        <TouchableOpacity key={pos} onPress={() => setCoverPos(pos)} style={[styles.chip, { flex: 1, alignItems: 'center', backgroundColor: coverPos === pos ? BRAND : c.input }]}>
                          <Text style={{ color: coverPos === pos ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 11, textTransform: 'capitalize' }}>{pos}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
              </View>

              {/* Identity & Bio */}
              <Text style={[styles.secTitle, { color: c.muted }]}>IDENTITY & BIO</Text>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <Text style={[styles.lbl, { color: c.muted }]}>Display Name</Text>
                <TextInput value={fullName} onChangeText={setFullName} placeholder="Your name" placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />

                <Text style={[styles.lbl, { color: c.muted }]}>Username</Text>
                <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="username" placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />

                <View style={styles.rowBetween}>
                  <Text style={[styles.lbl, { color: c.muted }]}>Bio ({bio.length}/{MAX_BIO_LENGTH})</Text>
                  <TouchableOpacity onPress={() => setShowBio((v) => !v)}>
                    <Text style={{ color: BRAND, fontSize: 11, fontWeight: '700' }}>{showBio ? 'Visible' : 'Hidden'}</Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  value={bio}
                  onChangeText={(t) => setBio(t.slice(0, MAX_BIO_LENGTH))}
                  multiline
                  placeholder="Write your bio (emojis & line breaks supported)..."
                  placeholderTextColor={c.muted}
                  style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border, minHeight: 80 }]}
                />

                <View style={styles.rowBetween}>
                  <Text style={[styles.lbl, { color: c.muted }]}>Pronouns (Optional)</Text>
                  <TouchableOpacity onPress={() => setShowPronouns((v) => !v)}>
                    <Text style={{ color: BRAND, fontSize: 11, fontWeight: '700' }}>{showPronouns ? 'Visible' : 'Hidden'}</Text>
                  </TouchableOpacity>
                </View>
                <TextInput value={pronouns} onChangeText={setPronouns} placeholder="e.g. he/him, she/her, they/them" placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />

                <View style={styles.rowBetween}>
                  <Text style={[styles.lbl, { color: c.muted }]}>Location (Optional)</Text>
                  <TouchableOpacity onPress={() => setShowLocation((v) => !v)}>
                    <Text style={{ color: BRAND, fontSize: 11, fontWeight: '700' }}>{showLocation ? 'Visible' : 'Hidden'}</Text>
                  </TouchableOpacity>
                </View>
                <TextInput value={location} onChangeText={setLocation} placeholder="City or region" placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
              </View>

              {/* Category & Protected Contact */}
              <Text style={[styles.secTitle, { color: c.muted }]}>CATEGORY & CONTACT</Text>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>Display Category on Profile</Text>
                  <Switch value={showCategory} onValueChange={setShowCategory} trackColor={{ true: BRAND }} />
                </View>
                <TextInput value={catSearch} onChangeText={setCatSearch} placeholder="Search category..." placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border, marginTop: 8 }]} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                  {filteredCats.map((cat) => (
                    <TouchableOpacity key={cat} onPress={() => setCategory(cat)} style={[styles.chip, { marginRight: 6, backgroundColor: category === cat ? BRAND : c.input }]}>
                      <Text style={{ color: category === cat ? BRAND_TEXT : c.text, fontSize: 11, fontWeight: '700' }}>{cat}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <View style={[styles.rowBetween, { marginTop: 6 }]}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>Show Public Contact Info</Text>
                  <Switch value={showContact} onValueChange={setShowContact} trackColor={{ true: BRAND }} />
                </View>
                <Text style={{ color: c.muted, fontSize: 11, marginBottom: 6 }}>Hidden by default. Only shown if you turn this on.</Text>
                <TextInput value={contactEmail} onChangeText={setContactEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Public contact email (optional)" placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
                <TextInput value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" placeholder="Public contact phone (optional)" placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
              </View>
            </View>
          )}

          {tab === 'links' && (
            <View>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>Show Links on Profile</Text>
                  <Switch value={showLinks} onValueChange={setShowLinks} trackColor={{ true: BRAND }} />
                </View>
              </View>

              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 14, marginBottom: 8 }}>Add Profile Link ({links.length}/{MAX_PROFILE_LINKS})</Text>
                <TextInput value={newLinkTitle} onChangeText={setNewLinkTitle} placeholder="Link title (e.g. YouTube, Portfolio)" placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
                <TextInput value={newLinkUrl} onChangeText={setNewLinkUrl} autoCapitalize="none" keyboardType="url" placeholder="https://..." placeholderTextColor={c.muted} style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]} />
                <TouchableOpacity onPress={addProfileLink} style={[styles.primaryBtn, { backgroundColor: BRAND }]}>
                  <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 13 }}>+ Add Link</Text>
                </TouchableOpacity>
              </View>

              {links.map((l, idx) => (
                <View key={l.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.text, fontWeight: '800', fontSize: 13 }}>{l.title}</Text>
                      <Text style={{ color: BRAND, fontSize: 11 }} numberOfLines={1}>{l.url}</Text>
                    </View>
                    <Switch value={l.visible} onValueChange={(v) => setLinks((p) => p.map((x) => (x.id === l.id ? { ...x, visible: v } : x)))} trackColor={{ true: BRAND }} />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <TouchableOpacity onPress={() => setLinks((p) => moveItem(p, idx, -1))} style={[styles.smBtn, { backgroundColor: c.input }]}><Ionicons name="arrow-up" size={14} color={c.text} /></TouchableOpacity>
                    <TouchableOpacity onPress={() => setLinks((p) => moveItem(p, idx, 1))} style={[styles.smBtn, { backgroundColor: c.input }]}><Ionicons name="arrow-down" size={14} color={c.text} /></TouchableOpacity>
                    <TouchableOpacity onPress={() => setLinks((p) => p.filter((x) => x.id !== l.id))} style={[styles.smBtn, { backgroundColor: '#EF444422' }]}><Text style={{ color: '#EF4444', fontSize: 11, fontWeight: '700' }}>Delete</Text></TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}
                             {tab === 'style' && (
            <View>
              <Text style={[styles.secTitle, { color: c.muted }]}>PROFILE ACCENT COLOR</Text>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {ACCENT_PALETTE.map((pal) => {
                    const picked = appearance.accentColor === pal.hex;
                    return (
                      <TouchableOpacity
                        key={pal.hex}
                        onPress={() => setAppearance((p) => ({ ...p, accentColor: pal.hex }))}
                        style={[styles.colorOpt, { borderColor: picked ? c.text : c.border, backgroundColor: c.input }]}
                      >
                        <View style={[styles.colorDot, { backgroundColor: pal.hex }]} />
                        <Text style={{ color: c.text, fontSize: 12, fontWeight: picked ? '800' : '600' }}>{pal.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <Text style={[styles.secTitle, { color: c.muted }]}>LAYOUT & TYPOGRAPHY</Text>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <Text style={[styles.lbl, { color: c.muted }]}>Header Layout</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                  {(['classic', 'compact', 'showcase'] as LayoutStyle[]).map((ly) => (
                    <TouchableOpacity key={ly} onPress={() => setAppearance((p) => ({ ...p, layoutStyle: ly }))} style={[styles.chip, { flex: 1, alignItems: 'center', backgroundColor: appearance.layoutStyle === ly ? BRAND : c.input }]}>
                      <Text style={{ color: appearance.layoutStyle === ly ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12, textTransform: 'capitalize' }}>{ly}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.lbl, { color: c.muted }]}>Text Display Style</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                  {(['default', 'editorial', 'mono'] as TextStyle[]).map((ts) => (
                    <TouchableOpacity key={ts} onPress={() => setAppearance((p) => ({ ...p, textStyle: ts }))} style={[styles.chip, { flex: 1, alignItems: 'center', backgroundColor: appearance.textStyle === ts ? BRAND : c.input }]}>
                      <Text style={{ color: appearance.textStyle === ts ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12, textTransform: 'capitalize' }}>{ts}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.lbl, { color: c.muted }]}>Grid Columns</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {([3, 2] as const).map((cols) => (
                    <TouchableOpacity key={cols} onPress={() => setAppearance((p) => ({ ...p, gridColumns: cols }))} style={[styles.chip, { flex: 1, alignItems: 'center', backgroundColor: appearance.gridColumns === cols ? BRAND : c.input }]}>
                      <Text style={{ color: appearance.gridColumns === cols ? BRAND_TEXT : c.text, fontWeight: '700', fontSize: 12 }}>{cols} Columns</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <Text style={[styles.secTitle, { color: c.muted }]}>VISIBLE PROFILE SECTIONS</Text>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>Show Story Highlights</Text>
                  <Switch value={showHighlights} onValueChange={setShowHighlights} trackColor={{ true: BRAND }} />
                </View>
                {(['posts', 'reels', 'reposts', 'tagged'] as ProfileTabKey[]).map((tk) => {
                  const enabled = appearance.visibleTabs.includes(tk);
                  return (
                    <View key={tk} style={[styles.rowBetween, { marginTop: 10 }]}>
                      <Text style={{ color: c.text, fontSize: 13, textTransform: 'capitalize' }}>Show {tk} Tab</Text>
                      <Switch
                        value={enabled}
                        onValueChange={(v) => {
                          setAppearance((p) => {
                            const next = v ? Array.from(new Set([...p.visibleTabs, tk])) : p.visibleTabs.filter((x) => x !== tk);
                            return { ...p, visibleTabs: next.length ? next : ['posts'] };
                          });
                        }}
                        trackColor={{ true: BRAND }}
                      />
                    </View>
                  );
                })}
              </View>

              <Text style={[styles.secTitle, { color: c.muted }]}>SELECTIVE RESET</Text>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, gap: 8 }]}>
                <TouchableOpacity onPress={() => confirmReset('appearance', 'Appearance & Colors')} style={[styles.smBtn, { backgroundColor: c.input }]}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>Reset Appearance Only</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => confirmReset('grid', 'Grid Order, Pins & Hidden')} style={[styles.smBtn, { backgroundColor: c.input }]}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>Reset Grid Order & Pins</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => confirmReset('all_customization', 'All Profile Customization')} style={[styles.smBtn, { backgroundColor: '#EF444422' }]}>
                  <Text style={{ color: '#EF4444', fontWeight: '800' }}>Reset All Customization</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {tab === 'grid' && (
            <View>
              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>Story Highlights ({highlights.length})</Text>
                  {onOpenHighlights && (
                    <TouchableOpacity onPress={() => { onClose(); onOpenHighlights(); }} style={[styles.smBtn, { backgroundColor: BRAND }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 11 }}>+ New Highlight</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {highlights.map((h, idx) => (
                  <View key={h.id} style={[styles.rowBetween, { marginTop: 10 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Image source={{ uri: h.cover }} style={{ width: 34, height: 34, borderRadius: 17 }} />
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>{h.title}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity onPress={() => saveHighlightsOrder(uid, moveItem(highlights, idx, -1))} style={[styles.smBtn, { backgroundColor: c.input }]}><Ionicons name="arrow-up" size={14} color={c.text} /></TouchableOpacity>
                      <TouchableOpacity onPress={() => saveHighlightsOrder(uid, moveItem(highlights, idx, 1))} style={[styles.smBtn, { backgroundColor: c.input }]}><Ionicons name="arrow-down" size={14} color={c.text} /></TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>

              <Text style={[styles.secTitle, { color: c.muted }]}>PINNED ({pinnedIds.length}/{MAX_PINNED_POSTS}), REORDER & HIDE FROM GRID</Text>
              {(posts || []).slice(0, 30).map((item, idx) => {
                const isPinned = pinnedIds.includes(item.id);
                const isHidden = hiddenSet.has(item.id);
                const thumb = getThumbUrl(item);
                return (
                  <View key={item.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.border, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                    {thumb ? <Image source={{ uri: thumb }} style={{ width: 46, height: 46, borderRadius: 8 }} /> : <View style={{ width: 46, height: 46, borderRadius: 8, backgroundColor: c.input }} />}
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }} numberOfLines={1}>{item.caption || (item.mediaType === 'video' ? 'Reel' : 'Post')}</Text>
                      <Text style={{ color: c.muted, fontSize: 11 }}>{isPinned ? 'Pinned • ' : ''}{isHidden ? 'Hidden from Grid' : 'Visible'}</Text>
                    </View>
                    <TouchableOpacity
                      disabled={gridBusy}
                      onPress={async () => {
                        setGridBusy(true);
                        const res = await togglePinPostOnProfile(uid, item.id, pinnedIds);
                        setGridBusy(false);
                        if (!res.ok) Alert.alert('Pin Limit', res.error || 'Limit reached');
                      }}
                      style={[styles.smBtn, { backgroundColor: isPinned ? BRAND : c.input }]}
                    >
                      <Ionicons name="pin" size={15} color={isPinned ? BRAND_TEXT : c.text} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={gridBusy}
                      onPress={async () => {
                        setGridBusy(true);
                        await toggleHideGridItem(uid, item.id, !isHidden);
                        setGridBusy(false);
                      }}
                      style={[styles.smBtn, { backgroundColor: isHidden ? '#EF444422' : c.input }]}
                    >
                      <Ionicons name={isHidden ? 'eye-off' : 'eye'} size={15} color={isHidden ? '#EF4444' : c.text} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        const baseIds = orderedGrid.map((x) => x.id);
                        const cur = baseIds.indexOf(item.id);
                        if (cur > 0) saveCustomGridOrder(uid, moveItem(baseIds, cur, -1));
                      }}
                      style={[styles.smBtn, { backgroundColor: c.input }]}
                    >
                      <Ionicons name="arrow-up" size={14} color={c.text} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          )}

          {tab === 'preview' && (
            <View>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                {(['public', 'private', 'professional', 'visitor'] as PreviewPerspective[]).map((m) => (
                  <TouchableOpacity key={m} onPress={() => setPreviewMode(m)} style={[styles.chip, { flex: 1, alignItems: 'center', backgroundColor: previewMode === m ? BRAND : c.input }]}>
                    <Text style={{ color: previewMode === m ? BRAND_TEXT : c.text, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={[styles.previewCard, { backgroundColor: c.card, borderColor: c.border }]}>
                {showCover && !!coverUrl && <Image source={{ uri: coverUrl }} style={styles.coverPrev} />}
                <View style={{ padding: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    {avatar ? <Image source={{ uri: avatar }} style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 2, borderColor: appearance.accentColor }} /> : (
                      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: appearance.accentColor, justifyContent: 'center', alignItems: 'center' }}>
                        <Text style={{ color: BRAND_TEXT, fontSize: 22, fontWeight: '900' }}>{(username || 'U')[0].toUpperCase()}</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>@{username || 'username'}</Text>
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>{fullName}</Text>
                      {showPronouns && !!pronouns && <Text style={{ color: c.muted, fontSize: 11 }}>{pronouns}</Text>}
                    </View>
                  </View>
                  {showCategory && !!category && (previewMode === 'professional' || previewMode === 'public' || previewMode === 'visitor') && (
                    <Text style={{ color: appearance.accentColor, fontWeight: '700', fontSize: 12, marginTop: 6 }}>{category}</Text>
                  )}
                  {showBio && !!bio && (
                    <Text style={{ color: c.text, marginTop: 6, fontFamily: appearance.textStyle === 'mono' ? 'monospace' : appearance.textStyle === 'editorial' ? 'serif' : undefined }}>
                      {bio}
                    </Text>
                  )}
                  {showLocation && !!location && <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>📍 {location}</Text>}
                  {showLinks && links.filter((l) => l.visible).map((l) => (
                    <Text key={l.id} style={{ color: appearance.accentColor, fontSize: 12, fontWeight: '700', marginTop: 4 }}>🔗 {l.title}</Text>
                  ))}
                  {showContact && (!!contactEmail || !!contactPhone) && (
                    <Text style={{ color: c.muted, fontSize: 11, marginTop: 6 }}>Contact: {contactEmail || contactPhone}</Text>
                  )}
                  {previewMode === 'private' && (
                    <View style={{ marginTop: 14, padding: 14, borderRadius: 10, backgroundColor: c.input, alignItems: 'center' }}>
                      <Ionicons name="lock-closed" size={22} color={c.muted} />
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 12, marginTop: 4 }}>This Account is Private (Non-follower view)</Text>
                    </View>
                  )}
                </View>
              </View>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 1 },
  title: { fontSize: 16, fontWeight: '800' },
  tabBar: { flexDirection: 'row', borderBottomWidth: 0.5 },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 11 },
  secTitle: { fontSize: 11, fontWeight: '800', marginTop: 6, marginBottom: 6 },
  card: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 12 },
  avatarLg: { width: 84, height: 84, borderRadius: 42 },
  coverPrev: { width: '100%', height: 120, borderRadius: 10 },
  lbl: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, marginBottom: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  smBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12 },
  primaryBtn: { paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  colorOpt: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 1.5 },
  colorDot: { width: 14, height: 14, borderRadius: 7 },
  previewCard: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
});
                    

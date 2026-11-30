import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, ScrollView, TouchableOpacity, Switch, TextInput, Image, Alert, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { arrayRemove, arrayUnion, collection, doc, getDocs, limit, onSnapshot, query, updateDoc } from 'firebase/firestore';
import { auth, db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { fetchUsersByIds } from './profileHelpers';
import {
  blockAccountComplete, getPrivacyConfig, PrivacySafetyConfig, toggleRestrictAccount, unblockAccountComplete,
} from './privacySystem';
import {
  AccountSecurityCenterView, DataPrivacyExportView, HiddenWordsManagerView, UserSafetyGuideView,
} from './PrivacySafetySubPages';
import { CloseFriendsModal } from './CloseFriendsModal';
import { FlevoraConfirmSheet } from './FlevoraActionSheet';

type HubSub =
  | 'main' | 'blocked' | 'restricted' | 'hideStory' | 'hiddenWords'
  | 'security' | 'data' | 'safetyGuide' | 'summary';

export function PrivacySafetyHubModal({
  visible, onClose, onOpenRequests,
}: {
  visible: boolean;
  onClose: () => void;
  onOpenRequests?: () => void;
}) {
  const { c } = useTheme();
  const uid = auth.currentUser?.uid || '';

  const [userData, setUserData] = useState<any>(null);
  const [cfg, setCfg] = useState<PrivacySafetyConfig>(getPrivacyConfig(null));
  const [sub, setSub] = useState<HubSub>('main');

  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [restrictedUsers, setRestrictedUsers] = useState<any[]>([]);
  const [hideStoryUsers, setHideStoryUsers] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [cfOpen, setCfOpen] = useState(false);
  const [privateConfirmOpen, setPrivateConfirmOpen] = useState(false);

  useEffect(() => {
    if (!visible || !uid) return;
    setSub('main');
    const unsub = onSnapshot(doc(db, 'users', uid), async (snap) => {
      if (!snap.exists()) return;
      const d = { id: snap.id, ...snap.data() };
      setUserData(d);
      setCfg(getPrivacyConfig(d));
      const [bList, rList, hList] = await Promise.all([
        Array.isArray(d.blockedUsers) && d.blockedUsers.length ? fetchUsersByIds(d.blockedUsers) : Promise.resolve([]),
        Array.isArray(d.restrictedUsers) && d.restrictedUsers.length ? fetchUsersByIds(d.restrictedUsers) : Promise.resolve([]),
        Array.isArray(d.hideStoryFrom) && d.hideStoryFrom.length ? fetchUsersByIds(d.hideStoryFrom) : Promise.resolve([]),
      ]);
      setBlockedUsers(bList);
      setRestrictedUsers(rList);
      setHideStoryUsers(hList);
    });
    getDocs(query(collection(db, 'users'), limit(60))).then((s) => {
      setAllUsers(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((u) => u.id !== uid));
    }).catch(() => {});
    return () => unsub();
  }, [visible, uid]);

  const patchUser = async (patch: Record<string, any>) => {
    if (!uid) return;
    await updateDoc(doc(db, 'users', uid), patch).catch(() => Alert.alert('Error', 'Could not save setting.'));
  };

  const cycle = <T extends string>(arr: T[], cur: T): T => arr[(arr.indexOf(cur) + 1) % arr.length];

  const handleTogglePrivate = (next: boolean) => {
    if (next) { setPrivateConfirmOpen(true); return; }
    patchUser({ isPrivate: false });
  };

  const searchMatches = allUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    return q.length >= 1 && ((u.username || '').toLowerCase().includes(q) || (u.fullName || '').toLowerCase().includes(q));
  }).slice(0, 15);

  const titleMap: Record<HubSub, string> = {
    main: 'Privacy & Safety Hub',
    summary: 'Privacy & Safety Summary',
    blocked: 'Blocked Accounts',
    restricted: 'Restricted Accounts',
    hideStory: 'Hide Story From',
    hiddenWords: 'Hidden Words & Filtering',
    security: 'Account Security Center',
    data: 'Personal Data & Export',
    safetyGuide: 'Safety Support & Guide',
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => (sub !== 'main' ? setSub('main') : onClose())}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={() => (sub !== 'main' ? setSub('main') : onClose())} hitSlop={8}>
            <Ionicons name="arrow-back" size={24} color={c.text} />
          </TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>{titleMap[sub]}</Text>
          <View style={{ width: 24 }} />
        </View>

        {sub === 'hiddenWords' ? (
          <HiddenWordsManagerView
            words={cfg.hiddenWords}
            spamFilter={cfg.keywordSpamFilter}
            onSaveWords={(next) => patchUser({ hiddenWords: next })}
            onToggleSpam={(val) => patchUser({ keywordSpamFilter: val })}
          />
        ) : sub === 'security' ? (
          <AccountSecurityCenterView uid={uid} />
        ) : sub === 'data' ? (
          <DataPrivacyExportView uid={uid} />
        ) : sub === 'safetyGuide' ? (
          <UserSafetyGuideView />
        ) : sub === 'summary' ? (
          <ScrollView contentContainerStyle={s.pad}>
            <Text style={{ color: c.muted, fontSize: 12, marginBottom: 6 }}>
              Tap any item to jump to its controls. (No fabricated security scores.)
            </Text>
            {[
              { l: 'Account Privacy', v: cfg.isPrivate ? 'Private' : 'Public', go: () => setSub('main') },
              { l: 'Follow Requests Pending', v: String(userData?.followRequests?.length || 0), go: () => { onClose(); onOpenRequests?.(); } },
              { l: 'Blocked Accounts', v: String(blockedUsers.length), go: () => setSub('blocked') },
              { l: 'Restricted Accounts', v: String(restrictedUsers.length), go: () => setSub('restricted') },
              { l: 'Hide Story From', v: String(hideStoryUsers.length), go: () => setSub('hideStory') },
              { l: 'Close Friends', v: String(userData?.closeFriends?.length || 0), go: () => setCfOpen(true) },
              { l: 'Message Requests', v: cfg.allowMessagesFrom, go: () => setSub('main') },
              { l: 'Comments / Mentions / Tags', v: `${cfg.commentsControl} / ${cfg.allowMentions} / ${cfg.allowTags}`, go: () => setSub('main') },
              { l: 'Hidden Words', v: `${cfg.hiddenWords.length} terms`, go: () => setSub('hiddenWords') },
              { l: 'Sensitive Content', v: cfg.sensitiveContentMode, go: () => setSub('main') },
              { l: 'Live Default Audience', v: cfg.liveDefaultAudience, go: () => setSub('main') },
              { l: 'Email Verification', v: auth.currentUser?.emailVerified ? 'Verified' : 'Unverified', go: () => setSub('security') },
            ].map((item) => (
              <TouchableOpacity key={item.l} onPress={item.go} style={[s.row, { borderBottomColor: c.border }]}>
                <Text style={{ color: c.text, fontWeight: '600', flex: 1 }}>{item.l}</Text>
                <Text style={{ color: c.accentText, fontWeight: '800', textTransform: 'capitalize' }}>{item.v}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : sub === 'blocked' || sub === 'restricted' || sub === 'hideStory' ? (
          <ScrollView contentContainerStyle={s.pad}>
            <TextInput
              style={[s.input, { backgroundColor: c.input, borderColor: c.border, color: c.text }]}
              placeholder="Search user to add..."
              placeholderTextColor={c.muted}
              value={userSearch}
              onChangeText={setUserSearch}
              autoCapitalize="none"
            />
            {searchMatches.map((u) => (
              <View key={u.id} style={[s.row, { borderBottomColor: c.border }]}>
                <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>@{u.username}</Text>
                <TouchableOpacity
                  style={[s.smBtn, { backgroundColor: BRAND }]}
                  onPress={async () => {
                    if (sub === 'blocked') await blockAccountComplete(uid, u.id);
                    else if (sub === 'restricted') await toggleRestrictAccount(uid, u.id, true);
                    else await patchUser({ hideStoryFrom: arrayUnion(u.id) });
                    setUserSearch('');
                  }}
                >
                  <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>
                    {sub === 'blocked' ? 'Block' : sub === 'restricted' ? 'Restrict' : 'Hide'}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
            <Text style={[s.sec, { color: c.muted, marginTop: 14 }]}>
              CURRENT LIST ({sub === 'blocked' ? blockedUsers.length : sub === 'restricted' ? restrictedUsers.length : hideStoryUsers.length})
            </Text>
            {(sub === 'blocked' ? blockedUsers : sub === 'restricted' ? restrictedUsers : hideStoryUsers).map((u) => (
              <View key={u.id} style={[s.row, { borderBottomColor: c.border }]}>
                {u.avatar || u.photoUrl ? <Image source={{ uri: u.avatar || u.photoUrl }} style={s.av} /> : (
                  <View style={[s.av, { backgroundColor: BRAND, justifyContent: 'center', alignItems: 'center' }]}>
                    <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>{(u.username || 'U')[0].toUpperCase()}</Text>
                  </View>
                )}
                <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>@{u.username}</Text>
                <TouchableOpacity
                  style={[s.smBtn, { backgroundColor: c.input }]}
                  onPress={async () => {
                    if (sub === 'blocked') await unblockAccountComplete(uid, u.id);
                    else if (sub === 'restricted') await toggleRestrictAccount(uid, u.id, false);
                    else await patchUser({ hideStoryFrom: arrayRemove(u.id) });
                  }}
                >
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>
                    {sub === 'blocked' ? 'Unblock' : sub === 'restricted' ? 'Unrestrict' : 'Unhide'}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={s.pad}>
            <TouchableOpacity onPress={() => setSub('summary')} style={[s.summaryBanner, { backgroundColor: `${BRAND}22`, borderColor: c.accentText }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>Privacy & Safety Summary</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  {cfg.isPrivate ? 'Private' : 'Public'} • {blockedUsers.length} blocked • {restrictedUsers.length} restricted
                </Text>
              </View>
              <Ionicons name="shield-checkmark-outline" size={22} color={c.accentText} />
            </TouchableOpacity>

            <Text style={[s.sec, { color: c.muted }]}>ACCOUNT PRIVACY</Text>
            <View style={[s.row, { borderBottomColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '600' }}>Private Account</Text>
                <Text style={{ color: c.muted, fontSize: 11 }}>Only approved followers see your posts, reels, stories & Live</Text>
              </View>
              <Switch value={cfg.isPrivate} onValueChange={handleTogglePrivate} trackColor={{ true: BRAND }} />
            </View>
            <TouchableOpacity onPress={() => { onClose(); onOpenRequests?.(); }} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Pending Follow Requests</Text>
              <Text style={{ color: c.accentText, fontWeight: '800' }}>{userData?.followRequests?.length || 0} ›</Text>
            </TouchableOpacity>

            <Text style={[s.sec, { color: c.muted }]}>AUDIENCE & INTERACTIONS</Text>
            <TouchableOpacity onPress={() => patchUser({ defaultPostAudience: cycle(['everyone', 'followers', 'closeFriends'], cfg.defaultPostAudience) })} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Default Post/Reel Audience</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.defaultPostAudience}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => patchUser({ commentsControl: cycle(['everyone', 'followers', 'following', 'off'], cfg.commentsControl) })} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Who Can Comment</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.commentsControl}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => patchUser({ allowMentions: cycle(['everyone', 'following', 'none'], cfg.allowMentions) })} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Who Can Mention Me (@)</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.allowMentions}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => patchUser({ allowTags: cycle(['everyone', 'following', 'none'], cfg.allowTags) })} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Who Can Tag Me</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.allowTags}</Text>
            </TouchableOpacity>
            <View style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Manually Approve Tags</Text>
              <Switch value={cfg.manualTagApproval} onValueChange={(v) => patchUser({ manualTagApproval: v })} trackColor={{ true: BRAND }} />
            </View>

            <Text style={[s.sec, { color: c.muted }]}>STORY PRIVACY</Text>
            <TouchableOpacity onPress={() => setSub('hideStory')} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Hide Story From</Text>
              <Text style={{ color: c.accentText, fontWeight: '700' }}>{hideStoryUsers.length} ›</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCfOpen(true)} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Close Friends</Text>
              <Text style={{ color: c.accentText, fontWeight: '700' }}>{userData?.closeFriends?.length || 0} ›</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => patchUser({ storyRepliesControl: cycle(['everyone', 'followers', 'off'], cfg.storyRepliesControl) })} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Story Replies</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.storyRepliesControl}</Text>
            </TouchableOpacity>
            <View style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Allow Sharing My Stories</Text>
              <Switch value={cfg.allowStorySharing} onValueChange={(v) => patchUser({ allowStorySharing: v })} trackColor={{ true: BRAND }} />
            </View>

            <Text style={[s.sec, { color: c.muted }]}>MESSAGES & GROUPS</Text>
            <TouchableOpacity onPress={() => patchUser({ allowMessagesFrom: cycle(['everyone', 'followers', 'friends', 'none'], cfg.allowMessagesFrom) })} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Who Can Message / Request Me</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.allowMessagesFrom}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => patchUser({ allowGroupInvites: cycle(['everyone', 'following', 'none'], cfg.allowGroupInvites) })} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Group Chat Invitations</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.allowGroupInvites}</Text>
            </TouchableOpacity>
            <View style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Filter Spam Message Requests</Text>
              <Switch value={cfg.filterMessageRequests} onValueChange={(v) => patchUser({ filterMessageRequests: v })} trackColor={{ true: BRAND }} />
            </View>

            <Text style={[s.sec, { color: c.muted }]}>SAFETY, FILTERING & LIVE</Text>
            <TouchableOpacity onPress={() => setSub('blocked')} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Blocked Accounts</Text>
              <Text style={{ color: c.accentText, fontWeight: '700' }}>{blockedUsers.length} ›</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSub('restricted')} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Restricted Accounts</Text>
              <Text style={{ color: c.accentText, fontWeight: '700' }}>{restrictedUsers.length} ›</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSub('hiddenWords')} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Hidden Words & Keyword Filter</Text>
              <Text style={{ color: c.accentText, fontWeight: '700' }}>{cfg.hiddenWords.length} ›</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                if (userData?.isMinor) return Alert.alert('Age Protection Active', 'Sensitive content control is locked to Less for younger accounts.');
                patchUser({ sensitiveContentMode: cycle(['less', 'standard', 'more'], cfg.sensitiveContentMode) });
              }}
              style={[s.row, { borderBottomColor: c.border }]}
            >
              <Text style={{ color: c.text, flex: 1 }}>Sensitive Content Control</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.sensitiveContentMode}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => patchUser({ liveDefaultAudience: cycle(['public', 'followers', 'restricted'], cfg.liveDefaultAudience) })} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Live Default Audience</Text>
              <Text style={{ color: c.accentText, fontWeight: '700', textTransform: 'capitalize' }}>{cfg.liveDefaultAudience}</Text>
            </TouchableOpacity>

            <Text style={[s.sec, { color: c.muted }]}>SECURITY, DATA & SUPPORT</Text>
            <TouchableOpacity onPress={() => setSub('security')} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Account Security Center</Text>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSub('data')} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Download & Manage Your Data</Text>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSub('safetyGuide')} style={[s.row, { borderBottomColor: c.border }]}>
              <Text style={{ color: c.text, flex: 1 }}>Safety Support & Protection Guide</Text>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </TouchableOpacity>
          </ScrollView>
        )}

        <CloseFriendsModal
          visible={cfOpen}
          myUid={uid}
          me={userData}
          onSaved={(ids) => setUserData((p: any) => ({ ...p, closeFriends: ids }))}
          onClose={() => setCfOpen(false)}
        />
        <FlevoraConfirmSheet
          visible={privateConfirmOpen}
          title="Switch to Private Account?"
          message="Only approved followers will be able to see your posts, reels, stories, and Live streams."
          confirmLabel="Switch to Private"
          onConfirm={() => patchUser({ isPrivate: true })}
          onClose={() => setPrivateConfirmOpen(false)}
        />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 1 },
  title: { fontSize: 16, fontWeight: '800' },
  pad: { padding: 14, paddingBottom: 40 },
  summaryBanner: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 8 },
  sec: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginTop: 14, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 0.5, gap: 10 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 8 },
  av: { width: 34, height: 34, borderRadius: 17 },
  smBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
});

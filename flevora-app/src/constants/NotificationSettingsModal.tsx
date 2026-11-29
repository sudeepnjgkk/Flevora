import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, ScrollView, Switch, ActivityIndicator, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { getPushPermissionState, openDeviceNotificationSettings, syncDevicePushToken } from './push';

type PrefKeys =
  | 'notifLikes' | 'notifComments' | 'notifReplies' | 'notifFollows'
  | 'notifFollowRequests' | 'notifMentions' | 'notifStories' | 'notifReels'
  | 'notifDm' | 'notifCollab' | 'notifLive' | 'notifLiveSchedule'
  | 'notifPush' | 'pauseAllPush' | 'quietHoursEnabled' | 'hidePushPreviews';

export function NotificationSettingsModal({
  visible, uid, onClose,
}: {
  visible: boolean;
  uid: string;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [prefs, setPrefs] = useState<Record<PrefKeys, boolean>>({
    notifLikes: true,
    notifComments: true,
    notifReplies: true,
    notifFollows: true,
    notifFollowRequests: true,
    notifMentions: true,
    notifStories: true,
    notifReels: true,
    notifDm: true,
    notifCollab: true,
    notifLive: true,
    notifLiveSchedule: true,
    notifPush: true,
    pauseAllPush: false,
    quietHoursEnabled: false,
    hidePushPreviews: true,
  });
  const [permStatus, setPermStatus] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [canAsk, setCanAsk] = useState(true);
  const [loading, setLoading] = useState(true);

  const refreshPerm = () => {
    getPushPermissionState().then((p) => {
      setPermStatus(p.status);
      setCanAsk(p.canAskAgain);
    }).catch(() => {});
  };

  useEffect(() => {
    if (!visible || !uid) return;
    setLoading(true);
    refreshPerm();
    getDoc(doc(db, 'users', uid))
      .then((s) => {
        const d = s.data() || {};
        setPrefs({
          notifLikes: d.notifLikes !== false,
          notifComments: d.notifComments !== false,
          notifReplies: d.notifReplies !== false,
          notifFollows: d.notifFollows !== false,
          notifFollowRequests: d.notifFollowRequests !== false,
          notifMentions: d.notifMentions !== false,
          notifStories: d.notifStories !== false,
          notifReels: d.notifReels !== false,
          notifDm: d.notifDm !== false,
          notifCollab: d.notifCollab !== false,
          notifLive: d.notifLive !== false,
          notifLiveSchedule: d.notifLiveSchedule !== false,
          notifPush: d.notifPush !== false,
          pauseAllPush: Boolean(d.pauseAllPush),
          quietHoursEnabled: Boolean(d.quietHoursEnabled),
          hidePushPreviews: d.hidePushPreviews !== false,
        });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [visible, uid]);

  const toggle = async (key: PrefKeys) => {
    const next = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: next }));
    if (uid) await updateDoc(doc(db, 'users', uid), { [key]: next }).catch(() => {});
  };

  const rows: { key: PrefKeys; label: string; sub: string }[] = [
    { key: 'pauseAllPush', label: 'Pause All Push Alerts', sub: 'Temporarily pause push delivery' },
    { key: 'quietHoursEnabled', label: 'Quiet Hours (11 PM – 7 AM)', sub: 'Suppress push alerts overnight' },
    { key: 'hidePushPreviews', label: 'Privacy-Safe Previews', sub: 'Hide private message text on lock screen' },
    { key: 'notifPush', label: 'Device Push Enabled', sub: 'Allow push queuing for this account' },
    { key: 'notifLive', label: 'Live Video Alerts', sub: 'When creators you follow go Live or invite you' },
    { key: 'notifLiveSchedule', label: 'Scheduled Live Reminders', sub: 'Reminders for upcoming scheduled Lives' },
    { key: 'notifDm', label: 'Direct & Group Messages', sub: 'New DMs and message requests' },
    { key: 'notifLikes', label: 'Likes', sub: 'Likes on your posts and Reels' },
    { key: 'notifComments', label: 'Comments', sub: 'New comments on your content' },
    { key: 'notifReplies', label: 'Comment Replies', sub: 'Replies to your comments' },
    { key: 'notifFollows', label: 'New Followers', sub: 'When someone starts following you' },
    { key: 'notifFollowRequests', label: 'Follow Requests', sub: 'Requests and accepted requests' },
    { key: 'notifMentions', label: 'Mentions & Tags', sub: '@mentions in captions, comments & stories' },
    { key: 'notifCollab', label: 'Collaborations', sub: 'Post & Reel collaborator invites' },
    { key: 'notifStories', label: 'Story Activity', sub: 'Story replies, likes & reactions' },
    { key: 'notifReels', label: 'Reel Activity', sub: 'Likes, comments & remixes on Reels' },
  ];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Activity & Push Settings</Text>
          <View style={{ width: 24 }} />
        </View>

        {loading ? <ActivityIndicator size="large" color={BRAND} style={{ marginTop: 40 }} /> : (
          <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
            <View style={[s.permCard, { backgroundColor: c.input, borderColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '800' }}>
                  Android Permission: {permStatus === 'granted' ? 'Allowed' : permStatus === 'denied' ? 'Blocked' : 'Not Requested'}
                </Text>
                <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
                  {permStatus === 'granted' ? 'This device is registered for Flevora notifications.' : 'Enable notifications in Android Settings to receive alerts.'}
                </Text>
              </View>
              {permStatus !== 'granted' && (
                <TouchableOpacity
                  onPress={async () => {
                    if (canAsk) { await syncDevicePushToken(uid, true); refreshPerm(); }
                    else openDeviceNotificationSettings();
                  }}
                  style={[s.permBtn, { backgroundColor: BRAND }]}
                >
                  <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>
                    {canAsk ? 'Allow' : 'Settings'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {rows.map((r) => (
              <View key={r.key} style={[s.row, { borderBottomColor: c.border }]}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{r.label}</Text>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>{r.sub}</Text>
                </View>
                <Switch value={prefs[r.key]} onValueChange={() => toggle(r.key)} trackColor={{ true: BRAND }} />
              </View>
            ))}

            <View style={[s.noteBox, { backgroundColor: c.input, borderColor: c.border }]}>
              <Ionicons name="information-circle-outline" size={18} color={BRAND} />
              <Text style={{ color: c.muted, fontSize: 12, flex: 1, lineHeight: 17 }}>
                Preferences sync immediately to Firestore. Automatic remote push dispatch from push_events requires Firebase Blaze Cloud Functions (Spark Plan active).
              </Text>
            </View>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  title: { fontSize: 16, fontWeight: '800' },
  permCard: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 14, padding: 12, borderRadius: 12, borderWidth: 1 },
  permBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 0.5 },
  noteBox: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 14, padding: 12, borderRadius: 12, borderWidth: 1 },
});

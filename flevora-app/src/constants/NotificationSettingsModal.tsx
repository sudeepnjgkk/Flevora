import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, ScrollView, Switch, ActivityIndicator, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND } from './theme';
import { DEFAULT_NOTIF_PREFS, NotificationPrefs } from './friendsSystem';

export function NotificationSettingsModal({
  visible, uid, onClose,
}: {
  visible: boolean;
  uid: string;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIF_PREFS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!visible || !uid) return;
    setLoading(true);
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
          notifPush: d.notifPush !== false,
        });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [visible, uid]);

  const toggle = async (key: keyof NotificationPrefs) => {
    const next = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: next }));
    if (uid) await updateDoc(doc(db, 'users', uid), { [key]: next }).catch(() => {});
  };

  const rows: { key: keyof NotificationPrefs; label: string; sub: string }[] = [
    { key: 'notifLikes', label: 'Likes', sub: 'Likes on your posts and Reels' },
    { key: 'notifComments', label: 'Comments', sub: 'New comments on your content' },
    { key: 'notifReplies', label: 'Comment Replies', sub: 'Replies to your comments' },
    { key: 'notifFollows', label: 'New Followers', sub: 'When someone starts following you' },
    { key: 'notifFollowRequests', label: 'Follow Requests', sub: 'Requests and accepted follow requests' },
    { key: 'notifMentions', label: 'Mentions & Tags', sub: '@mentions in captions, comments, and stories' },
    { key: 'notifStories', label: 'Story Activity', sub: 'Story replies, likes, and emoji reactions' },
    { key: 'notifReels', label: 'Reel Activity', sub: 'Likes, comments, and remixes on your Reels' },
    { key: 'notifPush', label: 'Push Notifications', sub: 'Device alerts when available' },
  ];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Activity & Notification Settings</Text>
          <View style={{ width: 24 }} />
        </View>

        {loading ? <ActivityIndicator size="large" color={BRAND} style={{ marginTop: 40 }} /> : (
          <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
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
                In-app activity preferences apply immediately on Spark Free Plan. Background server push triggers require Blaze Cloud Functions or an external push relay.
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
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 0.5 },
  noteBox: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 14, padding: 12, borderRadius: 12, borderWidth: 1 },
});

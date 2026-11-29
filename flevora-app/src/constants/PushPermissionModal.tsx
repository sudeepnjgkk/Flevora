import React, { useEffect, useState } from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import {
  getPushPermissionState, markPushRationaleSeen, openDeviceNotificationSettings, syncDevicePushToken,
} from './push';

export function PushPermissionModal({
  visible, uid, onClose,
}: {
  visible: boolean;
  uid: string;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [canAskAgain, setCanAskAgain] = useState(true);

  useEffect(() => {
    if (!visible) return;
    getPushPermissionState().then((p) => setCanAskAgain(p.canAskAgain)).catch(() => {});
  }, [visible]);

  const handleEnable = async () => {
    if (!canAskAgain) {
      await openDeviceNotificationSettings();
      onClose();
      return;
    }
    await syncDevicePushToken(uid, true);
    onClose();
  };

  const handleSkip = async () => {
    await markPushRationaleSeen();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleSkip}>
      <View style={s.backdrop}>
        <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[s.iconWrap, { backgroundColor: `${BRAND}24` }]}>
            <Ionicons name="notifications-outline" size={34} color={BRAND} />
          </View>
          <Text style={[s.title, { color: c.text }]}>Stay Updated on Flevora</Text>
          <Text style={[s.sub, { color: c.muted }]}>
            Turn on notifications to know when friends message you, reply to your stories, or interact with your posts and Reels. You can customize or pause alerts anytime.
          </Text>
          <TouchableOpacity onPress={handleEnable} style={[s.primaryBtn, { backgroundColor: BRAND }]}>
            <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 15 }}>
              {canAskAgain ? 'Enable Notifications' : 'Open Android Settings'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleSkip} style={s.skipBtn}>
            <Text style={{ color: c.muted, fontWeight: '700' }}>Not Now</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { width: '100%', borderRadius: 22, padding: 22, alignItems: 'center', borderWidth: 1 },
  iconWrap: { width: 64, height: 64, borderRadius: 32, justifyContent: 'center', alignItems: 'center', marginBottom: 14 },
  title: { fontSize: 19, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  sub: { fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 18 },
  primaryBtn: { width: '100%', paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  skipBtn: { paddingVertical: 12, marginTop: 4 },
});

import { registerGlobals } from '@livekit/react-native';
try { registerGlobals(); } catch {}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as Notifications from 'expo-notifications';
import {
  View, Image, StyleSheet, ActivityIndicator, Alert, AppState, Pressable,
  PanResponder, Animated, Dimensions,
} from 'react-native';
import {
  onAuthStateChanged, signOut, GoogleAuthProvider, signInWithCredential, User,
} from 'firebase/auth';
import { doc, setDoc, getDoc, getDocs, query, where, updateDoc, onSnapshot, addDoc, collection, serverTimestamp, limit } from 'firebase/firestore';
import { auth, db } from '../config';
import { ThemeProvider, useTheme, BRAND } from '../constants/theme';
import { LangProvider } from '../constants/i18n';
import { UploadManagerProvider } from '../constants/uploadManager';
import {
  configureForegroundNotifications, resolvePushDestination, shouldShowPushRationale,
  syncDevicePushToken, unregisterDevicePushToken,
} from '../constants/push';
import { PushPermissionModal } from '../constants/PushPermissionModal';
import { ErrorBoundary } from '../constants/ErrorBoundary';
import { AuthScreen } from '../constants/AuthScreen';
import { DmCallOverlayModal } from '../constants/DmCallOverlayModal';
import { AccountSwitcherModal } from '../constants/AccountSwitcherModal';
import {
  SavedAccountEntry, SwitchIntent, getPendingSwitchIntent, loadSavedAccounts,
  setPendingSwitchIntent, upsertSavedAccount,
} from '../constants/accountSwitcherSystem';

configureForegroundNotifications();
WebBrowser.maybeCompleteAuthSession();
const GOOGLE_WEB_CLIENT_ID = '506028452820-ogmgf2cshvpsd1b0639aa9m95d81t3u8.apps.googleusercontent.com';
const GOOGLE_ANDROID_CLIENT_ID = '506028452820-aklgfkfhk631nhctjg1crorgl8a31qkf.apps.googleusercontent.com';

const SWIPE_TABS = ['/', '/reels', '/messages', '/explore', '/profile'] as const;
const SCREEN_W = Dimensions.get('window').width;

function AppContent() {
  const router = useRouter();
  const pathname = usePathname();
  const { c } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [avatar, setAvatar] = useState('');
  const [loading, setLoading] = useState(true);
  const [pushPromptOpen, setPushPromptOpen] = useState(false);
  const [incomingCall, setIncomingCall] = useState<any>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountEntry[]>([]);
  const [switchIntent, setSwitchIntent] = useState<SwitchIntent | null>(null);
  const prevUidRef = useRef<string>('');
  const pendingRouteRef = useRef<{ route: string; targetUid?: string } | null>(null);
  const swipeX = useRef(new Animated.Value(0)).current;
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  const tabSwipeResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) => {
          const curIdx = SWIPE_TABS.indexOf(pathRef.current as any);
          if (curIdx === -1) return false;
          return Math.abs(g.dx) > 30 && Math.abs(g.dx) > Math.abs(g.dy) * 1.7;
        },
        onPanResponderMove: (_, g) => {
          const curIdx = SWIPE_TABS.indexOf(pathRef.current as any);
          if (curIdx === -1) return;
          if ((curIdx === 0 && g.dx > 0) || (curIdx === SWIPE_TABS.length - 1 && g.dx < 0)) {
            swipeX.setValue(g.dx * 0.1);
          } else {
            swipeX.setValue(Math.max(-SCREEN_W * 0.45, Math.min(SCREEN_W * 0.45, g.dx * 0.55)));
          }
        },
        onPanResponderRelease: (_, g) => {
          const curIdx = SWIPE_TABS.indexOf(pathRef.current as any);
          if (curIdx === -1) {
            Animated.spring(swipeX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
            return;
          }
          const goNext = (g.dx < -50 || g.vx < -0.45) && curIdx < SWIPE_TABS.length - 1;
          const goPrev = (g.dx > 50 || g.vx > 0.45) && curIdx > 0;
          if (goNext) {
            router.navigate(SWIPE_TABS[curIdx + 1] as any);
            swipeX.setValue(SCREEN_W * 0.35);
            Animated.timing(swipeX, { toValue: 0, duration: 170, useNativeDriver: true }).start();
          } else if (goPrev) {
            router.navigate(SWIPE_TABS[curIdx - 1] as any);
            swipeX.setValue(-SCREEN_W * 0.35);
            Animated.timing(swipeX, { toValue: 0, duration: 170, useNativeDriver: true }).start();
          } else {
            Animated.spring(swipeX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(swipeX, { toValue: 0, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
        },
      }),
    [router, swipeX]
  );

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    androidClientId: GOOGLE_ANDROID_CLIENT_ID,
    webClientId: GOOGLE_WEB_CLIENT_ID,
    redirectUri: 'com.sudeep098.flevoraapp:/oauthredirect',
  });

  useEffect(() => {
    if (response?.type === 'success' && response.params.id_token) {
      const cred = GoogleAuthProvider.credential(response.params.id_token);
      signInWithCredential(auth, cred).then(async (res) => {
        const ref = doc(db, 'users', res.user.uid);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          let uname = (res.user.email?.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9_]/g, '') || 'user';
          const taken = await getDocs(query(collection(db, 'users'), where('username', '==', uname)));
          if (!taken.empty) uname = `${uname}${Math.floor(100 + Math.random() * 900)}`;
          await setDoc(ref, {
            uid: res.user.uid, email: res.user.email || '', username: uname,
            fullName: res.user.displayName || uname, bio: '', website: '', avatar: res.user.photoURL || '',
            role: 'user', status: 'active', verified: false, isPrivate: false, isOnline: true, lastSeen: serverTimestamp(),
            followers: [], following: [], savedPosts: [], blockedUsers: [], createdAt: serverTimestamp(),
          });
        }
      }).catch(() => Alert.alert('Google Sign-In Failed', 'Could not sign in with Google.'));
    }
  }, [response]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      const prevUid = prevUidRef.current;
      if (prevUid && (!u || u.uid !== prevUid)) {
        await unregisterDevicePushToken(prevUid);
      }
      prevUidRef.current = u?.uid || '';
      setUser(u);
      setLoading(false);
      if (u) {
        setPendingSwitchIntent(null);
        setSwitchIntent(null);
        updateDoc(doc(db, 'users', u.uid), { isOnline: true, lastSeen: serverTimestamp() }).catch(() => {});
        syncDevicePushToken(u.uid, false);
        shouldShowPushRationale().then((show) => { if (show) setPushPromptOpen(true); }).catch(() => {});
      } else {
        setSwitchIntent(getPendingSwitchIntent());
        loadSavedAccounts().then(setSavedAccounts);
      }
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (auth.currentUser) {
        updateDoc(doc(db, 'users', auth.currentUser.uid), { isOnline: state === 'active', lastSeen: serverTimestamp() }).catch(() => {});
        if (state === 'active') syncDevicePushToken(auth.currentUser.uid, false);
      }
    });
    const tokSub = Notifications.addPushTokenListener(() => {
      if (auth.currentUser) syncDevicePushToken(auth.currentUser.uid, false);
    });
    return () => { unsub(); sub.remove(); tokSub.remove(); };
  }, []);
    useEffect(() => {
    Notifications.getLastNotificationResponseAsync().then((res) => {
      const data = res?.notification?.request?.content?.data as any;
      const route = resolvePushDestination(data);
      if (route) pendingRouteRef.current = { route, targetUid: data?.recipientUid || data?.toUid };
    }).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const data = res?.notification?.request?.content?.data as any;
      const route = resolvePushDestination(data);
      if (!route) return;
      const targetUid = data?.recipientUid || data?.toUid;
      if (targetUid && auth.currentUser?.uid && targetUid !== auth.currentUser.uid) {
        Alert.alert('Different Account', 'This notification belongs to another account. Switch accounts to view it.');
        return;
      }
      if (auth.currentUser) router.push(route as any);
      else pendingRouteRef.current = { route, targetUid };
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!loading && user && pendingRouteRef.current) {
      const pending = pendingRouteRef.current;
      pendingRouteRef.current = null;
      if (pending.targetUid && pending.targetUid !== user.uid) {
        Alert.alert('Different Account', 'This notification belongs to another account. Switch accounts to view it.');
        return;
      }
      setTimeout(() => router.push(pending.route as any), 250);
    }
  }, [loading, user]);

  useEffect(() => {
    if (!user) { setAvatar(''); setIncomingCall(null); return; }
    const uUser = onSnapshot(doc(db, 'users', user.uid), (s) => {
      if (!s.exists()) return;
      const d = s.data();
      setAvatar(d.avatar || '');
      const isGoogle = user.providerData?.some((p) => p.providerId === 'google.com');
      upsertSavedAccount({
        uid: user.uid,
        username: d.username || user.email?.split('@')[0] || 'user',
        fullName: d.fullName || user.displayName || '',
        avatar: d.avatar || d.photoUrl || user.photoURL || '',
        email: d.email || user.email || '',
        provider: isGoogle ? 'google' : 'password',
        lastUsedAt: Date.now(),
      }).then(setSavedAccounts);
      if (d.status === 'suspended') {
        Alert.alert('Account Suspended', 'Your account is suspended. Submit an appeal?', [
          { text: 'Log Out', style: 'cancel', onPress: () => signOut(auth) },
          {
            text: 'Submit Appeal',
            onPress: async () => {
              await addDoc(collection(db, 'appeals'), {
                uid: user.uid, email: user.email || '', message: 'Requesting account review.', status: 'pending', createdAt: serverTimestamp(),
              }).catch(() => {});
              await signOut(auth);
              Alert.alert('Appeal Sent', 'An admin will review your account.');
            },
          },
        ]);
      } else if (d.status === 'deactivated') {
        updateDoc(doc(db, 'users', user.uid), { status: 'active' }).catch(() => {});
      }
    });
    const uCalls = onSnapshot(
      query(collection(db, 'dm_calls'), where('recipientUid', '==', user.uid), where('status', '==', 'ringing'), limit(1)),
      (snap) => {
        const docSnap = snap.docs[0];
        if (!docSnap) return;
        const d = docSnap.data();
        if (!d.expiresAtMs || d.expiresAtMs > Date.now()) setIncomingCall(d);
      },
      () => {}
    );
    return () => { uUser(); uCalls(); };
  }, [user]);

  if (loading) return <View style={[styles.center, { backgroundColor: c.background }]}><ActivityIndicator size="large" color={BRAND} /></View>;
  if (!user) {
    return (
      <AuthScreen
        onGoogle={() => promptAsync()}
        googleDisabled={!request}
        initialEmail={switchIntent?.targetEmail || ''}
        switchingToUsername={switchIntent?.targetUsername || ''}
        savedAccounts={savedAccounts}
        onSelectSavedAccount={(acc) => setSwitchIntent({
          mode: 'switch', targetUid: acc.uid, targetEmail: acc.email, targetUsername: acc.username, provider: acc.provider,
        })}
      />
    );
  }

  return (
    <Animated.View style={{ flex: 1, transform: [{ translateX: swipeX }] }} {...tabSwipeResponder.panHandlers}>
      <Tabs
        key={user.uid}
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          tabBarShowLabel: false,
          animation: 'shift',
          tabBarActiveTintColor: c.text,
          tabBarInactiveTintColor: c.muted,
          tabBarStyle: {
            position: 'absolute',
            bottom: 10,
            left: 14,
            right: 14,
            height: 58,
            borderRadius: 29,
            backgroundColor: c.card,
            borderTopWidth: 0.6,
            borderWidth: 0.6,
            borderColor: c.border,
            elevation: 8,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.14,
            shadowRadius: 10,
            paddingBottom: 0,
          },
          tabBarItemStyle: {
            height: 58,
            justifyContent: 'center',
            alignItems: 'center',
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            tabBarIcon: ({ color, focused }) => (
              <MaterialCommunityIcons name={focused ? 'home-variant' : 'home-variant-outline'} size={27} color={color as string} />
            ),
          }}
        />
        <Tabs.Screen
          name="reels"
          options={{
            tabBarIcon: ({ color, focused }) => (
              <MaterialCommunityIcons name={focused ? 'play-box' : 'play-box-outline'} size={26} color={color as string} />
            ),
          }}
        />
        <Tabs.Screen
          name="messages"
          options={{
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'paper-plane' : 'paper-plane-outline'} size={24} color={color as string} />
            ),
          }}
        />
        <Tabs.Screen
          name="explore"
          options={{
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'search' : 'search-outline'} size={25} color={color as string} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            tabBarButton: (props: any) => (
              <Pressable
                {...props}
                onLongPress={() => setSwitcherOpen(true)}
                delayLongPress={320}
              />
            ),
            tabBarIcon: ({ focused }) => avatar ? (
              <Image source={{ uri: avatar }} style={[styles.tabAv, focused && { borderColor: c.text, borderWidth: 2 }]} />
            ) : (
              <Ionicons name={focused ? 'person-circle' : 'person-circle-outline'} size={27} color={focused ? c.text : c.muted} />
            ),
          }}
        />
        <Tabs.Screen name="upload" options={{ href: null }} />
        <Tabs.Screen name="user/[id]" options={{ href: null }} />
        <Tabs.Screen name="notification" options={{ href: null }} />
        <Tabs.Screen name="settings" options={{ href: null }} />
      </Tabs>
      <AccountSwitcherModal visible={switcherOpen} currentUid={user.uid} onClose={() => setSwitcherOpen(false)} />
      <PushPermissionModal visible={pushPromptOpen} uid={user.uid} onClose={() => setPushPromptOpen(false)} />
      {incomingCall && <DmCallOverlayModal visible={!!incomingCall} initialCall={incomingCall} myUid={user.uid} onClose={() => setIncomingCall(null)} />}
    </Animated.View>
  );
}

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LangProvider>
          <UploadManagerProvider>
            <AppContent />
          </UploadManagerProvider>
        </LangProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  tabAv: { width: 27, height: 27, borderRadius: 13.5 },
});

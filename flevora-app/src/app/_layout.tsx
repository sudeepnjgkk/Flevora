import { registerGlobals } from '@livekit/react-native';
try { registerGlobals(); } catch {}

import React, { useEffect, useRef, useState } from 'react';
import { Slot, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import PagerView from 'react-native-pager-view';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import {
  View, StyleSheet, Alert, AppState, BackHandler, Animated,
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
import { CustomTabBar, TabBarHiddenContext, TabFocusContext } from '../constants/CustomTabBar';
import { FlevoraAlertHost } from '../constants/FlevoraAlertHost';
import { FlevoraAnimatedSplash } from '../constants/FlevoraAnimatedSplash';
import {
  SavedAccountEntry, SwitchIntent, getPendingSwitchIntent, loadSavedAccounts,
  setPendingSwitchIntent, upsertSavedAccount,
} from '../constants/accountSwitcherSystem';

import HomeScreen from './index';
import ReelsScreen from './reels';
import MessagesScreen from './messages';
import ExploreScreen from './explore';
import ProfileScreen from './profile';

configureForegroundNotifications();
WebBrowser.maybeCompleteAuthSession();
const GOOGLE_WEB_CLIENT_ID = '506028452820-ogmgf2cshvpsd1b0639aa9m95d81t3u8.apps.googleusercontent.com';
const GOOGLE_ANDROID_CLIENT_ID = '506028452820-aklgfkfhk631nhctjg1crorgl8a31qkf.apps.googleusercontent.com';

const GOOGLE_REDIRECT_URI = AuthSession.makeRedirectUri({
  native: 'com.sudeep098.flevoraapp:/oauthredirect',
});

const SWIPE_TABS = ['/', '/reels', '/messages', '/explore', '/profile'] as const;
let hasShownAnimatedSplash = false;

function AppContent() {
  const router = useRouter();
  const pathname = usePathname();
  const { c } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [avatar, setAvatar] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [splashDone, setSplashDone] = useState(hasShownAnimatedSplash);
  const [pushPromptOpen, setPushPromptOpen] = useState(false);
  const [incomingCall, setIncomingCall] = useState<any>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountEntry[]>([]);
  const [switchIntent, setSwitchIntent] = useState<SwitchIntent | null>(null);
  const [activeTab, setActiveTab] = useState(0);
  const [tabBarHidden, setTabBarHidden] = useState(false);
  const pagerRef = useRef<PagerView>(null);
  const scrollPosition = useRef(new Animated.Value(0)).current;
  const prevUidRef = useRef<string>('');
  const pendingRouteRef = useRef<{ route: string; targetUid?: string } | null>(null);

  const routeIdx = SWIPE_TABS.indexOf(pathname as any);
  const isSubRoute = routeIdx === -1;
  const isReelsActive = !isSubRoute && activeTab === 1;

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    if (routeIdx > 0 && routeIdx !== activeTab) {
      setActiveTab(routeIdx);
      pagerRef.current?.setPage(routeIdx);
    }
  }, [routeIdx]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isSubRoute && activeTab !== 0) {
        setActiveTab(0);
        pagerRef.current?.setPage(0);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isSubRoute, activeTab]);

  const handleSelectTab = (idx: number) => {
    setActiveTab(idx);
    pagerRef.current?.setPage(idx);
  };

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    androidClientId: GOOGLE_ANDROID_CLIENT_ID,
    webClientId: GOOGLE_WEB_CLIENT_ID,
    redirectUri: GOOGLE_REDIRECT_URI,
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === 'success' && response.params.id_token) {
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
    } else if (response.type === 'error') {
      Alert.alert('Google Sign-In Error', response.error?.message || 'Google login could not be completed. Please try again.');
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
    if (!user) { setAvatar(''); setUnreadCount(0); setIncomingCall(null); return; }
    const uUser = onSnapshot(doc(db, 'users', user.uid), (s) => {
      if (!s.exists()) return;
      const d = s.data();
      setAvatar(d.avatar || '');
      const unreadObj = d.unreadChats || {};
      setUnreadCount(Object.values(unreadObj).filter(Boolean).length);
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

  return (
    <View style={[styles.root, { backgroundColor: loading ? BRAND : (isReelsActive ? '#000000' : c.background) }]}>
      {!loading && !user && (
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
      )}

      {!loading && user && (
        <TabBarHiddenContext.Provider value={setTabBarHidden}>
          <TabFocusContext.Provider value={isSubRoute ? -1 : activeTab}>
            <StatusBar style={isReelsActive ? 'light' : 'auto'} backgroundColor={isReelsActive ? '#000000' : 'transparent'} />
            <View style={[styles.root, { backgroundColor: isReelsActive ? '#000000' : c.background }]}>
              <PagerView
                key={user.uid}
                ref={pagerRef}
                style={[styles.pager, isSubRoute && styles.hidden]}
                initialPage={0}
                offscreenPageLimit={2}
                overdrag={true}
                scrollEnabled={!tabBarHidden}
                onPageScroll={(e) => {
                  const { position, offset } = e.nativeEvent;
                  scrollPosition.setValue(position + offset);
                }}
                onPageSelected={(e) => {
                  setActiveTab(e.nativeEvent.position);
                  scrollPosition.setValue(e.nativeEvent.position);
                }}
              >
                <View key="tab-0" style={styles.page}><HomeScreen /></View>
                <View key="tab-1" style={styles.page}><ReelsScreen /></View>
                <View key="tab-2" style={styles.page}><MessagesScreen /></View>
                <View key="tab-3" style={styles.page}><ExploreScreen /></View>
                <View key="tab-4" style={styles.page}><ProfileScreen /></View>
              </PagerView>

              {!isSubRoute && (
                <CustomTabBar
                  activeIndex={activeTab}
                  onSelectTab={handleSelectTab}
                  onLongPressProfile={() => setSwitcherOpen(true)}
                  avatar={avatar}
                  unreadCount={unreadCount}
                  hidden={tabBarHidden}
                  scrollPosition={scrollPosition}
                />
              )}

              {isSubRoute && (
                <View style={[StyleSheet.absoluteFill, { backgroundColor: c.background, zIndex: 100 }]}>
                  <Slot />
                </View>
              )}

              <AccountSwitcherModal visible={switcherOpen} currentUid={user.uid} onClose={() => setSwitcherOpen(false)} />
              <PushPermissionModal visible={pushPromptOpen} uid={user.uid} onClose={() => setPushPromptOpen(false)} />
              {incomingCall && <DmCallOverlayModal visible={!!incomingCall} initialCall={incomingCall} myUid={user.uid} onClose={() => setIncomingCall(null)} />}
            </View>
          </TabFocusContext.Provider>
        </TabBarHiddenContext.Provider>
      )}

      {!splashDone && (
        <FlevoraAnimatedSplash
          isReady={!loading}
          onFinish={() => {
            hasShownAnimatedSplash = true;
            setSplashDone(true);
          }}
        />
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LangProvider>
          <UploadManagerProvider>
            <AppContent />
            <FlevoraAlertHost />
          </UploadManagerProvider>
        </LangProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pager: { flex: 1 },
  page: { flex: 1 },
  hidden: { display: 'none' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});

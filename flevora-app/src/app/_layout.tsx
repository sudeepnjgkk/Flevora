import { registerGlobals } from '@livekit/react-native';
try { registerGlobals(); } catch {}

import React, { useEffect, useRef, useState } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as Notifications from 'expo-notifications';
import { View, Image, StyleSheet, ActivityIndicator, Alert, AppState } from 'react-native';
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, signOut, GoogleAuthProvider, signInWithCredential, deleteUser, User,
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
import { AccountDeletionModal } from '../constants/AccountDeletionModal';
import { clearLocalSessionId, getOrCreateSessionId, registerCurrentSession } from '../constants/securitySessionsSystem';
import { TwoFactorChallengeModal } from '../constants/SecuritySessionsModal';

configureForegroundNotifications();
WebBrowser.maybeCompleteAuthSession();
const GOOGLE_WEB_CLIENT_ID = '506028452820-ogmgf2cshvpsd1b0639aa9m95d81t3u8.apps.googleusercontent.com';
const GOOGLE_ANDROID_CLIENT_ID = '506028452820-aklgfkfhk631nhctjg1crorgl8a31qkf.apps.googleusercontent.com';

const getFriendlyError = (code: string) => {
  if (code.includes('invalid-email')) return 'Please enter a valid email address.';
  if (code.includes('user-not-found') || code.includes('invalid-credential')) return 'Invalid email or password.';
  if (code.includes('wrong-password')) return 'Incorrect password. Try again.';
  if (code.includes('email-already-in-use')) return 'This email is already registered.';
  if (code.includes('weak-password')) return 'Password must be at least 6 characters.';
  return 'Something went wrong. Please try again.';
};

function AppContent() {
  const router = useRouter();
  const { c } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [avatar, setAvatar] = useState('');
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [pushPromptOpen, setPushPromptOpen] = useState(false);
  const [incomingCall, setIncomingCall] = useState<any>(null);
  const [deletingOpen, setDeletingOpen] = useState(false);
  const [twoFaRequired, setTwoFaRequired] = useState(false);
  const prevUidRef = useRef<string>('');
  const pendingRouteRef = useRef<string | null>(null);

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
        updateDoc(doc(db, 'users', u.uid), { isOnline: true, lastSeen: serverTimestamp() }).catch(() => {});
        syncDevicePushToken(u.uid, false);
        shouldShowPushRationale().then((show) => { if (show) setPushPromptOpen(true); }).catch(() => {});
        registerCurrentSession().then((res) => {
          if (res?.twoFactorRequired) setTwoFaRequired(true);
        });
      } else {
        setTwoFaRequired(false);
      }
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (auth.currentUser) {
        updateDoc(doc(db, 'users', auth.currentUser.uid), { isOnline: state === 'active', lastSeen: serverTimestamp() }).catch(() => {});
        if (state === 'active') {
          syncDevicePushToken(auth.currentUser.uid, false);
          registerCurrentSession().then((res) => { if (res?.twoFactorRequired) setTwoFaRequired(true); });
        }
      }
    });
    const tokSub = Notifications.addPushTokenListener(() => {
      if (auth.currentUser) syncDevicePushToken(auth.currentUser.uid, false);
    });
    return () => { unsub(); sub.remove(); tokSub.remove(); };
  }, []);

  useEffect(() => {
    Notifications.getLastNotificationResponseAsync().then((res) => {
      const route = resolvePushDestination(res?.notification?.request?.content?.data as any);
      if (route) pendingRouteRef.current = route;
    }).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      const route = resolvePushDestination(res?.notification?.request?.content?.data as any);
      if (!route) return;
      if (auth.currentUser) router.push(route as any);
      else pendingRouteRef.current = route;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!loading && user && pendingRouteRef.current) {
      const route = pendingRouteRef.current;
      pendingRouteRef.current = null;
      setTimeout(() => router.push(route as any), 250);
    }
  }, [loading, user]);

  useEffect(() => {
    if (!user) { setAvatar(''); setIncomingCall(null); setDeletingOpen(false); return; }
    let unsubSess = () => {};
    getOrCreateSessionId().then((sid) => {
      unsubSess = onSnapshot(doc(db, 'users', user.uid, 'security_sessions', sid), async (ss) => {
        if (ss.exists() && ss.data()?.status === 'revoked') {
          await unregisterDevicePushToken(user.uid);
          await clearLocalSessionId();
          await signOut(auth);
          Alert.alert('Session Logged Out', 'This device was logged out from your Security settings.');
        }
      });
    });

    const uUser = onSnapshot(doc(db, 'users', user.uid), (s) => {
      if (!s.exists()) return;
      const d = s.data();
      setAvatar(d.avatar || '');
      if (d.status === 'deleting') {
        setDeletingOpen(true);
      } else if (d.status === 'suspended') {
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
    return () => { uUser(); uCalls(); unsubSess(); };
  }, [user]);

  const handleAuth = async () => {
    if (!email.trim() || !password || (!isLogin && !username.trim())) return Alert.alert('Missing Info', 'Please fill in all fields.');
    setAuthLoading(true);
    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const uname = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
        if (uname.length < 3) return Alert.alert('Invalid Username', 'Use at least 3 letters/numbers.');
        const res = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const existing = await getDocs(query(collection(db, 'users'), where('username', '==', uname)));
        if (!existing.empty) {
          await deleteUser(res.user);
          return Alert.alert('Username Taken', `@${uname} is already in use. Choose another.`);
        }
        await setDoc(doc(db, 'users', res.user.uid), {
          uid: res.user.uid, email: email.trim().toLowerCase(), username: uname,
          fullName: username.trim(), bio: '', website: '', avatar: '', role: 'user',
          status: 'active', verified: false, isPrivate: false, isOnline: true, lastSeen: serverTimestamp(),
          followers: [], following: [], savedPosts: [], blockedUsers: [], createdAt: serverTimestamp(),
        });
        sendEmailVerification(res.user).catch(() => {});
        Alert.alert('Verify Email', 'Account created! A verification link has been sent to your email.');
      }
    } catch (e: any) {
      Alert.alert('Auth Error', getFriendlyError(e.code || ''));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgot = async () => {
    if (!email.trim()) return Alert.alert('Reset Password', 'Enter your email first.');
    try {
      await sendPasswordResetEmail(auth, email.trim());
      Alert.alert('Email Sent', 'Check your inbox for the password reset link.');
    } catch (e: any) {
      Alert.alert('Error', getFriendlyError(e.code || ''));
    }
  };

  if (loading) return <View style={[styles.center, { backgroundColor: c.background }]}><ActivityIndicator size="large" color={BRAND} /></View>;
  if (!user) {
    return (
      <AuthScreen
        isLogin={isLogin} setIsLogin={setIsLogin} username={username} setUsername={setUsername}
        email={email} setEmail={setEmail} password={password} setPassword={setPassword}
        authLoading={authLoading} googleReady={!!request}
        onAuth={handleAuth} onGoogle={() => promptAsync()} onForgot={handleForgot}
      />
    );
  }

  return (
    <>
      <Tabs
        backBehavior="history"
        screenOptions={{
          headerShown: false, tabBarShowLabel: false, tabBarActiveTintColor: c.text, tabBarInactiveTintColor: c.muted,
          tabBarStyle: { backgroundColor: c.background, borderTopColor: c.border, height: 56 },
        }}
      >
        <Tabs.Screen name="index" options={{ tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'home' : 'home-outline'} size={25} color={color as string} /> }} />
        <Tabs.Screen name="reels" options={{ tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'play-circle' : 'play-circle-outline'} size={26} color={color as string} /> }} />
        <Tabs.Screen name="messages" options={{ tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'paper-plane' : 'paper-plane-outline'} size={24} color={color as string} /> }} />
        <Tabs.Screen name="explore" options={{ tabBarIcon: ({ color }) => <Ionicons name="search" size={25} color={color as string} /> }} />
        <Tabs.Screen
          name="profile"
          options={{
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
      <PushPermissionModal visible={pushPromptOpen} uid={user.uid} onClose={() => setPushPromptOpen(false)} />
      {incomingCall && <DmCallOverlayModal visible={!!incomingCall} initialCall={incomingCall} myUid={user.uid} onClose={() => setIncomingCall(null)} />}
      <AccountDeletionModal visible={deletingOpen} uid={user.uid} onClose={() => { if (!auth.currentUser) setDeletingOpen(false); }} />
      <TwoFactorChallengeModal visible={twoFaRequired} onVerified={() => setTwoFaRequired(false)} />
    </>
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
  tabAv: { width: 26, height: 26, borderRadius: 13 },
});

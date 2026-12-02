import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Lang } from './i18n';

export interface SavedAccountEntry {
  uid: string;
  username: string;
  fullName: string;
  avatar: string;
  email: string;
  provider: 'password' | 'google';
  lastUsedAt: number;
}

export interface SwitchIntent {
  mode: 'add' | 'switch';
  targetUid?: string;
  targetEmail?: string;
  targetUsername?: string;
  provider?: 'password' | 'google';
}

const SAVED_ACCOUNTS_KEY = 'flevora_saved_accounts_v1';
let pendingSwitchIntent: SwitchIntent | null = null;

export function setPendingSwitchIntent(intent: SwitchIntent | null) {
  pendingSwitchIntent = intent;
}

export function getPendingSwitchIntent(): SwitchIntent | null {
  return pendingSwitchIntent;
}

export async function loadSavedAccounts(): Promise<SavedAccountEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((a) => a && typeof a.uid === 'string' && a.uid.length > 0)
      .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  } catch {
    return [];
  }
}

export async function upsertSavedAccount(entry: SavedAccountEntry): Promise<SavedAccountEntry[]> {
  if (!entry?.uid) return loadSavedAccounts();
  const list = await loadSavedAccounts();
  const next: SavedAccountEntry[] = [
    {
      uid: entry.uid,
      username: entry.username || 'user',
      fullName: entry.fullName || '',
      avatar: entry.avatar || '',
      email: entry.email || '',
      provider: entry.provider === 'google' ? 'google' : 'password',
      lastUsedAt: entry.lastUsedAt || Date.now(),
    },
    ...list.filter((a) => a.uid !== entry.uid),
  ].slice(0, 10);
  await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next)).catch(() => {});
  return next;
}

export async function removeSavedAccount(uid: string): Promise<SavedAccountEntry[]> {
  const list = await loadSavedAccounts();
  const next = list.filter((a) => a.uid !== uid);
  await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next)).catch(() => {});
  return next;
}

const STRINGS = {
  English: {
    title: 'Accounts',
    active: 'Active',
    addAccount: 'Add account',
    signOut: 'Log out',
    removeTitle: 'Remove saved account?',
    removeMsg: 'This only removes @%u from your switcher list on this device. Your Flevora account and data will NOT be deleted.',
    removeActiveErr: 'Log out or switch to another account before removing the active account.',
    remove: 'Remove',
    cancel: 'Cancel',
    switchTitle: 'Switch to @%u?',
    switchMsg: 'For your security, Firebase requires signing in to @%u to switch sessions.',
    switchBtn: 'Continue',
    uploadBusy: 'Please wait for your active upload to finish before switching accounts.',
    reauthNote: 'Saved accounts require sign-in when switching to protect your privacy.',
    noAccounts: 'No other saved accounts yet.',
  },
  Hindi: {
    title: 'अकाउंट्स',
    active: 'सक्रिय',
    addAccount: 'अकाउंट जोड़ें',
    signOut: 'लॉग आउट',
    removeTitle: 'सेव्ड अकाउंट हटाएं?',
    removeMsg: 'यह केवल इस डिवाइस की स्विचर सूची से @%u को हटाता है। आपका Flevora अकाउंट या डेटा डिलीट नहीं होगा।',
    removeActiveErr: 'सक्रिय अकाउंट को हटाने से पहले लॉग आउट करें या दूसरे अकाउंट पर स्विच करें।',
    remove: 'हटाएं',
    cancel: 'रद्द करें',
    switchTitle: '@%u पर स्विच करें?',
    switchMsg: 'सुरक्षा के लिए, अकाउंट बदलने पर @%u में साइन इन करना होगा।',
    switchBtn: 'आगे बढ़ें',
    uploadBusy: 'कृपया अकाउंट बदलने से पहले चल रहा अपलोड पूरा होने दें।',
    reauthNote: 'आपकी सुरक्षा के लिए अकाउंट बदलते समय साइन इन आवश्यक है।',
    noAccounts: 'अभी कोई अन्य सेव्ड अकाउंट नहीं है।',
  },
  Hinglish: {
    title: 'Accounts',
    active: 'Active',
    addAccount: 'Add account',
    signOut: 'Log out',
    removeTitle: 'Saved account hatayein?',
    removeMsg: 'Isse sirf is device ki switcher list se @%u hatega. Aapka Flevora account aur data delete NAHI hoga.',
    removeActiveErr: 'Active account hatane se pehle log out ya doosre account par switch karein.',
    remove: 'Remove',
    cancel: 'Cancel',
    switchTitle: '@%u par switch karein?',
    switchMsg: 'Security ke liye, @%u mein switch karne ke liye sign in karna hoga.',
    switchBtn: 'Continue',
    uploadBusy: 'Account switch karne se pehle active upload complete hone dein.',
    reauthNote: 'Security ke liye switch karte waqt fresh sign-in zaroori hai.',
    noAccounts: 'Abhi koi aur saved account nahi hai.',
  },
};

export function switcherT(lang: Lang) {
  return STRINGS[lang] || STRINGS.English;
}

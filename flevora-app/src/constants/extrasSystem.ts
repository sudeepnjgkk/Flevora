import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../config';

const HELP_ARTICLES = [
  {
    id: 'help_account_privacy',
    cat: 'Privacy & Safety',
    title: 'How to make your Flevora account private',
    body: 'Open Profile → Settings → Privacy & Safety Hub and toggle Private Account. Only approved followers will see your posts and stories.',
  },
  {
    id: 'help_data_saver',
    cat: 'Performance',
    title: 'Using Data Saver & Wi-Fi Only Autoplay',
    body: 'Open Profile → Settings → Data Saver to reduce video preloading and load lighter image previews on mobile data.',
  },
  {
    id: 'help_2fa_security',
    cat: 'Security',
    title: 'Keeping your account secure',
    body: 'Use a strong password, review your Login Activity regularly, and never share your verification codes with anyone.',
  },
  {
    id: 'help_reels_audio',
    cat: 'Reels & Stories',
    title: 'Using Original Audio & Licensed Music',
    body: 'Tap any Reel audio pill and choose Use Audio to create with Flevora Original Audio or pick royalty-free tracks from the Audius catalog.',
  },
];

export function extrasT(lang: string) {
  const isHi = lang === 'hi';
  const isHinglish = lang === 'hinglish';
  return {
    qrTitle: isHi ? 'क्यूआर कोड' : 'QR Code',
    archiveTitle: isHi ? 'आर्काइव' : 'Archive',
    recentlyDeleted: isHi ? 'हाल ही में हटाया गया' : 'Recently Deleted',
    yourActivity: isHi ? 'आपकी गतिविधि' : 'Your Activity',
    dataSaver: isHi ? 'डेटा सेवर' : 'Data Saver',
    helpCentre: isHi ? 'सहायता केंद्र' : 'Help Centre',
    copyright: isHi ? 'कॉपीराइट रिपोर्ट' : 'Copyright Report',
    verifiedBadge: isHi ? 'वेरिफाइड बैज' : 'Verified Badge',
    monetization: isHi ? 'मॉनेटाइज़ेशन और गिफ्ट्स' : 'Monetization & Gifts',
    shopping: isHi ? 'शॉपिंग लिंक' : 'Shopping & Products',
    crossPost: isHi ? 'क्रॉस-पोस्टिंग' : 'Cross-Posting',
    addYours: isHi ? 'ऐड योर्स प्रॉम्प्ट्स' : 'Add Yours Prompts',
    copyLink: isHinglish ? 'Link Copy' : isHi ? 'लिंक कॉपी करें' : 'Copy Link',
    scanHint: isHinglish ? 'Username ya QR link paste karein' : 'Enter @username or Flevora profile link',
    noItems: isHinglish ? 'Abhi koi item nahi hai.' : isHi ? 'कोई आइटम नहीं मिला।' : 'No items found.',
    restore: isHinglish ? 'Restore' : isHi ? 'पुनर्स्थापित करें' : 'Restore',
    permDelete: isHinglish ? 'Hamesha ke liye delete karein?' : 'Delete permanently?',
  };
}

export function buildSafeQrPayload(usernameOrUid: string): string {
  const clean = String(usernameOrUid || '').trim().replace(/^@+/, '');
  return `https://flevora.app/u/${encodeURIComponent(clean || 'user')}`;
}

export function extractUsernameFromQrInput(input: string): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const match = raw.match(/flevora\.app\/u\/([^/?#\s]+)/i);
  const candidate = match ? decodeURIComponent(match[1]) : raw;
  return candidate.replace(/^@+/, '').trim().toLowerCase();
}

export async function setDataSaverPrefs(
  uid: string,
  patch: { dataSaverEnabled: boolean; wifiOnlyAutoplay: boolean; lowerQualityPreviews: boolean }
): Promise<void> {
  if (!uid) return;
  await AsyncStorage.setItem(`flevora_datasaver_${uid}`, JSON.stringify(patch)).catch(() => {});
  await AsyncStorage.setItem('flevora_datasaver_prefs', JSON.stringify(patch)).catch(() => {});
}

function parseQuery(qs: string): Record<string, string> {
  const out: Record<string, string> = {};
  const clean = String(qs || '').replace(/^\?/, '');
  if (!clean) return out;
  for (const part of clean.split('&')) {
    const [k, v = ''] = part.split('=');
    if (k) out[decodeURIComponent(k)] = decodeURIComponent(v);
  }
  return out;
}

export async function callExtrasApi(
  queryString: string,
  method: 'GET' | 'POST' = 'GET',
  body?: any
): Promise<any> {
  const uid = auth.currentUser?.uid || '';
  const params = parseQuery(queryString);
  const action = method === 'POST' ? body?.action : params.action;

  if (action === 'resolve_qr') {
    const uname = extractUsernameFromQrInput(params.username || '');
    if (!uname) throw new Error('Enter a valid username.');
    let snap = await getDocs(query(collection(db, 'users'), where('usernameLower', '==', uname), limit(1)));
    if (snap.empty) {
      snap = await getDocs(query(collection(db, 'users'), where('username', '==', uname), limit(1)));
    }
    if (snap.empty) {
      const direct = await getDoc(doc(db, 'users', uname)).catch(() => null);
      if (direct && direct.exists()) return { uid: direct.id };
      throw new Error('User not found.');
    }
    return { uid: snap.docs[0].id };
  }

  if (!uid) return {};

  if (action === 'archive') {
    if (method === 'POST') {
      const colName = body?.itemType === 'story' ? 'stories' : 'posts';
      if (body?.itemId) {
        await updateDoc(doc(db, colName, body.itemId), { archived: Boolean(body.archived) });
      }
      return { ok: true };
    }
    const [pSnap, sSnap] = await Promise.all([
      getDocs(query(collection(db, 'posts'), where('userId', '==', uid), where('archived', '==', true), limit(50))).catch(() => null),
      getDocs(query(collection(db, 'stories'), where('userId', '==', uid), where('archived', '==', true), limit(50))).catch(() => null),
    ]);
    return {
      posts: pSnap ? pSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
      stories: sSnap ? sSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
    };
  }

  if (action === 'recently_deleted') {
    if (method === 'POST') {
      const colName = body?.itemType === 'story' ? 'stories' : 'posts';
      if (body?.op === 'restore' && body?.itemId) {
        await updateDoc(doc(db, colName, body.itemId), { isDeleted: false, deletedAtMs: null }).catch(() => {});
      } else if (body?.op === 'permanent_delete' && body?.itemId) {
        await deleteDoc(doc(db, colName, body.itemId)).catch(() => {});
      }
      return { ok: true };
    }
    const pSnap = await getDocs(
      query(collection(db, 'posts'), where('userId', '==', uid), where('isDeleted', '==', true), limit(40))
    ).catch(() => null);
    const now = Date.now();
    const items = (pSnap ? pSnap.docs : []).map((d) => {
      const data: any = d.data();
      const deletedMs = Number(data.deletedAtMs || now);
      return {
        id: d.id,
        itemId: d.id,
        itemType: 'post',
        caption: data.caption || data.mediaType || 'Post',
        expiresAtMs: deletedMs + 30 * 86400000,
      };
    });
    return { items };
  }

  if (action === 'activity') {
    const days = Number(params.days || 30);
    const cutoff = days > 0 ? Date.now() - days * 86400000 : 0;
    const pSnap = await getDocs(query(collection(db, 'posts'), where('userId', '==', uid), limit(100))).catch(() => null);
    const posts = pSnap ? pSnap.docs.map((d) => d.data()) : [];
    const filteredPosts = cutoff > 0
      ? posts.filter((p: any) => {
          const ms = p?.createdAt?.toMillis ? p.createdAt.toMillis() : Number(p?.createdAtMs || 0);
          return !ms || ms >= cutoff;
        })
      : posts;
    const rawHist = await AsyncStorage.getItem(`flevora_search_history_${uid}`).catch(() => null);
    const searches: string[] = rawHist ? JSON.parse(rawHist) : [];
    return {
      summary: {
        postsCount: filteredPosts.length,
        likesCount: filteredPosts.reduce((acc: number, p: any) => acc + Number(p.likesCount || 0), 0),
        searchesCount: Array.isArray(searches) ? searches.length : 0,
      },
      searches: Array.isArray(searches) ? searches.slice(0, 15) : [],
    };
  }

  if (action === 'help') {
    if (method === 'POST') return { ok: true };
    const q = (params.q || '').trim().toLowerCase();
    const articles = q
      ? HELP_ARTICLES.filter(
          (a) =>
            a.title.toLowerCase().includes(q) ||
            a.body.toLowerCase().includes(q) ||
            a.cat.toLowerCase().includes(q)
        )
      : HELP_ARTICLES;
    return { articles };
  }

  if (action === 'monetization') {
    const uSnap = await getDoc(doc(db, 'users', uid)).catch(() => null);
    const followers = Number(uSnap?.data()?.followersCount || 0);
    const minFollowers = 1000;
    return {
      eligibility: {
        eligible: followers >= minFollowers,
        followers,
        minFollowers,
      },
      providerConfigured: false,
      giftCatalog: [
        { id: 'rose', name: 'Rose', coins: 10, enabled: false },
        { id: 'spark', name: 'Flevora Spark', coins: 50, enabled: false },
        { id: 'crown', name: 'Creator Crown', coins: 200, enabled: false },
      ],
    };
  }

  if (action === 'products') {
    if (method === 'POST' && body?.op === 'create') {
      const title = String(body?.title || '').trim();
      const priceText = String(body?.priceText || '').trim();
      const externalUrl = String(body?.externalUrl || '').trim();
      if (!title || !externalUrl.startsWith('http')) {
        throw new Error('Enter a valid product title and https:// link.');
      }
      await addDoc(collection(db, 'users', uid, 'products'), {
        title,
        priceText,
        externalUrl,
        createdAt: serverTimestamp(),
      });
      return { ok: true };
    }
    const snap = await getDocs(query(collection(db, 'users', uid, 'products'), limit(30))).catch(() => null);
    return {
      products: snap ? snap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
    };
  }

  if (action === 'crosspost') {
    if (method === 'POST' && body?.op === 'save_config') {
      await updateDoc(doc(db, 'users', uid), {
        crosspostDefault: Boolean(body?.broadcastDefault),
      }).catch(() => {});
      return { ok: true };
    }
    const uSnap = await getDoc(doc(db, 'users', uid)).catch(() => null);
    return {
      config: { broadcastDefault: Boolean(uSnap?.data()?.crosspostDefault) },
      logs: [],
    };
  }

  if (action === 'add_yours') {
    const snap = await getDocs(query(collection(db, 'stories'), limit(50))).catch(() => null);
    const map = new Map<string, { prompt: string; count: number; coverUrl?: string }>();
    (snap ? snap.docs : []).forEach((d) => {
      const st: any = d.data();
      const prompt = String(st?.addYoursPrompt || '').trim();
      if (!prompt) return;
      const cur = map.get(prompt);
      if (cur) cur.count += 1;
      else map.set(prompt, { prompt, count: 1, coverUrl: st?.mediaUrl || '' });
    });
    return { prompts: Array.from(map.values()) };
  }

  return {};
}

export async function callModerationExtras(
  _queryString: string,
  method: 'GET' | 'POST' = 'GET',
  body?: any
): Promise<any> {
  const uid = auth.currentUser?.uid || '';
  if (!uid) return { verifications: [], reports: [] };

  if (method === 'POST') {
    if (body?.action === 'requestVerification') {
      if (!String(body?.fullName || '').trim()) throw new Error('Full name is required.');
      await addDoc(collection(db, 'verification_requests'), {
        uid,
        fullName: String(body.fullName || '').trim(),
        category: String(body.category || 'Creator').trim(),
        knownAs: String(body.knownAs || '').trim(),
        evidenceUrl: String(body.evidenceUrl || '').trim(),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      return { ok: true };
    }
    if (body?.action === 'submitCopyright') {
      if (!body?.declarationAccepted) throw new Error('Please accept the declaration first.');
      if (!String(body?.targetId || '').trim() || !String(body?.description || '').trim()) {
        throw new Error('Post/Reel ID and description are required.');
      }
      await addDoc(collection(db, 'copyright_reports'), {
        uid,
        targetType: body.targetType || 'post',
        targetId: String(body.targetId || '').trim(),
        claimantName: String(body.claimantName || '').trim(),
        originalWorkUrl: String(body.originalWorkUrl || '').trim(),
        description: String(body.description || '').trim(),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      return { ok: true };
    }
    return { ok: true };
  }

  const vSnap = await getDocs(
    query(collection(db, 'verification_requests'), where('uid', '==', uid), limit(10))
  ).catch(() => null);
  return {
    verifications: vSnap ? vSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
  };
                                                          }

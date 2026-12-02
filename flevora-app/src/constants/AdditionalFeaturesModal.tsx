import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, ScrollView, TextInput, Switch,
  StyleSheet, Alert, ActivityIndicator, Share, Linking, Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../config';
import { useTheme, BRAND, BRAND_TEXT } from './theme';
import { useLang } from './i18n';
import {
  buildSafeQrPayload, callExtrasApi, callModerationExtras,
  extractUsernameFromQrInput, extrasT, setDataSaverPrefs,
} from './extrasSystem';

export type ExtraFeatureMode =
  | 'qr' | 'archive' | 'deleted' | 'activity' | 'datasaver' | 'help'
  | 'copyright' | 'verified' | 'monetization' | 'shopping' | 'crosspost' | 'addyours' | null;

function SimpleQrMatrix({ value, fg, bg }: { value: string; fg: string; bg: string }) {
  const size = 15;
  const cells = useMemo(() => {
    const grid: boolean[][] = [];
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    for (let r = 0; r < size; r++) {
      const row: boolean[] = [];
      for (let col = 0; col < size; col++) {
        const finder = (r < 4 && col < 4) || (r < 4 && col >= size - 4) || (r >= size - 4 && col < 4);
        if (finder) row.push(r === 0 || col === 0 || r === 3 || col === 3 || r === size - 1 || col === size - 1 || (r === 1 && col === 1));
        else {
          hash = Math.imul(hash ^ (r * 31 + col * 17), 16777619);
          row.push((hash & 1) === 1);
        }
      }
      grid.push(row);
    }
    return grid;
  }, [value]);

  return (
    <View style={{ padding: 12, backgroundColor: bg, borderRadius: 16, alignSelf: 'center' }}>
      {cells.map((row, rIdx) => (
        <View key={rIdx} style={{ flexDirection: 'row' }}>
          {row.map((on, cIdx) => (
            <View key={cIdx} style={{ width: 10, height: 10, backgroundColor: on ? fg : bg }} />
          ))}
        </View>
      ))}
    </View>
  );
}

export function AdditionalFeaturesModal({
  mode, uid, user, onClose,
}: {
  mode: ExtraFeatureMode;
  uid: string;
  user: any;
  onClose: () => void;
}) {
  const router = useRouter();
  const { c } = useTheme();
  const { lang } = useLang();
  const L = extrasT(lang);

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [qText, setQText] = useState('');
  const [days, setDays] = useState(30);

  // Form states
  const [qrInput, setQrInput] = useState('');
  const [dsEnabled, setDsEnabled] = useState(Boolean(user?.dataSaverEnabled));
  const [wifiAuto, setWifiAuto] = useState(Boolean(user?.wifiOnlyAutoplay));
  const [lowPreview, setLowPreview] = useState(Boolean(user?.lowerQualityPreviews));

  const [vName, setVName] = useState(user?.fullName || '');
  const [vCat, setVCat] = useState(user?.category || 'Creator');
  const [vKnown, setVKnown] = useState(user?.username || '');
  const [vUrl, setVUrl] = useState('');

  const [cTarget, setCTarget] = useState('');
  const [cClaimant, setCClaimant] = useState(user?.fullName || '');
  const [cWorkUrl, setCWorkUrl] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cDecl, setCDecl] = useState(false);

  const [pTitle, setPTitle] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pUrl, setPUrl] = useState('');

  const loadModeData = async () => {
    if (!mode || !uid) return;
    if (['qr', 'datasaver'].includes(mode)) return;
    setLoading(true);
    try {
      if (mode === 'archive') setData(await callExtrasApi('?action=archive'));
      else if (mode === 'deleted') setData(await callExtrasApi('?action=recently_deleted'));
      else if (mode === 'activity') setData(await callExtrasApi(`?action=activity&days=${days}`));
      else if (mode === 'help') setData(await callExtrasApi(`?action=help&q=${encodeURIComponent(qText)}`));
      else if (mode === 'monetization') setData(await callExtrasApi('?action=monetization'));
      else if (mode === 'shopping') setData(await callExtrasApi('?action=products'));
      else if (mode === 'crosspost') setData(await callExtrasApi('?action=crosspost'));
      else if (mode === 'addyours') setData(await callExtrasApi('?action=add_yours'));
      else if (mode === 'verified' || mode === 'copyright') setData(await callModerationExtras('?view=myExtrasReports'));
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not load data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setData(null);
    setDsEnabled(Boolean(user?.dataSaverEnabled));
    setWifiAuto(Boolean(user?.wifiOnlyAutoplay));
    setLowPreview(Boolean(user?.lowerQualityPreviews));
    loadModeData();
  }, [mode, days]);

  if (!mode) return null;

  const titles: Record<Exclude<ExtraFeatureMode, null>, string> = {
    qr: L.qrTitle, archive: L.archiveTitle, deleted: L.recentlyDeleted, activity: L.yourActivity,
    datasaver: L.dataSaver, help: L.helpCentre, copyright: L.copyright, verified: L.verifiedBadge,
    monetization: L.monetization, shopping: L.shopping, crosspost: L.crossPost, addyours: L.addYours,
  };
    const saveDataSaver = async (patch: { dataSaverEnabled: boolean; wifiOnlyAutoplay: boolean; lowerQualityPreviews: boolean }) => {
    await setDataSaverPrefs(uid, patch);
    await updateDoc(doc(db, 'users', uid), patch).catch(() => {});
  };

  return (
    <Modal visible={!!mode} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>{titles[mode]}</Text>
          <View style={{ width: 24 }} />
        </View>

        {loading ? <ActivityIndicator size="large" color={BRAND} style={{ marginTop: 40 }} /> : (
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }}>
            {mode === 'qr' && (() => {
              const qrLink = buildSafeQrPayload(user?.username || uid);
              return (
                <>
                  <SimpleQrMatrix value={qrLink} fg="#111827" bg="#FFFFFF" />
                  <Text style={{ color: c.text, fontWeight: '800', fontSize: 16, textAlign: 'center' }}>@{user?.username || 'user'}</Text>
                  <Text style={{ color: c.muted, fontSize: 12, textAlign: 'center' }}>{qrLink}</Text>
                  <TouchableOpacity onPress={() => Share.share({ message: `Follow me on Flevora: ${qrLink}` })} style={[s.btn, { backgroundColor: BRAND }]}>
                    <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>{L.copyLink} / Share</Text>
                  </TouchableOpacity>
                  <Text style={{ color: c.muted, fontSize: 12, marginTop: 10 }}>{L.scanHint}:</Text>
                  <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="@username or https://flevora.app/u/..." placeholderTextColor={c.muted} value={qrInput} onChangeText={setQrInput} autoCapitalize="none" />
                  <TouchableOpacity onPress={async () => {
                    const uname = extractUsernameFromQrInput(qrInput);
                    if (!uname) return;
                    try {
                      const res = await callExtrasApi(`?action=resolve_qr&username=${encodeURIComponent(uname)}`);
                      onClose();
                      router.navigate(`/user/${res.uid}` as any);
                    } catch (e: any) { Alert.alert('Unavailable', e?.message || 'Profile not found.'); }
                  }} style={[s.btn, { backgroundColor: c.input }]}>
                    <Text style={{ color: c.text, fontWeight: '700' }}>Open Profile</Text>
                  </TouchableOpacity>
                </>
              );
            })()}

            {mode === 'archive' && (
              <>
                <Text style={{ color: c.muted, fontSize: 12 }}>Archived Posts & Reels ({data?.posts?.length || 0})</Text>
                {(data?.posts || []).length === 0 ? <Text style={{ color: c.muted }}>{L.noItems}</Text> : (data?.posts || []).map((p: any) => (
                  <View key={p.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={{ color: c.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>{p.caption || p.mediaType || 'Post'}</Text>
                    <TouchableOpacity onPress={async () => { await callExtrasApi('', 'POST', { action: 'archive', itemType: 'post', itemId: p.id, archived: false }); loadModeData(); }} style={[s.smBtn, { backgroundColor: BRAND }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>{L.restore}</Text>
                    </TouchableOpacity>
                  </View>
                ))}
                <Text style={{ color: c.muted, fontSize: 12, marginTop: 8 }}>Archived Stories ({data?.stories?.length || 0})</Text>
                {(data?.stories || []).map((st: any) => (
                  <View key={st.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={{ color: c.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>{st.textStory || st.mediaType || 'Story'}</Text>
                    <TouchableOpacity onPress={async () => { await callExtrasApi('', 'POST', { action: 'archive', itemType: 'story', itemId: st.id, archived: false }); loadModeData(); }} style={[s.smBtn, { backgroundColor: BRAND }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 12 }}>{L.restore}</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </>
            )}

            {mode === 'deleted' && (
              (data?.items || []).length === 0 ? <Text style={{ color: c.muted, textAlign: 'center', marginTop: 30 }}>{L.noItems}</Text> : (data?.items || []).map((it: any) => {
                const daysLeft = Math.max(1, Math.ceil((it.expiresAtMs - Date.now()) / 86400000));
                return (
                  <View key={it.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.text, fontWeight: '700' }} numberOfLines={1}>{it.caption || it.itemType}</Text>
                      <Text style={{ color: c.muted, fontSize: 11 }}>{daysLeft} days left</Text>
                    </View>
                    <TouchableOpacity onPress={async () => { await callExtrasApi('', 'POST', { action: 'recently_deleted', op: 'restore', itemType: it.itemType, itemId: it.itemId }); loadModeData(); }} style={[s.smBtn, { backgroundColor: BRAND }]}>
                      <Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 11 }}>{L.restore}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => Alert.alert(L.permDelete, 'Cannot be undone.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: async () => { await callExtrasApi('', 'POST', { action: 'recently_deleted', op: 'permanent_delete', itemType: it.itemType, itemId: it.itemId }); loadModeData(); } },
                    ])} style={[s.smBtn, { backgroundColor: '#EF4444' }]}>
                      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 11 }}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                );
              })
            )}

            {mode === 'activity' && (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[7, 30, 0].map((d) => (
                    <TouchableOpacity key={d} onPress={() => setDays(d)} style={[s.smBtn, { flex: 1, backgroundColor: days === d ? BRAND : c.input, alignItems: 'center' }]}>
                      <Text style={{ color: days === d ? BRAND_TEXT : c.text, fontWeight: '800' }}>{d === 0 ? 'All Time' : `${d} Days`}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={[s.card, { backgroundColor: c.card, borderColor: c.border, justifyContent: 'space-around' }]}>
                  <View style={{ alignItems: 'center' }}><Text style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>{data?.summary?.postsCount || 0}</Text><Text style={{ color: c.muted, fontSize: 12 }}>Posts</Text></View>
                  <View style={{ alignItems: 'center' }}><Text style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>{data?.summary?.likesCount || 0}</Text><Text style={{ color: c.muted, fontSize: 12 }}>Likes</Text></View>
                  <View style={{ alignItems: 'center' }}><Text style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>{data?.summary?.searchesCount || 0}</Text><Text style={{ color: c.muted, fontSize: 12 }}>Searches</Text></View>
                </View>
                <Text style={{ color: c.muted, fontSize: 12 }}>Recent Searches: {(data?.searches || []).join(', ') || 'None'}</Text>
              </>
            )}

            {mode === 'datasaver' && (
              <>
                <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700' }}>Data Saver Mode</Text><Text style={{ color: c.muted, fontSize: 12 }}>Reduces preloading & background media usage.</Text></View>
                  <Switch value={dsEnabled} onValueChange={(v) => { setDsEnabled(v); saveDataSaver({ dataSaverEnabled: v, wifiOnlyAutoplay: wifiAuto, lowerQualityPreviews: lowPreview }); }} trackColor={{ true: BRAND }} />
                </View>
                <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700' }}>Autoplay Videos on Wi-Fi Only</Text><Text style={{ color: c.muted, fontSize: 12 }}>Pauses autoplay on cellular data.</Text></View>
                  <Switch value={wifiAuto} onValueChange={(v) => { setWifiAuto(v); saveDataSaver({ dataSaverEnabled: dsEnabled, wifiOnlyAutoplay: v, lowerQualityPreviews: lowPreview }); }} trackColor={{ true: BRAND }} />
                </View>
                <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700' }}>Lower-Quality Previews</Text><Text style={{ color: c.muted, fontSize: 12 }}>Loads lighter thumbnails in grids.</Text></View>
                  <Switch value={lowPreview} onValueChange={(v) => { setLowPreview(v); saveDataSaver({ dataSaverEnabled: dsEnabled, wifiOnlyAutoplay: wifiAuto, lowerQualityPreviews: v }); }} trackColor={{ true: BRAND }} />
                </View>
              </>
            )}

            {mode === 'help' && (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput style={[s.inp, { flex: 1, backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Search help articles..." placeholderTextColor={c.muted} value={qText} onChangeText={setQText} onSubmitEditing={loadModeData} />
                  <TouchableOpacity onPress={loadModeData} style={[s.smBtn, { backgroundColor: BRAND, justifyContent: 'center' }]}><Ionicons name="search" size={18} color={BRAND_TEXT} /></TouchableOpacity>
                </View>
                {(data?.articles || []).map((a: any) => (
                  <View key={a.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border, flexDirection: 'column', alignItems: 'flex-start' }]}>
                    <Text style={{ color: BRAND, fontSize: 11, fontWeight: '800' }}>{a.cat}</Text>
                    <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>{a.title}</Text>
                    <Text style={{ color: c.muted, fontSize: 13 }}>{a.body}</Text>
                    <TouchableOpacity onPress={() => { callExtrasApi('', 'POST', { action: 'help', op: 'feedback', articleId: a.id, helpful: true }).catch(() => {}); Alert.alert('Thanks!', 'Feedback recorded.'); }}>
                      <Text style={{ color: BRAND, fontWeight: '700', fontSize: 12 }}>Helpful ✓</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </>
            )}

            {mode === 'verified' && (
              <>
                <Text style={{ color: c.text, fontWeight: '800' }}>Status: {(user?.isVerified || user?.verified) ? 'Verified ✓' : 'Not Verified'}</Text>
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Full Legal Name" placeholderTextColor={c.muted} value={vName} onChangeText={setVName} />
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Category (Creator, Music, Sports...)" placeholderTextColor={c.muted} value={vCat} onChangeText={setVCat} />
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Known As" placeholderTextColor={c.muted} value={vKnown} onChangeText={setVKnown} />
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Public Link / Evidence URL (optional)" placeholderTextColor={c.muted} value={vUrl} onChangeText={setVUrl} />
                <TouchableOpacity onPress={async () => {
                  try { await callModerationExtras('', 'POST', { action: 'requestVerification', fullName: vName, category: vCat, knownAs: vKnown, evidenceUrl: vUrl }); Alert.alert('Submitted', 'Admin review pending.'); loadModeData(); }
                  catch (e: any) { Alert.alert('Error', e?.message); }
                }} style={[s.btn, { backgroundColor: BRAND }]}>
                  <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Submit Request</Text>
                </TouchableOpacity>
                {(data?.verifications || []).map((v: any) => <Text key={v.id} style={{ color: c.muted, fontSize: 12 }}>• {v.knownAs} ({v.status})</Text>)}
              </>
            )}

            {mode === 'copyright' && (
              <>
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Post / Reel ID" placeholderTextColor={c.muted} value={cTarget} onChangeText={setCTarget} />
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Claimant Full Name" placeholderTextColor={c.muted} value={cClaimant} onChangeText={setCClaimant} />
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Original Work URL" placeholderTextColor={c.muted} value={cWorkUrl} onChangeText={setCWorkUrl} />
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text, minHeight: 80 }]} multiline placeholder="Describe copyright infringement..." placeholderTextColor={c.muted} value={cDesc} onChangeText={setCDesc} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Switch value={cDecl} onValueChange={setCDecl} trackColor={{ true: BRAND }} />
                  <Text style={{ color: c.muted, fontSize: 12, flex: 1 }}>I declare in good faith that this content is unauthorized.</Text>
                </View>
                <TouchableOpacity onPress={async () => {
                  try { await callModerationExtras('', 'POST', { action: 'submitCopyright', targetType: 'post', targetId: cTarget, claimantName: cClaimant, originalWorkUrl: cWorkUrl, description: cDesc, declarationAccepted: cDecl }); Alert.alert('Submitted', 'Copyright report queued for admin review.'); loadModeData(); }
                  catch (e: any) { Alert.alert('Error', e?.message); }
                }} style={[s.btn, { backgroundColor: BRAND }]}>
                  <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Submit Copyright Report</Text>
                </TouchableOpacity>
              </>
            )}

            {mode === 'monetization' && (
              <>
                <View style={[s.card, { backgroundColor: c.card, borderColor: c.border, flexDirection: 'column', alignItems: 'flex-start' }]}>
                  <Text style={{ color: c.text, fontWeight: '800' }}>Eligibility: {data?.eligibility?.eligible ? 'Eligible ✓' : 'Not Yet Eligible'}</Text>
                  <Text style={{ color: c.muted, fontSize: 12 }}>Followers: {data?.eligibility?.followers || 0} / {data?.eligibility?.minFollowers || 1000}</Text>
                  <Text style={{ color: '#F59E0B', fontSize: 12, marginTop: 4 }}>
                    {data?.providerConfigured ? 'Payment provider connected.' : 'Payment Gateway Not Configured — Real payouts/gifts require Razorpay or Stripe approval.'}
                  </Text>
                </View>
                <Text style={{ color: c.text, fontWeight: '700' }}>Gift Catalog Preview</Text>
                {(data?.giftCatalog || []).map((g: any) => (
                  <View key={g.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>{g.name}</Text>
                    <Text style={{ color: c.muted }}>{g.coins} Coins ({g.enabled ? 'Active' : 'Unavailable'})</Text>
                  </View>
                ))}
              </>
            )}

            {mode === 'shopping' && (
              <>
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Product Title" placeholderTextColor={c.muted} value={pTitle} onChangeText={setPTitle} />
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="Price (e.g. ₹499)" placeholderTextColor={c.muted} value={pPrice} onChangeText={setPPrice} />
                <TextInput style={[s.inp, { backgroundColor: c.input, borderColor: c.border, color: c.text }]} placeholder="https://shop-link.com/item" placeholderTextColor={c.muted} value={pUrl} onChangeText={setPUrl} autoCapitalize="none" />
                <TouchableOpacity onPress={async () => {
                  try { await callExtrasApi('', 'POST', { action: 'products', op: 'create', title: pTitle, priceText: pPrice, externalUrl: pUrl }); setPTitle(''); setPPrice(''); setPUrl(''); loadModeData(); }
                  catch (e: any) { Alert.alert('Error', e?.message); }
                }} style={[s.btn, { backgroundColor: BRAND }]}>
                  <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Add Product</Text>
                </TouchableOpacity>
                {(data?.products || []).map((pr: any) => (
                  <View key={pr.id} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                    <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700' }}>{pr.title}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{pr.priceText}</Text></View>
                    <TouchableOpacity onPress={() => Linking.openURL(pr.externalUrl)} style={[s.smBtn, { backgroundColor: BRAND }]}><Text style={{ color: BRAND_TEXT, fontWeight: '800', fontSize: 11 }}>Visit</Text></TouchableOpacity>
                  </View>
                ))}
              </>
            )}

            {mode === 'crosspost' && (
              <>
                <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>Default Cross-post Consent</Text>
                  <Switch value={Boolean(data?.config?.broadcastDefault)} onValueChange={async (v) => { await callExtrasApi('', 'POST', { action: 'crosspost', op: 'save_config', broadcastDefault: v }); loadModeData(); }} trackColor={{ true: BRAND }} />
                </View>
                <Text style={{ color: c.muted, fontSize: 12 }}>Only authorized device Share Sheet & Flevora Channels are supported (no third-party auto-posting without official API).</Text>
                {(data?.logs || []).map((lg: any) => <Text key={lg.id} style={{ color: c.muted, fontSize: 12 }}>• {lg.postId} → {lg.destination} ({lg.status})</Text>)}
              </>
            )}

            {mode === 'addyours' && (
              (data?.prompts || []).length === 0 ? <Text style={{ color: c.muted, textAlign: 'center', marginTop: 30 }}>{L.noItems}</Text> : (data?.prompts || []).map((pr: any) => (
                <View key={pr.prompt} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
                  {!!pr.coverUrl && <Image source={{ uri: pr.coverUrl }} style={{ width: 42, height: 42, borderRadius: 8 }} />}
                  <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700' }}>{pr.prompt}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{pr.count} responses</Text></View>
                </View>
              ))
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 1 },
  title: { fontSize: 16, fontWeight: '800' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1 },
  inp: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  btn: { paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  smBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
});

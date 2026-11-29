import React, { useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, FlatList, ActivityIndicator, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, BRAND, BRAND_TEXT } from './theme';

const POPULAR_INDIA = [
  'Mumbai, Maharashtra', 'New Delhi, India', 'Bengaluru, Karnataka',
  'Lucknow, Uttar Pradesh', 'Jaipur, Rajasthan', 'Hyderabad, Telangana',
  'Pune, Maharashtra', 'Kolkata, West Bengal',
];

export function LocationPickerModal({
  visible, selected, onSelect, onClose,
}: {
  visible: boolean;
  selected: string;
  onSelect: (loc: string) => void;
  onClose: () => void;
}) {
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ id: string; name: string; sub: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const searchPlaces = async () => {
    const term = q.trim();
    if (!term) return;
    setLoading(true);
    setErr('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=8&q=${encodeURIComponent(term)}`,
        { headers: { 'User-Agent': 'FlevoraApp/1.0' } }
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length) {
        setResults(
          data.map((d: any, i: number) => {
            const parts = String(d.display_name || '').split(',').map((x) => x.trim());
            return {
              id: String(d.place_id || i),
              name: parts.slice(0, 2).join(', '),
              sub: parts.slice(2, 4).join(', '),
            };
          })
        );
      } else {
        setResults([]);
        setErr('No places found. You can use your typed location below.');
      }
    } catch {
      setResults([]);
      setErr('Location search unavailable offline. Use manual entry below.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[s.wrap, { backgroundColor: c.background }]}>
        <View style={[s.hdr, { borderBottomColor: c.border }]}>
          <TouchableOpacity onPress={onClose}><Ionicons name="close" size={24} color={c.text} /></TouchableOpacity>
          <Text style={[s.title, { color: c.text }]}>Add Location</Text>
          {!!selected ? (
            <TouchableOpacity onPress={() => { onSelect(''); onClose(); }}>
              <Text style={{ color: '#EF4444', fontWeight: '700' }}>Remove</Text>
            </TouchableOpacity>
          ) : <View style={{ width: 48 }} />}
        </View>

        <View style={{ padding: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={q}
              onChangeText={setQ}
              onSubmitEditing={searchPlaces}
              placeholder="Search city, landmark, or place..."
              placeholderTextColor={c.muted}
              style={[s.inp, { flex: 1, backgroundColor: c.input, borderColor: c.border, color: c.text }]}
            />
            <TouchableOpacity onPress={searchPlaces} style={[s.btn, { backgroundColor: BRAND }]}>
              <Text style={{ color: BRAND_TEXT, fontWeight: '800' }}>Search</Text>
            </TouchableOpacity>
          </View>
          <Text style={{ color: c.muted, fontSize: 11 }}>
            Location is optional. Only the place name is saved — exact GPS coordinates are never stored.
          </Text>
          {!!q.trim() && (
            <TouchableOpacity onPress={() => { onSelect(q.trim()); onClose(); }} style={[s.row, { borderColor: c.border, backgroundColor: c.input }]}>
              <Ionicons name="add-circle-outline" size={20} color={BRAND} />
              <Text style={{ color: c.text, fontWeight: '700', flex: 1 }}>Use "{q.trim()}"</Text>
            </TouchableOpacity>
          )}
        </View>

        {loading ? <ActivityIndicator color={BRAND} style={{ marginTop: 20 }} /> : (
          <FlatList
            data={results.length ? results : POPULAR_INDIA.map((p, i) => ({ id: `pop_${i}`, name: p, sub: 'Popular' }))}
            keyExtractor={(i) => i.id}
            ListHeaderComponent={!!err ? <Text style={{ color: c.muted, paddingHorizontal: 14, marginBottom: 8 }}>{err}</Text> : null}
            renderItem={({ item }) => (
              <TouchableOpacity onPress={() => { onSelect(item.name); onClose(); }} style={[s.placeRow, { borderBottomColor: c.border }]}>
                <Ionicons name="location-outline" size={20} color={BRAND} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{item.name}</Text>
                  {!!item.sub && <Text style={{ color: c.muted, fontSize: 12 }}>{item.sub}</Text>}
                </View>
              </TouchableOpacity>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingTop: 46 },
  hdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 12, borderBottomWidth: 0.5 },
  title: { fontSize: 17, fontWeight: '800' },
  inp: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  btn: { paddingHorizontal: 14, justifyContent: 'center', borderRadius: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: 0.5 },
});

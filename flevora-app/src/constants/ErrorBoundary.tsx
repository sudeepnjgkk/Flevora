import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';

const BRAND = '#D9FF36';

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMsg: string }
> {
  state = { hasError: false, errorMsg: '' };

  static getDerivedStateFromError(error: any) {
    return {
      hasError: true,
      errorMsg: error?.message ? String(error.message) : String(error || 'Unknown error'),
    };
  }

  componentDidCatch(error: any) {
    this.setState({
      hasError: true,
      errorMsg: error?.message ? String(error.message) : String(error || 'Unknown error'),
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.box}>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.sub}>Please reload to continue using Flevora.</Text>
          {!!this.state.errorMsg && (
            <ScrollView style={styles.errBox} contentContainerStyle={{ padding: 10 }}>
              <Text style={styles.errTxt}>{this.state.errorMsg}</Text>
            </ScrollView>
          )}
          <TouchableOpacity style={styles.btn} onPress={() => this.setState({ hasError: false, errorMsg: '' })}>
            <Text style={styles.btnTxt}>Reload App</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  box: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#FFFFFF' },
  title: { fontSize: 20, fontWeight: '800', color: '#111827', marginBottom: 8 },
  sub: { fontSize: 14, color: '#6B7280', textAlign: 'center', marginBottom: 14 },
  errBox: { maxHeight: 120, width: '100%', backgroundColor: '#FEF2F2', borderRadius: 10, borderWidth: 1, borderColor: '#FECACA', marginBottom: 16 },
  errTxt: { fontSize: 12, color: '#B91C1C', textAlign: 'center' },
  btn: { backgroundColor: BRAND, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 },
  btnTxt: { color: '#111827', fontWeight: '700' },
});

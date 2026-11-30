import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';

const BRAND = '#D9FF36';

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMsg: string; stack: string }
> {
  state = { hasError: false, errorMsg: '', stack: '' };

  static getDerivedStateFromError(error: any) {
    return {
      hasError: true,
      errorMsg: error?.message ? String(error.message) : String(error || 'Unknown error'),
      stack: error?.stack ? String(error.stack).slice(0, 700) : '',
    };
  }

  componentDidCatch(error: any, info: any) {
    const jsStack = error?.stack ? `JS:\n${String(error.stack).slice(0, 450)}` : '';
    const compStack = info?.componentStack ? `\nUI:\n${String(info.componentStack).trim().slice(0, 350)}` : '';
    this.setState({
      hasError: true,
      errorMsg: error?.message ? String(error.message) : String(error || 'Unknown error'),
      stack: `${jsStack}${compStack}`,
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.box}>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.sub}>Please reload to continue using Flevora.</Text>
          {(!!this.state.errorMsg || !!this.state.stack) && (
            <ScrollView style={styles.errBox} contentContainerStyle={{ padding: 10 }}>
              <Text style={styles.errTxt}>{this.state.errorMsg}</Text>
              {!!this.state.stack && <Text style={styles.stackTxt}>{this.state.stack}</Text>}
            </ScrollView>
          )}
          <TouchableOpacity style={styles.btn} onPress={() => this.setState({ hasError: false, errorMsg: '', stack: '' })}>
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
  errBox: { maxHeight: 260, width: '100%', backgroundColor: '#FEF2F2', borderRadius: 10, borderWidth: 1, borderColor: '#FECACA', marginBottom: 16 },
  errTxt: { fontSize: 13, fontWeight: '700', color: '#B91C1C', textAlign: 'center', marginBottom: 6 },
  stackTxt: { fontSize: 10, color: '#7F1D1D', textAlign: 'left' },
  btn: { backgroundColor: BRAND, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 },
  btnTxt: { color: '#111827', fontWeight: '700' },
});

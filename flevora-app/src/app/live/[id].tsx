import React from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LiveViewerModal } from '../../constants/LiveViewerModal';

export default function LiveDeepLinkScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <LiveViewerModal
        visible={Boolean(id)}
        liveId={id || ''}
        onClose={() => router.back()}
      />
    </View>
  );
}

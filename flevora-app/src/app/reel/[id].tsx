import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import ReelsScreen from '../reels';

export default function ReelViewerScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <ReelsScreen standaloneId={typeof id === 'string' ? id : undefined} />;
}

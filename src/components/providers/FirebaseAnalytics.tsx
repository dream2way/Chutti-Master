'use client';

import { useEffect } from 'react';
import { getFirebaseAnalytics, getFirebaseApp } from '@/lib/firebase/client';

export function FirebaseAnalytics() {
  useEffect(() => {
    const app = getFirebaseApp();
    if (!app) return;
    void getFirebaseAnalytics();
  }, []);

  return null;
}

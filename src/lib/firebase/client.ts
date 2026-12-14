import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import { getPublicEnv } from '@/config/env';

let analyticsPromise: Promise<Analytics | null> | null = null;

export function getFirebaseConfig(): FirebaseOptions | null {
  const { firebase } = getPublicEnv();
  if (!firebase.apiKey || !firebase.projectId || !firebase.appId) {
    return null;
  }

  return {
    apiKey: firebase.apiKey,
    authDomain: firebase.authDomain || undefined,
    projectId: firebase.projectId,
    storageBucket: firebase.storageBucket || undefined,
    messagingSenderId: firebase.messagingSenderId || undefined,
    appId: firebase.appId,
    measurementId: firebase.measurementId || undefined,
  };
}

export function getFirebaseApp(): FirebaseApp | null {
  const config = getFirebaseConfig();
  if (!config) {
    return null;
  }

  return getApps().length > 0 ? getApp() : initializeApp(config);
}

export async function getFirebaseAnalytics(): Promise<Analytics | null> {
  if (typeof window === 'undefined') {
    return null;
  }

  const config = getFirebaseConfig();
  const app = getFirebaseApp();
  if (!app || !config?.measurementId) {
    return null;
  }

  if (!analyticsPromise) {
    analyticsPromise = isSupported()
      .then((supported) => (supported ? getAnalytics(app) : null))
      .catch(() => null);
  }

  return analyticsPromise;
}

export function resetFirebaseAnalyticsCache(): void {
  analyticsPromise = null;
}

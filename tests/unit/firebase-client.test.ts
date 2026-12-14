import { deleteApp, getApps } from 'firebase/app';
import { afterEach, describe, expect, it } from 'vitest';
import { isFirebaseConfigured } from '@/config/env';
import {
  getFirebaseAnalytics,
  getFirebaseApp,
  getFirebaseConfig,
  resetFirebaseAnalyticsCache,
} from '@/lib/firebase/client';

const ORIGINAL_ENV = {
  NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

function restoreFirebaseEnv() {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

describe('Firebase client initialization', () => {
  afterEach(async () => {
    restoreFirebaseEnv();
    resetFirebaseAnalyticsCache();
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  it('returns null when Firebase environment variables are missing', () => {
    delete process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    delete process.env.NEXT_PUBLIC_FIREBASE_APP_ID;

    expect(isFirebaseConfigured()).toBe(false);
    expect(getFirebaseConfig()).toBeNull();
    expect(getFirebaseApp()).toBeNull();
  });

  it('initializes and reuses a singleton FirebaseApp when configured', async () => {
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY = 'test-api-key';
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = 'chutti-master.firebaseapp.com';
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'chutti-master';
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET = 'chutti-master.firebasestorage.app';
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID = '787097319886';
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID = '1:787097319886:web:0e99d20bcef43c72d8139f';
    process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID = 'G-EPDYV9MSK6';

    expect(isFirebaseConfigured()).toBe(true);
    const first = getFirebaseApp();
    const second = getFirebaseApp();

    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(first?.options.projectId).toBe('chutti-master');
    expect(getApps()).toHaveLength(1);

    // In Node/SSR environment, analytics safely resolves to null
    expect(await getFirebaseAnalytics()).toBeNull();
  });
});

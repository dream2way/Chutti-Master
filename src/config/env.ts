import { z } from 'zod';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().or(z.literal('')).default(''),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().default(''),
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().default(''),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: z.string().default(''),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().default(''),
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: z.string().default(''),
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: z.string().default(''),
  NEXT_PUBLIC_FIREBASE_APP_ID: z.string().default(''),
  NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: z.string().default(''),
});

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().default(''),
  DATABASE_URL: z.string().default(''),
  OPENAI_API_KEY: z.string().default(''),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
  GOOGLE_TTS_API_KEY: z.string().default(''),
  AUTH_SESSION_SECRET: z.string().default(''),
});

export interface FirebasePublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId: string;
}

export interface PublicEnv {
  appUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  firebase: FirebasePublicConfig;
}

export interface ServerEnv extends PublicEnv {
  supabaseServiceRoleKey: string;
  databaseUrl: string;
  openAiApiKey: string;
  geminiApiKey: string;
  geminiModel: string;
  googleTtsApiKey: string;
  authSessionSecret: string;
  nodeEnv: string;
}

export function getPublicEnv(): PublicEnv {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      '',
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
    NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || '',
  });

  if (!parsed.success) {
    return {
      appUrl: 'http://localhost:3000',
      supabaseUrl: '',
      supabaseAnonKey: '',
      firebase: {
        apiKey: '',
        authDomain: '',
        projectId: '',
        storageBucket: '',
        messagingSenderId: '',
        appId: '',
        measurementId: '',
      },
    };
  }

  return {
    appUrl: parsed.data.NEXT_PUBLIC_APP_URL,
    supabaseUrl: parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: parsed.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    firebase: {
      apiKey: parsed.data.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: parsed.data.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: parsed.data.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: parsed.data.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: parsed.data.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: parsed.data.NEXT_PUBLIC_FIREBASE_APP_ID,
      measurementId: parsed.data.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
    },
  };
}

/**
 * Server-only configuration loader. Throws immediately if invoked in a browser bundle.
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== 'undefined') {
    throw new Error('Security violation: getServerEnv() must never run in browser code.');
  }

  const pub = getPublicEnv();
  const parsed = serverEnvSchema.parse({
    SUPABASE_SERVICE_ROLE_KEY:
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '',
    DATABASE_URL: process.env.DATABASE_URL || '',
    OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
    GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    GOOGLE_TTS_API_KEY: process.env.GOOGLE_TTS_API_KEY || '',
    AUTH_SESSION_SECRET: process.env.AUTH_SESSION_SECRET || '',
  });

  return {
    ...pub,
    supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY,
    databaseUrl: parsed.DATABASE_URL,
    openAiApiKey: parsed.OPENAI_API_KEY,
    geminiApiKey: parsed.GEMINI_API_KEY,
    geminiModel: parsed.GEMINI_MODEL,
    googleTtsApiKey: parsed.GOOGLE_TTS_API_KEY,
    authSessionSecret: parsed.AUTH_SESSION_SECRET,
    nodeEnv: process.env.NODE_ENV || 'development',
  };
}

export function isSupabaseAuthConfigured(): boolean {
  const pub = getPublicEnv();
  return Boolean(pub.supabaseUrl && pub.supabaseAnonKey);
}

export function isSupabaseAdminConfigured(): boolean {
  const srv = getServerEnv();
  return Boolean(srv.supabaseUrl && srv.supabaseServiceRoleKey);
}

export function isOpenAiConfigured(): boolean {
  const srv = getServerEnv();
  return Boolean(srv.openAiApiKey);
}

export function isGeminiConfigured(): boolean {
  const srv = getServerEnv();
  return Boolean(srv.geminiApiKey);
}

export function isFirebaseConfigured(): boolean {
  const { firebase } = getPublicEnv();
  return Boolean(firebase.apiKey && firebase.projectId && firebase.appId);
}

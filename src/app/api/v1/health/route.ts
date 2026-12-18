import { NextResponse } from 'next/server';
import {
  getServerEnv,
  isFirebaseConfigured,
  isGeminiConfigured,
  isOpenAiConfigured,
  isSupabaseAdminConfigured,
  isSupabaseAuthConfigured,
} from '@/config/env';
import { withApiHandler } from '@/lib/security/api-response';

export const GET = withApiHandler(async (_request, { requestId }) => {
  const env = getServerEnv();
  return NextResponse.json({
    status: 'ok',
    service: 'chutti-master-ai',
    apiVersion: 'v1',
    environment: env.nodeEnv,
    requestId,
    timestamp: new Date().toISOString(),
    readiness: {
      supabaseAuth: isSupabaseAuthConfigured(),
      supabaseAdmin: isSupabaseAdminConfigured(),
      authSessionSecret: Boolean(
        process.env.AUTH_SESSION_SECRET?.trim() &&
          process.env.AUTH_SESSION_SECRET.trim().length >= 32,
      ),
      gemini: isGeminiConfigured(),
      openAi: isOpenAiConfigured(),
      googleTts: Boolean(process.env.GOOGLE_TTS_API_KEY?.trim()),
      firebase: isFirebaseConfigured(),
      paymentWebhookSecret: Boolean(process.env.PAYMENT_WEBHOOK_SECRET?.trim()),
    },
  });
});

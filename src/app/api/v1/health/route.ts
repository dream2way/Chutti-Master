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
      gemini: isGeminiConfigured(),
      openAi: isOpenAiConfigured(),
      firebase: isFirebaseConfigured(),
      paymentWebhookSecret: Boolean(process.env.PAYMENT_WEBHOOK_SECRET?.trim()),
    },
  });
});

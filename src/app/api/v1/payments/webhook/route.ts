import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { processSignedPaymentWebhook } from '@/modules/billing/billing-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const rawBody = await request.text();
  const signatureHeader = request.headers.get('x-payment-signature');
  const result = await processSignedPaymentWebhook({ rawBody, signatureHeader }, requestId);
  return jsonSuccess(result, { status: 200, requestId });
});

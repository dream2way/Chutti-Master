import { paymentOrderSchema } from '@/lib/validation/schemas';
import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { createPaymentOrder } from '@/modules/billing/billing-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const body = await parseJsonBody(request, paymentOrderSchema);
  const order = await createPaymentOrder(session, body, requestId);
  return jsonSuccess({ order }, { status: 201, requestId });
});

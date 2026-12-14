import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { subscriptionLifecycleSchema } from '@/lib/validation/schemas';
import { manageUserSubscription } from '@/modules/billing/billing-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const body = await parseJsonBody(request, subscriptionLifecycleSchema);
  const result = await manageUserSubscription(session, body, requestId);
  return jsonSuccess(result, { status: 200, requestId });
});

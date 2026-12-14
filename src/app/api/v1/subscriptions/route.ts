import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { getUserBillingSummary } from '@/modules/billing/billing-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const summary = await getUserBillingSummary(session);
  return jsonSuccess(summary, { status: 200, requestId });
});

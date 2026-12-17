import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { adminBillingRefundSchema } from '@/lib/validation/schemas';
import { refundAdminPaymentOrder } from '@/modules/admin/admin-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'admin:manage_platform');
  assertPermission(session, 'admin:read_audit_logs');
  const body = await parseJsonBody(request, adminBillingRefundSchema);
  const result = await refundAdminPaymentOrder(session, body, requestId);
  return jsonSuccess(result, { status: 200, requestId });
});

import type { NextRequest } from 'next/server';
import { adminApprovalSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  getOrCreateRequestId,
  jsonError,
  jsonSuccess,
  parseJsonBody,
} from '@/lib/security/api-response';
import { applyAdminDecision } from '@/modules/admin/admin-service';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'admin:manage_platform');
    const body = await parseJsonBody(request, adminApprovalSchema);
    const { id } = await context.params;
    const result = await applyAdminDecision(session, id, body, requestId);
    return jsonSuccess(result, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

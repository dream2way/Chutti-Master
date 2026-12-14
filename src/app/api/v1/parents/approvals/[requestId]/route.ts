import type { NextRequest } from 'next/server';
import { parentApprovalDecisionSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  getOrCreateRequestId,
  jsonError,
  jsonSuccess,
  parseJsonBody,
} from '@/lib/security/api-response';
import { reviewProfileChangeRequest } from '@/modules/users/profile-service';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ requestId: string }> },
) {
  const traceId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'parent:approve_profile_change');
    const body = await parseJsonBody(request, parentApprovalDecisionSchema);
    const { requestId: changeRequestId } = await context.params;
    const updated = await reviewProfileChangeRequest(
      session,
      changeRequestId,
      body.decision,
      traceId,
    );
    return jsonSuccess({ request: updated }, { status: 200, requestId: traceId });
  } catch (error) {
    return jsonError(error, traceId);
  }
}

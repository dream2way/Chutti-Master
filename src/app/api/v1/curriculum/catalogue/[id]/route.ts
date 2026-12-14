import type { NextRequest } from 'next/server';
import { curriculumTransitionSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  getOrCreateRequestId,
  jsonError,
  jsonSuccess,
  parseJsonBody,
} from '@/lib/security/api-response';
import { transitionCatalogueWorkflow } from '@/modules/curriculum/repository';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'curriculum:review');
    const body = await parseJsonBody(request, curriculumTransitionSchema);
    if (body.workflowStatus === 'published') {
      assertPermission(session, 'curriculum:publish');
    }
    const { id } = await context.params;
    const row = await transitionCatalogueWorkflow(id, body, session.userId, requestId);
    return jsonSuccess({ row }, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

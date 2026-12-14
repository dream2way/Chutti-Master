import type { NextRequest } from 'next/server';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  getOrCreateRequestId,
  jsonError,
  jsonSuccess,
  parseJsonBody,
} from '@/lib/security/api-response';
import { curriculumEditionSchema } from '@/lib/validation/schemas';
import { createNewTextbookEdition } from '@/modules/curriculum/repository';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'curriculum:review');
    const body = await parseJsonBody(request, curriculumEditionSchema);
    const { id } = await context.params;
    const result = await createNewTextbookEdition(id, body, session.userId, requestId);
    return jsonSuccess(result, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

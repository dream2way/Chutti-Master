import type { NextRequest } from 'next/server';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { getOrCreateRequestId, jsonError, jsonSuccess } from '@/lib/security/api-response';
import { deleteStudentConversationTurn } from '@/modules/ai-teacher/service';

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'student:use_ai_teacher');
    const { id } = await context.params;
    const result = await deleteStudentConversationTurn(session.userId, id, requestId);
    return jsonSuccess(result, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

import type { NextRequest } from 'next/server';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { getOrCreateRequestId, jsonError, jsonSuccess } from '@/lib/security/api-response';
import { approveExamPaper } from '@/modules/assessments/exam-service';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'teacher:manage_assignments');
    const { id } = await context.params;
    const exam = await approveExamPaper(session, id, requestId);
    return jsonSuccess({ exam }, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

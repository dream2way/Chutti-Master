import type { NextRequest } from 'next/server';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { getOrCreateRequestId, jsonError, jsonSuccess } from '@/lib/security/api-response';
import { startExamSubmission } from '@/modules/assessments/exam-service';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'student:take_exam');
    const { id } = await context.params;
    const started = await startExamSubmission(session, id, requestId);
    return jsonSuccess(started, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

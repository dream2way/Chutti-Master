import type { NextRequest } from 'next/server';
import { examAutosaveSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  getOrCreateRequestId,
  jsonError,
  jsonSuccess,
  parseJsonBody,
} from '@/lib/security/api-response';
import { submitExamAttempt } from '@/modules/assessments/exam-service';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'student:take_exam');
    const body = await parseJsonBody(request, examAutosaveSchema);
    const { id } = await context.params;
    const result = await submitExamAttempt(session, id, body.submissionId, body.answers, requestId);
    return jsonSuccess(result, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

import type { NextRequest } from 'next/server';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  getOrCreateRequestId,
  jsonError,
  jsonSuccess,
  parseJsonBody,
} from '@/lib/security/api-response';
import { homeworkSubmissionReviewSchema } from '@/lib/validation/schemas';
import { reviewHomeworkSubmission } from '@/modules/schools/teacher-service';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'teacher:manage_assignments');
    const { id } = await context.params;
    const body = await parseJsonBody(request, homeworkSubmissionReviewSchema);
    const assignment = await reviewHomeworkSubmission(session, id, body, requestId);
    return jsonSuccess({ assignment }, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

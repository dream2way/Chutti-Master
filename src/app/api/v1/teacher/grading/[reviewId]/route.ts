import type { NextRequest } from 'next/server';
import { teacherGradingDecisionSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import {
  getOrCreateRequestId,
  jsonError,
  jsonSuccess,
  parseJsonBody,
} from '@/lib/security/api-response';
import { approveTeacherGradingReview } from '@/modules/assessments/exam-service';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ reviewId: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'teacher:approve_ai_grading');
    const body = await parseJsonBody(request, teacherGradingDecisionSchema);
    const { reviewId } = await context.params;
    const updated = await approveTeacherGradingReview(session, reviewId, body, requestId);
    return jsonSuccess({ review: updated }, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

import { homeworkImageSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { AI_RATE_LIMIT, enforceRateLimit } from '@/lib/security/rate-limit';
import { solveHomeworkPhoto } from '@/modules/ai-teacher/multimodal';

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, AI_RATE_LIMIT);
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  const body = await parseJsonBody(request, homeworkImageSchema);
  const result = await solveHomeworkPhoto(session, body, requestId);
  return jsonSuccess(result, { status: 200, requestId });
});

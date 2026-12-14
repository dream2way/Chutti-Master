import { aiPromptSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { AI_RATE_LIMIT, enforceRateLimit } from '@/lib/security/rate-limit';
import { askAiTeacher } from '@/modules/ai-teacher/service';

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, AI_RATE_LIMIT);
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  const body = await parseJsonBody(request, aiPromptSchema);
  const reply = await askAiTeacher(session, body, requestId);
  return jsonSuccess(reply, { status: 200, requestId });
});

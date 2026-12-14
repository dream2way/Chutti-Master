import { englishPracticeSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { AI_RATE_LIMIT, enforceRateLimit } from '@/lib/security/rate-limit';
import {
  evaluateEnglishPractice,
  listEnglishPracticeHistory,
} from '@/modules/ai-teacher/multimodal';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  const history = await listEnglishPracticeHistory(session, requestId);
  return jsonSuccess(history, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, AI_RATE_LIMIT);
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:use_ai_teacher');
  const body = await parseJsonBody(request, englishPracticeSchema);
  const result = await evaluateEnglishPractice(session, body, requestId);
  return jsonSuccess(result, { status: 200, requestId });
});

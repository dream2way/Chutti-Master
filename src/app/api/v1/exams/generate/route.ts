import { examGenerateSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { generateExamPaperDraft } from '@/modules/assessments/exam-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'teacher:manage_assignments');
  const body = await parseJsonBody(request, examGenerateSchema);
  const exam = await generateExamPaperDraft(session, body, requestId);
  return jsonSuccess({ exam }, { status: 201, requestId });
});

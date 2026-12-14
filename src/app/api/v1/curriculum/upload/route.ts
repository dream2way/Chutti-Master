import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { curriculumPdfUploadSchema } from '@/lib/validation/schemas';
import { uploadAndProcessCurriculumPdf } from '@/modules/curriculum/repository';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'curriculum:review');
  const body = await parseJsonBody(request, curriculumPdfUploadSchema);

  const result = await uploadAndProcessCurriculumPdf(body, session.userId, requestId);
  return jsonSuccess(result, { status: 201, requestId });
});

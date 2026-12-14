import { schoolSyllabusSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { submitSchoolSyllabus } from '@/modules/schools/school-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'school:manage_syllabus');
  const body = await parseJsonBody(request, schoolSyllabusSchema);
  const item = await submitSchoolSyllabus(session, body, requestId);
  return jsonSuccess({ item }, { status: 201, requestId });
});

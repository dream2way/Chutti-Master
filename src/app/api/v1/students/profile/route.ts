import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { studentProfileUpdateSchema } from '@/lib/validation/schemas';
import {
  getStudentProfileForViewer,
  updateStudentDateOfBirth,
} from '@/modules/users/profile-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const requestedStudentId = request.nextUrl.searchParams.get('studentId')?.trim();
  const targetId = requestedStudentId || session.userId;

  const data = await getStudentProfileForViewer(targetId, session, requestId);
  return jsonSuccess(data, { status: 200, requestId });
});

export const PATCH = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const requestedStudentId = request.nextUrl.searchParams.get('studentId')?.trim();
  const targetId = requestedStudentId || session.userId;
  const body = await parseJsonBody(request, studentProfileUpdateSchema);

  const updated = await updateStudentDateOfBirth(targetId, body.dateOfBirth, session, requestId);
  return jsonSuccess(updated, { status: 200, requestId });
});

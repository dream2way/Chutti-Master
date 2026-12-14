import { requireRequestSession } from '@/lib/auth/session';
import {
  BadRequestError,
  ForbiddenError,
  jsonSuccess,
  parseJsonBody,
  withApiHandler,
} from '@/lib/security/api-response';
import { studentProfileUpdateSchema } from '@/lib/validation/schemas';
import {
  getStudentProfileForViewer,
  updateStudentDateOfBirth,
} from '@/modules/users/profile-service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveTargetStudentId(requested: string | undefined, sessionUserId: string, roles: string[]): string {
  if (requested) {
    if (!UUID_REGEX.test(requested)) {
      throw new BadRequestError('Invalid studentId format.');
    }
    return requested;
  }
  if (!roles.includes('student') && !roles.includes('super_admin')) {
    throw new ForbiddenError('Student role or explicit studentId is required.');
  }
  return sessionUserId;
}

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const requestedStudentId = request.nextUrl.searchParams.get('studentId')?.trim();
  const targetId = resolveTargetStudentId(requestedStudentId, session.userId, session.roles);

  const data = await getStudentProfileForViewer(targetId, session, requestId);
  return jsonSuccess(data, { status: 200, requestId });
});

export const PATCH = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const requestedStudentId = request.nextUrl.searchParams.get('studentId')?.trim();
  const targetId = resolveTargetStudentId(requestedStudentId, session.userId, session.roles);
  const body = await parseJsonBody(request, studentProfileUpdateSchema);

  const updated = await updateStudentDateOfBirth(targetId, body.dateOfBirth, session, requestId);
  return jsonSuccess(updated, { status: 200, requestId });
});

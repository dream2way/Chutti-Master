import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { teacherAssignmentCreateSchema } from '@/lib/validation/schemas';
import {
  createTeacherAssignment,
  getTeacherPortalData,
} from '@/modules/schools/teacher-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'teacher:read_assigned_classes');
  const classId = request.nextUrl.searchParams.get('classId')?.trim() || undefined;
  const data = await getTeacherPortalData(session, requestId, classId);
  return jsonSuccess(data, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'teacher:manage_assignments');
  const body = await parseJsonBody(request, teacherAssignmentCreateSchema);
  const assignment = await createTeacherAssignment(session, body, requestId);
  return jsonSuccess({ assignment }, { status: 201, requestId });
});

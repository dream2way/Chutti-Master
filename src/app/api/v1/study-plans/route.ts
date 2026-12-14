import { studyTaskSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import {
  addStudentStudyTask,
  listStudentStudyTasks,
} from '@/modules/reports/reports-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:read_own');
  const tasks = await listStudentStudyTasks(session);
  return jsonSuccess({ tasks }, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:read_own');
  const body = await parseJsonBody(request, studyTaskSchema);
  const task = await addStudentStudyTask(session, body);
  return jsonSuccess({ task }, { status: 201, requestId });
});

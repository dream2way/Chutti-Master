import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import {
  listStudentExamSubmissions,
  listStudentInProgressAttempts,
} from '@/modules/assessments/exam-service';
import { getStudentProfileForViewer } from '@/modules/users/profile-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const requestedStudentId = request.nextUrl.searchParams.get('studentId')?.trim();

  if (!requestedStudentId || requestedStudentId === session.userId) {
    assertPermission(session, 'student:take_exam');
    const [submissions, inProgressAttempts] = await Promise.all([
      listStudentExamSubmissions(session.userId),
      listStudentInProgressAttempts(session.userId),
    ]);
    return jsonSuccess({ submissions, inProgressAttempts }, { status: 200, requestId });
  }

  // Enforces verified parent-child link or super_admin access
  await getStudentProfileForViewer(requestedStudentId, session, requestId);
  const submissions = await listStudentExamSubmissions(requestedStudentId);
  return jsonSuccess({ submissions, inProgressAttempts: [] }, { status: 200, requestId });
});

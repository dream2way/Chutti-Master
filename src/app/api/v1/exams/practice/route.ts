import { studentPracticeQuizSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { generateStudentPracticeQuiz } from '@/modules/assessments/exam-service';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'student:take_exam');
  const body = await parseJsonBody(request, studentPracticeQuizSchema);
  const exam = await generateStudentPracticeQuiz(session, body, requestId);
  return jsonSuccess(
    {
      exam: {
        id: exam.id,
        examKind: exam.examKind,
        title: exam.title,
        classLevel: exam.classLevel,
        subject: exam.subject,
        durationMinutes: exam.durationMinutes,
        questionCount: exam.questions.length,
        totalMarks: exam.questions.reduce((acc, q) => acc + q.marks, 0),
      },
    },
    { status: 201, requestId },
  );
});

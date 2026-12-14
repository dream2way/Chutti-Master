import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import {
  getEligibleSubjectsForProfile,
  getStudentProfileForViewer,
} from '@/modules/users/profile-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const { profile } = await getStudentProfileForViewer(session.userId, session, requestId);
  const eligible = getEligibleSubjectsForProfile(profile);
  return jsonSuccess(
    {
      profile: {
        boardCode: profile.boardCode,
        academicYear: profile.academicYear,
        classLevel: profile.classLevel,
        medium: profile.medium,
        subjectGroup: profile.subjectGroup,
      },
      ...eligible,
    },
    { status: 200, requestId },
  );
});

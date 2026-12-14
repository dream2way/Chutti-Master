import type { NextRequest } from 'next/server';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { getOrCreateRequestId, jsonError, jsonSuccess } from '@/lib/security/api-response';
import { approveSchoolSyllabus } from '@/modules/schools/school-service';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'school:manage_syllabus');
    const { id } = await context.params;
    const item = await approveSchoolSyllabus(session, id, requestId);
    return jsonSuccess({ item }, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

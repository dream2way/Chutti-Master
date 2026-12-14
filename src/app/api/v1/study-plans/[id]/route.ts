import type { NextRequest } from 'next/server';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { getOrCreateRequestId, jsonError, jsonSuccess } from '@/lib/security/api-response';
import {
  deleteStudentStudyTask,
  toggleStudentStudyTask,
} from '@/modules/reports/reports-service';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'student:read_own');
    const { id } = await context.params;
    const task = await toggleStudentStudyTask(session, id);
    return jsonSuccess({ task }, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    assertPermission(session, 'student:read_own');
    const { id } = await context.params;
    const result = await deleteStudentStudyTask(session, id);
    return jsonSuccess(result, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

import type { NextRequest } from 'next/server';
import { requireRequestSession } from '@/lib/auth/session';
import { getOrCreateRequestId, jsonError, jsonSuccess } from '@/lib/security/api-response';
import { deleteStudentMedia } from '@/lib/storage/media';

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = getOrCreateRequestId(request);
  try {
    const session = await requireRequestSession(request);
    const { id } = await context.params;
    const result = await deleteStudentMedia(id, session.userId, requestId);
    return jsonSuccess(result, { status: 200, requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}

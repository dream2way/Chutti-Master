import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { listStudentMedia } from '@/lib/storage/media';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const items = await listStudentMedia(session.userId);
  return jsonSuccess({ items }, { status: 200, requestId });
});

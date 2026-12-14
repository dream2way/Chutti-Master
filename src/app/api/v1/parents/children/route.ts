import { z } from 'zod';
import { parentLinkStudentSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import {
  getParentChildrenDashboard,
  linkChildForParent,
  verifyLinkedParentForStudent,
} from '@/modules/users/profile-service';

const verifyParentLinkSchema = z.object({
  parentUserId: z.string().trim().min(4),
  studentUserId: z.string().trim().min(4).optional(),
});

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'parent:read_linked_children');
  const children = await getParentChildrenDashboard(session, requestId);
  return jsonSuccess({ children }, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'parent:read_linked_children');
  const body = await parseJsonBody(request, parentLinkStudentSchema);
  const result = await linkChildForParent(session, body.studentEmail, requestId);
  return jsonSuccess(result, { status: 201, requestId });
});

export const PATCH = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const body = await parseJsonBody(request, verifyParentLinkSchema);
  const result = await verifyLinkedParentForStudent(session, body, requestId);
  return jsonSuccess(result, { status: 200, requestId });
});

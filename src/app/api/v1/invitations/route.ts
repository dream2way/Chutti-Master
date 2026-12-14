import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { accountInvitationCreateSchema } from '@/lib/validation/schemas';
import {
  createAccountInvitation,
  listAccountInvitations,
} from '@/modules/authentication/service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const invitations = await listAccountInvitations(session);
  return jsonSuccess({ invitations }, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const body = await parseJsonBody(request, accountInvitationCreateSchema);
  const result = await createAccountInvitation(session, body, requestId);
  return jsonSuccess(result, { status: 201, requestId });
});

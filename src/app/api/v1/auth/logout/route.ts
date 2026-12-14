import { clearSessionCookies, getSessionFromRequest } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await getSessionFromRequest(request);
  if (session) {
    logServerEvent('info', 'auth.logout', {
      requestId,
      userId: session.userId,
    });
  }

  const response = jsonSuccess({ loggedOut: true }, { status: 200, requestId });
  clearSessionCookies(response);
  return response;
});

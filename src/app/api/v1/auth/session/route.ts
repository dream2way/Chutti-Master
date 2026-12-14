import { getSessionFromRequest } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { resolveHomeHref } from '@/modules/authentication/service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return jsonSuccess({ authenticated: false, user: null }, { status: 200, requestId });
  }

  return jsonSuccess(
    {
      authenticated: true,
      user: {
        userId: session.userId,
        email: session.email,
        fullName: session.fullName,
        roles: session.roles,
        homeHref: resolveHomeHref(session.roles),
        provider: session.provider,
        expiresAt: new Date(session.exp * 1000).toISOString(),
      },
    },
    { status: 200, requestId },
  );
});

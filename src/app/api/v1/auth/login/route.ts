import { loginSchema } from '@/lib/validation/schemas';
import {
  attachSessionCookies,
  signSessionToken,
} from '@/lib/auth/session';
import {
  jsonSuccess,
  parseJsonBody,
  withApiHandler,
} from '@/lib/security/api-response';
import { AUTH_RATE_LIMIT, enforceRateLimit } from '@/lib/security/rate-limit';
import { loginAccount } from '@/modules/authentication/service';

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, AUTH_RATE_LIMIT);
  const body = await parseJsonBody(request, loginSchema);
  const account = await loginAccount(body, requestId);

  const token = await signSessionToken({
    userId: account.userId,
    email: account.email,
    fullName: account.fullName,
    roles: account.roles,
    provider: account.provider,
  });

  const response = jsonSuccess(
    {
      user: {
        userId: account.userId,
        email: account.email,
        fullName: account.fullName,
        roles: account.roles,
        homeHref: account.homeHref,
      },
      redirectTo: account.homeHref,
    },
    { status: 200, requestId },
  );

  attachSessionCookies(response, token, account.supabaseAccessToken);
  return response;
});

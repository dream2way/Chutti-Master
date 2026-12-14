import {
  attachSessionCookies,
  signSessionToken,
} from '@/lib/auth/session';
import { jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { AUTH_RATE_LIMIT, enforceRateLimit } from '@/lib/security/rate-limit';
import { accountInvitationAcceptSchema } from '@/lib/validation/schemas';
import { acceptAccountInvitation } from '@/modules/authentication/service';

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, AUTH_RATE_LIMIT);
  const body = await parseJsonBody(request, accountInvitationAcceptSchema);
  const account = await acceptAccountInvitation(body, requestId);

  const response = jsonSuccess(
    {
      user: {
        userId: account.userId,
        email: account.email,
        fullName: account.fullName,
        roles: account.roles,
        homeHref: account.homeHref,
      },
      verificationRequired: Boolean(account.verificationRequired),
      redirectTo: account.verificationRequired ? '/login' : account.homeHref,
    },
    { status: 201, requestId },
  );

  if (!account.verificationRequired) {
    const token = await signSessionToken({
      userId: account.userId,
      email: account.email,
      fullName: account.fullName,
      roles: account.roles,
      provider: account.provider,
    });
    attachSessionCookies(response, token, account.supabaseAccessToken);
  }

  return response;
});

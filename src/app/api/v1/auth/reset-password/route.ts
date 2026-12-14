import { resetPasswordSchema } from '@/lib/validation/schemas';
import {
  jsonSuccess,
  parseJsonBody,
  withApiHandler,
} from '@/lib/security/api-response';
import { enforceRateLimit, PASSWORD_RESET_RATE_LIMIT } from '@/lib/security/rate-limit';
import { resetPasswordWithToken } from '@/modules/authentication/service';

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, PASSWORD_RESET_RATE_LIMIT);
  const body = await parseJsonBody(request, resetPasswordSchema);
  await resetPasswordWithToken(body, requestId);

  return jsonSuccess(
    { message: 'Password updated successfully. You may now sign in.' },
    { status: 200, requestId },
  );
});

import { forgotPasswordSchema } from '@/lib/validation/schemas';
import {
  jsonSuccess,
  parseJsonBody,
  withApiHandler,
} from '@/lib/security/api-response';
import { enforceRateLimit, PASSWORD_RESET_RATE_LIMIT } from '@/lib/security/rate-limit';
import { requestPasswordReset } from '@/modules/authentication/service';

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, PASSWORD_RESET_RATE_LIMIT);
  const body = await parseJsonBody(request, forgotPasswordSchema);
  await requestPasswordReset(body.email, requestId);

  return jsonSuccess(
    {
      message:
        'If an account exists for that email address, password recovery instructions have been sent.',
    },
    { status: 200, requestId },
  );
});

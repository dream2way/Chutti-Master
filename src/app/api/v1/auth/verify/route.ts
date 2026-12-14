import { verifyOtpSchema } from '@/lib/validation/schemas';
import {
  jsonSuccess,
  parseJsonBody,
  withApiHandler,
} from '@/lib/security/api-response';
import { AUTH_RATE_LIMIT, enforceRateLimit } from '@/lib/security/rate-limit';
import { verifyEmailOrOtp } from '@/modules/authentication/service';

export const POST = withApiHandler(async (request, { requestId }) => {
  enforceRateLimit(request, AUTH_RATE_LIMIT);
  const body = await parseJsonBody(request, verifyOtpSchema);
  const result = await verifyEmailOrOtp(body, requestId);

  return jsonSuccess(result, { status: 200, requestId });
});

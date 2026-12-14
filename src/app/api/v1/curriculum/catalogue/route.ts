import { classLevelSchema, curriculumDraftSchema } from '@/lib/validation/schemas';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { BadRequestError, jsonSuccess, parseJsonBody, withApiHandler } from '@/lib/security/api-response';
import { createCatalogueDraft, listCatalogueRows } from '@/modules/curriculum/repository';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'curriculum:review');

  const rawClass = request.nextUrl.searchParams.get('classLevel');
  let classFilter: ReturnType<typeof classLevelSchema.parse> | undefined;
  if (rawClass && rawClass !== 'all') {
    const parsed = classLevelSchema.safeParse(rawClass);
    if (!parsed.success) {
      throw new BadRequestError('Invalid classLevel filter.');
    }
    classFilter = parsed.data;
  }

  const rows = await listCatalogueRows(classFilter);
  return jsonSuccess({ rows }, { status: 200, requestId });
});

export const POST = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'curriculum:review');
  const body = await parseJsonBody(request, curriculumDraftSchema);
  const row = await createCatalogueDraft(body, session.userId, requestId);
  return jsonSuccess({ row }, { status: 201, requestId });
});

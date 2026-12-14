import { NextResponse } from 'next/server';
import { assertPermission, requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import {
  buildTeacherReportCsv,
  getTeacherPortalData,
} from '@/modules/schools/teacher-service';

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  assertPermission(session, 'teacher:read_assigned_classes');
  const format = request.nextUrl.searchParams.get('format');

  if (format === 'csv') {
    const csv = await buildTeacherReportCsv(session, requestId);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="teacher-student-report.csv"',
        'X-Request-Id': requestId,
      },
    });
  }

  const data = await getTeacherPortalData(session, requestId);
  return jsonSuccess(
    {
      verified: data.verified,
      reports: data.reports,
      assignedClasses: data.assignedClasses,
    },
    { status: 200, requestId },
  );
});

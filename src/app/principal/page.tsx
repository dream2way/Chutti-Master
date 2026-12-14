'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, ClipboardList, MailPlus, Plus, TrendingUp, Users } from 'lucide-react';
import type { ClassLevel } from '@/types/domain';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel, StatCard } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { Alert } from '@/components/ui/Feedback';
import { SelectField, TextField } from '@/components/ui/Input';
import { DataTable } from '@/components/ui/Table';
import { Tabs } from '@/components/ui/Tabs';

interface ClassReport {
  id: string;
  className: string;
  students: number;
  teacher: string;
  avgCompletion: string;
  status: string;
}

interface SyllabusItem {
  id: string;
  title: string;
  classLevel: string;
  subject: string;
  uploadedBy: string;
  status: 'Review Required' | 'School Approved';
}

interface SchoolMember {
  id: string;
  role: 'teacher' | 'student' | 'school_admin';
  name: string;
  email: string;
  verified: boolean;
  assignedClass?: string;
  subject?: string;
}

interface SchoolSettings {
  academicYear: string;
  allowSchoolSyllabus: boolean;
  principalAlertsEnabled: boolean;
  defaultExplanationLanguage: 'Tamil + English' | 'Tamil' | 'English';
}

interface PrincipalAlertItem {
  id: string;
  title: string;
  detail: string;
  severity: 'warning' | 'info';
}

export default function PrincipalPortalPage() {
  const [tab, setTab] = useState('reports');
  const [schoolName, setSchoolName] = useState('School Workspace');
  const [schoolVerified, setSchoolVerified] = useState(true);
  const [stats, setStats] = useState({ students: 0, teachers: 0, classes: 0, aiReports: 0 });
  const [classReports, setClassReports] = useState<ClassReport[]>([]);
  const [syllabusItems, setSyllabusItems] = useState<SyllabusItem[]>([]);
  const [members, setMembers] = useState<SchoolMember[]>([]);
  const [alerts, setAlerts] = useState<PrincipalAlertItem[]>([]);
  const [settings, setSettings] = useState<SchoolSettings>({
    academicYear: '2026-27',
    allowSchoolSyllabus: true,
    principalAlertsEnabled: true,
    defaultExplanationLanguage: 'Tamil + English',
  });
  const [aiReportsSummary, setAiReportsSummary] = useState<
    Array<{ period: string; totalTutorSessions: number; slowModeUsagePercent: number; groundedCitationRate: string }>
  >([]);

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [classLevel, setClassLevel] = useState<ClassLevel>('8');
  const [subject, setSubject] = useState('Science');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'teacher' | 'school_admin'>('teacher');
  const [lastInviteToken, setLastInviteToken] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  async function loadDashboard() {
    setLoading(true);
    try {
      const [dashRes, sessionRes] = await Promise.all([
        fetch('/api/v1/schools/dashboard', { cache: 'no-store' }),
        fetch('/api/v1/auth/session', { cache: 'no-store' }),
      ]);
      const json = (await dashRes.json()) as {
        ok: boolean;
        data?: {
          school: { name: string; verified: boolean };
          stats: { students: number; teachers: number; classes: number; aiReports: number };
          classReports: ClassReport[];
          syllabusItems: SyllabusItem[];
          members?: SchoolMember[];
          settings?: SchoolSettings;
          principalAlerts?: PrincipalAlertItem[];
        };
      };
      if (dashRes.ok && json.ok && json.data) {
        setSchoolName(json.data.school.name);
        setSchoolVerified(json.data.school.verified);
        setStats(json.data.stats);
        setClassReports(json.data.classReports);
        setSyllabusItems(json.data.syllabusItems);
        setMembers(json.data.members ?? []);
        if (json.data.settings) setSettings(json.data.settings);
        setAlerts(json.data.principalAlerts ?? []);
      } else {
        setBanner({ tone: 'danger', text: 'Unable to load school dashboard.' });
      }

      let canReadReports = false;
      if (sessionRes.ok) {
        const sessionJson = (await sessionRes.json()) as {
          ok?: boolean;
          data?: { user?: { roles?: string[] } | null };
        };
        const roles = sessionJson.data?.user?.roles ?? [];
        canReadReports = roles.includes('principal') || roles.includes('super_admin');
      }

      if (canReadReports) {
        const reportsRes = await fetch('/api/v1/schools/reports', { cache: 'no-store' });
        if (reportsRes.ok) {
          const repJson = (await reportsRes.json()) as {
            ok: boolean;
            data?: {
              aiLearningReports: Array<{
                period: string;
                totalTutorSessions: number;
                slowModeUsagePercent: number;
                groundedCitationRate: string;
              }>;
            };
          };
          if (repJson.ok && repJson.data) {
            setAiReportsSummary(repJson.data.aiLearningReports);
          }
        }
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Unable to load school dashboard.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  async function handleSubmitSyllabus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (title.trim().length < 3) return;
    setBusy(true);
    setLastInviteToken(null);
    try {
      const res = await fetch('/api/v1/schools/syllabus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), classLevel, subject }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({ tone: 'success', text: 'School syllabus queued for principal approval.' });
        setTitle('');
        setUploadOpen(false);
        await loadDashboard();
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to submit school syllabus.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while submitting school syllabus.' });
    } finally {
      setBusy(false);
    }
  }

  async function approveSyllabus(id: string) {
    setBusy(true);
    setLastInviteToken(null);
    try {
      const res = await fetch(`/api/v1/schools/syllabus/${id}/approve`, { method: 'POST' });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({ tone: 'success', text: 'School syllabus approved for own school students only.' });
        await loadDashboard();
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to approve syllabus.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while approving syllabus.' });
    } finally {
      setBusy(false);
    }
  }

  async function verifyTeacher(member: SchoolMember) {
    setBusy(true);
    setLastInviteToken(null);
    try {
      const res = await fetch('/api/v1/schools/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_teacher',
          memberName: member.name,
          memberEmail: member.email,
          className: member.assignedClass,
          subject: member.subject,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({ tone: 'success', text: `${member.name} verified for ${member.assignedClass ?? 'school'}.` });
        await loadDashboard();
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to verify teacher.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while verifying teacher.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleInviteStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setLastInviteToken(null);
    try {
      const res = await fetch('/api/v1/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          targetRole: inviteRole,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { inviteToken: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setBanner({ tone: 'danger', text: json.error?.message || 'Unable to send staff invitation.' });
        return;
      }
      setLastInviteToken(json.data.inviteToken);
      setInviteEmail('');
      setInviteOpen(false);
      setBanner({
        tone: 'success',
        text: `Invitation generated for ${inviteRole}. Share token securely via /accept-invite.`,
      });
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while generating staff invitation.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setLastInviteToken(null);
    try {
      const res = await fetch('/api/v1/schools/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({ tone: 'success', text: 'School academic and AI settings updated.' });
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to update school settings.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while saving school settings.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="CHUTTI MASTER AI · PRINCIPAL &amp; SCHOOL PORTAL"
        title={schoolName}
        description="School-wide oversight across classes, teachers, students, AI learning reports, and school-specific syllabus approvals."
        action={
          <div className="flex flex-wrap gap-2">
            <Badge tone={schoolVerified ? 'success' : 'warning'}>
              {schoolVerified ? 'Verified School' : 'Pending Verification'}
            </Badge>
            <Button variant="secondary" onClick={() => setInviteOpen(true)}>
              <MailPlus size={15} aria-hidden="true" /> Invite staff
            </Button>
            <Button onClick={() => setUploadOpen(true)}>
              <Plus size={15} aria-hidden="true" /> Upload school syllabus
            </Button>
          </div>
        }
      />

      {banner ? (
        <Alert tone={banner.tone} title="School update" className="mb-5">
          {banner.text}
          {lastInviteToken ? (
            <span className="mt-1 block font-mono text-[11px]">
              Invite token: {lastInviteToken}
            </span>
          ) : null}
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={<Users size={18} aria-hidden="true" />} label="Students" value={String(stats.students)} note="Own school only" />
        <StatCard icon={<BookOpen size={18} aria-hidden="true" />} label="Teachers" value={String(stats.teachers)} note="Verified staff" />
        <StatCard icon={<ClipboardList size={18} aria-hidden="true" />} label="Classes" value={String(stats.classes)} note="UKG to Class 12" />
        <StatCard icon={<TrendingUp size={18} aria-hidden="true" />} label="AI learning reports" value={String(stats.aiReports)} note="Weekly &amp; monthly" />
      </div>

      <Panel>
        {loading ? (
          <p className="text-xs text-[var(--muted)]">Loading tenant-isolated school records...</p>
        ) : (
          <Tabs
            ariaLabel="Principal portal sections"
            activeId={tab}
            onChange={setTab}
            items={[
              {
                id: 'reports',
                label: 'Class & AI Reports',
                content: (
                  <div className="space-y-5">
                    {alerts.length > 0 ? (
                      <div className="grid gap-3 md:grid-cols-2">
                        {alerts.map((alert) => (
                          <Alert key={alert.id} tone={alert.severity} title={alert.title}>
                            {alert.detail}
                          </Alert>
                        ))}
                      </div>
                    ) : null}
                    <DataTable
                      caption="School class overview"
                      rows={classReports}
                      rowKey={(r) => r.id}
                      columns={[
                        { key: 'class', header: 'Class', render: (r) => <strong>{r.className}</strong> },
                        { key: 'teacher', header: 'Class Teacher', render: (r) => r.teacher },
                        { key: 'students', header: 'Students', render: (r) => String(r.students) },
                        { key: 'progress', header: 'Avg Completion', render: (r) => r.avgCompletion },
                        { key: 'status', header: 'Status', render: (r) => <Badge tone="info">{r.status}</Badge> },
                      ]}
                    />
                    {aiReportsSummary.length > 0 ? (
                      <DataTable
                        caption="AI Learning Reports"
                        rows={aiReportsSummary}
                        rowKey={(r) => r.period}
                        columns={[
                          { key: 'period', header: 'Period', render: (r) => <strong>{r.period}</strong> },
                          { key: 'sessions', header: 'Tutor Sessions', render: (r) => String(r.totalTutorSessions) },
                          { key: 'slow', header: 'Slow Learning Mode', render: (r) => `${r.slowModeUsagePercent}%` },
                          { key: 'grounded', header: 'Grounded Citation Rate', render: (r) => r.groundedCitationRate },
                        ]}
                      />
                    ) : null}
                  </div>
                ),
              },
              {
                id: 'members',
                label: 'Teachers & Students',
                content: (
                  <DataTable
                    caption="School teachers and students"
                    rows={members}
                    rowKey={(m) => m.id}
                    columns={[
                      { key: 'name', header: 'Name', render: (m) => <strong>{m.name}</strong> },
                      { key: 'role', header: 'Role', render: (m) => <Badge>{m.role}</Badge> },
                      { key: 'class', header: 'Class / Subject', render: (m) => `${m.assignedClass ?? '—'} ${m.subject ? `· ${m.subject}` : ''}` },
                      {
                        key: 'status',
                        header: 'Verification',
                        render: (m) => (
                          <Badge tone={m.verified ? 'success' : 'warning'}>
                            {m.verified ? 'Verified' : 'Pending'}
                          </Badge>
                        ),
                      },
                      {
                        key: 'action',
                        header: 'Action',
                        render: (m) =>
                          !m.verified && m.role === 'teacher' ? (
                            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void verifyTeacher(m)}>
                              Verify teacher
                            </Button>
                          ) : (
                            <span className="text-xs text-[var(--muted)]">—</span>
                          ),
                      },
                    ]}
                  />
                ),
              },
              {
                id: 'syllabus',
                label: 'School Syllabus Approvals',
                content: (
                  <DataTable
                    caption="School-specific syllabus items"
                    rows={syllabusItems}
                    rowKey={(r) => r.id}
                    columns={[
                      { key: 'title', header: 'Syllabus Item', render: (r) => <strong>{r.title}</strong> },
                      { key: 'subject', header: 'Class & Subject', render: (r) => `Class ${r.classLevel} · ${r.subject}` },
                      { key: 'by', header: 'Submitted By', render: (r) => r.uploadedBy },
                      {
                        key: 'status',
                        header: 'Approval Status',
                        render: (r) => (
                          <Badge tone={r.status === 'School Approved' ? 'success' : 'warning'}>
                            {r.status}
                          </Badge>
                        ),
                      },
                      {
                        key: 'action',
                        header: 'Action',
                        render: (r) =>
                          r.status === 'School Approved' ? (
                            <span className="text-xs font-semibold text-[var(--green)]">Approved</span>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void approveSyllabus(r.id)}
                            >
                              Approve
                            </Button>
                          ),
                      },
                    ]}
                  />
                ),
              },
              {
                id: 'settings',
                label: 'School Settings',
                content: (
                  <form onSubmit={handleSaveSettings} className="max-w-lg space-y-4">
                    <TextField
                      label="Active Academic Year"
                      value={settings.academicYear}
                      onChange={(e) => setSettings((s) => ({ ...s, academicYear: e.target.value }))}
                      required
                    />
                    <SelectField
                      label="Default AI Explanation Language"
                      value={settings.defaultExplanationLanguage}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          defaultExplanationLanguage: e.target.value as SchoolSettings['defaultExplanationLanguage'],
                        }))
                      }
                    >
                      <option value="Tamil + English">Tamil + English</option>
                      <option value="Tamil">Tamil</option>
                      <option value="English">English</option>
                    </SelectField>
                    <label className="flex items-center gap-2.5 text-xs">
                      <input
                        type="checkbox"
                        checked={settings.allowSchoolSyllabus}
                        onChange={(e) => setSettings((s) => ({ ...s, allowSchoolSyllabus: e.target.checked }))}
                        className="h-4 w-4"
                      />
                      <span>Allow teachers to submit school-specific syllabus supplements</span>
                    </label>
                    <label className="flex items-center gap-2.5 text-xs">
                      <input
                        type="checkbox"
                        checked={settings.principalAlertsEnabled}
                        onChange={(e) => setSettings((s) => ({ ...s, principalAlertsEnabled: e.target.checked }))}
                        className="h-4 w-4"
                      />
                      <span>Enable principal alerts for pending teacher verifications &amp; reports</span>
                    </label>
                    <Button type="submit" disabled={busy}>
                      Save school settings
                    </Button>
                  </form>
                ),
              },
            ]}
          />
        )}
      </Panel>

      <Alert tone="info" title="School tenant isolation rule" className="mt-6">
        Principal and School Admin access is strictly isolated to their verified `school_id` via server
        checks and PostgreSQL RLS. School-uploaded materials never leak to other schools.
      </Alert>

      <ModalDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload school-specific syllabus"
        footer={
          <>
            <Button variant="secondary" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="school-syllabus-form" disabled={busy || title.trim().length < 3}>
              Submit for approval
            </Button>
          </>
        }
      >
        <form id="school-syllabus-form" onSubmit={handleSubmitSyllabus} className="space-y-3.5">
          <TextField
            label="Syllabus title"
            placeholder="e.g., Class 8 Term 2 Science Worksheet"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            requiredMark
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Class"
              value={classLevel}
              onChange={(e) => setClassLevel(e.target.value as ClassLevel)}
            >
              {(['UKG', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as ClassLevel[]).map(
                (cls) => (
                  <option key={cls} value={cls}>
                    {cls === 'UKG' ? 'UKG' : `Class ${cls}`}
                  </option>
                ),
              )}
            </SelectField>
            <TextField
              label="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite teacher or school admin"
        footer={
          <>
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="school-invite-form" disabled={busy || !inviteEmail.includes('@')}>
              Send invitation
            </Button>
          </>
        }
      >
        <form id="school-invite-form" onSubmit={handleInviteStaff} className="space-y-3.5">
          <TextField
            label="Staff email"
            type="email"
            placeholder="teacher@yourschool.edu.in"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
            requiredMark
          />
          <SelectField
            label="Assigned role"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as 'teacher' | 'school_admin')}
          >
            <option value="teacher">Teacher</option>
            <option value="school_admin">School Admin</option>
          </SelectField>
        </form>
      </ModalDialog>
    </div>
  );
}

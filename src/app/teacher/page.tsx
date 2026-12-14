'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, ClipboardList, Download, Plus, TrendingUp, Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel, StatCard } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { Alert } from '@/components/ui/Feedback';
import { SelectField, TextareaField, TextField } from '@/components/ui/Input';
import { DataTable } from '@/components/ui/Table';
import { Tabs } from '@/components/ui/Tabs';

interface GradingReviewRow {
  id: string;
  examTitle: string;
  studentAlias: string;
  subject: string;
  descriptiveAnswers?: Array<{ questionPrompt: string; studentAnswer: string; maxMarks: number }>;
  aiSuggestedScore: number;
  aiFeedback: string;
  status: 'pending_teacher_review' | 'approved';
  finalScore?: number;
  teacherNotes?: string;
}

interface PendingExamDraft {
  id: string;
  title: string;
  subject: string;
  classLevel: string;
  questionCount: number;
}

interface AssignedClassItem {
  id: string;
  className: string;
  subject: string;
  studentCount: number;
  students: Array<{
    id: string;
    name: string;
    rollNo: string;
    completionPercent: number;
    supportFocus: string;
  }>;
}

interface AssignmentItem {
  id: string;
  classId: string;
  className: string;
  subject: string;
  title: string;
  dueDate: string;
  instructions: string;
  submissions: Array<{
    id: string;
    studentName: string;
    status: 'submitted' | 'reviewed' | 'needs_revision';
    teacherRemarks?: string;
  }>;
}

interface MistakeInsight {
  chapterTitle: string;
  subject: string;
  className: string;
  averageMasteryPercent: number;
  commonMistake: string;
  supportSuggestion: string;
}

export default function TeacherPortalPage() {
  const [tab, setTab] = useState('classes');
  const [verified, setVerified] = useState(true);
  const [assignedClasses, setAssignedClasses] = useState<AssignedClassItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [reports, setReports] = useState<MistakeInsight[]>([]);

  const [reviews, setReviews] = useState<GradingReviewRow[]>([]);
  const [pendingExams, setPendingExams] = useState<PendingExamDraft[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [examTitle, setExamTitle] = useState('');
  const [examSubject, setExamSubject] = useState('Mathematics');
  const [examClassLevel, setExamClassLevel] = useState<'1' | '8' | '10'>('10');
  const [examMedium, setExamMedium] = useState<'tamil' | 'english'>('tamil');
  const [examKind, setExamKind] = useState<'daily_quiz' | 'weekly_test' | 'model_exam'>('weekly_test');

  const [gradingTarget, setGradingTarget] = useState<GradingReviewRow | null>(null);
  const [gradingScore, setGradingScore] = useState<string>('0');
  const [gradingNotes, setGradingNotes] = useState<string>('');

  const [assignmentOpen, setAssignmentOpen] = useState(false);
  const [asgTitle, setAsgTitle] = useState('');
  const [asgDueDate, setAsgDueDate] = useState('2026-12-20');
  const [asgInstructions, setAsgInstructions] = useState('');

  const [banner, setBanner] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [queueRes, classRes] = await Promise.all([
        fetch('/api/v1/teacher/queue', { cache: 'no-store' }),
        fetch('/api/v1/teacher/assignments', { cache: 'no-store' }),
      ]);
      const queueJson = (await queueRes.json()) as {
        ok: boolean;
        data?: { gradingReviews: GradingReviewRow[]; pendingExamApprovals: PendingExamDraft[] };
      };
      const classJson = (await classRes.json()) as {
        ok: boolean;
        data?: {
          verified: boolean;
          assignedClasses: AssignedClassItem[];
          assignments: AssignmentItem[];
          reports: MistakeInsight[];
        };
      };
      if (queueRes.ok && queueJson.ok && queueJson.data) {
        setReviews(queueJson.data.gradingReviews);
        setPendingExams(queueJson.data.pendingExamApprovals);
      } else {
        setBanner({ tone: 'danger', text: 'Unable to load teacher review queue.' });
      }
      if (classRes.ok && classJson.ok && classJson.data) {
        setVerified(classJson.data.verified);
        setAssignedClasses(classJson.data.assignedClasses);
        setAssignments(classJson.data.assignments);
        setReports(classJson.data.reports);
        if (!selectedClassId && classJson.data.assignedClasses[0]) {
          setSelectedClassId(classJson.data.assignedClasses[0].id);
        }
      } else {
        setBanner({ tone: 'danger', text: 'Unable to load assigned classes.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Unable to load teacher portal data.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openGradingModal(row: GradingReviewRow) {
    setGradingTarget(row);
    setGradingScore(String(row.finalScore ?? row.aiSuggestedScore));
    setGradingNotes(row.teacherNotes ?? 'Reviewed and approved by assigned teacher.');
  }

  async function submitGradingReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!gradingTarget) return;
    const numericScore = Number(gradingScore);
    if (Number.isNaN(numericScore) || numericScore < 0 || numericScore > 100) {
      setBanner({ tone: 'danger', text: 'Score must be between 0 and 100.' });
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/v1/teacher/grading/${gradingTarget.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          finalScore: numericScore,
          teacherNotes: gradingNotes.trim() || 'Reviewed and approved by assigned teacher.',
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({ tone: 'success', text: `Approved final score (${numericScore}) for ${gradingTarget.studentAlias}.` });
        setGradingTarget(null);
        await loadAll();
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to approve grading review.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while approving grading review.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (examTitle.trim().length < 3) return;
    setBusy(true);
    const durationMinutes =
      examKind === 'daily_quiz' ? 10 : examKind === 'model_exam' ? 45 : 25;
    try {
      const res = await fetch('/api/v1/exams/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examKind,
          title: examTitle.trim(),
          subject: examSubject,
          classLevel: examClassLevel,
          medium: examMedium,
          durationMinutes,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({
          tone: 'success',
          text: `AI draft "${examTitle.trim()}" generated in pending_teacher_approval status.`,
        });
        setExamTitle('');
        setCreateOpen(false);
        await loadAll();
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to generate exam paper.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while generating exam paper.' });
    } finally {
      setBusy(false);
    }
  }

  async function approveExamPaper(examId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/exams/${examId}/approve`, { method: 'POST' });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({ tone: 'success', text: 'Exam paper approved and published to eligible students.' });
        await loadAll();
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to approve exam paper.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while approving exam paper.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const activeCls = assignedClasses.find((c) => c.id === selectedClassId) ?? assignedClasses[0];
    if (!activeCls || asgTitle.trim().length < 3) return;

    setBusy(true);
    try {
      const res = await fetch('/api/v1/teacher/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId: activeCls.id,
          title: asgTitle.trim(),
          subject: activeCls.subject,
          dueDate: asgDueDate,
          instructions: asgInstructions.trim() || 'Complete the chapter worksheet step by step.',
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({ tone: 'success', text: `Assignment "${asgTitle.trim()}" assigned to ${activeCls.className}.` });
        setAsgTitle('');
        setAsgInstructions('');
        setAssignmentOpen(false);
        await loadAll();
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to create assignment.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while creating assignment.' });
    } finally {
      setBusy(false);
    }
  }

  async function reviewHomework(assignmentId: string, submissionId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/teacher/assignments/${assignmentId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId,
          teacherRemarks: 'Reviewed by class teacher. Good step-by-step attempt.',
          status: 'reviewed',
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setBanner({ tone: 'success', text: 'Homework submission marked as reviewed.' });
        await loadAll();
      } else {
        setBanner({ tone: 'danger', text: json?.error?.message || 'Unable to review homework submission.' });
      }
    } catch {
      setBanner({ tone: 'danger', text: 'Network error while reviewing homework submission.' });
    } finally {
      setBusy(false);
    }
  }

  const pendingCount = reviews.filter((s) => s.status === 'pending_teacher_review').length;
  const totalStudents = assignedClasses.reduce((sum, c) => sum + c.studentCount, 0);
  const currentClass = assignedClasses.find((c) => c.id === selectedClassId) ?? assignedClasses[0];

  return (
    <div>
      <PageHeader
        eyebrow="CHUTTI MASTER AI · TEACHER PORTAL"
        title="Teacher Dashboard"
        description="Manage assigned classes, assignments, AI-generated question papers, and student support insights."
        action={
          <div className="flex flex-wrap gap-2">
            <Badge tone={verified ? 'success' : 'warning'}>
              {verified ? 'Verified Teacher' : 'Verification Pending'}
            </Badge>
            <Button variant="secondary" onClick={() => setAssignmentOpen(true)}>
              <Plus size={15} aria-hidden="true" /> Create assignment
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus size={15} aria-hidden="true" /> Generate AI exam draft
            </Button>
          </div>
        }
      />

      {banner ? (
        <Alert tone={banner.tone} title="Teacher action" className="mb-5">
          {banner.text}
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<Users size={18} aria-hidden="true" />}
          label="Assigned classes"
          value={String(assignedClasses.length)}
          note="Scoped to teacher_assignments"
        />
        <StatCard
          icon={<BookOpen size={18} aria-hidden="true" />}
          label="Assigned students"
          value={String(totalStudents)}
          note="Assigned classes only"
        />
        <StatCard
          icon={<ClipboardList size={18} aria-hidden="true" />}
          label="Exam drafts awaiting approval"
          value={String(pendingExams.length)}
          note="Cannot publish without review"
        />
        <StatCard
          icon={<TrendingUp size={18} aria-hidden="true" />}
          label="Pending AI marking review"
          value={String(pendingCount)}
          note="Teacher sign-off required"
        />
      </div>

      <Panel>
        {loading ? (
          <p className="text-xs text-[var(--muted)]">Loading assigned class workspace...</p>
        ) : (
          <Tabs
            ariaLabel="Teacher portal sections"
            activeId={tab}
            onChange={setTab}
            items={[
              {
                id: 'classes',
                label: 'Assigned Classes & Students',
                content: (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="w-64">
                        <SelectField
                          label="Select assigned class"
                          value={currentClass?.id ?? ''}
                          onChange={(e) => setSelectedClassId(e.target.value)}
                        >
                          {assignedClasses.map((cls) => (
                            <option key={cls.id} value={cls.id}>
                              {cls.className} · {cls.subject}
                            </option>
                          ))}
                        </SelectField>
                      </div>
                      <Badge tone="info">Unassigned classes are blocked server-side</Badge>
                    </div>
                    {currentClass ? (
                      <DataTable
                        caption={`Students in ${currentClass.className}`}
                        rows={currentClass.students}
                        rowKey={(s) => s.id}
                        columns={[
                          { key: 'roll', header: 'Roll No', render: (s) => s.rollNo },
                          { key: 'name', header: 'Student', render: (s) => <strong>{s.name}</strong> },
                          { key: 'pct', header: 'Completion', render: (s) => `${s.completionPercent}%` },
                          { key: 'focus', header: 'Support Focus', render: (s) => s.supportFocus },
                        ]}
                      />
                    ) : (
                      <p className="text-xs text-[var(--muted)]">No classes assigned yet.</p>
                    )}
                  </div>
                ),
              },
              {
                id: 'assignments',
                label: 'Assignments & Homework',
                content: (
                  <div className="space-y-4">
                    {assignments.length === 0 ? (
                      <p className="text-xs text-[var(--muted)]">No assignments created yet.</p>
                    ) : (
                      assignments.map((asg) => (
                        <div key={asg.id} className="rounded-2xl border border-[var(--line)] p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-bold">{asg.title}</h3>
                              <p className="text-xs text-[var(--muted)]">
                                {asg.className} · {asg.subject} · Due {asg.dueDate}
                              </p>
                            </div>
                            <Badge>{asg.submissions.length} submission(s)</Badge>
                          </div>
                          <ul className="mt-3 divide-y divide-[var(--line)]">
                            {asg.submissions.map((sub) => (
                              <li key={sub.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                                <div>
                                  <strong>{sub.studentName}</strong>
                                  {sub.teacherRemarks ? (
                                    <span className="ml-2 text-[var(--muted)]">· {sub.teacherRemarks}</span>
                                  ) : null}
                                </div>
                                {sub.status === 'reviewed' ? (
                                  <Badge tone="success">Reviewed</Badge>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() => void reviewHomework(asg.id, sub.id)}
                                  >
                                    Mark reviewed
                                  </Button>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))
                    )}
                  </div>
                ),
              },
              {
                id: 'exams',
                label: 'Exams & AI Grading',
                content: (
                  <div className="space-y-6">
                    {pendingExams.length > 0 ? (
                      <div>
                        <h3 className="mb-2 text-sm font-bold">AI-generated exam drafts awaiting approval</h3>
                        <DataTable
                          caption="Draft exam papers"
                          rows={pendingExams}
                          rowKey={(r) => r.id}
                          columns={[
                            { key: 'title', header: 'Exam Title', render: (r) => <strong>{r.title}</strong> },
                            { key: 'subject', header: 'Subject', render: (r) => r.subject },
                            { key: 'cls', header: 'Class', render: (r) => `Class ${r.classLevel}` },
                            { key: 'qs', header: 'Questions', render: (r) => String(r.questionCount) },
                            {
                              key: 'action',
                              header: 'Approval',
                              render: (r) => (
                                <Button size="sm" onClick={() => void approveExamPaper(r.id)} disabled={busy}>
                                  Approve &amp; publish
                                </Button>
                              ),
                            },
                          ]}
                        />
                      </div>
                    ) : null}

                    <div>
                      <h3 className="mb-2 text-sm font-bold">AI-assisted descriptive grading queue</h3>
                      <DataTable
                        caption="Submissions awaiting teacher review"
                        rows={reviews}
                        rowKey={(r) => r.id}
                        columns={[
                          { key: 'student', header: 'Student', render: (r) => <strong>{r.studentAlias}</strong> },
                          { key: 'exam', header: 'Assessment', render: (r) => r.examTitle },
                          { key: 'ai', header: 'AI-Assisted Draft', render: (r) => r.aiFeedback },
                          {
                            key: 'score',
                            header: 'Suggested Score',
                            render: (r) => `${r.finalScore ?? r.aiSuggestedScore} marks`,
                          },
                          {
                            key: 'action',
                            header: 'Approval',
                            render: (r) =>
                              r.status === 'approved' ? (
                                <Badge tone="success">Teacher approved</Badge>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={busy}
                                  onClick={() => openGradingModal(r)}
                                >
                                  Review &amp; approve
                                </Button>
                              ),
                          },
                        ]}
                      />
                    </div>
                  </div>
                ),
              },
              {
                id: 'reports',
                label: 'Chapter Mistakes & Reports',
                content: (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-[var(--muted)]">
                        Constructive chapter-wise insights and support suggestions across your assigned classes.
                      </p>
                      <a
                        href="/api/v1/teacher/reports?format=csv"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--text)] hover:bg-[var(--blue-soft)]"
                      >
                        <Download size={14} aria-hidden="true" /> Download CSV report
                      </a>
                    </div>
                    <DataTable
                      caption="Chapter-wise progress and mistake analysis"
                      rows={reports}
                      rowKey={(r) => `${r.className}-${r.chapterTitle}`}
                      columns={[
                        { key: 'cls', header: 'Class & Subject', render: (r) => `${r.className} · ${r.subject}` },
                        { key: 'chapter', header: 'Chapter', render: (r) => <strong>{r.chapterTitle}</strong> },
                        { key: 'mastery', header: 'Avg Mastery', render: (r) => `${r.averageMasteryPercent}%` },
                        { key: 'mistake', header: 'Common Mistake Pattern', render: (r) => r.commonMistake },
                        { key: 'support', header: 'Support Suggestion', render: (r) => r.supportSuggestion },
                      ]}
                    />
                  </div>
                ),
              },
            ]}
          />
        )}
      </Panel>

      <Alert tone="info" title="Human-in-the-loop grading safeguard" className="mt-6">
        AI-generated exam papers and descriptive marking are always labeled as AI assistance and
        cannot become final student grades or published tests without verified teacher approval.
      </Alert>

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate syllabus-aligned AI exam draft"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="generate-exam-form"
              disabled={busy || examTitle.trim().length < 3}
            >
              Generate draft
            </Button>
          </>
        }
      >
        <form id="generate-exam-form" onSubmit={handleGenerateExam} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField
              label="Class"
              value={examClassLevel}
              onChange={(e) => setExamClassLevel(e.target.value as '1' | '8' | '10')}
            >
              <option value="10">Class 10</option>
              <option value="8">Class 8</option>
              <option value="1">Class 1</option>
            </SelectField>
            <SelectField
              label="Medium"
              value={examMedium}
              onChange={(e) => setExamMedium(e.target.value as 'tamil' | 'english')}
            >
              <option value="tamil">Tamil</option>
              <option value="english">English</option>
            </SelectField>
            <SelectField
              label="Exam Type"
              value={examKind}
              onChange={(e) =>
                setExamKind(e.target.value as 'daily_quiz' | 'weekly_test' | 'model_exam')
              }
            >
              <option value="daily_quiz">Daily Quiz</option>
              <option value="weekly_test">Weekly Test</option>
              <option value="model_exam">Model Exam</option>
            </SelectField>
          </div>
          <SelectField
            label="Subject"
            value={examSubject}
            onChange={(e) => setExamSubject(e.target.value)}
          >
            <option value="Mathematics">Mathematics</option>
            <option value="Science">Science</option>
            <option value="Environmental Studies">Environmental Studies</option>
            <option value="Social Science">Social Science</option>
            <option value="English">English</option>
            <option value="Tamil">Tamil</option>
          </SelectField>
          <TextField
            label="Exam paper title"
            placeholder="e.g., Class 10 Science Optics Weekly Test"
            value={examTitle}
            onChange={(e) => setExamTitle(e.target.value)}
            required
            requiredMark
          />
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(gradingTarget)}
        onClose={() => setGradingTarget(null)}
        title={gradingTarget ? `Review & approve grading · ${gradingTarget.studentAlias}` : 'Review grading'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setGradingTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="grading-review-form" disabled={busy}>
              Approve final grade
            </Button>
          </>
        }
      >
        {gradingTarget ? (
          <form id="grading-review-form" onSubmit={submitGradingReview} className="space-y-3.5">
            <div className="rounded-xl bg-[var(--bg)] p-3 text-xs">
              <div className="font-bold">{gradingTarget.examTitle}</div>
              <p className="mt-1 text-[var(--muted)]">{gradingTarget.aiFeedback}</p>
            </div>
            {gradingTarget.descriptiveAnswers && gradingTarget.descriptiveAnswers.length > 0 ? (
              <div className="space-y-2">
                {gradingTarget.descriptiveAnswers.map((ans, idx) => (
                  <div
                    key={`${ans.questionPrompt}-${idx}`}
                    className="rounded-xl border border-[var(--line)] p-3 text-xs"
                  >
                    <div className="font-bold">
                      {ans.questionPrompt} ({ans.maxMarks} marks)
                    </div>
                    <p className="mt-1 text-[var(--muted)]">{ans.studentAnswer}</p>
                  </div>
                ))}
              </div>
            ) : null}
            <TextField
              label="Final approved score"
              type="number"
              min={0}
              max={100}
              value={gradingScore}
              onChange={(e) => setGradingScore(e.target.value)}
              required
            />
            <TextareaField
              label="Teacher feedback remarks"
              rows={3}
              value={gradingNotes}
              onChange={(e) => setGradingNotes(e.target.value)}
              required
            />
          </form>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={assignmentOpen}
        onClose={() => setAssignmentOpen(false)}
        title="Create homework assignment"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAssignmentOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-assignment-form"
              disabled={busy || asgTitle.trim().length < 3}
            >
              Assign to class
            </Button>
          </>
        }
      >
        <form id="create-assignment-form" onSubmit={handleCreateAssignment} className="space-y-3.5">
          <SelectField
            label="Assigned class"
            value={currentClass?.id ?? ''}
            onChange={(e) => setSelectedClassId(e.target.value)}
          >
            {assignedClasses.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.className} · {cls.subject}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Assignment title"
            placeholder="e.g., Rational Numbers Practice Set 2"
            value={asgTitle}
            onChange={(e) => setAsgTitle(e.target.value)}
            required
            requiredMark
          />
          <TextField
            label="Due date"
            type="date"
            value={asgDueDate}
            onChange={(e) => setAsgDueDate(e.target.value)}
            required
          />
          <TextField
            label="Instructions"
            placeholder="Solve problems 1–5 showing step-by-step working"
            value={asgInstructions}
            onChange={(e) => setAsgInstructions(e.target.value)}
          />
        </form>
      </ModalDialog>
    </div>
  );
}

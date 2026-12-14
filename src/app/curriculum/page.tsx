'use client';

import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { BookOpen, FileText, Plus, ShieldCheck, Upload } from 'lucide-react';
import type { ClassLevel, CurriculumWorkflowStatus, LicenceStatus, Medium } from '@/types/domain';
import { curriculumDraftSchema } from '@/lib/validation/schemas';
import {
  TEXTBOOK_CATALOGUE_SEED,
  WORKFLOW_STAGES,
  type TextbookCatalogueRow,
} from '@/modules/curriculum/data';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel, StatCard } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { Alert } from '@/components/ui/Feedback';
import { SelectField, TextField } from '@/components/ui/Input';
import { DataTable } from '@/components/ui/Table';

export default function CurriculumPage() {
  const [rows, setRows] = useState<TextbookCatalogueRow[]>(TEXTBOOK_CATALOGUE_SEED);
  const [classFilter, setClassFilter] = useState<'all' | ClassLevel>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  const [draftClass, setDraftClass] = useState<ClassLevel>('8');
  const [draftMedium, setDraftMedium] = useState<Medium>('english');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftEdition, setDraftEdition] = useState('2026-27');
  const [draftSourceUrl, setDraftSourceUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfBase64, setPdfBase64] = useState('');
  const [pdfChapterTitle, setPdfChapterTitle] = useState('');
  const [pdfExtractText, setPdfExtractText] = useState('');
  const [pdfWarnings, setPdfWarnings] = useState<string[]>([]);

  const [editionTarget, setEditionTarget] = useState<TextbookCatalogueRow | null>(null);
  const [newEditionYear, setNewEditionYear] = useState('2027-28');
  const [archivePreviousEdition, setArchivePreviousEdition] = useState(true);

  async function loadCatalogue() {
    try {
      const res = await fetch('/api/v1/curriculum/catalogue', { cache: 'no-store' });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { rows: TextbookCatalogueRow[] };
      };
      if (res.ok && json.ok && json.data) {
        setRows(json.data.rows);
      }
    } catch {
      // Keep fallback seed if request fails
    }
  }

  useEffect(() => {
    void loadCatalogue();
  }, []);

  const filteredRows =
    classFilter === 'all' ? rows : rows.filter((r) => r.classLevel === classFilter);

  async function handleAddDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = curriculumDraftSchema.safeParse({
      classLevel: draftClass,
      medium: draftMedium,
      subject: draftSubject,
      editionYear: draftEdition,
      sourceUrl: draftSourceUrl,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please verify the draft fields.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/curriculum/catalogue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { row: TextbookCatalogueRow };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setFormError(json.error?.message || 'Unable to save draft.');
        setSubmitting(false);
        return;
      }

      setRows((prev) => [json.data!.row, ...prev]);
      setDraftSubject('');
      setDraftSourceUrl('');
      setModalOpen(false);
      setActionNotice({ tone: 'success', text: 'Draft added in "draft" status (cannot auto-publish).' });
    } catch {
      setFormError('Network error while creating draft.');
    } finally {
      setSubmitting(false);
    }
  }

  async function transitionRow(
    id: string,
    workflowStatus: CurriculumWorkflowStatus,
    licenceStatus?: LicenceStatus,
  ) {
    setActionNotice(null);
    try {
      const res = await fetch(`/api/v1/curriculum/catalogue/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflowStatus, licenceStatus }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { row: TextbookCatalogueRow };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setActionNotice({
          tone: 'danger',
          text: json.error?.message || 'Workflow transition rejected.',
        });
        return;
      }

      setRows((prev) => prev.map((r) => (r.id === id ? json.data!.row : r)));
      setActionNotice({
        tone: 'success',
        text: `Updated "${json.data.row.subject}" to ${json.data.row.workflowStatus}.`,
      });
    } catch {
      setActionNotice({ tone: 'danger', text: 'Network error while updating status.' });
    }
  }

  function handlePdfFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPdfFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPdfBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleUploadPdf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pdfFileName || !pdfBase64 || draftSubject.trim().length < 2) {
      setFormError('Select a PDF file and enter the subject name.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/curriculum/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classLevel: draftClass,
          medium: draftMedium,
          subject: draftSubject.trim(),
          editionYear: draftEdition,
          sourceUrl: draftSourceUrl,
          fileName: pdfFileName,
          base64Pdf: pdfBase64,
          extractedPages: pdfExtractText.trim()
            ? [
                {
                  pageNumber: 1,
                  chapterTitle: pdfChapterTitle.trim() || `${draftSubject.trim()} Chapter 1`,
                  topics: ['Extracted concept'],
                  text: pdfExtractText.trim(),
                },
              ]
            : undefined,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { row: TextbookCatalogueRow; report: { ocrWarnings: string[]; pageCount: number } };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setFormError(json.error?.message || 'PDF validation or extraction failed.');
        return;
      }

      setRows((prev) => [json.data!.row, ...prev]);
      setPdfWarnings(json.data.report.ocrWarnings);
      setPdfModalOpen(false);
      setPdfFileName('');
      setPdfBase64('');
      setPdfExtractText('');
      setActionNotice({
        tone: 'success',
        text: `PDF extracted (${json.data.report.pageCount} page(s)) in review_required status. Rights verification is required before publishing.`,
      });
    } catch {
      setFormError('Network error while uploading PDF.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateNewEdition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editionTarget) return;
    setSubmitting(true);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/v1/curriculum/catalogue/${editionTarget.id}/version`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editionYear: newEditionYear.trim(),
          archivePrevious: archivePreviousEdition,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { previousRow: TextbookCatalogueRow; newEditionRow: TextbookCatalogueRow };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setActionNotice({ tone: 'danger', text: json.error?.message || 'Unable to create new edition.' });
      } else {
        setRows((prev) => [
          json.data!.newEditionRow,
          ...prev.map((r) => (r.id === editionTarget.id ? json.data!.previousRow : r)),
        ]);
        setEditionTarget(null);
        setActionNotice({
          tone: 'success',
          text: `Created edition ${json.data.newEditionRow.editionYear} while preserving ${json.data.previousRow.editionYear}.`,
        });
      }
    } catch {
      setActionNotice({ tone: 'danger', text: 'Network error while creating new textbook edition.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="CURRICULUM GOVERNANCE"
        title="Curriculum Library"
        description="Versioned Tamil Nadu State Board catalogue (Classes 1–12 &amp; UKG) with strict rights and approval controls."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setFormError(null);
                setPdfModalOpen(true);
              }}
            >
              <Upload size={15} aria-hidden="true" /> Upload private PDF
            </Button>
            <Button
              onClick={() => {
                setFormError(null);
                setModalOpen(true);
              }}
            >
              <Plus size={15} aria-hidden="true" /> Add draft entry
            </Button>
          </div>
        }
      />

      {actionNotice ? (
        <Alert tone={actionNotice.tone} title="Governance update" className="mb-5">
          {actionNotice.text}
        </Alert>
      ) : null}

      {pdfWarnings.length > 0 ? (
        <Alert tone="warning" title="OCR &amp; page quality warnings" className="mb-5">
          {pdfWarnings.join(' · ')}
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={<BookOpen size={18} aria-hidden="true" />} label="Education board" value="01" note="Tamil Nadu State Board" />
        <StatCard icon={<FileText size={18} aria-hidden="true" />} label="Classes" value="UKG, 1–12" note="11–12 with subject groups" />
        <StatCard icon={<BookOpen size={18} aria-hidden="true" />} label="Mediums" value="02" note="Tamil and English" />
        <StatCard icon={<ShieldCheck size={18} aria-hidden="true" />} label="Publication gate" value="Required" note="No auto-publish on upload" />
      </div>

      <div className="mb-6 grid gap-5 lg:grid-cols-2">
        <Panel title="6-stage governance workflow">
          <ol className="divide-y divide-[var(--line)]">
            {WORKFLOW_STAGES.map((stage) => (
              <li key={stage.status} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div>
                  <div className="text-xs font-bold">{stage.label}</div>
                  <div className="text-[11px] text-[var(--muted)]">{stage.description}</div>
                </div>
                <Badge tone={stage.status === 'published' ? 'success' : 'neutral'}>
                  {stage.status}
                </Badge>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title="Source &amp; copyright safeguards">
          <p className="text-xs leading-relaxed text-[var(--muted)]">
            Every curriculum item tracks its official source URL, textbook edition, academic year,
            medium, class, subject, and licence status. Old editions are preserved as immutable versions.
          </p>
          <Alert tone="warning" title="Licensing boundary" className="mt-4">
            Unapproved or unlicensed textbook PDFs are strictly blocked from entering pgvector embeddings
            or AI Teacher retrieval.
          </Alert>
        </Panel>
      </div>

      <Panel
        title="Textbook catalogue"
        actionNode={
          <div className="w-44">
            <label htmlFor="class-filter" className="visually-hidden">
              Filter by class
            </label>
            <select
              id="class-filter"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value as 'all' | ClassLevel)}
              className="cm-select min-h-9 py-1 text-xs"
            >
              <option value="all">All classes</option>
              <option value="UKG">UKG (Early Learning)</option>
              {(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as ClassLevel[]).map(
                (cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ),
              )}
            </select>
          </div>
        }
      >
        <DataTable
          caption="Tamil Nadu State Board curriculum catalogue"
          rows={filteredRows}
          rowKey={(r) => r.id}
          columns={[
            { key: 'class', header: 'Class', render: (r) => <strong>{r.classLevel}</strong> },
            { key: 'medium', header: 'Medium', render: (r) => r.mediumLabel },
            { key: 'subject', header: 'Subject / Scope', render: (r) => r.subject },
            { key: 'edition', header: 'Edition', render: (r) => r.editionYear },
            {
              key: 'stage',
              header: 'Workflow',
              render: (r) => (
                <Badge tone={r.workflowStatus === 'published' ? 'success' : 'info'}>
                  {r.workflowStatus}
                </Badge>
              ),
            },
            {
              key: 'rights',
              header: 'Rights status',
              render: (r) => (
                <Badge tone={r.licenceStatus === 'cleared' ? 'success' : 'warning'}>
                  {r.licenceStatus === 'cleared' ? 'Cleared' : 'Verify permission'}
                </Badge>
              ),
            },
            {
              key: 'action',
              header: 'Review Gate',
              render: (r) => (
                <div className="flex flex-wrap gap-1.5">
                  {r.workflowStatus === 'approved' && r.licenceStatus === 'cleared' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void transitionRow(r.id, 'published', 'cleared')}
                    >
                      Publish
                    </Button>
                  ) : r.workflowStatus === 'review_required' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void transitionRow(r.id, 'approved', 'cleared')}
                    >
                      Approve &amp; clear
                    </Button>
                  ) : r.workflowStatus === 'processing' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void transitionRow(r.id, 'review_required')}
                    >
                      Send to review
                    </Button>
                  ) : r.workflowStatus === 'draft' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void transitionRow(r.id, 'processing')}
                    >
                      Process
                    </Button>
                  ) : null}
                  {r.workflowStatus !== 'archived' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditionTarget(r)}
                    >
                      New edition
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Panel>

      <ModalDialog
        open={modalOpen}
        onClose={() => {
          setFormError(null);
          setModalOpen(false);
        }}
        title="Add curriculum catalogue draft"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setFormError(null);
                setModalOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="curriculum-draft-form" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save draft'}
            </Button>
          </>
        }
      >
        <form id="curriculum-draft-form" onSubmit={handleAddDraft} noValidate className="space-y-3.5">
          {formError ? (
            <Alert tone="danger" title="Validation error">
              {formError}
            </Alert>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Class"
              value={draftClass}
              onChange={(e) => setDraftClass(e.target.value as ClassLevel)}
            >
              <option value="UKG">UKG</option>
              {(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as ClassLevel[]).map(
                (cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ),
              )}
            </SelectField>
            <SelectField
              label="Medium"
              value={draftMedium}
              onChange={(e) => setDraftMedium(e.target.value as Medium)}
            >
              <option value="english">English</option>
              <option value="tamil">Tamil</option>
            </SelectField>
          </div>
          <TextField
            label="Subject"
            placeholder="e.g., Mathematics"
            value={draftSubject}
            onChange={(e) => setDraftSubject(e.target.value)}
            required
            requiredMark
          />
          <TextField
            label="Edition / Academic Year"
            value={draftEdition}
            onChange={(e) => setDraftEdition(e.target.value)}
            required
            requiredMark
          />
          <TextField
            label="Official source URL (optional for draft)"
            type="url"
            placeholder="https://..."
            value={draftSourceUrl}
            onChange={(e) => setDraftSourceUrl(e.target.value)}
          />
        </form>
      </ModalDialog>

      <ModalDialog
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        title="Upload private curriculum PDF"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setFormError(null);
                setPdfModalOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="curriculum-pdf-form" disabled={submitting}>
              {submitting ? 'Extracting...' : 'Validate &amp; extract'}
            </Button>
          </>
        }
      >
        <form id="curriculum-pdf-form" onSubmit={handleUploadPdf} className="space-y-3.5">
          {formError ? (
            <Alert tone="danger" title="Upload error">
              {formError}
            </Alert>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              label="Class"
              value={draftClass}
              onChange={(e) => setDraftClass(e.target.value as ClassLevel)}
            >
              <option value="UKG">UKG</option>
              {(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as ClassLevel[]).map(
                (cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ),
              )}
            </SelectField>
            <SelectField
              label="Medium"
              value={draftMedium}
              onChange={(e) => setDraftMedium(e.target.value as Medium)}
            >
              <option value="english">English</option>
              <option value="tamil">Tamil</option>
            </SelectField>
          </div>
          <TextField
            label="Subject"
            placeholder="e.g., Science"
            value={draftSubject}
            onChange={(e) => setDraftSubject(e.target.value)}
            required
            requiredMark
          />
          <TextField
            label="Edition / Academic Year"
            value={draftEdition}
            onChange={(e) => setDraftEdition(e.target.value)}
            required
          />
          <div>
            <label htmlFor="pdf-file-input" className="mb-1.5 block text-xs font-bold">
              Textbook PDF (max 10 MB, %PDF- validated)
            </label>
            <input
              id="pdf-file-input"
              type="file"
              accept="application/pdf,.pdf"
              onChange={handlePdfFileSelect}
              className="block w-full text-xs text-[var(--muted)]"
              required
            />
          </div>
          <TextField
            label="Chapter title (optional)"
            placeholder="e.g., Force and Pressure"
            value={pdfChapterTitle}
            onChange={(e) => setPdfChapterTitle(e.target.value)}
          />
          <div>
            <label htmlFor="pdf-extract-preview" className="mb-1.5 block text-xs font-bold">
              Extracted chapter text / OCR note (optional)
            </label>
            <textarea
              id="pdf-extract-preview"
              rows={3}
              value={pdfExtractText}
              onChange={(e) => setPdfExtractText(e.target.value)}
              placeholder="Paste verified textbook excerpt for staging (remains blocked from AI retrieval until published & cleared)..."
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)]"
            />
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={editionTarget !== null}
        onClose={() => setEditionTarget(null)}
        title="Branch new textbook edition"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditionTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edition-branch-form" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create edition'}
            </Button>
          </>
        }
      >
        {editionTarget ? (
          <form id="edition-branch-form" onSubmit={handleCreateNewEdition} className="space-y-3.5">
            <p className="text-xs text-[var(--muted)]">
              Create a new academic-year version of <strong>{editionTarget.subject}</strong> (Class{' '}
              {editionTarget.classLevel}). The existing {editionTarget.editionYear} record is preserved.
            </p>
            <TextField
              label="New edition / academic year"
              placeholder="2027-28"
              value={newEditionYear}
              onChange={(e) => setNewEditionYear(e.target.value)}
              required
            />
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={archivePreviousEdition}
                onChange={(e) => setArchivePreviousEdition(e.target.checked)}
                className="h-4 w-4"
              />
              <span>Archive previous published edition when creating this draft</span>
            </label>
          </form>
        ) : null}
      </ModalDialog>
    </div>
  );
}

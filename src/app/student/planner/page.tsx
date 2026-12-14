'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import type { StudyTask } from '@/types/domain';
import { studyTaskSchema } from '@/lib/validation/schemas';
import { CLASS_8_SUBJECTS } from '@/modules/curriculum/data';
import { INITIAL_STUDY_TASKS } from '@/modules/users/student';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { Alert, EmptyState } from '@/components/ui/Feedback';
import { SelectField, TextField } from '@/components/ui/Input';

export default function StudyPlannerPage() {
  const [tasks, setTasks] = useState<StudyTask[]>(INITIAL_STUDY_TASKS);
  const [eligibleSubjects, setEligibleSubjects] = useState<Array<{ id: string; name: string }>>(
    CLASS_8_SUBJECTS.map((s) => ({ id: s.id, name: s.name })),
  );
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [filter, setFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [error, setError] = useState<string | null>(null);
  const [smartNotice, setSmartNotice] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/v1/study-plans', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/curriculum/eligible', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([planJson, currJson]: [
          { ok?: boolean; data?: { tasks: StudyTask[] } } | null,
          { ok?: boolean; data?: { subjects: Array<{ id: string; name: string }> } } | null,
        ]) => {
          if (!active) return;
          if (planJson?.ok && planJson.data) {
            setTasks(planJson.data.tasks);
          }
          if (currJson?.ok && Array.isArray(currJson.data?.subjects) && currJson.data.subjects.length > 0) {
            setEligibleSubjects(currJson.data.subjects.map((s) => ({ id: s.id, name: s.name })));
            setSubject((prev) =>
              currJson.data!.subjects.some((s) => s.name === prev)
                ? prev
                : currJson.data!.subjects[0].name,
            );
          }
        },
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const visibleTasks = tasks.filter((t) => {
    if (filter === 'pending') return !t.completed;
    if (filter === 'done') return t.completed;
    return true;
  });

  async function handleAddTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = studyTaskSchema.safeParse({
      title,
      subject,
      durationMinutes,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check your study task details.');
      return;
    }

    setError(null);
    try {
      const res = await fetch('/api/v1/study-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { task: StudyTask };
        error?: { message?: string };
      };
      if (res.ok && json.ok && json.data) {
        setTasks((prev) => [json.data!.task, ...prev]);
        setTitle('');
      } else {
        setError(json.error?.message || 'Unable to add study task.');
      }
    } catch {
      setError('Network error while adding study task.');
    }
  }

  async function handleGenerateSmartPlan() {
    setGenerating(true);
    setError(null);
    setSmartNotice(null);
    try {
      const res = await fetch('/api/v1/study-plans/generate', { method: 'POST' });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { allTasks: StudyTask[]; focusSummary: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Unable to generate a smart study plan right now.');
      } else {
        setTasks(json.data.allTasks);
        setSmartNotice(json.data.focusSummary);
      }
    } catch {
      setError('Network error while generating your smart study plan.');
    } finally {
      setGenerating(false);
    }
  }

  async function toggleTask(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/v1/study-plans/${id}`, { method: 'PATCH' });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setTasks((prev) =>
          prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)),
        );
      } else {
        setError(json?.error?.message || 'Unable to update study task.');
      }
    } catch {
      setError('Network error while updating study task.');
    }
  }

  async function deleteTask(id: string) {
    setError(null);
    try {
      const res = await fetch(`/api/v1/study-plans/${id}`, { method: 'DELETE' });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok) {
        setTasks((prev) => prev.filter((t) => t.id !== id));
      } else {
        setError(json?.error?.message || 'Unable to remove study task.');
      }
    } catch {
      setError('Network error while deleting study task.');
    }
  }

  const completedCount = tasks.filter((t) => t.completed).length;

  return (
    <div>
      <PageHeader
        eyebrow="PLAN A LITTLE, ACHIEVE A LOT"
        title="Study Planner"
        description="Build a balanced daily study routine with manageable 15–30 minute sessions matched to your enrolled syllabus."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={generating}
              onClick={() => void handleGenerateSmartPlan()}
            >
              <Sparkles size={14} aria-hidden="true" />
              {generating ? 'Planning...' : 'Generate Smart Plan'}
            </Button>
            <Badge tone="success">
              {completedCount} of {tasks.length} done today
            </Badge>
          </div>
        }
      />

      {smartNotice ? (
        <div className="mb-5">
          <Alert tone="success" title="Smart study schedule ready">
            {smartNotice}
          </Alert>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel
            title="Today's study checklist"
            actionNode={
              <div className="flex gap-1.5" role="group" aria-label="Filter tasks">
                {(['all', 'pending', 'done'] as const).map((f) => (
                  <Button
                    key={f}
                    size="sm"
                    variant={filter === f ? 'primary' : 'ghost'}
                    onClick={() => setFilter(f)}
                  >
                    {f === 'all' ? 'All' : f === 'pending' ? 'Pending' : 'Done'}
                  </Button>
                ))}
              </div>
            }
          >
            {visibleTasks.length === 0 ? (
              <EmptyState
                icon="🗓️"
                title="No tasks in this view"
                description="Add a focused 15–25 minute study task using the form or generate a smart plan."
              />
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {visibleTasks.map((task) => (
                  <li key={task.id} className="flex items-center justify-between gap-3 py-3">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={task.completed}
                        onChange={() => void toggleTask(task.id)}
                        className="mt-1 h-4 w-4 shrink-0"
                      />
                      <span className="min-w-0">
                        <span
                          className={`block text-sm font-semibold ${
                            task.completed ? 'line-through text-[var(--muted)]' : ''
                          }`}
                        >
                          {task.title}
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--muted)]">
                          {task.subject} · {task.durationMinutes} min · {task.scheduledTime}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => void deleteTask(task.id)}
                      aria-label={`Remove ${task.title}`}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--red-soft)] hover:text-[var(--red)] cursor-pointer"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Add a study task">
            <form onSubmit={handleAddTask} noValidate className="space-y-3.5">
              <TextField
                label="Task title"
                placeholder="e.g., Practise 5 algebra problems"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                error={error ?? undefined}
                required
                requiredMark
              />
              <SelectField
                label="Subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              >
                {eligibleSubjects.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Duration"
                value={String(durationMinutes)}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              >
                <option value="15">15 minutes</option>
                <option value="20">20 minutes</option>
                <option value="30">30 minutes</option>
                <option value="45">45 minutes</option>
              </SelectField>
              <Button type="submit" className="w-full">
                <Plus size={15} aria-hidden="true" /> Add to plan
              </Button>
            </form>
          </Panel>

          <Panel title="Weekly study rhythm">
            <div className="text-2xl font-extrabold">30 min / day</div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Short consistent sessions with breaks beat last-minute cramming.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

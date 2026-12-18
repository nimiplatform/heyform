import {
  BarChart3,
  Copy,
  Download,
  Edit3,
  FileText,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { computeFormAnalytics } from '../heyform/analytics';
import { exportWorkspaceJson, parseWorkspaceImportJson } from '../heyform/storage';
import type { FormResponse, FormSchema, FormStatus, HeyFormWorkspace } from '../heyform/types';

export interface FormsDashboardProps {
  readonly workspace: HeyFormWorkspace;
  readonly onCreateBlankForm: () => void;
  readonly onOpenBuilder: (formId: string) => void;
  readonly onOpenRunner: (formId: string) => void;
  readonly onOpenResponses: (formId: string) => void;
  readonly onToggleStatus: (formId: string) => void;
  readonly onDuplicateForm: (formId: string) => void;
  readonly onDeleteForm: (formId: string) => void;
  readonly onImportWorkspace: (next: HeyFormWorkspace) => void;
  readonly onResetStarterData: () => void;
  readonly onOpenAiArchitect: () => void;
}

function triggerFileDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function FormsDashboard({
  workspace,
  onCreateBlankForm,
  onOpenBuilder,
  onOpenRunner,
  onOpenResponses,
  onToggleStatus,
  onDuplicateForm,
  onDeleteForm,
  onImportWorkspace,
  onResetStarterData,
  onOpenAiArchitect,
}: FormsDashboardProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | FormStatus>('all');
  const [backupFeedback, setBackupFeedback] = useState<{
    readonly kind: 'success' | 'error';
    readonly text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const analyticsByFormId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeFormAnalytics>>();
    for (const form of workspace.forms) {
      map.set(form.id, computeFormAnalytics(form, workspace.responses));
    }
    return map;
  }, [workspace.forms, workspace.responses]);

  const kpis = useMemo(() => {
    const totalForms = workspace.forms.length;
    const activeForms = workspace.forms.filter((f) => f.status === 'active').length;
    const totalResponses = workspace.responses.length;
    const completedCount = workspace.responses.filter((r: FormResponse) => r.completed).length;
    const avgCompletion =
      totalResponses > 0 ? Math.round((completedCount / totalResponses) * 100) : 0;
    return { totalForms, activeForms, totalResponses, avgCompletion };
  }, [workspace.forms, workspace.responses]);

  const filteredForms = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return workspace.forms.filter((form: FormSchema) => {
      if (statusFilter !== 'all' && form.status !== statusFilter) return false;
      if (!needle) return true;
      return (
        form.title.toLowerCase().includes(needle) ||
        form.description.toLowerCase().includes(needle)
      );
    });
  }, [workspace.forms, search, statusFilter]);

  const handleExportWorkspace = () => {
    const json = exportWorkspaceJson(workspace);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(json, `heyform-workspace-${stamp}.json`, 'application/json;charset=utf-8');
    setBackupFeedback({ kind: 'success', text: 'Workspace backup exported as JSON.' });
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseWorkspaceImportJson(text);
      onImportWorkspace(parsed);
      setBackupFeedback({
        kind: 'success',
        text: `Imported ${parsed.forms.length} forms and ${parsed.responses.length} responses.`,
      });
    } catch (err) {
      setBackupFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to import backup file.',
      });
    }
  };

  return (
    <main
      data-testid="heyform-dashboard"
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8"
    >
      {/* Hero / Action Row */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Forms Workspace</h1>
          <p className="mt-1 text-sm text-[var(--hf-muted)]">
            Build conversational surveys, run keyboard-first forms, and explore live response
            insights — all saved locally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="heyform-dashboard-ai-btn"
            onClick={onOpenAiArchitect}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border-strong)] bg-[var(--hf-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--hf-text)] shadow-xs transition-colors hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
          >
            <Sparkles className="h-4 w-4 text-[var(--hf-brand)]" aria-hidden="true" />
            <span>Generate with AI</span>
          </button>
          <button
            type="button"
            data-testid="heyform-new-form-btn"
            onClick={onCreateBlankForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--hf-brand)] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--hf-brand-hover)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Form</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section
        aria-label="Workspace overview"
        className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        <div
          data-testid="heyform-kpi-total-forms"
          className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4"
        >
          <p className="text-xs font-medium text-[var(--hf-muted)]">Total Forms</p>
          <p className="tabular-nums mt-1 text-2xl font-bold">{kpis.totalForms}</p>
        </div>
        <div
          data-testid="heyform-kpi-active-forms"
          className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4"
        >
          <p className="text-xs font-medium text-[var(--hf-muted)]">Active Forms</p>
          <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--hf-green)]">
            {kpis.activeForms}
          </p>
        </div>
        <div
          data-testid="heyform-kpi-total-responses"
          className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4"
        >
          <p className="text-xs font-medium text-[var(--hf-muted)]">Collected Responses</p>
          <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--hf-brand)]">
            {kpis.totalResponses}
          </p>
        </div>
        <div
          data-testid="heyform-kpi-avg-completion"
          className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4"
        >
          <p className="text-xs font-medium text-[var(--hf-muted)]">Completion Rate</p>
          <p className="tabular-nums mt-1 text-2xl font-bold">{kpis.avgCompletion}%</p>
        </div>
      </section>

      {/* Toolbar: Search, Status Filter, Workspace Backup */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--hf-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="heyform-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search forms by title or description..."
              aria-label="Search forms"
              className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] py-2 pr-3 pl-9 text-sm focus:border-[var(--hf-brand)] focus:outline-none"
            />
          </div>

          <div
            role="group"
            aria-label="Filter by form status"
            className="inline-flex rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] p-0.5 text-xs font-semibold"
          >
            {(['all', 'active', 'draft'] as const).map((status) => (
              <button
                key={status}
                type="button"
                data-testid={`heyform-filter-${status}`}
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-3 py-1.5 capitalize transition-colors ${
                  statusFilter === status
                    ? 'bg-[var(--hf-brand)] text-white'
                    : 'text-[var(--hf-muted)] hover:text-[var(--hf-text)]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            data-testid="heyform-export-workspace-btn"
            onClick={handleExportWorkspace}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-3 py-1.5 font-medium text-[var(--hf-text-secondary)] hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Backup JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-3 py-1.5 font-medium text-[var(--hf-text-secondary)] hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restore JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            data-testid="heyform-import-workspace-input"
            className="hidden"
            onChange={(e) => {
              void handleImportFile(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            data-testid="heyform-reset-starter-btn"
            onClick={() => {
              onResetStarterData();
              setBackupFeedback({
                kind: 'success',
                text: 'Starter forms and sample responses restored.',
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-3 py-1.5 font-medium text-[var(--hf-muted)] hover:text-[var(--hf-text)]"
            title="Restore starter demo forms"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Demo</span>
          </button>
        </div>
      </div>

      {backupFeedback && (
        <div
          role="status"
          className={`mb-4 flex items-center justify-between rounded-lg border px-3.5 py-2 text-xs font-medium ${
            backupFeedback.kind === 'success'
              ? 'border-[var(--hf-green)]/30 bg-[var(--hf-green)]/10 text-[var(--hf-green)]'
              : 'border-[var(--hf-red)]/30 bg-[var(--hf-red)]/10 text-[var(--hf-red)]'
          }`}
        >
          <span>{backupFeedback.text}</span>
          <button
            type="button"
            onClick={() => setBackupFeedback(null)}
            className="ml-3 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Form Cards Grid */}
      {filteredForms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--hf-border-strong)] bg-[var(--hf-surface)] px-6 py-14 text-center">
          <FileText
            className="mx-auto h-10 w-10 text-[var(--hf-muted)] opacity-60"
            aria-hidden="true"
          />
          <h2 className="mt-3 text-base font-semibold">No forms match this filter</h2>
          <p className="mt-1 text-sm text-[var(--hf-muted)]">
            Clear your search query or create a new conversational form from scratch or with AI.
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={onCreateBlankForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--hf-brand)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--hf-brand-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create New Form</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredForms.map((form) => {
            const stats = analyticsByFormId.get(form.id);
            const questionCount = form.fields.filter((f) => f.type !== 'statement').length;
            return (
              <article
                key={form.id}
                data-testid={`heyform-form-card-${form.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--hf-border)] bg-[var(--hf-surface)] shadow-xs transition-all hover:border-[var(--hf-border-strong)] hover:shadow-md"
              >
                {/* Brand accent ribbon */}
                <div className="h-1.5 w-full" style={{ backgroundColor: form.themeAccent }} />

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      data-testid={`heyform-status-toggle-${form.id}`}
                      onClick={() => onToggleStatus(form.id)}
                      title="Click to toggle Active / Draft status"
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-opacity hover:opacity-80 ${
                        form.status === 'active'
                          ? 'bg-[var(--hf-green)]/12 text-[var(--hf-green)]'
                          : 'bg-[var(--hf-amber)]/14 text-[var(--hf-amber)]'
                      }`}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor:
                            form.status === 'active' ? 'var(--hf-green)' : 'var(--hf-amber)',
                        }}
                      />
                      <span>{form.status === 'active' ? 'Active' : 'Draft'}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid={`heyform-duplicate-form-${form.id}`}
                        onClick={() => onDuplicateForm(form.id)}
                        aria-label={`Duplicate ${form.title}`}
                        title="Duplicate form"
                        className="rounded-md p-1.5 text-[var(--hf-muted)] hover:bg-[var(--hf-surface-subtle)] hover:text-[var(--hf-text)]"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        data-testid={`heyform-delete-form-${form.id}`}
                        onClick={() => onDeleteForm(form.id)}
                        aria-label={`Delete ${form.title}`}
                        title="Delete form"
                        className="rounded-md p-1.5 text-[var(--hf-muted)] hover:bg-[var(--hf-red)]/10 hover:text-[var(--hf-red)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenBuilder(form.id)}
                    className="mt-3 text-left"
                  >
                    <h2 className="text-base font-bold leading-snug group-hover:text-[var(--hf-brand)]">
                      {form.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--hf-muted)]">
                      {form.description || 'No description added yet.'}
                    </p>
                  </button>

                  {/* Metrics Row */}
                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-2.5 text-center">
                    <div>
                      <p className="tabular-nums text-sm font-bold">{stats?.totalResponses ?? 0}</p>
                      <p className="text-[10px] font-medium text-[var(--hf-muted)]">Responses</p>
                    </div>
                    <div className="border-x border-[var(--hf-border)]">
                      <p className="tabular-nums text-sm font-bold">
                        {stats && stats.totalResponses > 0 ? `${stats.completionRate}%` : '—'}
                      </p>
                      <p className="text-[10px] font-medium text-[var(--hf-muted)]">Completion</p>
                    </div>
                    <div>
                      <p className="tabular-nums text-sm font-bold">{questionCount}</p>
                      <p className="text-[10px] font-medium text-[var(--hf-muted)]">Questions</p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--hf-muted)]">
                    <span>Updated {formatShortDate(form.updatedAt)}</span>
                    {stats?.primaryNps && (
                      <span className="tabular-nums rounded bg-[var(--hf-brand)]/10 px-1.5 py-0.5 font-semibold text-[var(--hf-brand)]">
                        NPS {stats.primaryNps.score >= 0 ? `+${stats.primaryNps.score}` : stats.primaryNps.score}
                      </span>
                    )}
                  </div>

                  {/* Primary Card Actions */}
                  <div className="mt-4 flex items-center gap-2 border-t border-[var(--hf-border)] pt-3.5">
                    <button
                      type="button"
                      data-testid={`heyform-open-builder-${form.id}`}
                      onClick={() => onOpenBuilder(form.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Build</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`heyform-open-runner-${form.id}`}
                      onClick={() => onOpenRunner(form.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                      style={{ backgroundColor: form.themeAccent }}
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>Run</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`heyform-open-responses-${form.id}`}
                      onClick={() => onOpenResponses(form.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
                    >
                      <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Insights</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}

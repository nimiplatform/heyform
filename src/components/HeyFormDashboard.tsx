import { useEffect, useState } from 'react';
import {
  ClipboardList,
  Download,
  ExternalLink,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  buildSubmissionsCsv,
  deleteHeyFormSubmissions,
  fetchHeyFormSubmissions,
  trashOrDeleteHeyForm,
} from '../heyform/api';
import type {
  HeyFormConnectionInfo,
  HeyFormLiveSnapshot,
  HeyFormSubmission,
  HeyFormSummary,
} from '../heyform/types';

interface HeyFormDashboardProps {
  readonly connection: HeyFormConnectionInfo;
  readonly snapshot: HeyFormLiveSnapshot | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly destructiveUnlocked: boolean;
  readonly onRefresh: (projectId?: string | null) => Promise<void>;
  readonly onToggleDestructiveUnlock: (next: boolean) => Promise<void>;
  readonly onDisconnect: () => Promise<void>;
  readonly onOpenAi: (form: HeyFormSummary | null, submissions: readonly HeyFormSubmission[]) => void;
}

export function HeyFormDashboard({
  connection,
  snapshot,
  loading,
  error,
  destructiveUnlocked,
  onRefresh,
  onToggleDestructiveUnlock,
  onDisconnect,
  onOpenAi,
}: HeyFormDashboardProps) {
  const [selectedForm, setSelectedForm] = useState<HeyFormSummary | null>(null);
  const [submissions, setSubmissions] = useState<readonly HeyFormSubmission[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const activeForm = selectedForm ?? snapshot?.forms[0] ?? null;

  useEffect(() => {
    if (!activeForm) {
      setSubmissions([]);
      return;
    }
    let cancelled = false;
    setLoadingSubs(true);
    void fetchHeyFormSubmissions(connection.proxyBaseUrl, connection.authMode, activeForm.id)
      .then((res) => {
        if (!cancelled) setSubmissions(res.submissions);
      })
      .catch((err) => {
        if (!cancelled) {
          setActionError(err instanceof Error ? err.message : 'Failed to load submissions.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSubs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeForm?.id, connection.authMode, connection.proxyBaseUrl]);

  const handleExportCsv = () => {
    if (!activeForm) return;
    const csv = buildSubmissionsCsv(activeForm.name, submissions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeForm.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-submissions.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setActionNotice(`Exported ${submissions.length} live submission(s) to CSV.`);
  };

  const handleDeleteForm = async () => {
    if (!activeForm) return;
    if (!destructiveUnlocked) {
      setActionError('Blocked: unlock destructive actions in the safety bar first.');
      return;
    }
    if (!window.confirm(`Permanently trash/delete form "${activeForm.name}" on HeyForm?`)) return;
    setActionError(null);
    try {
      await trashOrDeleteHeyForm(connection.proxyBaseUrl, connection.authMode, activeForm.id);
      setActionNotice(`Form "${activeForm.name}" removed on HeyForm.`);
      setSelectedForm(null);
      await onRefresh(snapshot?.activeProjectId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete form.');
    }
  };

  const handleDeleteSubmission = async (submissionId: string) => {
    if (!activeForm) return;
    if (!destructiveUnlocked) {
      setActionError('Blocked: unlock destructive actions in the safety bar first.');
      return;
    }
    if (!window.confirm(`Permanently delete submission ${submissionId}?`)) return;
    setActionError(null);
    try {
      await deleteHeyFormSubmissions(connection.proxyBaseUrl, activeForm.id, [submissionId]);
      setSubmissions((prev) => prev.filter((s) => s.id !== submissionId));
      setActionNotice(`Deleted submission ${submissionId}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete submission.');
    }
  };

  const allProjects = snapshot?.workspaces.flatMap((w) =>
    w.projects.map((p) => ({ ...p, workspaceName: w.name })),
  ) ?? [];

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-4 text-slate-900 dark:bg-[#090d16] dark:text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold">HeyForm · {connection.label}</h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {connection.serverOrigin} · {connection.authMode === 'api-key' ? 'REST v1' : 'GraphQL Cookie'}
                {snapshot?.accountName ? ` · ${snapshot.accountName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allProjects.length > 1 && (
              <select
                aria-label="HeyForm Project"
                value={snapshot?.activeProjectId ?? ''}
                onChange={(e) => {
                  setSelectedForm(null);
                  void onRefresh(e.target.value);
                }}
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {allProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.workspaceName} / {p.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void onRefresh(snapshot?.activeProjectId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAi(activeForm, submissions)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Insights</span>
            </button>
            <button
              type="button"
              onClick={() => void onDisconnect()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-rose-500/10 hover:text-rose-600 dark:border-slate-700 dark:text-slate-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Disconnect</span>
            </button>
          </div>
        </header>

        {/* Fail-Closed Safety Guard Bar */}
        <section
          aria-label="Destructive Action Safety Guard"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-xs ${
            destructiveUnlocked
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {destructiveUnlocked ? (
              <ShieldAlert className="h-4 w-4 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 shrink-0" />
            )}
            <span>
              {destructiveUnlocked
                ? 'Destructive Actions UNLOCKED — form trash/delete and submission deletion still require explicit per-action confirmation.'
                : 'Read-Only Mode (Fail-Closed) — REST & GraphQL form/submission deletions are blocked in the Electron proxy.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void onToggleDestructiveUnlock(!destructiveUnlocked)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-current/25 px-3 py-1 font-semibold hover:bg-black/5 dark:hover:bg-white/5"
          >
            {destructiveUnlocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            <span>{destructiveUnlocked ? 'Relock Read-Only' : 'Unlock Destructive Guard'}</span>
          </button>
        </section>

        {(error || actionError) && (
          <div role="alert" className="rounded-2xl bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            {actionError || error}
          </div>
        )}
        {actionNotice && (
          <div role="status" className="rounded-2xl bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
            {actionNotice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.5fr]">
          {/* Forms List */}
          <section className="space-y-2 rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Forms ({snapshot?.forms.length ?? 0})
            </h2>
            {(snapshot?.forms ?? []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No forms found in this project.</p>
            ) : (
              snapshot!.forms.map((form) => (
                <button
                  key={form.id}
                  type="button"
                  onClick={() => setSelectedForm(form)}
                  className={`flex w-full items-center justify-between rounded-2xl border p-3.5 text-left text-xs transition ${
                    activeForm?.id === form.id
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div>
                    <div className="font-bold">{form.name}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500">{form.id}</div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold dark:bg-slate-800">
                    {form.submissionCount} responses
                  </span>
                </button>
              ))
            )}
          </section>

          {/* Submissions & Form Inspector */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            {activeForm ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold">{activeForm.name}</h2>
                    <p className="text-xs text-slate-500">
                      Public Form URL: {connection.serverUrl}/f/{activeForm.id}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void window.heyformNimiHost?.openPublicForm(
                          `${connection.serverUrl}/f/${activeForm.id}`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open Public URL</span>
                    </button>
                    <button
                      type="button"
                      disabled={submissions.length === 0}
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-45"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      disabled={!destructiveUnlocked}
                      onClick={() => void handleDeleteForm()}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-600 disabled:opacity-40 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Trash/Delete</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Live Submissions ({submissions.length})
                  </div>
                  {loadingSubs ? (
                    <p className="py-6 text-center text-xs text-slate-500">Loading submissions…</p>
                  ) : submissions.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No submissions recorded for this form yet. Open the Public URL on another
                      browser/device to submit a response.
                    </p>
                  ) : (
                    submissions.map((sub) => (
                      <article
                        key={sub.id}
                        className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-slate-500">ID: {sub.id}</span>
                          {connection.authMode === 'cookie' && (
                            <button
                              type="button"
                              disabled={!destructiveUnlocked}
                              onClick={() => void handleDeleteSubmission(sub.id)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-rose-600 disabled:opacity-35"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                        <dl className="mt-2 space-y-1.5">
                          {sub.answers.map((ans) => (
                            <div key={ans.id} className="grid grid-cols-[140px_1fr] gap-2">
                              <dt className="font-semibold text-slate-600 dark:text-slate-400">
                                {ans.title}
                              </dt>
                              <dd className="text-slate-900 dark:text-slate-100">
                                {ans.value || '—'}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </article>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <p className="py-12 text-center text-xs text-slate-500">
                Select a form to inspect its live submissions and export CSV.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

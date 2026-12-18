import {
  ArrowLeft,
  BarChart3,
  Clock,
  Download,
  Edit3,
  Eye,
  FileJson,
  Play,
  Search,
  Sparkles,
  Star,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeFormAnalytics, formatDurationCompact } from '../heyform/analytics';
import { formatAnswerForDisplay, generateResponsesCsv } from '../heyform/engine';
import { FIELD_TYPE_MAP, type FormResponse, type FormSchema } from '../heyform/types';

export interface ResponsesViewProps {
  readonly form: FormSchema;
  readonly responses: readonly FormResponse[];
  readonly onDeleteResponse: (responseId: string) => void;
  readonly onBackToDashboard: () => void;
  readonly onOpenBuilder: () => void;
  readonly onOpenRunner: () => void;
  readonly onOpenSynthesizer: () => void;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ResponsesView({
  form,
  responses,
  onDeleteResponse,
  onBackToDashboard,
  onOpenBuilder,
  onOpenRunner,
  onOpenSynthesizer,
}: ResponsesViewProps) {
  const [subTab, setSubTab] = useState<'insights' | 'table'>('insights');
  const [search, setSearch] = useState('');
  const [inspectedResponse, setInspectedResponse] = useState<FormResponse | null>(null);

  const formResponses = useMemo(
    () =>
      responses
        .filter((r) => r.formId === form.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    [responses, form.id],
  );

  const analytics = useMemo(
    () => computeFormAnalytics(form, formResponses),
    [form, formResponses],
  );

  const answerableFields = useMemo(
    () => form.fields.filter((f) => f.type !== 'statement'),
    [form.fields],
  );

  const filteredResponses = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return formResponses;
    return formResponses.filter((resp) => {
      if (resp.id.toLowerCase().includes(needle)) return true;
      return answerableFields.some((field) =>
        formatAnswerForDisplay(field, resp.answers[field.id]).toLowerCase().includes(needle),
      );
    });
  }, [formResponses, answerableFields, search]);

  const slug = form.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'form';

  const handleExportCsv = () => {
    const csv = generateResponsesCsv(form, formResponses);
    downloadBlob(csv, `${slug}-responses.csv`, 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        form: {
          id: form.id,
          title: form.title,
          status: form.status,
          fields: form.fields,
        },
        responses: formResponses,
      },
      null,
      2,
    );
    downloadBlob(payload, `${slug}-responses.json`, 'application/json;charset=utf-8');
  };

  return (
    <div data-testid="heyform-responses-view" className="min-h-[calc(100vh-56px)]">
      {/* Studio Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hf-border)] bg-[var(--hf-surface)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--hf-muted)] hover:bg-[var(--hf-surface-subtle)] hover:text-[var(--hf-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Forms</span>
          </button>
          <span className="text-[var(--hf-border-strong)]">/</span>
          <span className="truncate text-sm font-bold">{form.title}</span>
        </div>

        <div className="flex items-center rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={onOpenBuilder}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[var(--hf-muted)] hover:text-[var(--hf-text)]"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Build</span>
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--hf-surface)] px-3 py-1 text-[var(--hf-text)] shadow-2xs"
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Responses ({formResponses.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="heyform-synthesize-ai-btn"
            onClick={onOpenSynthesizer}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border-strong)] bg-[var(--hf-surface)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--hf-brand)]" aria-hidden="true" />
            <span>Synthesize with AI</span>
          </button>
          <button
            type="button"
            data-testid="heyform-responses-collect-btn"
            onClick={onOpenRunner}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
            style={{ backgroundColor: form.themeAccent }}
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>Collect Response</span>
          </button>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* KPI Strip */}
        <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div
            data-testid="heyform-responses-kpi-total"
            className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4"
          >
            <p className="text-xs font-medium text-[var(--hf-muted)]">Total Responses</p>
            <p className="tabular-nums mt-1 text-2xl font-bold">{analytics.totalResponses}</p>
          </div>
          <div
            data-testid="heyform-responses-kpi-completion"
            className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4"
          >
            <p className="text-xs font-medium text-[var(--hf-muted)]">Completion Rate</p>
            <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--hf-green)]">
              {analytics.totalResponses > 0 ? `${analytics.completionRate}%` : '—'}
            </p>
          </div>
          <div
            data-testid="heyform-responses-kpi-duration"
            className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4"
          >
            <p className="text-xs font-medium text-[var(--hf-muted)]">Avg. Completion Time</p>
            <p className="tabular-nums mt-1 flex items-center gap-1.5 text-2xl font-bold">
              <Clock className="h-5 w-5 text-[var(--hf-muted)]" aria-hidden="true" />
              <span>
                {analytics.totalResponses > 0
                  ? formatDurationCompact(analytics.avgDurationSeconds)
                  : '—'}
              </span>
            </p>
          </div>
          <div
            data-testid="heyform-responses-kpi-nps"
            className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4"
          >
            {analytics.primaryNps ? (
              <>
                <p className="text-xs font-medium text-[var(--hf-muted)]">Net Promoter Score</p>
                <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--hf-brand)]">
                  {analytics.primaryNps.score >= 0
                    ? `+${analytics.primaryNps.score}`
                    : analytics.primaryNps.score}
                </p>
              </>
            ) : analytics.averageRating !== null ? (
              <>
                <p className="text-xs font-medium text-[var(--hf-muted)]">Average Star Rating</p>
                <p className="tabular-nums mt-1 flex items-center gap-1 text-2xl font-bold text-[var(--hf-amber)]">
                  <Star className="h-5 w-5 fill-current" aria-hidden="true" />
                  <span>{analytics.averageRating}</span>
                </p>
              </>
            ) : (
              <>
                <p className="text-xs font-medium text-[var(--hf-muted)]">Latest Submission</p>
                <p className="mt-1.5 text-sm font-bold">
                  {analytics.latestSubmittedAt
                    ? formatDateTime(analytics.latestSubmittedAt)
                    : 'No submissions yet'}
                </p>
              </>
            )}
          </div>
        </section>

        {/* Sub-tab Switcher & Export Bar */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] p-0.5 text-xs font-semibold">
            <button
              type="button"
              data-testid="heyform-responses-tab-insights"
              onClick={() => setSubTab('insights')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 transition-colors ${
                subTab === 'insights'
                  ? 'bg-[var(--hf-brand)] text-white'
                  : 'text-[var(--hf-muted)] hover:text-[var(--hf-text)]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Insights &amp; Charts</span>
            </button>
            <button
              type="button"
              data-testid="heyform-responses-tab-table"
              onClick={() => setSubTab('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 transition-colors ${
                subTab === 'table'
                  ? 'bg-[var(--hf-brand)] text-white'
                  : 'text-[var(--hf-muted)] hover:text-[var(--hf-text)]'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Responses Table</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              data-testid="heyform-export-csv-btn"
              disabled={formResponses.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-3 py-1.5 font-semibold hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              data-testid="heyform-export-json-btn"
              disabled={formResponses.length === 0}
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-3 py-1.5 font-semibold hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)] disabled:opacity-40"
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>

        {/* Empty State */}
        {formResponses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--hf-border-strong)] bg-[var(--hf-surface)] px-6 py-14 text-center">
            <BarChart3 className="mx-auto h-10 w-10 text-[var(--hf-muted)] opacity-55" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold">No responses recorded yet</h2>
            <p className="mt-1 text-sm text-[var(--hf-muted)]">
              Open the interactive runner to preview your form and record your first response.
            </p>
            <button
              type="button"
              onClick={onOpenRunner}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white"
              style={{ backgroundColor: form.themeAccent }}
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Launch Runner</span>
            </button>
          </div>
        ) : subTab === 'insights' ? (
          /* INSIGHTS & DISTRIBUTION CHARTS */
          <div
            data-testid="heyform-insights-grid"
            className="grid grid-cols-1 gap-4 lg:grid-cols-2"
          >
            {analytics.fieldInsights.map((insight, index) => {
              const meta = FIELD_TYPE_MAP[insight.field.type];
              return (
                <article
                  key={insight.field.id}
                  data-testid={`heyform-insight-card-${insight.field.id}`}
                  className="rounded-2xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span
                        className="inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold"
                        style={{ backgroundColor: meta.badgeBg, color: meta.badgeText }}
                      >
                        Q{index + 1} · {meta.shortLabel}
                      </span>
                      <h3 className="mt-2 text-sm font-bold leading-snug">
                        {insight.field.title}
                      </h3>
                    </div>
                    <span className="tabular-nums shrink-0 text-xs font-medium text-[var(--hf-muted)]">
                      {insight.answeredCount} answered ({insight.responseRate}%)
                    </span>
                  </div>

                  {/* Categorical horizontal bars */}
                  {insight.kind === 'categorical' && (
                    <div className="mt-4 space-y-2.5">
                      {insight.buckets.map((bucket) => (
                        <div key={bucket.label}>
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="truncate font-medium">{bucket.label}</span>
                            <span className="tabular-nums shrink-0 font-semibold text-[var(--hf-muted)]">
                              {bucket.count} ({bucket.percentage}%)
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--hf-surface-subtle)]">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${bucket.percentage}%`,
                                backgroundColor: form.themeAccent,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Rating & Opinion Scale histogram */}
                  {insight.kind === 'scale' && (
                    <div className="mt-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                          <span className="tabular-nums text-2xl font-bold">
                            {insight.average ?? '—'}
                          </span>
                          <span className="text-xs text-[var(--hf-muted)]">
                            avg out of{' '}
                            {insight.field.type === 'rating'
                              ? (insight.field.ratingMax ?? 5)
                              : (insight.field.scaleMax ?? 10)}
                          </span>
                        </div>

                        {insight.nps && (
                          <div className="flex items-center gap-2 text-[11px] font-semibold">
                            <span className="rounded bg-[var(--hf-green)]/12 px-2 py-0.5 text-[var(--hf-green)]">
                              Promoters: {insight.nps.promoters}
                            </span>
                            <span className="rounded bg-[var(--hf-amber)]/14 px-2 py-0.5 text-[var(--hf-amber)]">
                              Passives: {insight.nps.passives}
                            </span>
                            <span className="rounded bg-[var(--hf-red)]/12 px-2 py-0.5 text-[var(--hf-red)]">
                              Detractors: {insight.nps.detractors}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex h-28 items-end gap-1.5 rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-3 pt-4 pb-2">
                        {insight.buckets.map((bucket) => {
                          const maxCount = Math.max(
                            1,
                            ...insight.buckets.map((b) => b.count),
                          );
                          const barPct = Math.round((bucket.count / maxCount) * 100);
                          return (
                            <div
                              key={bucket.label}
                              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                              title={`Score ${bucket.label}: ${bucket.count} responses (${bucket.percentage}%)`}
                            >
                              <span className="tabular-nums text-[10px] font-semibold text-[var(--hf-muted)]">
                                {bucket.count > 0 ? bucket.count : ''}
                              </span>
                              <div className="flex w-full flex-1 items-end">
                                <div
                                  className="w-full rounded-t-md transition-all"
                                  style={{
                                    height: `${bucket.count > 0 ? Math.max(12, barPct) : 4}%`,
                                    backgroundColor:
                                      bucket.count > 0
                                        ? form.themeAccent
                                        : 'var(--hf-border)',
                                  }}
                                />
                              </div>
                              <span className="tabular-nums text-[10px] font-bold text-[var(--hf-muted)]">
                                {bucket.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Numeric summary */}
                  {insight.kind === 'numeric' && (
                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-3 text-center">
                      <div>
                        <p className="text-[11px] text-[var(--hf-muted)]">Min</p>
                        <p className="tabular-nums text-base font-bold">{insight.min ?? '—'}</p>
                      </div>
                      <div className="border-x border-[var(--hf-border)]">
                        <p className="text-[11px] text-[var(--hf-muted)]">Average</p>
                        <p className="tabular-nums text-base font-bold text-[var(--hf-brand)]">
                          {insight.average ?? '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[var(--hf-muted)]">Max</p>
                        <p className="tabular-nums text-base font-bold">{insight.max ?? '—'}</p>
                      </div>
                    </div>
                  )}

                  {/* Text / Email / Date recent answers */}
                  {insight.kind === 'text' && (
                    <ul className="mt-4 max-h-52 space-y-2 overflow-y-auto pr-1">
                      {insight.recentTexts.length === 0 ? (
                        <li className="text-xs text-[var(--hf-muted)]">No text answers yet.</li>
                      ) : (
                        insight.recentTexts.map((item) => (
                          <li
                            key={item.responseId}
                            className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-3 py-2 text-xs leading-relaxed"
                          >
                            <p>{item.text}</p>
                            <span className="mt-1 block text-[10px] text-[var(--hf-muted)]">
                              {formatDateTime(item.submittedAt)}
                            </span>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          /* RESPONSES TABLE */
          <div className="space-y-3">
            <div className="relative max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--hf-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="heyform-responses-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter responses by any answer text..."
                aria-label="Filter responses"
                className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] py-2 pr-3 pl-9 text-xs focus:border-[var(--hf-brand)] focus:outline-none"
              />
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[var(--hf-border)] bg-[var(--hf-surface)]">
              <table
                data-testid="heyform-responses-table"
                className="w-full border-collapse text-left text-xs"
              >
                <thead>
                  <tr className="border-b border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] text-[11px] font-bold text-[var(--hf-muted)]">
                    <th className="px-3.5 py-3">Submitted</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Time</th>
                    {answerableFields.map((field) => (
                      <th key={field.id} className="max-w-[220px] truncate px-3 py-3">
                        {field.title}
                      </th>
                    ))}
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hf-border)]">
                  {filteredResponses.map((resp) => (
                    <tr
                      key={resp.id}
                      data-testid={`heyform-response-row-${resp.id}`}
                      className="hover:bg-[var(--hf-surface-subtle)]/70"
                    >
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-medium">
                        {formatDateTime(resp.submittedAt)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            resp.completed
                              ? 'bg-[var(--hf-green)]/12 text-[var(--hf-green)]'
                              : 'bg-[var(--hf-amber)]/14 text-[var(--hf-amber)]'
                          }`}
                        >
                          {resp.completed ? 'Completed' : 'Partial'}
                        </span>
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-3 py-2.5 text-[var(--hf-muted)]">
                        {formatDurationCompact(resp.durationSeconds)}
                      </td>
                      {answerableFields.map((field) => (
                        <td
                          key={field.id}
                          className="max-w-[220px] truncate px-3 py-2.5"
                          title={formatAnswerForDisplay(field, resp.answers[field.id])}
                        >
                          {formatAnswerForDisplay(field, resp.answers[field.id])}
                        </td>
                      ))}
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setInspectedResponse(resp)}
                            aria-label="Inspect full response"
                            title="Inspect response"
                            className="rounded p-1 text-[var(--hf-muted)] hover:bg-[var(--hf-surface)] hover:text-[var(--hf-brand)]"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            data-testid={`heyform-response-delete-${resp.id}`}
                            onClick={() => onDeleteResponse(resp.id)}
                            aria-label="Delete response"
                            title="Delete response"
                            className="rounded p-1 text-[var(--hf-muted)] hover:bg-[var(--hf-red)]/10 hover:text-[var(--hf-red)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Single Response Detail Modal */}
      {inspectedResponse && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hf-resp-detail-title"
            data-testid="heyform-response-detail-modal"
            className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-[var(--hf-border)] bg-[var(--hf-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--hf-border)] px-5 py-3.5">
              <div>
                <h2 id="hf-resp-detail-title" className="text-sm font-bold">
                  Submission Details
                </h2>
                <p className="text-[11px] text-[var(--hf-muted)]">
                  {formatDateTime(inspectedResponse.submittedAt)} ·{' '}
                  {formatDurationCompact(inspectedResponse.durationSeconds)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedResponse(null)}
                aria-label="Close submission details"
                className="rounded-md p-1.5 text-[var(--hf-muted)] hover:bg-[var(--hf-surface-subtle)] hover:text-[var(--hf-text)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <dl className="flex-1 space-y-3 overflow-y-auto p-5 text-xs">
              {answerableFields.map((field) => (
                <div
                  key={field.id}
                  className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-3"
                >
                  <dt className="font-semibold text-[var(--hf-muted)]">{field.title}</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-sm font-medium">
                    {formatAnswerForDisplay(field, inspectedResponse.answers[field.id])}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}

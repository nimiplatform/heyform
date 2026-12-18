import {
  Check,
  ClipboardCopy,
  FileBarChart2,
  PlusCircle,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FIELD_TYPE_MAP, type FormResponse, type FormSchema } from '../heyform/types';
import {
  materializeGeneratedForm,
  SLOT_FORM_ARCHITECT,
  streamGenerateForm,
  streamSynthesizeResponses,
  type GeneratedFormDraft,
  type GeneratedFormLength,
} from '../nimi/architect';

export type AiArchitectTab = 'generate' | 'synthesize';

export interface AiArchitectDrawerProps {
  readonly open: boolean;
  readonly initialTab?: AiArchitectTab;
  readonly initialFormId?: string | null;
  readonly forms: readonly FormSchema[];
  readonly responses: readonly FormResponse[];
  readonly onClose: () => void;
  readonly onCreateGeneratedForm: (form: FormSchema) => void;
}

const SAMPLE_GOAL_PROMPTS = [
  'Post-conference speaker feedback survey with NPS and session ratings',
  'Quarterly remote employee engagement pulse with work-life balance scale and open suggestions',
  'SaaS beta onboarding questionnaire to capture role, use case, and top feature requests',
];

export function AiArchitectDrawer({
  open,
  initialTab = 'generate',
  initialFormId,
  forms,
  responses,
  onClose,
  onCreateGeneratedForm,
}: AiArchitectDrawerProps) {
  const [tab, setTab] = useState<AiArchitectTab>(initialTab);

  // Tab 1: Form Architect
  const [goalPrompt, setGoalPrompt] = useState('');
  const [formLength, setFormLength] = useState<GeneratedFormLength>('standard');
  const [genBusy, setGenBusy] = useState(false);
  const [genRawStream, setGenRawStream] = useState('');
  const [draft, setDraft] = useState<GeneratedFormDraft | null>(null);

  // Tab 2: Response Synthesizer
  const [synthFormId, setSynthFormId] = useState<string>(
    initialFormId ?? forms[0]?.id ?? '',
  );
  const [synthFocus, setSynthFocus] = useState('');
  const [synthBusy, setSynthBusy] = useState(false);
  const [synthOutput, setSynthOutput] = useState('');
  const [copied, setCopied] = useState(false);

  const [errorMessage, setErrorMessage] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const anyBusy = genBusy || synthBusy;

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setErrorMessage('');
      if (initialFormId && forms.some((f) => f.id === initialFormId)) {
        setSynthFormId(initialFormId);
      } else if (!forms.some((f) => f.id === synthFormId)) {
        setSynthFormId(forms[0]?.id ?? '');
      }
    }
  }, [open, initialTab, initialFormId, forms, synthFormId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.activeElement?.tagName.toUpperCase() === 'NIMI-SHELL') return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const stopActive = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const selectedSynthForm = useMemo(
    () => forms.find((f) => f.id === synthFormId) ?? forms[0] ?? null,
    [forms, synthFormId],
  );

  const selectedSynthResponses = useMemo(
    () => (selectedSynthForm ? responses.filter((r) => r.formId === selectedSynthForm.id) : []),
    [responses, selectedSynthForm],
  );

  if (!open) return null;

  const handleGenerateForm = async () => {
    if (!goalPrompt.trim()) return;
    stopActive();
    const controller = new AbortController();
    abortRef.current = controller;
    setGenBusy(true);
    setErrorMessage('');
    setGenRawStream('');
    setDraft(null);

    const outcome = await streamGenerateForm({
      goalPrompt,
      length: formLength,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => setGenRawStream(accumulated),
    });

    if (abortRef.current === controller) abortRef.current = null;
    setGenBusy(false);

    if (outcome.status === 'connection-required' || outcome.status === 'cancelled') {
      return;
    }
    if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
      return;
    }
    setDraft(outcome.draft);
  };

  const handleCreateDraftForm = () => {
    if (!draft) return;
    const created = materializeGeneratedForm(draft);
    onCreateGeneratedForm(created);
    setDraft(null);
    setGoalPrompt('');
    onClose();
  };

  const handleSynthesize = async () => {
    if (!selectedSynthForm) return;
    stopActive();
    const controller = new AbortController();
    abortRef.current = controller;
    setSynthBusy(true);
    setErrorMessage('');
    setSynthOutput('');
    setCopied(false);

    const outcome = await streamSynthesizeResponses({
      form: selectedSynthForm,
      responses: selectedSynthResponses,
      focusPrompt: synthFocus.trim() || undefined,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => setSynthOutput(accumulated),
    });

    if (abortRef.current === controller) abortRef.current = null;
    setSynthBusy(false);

    if (outcome.status === 'connection-required' || outcome.status === 'cancelled') {
      return;
    }
    if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
      return;
    }
    setSynthOutput(outcome.synthesis);
  };

  const handleCopySynthesis = async () => {
    if (!synthOutput) return;
    try {
      await navigator.clipboard.writeText(synthOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable in restricted browser/test context
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="heyform-ai-drawer-title"
        data-testid="heyform-ai-drawer"
        className="flex h-full w-full max-w-xl flex-col border-l border-[var(--hf-border)] bg-[var(--hf-surface)] shadow-2xl"
      >
        {/* Header with the single on-demand <nimi-model-pill> */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hf-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--hf-brand)]" aria-hidden="true" />
            <h2 id="heyform-ai-drawer-title" className="text-sm font-bold">
              AI Form Architect &amp; Response Synthesizer
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <nimi-model-pill slot-id={SLOT_FORM_ARCHITECT} />
            <button
              type="button"
              data-testid="heyform-ai-close-btn"
              onClick={() => {
                stopActive();
                onClose();
              }}
              aria-label="Close AI Form Architect"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--hf-muted)] hover:bg-[var(--hf-surface-subtle)] hover:text-[var(--hf-text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Drawer Tabs */}
        <div className="flex border-b border-[var(--hf-border)] px-4 pt-2">
          <button
            type="button"
            data-testid="heyform-ai-tab-generate"
            onClick={() => {
              setErrorMessage('');
              setTab('generate');
            }}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
              tab === 'generate'
                ? 'border-[var(--hf-brand)] text-[var(--hf-brand)]'
                : 'border-transparent text-[var(--hf-muted)] hover:text-[var(--hf-text)]'
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Generate Form</span>
          </button>
          <button
            type="button"
            data-testid="heyform-ai-tab-synthesize"
            onClick={() => {
              setErrorMessage('');
              setTab('synthesize');
            }}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
              tab === 'synthesize'
                ? 'border-[var(--hf-brand)] text-[var(--hf-brand)]'
                : 'border-transparent text-[var(--hf-muted)] hover:text-[var(--hf-text)]'
            }`}
          >
            <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Synthesize Responses</span>
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          <p className="rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-3 py-2 text-[11px] text-[var(--hf-muted)]">
            AI generation runs on demand through your selected Nimi Runtime model. Review generated
            questions and response syntheses before publishing or sharing.
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--hf-red)]/40 bg-[var(--hf-red)]/10 px-3 py-2 font-medium text-[var(--hf-red)]"
            >
              {errorMessage}
            </div>
          )}

          {tab === 'generate' && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="hf-ai-goal"
                  className="mb-1.5 block font-semibold text-[var(--hf-muted)]"
                >
                  Describe the survey or form you want to build
                </label>
                <textarea
                  id="hf-ai-goal"
                  data-testid="heyform-ai-goal-input"
                  rows={3}
                  value={goalPrompt}
                  onChange={(e) => setGoalPrompt(e.target.value)}
                  placeholder='e.g. "Post-conference speaker feedback survey with NPS and session ratings"'
                  className="w-full rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-3 text-xs leading-relaxed focus:border-[var(--hf-brand)] focus:outline-none"
                />

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SAMPLE_GOAL_PROMPTS.map((sample, idx) => (
                    <button
                      key={sample}
                      type="button"
                      data-testid={`heyform-ai-sample-prompt-${idx}`}
                      onClick={() => setGoalPrompt(sample)}
                      className="rounded-full border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2.5 py-1 text-[11px] text-[var(--hf-muted)] hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
                    >
                      {sample.length > 48 ? `${sample.slice(0, 48)}…` : sample}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block font-semibold text-[var(--hf-muted)]">
                  Target Form Length
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'concise', label: 'Concise (5–6)' },
                      { id: 'standard', label: 'Standard (7–9)' },
                      { id: 'comprehensive', label: 'Deep (10–12)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormLength(opt.id)}
                      className={`rounded-lg border px-2.5 py-2 text-center font-semibold ${
                        formLength === opt.id
                          ? 'border-[var(--hf-brand)] bg-[var(--hf-brand)]/10 text-[var(--hf-brand)]'
                          : 'border-[var(--hf-border)] text-[var(--hf-muted)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="heyform-ai-generate-btn"
                  disabled={anyBusy || !goalPrompt.trim()}
                  onClick={handleGenerateForm}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--hf-brand)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--hf-brand-hover)] disabled:opacity-45"
                >
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{genBusy ? 'Designing form...' : 'Generate Conversational Form'}</span>
                </button>
                {genBusy && (
                  <button
                    type="button"
                    data-testid="heyform-ai-stop-btn"
                    onClick={stopActive}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--hf-red)] px-3 py-2 text-xs font-semibold text-white"
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                )}
              </div>

              {genBusy && genRawStream && (
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-3 font-mono text-[11px]">
                  {genRawStream}
                </pre>
              )}

              {draft && (
                <div
                  data-testid="heyform-ai-draft-preview"
                  className="space-y-3 rounded-2xl border border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--hf-brand)]">
                        Generated Form Draft · {draft.fields.length} blocks
                      </span>
                      <h3 className="mt-0.5 text-sm font-bold">{draft.title}</h3>
                      <p className="mt-0.5 text-[11px] text-[var(--hf-muted)]">
                        {draft.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="heyform-ai-create-form-btn"
                      onClick={handleCreateDraftForm}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--hf-green)] px-3.5 py-2 text-xs font-bold text-white hover:opacity-90"
                    >
                      <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Create Form</span>
                    </button>
                  </div>

                  <ol className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {draft.fields.map((field, idx) => {
                      const meta = FIELD_TYPE_MAP[field.type];
                      return (
                        <li
                          key={field.id}
                          className="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">
                              {idx + 1}. {field.title}
                              {field.required && (
                                <span className="ml-1 text-[var(--hf-red)]">*</span>
                              )}
                            </span>
                            <span
                              className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{ backgroundColor: meta.badgeBg, color: meta.badgeText }}
                            >
                              {meta.shortLabel}
                            </span>
                          </div>
                          {field.choices && field.choices.length > 0 && (
                            <p className="mt-1 text-[11px] text-[var(--hf-muted)]">
                              Options: {field.choices.map((c) => c.label).join(' · ')}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </div>
          )}

          {tab === 'synthesize' && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="hf-ai-synth-form"
                  className="mb-1.5 block font-semibold text-[var(--hf-muted)]"
                >
                  Select Form to Synthesize ({selectedSynthResponses.length} collected responses)
                </label>
                <select
                  id="hf-ai-synth-form"
                  data-testid="heyform-ai-synth-form-select"
                  value={selectedSynthForm?.id ?? ''}
                  onChange={(e) => setSynthFormId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-3 py-2 text-xs font-medium"
                >
                  {forms.map((f) => {
                    const count = responses.filter((r) => r.formId === f.id).length;
                    return (
                      <option key={f.id} value={f.id}>
                        {f.title} ({count} responses)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label
                  htmlFor="hf-ai-synth-focus"
                  className="mb-1.5 block font-semibold text-[var(--hf-muted)]"
                >
                  Optional focus or lens
                </label>
                <input
                  id="hf-ai-synth-focus"
                  data-testid="heyform-ai-synth-focus-input"
                  type="text"
                  value={synthFocus}
                  onChange={(e) => setSynthFocus(e.target.value)}
                  placeholder="e.g. Highlight top detractor friction points & Q3 quick wins"
                  className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-3 py-2 text-xs"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="heyform-ai-synth-run-btn"
                  disabled={anyBusy || !selectedSynthForm || selectedSynthResponses.length === 0}
                  onClick={handleSynthesize}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--hf-brand)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--hf-brand-hover)] disabled:opacity-45"
                >
                  <FileBarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{synthBusy ? 'Synthesizing themes...' : 'Synthesize Themes & Action Items'}</span>
                </button>
                {synthBusy && (
                  <button
                    type="button"
                    data-testid="heyform-ai-stop-btn"
                    onClick={stopActive}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--hf-red)] px-3 py-2 text-xs font-semibold text-white"
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                )}
              </div>

              {synthOutput && (
                <div className="space-y-2 rounded-2xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--hf-brand)]">
                      AI Synthesis (Review before sharing)
                    </span>
                    <button
                      type="button"
                      data-testid="heyform-ai-copy-synth-btn"
                      onClick={handleCopySynthesis}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--hf-brand)]"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--hf-green)]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="h-3 w-3" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div
                    data-testid="heyform-ai-synth-output"
                    className="max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-3.5 text-xs leading-relaxed"
                  >
                    {synthOutput}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

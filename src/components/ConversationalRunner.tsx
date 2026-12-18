import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  CornerDownLeft,
  RotateCcw,
  Star,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createSubmittedResponse,
  formatAnswerForDisplay,
  getFirstVisibleFieldIndex,
  getQuestionNumberMap,
  isFieldVisible,
  resolveNextStep,
  validateFieldAnswer,
} from '../heyform/engine';
import {
  THANK_YOU_TARGET_ID,
  type AnswerValue,
  type FormResponse,
  type FormSchema,
} from '../heyform/types';

export interface ConversationalRunnerProps {
  readonly form: FormSchema;
  readonly onSubmitResponse: (response: FormResponse) => void;
  readonly onExit: () => void;
  readonly onViewResponses: () => void;
}

export function ConversationalRunner({
  form,
  onSubmitResponse,
  onExit,
  onViewResponses,
}: ConversationalRunnerProps) {
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    getFirstVisibleFieldIndex(form.fields, {}),
  );
  const [history, setHistory] = useState<number[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedResponse, setCompletedResponse] = useState<FormResponse | null>(null);
  const startedAtRef = useRef<number>(Date.now());

  const currentField = form.fields[currentIndex] ?? null;
  const questionNumbers = useMemo(() => getQuestionNumberMap(form.fields), [form.fields]);

  const visibleFieldsCount = useMemo(
    () => form.fields.filter((f) => isFieldVisible(f, answers)).length,
    [form.fields, answers],
  );

  const visibleStepPosition = useMemo(() => {
    let pos = 0;
    for (let i = 0; i <= currentIndex && i < form.fields.length; i += 1) {
      if (isFieldVisible(form.fields[i], answers)) pos += 1;
    }
    return Math.max(1, pos);
  }, [form.fields, currentIndex, answers]);

  const progressPct = completedResponse
    ? 100
    : Math.min(100, Math.round((visibleStepPosition / Math.max(1, visibleFieldsCount)) * 100));

  const nextStepPreview = useMemo(() => {
    if (!currentField) return THANK_YOU_TARGET_ID;
    return resolveNextStep(form.fields, currentIndex, answers);
  }, [form.fields, currentIndex, answers, currentField]);

  const isFinalStep = nextStepPreview === THANK_YOU_TARGET_ID;

  const setFieldAnswer = useCallback(
    (fieldId: string, value: AnswerValue) => {
      setAnswers((prev) => ({ ...prev, [fieldId]: value }));
      setErrorMessage(null);
    },
    [],
  );

  const handleAdvance = useCallback(
    (overrideAnswers?: Record<string, AnswerValue>) => {
      if (!currentField || completedResponse) return;
      const effectiveAnswers = overrideAnswers ?? answers;
      const err = validateFieldAnswer(currentField, effectiveAnswers[currentField.id]);
      if (err) {
        setErrorMessage(err);
        return;
      }

      const next = resolveNextStep(form.fields, currentIndex, effectiveAnswers);
      if (next === THANK_YOU_TARGET_ID) {
        const elapsedSeconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const response = createSubmittedResponse(form, effectiveAnswers, elapsedSeconds);
        onSubmitResponse(response);
        setCompletedResponse(response);
        setErrorMessage(null);
        return;
      }

      setHistory((prev) => [...prev, currentIndex]);
      setCurrentIndex(next);
      setErrorMessage(null);
    },
    [answers, completedResponse, currentField, currentIndex, form, onSubmitResponse],
  );

  const handlePrevious = useCallback(() => {
    if (history.length === 0) return;
    const prevIdx = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setCurrentIndex(prevIdx);
    setErrorMessage(null);
  }, [history]);

  const handleRestart = useCallback(() => {
    setAnswers({});
    setHistory([]);
    setCurrentIndex(getFirstVisibleFieldIndex(form.fields, {}));
    setErrorMessage(null);
    setCompletedResponse(null);
    startedAtRef.current = Date.now();
  }, [form.fields]);

  // Global keyboard shortcuts for HeyForm-style conversational flow
  useEffect(() => {
    if (completedResponse || !currentField) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = typeof target?.tagName === 'string' ? target.tagName.toUpperCase() : '';
      if (tag === 'NIMI-SHELL') return;

      const isTextInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (event.key === 'Enter') {
        if (tag === 'TEXTAREA') {
          if (event.ctrlKey || event.metaKey) {
            event.preventDefault();
            handleAdvance();
          }
          return;
        }
        // Prevent double-trigger if a button is already focused and handling Enter natively
        if (tag === 'BUTTON') return;
        event.preventDefault();
        handleAdvance();
        return;
      }

      if (isTextInput || event.ctrlKey || event.metaKey || event.altKey) return;

      // Yes / No keyboard shortcuts
      if (currentField.type === 'yes_no') {
        const k = event.key.toLowerCase();
        if (k === 'y') {
          event.preventDefault();
          const nextAnswers = { ...answers, [currentField.id]: 'Yes' };
          setAnswers(nextAnswers);
          setErrorMessage(null);
          return;
        }
        if (k === 'n') {
          event.preventDefault();
          const nextAnswers = { ...answers, [currentField.id]: 'No' };
          setAnswers(nextAnswers);
          setErrorMessage(null);
          return;
        }
      }

      // Multiple choice & Checkboxes A/B/C... shortcuts
      if (
        (currentField.type === 'multiple_choice' || currentField.type === 'checkboxes') &&
        currentField.choices &&
        event.key.length === 1 &&
        /[a-z]/i.test(event.key)
      ) {
        const idx = event.key.toUpperCase().charCodeAt(0) - 65;
        const choice = currentField.choices[idx];
        if (choice) {
          event.preventDefault();
          if (currentField.type === 'multiple_choice') {
            setFieldAnswer(currentField.id, choice.label);
          } else {
            const existing = Array.isArray(answers[currentField.id])
              ? [...(answers[currentField.id] as readonly string[])]
              : [];
            const nextList = existing.includes(choice.label)
              ? existing.filter((x) => x !== choice.label)
              : [...existing, choice.label];
            setFieldAnswer(currentField.id, nextList);
          }
        }
        return;
      }

      // Rating & Opinion Scale number shortcuts
      if (currentField.type === 'rating' && /^[1-9]$/.test(event.key)) {
        const val = Number.parseInt(event.key, 10);
        if (val <= (currentField.ratingMax ?? 5)) {
          event.preventDefault();
          setFieldAnswer(currentField.id, val);
        }
        return;
      }
      if (currentField.type === 'opinion_scale' && /^[0-9]$/.test(event.key)) {
        const min = currentField.scaleMin ?? 1;
        const max = currentField.scaleMax ?? 10;
        const val = event.key === '0' && min >= 1 && max === 10 ? 10 : Number.parseInt(event.key, 10);
        if (val >= min && val <= max) {
          event.preventDefault();
          setFieldAnswer(currentField.id, val);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answers, completedResponse, currentField, handleAdvance, setFieldAnswer]);

  const currentValue = currentField ? answers[currentField.id] : undefined;

  return (
    <div
      data-testid="heyform-runner"
      className="fixed inset-0 z-30 flex flex-col bg-[var(--hf-surface)] text-[var(--hf-text)]"
    >
      {/* Top Progress Bar */}
      <div className="h-1.5 w-full bg-[var(--hf-surface-subtle)]">
        <div
          data-testid="heyform-runner-progress-bar"
          className="h-full transition-all duration-300"
          style={{ width: `${progressPct}%`, backgroundColor: form.themeAccent }}
        />
      </div>

      {/* Runner Header */}
      <header className="flex items-center justify-between border-b border-[var(--hf-border)] px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: form.themeAccent }}
          />
          <span className="truncate text-sm font-bold">{form.title}</span>
          {!completedResponse && (
            <span
              data-testid="heyform-runner-step-counter"
              className="tabular-nums rounded-full bg-[var(--hf-surface-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--hf-muted)]"
            >
              {visibleStepPosition} of {visibleFieldsCount}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="heyform-runner-restart-btn"
            onClick={handleRestart}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--hf-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--hf-muted)] hover:text-[var(--hf-text)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            data-testid="heyform-runner-exit-btn"
            onClick={onExit}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--hf-border)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--hf-surface-subtle)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      </header>

      {/* Main Conversational Stage */}
      <main className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 py-10">
        {completedResponse ? (
          <div
            data-testid="heyform-runner-thankyou"
            className="hf-question-enter w-full max-w-xl rounded-3xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-8 text-center shadow-sm sm:p-10"
          >
            <div
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-sm"
              style={{ backgroundColor: form.themeAccent }}
            >
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </div>
            <h1 className="mt-5 text-2xl font-bold">{form.thankYouTitle}</h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--hf-muted)]">
              {form.thankYouMessage}
            </p>

            {/* Recorded summary */}
            <div className="mt-6 rounded-2xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-4 text-left">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--hf-muted)]">
                Saved to local responses ({Object.keys(completedResponse.answers).length} answers)
              </p>
              <dl className="max-h-44 space-y-1.5 overflow-y-auto text-xs">
                {form.fields
                  .filter((f) => f.type !== 'statement' && completedResponse.answers[f.id] !== undefined)
                  .map((field) => (
                    <div key={field.id} className="flex justify-between gap-4 border-b border-[var(--hf-border)]/60 pb-1 last:border-0">
                      <dt className="truncate font-medium text-[var(--hf-muted)]">{field.title}</dt>
                      <dd className="shrink-0 font-semibold">
                        {formatAnswerForDisplay(field, completedResponse.answers[field.id])}
                      </dd>
                    </div>
                  ))}
              </dl>
            </div>

            <div className="mt-7 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                data-testid="heyform-runner-submit-another-btn"
                onClick={handleRestart}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--hf-border-strong)] bg-[var(--hf-surface)] px-4 py-2.5 text-sm font-semibold hover:border-[var(--hf-brand)]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Submit Another Response</span>
              </button>
              <button
                type="button"
                data-testid="heyform-runner-view-responses-btn"
                onClick={onViewResponses}
                className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: form.themeAccent }}
              >
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                <span>View Responses &amp; Insights</span>
              </button>
            </div>
          </div>
        ) : currentField ? (
          <div key={currentField.id} className="hf-question-enter w-full max-w-2xl">
            {/* Question Number & Prompt */}
            <div className="flex items-start gap-3">
              {questionNumbers[currentField.id] !== undefined && (
                <span
                  className="tabular-nums mt-1 inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-2 text-xs font-bold text-white"
                  style={{ backgroundColor: form.themeAccent }}
                >
                  {questionNumbers[currentField.id]}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <h1
                  data-testid="heyform-runner-question-title"
                  className="text-2xl font-bold leading-snug sm:text-3xl"
                >
                  {currentField.title}
                  {currentField.required && (
                    <span className="ml-1 text-[var(--hf-red)]" aria-label="required">
                      *
                    </span>
                  )}
                </h1>
                {currentField.description && (
                  <p className="mt-2.5 text-base text-[var(--hf-muted)]">
                    {currentField.description}
                  </p>
                )}
              </div>
            </div>

            {/* Interactive Input Area */}
            <div className="mt-8">
              {currentField.type === 'short_text' && (
                <input
                  type="text"
                  autoFocus
                  data-testid="heyform-runner-text-input"
                  aria-label={currentField.title}
                  value={typeof currentValue === 'string' ? currentValue : ''}
                  onChange={(e) => setFieldAnswer(currentField.id, e.target.value)}
                  placeholder={currentField.placeholder || 'Type your answer here...'}
                  className="w-full border-b-2 border-[var(--hf-border-strong)] bg-transparent pb-2.5 text-xl focus:outline-none"
                  style={{ borderColor: currentValue ? form.themeAccent : undefined }}
                />
              )}

              {currentField.type === 'email' && (
                <input
                  type="email"
                  autoFocus
                  data-testid="heyform-runner-email-input"
                  aria-label={currentField.title}
                  value={typeof currentValue === 'string' ? currentValue : ''}
                  onChange={(e) => setFieldAnswer(currentField.id, e.target.value)}
                  placeholder={currentField.placeholder || 'name@example.com'}
                  className="w-full border-b-2 border-[var(--hf-border-strong)] bg-transparent pb-2.5 text-xl focus:outline-none"
                  style={{ borderColor: currentValue ? form.themeAccent : undefined }}
                />
              )}

              {currentField.type === 'number' && (
                <input
                  type="number"
                  autoFocus
                  data-testid="heyform-runner-number-input"
                  aria-label={currentField.title}
                  min={currentField.numberMin}
                  max={currentField.numberMax}
                  value={
                    typeof currentValue === 'number'
                      ? String(currentValue)
                      : typeof currentValue === 'string'
                        ? currentValue
                        : ''
                  }
                  onChange={(e) => {
                    const raw = e.target.value;
                    setFieldAnswer(currentField.id, raw === '' ? null : Number(raw));
                  }}
                  placeholder={currentField.placeholder || 'Enter a number'}
                  className="w-full max-w-xs border-b-2 border-[var(--hf-border-strong)] bg-transparent pb-2.5 text-xl tabular-nums focus:outline-none"
                  style={{ borderColor: currentValue !== undefined ? form.themeAccent : undefined }}
                />
              )}

              {currentField.type === 'date' && (
                <input
                  type="date"
                  autoFocus
                  data-testid="heyform-runner-date-input"
                  aria-label={currentField.title}
                  value={typeof currentValue === 'string' ? currentValue : ''}
                  onChange={(e) => setFieldAnswer(currentField.id, e.target.value)}
                  className="rounded-xl border-2 border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] px-4 py-3 text-base focus:outline-none"
                />
              )}

              {currentField.type === 'long_text' && (
                <div>
                  <textarea
                    autoFocus
                    data-testid="heyform-runner-textarea"
                    aria-label={currentField.title}
                    rows={4}
                    value={typeof currentValue === 'string' ? currentValue : ''}
                    onChange={(e) => setFieldAnswer(currentField.id, e.target.value)}
                    placeholder={currentField.placeholder || 'Write your answer here...'}
                    className="w-full rounded-2xl border-2 border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] p-4 text-base leading-relaxed focus:outline-none"
                  />
                  <p className="mt-1.5 text-xs text-[var(--hf-muted)]">
                    Press <strong>Ctrl + Enter</strong> (or click OK) to continue.
                  </p>
                </div>
              )}

              {currentField.type === 'multiple_choice' && (
                <div className="space-y-2.5" role="radiogroup" aria-label={currentField.title}>
                  {(currentField.choices ?? []).map((choice, idx) => {
                    const selected = currentValue === choice.label;
                    const keyBadge = String.fromCharCode(65 + idx);
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`heyform-runner-choice-${idx}`}
                        onClick={() => setFieldAnswer(currentField.id, choice.label)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left text-base font-medium transition-all"
                        style={{
                          borderColor: selected ? form.themeAccent : 'var(--hf-border-strong)',
                          backgroundColor: selected ? `${form.themeAccent}14` : 'var(--hf-surface-subtle)',
                        }}
                      >
                        <span className="flex items-center gap-3">
                          <span
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-bold"
                            style={{
                              borderColor: selected ? form.themeAccent : 'var(--hf-border-strong)',
                              backgroundColor: selected ? form.themeAccent : 'var(--hf-surface)',
                              color: selected ? '#ffffff' : form.themeAccent,
                            }}
                          >
                            {keyBadge}
                          </span>
                          <span>{choice.label}</span>
                        </span>
                        {selected && (
                          <Check className="h-5 w-5 shrink-0" style={{ color: form.themeAccent }} aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {currentField.type === 'checkboxes' && (
                <div className="space-y-2.5" role="group" aria-label={currentField.title}>
                  {(currentField.choices ?? []).map((choice, idx) => {
                    const selectedList = Array.isArray(currentValue)
                      ? (currentValue as readonly string[])
                      : [];
                    const selected = selectedList.includes(choice.label);
                    const keyBadge = String.fromCharCode(65 + idx);
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        role="checkbox"
                        aria-checked={selected}
                        data-testid={`heyform-runner-checkbox-${idx}`}
                        onClick={() => {
                          const next = selected
                            ? selectedList.filter((x) => x !== choice.label)
                            : [...selectedList, choice.label];
                          setFieldAnswer(currentField.id, next);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left text-base font-medium transition-all"
                        style={{
                          borderColor: selected ? form.themeAccent : 'var(--hf-border-strong)',
                          backgroundColor: selected ? `${form.themeAccent}14` : 'var(--hf-surface-subtle)',
                        }}
                      >
                        <span className="flex items-center gap-3">
                          <span
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-bold"
                            style={{
                              borderColor: selected ? form.themeAccent : 'var(--hf-border-strong)',
                              backgroundColor: selected ? form.themeAccent : 'var(--hf-surface)',
                              color: selected ? '#ffffff' : form.themeAccent,
                            }}
                          >
                            {selected ? '✓' : keyBadge}
                          </span>
                          <span>{choice.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {currentField.type === 'yes_no' && (
                <div className="grid max-w-sm grid-cols-2 gap-3">
                  {(
                    [
                      { value: 'Yes', key: 'Y', testId: 'heyform-runner-yes' },
                      { value: 'No', key: 'N', testId: 'heyform-runner-no' },
                    ] as const
                  ).map((opt) => {
                    const selected = currentValue === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        data-testid={opt.testId}
                        aria-pressed={selected}
                        onClick={() => setFieldAnswer(currentField.id, opt.value)}
                        className="flex items-center justify-between rounded-xl border-2 px-4 py-3.5 text-base font-semibold transition-all"
                        style={{
                          borderColor: selected ? form.themeAccent : 'var(--hf-border-strong)',
                          backgroundColor: selected ? `${form.themeAccent}14` : 'var(--hf-surface-subtle)',
                        }}
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border text-xs font-bold"
                            style={{
                              borderColor: selected ? form.themeAccent : 'var(--hf-border-strong)',
                              backgroundColor: selected ? form.themeAccent : 'var(--hf-surface)',
                              color: selected ? '#ffffff' : form.themeAccent,
                            }}
                          >
                            {opt.key}
                          </span>
                          <span>{opt.value}</span>
                        </span>
                        {selected && <Check className="h-4 w-4" style={{ color: form.themeAccent }} aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {currentField.type === 'rating' && (
                <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label={currentField.title}>
                  {Array.from({ length: currentField.ratingMax ?? 5 }, (_, i) => i + 1).map(
                    (star) => {
                      const active = typeof currentValue === 'number' && star <= currentValue;
                      return (
                        <button
                          key={star}
                          type="button"
                          role="radio"
                          aria-checked={currentValue === star}
                          aria-label={`${star} stars`}
                          data-testid={`heyform-runner-rating-${star}`}
                          onClick={() => setFieldAnswer(currentField.id, star)}
                          className="flex h-14 w-14 flex-col items-center justify-center rounded-2xl border-2 transition-all"
                          style={{
                            borderColor: active ? form.themeAccent : 'var(--hf-border-strong)',
                            backgroundColor: active ? `${form.themeAccent}16` : 'var(--hf-surface-subtle)',
                          }}
                        >
                          <Star
                            className="h-6 w-6"
                            style={{
                              color: form.themeAccent,
                              fill: active ? form.themeAccent : 'transparent',
                            }}
                            aria-hidden="true"
                          />
                          <span className="tabular-nums text-[10px] font-bold text-[var(--hf-muted)]">
                            {star}
                          </span>
                        </button>
                      );
                    },
                  )}
                </div>
              )}

              {currentField.type === 'opinion_scale' && (
                <div>
                  <div
                    className="grid grid-cols-5 gap-2 sm:grid-cols-10"
                    role="radiogroup"
                    aria-label={currentField.title}
                  >
                    {Array.from(
                      {
                        length:
                          (currentField.scaleMax ?? 10) - (currentField.scaleMin ?? 1) + 1,
                      },
                      (_, i) => (currentField.scaleMin ?? 1) + i,
                    ).map((score) => {
                      const selected = currentValue === score;
                      return (
                        <button
                          key={score}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          data-testid={`heyform-runner-scale-${score}`}
                          onClick={() => setFieldAnswer(currentField.id, score)}
                          className="tabular-nums flex h-12 items-center justify-center rounded-xl border-2 text-base font-bold transition-all"
                          style={{
                            borderColor: selected ? form.themeAccent : 'var(--hf-border-strong)',
                            backgroundColor: selected ? form.themeAccent : 'var(--hf-surface-subtle)',
                            color: selected ? '#ffffff' : 'var(--hf-text)',
                          }}
                        >
                          {score}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2.5 flex justify-between text-xs font-medium text-[var(--hf-muted)]">
                    <span>{currentField.scaleLeftLabel || 'Low'}</span>
                    <span>{currentField.scaleRightLabel || 'High'}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Inline Validation Alert */}
            {errorMessage && (
              <div
                role="alert"
                data-testid="heyform-runner-error"
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[var(--hf-red)]/35 bg-[var(--hf-red)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--hf-red)]"
              >
                {errorMessage}
              </div>
            )}

            {/* Primary Action + Enter Hint */}
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {history.length > 0 && (
                <button
                  type="button"
                  data-testid="heyform-runner-prev-btn"
                  onClick={handlePrevious}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] px-4 py-2.5 text-sm font-semibold text-[var(--hf-text-secondary)] hover:border-[var(--hf-text)]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back</span>
                </button>
              )}

              <button
                type="button"
                data-testid={isFinalStep ? 'heyform-runner-submit-btn' : 'heyform-runner-next-btn'}
                onClick={() => handleAdvance()}
                className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-90"
                style={{ backgroundColor: form.themeAccent }}
              >
                <span>
                  {isFinalStep
                    ? 'Submit Response'
                    : currentField.type === 'statement'
                      ? currentField.buttonText || 'Continue'
                      : 'OK'}
                </span>
                {isFinalStep ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <span className="inline-flex items-center gap-1 text-xs text-[var(--hf-muted)]">
                <span>press</span>
                <strong className="inline-flex items-center gap-0.5 text-[var(--hf-text-secondary)]">
                  Enter <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                </strong>
              </span>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}

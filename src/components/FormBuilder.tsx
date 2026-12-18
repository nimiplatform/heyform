import {
  AlignLeft,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Calendar,
  Check,
  CheckSquare,
  CircleDot,
  GitBranch,
  Hash,
  Mail,
  MessageSquareText,
  Palette,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Star,
  ToggleLeft,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createDefaultChoices, createDefaultField, createId, getQuestionNumberMap } from '../heyform/engine';
import {
  FIELD_TYPE_CATALOG,
  FIELD_TYPE_MAP,
  THANK_YOU_TARGET_ID,
  THEME_ACCENT_PRESETS,
  type DisplayRule,
  type FieldType,
  type FormField,
  type FormSchema,
  type JumpRule,
  type RuleOperator,
} from '../heyform/types';

export interface FormBuilderProps {
  readonly form: FormSchema;
  readonly responseCount: number;
  readonly onUpdateForm: (updater: (prev: FormSchema) => FormSchema) => void;
  readonly onBackToDashboard: () => void;
  readonly onOpenRunner: () => void;
  readonly onOpenResponses: () => void;
  readonly onOpenAiArchitect: () => void;
}

const RULE_OPERATORS: readonly { readonly value: RuleOperator; readonly label: string }[] = [
  { value: 'equals', label: 'equals' },
  { value: 'not_equals', label: 'does not equal' },
  { value: 'contains', label: 'contains' },
  { value: 'gte', label: 'is ≥ (number)' },
  { value: 'lte', label: 'is ≤ (number)' },
  { value: 'is_answered', label: 'is answered' },
];

export function FieldTypeIcon({ type, className = 'h-3.5 w-3.5' }: { readonly type: FieldType; readonly className?: string }) {
  switch (type) {
    case 'short_text':
      return <Type className={className} aria-hidden="true" />;
    case 'long_text':
      return <AlignLeft className={className} aria-hidden="true" />;
    case 'multiple_choice':
      return <CircleDot className={className} aria-hidden="true" />;
    case 'checkboxes':
      return <CheckSquare className={className} aria-hidden="true" />;
    case 'rating':
      return <Star className={className} aria-hidden="true" />;
    case 'opinion_scale':
      return <SlidersHorizontal className={className} aria-hidden="true" />;
    case 'yes_no':
      return <ToggleLeft className={className} aria-hidden="true" />;
    case 'email':
      return <Mail className={className} aria-hidden="true" />;
    case 'date':
      return <Calendar className={className} aria-hidden="true" />;
    case 'number':
      return <Hash className={className} aria-hidden="true" />;
    case 'statement':
      return <MessageSquareText className={className} aria-hidden="true" />;
  }
}

export function FormBuilder({
  form,
  responseCount,
  onUpdateForm,
  onBackToDashboard,
  onOpenRunner,
  onOpenResponses,
  onOpenAiArchitect,
}: FormBuilderProps) {
  const [selectedFieldId, setSelectedFieldId] = useState<string>(form.fields[0]?.id ?? '');
  const [showAddPalette, setShowAddPalette] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'question' | 'logic' | 'design'>('question');

  useEffect(() => {
    if (!form.fields.some((f) => f.id === selectedFieldId)) {
      setSelectedFieldId(form.fields[0]?.id ?? '');
    }
  }, [form.fields, selectedFieldId]);

  const selectedIndex = useMemo(
    () => form.fields.findIndex((f) => f.id === selectedFieldId),
    [form.fields, selectedFieldId],
  );
  const selectedField = selectedIndex >= 0 ? form.fields[selectedIndex] : form.fields[0] ?? null;
  const questionNumbers = useMemo(() => getQuestionNumberMap(form.fields), [form.fields]);

  const earlierFields = useMemo(() => {
    if (selectedIndex <= 0) return [];
    return form.fields.slice(0, selectedIndex).filter((f) => f.type !== 'statement');
  }, [form.fields, selectedIndex]);

  const laterFields = useMemo(() => {
    if (selectedIndex < 0) return [];
    return form.fields.slice(selectedIndex + 1);
  }, [form.fields, selectedIndex]);

  const updateSelectedField = (patch: Partial<FormField>) => {
    if (!selectedField) return;
    onUpdateForm((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      fields: prev.fields.map((f) => (f.id === selectedField.id ? { ...f, ...patch } : f)),
    }));
  };

  const handleAddField = (type: FieldType) => {
    const newField = createDefaultField(type);
    onUpdateForm((prev) => {
      const insertAt = selectedIndex >= 0 ? selectedIndex + 1 : prev.fields.length;
      const nextFields = [...prev.fields];
      nextFields.splice(insertAt, 0, newField);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        fields: nextFields,
      };
    });
    setSelectedFieldId(newField.id);
    setShowAddPalette(false);
    setInspectorTab('question');
  };

  const handleMoveField = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= form.fields.length) return;
    onUpdateForm((prev) => {
      const nextFields = [...prev.fields];
      const [moved] = nextFields.splice(index, 1);
      nextFields.splice(target, 0, moved);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        fields: nextFields,
      };
    });
  };

  const handleDeleteField = (fieldId: string) => {
    if (form.fields.length <= 1) return;
    const idx = form.fields.findIndex((f) => f.id === fieldId);
    onUpdateForm((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      fields: prev.fields
        .filter((f) => f.id !== fieldId)
        .map((f) => ({
          ...f,
          jumpRule:
            f.jumpRule?.targetFieldId === fieldId ? null : f.jumpRule,
          displayRule:
            f.displayRule?.sourceFieldId === fieldId ? null : f.displayRule,
        })),
    }));
    const remaining = form.fields.filter((f) => f.id !== fieldId);
    setSelectedFieldId(remaining[Math.max(0, idx - 1)]?.id ?? '');
  };

  const handleChangeFieldType = (nextType: FieldType) => {
    if (!selectedField || selectedField.type === nextType) return;
    const meta = FIELD_TYPE_MAP[nextType];
    const patch: Partial<FormField> = {
      type: nextType,
      required: meta.supportsRequired ? selectedField.required : false,
      ...(meta.supportsChoices && (!selectedField.choices || selectedField.choices.length === 0)
        ? { choices: createDefaultChoices(['Option A', 'Option B', 'Option C']) }
        : {}),
      ...(nextType === 'rating' && !selectedField.ratingMax ? { ratingMax: 5 } : {}),
      ...(nextType === 'opinion_scale'
        ? {
            scaleMin: selectedField.scaleMin ?? 1,
            scaleMax: selectedField.scaleMax ?? 10,
            scaleLeftLabel: selectedField.scaleLeftLabel ?? 'Not at all likely',
            scaleRightLabel: selectedField.scaleRightLabel ?? 'Extremely likely',
          }
        : {}),
      ...(nextType === 'statement' && !selectedField.buttonText
        ? { buttonText: 'Continue' }
        : {}),
    };
    updateSelectedField(patch);
  };

  const handleToggleJumpRule = (enabled: boolean) => {
    if (!selectedField) return;
    if (!enabled) {
      updateSelectedField({ jumpRule: null });
      return;
    }
    const defaultTarget = laterFields[0]?.id ?? THANK_YOU_TARGET_ID;
    const nextRule: JumpRule = {
      operator: selectedField.type === 'opinion_scale' || selectedField.type === 'rating' ? 'lte' : 'equals',
      value: selectedField.type === 'opinion_scale' ? '6' : selectedField.type === 'yes_no' ? 'No' : '',
      targetFieldId: defaultTarget,
    };
    updateSelectedField({ jumpRule: nextRule });
  };

  const handleToggleDisplayRule = (enabled: boolean) => {
    if (!selectedField) return;
    if (!enabled) {
      updateSelectedField({ displayRule: null });
      return;
    }
    const source = earlierFields[earlierFields.length - 1];
    if (!source) return;
    const nextRule: DisplayRule = {
      sourceFieldId: source.id,
      operator: 'equals',
      value: source.type === 'yes_no' ? 'Yes' : source.choices?.[0]?.label ?? '',
    };
    updateSelectedField({ displayRule: nextRule });
  };

  return (
    <div data-testid="heyform-builder" className="flex h-[calc(100vh-56px)] flex-col overflow-hidden">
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
          <input
            type="text"
            data-testid="heyform-builder-title-input"
            aria-label="Form title"
            value={form.title}
            onChange={(e) =>
              onUpdateForm((prev) => ({
                ...prev,
                title: e.target.value,
                updatedAt: new Date().toISOString(),
              }))
            }
            className="min-w-[180px] max-w-md rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-bold hover:border-[var(--hf-border)] focus:border-[var(--hf-brand)] focus:bg-[var(--hf-surface-subtle)] focus:outline-none"
          />
          <button
            type="button"
            data-testid="heyform-builder-status-toggle"
            onClick={() =>
              onUpdateForm((prev) => ({
                ...prev,
                status: prev.status === 'active' ? 'draft' : 'active',
                updatedAt: new Date().toISOString(),
              }))
            }
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              form.status === 'active'
                ? 'bg-[var(--hf-green)]/12 text-[var(--hf-green)]'
                : 'bg-[var(--hf-amber)]/14 text-[var(--hf-amber)]'
            }`}
          >
            {form.status === 'active' ? 'Active' : 'Draft'}
          </button>
        </div>

        {/* Center Studio Switcher */}
        <div className="flex items-center rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-0.5 text-xs font-semibold">
          <button
            type="button"
            data-testid="heyform-builder-tab-build"
            className="rounded-md bg-[var(--hf-surface)] px-3 py-1 text-[var(--hf-text)] shadow-2xs"
          >
            Build
          </button>
          <button
            type="button"
            data-testid="heyform-builder-tab-responses"
            onClick={onOpenResponses}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[var(--hf-muted)] hover:text-[var(--hf-text)]"
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Responses ({responseCount})</span>
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAiArchitect}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--hf-brand)]" aria-hidden="true" />
            <span>AI Architect</span>
          </button>
          <button
            type="button"
            data-testid="heyform-builder-preview-btn"
            onClick={onOpenRunner}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-90"
            style={{ backgroundColor: form.themeAccent }}
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>Preview &amp; Collect</span>
          </button>
        </div>
      </div>

      {/* 3-Pane Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[270px_1fr_320px]">
        {/* LEFT PANE: Field-Block List */}
        <aside className="flex min-h-0 flex-col border-r border-[var(--hf-border)] bg-[var(--hf-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--hf-border)] px-3.5 py-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--hf-muted)]">
              Blocks ({form.fields.length})
            </span>
            <button
              type="button"
              data-testid="heyform-add-field-btn"
              onClick={() => setShowAddPalette((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--hf-brand)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--hf-brand-hover)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>

          {showAddPalette && (
            <div
              data-testid="heyform-add-field-palette"
              className="border-b border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-2.5"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--hf-muted)]">
                  Choose block type
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddPalette(false)}
                  aria-label="Close block palette"
                  className="text-[var(--hf-muted)] hover:text-[var(--hf-text)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {FIELD_TYPE_CATALOG.map((meta) => (
                  <button
                    key={meta.type}
                    type="button"
                    data-testid={`heyform-add-type-${meta.type}`}
                    onClick={() => handleAddField(meta.type)}
                    className="flex items-center gap-2 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1.5 text-left text-[11px] font-medium hover:border-[var(--hf-brand)]"
                  >
                    <span
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded"
                      style={{ backgroundColor: meta.badgeBg, color: meta.badgeText }}
                    >
                      <FieldTypeIcon type={meta.type} className="h-3 w-3" />
                    </span>
                    <span className="truncate">{meta.shortLabel}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <ul
            data-testid="heyform-field-list"
            className="flex-1 space-y-1 overflow-y-auto p-2"
          >
            {form.fields.map((field, index) => {
              const meta = FIELD_TYPE_MAP[field.type];
              const isSelected = field.id === selectedField?.id;
              const qNum = questionNumbers[field.id];
              const hasLogic = Boolean(field.jumpRule || field.displayRule);

              return (
                <li
                  key={field.id}
                  data-testid={`heyform-field-item-${field.id}`}
                  className={`group flex items-center gap-2 rounded-xl border p-2 transition-colors ${
                    isSelected
                      ? 'border-[var(--hf-brand)] bg-[var(--hf-brand)]/8'
                      : 'border-transparent hover:bg-[var(--hf-surface-subtle)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFieldId(field.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold"
                      style={{ backgroundColor: meta.badgeBg, color: meta.badgeText }}
                      title={meta.label}
                    >
                      <FieldTypeIcon type={field.type} className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        {qNum !== undefined && (
                          <span className="tabular-nums text-[10px] font-bold text-[var(--hf-muted)]">
                            {qNum}.
                          </span>
                        )}
                        <span className="truncate text-xs font-semibold">
                          {field.title || 'Untitled block'}
                        </span>
                        {field.required && (
                          <span className="text-[11px] font-bold text-[var(--hf-red)]">*</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-[var(--hf-muted)]">
                        <span>{meta.shortLabel}</span>
                        {hasLogic && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[var(--hf-brand)]/12 px-1 py-0.2 font-semibold text-[var(--hf-brand)]">
                            <GitBranch className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>Logic</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-70 group-hover:opacity-100">
                    <button
                      type="button"
                      data-testid={`heyform-field-up-${field.id}`}
                      disabled={index === 0}
                      onClick={() => handleMoveField(index, -1)}
                      aria-label={`Move ${field.title} up`}
                      title="Move up"
                      className="rounded p-1 text-[var(--hf-muted)] hover:bg-[var(--hf-surface)] hover:text-[var(--hf-text)] disabled:opacity-25"
                    >
                      <ArrowUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-testid={`heyform-field-down-${field.id}`}
                      disabled={index === form.fields.length - 1}
                      onClick={() => handleMoveField(index, 1)}
                      aria-label={`Move ${field.title} down`}
                      title="Move down"
                      className="rounded p-1 text-[var(--hf-muted)] hover:bg-[var(--hf-surface)] hover:text-[var(--hf-text)] disabled:opacity-25"
                    >
                      <ArrowDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-testid={`heyform-field-delete-${field.id}`}
                      disabled={form.fields.length <= 1}
                      onClick={() => handleDeleteField(field.id)}
                      aria-label={`Delete ${field.title}`}
                      title="Delete block"
                      className="rounded p-1 text-[var(--hf-muted)] hover:bg-[var(--hf-red)]/10 hover:text-[var(--hf-red)] disabled:opacity-25"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* CENTER PANE: Live Question Preview Stage */}
        <section
          data-testid="heyform-builder-preview-stage"
          aria-label="Live question preview"
          className="flex min-h-0 flex-col items-center justify-center overflow-y-auto bg-[var(--hf-canvas)] p-6 lg:p-10"
        >
          {selectedField ? (
            <div className="w-full max-w-2xl rounded-3xl border border-[var(--hf-border)] bg-[var(--hf-surface)] p-8 shadow-sm sm:p-10">
              {/* Top progress bar mock */}
              <div className="mb-8 h-1.5 w-full overflow-hidden rounded-full bg-[var(--hf-surface-subtle)]">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.round(((selectedIndex + 1) / Math.max(1, form.fields.length)) * 100)}%`,
                    backgroundColor: form.themeAccent,
                  }}
                />
              </div>

              {/* Active rule badge */}
              {(selectedField.displayRule || selectedField.jumpRule) && (
                <div className="mb-5 flex flex-wrap gap-2 text-[11px]">
                  {selectedField.displayRule && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--hf-brand)]/30 bg-[var(--hf-brand)]/10 px-2.5 py-0.5 font-medium text-[var(--hf-brand)]">
                      <GitBranch className="h-3 w-3" aria-hidden="true" />
                      <span>
                        Shown when “
                        {form.fields.find((f) => f.id === selectedField.displayRule?.sourceFieldId)
                          ?.title ?? 'previous question'}
                        ” {selectedField.displayRule.operator} {selectedField.displayRule.value}
                      </span>
                    </span>
                  )}
                  {selectedField.jumpRule && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--hf-amber)]/35 bg-[var(--hf-amber)]/10 px-2.5 py-0.5 font-medium text-[var(--hf-amber)]">
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      <span>
                        Jumps to{' '}
                        {selectedField.jumpRule.targetFieldId === THANK_YOU_TARGET_ID
                          ? 'Thank You screen'
                          : (form.fields.find((f) => f.id === selectedField.jumpRule?.targetFieldId)
                              ?.title ?? 'target')}
                      </span>
                    </span>
                  )}
                </div>
              )}

              {/* Question header */}
              <div className="flex items-start gap-3">
                {questionNumbers[selectedField.id] !== undefined && (
                  <span
                    className="tabular-nums mt-1 inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-xs font-bold text-white"
                    style={{ backgroundColor: form.themeAccent }}
                  >
                    {questionNumbers[selectedField.id]}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-bold leading-snug sm:text-2xl">
                    {selectedField.title || 'Untitled question'}
                    {selectedField.required && (
                      <span className="ml-1 text-[var(--hf-red)]">*</span>
                    )}
                  </h2>
                  {selectedField.description && (
                    <p className="mt-2 text-sm text-[var(--hf-muted)]">
                      {selectedField.description}
                    </p>
                  )}
                </div>
              </div>

              {/* Interactive visual mock of field input */}
              <div className="mt-7">
                {(selectedField.type === 'short_text' ||
                  selectedField.type === 'email' ||
                  selectedField.type === 'number') && (
                  <div className="border-b-2 border-[var(--hf-border-strong)] pb-2 text-base text-[var(--hf-muted)]">
                    {selectedField.placeholder ||
                      (selectedField.type === 'email'
                        ? 'name@example.com'
                        : selectedField.type === 'number'
                          ? '0'
                          : 'Type your answer here...')}
                  </div>
                )}

                {selectedField.type === 'long_text' && (
                  <div className="min-h-[96px] rounded-xl border border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] p-3.5 text-sm text-[var(--hf-muted)]">
                    {selectedField.placeholder || 'Write a detailed response...'}
                  </div>
                )}

                {selectedField.type === 'date' && (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] px-4 py-2.5 text-sm text-[var(--hf-muted)]">
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    <span>YYYY-MM-DD</span>
                  </div>
                )}

                {(selectedField.type === 'multiple_choice' ||
                  selectedField.type === 'checkboxes') && (
                  <div className="space-y-2">
                    {(selectedField.choices ?? []).map((choice, idx) => (
                      <div
                        key={choice.id}
                        className="flex items-center gap-3 rounded-xl border border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] px-3.5 py-2.5 text-sm font-medium"
                      >
                        <span
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--hf-border-strong)] bg-[var(--hf-surface)] text-xs font-bold"
                          style={{ color: form.themeAccent }}
                        >
                          {selectedField.type === 'multiple_choice'
                            ? String.fromCharCode(65 + idx)
                            : '✓'}
                        </span>
                        <span>{choice.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedField.type === 'yes_no' && (
                  <div className="grid max-w-xs grid-cols-2 gap-3">
                    {[
                      { key: 'Y', label: 'Yes' },
                      { key: 'N', label: 'No' },
                    ].map((opt) => (
                      <div
                        key={opt.key}
                        className="flex items-center gap-2.5 rounded-xl border border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] px-4 py-3 text-sm font-semibold"
                      >
                        <span
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--hf-border-strong)] bg-[var(--hf-surface)] text-xs font-bold"
                          style={{ color: form.themeAccent }}
                        >
                          {opt.key}
                        </span>
                        <span>{opt.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedField.type === 'rating' && (
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: selectedField.ratingMax ?? 5 }, (_, i) => i + 1).map(
                      (star) => (
                        <div
                          key={star}
                          className="flex h-12 w-12 flex-col items-center justify-center rounded-xl border border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)]"
                        >
                          <Star
                            className="h-5 w-5"
                            style={{ color: form.themeAccent }}
                            aria-hidden="true"
                          />
                          <span className="tabular-nums text-[10px] text-[var(--hf-muted)]">
                            {star}
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                )}

                {selectedField.type === 'opinion_scale' && (
                  <div>
                    <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                      {Array.from(
                        {
                          length:
                            (selectedField.scaleMax ?? 10) - (selectedField.scaleMin ?? 1) + 1,
                        },
                        (_, i) => (selectedField.scaleMin ?? 1) + i,
                      ).map((num) => (
                        <div
                          key={num}
                          className="tabular-nums flex h-11 items-center justify-center rounded-lg border border-[var(--hf-border-strong)] bg-[var(--hf-surface-subtle)] text-sm font-semibold"
                        >
                          {num}
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 flex justify-between text-xs text-[var(--hf-muted)]">
                      <span>{selectedField.scaleLeftLabel || 'Low'}</span>
                      <span>{selectedField.scaleRightLabel || 'High'}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Conversational OK button hint */}
              <div className="mt-8 flex items-center gap-3">
                <span
                  className="inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-sm font-semibold text-white"
                  style={{ backgroundColor: form.themeAccent }}
                >
                  <span>
                    {selectedField.type === 'statement'
                      ? selectedField.buttonText || 'Continue'
                      : 'OK'}
                  </span>
                  <Check className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-xs text-[var(--hf-muted)]">
                  press <strong>Enter ↵</strong>
                </span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[var(--hf-muted)]">Select a block to inspect it.</p>
          )}
        </section>

        {/* RIGHT PANE: Property Inspector */}
        <aside
          data-testid="heyform-inspector"
          className="flex min-h-0 flex-col border-l border-[var(--hf-border)] bg-[var(--hf-surface)]"
        >
          {/* Inspector Tabs */}
          <div className="grid grid-cols-3 border-b border-[var(--hf-border)] text-xs font-semibold">
            {(
              [
                { id: 'question', label: 'Question' },
                { id: 'logic', label: 'Logic' },
                { id: 'design', label: 'Theme' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                data-testid={`heyform-inspector-tab-${t.id}`}
                onClick={() => setInspectorTab(t.id)}
                className={`border-b-2 py-2.5 transition-colors ${
                  inspectorTab === t.id
                    ? 'border-[var(--hf-brand)] text-[var(--hf-brand)]'
                    : 'border-transparent text-[var(--hf-muted)] hover:text-[var(--hf-text)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
            {inspectorTab === 'question' && selectedField && (
              <>
                <div>
                  <label
                    htmlFor="hf-insp-type"
                    className="mb-1 block font-semibold text-[var(--hf-muted)]"
                  >
                    Block Type
                  </label>
                  <select
                    id="hf-insp-type"
                    data-testid="heyform-inspector-type"
                    value={selectedField.type}
                    onChange={(e) => handleChangeFieldType(e.target.value as FieldType)}
                    className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-2.5 py-2 text-xs font-medium"
                  >
                    {FIELD_TYPE_CATALOG.map((meta) => (
                      <option key={meta.type} value={meta.type}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="hf-insp-title"
                    className="mb-1 block font-semibold text-[var(--hf-muted)]"
                  >
                    Question / Heading
                  </label>
                  <textarea
                    id="hf-insp-title"
                    data-testid="heyform-inspector-title"
                    rows={2}
                    value={selectedField.title}
                    onChange={(e) => updateSelectedField({ title: e.target.value })}
                    className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-2 text-xs focus:border-[var(--hf-brand)] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hf-insp-desc"
                    className="mb-1 block font-semibold text-[var(--hf-muted)]"
                  >
                    Description (optional)
                  </label>
                  <textarea
                    id="hf-insp-desc"
                    data-testid="heyform-inspector-description"
                    rows={2}
                    value={selectedField.description ?? ''}
                    onChange={(e) => updateSelectedField({ description: e.target.value })}
                    placeholder="Helpful context shown under the question..."
                    className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-2 text-xs focus:border-[var(--hf-brand)] focus:outline-none"
                  />
                </div>

                {FIELD_TYPE_MAP[selectedField.type].supportsRequired && (
                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-3 py-2.5 font-semibold">
                    <span>Required question</span>
                    <input
                      type="checkbox"
                      data-testid="heyform-inspector-required"
                      checked={selectedField.required}
                      onChange={(e) => updateSelectedField({ required: e.target.checked })}
                      className="h-4 w-4 accent-[var(--hf-brand)]"
                    />
                  </label>
                )}

                {selectedField.type === 'statement' && (
                  <div>
                    <label
                      htmlFor="hf-insp-btn-text"
                      className="mb-1 block font-semibold text-[var(--hf-muted)]"
                    >
                      Button Label
                    </label>
                    <input
                      id="hf-insp-btn-text"
                      type="text"
                      value={selectedField.buttonText ?? 'Continue'}
                      onChange={(e) => updateSelectedField({ buttonText: e.target.value })}
                      className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-2.5 py-2"
                    />
                  </div>
                )}

                {(selectedField.type === 'short_text' ||
                  selectedField.type === 'long_text' ||
                  selectedField.type === 'email' ||
                  selectedField.type === 'number') && (
                  <div>
                    <label
                      htmlFor="hf-insp-placeholder"
                      className="mb-1 block font-semibold text-[var(--hf-muted)]"
                    >
                      Placeholder
                    </label>
                    <input
                      id="hf-insp-placeholder"
                      type="text"
                      value={selectedField.placeholder ?? ''}
                      onChange={(e) => updateSelectedField({ placeholder: e.target.value })}
                      className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-2.5 py-2"
                    />
                  </div>
                )}

                {/* Choices Editor */}
                {FIELD_TYPE_MAP[selectedField.type].supportsChoices && (
                  <div className="space-y-2 rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">Choices</span>
                      <button
                        type="button"
                        data-testid="heyform-add-choice-btn"
                        onClick={() => {
                          const current = selectedField.choices ?? [];
                          updateSelectedField({
                            choices: [
                              ...current,
                              { id: createId('ch'), label: `Option ${current.length + 1}` },
                            ],
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded bg-[var(--hf-brand)] px-2 py-0.5 text-[11px] font-semibold text-white"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {(selectedField.choices ?? []).map((choice, idx) => (
                        <div key={choice.id} className="flex items-center gap-1.5">
                          <span className="w-4 text-center text-[10px] font-bold text-[var(--hf-muted)]">
                            {String.fromCharCode(65 + idx)}
                          </span>
                          <input
                            type="text"
                            data-testid={`heyform-choice-input-${choice.id}`}
                            aria-label={`Choice ${idx + 1}`}
                            value={choice.label}
                            onChange={(e) => {
                              const next = (selectedField.choices ?? []).map((c) =>
                                c.id === choice.id ? { ...c, label: e.target.value } : c,
                              );
                              updateSelectedField({ choices: next });
                            }}
                            className="flex-1 rounded-md border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            disabled={(selectedField.choices?.length ?? 0) <= 2}
                            onClick={() => {
                              const next = (selectedField.choices ?? []).filter(
                                (c) => c.id !== choice.id,
                              );
                              updateSelectedField({ choices: next });
                            }}
                            aria-label={`Remove choice ${choice.label}`}
                            className="rounded p-1 text-[var(--hf-muted)] hover:text-[var(--hf-red)] disabled:opacity-25"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedField.type === 'rating' && (
                  <div>
                    <label
                      htmlFor="hf-insp-stars"
                      className="mb-1 block font-semibold text-[var(--hf-muted)]"
                    >
                      Star Count ({selectedField.ratingMax ?? 5})
                    </label>
                    <input
                      id="hf-insp-stars"
                      type="range"
                      min={3}
                      max={10}
                      value={selectedField.ratingMax ?? 5}
                      onChange={(e) =>
                        updateSelectedField({ ratingMax: Number.parseInt(e.target.value, 10) })
                      }
                      className="w-full accent-[var(--hf-brand)]"
                    />
                  </div>
                )}

                {selectedField.type === 'opinion_scale' && (
                  <div className="space-y-2.5 rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-3">
                    <span className="block font-bold">Scale Labels</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[11px] text-[var(--hf-muted)]">
                          Low Label
                        </label>
                        <input
                          type="text"
                          value={selectedField.scaleLeftLabel ?? ''}
                          onChange={(e) =>
                            updateSelectedField({ scaleLeftLabel: e.target.value })
                          }
                          className="w-full rounded border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-[var(--hf-muted)]">
                          High Label
                        </label>
                        <input
                          type="text"
                          value={selectedField.scaleRightLabel ?? ''}
                          onChange={(e) =>
                            updateSelectedField({ scaleRightLabel: e.target.value })
                          }
                          className="w-full rounded border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {inspectorTab === 'logic' && selectedField && (
              <div className="space-y-4">
                {/* Jump Rule */}
                <div className="space-y-2.5 rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-3">
                  <label className="flex cursor-pointer items-center justify-between font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--hf-amber)]" aria-hidden="true" />
                      <span>Jump Rule</span>
                    </span>
                    <input
                      type="checkbox"
                      data-testid="heyform-jump-rule-toggle"
                      disabled={selectedField.type === 'statement'}
                      checked={Boolean(selectedField.jumpRule)}
                      onChange={(e) => handleToggleJumpRule(e.target.checked)}
                      className="h-4 w-4 accent-[var(--hf-brand)]"
                    />
                  </label>
                  <p className="text-[11px] text-[var(--hf-muted)]">
                    Skip directly to a later question or the Thank-You screen based on this answer.
                  </p>
                  {selectedField.jumpRule && (
                    <div className="space-y-2 pt-1">
                      <select
                        data-testid="heyform-jump-operator"
                        aria-label="Jump rule operator"
                        value={selectedField.jumpRule.operator}
                        onChange={(e) =>
                          updateSelectedField({
                            jumpRule: {
                              ...selectedField.jumpRule!,
                              operator: e.target.value as RuleOperator,
                            },
                          })
                        }
                        className="w-full rounded border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1.5"
                      >
                        {RULE_OPERATORS.map((op) => (
                          <option key={op.value} value={op.value}>
                            If answer {op.label}
                          </option>
                        ))}
                      </select>

                      {selectedField.jumpRule.operator !== 'is_answered' && (
                        <input
                          type="text"
                          data-testid="heyform-jump-value"
                          aria-label="Jump rule comparison value"
                          value={selectedField.jumpRule.value}
                          onChange={(e) =>
                            updateSelectedField({
                              jumpRule: {
                                ...selectedField.jumpRule!,
                                value: e.target.value,
                              },
                            })
                          }
                          placeholder="Expected value (e.g. Yes, 6, Option A)"
                          className="w-full rounded border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1.5"
                        />
                      )}

                      <select
                        data-testid="heyform-jump-target"
                        aria-label="Jump target question"
                        value={selectedField.jumpRule.targetFieldId}
                        onChange={(e) =>
                          updateSelectedField({
                            jumpRule: {
                              ...selectedField.jumpRule!,
                              targetFieldId: e.target.value,
                            },
                          })
                        }
                        className="w-full rounded border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1.5"
                      >
                        {laterFields.map((f) => (
                          <option key={f.id} value={f.id}>
                            Jump to: {f.title}
                          </option>
                        ))}
                        <option value={THANK_YOU_TARGET_ID}>
                          Jump to: Thank-You Screen (Submit)
                        </option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Conditional Display Rule */}
                <div className="space-y-2.5 rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-3">
                  <label className="flex cursor-pointer items-center justify-between font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <GitBranch className="h-3.5 w-3.5 text-[var(--hf-brand)]" aria-hidden="true" />
                      <span>Conditional Display</span>
                    </span>
                    <input
                      type="checkbox"
                      data-testid="heyform-display-rule-toggle"
                      disabled={earlierFields.length === 0}
                      checked={Boolean(selectedField.displayRule)}
                      onChange={(e) => handleToggleDisplayRule(e.target.checked)}
                      className="h-4 w-4 accent-[var(--hf-brand)]"
                    />
                  </label>
                  <p className="text-[11px] text-[var(--hf-muted)]">
                    {earlierFields.length === 0
                      ? 'Add an earlier question first to conditionally show this block.'
                      : 'Show this block only when an earlier question matches your rule.'}
                  </p>
                  {selectedField.displayRule && earlierFields.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <select
                        data-testid="heyform-display-source"
                        aria-label="Condition source question"
                        value={selectedField.displayRule.sourceFieldId}
                        onChange={(e) =>
                          updateSelectedField({
                            displayRule: {
                              ...selectedField.displayRule!,
                              sourceFieldId: e.target.value,
                            },
                          })
                        }
                        className="w-full rounded border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1.5"
                      >
                        {earlierFields.map((f) => (
                          <option key={f.id} value={f.id}>
                            When: {f.title}
                          </option>
                        ))}
                      </select>

                      <select
                        data-testid="heyform-display-operator"
                        aria-label="Condition operator"
                        value={selectedField.displayRule.operator}
                        onChange={(e) =>
                          updateSelectedField({
                            displayRule: {
                              ...selectedField.displayRule!,
                              operator: e.target.value as RuleOperator,
                            },
                          })
                        }
                        className="w-full rounded border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1.5"
                      >
                        {RULE_OPERATORS.map((op) => (
                          <option key={op.value} value={op.value}>
                            {op.label}
                          </option>
                        ))}
                      </select>

                      {selectedField.displayRule.operator !== 'is_answered' && (
                        <input
                          type="text"
                          data-testid="heyform-display-value"
                          aria-label="Condition value"
                          value={selectedField.displayRule.value}
                          onChange={(e) =>
                            updateSelectedField({
                              displayRule: {
                                ...selectedField.displayRule!,
                                value: e.target.value,
                              },
                            })
                          }
                          placeholder="Expected value (e.g. Yes)"
                          className="w-full rounded border border-[var(--hf-border)] bg-[var(--hf-surface)] px-2 py-1.5"
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {inspectorTab === 'design' && (
              <div className="space-y-4">
                <div>
                  <span className="mb-2 flex items-center gap-1.5 font-bold">
                    <Palette className="h-3.5 w-3.5 text-[var(--hf-brand)]" aria-hidden="true" />
                    <span>Form Accent Color</span>
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {THEME_ACCENT_PRESETS.map((preset) => (
                      <button
                        key={preset.hex}
                        type="button"
                        data-testid={`heyform-accent-swatch-${preset.hex}`}
                        onClick={() =>
                          onUpdateForm((prev) => ({
                            ...prev,
                            themeAccent: preset.hex,
                            updatedAt: new Date().toISOString(),
                          }))
                        }
                        title={preset.name}
                        aria-label={`Set theme accent to ${preset.name}`}
                        className={`flex h-9 items-center justify-center rounded-lg border-2 transition-transform hover:scale-105 ${
                          form.themeAccent.toLowerCase() === preset.hex.toLowerCase()
                            ? 'border-[var(--hf-text)]'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      >
                        {form.themeAccent.toLowerCase() === preset.hex.toLowerCase() && (
                          <Check className="h-4 w-4 text-white" aria-hidden="true" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="hf-form-desc"
                    className="mb-1 block font-semibold text-[var(--hf-muted)]"
                  >
                    Form Summary (Dashboard)
                  </label>
                  <textarea
                    id="hf-form-desc"
                    rows={2}
                    value={form.description}
                    onChange={(e) =>
                      onUpdateForm((prev) => ({
                        ...prev,
                        description: e.target.value,
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-2"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hf-ty-title"
                    className="mb-1 block font-semibold text-[var(--hf-muted)]"
                  >
                    Thank-You Heading
                  </label>
                  <input
                    id="hf-ty-title"
                    type="text"
                    value={form.thankYouTitle}
                    onChange={(e) =>
                      onUpdateForm((prev) => ({
                        ...prev,
                        thankYouTitle: e.target.value,
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-2.5 py-2"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hf-ty-msg"
                    className="mb-1 block font-semibold text-[var(--hf-muted)]"
                  >
                    Thank-You Message
                  </label>
                  <textarea
                    id="hf-ty-msg"
                    rows={3}
                    value={form.thankYouMessage}
                    onChange={(e) =>
                      onUpdateForm((prev) => ({
                        ...prev,
                        thankYouMessage: e.target.value,
                        updatedAt: new Date().toISOString(),
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] p-2"
                  />
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

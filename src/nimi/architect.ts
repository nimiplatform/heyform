import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
} from '@nimiplatform/sdk/app';
import { computeFormAnalytics } from '../heyform/analytics';
import { createDefaultChoices, createId, formatAnswerForDisplay } from '../heyform/engine';
import {
  FIELD_TYPE_CATALOG,
  THEME_ACCENT_PRESETS,
  type FieldType,
  type FormField,
  type FormResponse,
  type FormSchema,
} from '../heyform/types';
import {
  guardNimiRuntime,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  type RequireRuntimeFn,
} from './runtime';

export const SLOT_FORM_ARCHITECT = 'form_architect';

export type GeneratedFormLength = 'concise' | 'standard' | 'comprehensive';

export interface GeneratedFormDraft {
  readonly title: string;
  readonly description: string;
  readonly themeAccent: string;
  readonly thankYouTitle: string;
  readonly thankYouMessage: string;
  readonly fields: readonly FormField[];
}

export type StreamFormGenerationOutcome =
  | { readonly status: 'completed'; readonly draft: GeneratedFormDraft; readonly rawText: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly message: string };

export type StreamResponseSynthesisOutcome =
  | { readonly status: 'completed'; readonly synthesis: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly message: string };

const VALID_FIELD_TYPES = new Set<string>(FIELD_TYPE_CATALOG.map((m) => m.type));

function normalizeFieldType(raw: unknown): FieldType {
  if (typeof raw !== 'string') return 'short_text';
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_FIELD_TYPES.has(cleaned)) {
    return cleaned as FieldType;
  }
  if (cleaned === 'nps' || cleaned === 'scale' || cleaned === 'likert' || cleaned === 'opinion') {
    return 'opinion_scale';
  }
  if (cleaned === 'stars' || cleaned === 'star_rating' || cleaned === 'star') {
    return 'rating';
  }
  if (cleaned === 'radio' || cleaned === 'single_choice' || cleaned === 'select' || cleaned === 'dropdown') {
    return 'multiple_choice';
  }
  if (cleaned === 'multi_select' || cleaned === 'multiselect' || cleaned === 'checkbox' || cleaned === 'multi_choice') {
    return 'checkboxes';
  }
  if (cleaned === 'textarea' || cleaned === 'paragraph' || cleaned === 'open_text') {
    return 'long_text';
  }
  if (cleaned === 'text' || cleaned === 'input' || cleaned === 'string') {
    return 'short_text';
  }
  if (cleaned === 'boolean' || cleaned === 'yesno' || cleaned === 'toggle') {
    return 'yes_no';
  }
  if (cleaned === 'welcome' || cleaned === 'intro' || cleaned === 'section') {
    return 'statement';
  }
  if (cleaned === 'integer' || cleaned === 'numeric' || cleaned === 'count') {
    return 'number';
  }
  if (cleaned === 'calendar' || cleaned === 'datetime') {
    return 'date';
  }
  return 'short_text';
}

function normalizeHexColor(raw: unknown, fallback = '#106BF3'): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function extractJsonPayload(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(candidate.slice(objStart, objEnd + 1)) as unknown;
      } catch {
        // continue
      }
    }
    const arrStart = candidate.indexOf('[');
    const arrEnd = candidate.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      try {
        return JSON.parse(candidate.slice(arrStart, arrEnd + 1)) as unknown;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeChoices(raw: unknown): readonly { readonly id: string; readonly label: string }[] {
  if (!Array.isArray(raw)) {
    return createDefaultChoices(['Option A', 'Option B', 'Option C']);
  }
  const labels: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      labels.push(item.trim());
    } else if (
      item &&
      typeof item === 'object' &&
      typeof (item as { label?: unknown }).label === 'string' &&
      (item as { label: string }).label.trim()
    ) {
      labels.push((item as { label: string }).label.trim());
    }
  }
  return createDefaultChoices(labels.length >= 2 ? labels.slice(0, 12) : ['Option A', 'Option B', 'Option C']);
}

function buildFallbackFormFromPrompt(prompt: string): GeneratedFormDraft {
  const cleaned = prompt.trim();
  const titleBase = cleaned.length > 56 ? `${cleaned.slice(0, 53).trim()}...` : cleaned || 'Custom Survey';
  const title = titleBase.charAt(0).toUpperCase() + titleBase.slice(1);
  const lower = cleaned.toLowerCase();

  const fields: FormField[] = [
    {
      id: createId('fld'),
      type: 'statement',
      title: `Welcome to ${title}`,
      description: 'Thank you for sharing your candid feedback — this takes less than 2 minutes.',
      required: false,
      buttonText: 'Start',
    },
  ];

  if (/\bnps\b|recommend|loyalty|net promoter/.test(lower)) {
    fields.push({
      id: createId('fld'),
      type: 'opinion_scale',
      title: 'How likely are you to recommend this experience to a colleague?',
      description: '1 = Not at all likely, 10 = Extremely likely',
      required: true,
      scaleMin: 1,
      scaleMax: 10,
      scaleLeftLabel: 'Not likely',
      scaleRightLabel: 'Extremely likely',
    });
  }

  if (/session|speaker|rating|quality|workshop|conference|event|experience/.test(lower)) {
    fields.push({
      id: createId('fld'),
      type: 'rating',
      title: 'How would you rate the overall quality and relevance?',
      description: '1 = Needs work, 5 = Outstanding',
      required: true,
      ratingMax: 5,
    });
  }

  fields.push({
    id: createId('fld'),
    type: 'multiple_choice',
    title: 'Which part stood out as most valuable to you?',
    required: true,
    choices: createDefaultChoices([
      'Depth & clarity of content',
      'Practical takeaways & examples',
      'Pacing & interactive Q&A',
      'Overall organization',
    ]),
  });

  fields.push({
    id: createId('fld'),
    type: 'long_text',
    title: 'What is one concrete improvement you would suggest for next time?',
    required: false,
    placeholder: 'Share your candid thoughts...',
  });

  fields.push({
    id: createId('fld'),
    type: 'yes_no',
    title: 'Would you like to be notified about future updates or sessions?',
    required: true,
  });

  const emailSourceId = fields[fields.length - 1].id;
  fields.push({
    id: createId('fld'),
    type: 'email',
    title: 'What is the best email address to reach you?',
    required: false,
    placeholder: 'you@example.com',
    displayRule: {
      sourceFieldId: emailSourceId,
      operator: 'equals',
      value: 'Yes',
    },
  });

  return {
    title,
    description: `Conversational form generated from goal: ${cleaned}`,
    themeAccent: THEME_ACCENT_PRESETS[0].hex,
    thankYouTitle: 'Thank you for your feedback!',
    thankYouMessage: 'Your response has been saved locally.',
    fields,
  };
}

/**
 * Parses model output (strict JSON object or array of fields) into a validated `GeneratedFormDraft`.
 * Falls back cleanly to a structured prompt-informed draft if the model returns prose.
 */
export function parseGeneratedFormResponse(
  rawText: string,
  originalPrompt = '',
): GeneratedFormDraft {
  const parsed = extractJsonPayload(rawText);
  if (!parsed) {
    return buildFallbackFormFromPrompt(originalPrompt || rawText);
  }

  const obj: Record<string, unknown> = Array.isArray(parsed)
    ? { fields: parsed }
    : typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};

  const rawFields = Array.isArray(obj.fields)
    ? obj.fields
    : Array.isArray(obj.questions)
      ? obj.questions
      : [];

  const fields: FormField[] = [];
  for (const rawItem of rawFields) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const type = normalizeFieldType(item.type ?? item.kind);
    const title =
      typeof item.title === 'string' && item.title.trim()
        ? item.title.trim()
        : typeof item.question === 'string' && item.question.trim()
          ? item.question.trim()
          : '';
    if (!title) continue;

    const description =
      typeof item.description === 'string' && item.description.trim()
        ? item.description.trim()
        : undefined;

    const field: FormField = {
      id: createId('fld'),
      type,
      title,
      ...(description ? { description } : {}),
      required: type === 'statement' ? false : Boolean(item.required ?? true),
      ...(typeof item.placeholder === 'string' && item.placeholder.trim()
        ? { placeholder: item.placeholder.trim() }
        : {}),
      ...(type === 'statement'
        ? {
            buttonText:
              typeof item.buttonText === 'string' && item.buttonText.trim()
                ? item.buttonText.trim()
                : 'Continue',
          }
        : {}),
      ...(type === 'multiple_choice' || type === 'checkboxes'
        ? { choices: normalizeChoices(item.choices ?? item.options) }
        : {}),
      ...(type === 'rating'
        ? {
            ratingMax:
              typeof item.ratingMax === 'number' && item.ratingMax >= 3 && item.ratingMax <= 10
                ? Math.round(item.ratingMax)
                : 5,
          }
        : {}),
      ...(type === 'opinion_scale'
        ? {
            scaleMin:
              typeof item.scaleMin === 'number' && (item.scaleMin === 0 || item.scaleMin === 1)
                ? item.scaleMin
                : 1,
            scaleMax:
              typeof item.scaleMax === 'number' && item.scaleMax >= 5 && item.scaleMax <= 10
                ? Math.round(item.scaleMax)
                : 10,
            scaleLeftLabel:
              typeof item.scaleLeftLabel === 'string' && item.scaleLeftLabel.trim()
                ? item.scaleLeftLabel.trim()
                : 'Not at all likely',
            scaleRightLabel:
              typeof item.scaleRightLabel === 'string' && item.scaleRightLabel.trim()
                ? item.scaleRightLabel.trim()
                : 'Extremely likely',
          }
        : {}),
    };

    fields.push(field);
  }

  if (fields.length === 0) {
    return buildFallbackFormFromPrompt(originalPrompt || rawText);
  }

  const fallbackTitle = originalPrompt.trim()
    ? originalPrompt.trim().slice(0, 60)
    : 'AI Generated Form';

  return {
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : fallbackTitle,
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : 'Conversational form drafted with HeyForm AI Form Architect.',
    themeAccent: normalizeHexColor(obj.themeAccent, THEME_ACCENT_PRESETS[0].hex),
    thankYouTitle:
      typeof obj.thankYouTitle === 'string' && obj.thankYouTitle.trim()
        ? obj.thankYouTitle.trim()
        : 'Thank you for your response!',
    thankYouMessage:
      typeof obj.thankYouMessage === 'string' && obj.thankYouMessage.trim()
        ? obj.thankYouMessage.trim()
        : 'Your answers have been recorded locally.',
    fields: fields.slice(0, 18),
  };
}

export function materializeGeneratedForm(draft: GeneratedFormDraft): FormSchema {
  const now = new Date().toISOString();
  return {
    id: createId('frm'),
    title: draft.title,
    description: draft.description,
    status: 'active',
    themeAccent: draft.themeAccent,
    thankYouTitle: draft.thankYouTitle,
    thankYouMessage: draft.thankYouMessage,
    createdAt: now,
    updatedAt: now,
    fields: draft.fields.map((f) => ({
      ...f,
      id: createId('fld'),
      choices: f.choices?.map((c) => ({ id: createId('ch'), label: c.label })),
    })),
  };
}

export function buildFormGenerationMessages(
  goalPrompt: string,
  length: GeneratedFormLength = 'standard',
): readonly NimiLocalAppTextMessage[] {
  const questionTarget =
    length === 'concise' ? '5–6' : length === 'comprehensive' ? '10–12' : '7–9';

  return [
    {
      role: 'system',
      text:
        'You are HeyForm AI Form Architect. Design a polished Typeform-style conversational survey from the user goal and output ONLY a valid JSON object (no markdown commentary outside JSON). ' +
        'Required JSON schema:\n' +
        '{\n' +
        '  "title": "Short engaging form title",\n' +
        '  "description": "1-sentence summary of the form",\n' +
        '  "themeAccent": "#106BF3",\n' +
        '  "thankYouTitle": "Warm thank-you heading",\n' +
        '  "thankYouMessage": "Short confirmation message",\n' +
        '  "fields": [\n' +
        '    {\n' +
        '      "type": "statement | short_text | long_text | multiple_choice | checkboxes | rating | opinion_scale | yes_no | email | date | number",\n' +
        '      "title": "Conversational question text",\n' +
        '      "description": "Optional helpful context",\n' +
        '      "required": true,\n' +
        '      "choices": ["Option 1", "Option 2"],\n' +
        '      "ratingMax": 5,\n' +
        '      "scaleMin": 1,\n' +
        '      "scaleMax": 10,\n' +
        '      "scaleLeftLabel": "Low label",\n' +
        '      "scaleRightLabel": "High label",\n' +
        '      "buttonText": "Start"\n' +
        '    }\n' +
        '  ]\n' +
        '}\n' +
        `Generate ${questionTarget} well-sequenced blocks starting with an optional statement welcome block, mixing quantitative (opinion_scale, rating, multiple_choice, checkboxes, yes_no) and qualitative (short_text, long_text, email) questions.`,
    },
    {
      role: 'user',
      text: `Form goal:\n${goalPrompt.trim()}`,
    },
  ];
}

export function buildResponseSynthesisMessages(options: {
  readonly form: FormSchema;
  readonly responses: readonly FormResponse[];
  readonly focusPrompt?: string;
}): readonly NimiLocalAppTextMessage[] {
  const analytics = computeFormAnalytics(options.form, options.responses);
  const fieldById = new Map(options.form.fields.map((f) => [f.id, f]));

  const structuredResponses = options.responses.slice(0, 40).map((resp, idx) => {
    const qa: Record<string, string> = {};
    for (const [fieldId, val] of Object.entries(resp.answers)) {
      const field = fieldById.get(fieldId);
      if (!field) continue;
      qa[field.title] = formatAnswerForDisplay(field, val);
    }
    return {
      index: idx + 1,
      submittedAt: resp.submittedAt,
      completed: resp.completed,
      durationSeconds: resp.durationSeconds,
      answers: qa,
    };
  });

  const quantitativeSummary = analytics.fieldInsights.map((ins) => ({
    question: ins.field.title,
    type: ins.field.type,
    answeredCount: ins.answeredCount,
    average: ins.average ?? null,
    nps: ins.nps ?? null,
    distribution: ins.buckets.filter((b) => b.count > 0),
  }));

  return [
    {
      role: 'system',
      text:
        'You are HeyForm AI Response Synthesizer. Analyze the grounded survey responses below and produce a clear, decision-ready executive synthesis with:\n' +
        '1. **Executive Summary** (headline metrics, completion rate, overall sentiment / NPS if present)\n' +
        '2. **Top Recurring Themes** (grouped with frequency & grounded evidence from actual responses)\n' +
        '3. **Friction Points & Risks** (specific complaints or low-score drivers)\n' +
        '4. **Prioritized Action Items** (3–5 concrete next steps ranked by impact)\n' +
        'Never fabricate quotes, counts, or metrics not present in the submitted responses.',
    },
    {
      role: 'user',
      text:
        `Form: ${options.form.title}\n` +
        `Total Responses: ${analytics.totalResponses} (${analytics.completionRate}% completed)\n` +
        (options.focusPrompt?.trim() ? `Analysis focus: ${options.focusPrompt.trim()}\n` : '') +
        `\nQuantitative Breakdown:\n${JSON.stringify(quantitativeSummary, null, 2)}\n\n` +
        `Individual Responses:\n${JSON.stringify(structuredResponses, null, 2)}`,
    },
  ];
}

async function streamFormArchitectTurn(options: {
  readonly feature: string;
  readonly messages: readonly NimiLocalAppTextMessage[];
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly message: string }
> {
  const guardFn = options.requireRuntimeFn ?? guardNimiRuntime;
  const runtime = await guardFn({
    feature: options.feature,
    action: 'ai',
    slotId: SLOT_FORM_ARCHITECT,
    signal: options.signal,
  });

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required' };
  }

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) {
    return { status: 'cancelled' };
  }

  let fullText = '';
  let aborted = false;

  const stream = await scope.client.ai.text.streamTurn({
    selection: { slotId: SLOT_FORM_ARCHITECT },
    messages: options.messages,
  });

  const cancelStream = () => {
    aborted = true;
    void Promise.resolve(stream.cancel()).catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(cancelStream);
  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || options.signal?.aborted || scope.signal.aborted) {
        return { status: 'cancelled' };
      }
      if (event.type === 'delta' && event.text) {
        fullText += event.text;
        options.onDelta?.(event.text, fullText);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI generation failed'}${hint}`,
        };
      } else if (event.type === 'completed') {
        return { status: 'completed', text: fullText };
      }
    }
    return aborted ? { status: 'cancelled' } : { status: 'completed', text: fullText };
  } catch (error) {
    if (aborted || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'cancelled' };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}

export async function streamGenerateForm(options: {
  readonly goalPrompt: string;
  readonly length?: GeneratedFormLength;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<StreamFormGenerationOutcome> {
  if (!options.goalPrompt.trim()) {
    return {
      status: 'failed',
      message: 'Please describe the survey or form you want to generate.',
    };
  }

  const messages = buildFormGenerationMessages(options.goalPrompt, options.length);
  const result = await streamFormArchitectTurn({
    feature: 'Generate Conversational Form',
    messages,
    signal: options.signal,
    onDelta: options.onDelta,
    requireRuntimeFn: options.requireRuntimeFn,
  });

  if (result.status !== 'completed') {
    return result;
  }

  const draft = parseGeneratedFormResponse(result.text, options.goalPrompt);
  return { status: 'completed', draft, rawText: result.text };
}

export async function streamSynthesizeResponses(options: {
  readonly form: FormSchema;
  readonly responses: readonly FormResponse[];
  readonly focusPrompt?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<StreamResponseSynthesisOutcome> {
  if (options.responses.length === 0) {
    return {
      status: 'failed',
      message: 'This form has no collected responses yet. Collect at least one submission first.',
    };
  }

  const messages = buildResponseSynthesisMessages({
    form: options.form,
    responses: options.responses,
    focusPrompt: options.focusPrompt,
  });

  const result = await streamFormArchitectTurn({
    feature: 'Synthesize Form Responses',
    messages,
    signal: options.signal,
    onDelta: options.onDelta,
    requireRuntimeFn: options.requireRuntimeFn,
  });

  if (result.status !== 'completed') {
    return result;
  }

  return { status: 'completed', synthesis: result.text.trim() };
}

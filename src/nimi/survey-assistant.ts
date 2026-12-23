import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import type { HeyFormSubmission, HeyFormSummary } from '../heyform/types';
import {
  getAccountEpoch,
  getRequireRuntimeFn,
  HEYFORM_AI_MAX_TOKENS,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  SLOT_FORM_ARCHITECT,
  type RequireRuntimeFn,
} from './runtime';

export const SURVEY_ASSISTANT_SAFETY_NOTICE =
  'Advisory only — AI Submission Summarizer & Survey Designer analyzes live HeyForm responses and drafts survey outlines without editing, publishing, or deleting forms.';

export const SURVEY_QUICK_PROMPTS = [
  {
    id: 'summarize-submissions',
    label: 'Summarize live responses',
    prompt:
      'Summarize key themes, sentiment drivers, and top actionable takeaways from the live submissions for the selected form.',
  },
  {
    id: 'design-survey',
    label: 'Draft survey questions',
    prompt:
      'Propose a concise 6-question conversational follow-up survey with clear question kinds and skip-logic suggestions.',
  },
] as const;

export type SurveyStreamResult =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'canceled'; readonly text: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'failed'; readonly message: string; readonly text: string };

export interface StreamSurveyAnalysisOptions {
  readonly prompt: string;
  readonly selectedForm: HeyFormSummary | null;
  readonly submissions: readonly HeyFormSubmission[];
  readonly serverOrigin?: string | null;
  readonly signal?: AbortSignal;
  readonly onDelta?: (chunk: string, fullText: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}

export function buildSurveyAnalysisMessages(
  options: Pick<
    StreamSurveyAnalysisOptions,
    'prompt' | 'selectedForm' | 'submissions' | 'serverOrigin'
  >,
): readonly NimiLocalAppTextMessage[] {
  const context = {
    serverOrigin: options.serverOrigin ?? null,
    form: options.selectedForm
      ? {
          id: options.selectedForm.id,
          name: options.selectedForm.name,
          submissionCount: options.selectedForm.submissionCount,
          fields: options.selectedForm.fields ?? [],
        }
      : null,
    sampleSubmissions: options.submissions.slice(0, 25).map((s) => ({
      id: s.id,
      answers: s.answers.map((a) => ({ title: a.title, value: a.value.slice(0, 300) })),
    })),
  };

  return [
    {
      role: 'system',
      text: [
        'You are the HeyForm AI Submission Summarizer & Survey Designer.',
        'STRICT BOUNDARY: Summarize real respondent data and draft survey blueprints ONLY.',
        'NEVER claim to have modified, published, trashed, or deleted a HeyForm form or submission.',
      ].join('\n'),
    },
    {
      role: 'user',
      text: [
        `Request: ${options.prompt.trim() || SURVEY_QUICK_PROMPTS[0].prompt}`,
        '',
        'Live HeyForm Context (credentials & respondent IPs redacted):',
        JSON.stringify(context, null, 2),
      ].join('\n'),
    },
  ];
}

export async function streamSurveyAnalysis(
  options: StreamSurveyAnalysisOptions,
): Promise<SurveyStreamResult> {
  const startEpoch = getAccountEpoch();
  const requireFn = getRequireRuntimeFn(options.requireRuntimeFn);
  const runtime = await requireFn({
    feature: 'AI Submission Summarizer & Survey Designer',
    action: 'ai',
    slotId: SLOT_FORM_ARCHITECT,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (startEpoch !== getAccountEpoch()) return { status: 'canceled', text: '' };
  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required' };
  }

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) return { status: 'canceled', text: '' };

  const turnInput: NimiLocalAppTextTurnInput = {
    selection: { slotId: SLOT_FORM_ARCHITECT },
    messages: buildSurveyAnalysisMessages(options),
    maxTokens: HEYFORM_AI_MAX_TOKENS,
    temperature: 0.25,
  };

  let fullText = '';
  let aborted = false;
  let cancelStreamFn: (() => Promise<void>) | null = null;

  const cancelStream = () => {
    if (aborted) return;
    aborted = true;
    void cancelStreamFn?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(cancelStream);
  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    const stream = await scope.client.ai.text.streamTurn(turnInput);
    cancelStreamFn = () => Promise.resolve(stream.cancel());

    if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
      await Promise.resolve(stream.cancel()).catch(() => undefined);
      return { status: 'canceled', text: fullText };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
        await Promise.resolve(stream.cancel()).catch(() => undefined);
        return { status: 'canceled', text: fullText };
      }
      if (event.type === 'delta' && event.text) {
        fullText += event.text;
        options.onDelta?.(event.text, fullText);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI Survey Assistant failed'}${hint}`,
          text: fullText,
        };
      } else if (event.type === 'completed') {
        return startEpoch !== getAccountEpoch()
          ? { status: 'canceled', text: '' }
          : { status: 'completed', text: fullText };
      }
    }
    return aborted || startEpoch !== getAccountEpoch()
      ? { status: 'canceled', text: '' }
      : { status: 'completed', text: fullText };
  } catch (error) {
    if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'canceled', text: fullText };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      text: fullText,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}

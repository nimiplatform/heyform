import {
  getNimiShell,
  waitForNimiShell,
  type NimiAppScope,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import {
  getLocalIntegrationProvider,
  type NimiAppIntegrationProvider,
  type NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import { computeFormAnalytics } from '../heyform/analytics';
import { formatAnswerForDisplay } from '../heyform/engine';
import { loadWorkspace } from '../heyform/storage';
import type { FormStatus, HeyFormWorkspace } from '../heyform/types';

export const HEYFORM_FORMS_INTEGRATION_ID = 'io.github.nimiplatform.heyform.forms.v1';
export const HEYFORM_FORMS_DISPLAY_NAME = 'HeyForm · Conversational Forms';
export const HEYFORM_LIST_RESPONSES_OP = 'forms.list_responses';

export interface ListFormResponsesInput {
  readonly formId?: string;
  readonly status?: FormStatus | 'all';
  readonly limit?: number;
  readonly includeResponses?: boolean;
}

export interface RecentResponseSummary {
  readonly responseId: string;
  readonly submittedAt: string;
  readonly completed: boolean;
  readonly durationSeconds: number;
  readonly answers: Readonly<Record<string, string>>;
}

export interface FormSummaryItem {
  readonly formId: string;
  readonly title: string;
  readonly description: string;
  readonly status: FormStatus;
  readonly fieldCount: number;
  readonly responseCount: number;
  readonly completionRate: number;
  readonly avgDurationSeconds: number;
  readonly npsScore: number | null;
  readonly averageRating: number | null;
  readonly updatedAt: string;
  readonly recentResponses: readonly RecentResponseSummary[];
}

export interface ListFormResponsesOutput {
  readonly asOf: string;
  readonly totalForms: number;
  readonly activeFormCount: number;
  readonly totalResponses: number;
  readonly forms: readonly FormSummaryItem[];
}

const LIST_RESPONSES_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    formId: { type: 'string', maxLength: 64 },
    status: { type: 'string', enum: ['active', 'draft', 'all'] },
    limit: { type: 'integer', minimum: 1, maximum: 50 },
    includeResponses: { type: 'boolean' },
  },
});

const RECENT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    responseId: { type: 'string' },
    submittedAt: { type: 'string' },
    completed: { type: 'boolean' },
    durationSeconds: { type: 'integer' },
    answers: {
      type: 'object',
      additionalProperties: { type: 'string' },
    },
  },
  required: ['responseId', 'submittedAt', 'completed', 'durationSeconds', 'answers'],
};

const LIST_RESPONSES_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    asOf: { type: 'string' },
    totalForms: { type: 'integer' },
    activeFormCount: { type: 'integer' },
    totalResponses: { type: 'integer' },
    forms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          formId: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          status: { type: 'string', enum: ['active', 'draft'] },
          fieldCount: { type: 'integer' },
          responseCount: { type: 'integer' },
          completionRate: { type: 'integer' },
          avgDurationSeconds: { type: 'integer' },
          npsScore: { type: ['integer', 'null'] },
          averageRating: { type: ['number', 'null'] },
          updatedAt: { type: 'string' },
          recentResponses: {
            type: 'array',
            items: RECENT_RESPONSE_SCHEMA,
          },
        },
        required: [
          'formId',
          'title',
          'description',
          'status',
          'fieldCount',
          'responseCount',
          'completionRate',
          'avgDurationSeconds',
          'npsScore',
          'averageRating',
          'updatedAt',
          'recentResponses',
        ],
      },
    },
  },
  required: ['asOf', 'totalForms', 'activeFormCount', 'totalResponses', 'forms'],
});

export const HEYFORM_FORMS_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: HEYFORM_LIST_RESPONSES_OP,
      displayName: 'List active forms and recent response summaries',
      description:
        'Return HeyForm conversational forms along with completion rates, NPS/rating metrics, and recent respondent answer summaries.',
      inputSchemaJson: LIST_RESPONSES_INPUT_SCHEMA,
      outputSchemaJson: LIST_RESPONSES_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

export function selectFormResponsesSnapshot(
  workspace: HeyFormWorkspace,
  input: ListFormResponsesInput = {},
  nowIso: string = new Date().toISOString(),
): ListFormResponsesOutput {
  const statusFilter = input.status ?? 'active';
  const maxRecent = Math.min(50, Math.max(1, Math.round(input.limit ?? 10)));
  const includeResponses = input.includeResponses ?? true;

  const matchingForms = workspace.forms.filter((form) => {
    if (input.formId && form.id !== input.formId) return false;
    if (statusFilter !== 'all' && form.status !== statusFilter) return false;
    return true;
  });

  const forms: FormSummaryItem[] = matchingForms.map((form) => {
    const analytics = computeFormAnalytics(form, workspace.responses);
    const fieldById = new Map(form.fields.map((f) => [f.id, f]));

    const formResponses = workspace.responses
      .filter((r) => r.formId === form.id)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

    const recentResponses: RecentResponseSummary[] = includeResponses
      ? formResponses.slice(0, maxRecent).map((resp) => {
          const readable: Record<string, string> = {};
          for (const [fieldId, val] of Object.entries(resp.answers)) {
            const field = fieldById.get(fieldId);
            if (!field) continue;
            readable[field.title] = formatAnswerForDisplay(field, val);
          }
          return {
            responseId: resp.id,
            submittedAt: resp.submittedAt,
            completed: resp.completed,
            durationSeconds: resp.durationSeconds,
            answers: readable,
          };
        })
      : [];

    return {
      formId: form.id,
      title: form.title,
      description: form.description,
      status: form.status,
      fieldCount: form.fields.length,
      responseCount: analytics.totalResponses,
      completionRate: analytics.completionRate,
      avgDurationSeconds: analytics.avgDurationSeconds,
      npsScore: analytics.primaryNps?.score ?? null,
      averageRating: analytics.averageRating,
      updatedAt: form.updatedAt,
      recentResponses,
    };
  });

  const totalResponses = forms.reduce((acc, item) => acc + item.responseCount, 0);

  return {
    asOf: nowIso,
    totalForms: forms.length,
    activeFormCount: workspace.forms.filter((f) => f.status === 'active').length,
    totalResponses,
    forms,
  };
}

export function dispatchHeyFormOperation(
  readWorkspace: () => HeyFormWorkspace,
  operation: string,
  inputJson: string,
  nowIso: string = new Date().toISOString(),
): unknown {
  const parsed = inputJson ? (JSON.parse(inputJson) as unknown) : {};
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('HEYFORM_INVALID_INPUT');
  }
  const obj = parsed as Record<string, unknown>;

  if (operation === HEYFORM_LIST_RESPONSES_OP) {
    const status =
      obj.status === 'active' || obj.status === 'draft' || obj.status === 'all'
        ? obj.status
        : undefined;
    return selectFormResponsesSnapshot(
      readWorkspace(),
      {
        formId: typeof obj.formId === 'string' ? obj.formId : undefined,
        status,
        limit: typeof obj.limit === 'number' && Number.isFinite(obj.limit) ? obj.limit : undefined,
        includeResponses:
          typeof obj.includeResponses === 'boolean' ? obj.includeResponses : undefined,
      },
      nowIso,
    );
  }

  throw new Error('HEYFORM_UNSUPPORTED_OPERATION');
}

export async function serveHeyFormScope(
  provider: NimiAppIntegrationProvider,
  readWorkspace: () => HeyFormWorkspace,
  signal: AbortSignal,
  options: { readonly nowIso?: () => string } = {},
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: HEYFORM_FORMS_INTEGRATION_ID,
    displayName: HEYFORM_FORMS_DISPLAY_NAME,
    skill:
      'List active HeyForm conversational forms, completion metrics, NPS scores, and recent response summaries.',
    operations: [...HEYFORM_FORMS_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('HEYFORM_TARGET_MISMATCH');
          }
          const payload = dispatchHeyFormOperation(
            readWorkspace,
            call.operation,
            call.inputJson,
            options.nowIso?.() ?? new Date().toISOString(),
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^HEYFORM_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'HEYFORM_OPERATION_FAILED';
        }
        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

function resolveIntegrationProviderFromScope(
  scope: NimiAppScope,
): NimiAppIntegrationProvider | null {
  const viaSdk = getLocalIntegrationProvider(scope.client);
  if (viaSdk) return viaSdk;

  const candidate = (
    scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
  ).integration;
  if (
    candidate &&
    typeof candidate.registerProvider === 'function' &&
    typeof candidate.unregisterProvider === 'function' &&
    typeof candidate.pollProvider === 'function' &&
    typeof candidate.completeProvider === 'function'
  ) {
    return candidate as NimiAppIntegrationProvider;
  }
  return null;
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.heyform.forms.v1`
 * whenever a connected Runtime scope is active. Unregisters cleanly on disconnect/revoke,
 * renders zero intrusive UI, and never opens Nimi Center automatically.
 */
export function attachHeyFormProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly readWorkspace?: () => HeyFormWorkspace;
  } = {},
): () => void {
  const readWorkspace = options.readWorkspace ?? loadWorkspace;
  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const provider = resolveIntegrationProviderFromScope(scope);
    if (!provider) return;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveHeyFormScope(provider, readWorkspace, controller.signal)
      .catch(() => {
        // Provider unavailable or integration.provide not granted on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}

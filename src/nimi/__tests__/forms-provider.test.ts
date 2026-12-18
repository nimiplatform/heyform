import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { describe, expect, it, vi } from 'vitest';
import { createStarterWorkspace } from '../../heyform/starterData';
import {
  dispatchHeyFormOperation,
  HEYFORM_FORMS_DISPLAY_NAME,
  HEYFORM_FORMS_INTEGRATION_ID,
  HEYFORM_FORMS_OPERATIONS,
  HEYFORM_LIST_RESPONSES_OP,
  selectFormResponsesSnapshot,
  serveHeyFormScope,
} from '../forms-provider';

describe('HeyForm cross-app integration provider (io.github.nimiplatform.heyform.forms.v1)', () => {
  it('declares forms.list_responses with read effect, no retry, and no cancel support', () => {
    expect(HEYFORM_FORMS_INTEGRATION_ID).toBe('io.github.nimiplatform.heyform.forms.v1');
    expect(HEYFORM_FORMS_DISPLAY_NAME).toBe('HeyForm · Conversational Forms');
    expect(HEYFORM_FORMS_OPERATIONS).toHaveLength(1);
    expect(HEYFORM_FORMS_OPERATIONS[0]).toMatchObject({
      name: HEYFORM_LIST_RESPONSES_OP,
      effect: 'read',
      retryPolicy: 'none',
      supportsCancel: false,
    });
  });

  it('lists active forms and recent response summaries by default, and supports status/formId filtering', () => {
    const ws = createStarterWorkspace();

    const activeSnapshot = selectFormResponsesSnapshot(ws, {}, '2026-06-01T12:00:00.000Z');
    expect(activeSnapshot.asOf).toBe('2026-06-01T12:00:00.000Z');
    // Starter workspace has 2 active forms (NPS Survey + Workshop RSVP) and 1 draft (Client Intake)
    expect(activeSnapshot.activeFormCount).toBe(2);
    expect(activeSnapshot.totalForms).toBe(2);
    expect(activeSnapshot.totalResponses).toBe(11); // 8 + 3

    const npsEntry = activeSnapshot.forms.find((f) => f.formId === 'frm_nps_feedback');
    expect(npsEntry).toBeDefined();
    expect(npsEntry?.responseCount).toBe(8);
    expect(npsEntry?.npsScore).toBe(25);
    expect(npsEntry?.recentResponses).toHaveLength(8);
    expect(
      Object.keys(npsEntry?.recentResponses[0]?.answers ?? {}).some((k) =>
        k.includes('How likely are you to recommend'),
      ),
    ).toBe(true);

    const allSnapshot = selectFormResponsesSnapshot(ws, {
      status: 'all',
      limit: 2,
    });
    expect(allSnapshot.totalForms).toBe(3);
    expect(allSnapshot.forms[0].recentResponses).toHaveLength(2);

    const singleSnapshot = selectFormResponsesSnapshot(ws, {
      formId: 'frm_client_intake',
      status: 'all',
      includeResponses: false,
    });
    expect(singleSnapshot.totalForms).toBe(1);
    expect(singleSnapshot.forms[0].status).toBe('draft');
    expect(singleSnapshot.forms[0].recentResponses).toEqual([]);
  });

  it('registers, serves forms.list_responses calls, handles errors, and unregisters cleanly on abort', async () => {
    const ws = createStarterWorkspace();
    const controller = new AbortController();
    let pollStep = 0;

    const completedCalls: Array<{ callId: string; resultJson: string; errorCode: string }> = [];

    const provider: NimiAppIntegrationProvider = {
      registerProvider: vi.fn(async () => ({ targetRef: 'target-heyform-1' }) as never),
      unregisterProvider: vi.fn(async () => ({}) as never),
      pollProvider: vi.fn(async () => {
        pollStep += 1;
        if (pollStep === 1) {
          return {
            calls: [
              {
                callId: 'call-1',
                targetRef: 'target-heyform-1',
                operation: HEYFORM_LIST_RESPONSES_OP,
                inputJson: JSON.stringify({ status: 'active', limit: 3 }),
                consumerDisplayName: 'Partner App',
                consumerRef: 'consumer-1',
                inputAssets: [],
              },
              {
                callId: 'call-2',
                targetRef: 'target-heyform-1',
                operation: 'forms.unknown_op',
                inputJson: '{}',
                consumerDisplayName: 'Partner App',
                consumerRef: 'consumer-1',
                inputAssets: [],
              },
            ],
            canceledCallIds: [],
          };
        }
        controller.abort();
        return { calls: [], canceledCallIds: [] };
      }),
      completeProvider: vi.fn(async (req) => {
        completedCalls.push(req);
        return {} as never;
      }),
    };

    await serveHeyFormScope(provider, () => ws, controller.signal, {
      nowIso: () => '2026-06-02T08:00:00.000Z',
    });

    expect(provider.registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: HEYFORM_FORMS_INTEGRATION_ID,
        displayName: HEYFORM_FORMS_DISPLAY_NAME,
      }),
    );

    expect(completedCalls).toHaveLength(2);
    expect(completedCalls[0].errorCode).toBe('');
    const parsedResult = JSON.parse(completedCalls[0].resultJson);
    expect(parsedResult.totalForms).toBe(2);
    expect(parsedResult.forms[0].recentResponses).toHaveLength(3);

    expect(completedCalls[1].errorCode).toBe('HEYFORM_UNSUPPORTED_OPERATION');
    expect(provider.unregisterProvider).toHaveBeenCalledWith({
      targetRef: 'target-heyform-1',
    });
  });

  it('rejects non-object JSON input cleanly', () => {
    const ws = createStarterWorkspace();
    expect(() => dispatchHeyFormOperation(() => ws, HEYFORM_LIST_RESPONSES_OP, '[]')).toThrow(
      'HEYFORM_INVALID_INPUT',
    );
  });
});

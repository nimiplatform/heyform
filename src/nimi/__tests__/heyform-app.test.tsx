import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { HEYFORM_STORAGE_KEY } from '../../heyform/storage';
import { setRequireRuntimeOverride } from '../runtime';

describe('HeyForm App integration — Dashboard, Builder, Runner, Responses, AI Drawer & Transient Disconnect Safety', () => {
  let shellEl: HTMLElement | null = null;

  beforeEach(() => {
    window.localStorage.clear();
    setRequireRuntimeOverride(null);
    shellEl = document.createElement('nimi-shell');
    shellEl.setAttribute('app-id', 'io.github.nimiplatform.heyform');
    document.body.appendChild(shellEl);
  });

  afterEach(() => {
    setRequireRuntimeOverride(null);
    if (shellEl && shellEl.parentNode) {
      shellEl.parentNode.removeChild(shellEl);
    }
    shellEl = null;
  });

  it('renders Forms Dashboard immediately without login walls and keeps <nimi-model-pill> only inside the AI drawer', () => {
    render(<App />);

    expect(screen.getByTestId('heyform-dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('heyform-form-card-frm_nps_feedback')).toBeInTheDocument();
    expect(screen.getByTestId('heyform-form-card-frm_workshop_rsvp')).toBeInTheDocument();
    expect(screen.getByTestId('heyform-form-card-frm_client_intake')).toBeInTheDocument();

    // ZERO permanent <nimi-model-pill> outside the on-demand AI drawer
    expect(document.querySelector('nimi-model-pill')).toBeNull();

    // Opening AI drawer mounts the single <nimi-model-pill slot-id="form_architect">
    fireEvent.click(screen.getByTestId('heyform-open-ai-btn'));
    const pill = document.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('form_architect');

    // Closing drawer unmounts it again
    fireEvent.click(screen.getByTestId('heyform-ai-close-btn'));
    expect(document.querySelector('nimi-model-pill')).toBeNull();
  });

  it('builds a form, adds/reorders blocks, runs conversational keyboard flow, and persists real local submissions', async () => {
    render(<App />);

    // Open Visual Form Builder for Workshop RSVP
    fireEvent.click(screen.getByTestId('heyform-open-builder-frm_workshop_rsvp'));
    expect(screen.getByTestId('heyform-builder')).toBeInTheDocument();

    // Add a new Rating Stars block
    fireEvent.click(screen.getByTestId('heyform-add-field-btn'));
    expect(screen.getByTestId('heyform-add-field-palette')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('heyform-add-type-rating'));

    // Edit newly added field title
    const titleInput = screen.getByTestId('heyform-inspector-title');
    fireEvent.change(titleInput, { target: { value: 'Excitement level for the workshop?' } });
    expect(screen.getByTestId('heyform-builder-preview-stage')).toHaveTextContent(
      'Excitement level for the workshop?',
    );

    // Return to Dashboard and run Product Feedback NPS Survey
    fireEvent.click(screen.getByTestId('heyform-nav-dashboard'));
    fireEvent.click(screen.getByTestId('heyform-open-runner-frm_nps_feedback'));
    expect(screen.getByTestId('heyform-runner')).toBeInTheDocument();

    // Step 1: Welcome statement -> press Enter to advance
    fireEvent.keyDown(window, { key: 'Enter' });

    // Step 2: Opinion scale (required) -> pressing Enter without answering triggers validation error
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByTestId('heyform-runner-error')).toHaveTextContent(/required/i);

    // Pick 9 and press Enter
    fireEvent.click(screen.getByTestId('heyform-runner-scale-9'));
    fireEvent.keyDown(window, { key: 'Enter' });

    // Step 3: Multiple choice -> select first option and advance
    fireEvent.click(screen.getByTestId('heyform-runner-choice-0'));
    fireEvent.keyDown(window, { key: 'Enter' });

    // Step 4: Rating stars -> pick 5 stars and advance
    fireEvent.click(screen.getByTestId('heyform-runner-rating-5'));
    fireEvent.keyDown(window, { key: 'Enter' });

    // Step 5: Checkboxes -> pick first option and advance
    fireEvent.click(screen.getByTestId('heyform-runner-checkbox-0'));
    fireEvent.keyDown(window, { key: 'Enter' });

    // Step 6: Long text -> enter feedback and click Next
    fireEvent.change(screen.getByTestId('heyform-runner-textarea'), {
      target: { value: 'Loving the fast keyboard runner!' },
    });
    fireEvent.click(screen.getByTestId('heyform-runner-next-btn'));

    // Step 7: Yes/No -> choose No -> conditional Email question (Step 8) is skipped so button becomes Submit!
    fireEvent.click(screen.getByTestId('heyform-runner-no'));
    fireEvent.click(screen.getByTestId('heyform-runner-submit-btn'));

    // Thank-you screen confirms local save
    expect(screen.getByTestId('heyform-runner-thankyou')).toBeInTheDocument();

    // Jump straight to Responses & Insights -> count is now 9 (8 starter + 1 new)
    fireEvent.click(screen.getByTestId('heyform-runner-view-responses-btn'));
    expect(screen.getByTestId('heyform-responses-view')).toBeInTheDocument();
    expect(screen.getByTestId('heyform-responses-kpi-total')).toHaveTextContent('9');

    // Switch to Responses Table and verify the newly submitted answer appears
    fireEvent.click(screen.getByTestId('heyform-responses-tab-table'));
    expect(screen.getByTestId('heyform-responses-table')).toHaveTextContent(
      'Loving the fast keyboard runner!',
    );

    // Confirm localStorage persisted the 9th response
    const stored = JSON.parse(window.localStorage.getItem(HEYFORM_STORAGE_KEY) || '{}');
    const savedNpsCount = (stored.responses ?? []).filter(
      (r: { formId: string }) => r.formId === 'frm_nps_feedback',
    ).length;
    expect(savedNpsCount).toBe(9);
  });

  it('creates a generated form in 1 click via the AI Form Architect drawer', async () => {
    const controller = new AbortController();
    setRequireRuntimeOverride(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => {
                const payload = JSON.stringify({
                  title: 'Speaker Feedback 2026',
                  description: 'Conference speaker NPS and session quality check',
                  themeAccent: '#4F46E5',
                  fields: [
                    { type: 'opinion_scale', title: 'Conference NPS', required: true },
                    { type: 'rating', title: 'Session quality rating', required: true },
                  ],
                });
                async function* gen() {
                  yield { type: 'delta' as const, text: payload };
                  yield { type: 'completed' as const };
                }
                return Object.assign(gen(), { cancel: vi.fn() });
              },
            },
          },
        },
      } as never,
    }));

    render(<App />);
    fireEvent.click(screen.getByTestId('heyform-dashboard-ai-btn'));
    fireEvent.click(screen.getByTestId('heyform-ai-sample-prompt-0'));
    fireEvent.click(screen.getByTestId('heyform-ai-generate-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('heyform-ai-draft-preview')).toBeInTheDocument();
    });
    expect(screen.getByTestId('heyform-ai-draft-preview')).toHaveTextContent(
      'Speaker Feedback 2026',
    );

    fireEvent.click(screen.getByTestId('heyform-ai-create-form-btn'));

    // Drawer closes and opens the newly generated form in Builder
    expect(screen.queryByTestId('heyform-ai-drawer')).toBeNull();
    expect(screen.getByTestId('heyform-builder')).toBeInTheDocument();
    expect(screen.getByTestId('heyform-builder-title-input')).toHaveValue(
      'Speaker Feedback 2026',
    );
  });

  it('NEVER clears local forms or responses on transient nimi:scope-change({ scope: null, retained: true })', () => {
    render(<App />);

    // Create a brand-new local form so we verify user-authored edits also survive transient disconnect
    fireEvent.click(screen.getByTestId('heyform-new-form-btn'));
    fireEvent.change(screen.getByTestId('heyform-builder-title-input'), {
      target: { value: 'My Unsaved-Cloud Local Form' },
    });
    fireEvent.click(screen.getByTestId('heyform-nav-dashboard'));

    expect(screen.getByTestId('heyform-kpi-total-forms')).toHaveTextContent('4');
    expect(screen.getByTestId('heyform-kpi-total-responses')).toHaveTextContent('13');

    // Dispatch transient disconnect event on <nimi-shell>
    shellEl?.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: true, reason: 'transient-disconnect' },
      }),
    );

    // Forms and collected responses remain 100% intact
    expect(screen.getByTestId('heyform-kpi-total-forms')).toHaveTextContent('4');
    expect(screen.getByTestId('heyform-kpi-total-responses')).toHaveTextContent('13');
    expect(screen.getByText('My Unsaved-Cloud Local Form')).toBeInTheDocument();

    const stored = JSON.parse(window.localStorage.getItem(HEYFORM_STORAGE_KEY) || '{}');
    expect(stored.forms).toHaveLength(4);
    expect(stored.responses).toHaveLength(13);
  });
});

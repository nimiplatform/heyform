import { describe, expect, it, vi } from 'vitest';
import { createStarterWorkspace } from '../../heyform/starterData';
import {
  materializeGeneratedForm,
  parseGeneratedFormResponse,
  SLOT_FORM_ARCHITECT,
  streamGenerateForm,
  streamSynthesizeResponses,
} from '../architect';
import { NIMI_CONNECTION_REQUIRED_REASON_CODE, type RequireRuntimeFn } from '../runtime';

describe('HeyForm AI Form Architect & Response Synthesizer', () => {
  it('parses fenced JSON form output and normalizes field type aliases cleanly', () => {
    const raw = `Here is your survey:
\`\`\`json
{
  "title": "Post-Conference Speaker Feedback",
  "description": "Measure attendee NPS and individual session ratings.",
  "themeAccent": "#7C3AED",
  "thankYouTitle": "Thanks for attending!",
  "thankYouMessage": "Your feedback helps us book even better speakers next year.",
  "fields": [
    { "type": "welcome", "title": "Share your conference highlights", "buttonText": "Let's go" },
    { "type": "nps", "title": "How likely are you to recommend the conference?", "required": true },
    { "type": "stars", "title": "Rate the keynote speaker", "ratingMax": 5, "required": true },
    { "type": "radio", "title": "Which track did you attend?", "options": ["AI Systems", "Frontend Craft", "Infra"], "required": true },
    { "type": "multiselect", "title": "What topics should we expand?", "choices": ["Workshops", "Lightning Talks"] },
    { "type": "textarea", "title": "Any standout moments or suggestions?", "required": false }
  ]
}
\`\`\``;

    const draft = parseGeneratedFormResponse(raw, 'Post-conference speaker feedback survey');
    expect(draft.title).toBe('Post-Conference Speaker Feedback');
    expect(draft.themeAccent).toBe('#7C3AED');
    expect(draft.fields).toHaveLength(6);
    expect(draft.fields.map((f) => f.type)).toEqual([
      'statement',
      'opinion_scale',
      'rating',
      'multiple_choice',
      'checkboxes',
      'long_text',
    ]);
    expect(draft.fields[3].choices?.map((c) => c.label)).toEqual([
      'AI Systems',
      'Frontend Craft',
      'Infra',
    ]);

    const form = materializeGeneratedForm(draft);
    expect(form.id).toMatch(/^frm_/);
    expect(form.status).toBe('active');
    expect(form.fields).toHaveLength(6);
  });

  it('falls back cleanly to a structured conversational draft when model returns prose', () => {
    const draft = parseGeneratedFormResponse(
      'Sorry, I cannot output JSON right now.',
      'Post-conference speaker feedback survey with NPS and session ratings',
    );
    expect(draft.fields.length).toBeGreaterThanOrEqual(5);
    expect(draft.fields.some((f) => f.type === 'opinion_scale')).toBe(true);
    expect(draft.fields.some((f) => f.type === 'rating')).toBe(true);
    expect(draft.fields.some((f) => f.type === 'email' && Boolean(f.displayRule))).toBe(true);
  });

  it('returns connection-required cleanly when Nimi Runtime is disconnected', async () => {
    const requireRuntimeFn: RequireRuntimeFn = vi.fn(async () => ({
      ok: false as const,
      reason: 'disconnected' as const,
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
    }));

    const outcome = await streamGenerateForm({
      goalPrompt: 'Customer onboarding feedback form',
      requireRuntimeFn,
    });

    expect(outcome).toEqual({ status: 'connection-required' });
    expect(requireRuntimeFn).toHaveBeenCalledWith(
      expect.objectContaining({
        slotId: SLOT_FORM_ARCHITECT,
        action: 'ai',
      }),
    );
  });

  it('streams AI form generation and response synthesis via slot form_architect', async () => {
    const fakeFormJson = JSON.stringify({
      title: 'Beta Launch Pulse',
      description: 'Quick beta survey',
      themeAccent: '#106BF3',
      fields: [
        { type: 'opinion_scale', title: 'How likely are you to recommend the beta?', required: true },
        { type: 'long_text', title: 'Biggest blocker?', required: false },
      ],
    });

    const streamTurn = vi.fn(async (req: { selection: { slotId: string } }) => {
      const text =
        req.selection.slotId === SLOT_FORM_ARCHITECT ? fakeFormJson : '## Summary\nGreat!';
      async function* gen() {
        yield { type: 'delta' as const, text: text.slice(0, 20) };
        yield { type: 'delta' as const, text: text.slice(20) };
        yield { type: 'completed' as const };
      }
      return Object.assign(gen(), { cancel: vi.fn() });
    });

    const controller = new AbortController();
    const requireRuntimeFn: RequireRuntimeFn = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: {
          ai: { text: { streamTurn } },
        },
      } as never,
    }));

    const deltas: string[] = [];
    const genOutcome = await streamGenerateForm({
      goalPrompt: 'Beta launch pulse survey',
      onDelta: (d) => deltas.push(d),
      requireRuntimeFn,
    });

    expect(genOutcome.status).toBe('completed');
    if (genOutcome.status === 'completed') {
      expect(genOutcome.draft.title).toBe('Beta Launch Pulse');
      expect(genOutcome.draft.fields).toHaveLength(2);
    }
    expect(deltas.length).toBe(2);

    // Now test response synthesis streaming
    streamTurn.mockImplementationOnce(async () => {
      async function* gen() {
        yield { type: 'delta' as const, text: '### Executive Summary\n' };
        yield { type: 'delta' as const, text: 'NPS is +25 across 8 responses.' };
        yield { type: 'completed' as const };
      }
      return Object.assign(gen(), { cancel: vi.fn() });
    });

    const ws = createStarterWorkspace();
    const npsForm = ws.forms[0];
    const npsResponses = ws.responses.filter((r) => r.formId === npsForm.id);
    const synthOutcome = await streamSynthesizeResponses({
      form: npsForm,
      responses: npsResponses,
      requireRuntimeFn,
    });

    expect(synthOutcome.status).toBe('completed');
    if (synthOutcome.status === 'completed') {
      expect(synthOutcome.synthesis).toContain('NPS is +25 across 8 responses.');
    }
  });
});

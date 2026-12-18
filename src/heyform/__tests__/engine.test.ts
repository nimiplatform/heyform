import { describe, expect, it } from 'vitest';
import {
  createBlankForm,
  createDefaultField,
  createSubmittedResponse,
  duplicateFormSchema,
  evaluateRuleCondition,
  isFieldVisible,
  resolveNextStep,
  validateFieldAnswer,
} from '../engine';
import { THANK_YOU_TARGET_ID, type FormField, type FormSchema } from '../types';

describe('HeyForm schema, validation & conditional logic engine', () => {
  it('validates required fields, email addresses, numbers, ratings, and opinion scales', () => {
    const reqText: FormField = { ...createDefaultField('short_text'), required: true };
    expect(validateFieldAnswer(reqText, '')).toBe('This question is required.');
    expect(validateFieldAnswer(reqText, '   ')).toBe('This question is required.');
    expect(validateFieldAnswer(reqText, 'Ada Lovelace')).toBeNull();

    const emailField: FormField = { ...createDefaultField('email'), required: true };
    expect(validateFieldAnswer(emailField, 'not-an-email')).toBe(
      'Please enter a valid email address.',
    );
    expect(validateFieldAnswer(emailField, 'ada@analytical.io')).toBeNull();

    const numField: FormField = {
      ...createDefaultField('number'),
      required: true,
      numberMin: 2,
      numberMax: 50,
    };
    expect(validateFieldAnswer(numField, 1)).toMatch(/at least 2/i);
    expect(validateFieldAnswer(numField, 60)).toMatch(/no greater than 50/i);
    expect(validateFieldAnswer(numField, 12)).toBeNull();

    const scaleField: FormField = { ...createDefaultField('opinion_scale'), required: true };
    expect(validateFieldAnswer(scaleField, 11)).toMatch(/between 1 and 10/i);
    expect(validateFieldAnswer(scaleField, 9)).toBeNull();

    const statementField = createDefaultField('statement');
    expect(validateFieldAnswer(statementField, undefined)).toBeNull();
  });

  it('evaluates conditional display rules and skips hidden fields in the runner', () => {
    const q1: FormField = { ...createDefaultField('yes_no'), id: 'q1', title: 'Follow up?' };
    const q2: FormField = {
      ...createDefaultField('email'),
      id: 'q2',
      title: 'Your email',
      displayRule: { sourceFieldId: 'q1', operator: 'equals', value: 'Yes' },
    };
    const q3: FormField = { ...createDefaultField('short_text'), id: 'q3', title: 'Final note' };
    const fields = [q1, q2, q3];

    expect(isFieldVisible(q2, { q1: 'No' })).toBe(false);
    expect(isFieldVisible(q2, { q1: 'Yes' })).toBe(true);

    // When q1 = No, advancing from index 0 skips q2 (index 1) directly to q3 (index 2)
    expect(resolveNextStep(fields, 0, { q1: 'No' })).toBe(2);
    // When q1 = Yes, advancing from index 0 goes to q2 (index 1)
    expect(resolveNextStep(fields, 0, { q1: 'Yes' })).toBe(1);
  });

  it('evaluates forward jump rules including direct jump to thank_you ending', () => {
    const q1: FormField = {
      ...createDefaultField('opinion_scale'),
      id: 'q1',
      jumpRule: { operator: 'lte', value: '6', targetFieldId: 'q3' },
    };
    const q2: FormField = {
      ...createDefaultField('yes_no'),
      id: 'q2',
      jumpRule: { operator: 'equals', value: 'No', targetFieldId: THANK_YOU_TARGET_ID },
    };
    const q3: FormField = { ...createDefaultField('long_text'), id: 'q3' };
    const fields = [q1, q2, q3];

    expect(resolveNextStep(fields, 0, { q1: 5 })).toBe(2);
    expect(resolveNextStep(fields, 0, { q1: 9 })).toBe(1);
    expect(resolveNextStep(fields, 1, { q1: 9, q2: 'No' })).toBe(THANK_YOU_TARGET_ID);
    expect(resolveNextStep(fields, 1, { q1: 9, q2: 'Yes' })).toBe(2);
  });

  it('supports contains, gte, not_equals, and is_answered operators', () => {
    expect(evaluateRuleCondition('Visual Workflow Builder', 'contains', 'workflow')).toBe(true);
    expect(evaluateRuleCondition(['A', 'B'], 'equals', 'b')).toBe(true);
    expect(evaluateRuleCondition(8, 'gte', '8')).toBe(true);
    expect(evaluateRuleCondition(7, 'gte', '8')).toBe(false);
    expect(evaluateRuleCondition('hello', 'is_answered', '')).toBe(true);
    expect(evaluateRuleCondition('', 'is_answered', '')).toBe(false);
  });

  it('duplicates a form schema with fresh IDs and remapped conditional rule references', () => {
    const base = createBlankForm('Original Form');
    const q1 = base.fields[1];
    const q2: FormField = {
      ...createDefaultField('email'),
      displayRule: { sourceFieldId: q1.id, operator: 'is_answered', value: '' },
    };
    const form: FormSchema = {
      ...base,
      status: 'active',
      fields: [base.fields[0], { ...q1, jumpRule: { operator: 'equals', value: 'Skip', targetFieldId: q2.id } }, q2],
    };

    const copy = duplicateFormSchema(form);
    expect(copy.id).not.toBe(form.id);
    expect(copy.title).toBe('Original Form (Copy)');
    expect(copy.status).toBe('draft');
    expect(copy.fields[1].id).not.toBe(form.fields[1].id);
    expect(copy.fields[2].id).not.toBe(form.fields[2].id);
    expect(copy.fields[1].jumpRule?.targetFieldId).toBe(copy.fields[2].id);
    expect(copy.fields[2].displayRule?.sourceFieldId).toBe(copy.fields[1].id);
  });

  it('records only visible field answers when creating a submitted response', () => {
    const q1: FormField = { ...createDefaultField('yes_no'), id: 'q1' };
    const q2: FormField = {
      ...createDefaultField('email'),
      id: 'q2',
      displayRule: { sourceFieldId: 'q1', operator: 'equals', value: 'Yes' },
    };
    const form: FormSchema = {
      ...createBlankForm('Intake'),
      fields: [q1, q2],
    };

    const response = createSubmittedResponse(
      form,
      { q1: 'No', q2: 'stale@example.com' },
      42,
      '2026-06-01T10:00:00.000Z',
    );
    expect(response.completed).toBe(true);
    expect(response.durationSeconds).toBe(42);
    expect(response.answers).toEqual({ q1: 'No' });
  });
});

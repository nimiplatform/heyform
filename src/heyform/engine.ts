import {
  THANK_YOU_TARGET_ID,
  type AnswerValue,
  type DisplayRule,
  type FieldChoice,
  type FieldType,
  type FormField,
  type FormResponse,
  type FormSchema,
  type RuleOperator,
} from './types';

let idCounter = 1;

export function createId(prefix: string): string {
  idCounter += 1;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}${rand}`;
}

export function createDefaultChoices(labels: readonly string[] = ['Option A', 'Option B', 'Option C']): FieldChoice[] {
  return labels.map((label) => ({
    id: createId('ch'),
    label,
  }));
}

export function createDefaultField(type: FieldType): FormField {
  const id = createId('fld');
  switch (type) {
    case 'short_text':
      return {
        id,
        type,
        title: 'What is your name or role?',
        description: '',
        required: false,
        placeholder: 'Type your answer here...',
      };
    case 'long_text':
      return {
        id,
        type,
        title: 'Share any additional thoughts or context',
        description: '',
        required: false,
        placeholder: 'Write as much detail as you like...',
      };
    case 'multiple_choice':
      return {
        id,
        type,
        title: 'Which option best describes your choice?',
        description: 'Pick one option below.',
        required: true,
        choices: createDefaultChoices(['First option', 'Second option', 'Third option']),
      };
    case 'checkboxes':
      return {
        id,
        type,
        title: 'Select all options that apply',
        description: 'Choose as many as you like.',
        required: false,
        choices: createDefaultChoices(['Feature A', 'Feature B', 'Feature C']),
      };
    case 'rating':
      return {
        id,
        type,
        title: 'How would you rate your experience?',
        description: '',
        required: true,
        ratingMax: 5,
      };
    case 'opinion_scale':
      return {
        id,
        type,
        title: 'How likely are you to recommend this to a colleague?',
        description: '',
        required: true,
        scaleMin: 1,
        scaleMax: 10,
        scaleLeftLabel: 'Not at all likely',
        scaleRightLabel: 'Extremely likely',
      };
    case 'yes_no':
      return {
        id,
        type,
        title: 'Would you like us to follow up with you?',
        description: '',
        required: true,
      };
    case 'email':
      return {
        id,
        type,
        title: 'What is your email address?',
        description: '',
        required: true,
        placeholder: 'name@example.com',
      };
    case 'date':
      return {
        id,
        type,
        title: 'Which date works best for you?',
        description: '',
        required: false,
      };
    case 'number':
      return {
        id,
        type,
        title: 'How many people are on your team?',
        description: '',
        required: false,
        placeholder: 'Enter a number',
      };
    case 'statement':
      return {
        id,
        type,
        title: 'Welcome! Thanks for taking a moment to share your feedback.',
        description: 'This takes less than two minutes.',
        required: false,
        buttonText: 'Start',
      };
  }
}

export function createBlankForm(title = 'Untitled Form'): FormSchema {
  const now = new Date().toISOString();
  return {
    id: createId('frm'),
    title,
    description: 'Conversational form ready for customization.',
    status: 'draft',
    themeAccent: '#106BF3',
    thankYouTitle: 'Thank you for your response!',
    thankYouMessage: 'Your answers have been recorded locally.',
    createdAt: now,
    updatedAt: now,
    fields: [
      {
        ...createDefaultField('statement'),
        title: 'Welcome to this survey',
        description: 'Press Enter or click Start to begin.',
        buttonText: 'Start',
      },
      {
        ...createDefaultField('short_text'),
        title: 'What is your name?',
        required: true,
      },
      {
        ...createDefaultField('opinion_scale'),
        title: 'How satisfied are you overall?',
        required: true,
      },
    ],
  };
}

export function duplicateFormSchema(source: FormSchema): FormSchema {
  const now = new Date().toISOString();
  const fieldIdMap = new Map<string, string>();
  for (const field of source.fields) {
    fieldIdMap.set(field.id, createId('fld'));
  }

  const fields: FormField[] = source.fields.map((field) => {
    const mappedJump = field.jumpRule
      ? {
          ...field.jumpRule,
          targetFieldId:
            field.jumpRule.targetFieldId === THANK_YOU_TARGET_ID
              ? THANK_YOU_TARGET_ID
              : (fieldIdMap.get(field.jumpRule.targetFieldId) ?? field.jumpRule.targetFieldId),
        }
      : null;

    const mappedDisplay = field.displayRule
      ? {
          ...field.displayRule,
          sourceFieldId:
            fieldIdMap.get(field.displayRule.sourceFieldId) ?? field.displayRule.sourceFieldId,
        }
      : null;

    return {
      ...field,
      id: fieldIdMap.get(field.id) ?? createId('fld'),
      choices: field.choices?.map((c) => ({ id: createId('ch'), label: c.label })),
      jumpRule: mappedJump,
      displayRule: mappedDisplay,
    };
  });

  return {
    ...source,
    id: createId('frm'),
    title: `${source.title} (Copy)`,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    fields,
  };
}

export function isAnswerEmpty(value: AnswerValue | undefined): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'number') return !Number.isFinite(value);
  return false;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateFieldAnswer(
  field: FormField,
  value: AnswerValue | undefined,
): string | null {
  if (field.type === 'statement') {
    return null;
  }

  const empty = isAnswerEmpty(value);
  if (field.required && empty) {
    return 'This question is required.';
  }
  if (empty) {
    return null;
  }

  if (field.type === 'email') {
    const str = String(value).trim();
    if (!EMAIL_RE.test(str)) {
      return 'Please enter a valid email address.';
    }
  }

  if (field.type === 'number') {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num)) {
      return 'Please enter a valid number.';
    }
    if (field.numberMin !== undefined && num < field.numberMin) {
      return `Please enter a number of at least ${field.numberMin}.`;
    }
    if (field.numberMax !== undefined && num > field.numberMax) {
      return `Please enter a number no greater than ${field.numberMax}.`;
    }
  }

  if (field.type === 'rating') {
    const num = typeof value === 'number' ? value : Number(value);
    const max = field.ratingMax ?? 5;
    if (!Number.isFinite(num) || num < 1 || num > max) {
      return `Please choose a rating between 1 and ${max}.`;
    }
  }

  if (field.type === 'opinion_scale') {
    const num = typeof value === 'number' ? value : Number(value);
    const min = field.scaleMin ?? 1;
    const max = field.scaleMax ?? 10;
    if (!Number.isFinite(num) || num < min || num > max) {
      return `Please choose a score between ${min} and ${max}.`;
    }
  }

  return null;
}

export function normalizeAnswerComparable(value: AnswerValue | undefined): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.join(', ');
  return String(value).trim();
}

export function evaluateRuleCondition(
  answer: AnswerValue | undefined,
  operator: RuleOperator,
  expectedRaw: string,
): boolean {
  if (operator === 'is_answered') {
    return !isAnswerEmpty(answer);
  }
  if (isAnswerEmpty(answer)) {
    return operator === 'not_equals';
  }

  const expected = expectedRaw.trim();
  const actualNormalized = normalizeAnswerComparable(answer);
  const actualLower = actualNormalized.toLowerCase();
  const expectedLower = expected.toLowerCase();

  switch (operator) {
    case 'equals':
      if (Array.isArray(answer)) {
        return answer.some((item) => item.trim().toLowerCase() === expectedLower);
      }
      return actualLower === expectedLower;
    case 'not_equals':
      if (Array.isArray(answer)) {
        return !answer.some((item) => item.trim().toLowerCase() === expectedLower);
      }
      return actualLower !== expectedLower;
    case 'contains':
      return actualLower.includes(expectedLower);
    case 'gte': {
      const actualNum = Number(answer);
      const expectedNum = Number(expected);
      return Number.isFinite(actualNum) && Number.isFinite(expectedNum) && actualNum >= expectedNum;
    }
    case 'lte': {
      const actualNum = Number(answer);
      const expectedNum = Number(expected);
      return Number.isFinite(actualNum) && Number.isFinite(expectedNum) && actualNum <= expectedNum;
    }
    default:
      return false;
  }
}

export function isFieldVisible(
  field: FormField,
  answers: Readonly<Record<string, AnswerValue>>,
): boolean {
  const rule: DisplayRule | null | undefined = field.displayRule;
  if (!rule || !rule.sourceFieldId) return true;
  return evaluateRuleCondition(answers[rule.sourceFieldId], rule.operator, rule.value);
}

/**
 * Resolves the next step index in `form.fields`, or `'thank_you'` when the runner should submit.
 * Evaluates current field's `jumpRule` first (forward-only to avoid infinite loops),
 * then advances sequentially skipping any fields hidden by a `displayRule`.
 */
export function resolveNextStep(
  fields: readonly FormField[],
  currentIndex: number,
  answers: Readonly<Record<string, AnswerValue>>,
): number | typeof THANK_YOU_TARGET_ID {
  const currentField = fields[currentIndex];
  if (!currentField) return THANK_YOU_TARGET_ID;

  if (currentField.jumpRule) {
    const matched = evaluateRuleCondition(
      answers[currentField.id],
      currentField.jumpRule.operator,
      currentField.jumpRule.value,
    );
    if (matched) {
      if (currentField.jumpRule.targetFieldId === THANK_YOU_TARGET_ID) {
        return THANK_YOU_TARGET_ID;
      }
      const targetIdx = fields.findIndex((f) => f.id === currentField.jumpRule!.targetFieldId);
      if (targetIdx > currentIndex) {
        // If the jump target itself has a display rule that is true (or none), land on it.
        if (isFieldVisible(fields[targetIdx], answers)) {
          return targetIdx;
        }
        // Otherwise walk forward from targetIdx to next visible field.
        for (let i = targetIdx + 1; i < fields.length; i += 1) {
          if (isFieldVisible(fields[i], answers)) return i;
        }
        return THANK_YOU_TARGET_ID;
      }
    }
  }

  for (let i = currentIndex + 1; i < fields.length; i += 1) {
    if (isFieldVisible(fields[i], answers)) {
      return i;
    }
  }

  return THANK_YOU_TARGET_ID;
}

export function getFirstVisibleFieldIndex(
  fields: readonly FormField[],
  answers: Readonly<Record<string, AnswerValue>>,
): number {
  for (let i = 0; i < fields.length; i += 1) {
    if (isFieldVisible(fields[i], answers)) return i;
  }
  return 0;
}

export function getQuestionNumberMap(fields: readonly FormField[]): Readonly<Record<string, number>> {
  const map: Record<string, number> = {};
  let num = 0;
  for (const field of fields) {
    if (field.type !== 'statement') {
      num += 1;
      map[field.id] = num;
    }
  }
  return map;
}

export function formatAnswerForDisplay(
  field: FormField,
  value: AnswerValue | undefined,
): string {
  if (isAnswerEmpty(value)) return '—';
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  if (field.type === 'yes_no') {
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
  }
  if (field.type === 'rating') {
    return `${value} / ${field.ratingMax ?? 5} ★`;
  }
  if (field.type === 'opinion_scale') {
    return `${value} / ${field.scaleMax ?? 10}`;
  }
  return String(value);
}

export function escapeCsvCell(raw: string): string {
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function generateResponsesCsv(
  form: FormSchema,
  responses: readonly FormResponse[],
): string {
  const answerableFields = form.fields.filter((f) => f.type !== 'statement');
  const headers = [
    'Response ID',
    'Submitted At',
    'Status',
    'Duration (s)',
    ...answerableFields.map((f) => f.title),
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const resp of responses) {
    const cols = [
      resp.id,
      resp.submittedAt,
      resp.completed ? 'Completed' : 'Partial',
      String(resp.durationSeconds),
      ...answerableFields.map((field) => {
        const val = resp.answers[field.id];
        if (isAnswerEmpty(val)) return '';
        if (Array.isArray(val)) return val.join('; ');
        if (typeof val === 'boolean') return val ? 'Yes' : 'No';
        return String(val);
      }),
    ];
    rows.push(cols.map(escapeCsvCell).join(','));
  }

  return rows.join('\n');
}

export function createSubmittedResponse(
  form: FormSchema,
  answers: Readonly<Record<string, AnswerValue>>,
  durationSeconds: number,
  submittedAt: string = new Date().toISOString(),
): FormResponse {
  // Persist only answers for fields that are currently in the form and visible under the submitted answers
  const cleaned: Record<string, AnswerValue> = {};
  for (const field of form.fields) {
    if (field.type === 'statement') continue;
    if (!isFieldVisible(field, answers)) continue;
    const val = answers[field.id];
    if (!isAnswerEmpty(val)) {
      cleaned[field.id] = Array.isArray(val) ? [...val] : val;
    }
  }

  return {
    id: createId('resp'),
    formId: form.id,
    submittedAt,
    completed: true,
    durationSeconds: Math.max(1, Math.round(durationSeconds)),
    answers: cleaned,
  };
}

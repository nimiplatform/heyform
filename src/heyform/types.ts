export type FieldType =
  | 'short_text'
  | 'long_text'
  | 'multiple_choice'
  | 'checkboxes'
  | 'rating'
  | 'opinion_scale'
  | 'yes_no'
  | 'email'
  | 'date'
  | 'number'
  | 'statement';

export type FormStatus = 'active' | 'draft';

export type RuleOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'gte'
  | 'lte'
  | 'is_answered';

export interface FieldChoice {
  readonly id: string;
  readonly label: string;
}

/**
 * Evaluates against THIS field's answer when advancing in the runner.
 * If matched, jumps directly to `targetFieldId` (or `'thank_you'` to finish the form).
 */
export interface JumpRule {
  readonly operator: RuleOperator;
  readonly value: string;
  readonly targetFieldId: string; // field id or 'thank_you'
}

/**
 * Evaluates against an EARLIER field's answer.
 * If set, this field is shown only when the condition matches.
 */
export interface DisplayRule {
  readonly sourceFieldId: string;
  readonly operator: RuleOperator;
  readonly value: string;
}

export interface FormField {
  readonly id: string;
  readonly type: FieldType;
  readonly title: string;
  readonly description?: string;
  readonly required: boolean;
  readonly placeholder?: string;
  readonly buttonText?: string; // statement CTA text
  readonly choices?: readonly FieldChoice[];
  readonly ratingMax?: number; // default 5 for 'rating'
  readonly scaleMin?: number; // default 1 for 'opinion_scale'
  readonly scaleMax?: number; // default 10 for 'opinion_scale'
  readonly scaleLeftLabel?: string;
  readonly scaleRightLabel?: string;
  readonly numberMin?: number;
  readonly numberMax?: number;
  readonly jumpRule?: JumpRule | null;
  readonly displayRule?: DisplayRule | null;
}

export type AnswerValue = string | number | boolean | readonly string[] | null;

export interface FormResponse {
  readonly id: string;
  readonly formId: string;
  readonly submittedAt: string; // ISO timestamp
  readonly completed: boolean;
  readonly durationSeconds: number;
  readonly answers: Readonly<Record<string, AnswerValue>>;
}

export interface FormSchema {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: FormStatus;
  readonly themeAccent: string;
  readonly thankYouTitle: string;
  readonly thankYouMessage: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly fields: readonly FormField[];
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface HeyFormWorkspace {
  readonly version: 1;
  readonly themePreference: ThemePreference;
  readonly forms: readonly FormSchema[];
  readonly responses: readonly FormResponse[];
}

export interface FieldTypeMeta {
  readonly type: FieldType;
  readonly label: string;
  readonly shortLabel: string;
  readonly category: 'Text' | 'Choice' | 'Rating' | 'Contact & Data' | 'Layout';
  readonly badgeBg: string;
  readonly badgeText: string;
  readonly supportsRequired: boolean;
  readonly supportsChoices: boolean;
}

export const FIELD_TYPE_CATALOG: readonly FieldTypeMeta[] = Object.freeze([
  {
    type: 'short_text',
    label: 'Short Text',
    shortLabel: 'Short text',
    category: 'Text',
    badgeBg: '#dcfce7',
    badgeText: '#15803d',
    supportsRequired: true,
    supportsChoices: false,
  },
  {
    type: 'long_text',
    label: 'Long Text',
    shortLabel: 'Long text',
    category: 'Text',
    badgeBg: '#dcfce7',
    badgeText: '#15803d',
    supportsRequired: true,
    supportsChoices: false,
  },
  {
    type: 'multiple_choice',
    label: 'Multiple Choice',
    shortLabel: 'Choice',
    category: 'Choice',
    badgeBg: '#fee2e2',
    badgeText: '#b91c1c',
    supportsRequired: true,
    supportsChoices: true,
  },
  {
    type: 'checkboxes',
    label: 'Checkboxes',
    shortLabel: 'Checkboxes',
    category: 'Choice',
    badgeBg: '#ffe4e6',
    badgeText: '#be123c',
    supportsRequired: true,
    supportsChoices: true,
  },
  {
    type: 'rating',
    label: 'Rating Stars',
    shortLabel: 'Rating',
    category: 'Rating',
    badgeBg: '#fef3c7',
    badgeText: '#b45309',
    supportsRequired: true,
    supportsChoices: false,
  },
  {
    type: 'opinion_scale',
    label: 'Opinion Scale 1–10',
    shortLabel: 'Scale 1–10',
    category: 'Rating',
    badgeBg: '#ffedd5',
    badgeText: '#c2410c',
    supportsRequired: true,
    supportsChoices: false,
  },
  {
    type: 'yes_no',
    label: 'Yes / No',
    shortLabel: 'Yes / No',
    category: 'Choice',
    badgeBg: '#ede9fe',
    badgeText: '#6d28d9',
    supportsRequired: true,
    supportsChoices: false,
  },
  {
    type: 'email',
    label: 'Email',
    shortLabel: 'Email',
    category: 'Contact & Data',
    badgeBg: '#e0f2fe',
    badgeText: '#0369a1',
    supportsRequired: true,
    supportsChoices: false,
  },
  {
    type: 'date',
    label: 'Date',
    shortLabel: 'Date',
    category: 'Contact & Data',
    badgeBg: '#e0f2fe',
    badgeText: '#0369a1',
    supportsRequired: true,
    supportsChoices: false,
  },
  {
    type: 'number',
    label: 'Number',
    shortLabel: 'Number',
    category: 'Contact & Data',
    badgeBg: '#cffafe',
    badgeText: '#0e7490',
    supportsRequired: true,
    supportsChoices: false,
  },
  {
    type: 'statement',
    label: 'Statement',
    shortLabel: 'Statement',
    category: 'Layout',
    badgeBg: '#e2e8f0',
    badgeText: '#334155',
    supportsRequired: false,
    supportsChoices: false,
  },
]);

export const FIELD_TYPE_MAP: Readonly<Record<FieldType, FieldTypeMeta>> = Object.fromEntries(
  FIELD_TYPE_CATALOG.map((meta) => [meta.type, meta]),
) as Record<FieldType, FieldTypeMeta>;

export interface ThemeAccentPreset {
  readonly name: string;
  readonly hex: string;
}

export const THEME_ACCENT_PRESETS: readonly ThemeAccentPreset[] = Object.freeze([
  { name: 'HeyForm Blue', hex: '#106BF3' },
  { name: 'Indigo Pulse', hex: '#4F46E5' },
  { name: 'Teal Studio', hex: '#0D9488' },
  { name: 'Coral Spark', hex: '#EA580C' },
  { name: 'Rose Berry', hex: '#E11D48' },
  { name: 'Royal Violet', hex: '#7C3AED' },
  { name: 'Emerald Leaf', hex: '#16A34A' },
  { name: 'Slate Ink', hex: '#1E293B' },
]);

export const THANK_YOU_TARGET_ID = 'thank_you';

import { isAnswerEmpty, normalizeAnswerComparable } from './engine';
import type { FormField, FormResponse, FormSchema } from './types';

export interface DistributionBucket {
  readonly label: string;
  readonly count: number;
  readonly percentage: number;
}

export interface NpsBreakdown {
  readonly score: number; // -100 to 100
  readonly promoters: number;
  readonly passives: number;
  readonly detractors: number;
  readonly total: number;
}

export interface FieldInsight {
  readonly field: FormField;
  readonly answeredCount: number;
  readonly responseRate: number; // 0..100
  readonly kind: 'categorical' | 'scale' | 'numeric' | 'text';
  readonly buckets: readonly DistributionBucket[];
  readonly average?: number;
  readonly min?: number;
  readonly max?: number;
  readonly nps?: NpsBreakdown;
  readonly recentTexts: readonly { readonly responseId: string; readonly text: string; readonly submittedAt: string }[];
}

export interface FormAnalyticsSummary {
  readonly formId: string;
  readonly totalResponses: number;
  readonly completedResponses: number;
  readonly completionRate: number; // 0..100 integer
  readonly avgDurationSeconds: number;
  readonly latestSubmittedAt: string | null;
  readonly primaryNps: NpsBreakdown | null;
  readonly averageRating: number | null;
  readonly fieldInsights: readonly FieldInsight[];
}

export function computeNpsBreakdown(scores: readonly number[]): NpsBreakdown | null {
  if (scores.length === 0) return null;
  let promoters = 0;
  let passives = 0;
  let detractors = 0;
  for (const score of scores) {
    if (score >= 9) promoters += 1;
    else if (score >= 7) passives += 1;
    else detractors += 1;
  }
  const total = scores.length;
  const npsScore = Math.round(((promoters - detractors) / total) * 100);
  return {
    score: npsScore,
    promoters,
    passives,
    detractors,
    total,
  };
}

export function computeFieldInsight(
  field: FormField,
  responses: readonly FormResponse[],
): FieldInsight {
  const totalResponses = responses.length;
  const answered = responses.filter((r) => !isAnswerEmpty(r.answers[field.id]));
  const answeredCount = answered.length;
  const responseRate =
    totalResponses > 0 ? Math.round((answeredCount / totalResponses) * 100) : 0;

  if (field.type === 'multiple_choice' || field.type === 'checkboxes' || field.type === 'yes_no') {
    const counts = new Map<string, number>();
    if (field.type === 'yes_no') {
      counts.set('Yes', 0);
      counts.set('No', 0);
    } else if (field.choices) {
      for (const choice of field.choices) {
        counts.set(choice.label, 0);
      }
    }

    for (const resp of answered) {
      const val = resp.answers[field.id];
      if (Array.isArray(val)) {
        for (const item of val) {
          const label = String(item);
          counts.set(label, (counts.get(label) ?? 0) + 1);
        }
      } else {
        const label = normalizeAnswerComparable(val);
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
    }

    const denom = Math.max(1, answeredCount);
    const buckets: DistributionBucket[] = [...counts.entries()].map(([label, count]) => ({
      label,
      count,
      percentage: answeredCount > 0 ? Math.round((count / denom) * 100) : 0,
    }));

    return {
      field,
      answeredCount,
      responseRate,
      kind: 'categorical',
      buckets,
      recentTexts: [],
    };
  }

  if (field.type === 'rating' || field.type === 'opinion_scale') {
    const minVal = field.type === 'rating' ? 1 : (field.scaleMin ?? 1);
    const maxVal = field.type === 'rating' ? (field.ratingMax ?? 5) : (field.scaleMax ?? 10);
    const counts = new Map<number, number>();
    for (let n = minVal; n <= maxVal; n += 1) {
      counts.set(n, 0);
    }

    const numericScores: number[] = [];
    for (const resp of answered) {
      const n = Number(resp.answers[field.id]);
      if (Number.isFinite(n)) {
        numericScores.push(n);
        counts.set(n, (counts.get(n) ?? 0) + 1);
      }
    }

    const sum = numericScores.reduce((acc, v) => acc + v, 0);
    const average =
      numericScores.length > 0 ? Math.round((sum / numericScores.length) * 10) / 10 : undefined;

    const buckets: DistributionBucket[] = [...counts.entries()].map(([score, count]) => ({
      label: String(score),
      count,
      percentage:
        numericScores.length > 0 ? Math.round((count / numericScores.length) * 100) : 0,
    }));

    const nps =
      field.type === 'opinion_scale' && maxVal === 10
        ? computeNpsBreakdown(numericScores) ?? undefined
        : undefined;

    return {
      field,
      answeredCount,
      responseRate,
      kind: 'scale',
      buckets,
      average,
      min: numericScores.length > 0 ? Math.min(...numericScores) : undefined,
      max: numericScores.length > 0 ? Math.max(...numericScores) : undefined,
      nps,
      recentTexts: [],
    };
  }

  if (field.type === 'number') {
    const nums = answered
      .map((r) => Number(r.answers[field.id]))
      .filter((n) => Number.isFinite(n));
    const sum = nums.reduce((a, b) => a + b, 0);
    const average = nums.length > 0 ? Math.round((sum / nums.length) * 10) / 10 : undefined;
    const recentTexts = [...answered]
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
      .slice(0, 8)
      .map((r) => ({
        responseId: r.id,
        text: String(r.answers[field.id]),
        submittedAt: r.submittedAt,
      }));

    return {
      field,
      answeredCount,
      responseRate,
      kind: 'numeric',
      buckets: [],
      average,
      min: nums.length > 0 ? Math.min(...nums) : undefined,
      max: nums.length > 0 ? Math.max(...nums) : undefined,
      recentTexts,
    };
  }

  const recentTexts = [...answered]
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .slice(0, 10)
    .map((r) => ({
      responseId: r.id,
      text: normalizeAnswerComparable(r.answers[field.id]),
      submittedAt: r.submittedAt,
    }));

  return {
    field,
    answeredCount,
    responseRate,
    kind: 'text',
    buckets: [],
    recentTexts,
  };
}

export function computeFormAnalytics(
  form: FormSchema,
  allResponses: readonly FormResponse[],
): FormAnalyticsSummary {
  const responses = allResponses.filter((r) => r.formId === form.id);
  const totalResponses = responses.length;
  const completedResponses = responses.filter((r) => r.completed).length;
  const completionRate =
    totalResponses > 0 ? Math.round((completedResponses / totalResponses) * 100) : 0;

  const avgDurationSeconds =
    totalResponses > 0
      ? Math.round(
          responses.reduce((acc, r) => acc + r.durationSeconds, 0) / totalResponses,
        )
      : 0;

  const sortedByDate = [...responses].sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt),
  );
  const latestSubmittedAt = sortedByDate[0]?.submittedAt ?? null;

  const answerableFields = form.fields.filter((f) => f.type !== 'statement');
  const fieldInsights = answerableFields.map((field) =>
    computeFieldInsight(field, responses),
  );

  const primaryNps =
    fieldInsights.find((ins) => ins.nps !== undefined)?.nps ?? null;

  const ratingInsight = fieldInsights.find(
    (ins) => ins.field.type === 'rating' && ins.average !== undefined,
  );
  const averageRating = ratingInsight?.average ?? null;

  return {
    formId: form.id,
    totalResponses,
    completedResponses,
    completionRate,
    avgDurationSeconds,
    latestSubmittedAt,
    primaryNps,
    averageRating,
    fieldInsights,
  };
}

export function formatDurationCompact(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

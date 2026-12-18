import { createStarterWorkspace } from './starterData';
import type { FormResponse, FormSchema, HeyFormWorkspace, ThemePreference } from './types';

export const HEYFORM_STORAGE_KEY = 'heyform.nimi.workspace.v1';

function isValidThemePreference(val: unknown): val is ThemePreference {
  return val === 'system' || val === 'light' || val === 'dark';
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function validateWorkspacePayload(raw: unknown): HeyFormWorkspace | null {
  if (!isRecord(raw)) return null;
  if (!Array.isArray(raw.forms) || !Array.isArray(raw.responses)) return null;

  const forms: FormSchema[] = [];
  for (const item of raw.forms) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || typeof item.title !== 'string') continue;
    if (!Array.isArray(item.fields)) continue;
    forms.push({
      id: item.id,
      title: item.title,
      description: typeof item.description === 'string' ? item.description : '',
      status: item.status === 'active' ? 'active' : 'draft',
      themeAccent:
        typeof item.themeAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.themeAccent)
          ? item.themeAccent
          : '#106BF3',
      thankYouTitle:
        typeof item.thankYouTitle === 'string' && item.thankYouTitle.trim()
          ? item.thankYouTitle
          : 'Thank you for your response!',
      thankYouMessage:
        typeof item.thankYouMessage === 'string'
          ? item.thankYouMessage
          : 'Your submission has been saved locally.',
      createdAt:
        typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      updatedAt:
        typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
      fields: item.fields as FormSchema['fields'],
    });
  }

  const formIds = new Set(forms.map((f) => f.id));
  const responses: FormResponse[] = [];
  for (const item of raw.responses) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || typeof item.formId !== 'string') continue;
    if (!formIds.has(item.formId)) continue;
    responses.push({
      id: item.id,
      formId: item.formId,
      submittedAt:
        typeof item.submittedAt === 'string' ? item.submittedAt : new Date().toISOString(),
      completed: typeof item.completed === 'boolean' ? item.completed : true,
      durationSeconds:
        typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds)
          ? Math.max(1, Math.round(item.durationSeconds))
          : 30,
      answers: isRecord(item.answers) ? (item.answers as FormResponse['answers']) : {},
    });
  }

  return {
    version: 1,
    themePreference: isValidThemePreference(raw.themePreference)
      ? raw.themePreference
      : 'system',
    forms,
    responses,
  };
}

export function loadWorkspace(): HeyFormWorkspace {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createStarterWorkspace();
  }
  try {
    const raw = window.localStorage.getItem(HEYFORM_STORAGE_KEY);
    if (!raw) {
      const starter = createStarterWorkspace();
      saveWorkspace(starter);
      return starter;
    }
    const parsed = JSON.parse(raw) as unknown;
    const valid = validateWorkspacePayload(parsed);
    if (!valid) {
      const starter = createStarterWorkspace();
      saveWorkspace(starter);
      return starter;
    }
    return valid;
  } catch {
    return createStarterWorkspace();
  }
}

export function saveWorkspace(workspace: HeyFormWorkspace): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(HEYFORM_STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota errors in restricted browser contexts.
  }
}

export function exportWorkspaceJson(workspace: HeyFormWorkspace): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      source: 'HeyForm (Nimi App)',
      ...workspace,
    },
    null,
    2,
  );
}

export function parseWorkspaceImportJson(rawJson: string): HeyFormWorkspace {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }
  const valid = validateWorkspacePayload(parsed);
  if (!valid) {
    throw new Error('Backup JSON does not match the HeyForm workspace format.');
  }
  return valid;
}

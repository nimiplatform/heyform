import type {
  HeyFormAuthMode,
  HeyFormField,
  HeyFormLiveSnapshot,
  HeyFormProject,
  HeyFormSubmission,
  HeyFormSubmissionAnswer,
  HeyFormSummary,
  HeyFormWorkspace,
} from './types';

export const USER_CONFIRMED_HEADER = 'x-heyform-user-confirmed';
export const CONFIRM_ACTION_HEADER = 'x-heyform-confirm-action';

export class HeyFormApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'HeyFormApiError';
    this.status = status;
  }
}

async function requestJson<T>(
  proxyBaseUrl: string,
  apiPath: string,
  options: {
    readonly method?: string;
    readonly body?: unknown;
    readonly headers?: Record<string, string>;
    readonly fetchImpl?: typeof fetch;
  } = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const base = proxyBaseUrl.replace(/\/+$/u, '');
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    accept: 'application/json',
    ...options.headers,
  };
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const res = await fetchImpl(`${base}${cleanPath}`, { method, headers, body });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = text;
    }
  }
  if (!res.ok) {
    const parsedObj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    const gqlErrors = Array.isArray(parsedObj?.errors) ? parsedObj.errors : [];
    const firstGqlMsg =
      gqlErrors.length > 0 && gqlErrors[0] && typeof gqlErrors[0] === 'object' && typeof (gqlErrors[0] as Record<string, unknown>).message === 'string'
        ? ((gqlErrors[0] as Record<string, unknown>).message as string)
        : null;
    const errMsg =
      (typeof parsedObj?.error === 'string' && parsedObj.error) ||
      (typeof parsedObj?.message === 'string' && parsedObj.message) ||
      firstGqlMsg ||
      `HeyForm API returned HTTP ${res.status}`;
    throw new HeyFormApiError(errMsg, res.status);
  }
  return parsed as T;
}

async function requestGraphql<T>(
  proxyBaseUrl: string,
  query: string,
  variables: Record<string, unknown> = {},
  extraHeaders: Record<string, string> = {},
  fetchImpl?: typeof fetch,
): Promise<T> {
  const payload = await requestJson<{ data?: T; errors?: Array<{ message?: string }> }>(
    proxyBaseUrl,
    '/graphql',
    {
      method: 'POST',
      headers: extraHeaders,
      body: { query, variables },
      fetchImpl,
    },
  );
  if (payload?.errors?.length && !payload.data) {
    throw new HeyFormApiError(payload.errors[0]?.message || 'GraphQL error', 400);
  }
  return (payload?.data ?? {}) as T;
}

function normalizeTitle(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    return raw.map((part) => (typeof part === 'string' ? part : '')).join(' ').trim();
  }
  return '';
}

function normalizeAnswerValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') {
    return String(raw);
  }
  try {
    return JSON.stringify(raw);
  } catch {
    return String(raw);
  }
}

function normalizeFields(raw: unknown): HeyFormField[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .map((f, idx) => ({
      id: typeof f.id === 'string' ? f.id : `field-${idx}`,
      title: normalizeTitle(f.title) || `Question ${idx + 1}`,
      kind: typeof f.kind === 'string' ? f.kind : 'short_text',
    }));
}

function normalizeSubmission(raw: Record<string, unknown>, formId: string): HeyFormSubmission {
  const rawAnswers = Array.isArray(raw.answers) ? raw.answers : [];
  const answers: HeyFormSubmissionAnswer[] = rawAnswers
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a, idx) => ({
      id: typeof a.id === 'string' ? a.id : `ans-${idx}`,
      title: normalizeTitle(a.title) || `Field ${idx + 1}`,
      kind: typeof a.kind === 'string' ? a.kind : 'text',
      value: normalizeAnswerValue(a.value),
    }));
  return {
    id: typeof raw.id === 'string' ? raw.id : String(raw._id ?? ''),
    formId,
    category: typeof raw.category === 'string' ? raw.category : undefined,
    endAt: typeof raw.endAt === 'number' || typeof raw.endAt === 'string' ? raw.endAt : undefined,
    createdAt:
      typeof raw.createdAt === 'number' || typeof raw.createdAt === 'string'
        ? raw.createdAt
        : undefined,
    answers,
  };
}

function unwrapArray(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    for (const key of ['data', 'items', 'workspaces', 'projects', 'forms', 'submissions']) {
      if (Array.isArray(obj[key])) return obj[key] as Record<string, unknown>[];
    }
  }
  return [];
}

export async function fetchHeyFormSnapshot(
  proxyBaseUrl: string,
  authMode: HeyFormAuthMode,
  preferredProjectId?: string | null,
  fetchImpl?: typeof fetch,
): Promise<HeyFormLiveSnapshot> {
  if (authMode === 'api-key') {
    const [meRaw, wsRaw] = await Promise.all([
      requestJson<Record<string, unknown>>(proxyBaseUrl, '/api/v1/users/me', { fetchImpl }).catch(
        () => null,
      ),
      requestJson<unknown>(proxyBaseUrl, '/api/v1/workspaces', { fetchImpl }),
    ]);

    const wsItems = unwrapArray(wsRaw);
    const workspaces: HeyFormWorkspace[] = await Promise.all(
      wsItems.map(async (ws) => {
        const id = String(ws.id ?? '');
        const name = String(ws.name ?? 'Workspace');
        const projRaw = await requestJson<unknown>(
          proxyBaseUrl,
          `/api/v1/workspaces/${encodeURIComponent(id)}/projects`,
          { fetchImpl },
        ).catch(() => []);
        const projects: HeyFormProject[] = unwrapArray(projRaw).map((p) => ({
          id: String(p.id ?? ''),
          name: String(p.name ?? 'Project'),
          teamId: id,
          formCount: typeof p.formCount === 'number' ? p.formCount : undefined,
        }));
        return { id, name, projects };
      }),
    );

    const allProjects = workspaces.flatMap((w) => w.projects);
    const activeProjectId =
      preferredProjectId && allProjects.some((p) => p.id === preferredProjectId)
        ? preferredProjectId
        : allProjects[0]?.id ?? null;

    let forms: HeyFormSummary[] = [];
    if (activeProjectId) {
      const formsRaw = await requestJson<unknown>(
        proxyBaseUrl,
        `/api/v1/projects/${encodeURIComponent(activeProjectId)}/forms`,
        { fetchImpl },
      );
      forms = unwrapArray(formsRaw).map((f) => ({
        id: String(f.id ?? ''),
        projectId: activeProjectId,
        name: String(f.name ?? 'Untitled'),
        status: (f.status as string | number) ?? 'NORMAL',
        submissionCount: typeof f.submissionCount === 'number' ? f.submissionCount : 0,
        active:
          f.settings && typeof f.settings === 'object'
            ? Boolean((f.settings as Record<string, unknown>).active)
            : undefined,
        updatedAt:
          typeof f.updatedAt === 'number' || typeof f.updatedAt === 'string'
            ? f.updatedAt
            : undefined,
        fields: normalizeFields(f.fields),
      }));
    }

    return {
      accountName: typeof meRaw?.name === 'string' ? meRaw.name : null,
      workspaces,
      activeProjectId,
      forms,
      syncedAtIso: new Date().toISOString(),
    };
  }

  // GraphQL Cookie mode
  const teamsData = await requestGraphql<{
    userDetail?: { name?: string };
    teams?: Array<{
      id: string;
      name: string;
      projects?: Array<{ id: string; name: string; formCount?: number }>;
    }>;
  }>(
    proxyBaseUrl,
    `query WorkspaceOverview {
      userDetail { id name email }
      teams { id name projects { id name formCount } }
    }`,
    {},
    {},
    fetchImpl,
  );

  const workspaces: HeyFormWorkspace[] = (teamsData.teams ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    projects: (t.projects ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      teamId: t.id,
      formCount: p.formCount,
    })),
  }));
  const allProjects = workspaces.flatMap((w) => w.projects);
  const activeProjectId =
    preferredProjectId && allProjects.some((p) => p.id === preferredProjectId)
      ? preferredProjectId
      : allProjects[0]?.id ?? null;

  let forms: HeyFormSummary[] = [];
  if (activeProjectId) {
    const formsData = await requestGraphql<{ forms?: Record<string, unknown>[] }>(
      proxyBaseUrl,
      `query ListForms($input: FormsInput!) {
        forms(input: $input) { id name status submissionCount updatedAt settings { active } drafts { id title kind } }
      }`,
      { input: { projectId: activeProjectId, status: 1 } },
      {},
      fetchImpl,
    );
    forms = (formsData.forms ?? []).map((f) => ({
      id: String(f.id ?? ''),
      projectId: activeProjectId,
      name: String(f.name ?? 'Untitled'),
      status: (f.status as string | number) ?? 1,
      submissionCount: typeof f.submissionCount === 'number' ? f.submissionCount : 0,
      active:
        f.settings && typeof f.settings === 'object'
          ? Boolean((f.settings as Record<string, unknown>).active)
          : undefined,
      updatedAt:
        typeof f.updatedAt === 'number' || typeof f.updatedAt === 'string'
          ? f.updatedAt
          : undefined,
      fields: normalizeFields(f.drafts ?? f.fields),
    }));
  }

  return {
    accountName: teamsData.userDetail?.name ?? null,
    workspaces,
    activeProjectId,
    forms,
    syncedAtIso: new Date().toISOString(),
  };
}

export async function fetchHeyFormSubmissions(
  proxyBaseUrl: string,
  authMode: HeyFormAuthMode,
  formId: string,
  fetchImpl?: typeof fetch,
): Promise<{ readonly total: number; readonly submissions: readonly HeyFormSubmission[] }> {
  if (authMode === 'api-key') {
    const raw = await requestJson<Record<string, unknown>>(
      proxyBaseUrl,
      `/api/v1/forms/${encodeURIComponent(formId)}/submissions?page=1&limit=50`,
      { fetchImpl },
    );
    const items = unwrapArray(raw);
    const total = typeof raw?.total === 'number' ? raw.total : items.length;
    return {
      total,
      submissions: items.map((s) => normalizeSubmission(s, formId)),
    };
  }

  const data = await requestGraphql<{
    submissions?: { total?: number; submissions?: Record<string, unknown>[] };
  }>(
    proxyBaseUrl,
    `query ListSubmissions($input: SubmissionsInput!) {
      submissions(input: $input) {
        total
        submissions { id category endAt answers }
      }
    }`,
    { input: { formId, page: 1, limit: 30 } },
    {},
    fetchImpl,
  );
  const items = data.submissions?.submissions ?? [];
  return {
    total: typeof data.submissions?.total === 'number' ? data.submissions.total : items.length,
    submissions: items.map((s) => normalizeSubmission(s, formId)),
  };
}

/** Guarded destructive mutation: trashes or deletes a form (requires safety unlock + confirmation headers). */
export async function trashOrDeleteHeyForm(
  proxyBaseUrl: string,
  authMode: HeyFormAuthMode,
  formId: string,
  fetchImpl?: typeof fetch,
): Promise<void> {
  if (authMode === 'api-key') {
    await requestJson<unknown>(
      proxyBaseUrl,
      `/api/v1/forms/${encodeURIComponent(formId)}/trash`,
      {
        method: 'POST',
        headers: {
          [USER_CONFIRMED_HEADER]: 'true',
          [CONFIRM_ACTION_HEADER]: 'trash-form',
        },
        fetchImpl,
      },
    );
    return;
  }

  await requestGraphql<unknown>(
    proxyBaseUrl,
    'mutation DeleteForm($input: FormDetailInput!) { deleteForm(input: $input) }',
    { input: { formId } },
    {
      [USER_CONFIRMED_HEADER]: 'true',
      [CONFIRM_ACTION_HEADER]: 'delete-form',
    },
    fetchImpl,
  );
}

/** Guarded destructive mutation: deletes submissions via GraphQL (requires safety unlock + confirmation headers). */
export async function deleteHeyFormSubmissions(
  proxyBaseUrl: string,
  formId: string,
  submissionIds: readonly string[],
  fetchImpl?: typeof fetch,
): Promise<void> {
  await requestGraphql<unknown>(
    proxyBaseUrl,
    'mutation DeleteSubmissions($input: DeleteSubmissionInput!) { deleteSubmissions(input: $input) }',
    { input: { formId, submissionIds: [...submissionIds] } },
    {
      [USER_CONFIRMED_HEADER]: 'true',
      [CONFIRM_ACTION_HEADER]: 'delete-submissions',
    },
    fetchImpl,
  );
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildSubmissionsCsv(
  formName: string,
  submissions: readonly HeyFormSubmission[],
): string {
  const fieldTitles: string[] = [];
  const seen = new Set<string>();
  for (const sub of submissions) {
    for (const ans of sub.answers) {
      if (!seen.has(ans.title)) {
        seen.add(ans.title);
        fieldTitles.push(ans.title);
      }
    }
  }
  const header = ['submission_id', 'form_name', 'submitted_at', ...fieldTitles]
    .map(escapeCsvCell)
    .join(',');
  const rows = [header];
  for (const sub of submissions) {
    const byTitle = new Map(sub.answers.map((a) => [a.title, a.value]));
    const ts = sub.endAt ?? sub.createdAt ?? '';
    rows.push(
      [sub.id, formName, String(ts), ...fieldTitles.map((t) => byTitle.get(t) ?? '')]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return rows.join('\n');
}

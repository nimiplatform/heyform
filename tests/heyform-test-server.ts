import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface HeyFormTestServerHandle {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly sessionCookie: string;
  readonly state: {
    trashedForms: string[];
    deletedForms: string[];
    deletedSubmissions: string[];
  };
  readonly close: () => Promise<void>;
}

async function readBody(req: import('node:http').IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function startHeyFormTestServer(): Promise<HeyFormTestServerHandle> {
  const apiKey = 'ak-heyform-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const sessionCookie = 'HEYFORM_SESSION=encrypted-session-value; HEYFORM_LOGGED_IN=true';

  const state: HeyFormTestServerHandle['state'] = {
    trashedForms: [],
    deletedForms: [],
    deletedSubmissions: [],
  };

  const sampleSubmissions = [
    {
      id: 'sub_001',
      category: 'inbox',
      endAt: 1766467200,
      answers: [
        { id: 'f1', title: 'How likely are you to recommend us?', kind: 'opinion_scale', value: 9 },
        { id: 'f2', title: 'Key feedback', kind: 'long_text', value: 'Fast CSV export and clear UI.' },
      ],
    },
  ];

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const method = (req.method ?? 'GET').toUpperCase();
    res.setHeader('content-type', 'application/json');

    // GraphQL endpoint (cookie auth)
    if (method === 'POST' && url.pathname === '/graphql') {
      if (req.headers.cookie !== sessionCookie) {
        res.statusCode = 401;
        res.end(JSON.stringify({ errors: [{ message: 'Unauthorized session cookie' }] }));
        return;
      }
      const body = JSON.parse((await readBody(req)) || '{}') as {
        query?: string;
        variables?: { input?: { formId?: string; submissionIds?: string[] } };
      };
      const q = body.query ?? '';
      if (q.includes('userDetail') && q.includes('teams')) {
        res.end(
          JSON.stringify({
            data: {
              userDetail: { id: 'usr_1', name: 'Survey Admin', email: 'admin@example.org' },
              teams: [
                {
                  id: 'team_1',
                  name: 'Product Research',
                  projects: [{ id: 'proj_1', name: 'Q4 Surveys', formCount: 1 }],
                },
              ],
            },
          }),
        );
        return;
      }
      if (q.includes('forms(')) {
        if (/\bfields\s*\{/.test(q) || !/\bdrafts\s*\{/.test(q)) {
          res.statusCode = 400;
          res.end(
            JSON.stringify({
              errors: [
                {
                  code: 'GRAPHQL_VALIDATION_FAILED',
                  message: 'FormType requires drafts { id title kind } (no fields field).',
                },
              ],
            }),
          );
          return;
        }
        res.end(
          JSON.stringify({
            data: {
              forms: [
                {
                  id: 'frm_feedback',
                  name: 'Product Beta Survey',
                  status: 1,
                  submissionCount: sampleSubmissions.length,
                  settings: { active: true },
                  drafts: [{ id: 'f1', title: ['How likely are you to recommend us?'], kind: 'opinion_scale' }],
                },
              ],
            },
          }),
        );
        return;
      }
      if (q.includes('submissions(')) {
        const lim = (body.variables?.input as { limit?: number } | undefined)?.limit;
        if (typeof lim === 'number' && lim > 30) {
          res.statusCode = 200;
          res.end(JSON.stringify({ errors: [{ message: 'limit must not be greater than 30' }] }));
          return;
        }
        if (/\bcreatedAt\b/.test(q) || /\banswers\s*\{/.test(q)) {
          res.statusCode = 400;
          res.end(
            JSON.stringify({
              errors: [
                {
                  code: 'GRAPHQL_VALIDATION_FAILED',
                  message: 'Invalid SubmissionType selection (createdAt or answers subfields).',
                },
              ],
            }),
          );
          return;
        }
        res.end(
          JSON.stringify({
            data: { submissions: { total: sampleSubmissions.length, submissions: sampleSubmissions } },
          }),
        );
        return;
      }
      if (q.includes('deleteForm(')) {
        const fid = body.variables?.input?.formId ?? '';
        if (fid) state.deletedForms.push(fid);
        res.end(JSON.stringify({ data: { deleteForm: true } }));
        return;
      }
      if (q.includes('deleteSubmissions(')) {
        const ids = body.variables?.input?.submissionIds ?? [];
        state.deletedSubmissions.push(...ids);
        res.end(JSON.stringify({ data: { deleteSubmissions: true } }));
        return;
      }
      res.statusCode = 400;
      res.end(JSON.stringify({ errors: [{ message: 'Unknown GraphQL query' }] }));
      return;
    }

    // REST API v1 endpoints (Bearer auth)
    if (url.pathname.startsWith('/api/v1/')) {
      if (req.headers.authorization !== `Bearer ${apiKey}`) {
        res.statusCode = 401;
        res.end(JSON.stringify({ message: 'Invalid Bearer API key' }));
        return;
      }
      if (method === 'GET' && url.pathname === '/api/v1/users/me') {
        res.end(JSON.stringify({ id: 'usr_1', name: 'Survey Admin', email: 'admin@example.org' }));
        return;
      }
      if (method === 'GET' && url.pathname === '/api/v1/workspaces') {
        res.end(JSON.stringify([{ id: 'team_1', name: 'Product Research' }]));
        return;
      }
      if (method === 'GET' && url.pathname === '/api/v1/workspaces/team_1/projects') {
        res.end(JSON.stringify([{ id: 'proj_1', name: 'Q4 Surveys', formCount: 1 }]));
        return;
      }
      if (method === 'GET' && url.pathname === '/api/v1/projects/proj_1/forms') {
        res.end(
          JSON.stringify([
            {
              id: 'frm_feedback',
              name: 'Product Beta Survey',
              status: 'NORMAL',
              submissionCount: sampleSubmissions.length,
              settings: { active: true },
              fields: [{ id: 'f1', title: 'How likely are you to recommend us?', kind: 'opinion_scale' }],
            },
          ]),
        );
        return;
      }
      if (method === 'GET' && url.pathname === '/api/v1/forms/frm_feedback/submissions') {
        res.end(JSON.stringify({ total: sampleSubmissions.length, submissions: sampleSubmissions }));
        return;
      }
      if (method === 'POST' && url.pathname === '/api/v1/forms/frm_feedback/trash') {
        state.trashedForms.push('frm_feedback');
        res.end(JSON.stringify({ ok: true }));
        return;
      }
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ message: 'Not found' }));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    apiKey,
    sessionCookie,
    state,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

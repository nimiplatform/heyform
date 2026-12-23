import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  encodeHeyFormProxyBaseUrl,
  handleHeyFormProxyRequest,
  HeyFormConnectionStore,
  HeyFormOriginAllowlist,
  testHeyFormConnection,
  type HeyFormSecretCipher,
} from '../src-electron/heyform-proxy';
import { createHeyFormSessionLifecycleHandlers } from '../src-electron/heyform-session-lifecycle';
import {
  buildSubmissionsCsv,
  deleteHeyFormSubmissions,
  fetchHeyFormSnapshot,
  fetchHeyFormSubmissions,
  trashOrDeleteHeyForm,
} from '../src/heyform/api';
import { startHeyFormTestServer, type HeyFormTestServerHandle } from './heyform-test-server';

const fakeCipher: HeyFormSecretCipher = {
  isAvailable: () => true,
  encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8').toString('base64'),
  decrypt: (cipher) => {
    const raw = Buffer.from(cipher, 'base64').toString('utf8');
    if (!raw.startsWith('enc:')) throw new Error('Bad ciphertext');
    return raw.slice(4);
  },
};

describe('HeyForm Native Proxy (REST v1 + GraphQL), safeStorage & Fail-Closed Destructive Guard', () => {
  let srv: HeyFormTestServerHandle;
  let tmpDir: string;

  beforeAll(async () => {
    srv = await startHeyFormTestServer();
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'heyform-companion-test-'));
  });

  afterAll(async () => {
    await srv.close();
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('encrypts credentials via safeStorage and purges legacy plaintext on reload', async () => {
    const connFile = path.join(tmpDir, 'connection.json');
    const allowFile = path.join(tmpDir, 'allowlist.json');
    const allowlist = new HeyFormOriginAllowlist(allowFile);
    const store = new HeyFormConnectionStore(connFile, allowlist, fakeCipher);

    const saved = await store.save({
      serverUrl: srv.baseUrl,
      authMode: 'api-key',
      credential: srv.apiKey,
      label: 'Self-Hosted HeyForm',
    });
    expect(saved.sessionOnly).toBe(false);

    const raw = await readFile(connFile, 'utf8');
    expect(raw).not.toContain(srv.apiKey);
    expect(raw).toContain('credentialEncrypted');

    const reloaded = new HeyFormConnectionStore(connFile, allowlist, fakeCipher);
    expect((await reloaded.load())?.credential).toBe(srv.apiKey);

    await writeFile(
      connFile,
      JSON.stringify({ serverUrl: srv.baseUrl, authMode: 'api-key', credential: srv.apiKey }),
      'utf8',
    );
    const purged = new HeyFormConnectionStore(connFile, allowlist, fakeCipher);
    expect(await purged.load()).toBeNull();
    expect(purged.getReconnectHint()?.reason).toBe('legacy-plaintext-purged');
    expect(await readFile(connFile, 'utf8')).not.toContain(srv.apiKey);
  });

  it('supports REST API v1 workspace/form/submission inspection + CSV export and blocks REST trash fail-closed', async () => {
    const ssrf = await testHeyFormConnection({
      serverUrl: 'http://169.254.169.254',
      authMode: 'api-key',
      credential: srv.apiKey,
    });
    expect(ssrf.ok).toBe(false);
    expect(ssrf.statusCode).toBe(403);

    const check = await testHeyFormConnection({
      serverUrl: srv.baseUrl,
      authMode: 'api-key',
      credential: srv.apiKey,
    });
    expect(check.ok).toBe(true);
    expect(check.accountName).toBe('Survey Admin');
    expect(check.workspaceCount).toBe(1);

    const allowlist = new HeyFormOriginAllowlist(null);
    const store = new HeyFormConnectionStore(null, allowlist, fakeCipher);
    await store.save({ serverUrl: srv.baseUrl, authMode: 'api-key', credential: srv.apiKey });

    const rendererOrigin = 'https://heyform.invalid';
    const proxyBaseUrl = encodeHeyFormProxyBaseUrl(srv.baseUrl, rendererOrigin);
    let destructiveUnlocked = false;

    const proxyFetch: typeof fetch = async (input, init) => {
      const req = new Request(String(input), init);
      return handleHeyFormProxyRequest(req, {
        allowlist,
        activeServerUrl: store.get()?.serverUrl ?? null,
        getActiveAuthHeaders: (origin) => store.getAuthHeadersForOrigin(origin),
        getActiveServerBasePath: (origin) => store.getBasePathnameForOrigin(origin),
        isDestructiveUnlocked: () => destructiveUnlocked,
        rendererOrigin,
      });
    };

    const snap = await fetchHeyFormSnapshot(proxyBaseUrl, 'api-key', null, proxyFetch);
    expect(snap.workspaces).toHaveLength(1);
    expect(snap.forms).toHaveLength(1);

    const subs = await fetchHeyFormSubmissions(proxyBaseUrl, 'api-key', 'frm_feedback', proxyFetch);
    expect(subs.total).toBe(1);
    const csv = buildSubmissionsCsv('Product Beta Survey', subs.submissions);
    expect(csv).toContain('sub_001');
    expect(csv).toContain('Fast CSV export and clear UI.');

    // Fail-closed blocks REST trash when locked
    await expect(
      trashOrDeleteHeyForm(proxyBaseUrl, 'api-key', 'frm_feedback', proxyFetch),
    ).rejects.toThrow(/fail-closed/i);

    destructiveUnlocked = true;
    await trashOrDeleteHeyForm(proxyBaseUrl, 'api-key', 'frm_feedback', proxyFetch);
    expect(srv.state.trashedForms).toContain('frm_feedback');
  });

  it('supports GraphQL cookie mode and blocks destructive GraphQL deleteForm / deleteSubmissions fail-closed', async () => {
    const check = await testHeyFormConnection({
      serverUrl: srv.baseUrl,
      authMode: 'cookie',
      credential: srv.sessionCookie,
    });
    expect(check.ok).toBe(true);
    expect(check.accountName).toBe('Survey Admin');

    const allowlist = new HeyFormOriginAllowlist(null);
    const store = new HeyFormConnectionStore(null, allowlist, fakeCipher);
    await store.save({ serverUrl: srv.baseUrl, authMode: 'cookie', credential: srv.sessionCookie });

    const rendererOrigin = 'https://heyform.invalid';
    const proxyBaseUrl = encodeHeyFormProxyBaseUrl(srv.baseUrl, rendererOrigin);
    let destructiveUnlocked = false;

    const proxyFetch: typeof fetch = async (input, init) => {
      const req = new Request(String(input), init);
      return handleHeyFormProxyRequest(req, {
        allowlist,
        activeServerUrl: store.get()?.serverUrl ?? null,
        getActiveAuthHeaders: (origin) => store.getAuthHeadersForOrigin(origin),
        getActiveServerBasePath: (origin) => store.getBasePathnameForOrigin(origin),
        isDestructiveUnlocked: () => destructiveUnlocked,
        rendererOrigin,
      });
    };

    const snap = await fetchHeyFormSnapshot(proxyBaseUrl, 'cookie', null, proxyFetch);
    expect(snap.forms[0].id).toBe('frm_feedback');

    const subs = await fetchHeyFormSubmissions(proxyBaseUrl, 'cookie', 'frm_feedback', proxyFetch);
    expect(subs.submissions).toHaveLength(1);

    // Fail-closed blocks destructive GraphQL mutations while locked
    await expect(
      trashOrDeleteHeyForm(proxyBaseUrl, 'cookie', 'frm_feedback', proxyFetch),
    ).rejects.toThrow(/fail-closed/i);
    await expect(
      deleteHeyFormSubmissions(proxyBaseUrl, 'frm_feedback', ['sub_001'], proxyFetch),
    ).rejects.toThrow(/fail-closed/i);

    // Unlocking + explicit confirmation succeeds
    destructiveUnlocked = true;
    await deleteHeyFormSubmissions(proxyBaseUrl, 'frm_feedback', ['sub_001'], proxyFetch);
    expect(srv.state.deletedSubmissions).toContain('sub_001');

    await trashOrDeleteHeyForm(proxyBaseUrl, 'cookie', 'frm_feedback', proxyFetch);
    expect(srv.state.deletedForms).toContain('frm_feedback');
  });

  it('relocks destructive guard, clears credentials, and resets renderer on session invalidation', async () => {
    let unlocked = true;
    const onClearCredentials = vi.fn();
    const resetRenderer = vi.fn();
    const handlers = createHeyFormSessionLifecycleHandlers({
      onRelockSafety: () => {
        unlocked = false;
      },
      onClearCredentials,
      resetRenderer,
    });
    handlers.onSessionInvalidated();
    await Promise.resolve();
    expect(unlocked).toBe(false);
    expect(onClearCredentials).toHaveBeenCalledTimes(1);
    expect(resetRenderer).toHaveBeenCalledTimes(1);
  });
});

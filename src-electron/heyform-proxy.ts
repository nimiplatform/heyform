import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const HEYFORM_PROXY_PREFIX = '/_heyform_proxy';
export const HEYFORM_USER_CONFIRMED_HEADER = 'x-heyform-user-confirmed';
export const HEYFORM_CONFIRM_ACTION_HEADER = 'x-heyform-confirm-action';
export const DEFAULT_HEYFORM_URL = 'http://127.0.0.1:8000';

const MAX_REDIRECT_HOPS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']);

const METHOD_OVERRIDE_HEADERS = [
  'x-http-method-override',
  'x-http-method',
  'x-method-override',
] as const;
const METHOD_OVERRIDE_QUERY_KEYS = new Set(['_method', 'method']);

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'cache-control',
  'content-type',
  'if-modified-since',
  'if-none-match',
] as const;

const CREDENTIAL_QUERY_KEYS = new Set([
  'access_token',
  'api_key',
  'apikey',
  'auth',
  'key',
  'password',
  'secret',
  'session',
  'token',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'clear-site-data',
  'connection',
  'content-security-policy',
  'content-security-policy-report-only',
  'keep-alive',
  'location',
  'proxy-authenticate',
  'proxy-authorization',
  'set-cookie',
  'set-cookie2',
  'strict-transport-security',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'x-frame-options',
]);

const BLOCKED_METADATA_HOSTS = new Set([
  '0.0.0.0',
  '100.100.100.200',
  '169.254.169.254',
  '169.254.170.2',
  '::',
  '[::]',
  '[::ffff:169.254.169.254]',
  '[::ffff:a9fe:a9fe]',
  '[::ffff:a9fe:aa02]',
  '[fd00:ec2::254]',
  'fd00:ec2::254',
  'instance-data',
  'metadata',
  'metadata.google.internal',
  'heyform.invalid',
]);

const DESTRUCTIVE_GQL_PATTERN =
  /\b(deleteForm|deleteSubmissions|moveFormToTrash|dissolveTeam|removeTeamMember|deleteProject|publishForm|updateFormArchive)\b/u;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;
  if (BLOCKED_METADATA_HOSTS.has(normalized)) return true;
  if (normalized.endsWith('.invalid')) return true;
  if (normalized.startsWith('169.254.')) return true;
  if (
    normalized.startsWith('[fe80:') ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('[::ffff:a9fe:')
  ) {
    return true;
  }
  return false;
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await mkdir(dir, { mode: 0o700, recursive: true });
  const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  const tempPath = `${filePath}.tmp-${suffix}`;
  try {
    await writeFile(tempPath, content, { encoding: 'utf8', mode: 0o600 });
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export class HeyFormProxyValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'HeyFormProxyValidationError';
    this.statusCode = statusCode;
  }
}

export type HeyFormAuthMode = 'api-key' | 'cookie';

export interface HeyFormSecretCipher {
  readonly isAvailable: () => boolean;
  readonly encrypt: (plaintext: string) => string;
  readonly decrypt: (ciphertext: string) => string;
}

export type HeyFormReconnectReason =
  | 'legacy-plaintext-purged'
  | 'encryption-unavailable'
  | 'session-only-reconnect';

export interface HeyFormReconnectHint {
  readonly serverUrl: string;
  readonly authMode: HeyFormAuthMode;
  readonly label: string;
  readonly reason: HeyFormReconnectReason;
}

export interface HeyFormConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly authMode: HeyFormAuthMode;
  readonly credential: string;
  readonly label: string;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface HeyFormPublicConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly authMode: HeyFormAuthMode;
  readonly label: string;
  readonly hasCredential: true;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface HeyFormConnectionTestResult {
  readonly ok: boolean;
  readonly statusCode: number;
  readonly serverUrl?: string;
  readonly serverOrigin?: string;
  readonly authMode?: HeyFormAuthMode;
  readonly accountName?: string | null;
  readonly accountEmail?: string | null;
  readonly workspaceCount?: number;
  readonly error?: string;
}

export interface ParsedHeyFormProxyTarget {
  readonly targetOrigin: string;
  readonly targetUrl: URL;
  readonly canonicalPathSegments: readonly string[];
  readonly canonicalPathname: string;
  readonly rawRestPathname: string;
}

export interface HeyFormProxyHandlerOptions {
  readonly allowlist: HeyFormOriginAllowlist;
  readonly activeServerUrl?: string | null;
  readonly getActiveAuthHeaders?: (origin: string) => Record<string, string> | null;
  readonly getActiveServerBasePath?: (origin: string) => string | null;
  /** Defaults strictly to `false` (fail-closed Read-Only Mode). */
  readonly isDestructiveUnlocked?: () => boolean;
  readonly fetchImpl?: typeof fetch;
  readonly rendererOrigin: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export function isHeyFormProxyPathname(pathname: string): boolean {
  return pathname === HEYFORM_PROXY_PREFIX || pathname.startsWith(`${HEYFORM_PROXY_PREFIX}/`);
}

export function validateExternalFormUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') {
    throw new HeyFormProxyValidationError('Form URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new HeyFormProxyValidationError('Form URL is empty or invalid.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HeyFormProxyValidationError('Form URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HeyFormProxyValidationError('Only http:// and https:// form URLs can be opened.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new HeyFormProxyValidationError(`Host "${parsed.hostname}" is blocked.`, 403);
  }
  return parsed.toString();
}

export function parseCanonicalPathSegments(rawPathname: string): readonly string[] {
  if (typeof rawPathname !== 'string' || hasControlChars(rawPathname)) {
    throw new HeyFormProxyValidationError('Proxy target path contains control characters.', 400);
  }
  if (rawPathname.includes('\\')) {
    throw new HeyFormProxyValidationError('Proxy target path contains forbidden characters.', 400);
  }
  const trimmedStart = rawPathname.startsWith('/') ? rawPathname.slice(1) : rawPathname;
  if (trimmedStart === '') return [];
  const rawSegments = trimmedStart.split('/');
  const canonical: string[] = [];
  for (let i = 0; i < rawSegments.length; i += 1) {
    const rawSegment = rawSegments[i] ?? '';
    if (rawSegment === '') {
      if (i === rawSegments.length - 1) continue;
      throw new HeyFormProxyValidationError('Proxy target path contains empty segments.', 400);
    }
    if (/%2f|%5c|%00/iu.test(rawSegment)) {
      throw new HeyFormProxyValidationError(
        'Proxy target path contains encoded path separators or NUL bytes.',
        400,
      );
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      throw new HeyFormProxyValidationError('Proxy target path has invalid percent-encoding.', 400);
    }
    if (
      decoded.includes('\0') ||
      hasControlChars(decoded) ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded === '.' ||
      decoded === '..' ||
      /%2f|%5c|%00|%2e/iu.test(decoded)
    ) {
      throw new HeyFormProxyValidationError(
        'Proxy target path traversal or control sequence is forbidden.',
        400,
      );
    }
    canonical.push(decoded);
  }
  return canonical;
}

function buildCanonicalPathname(segments: readonly string[]): string {
  if (segments.length === 0) return '/';
  return `/${segments.map((s) => encodeURIComponent(s)).join('/')}`;
}

export function validateHeyFormServerOrigin(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new HeyFormProxyValidationError('HeyForm server URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new HeyFormProxyValidationError('HeyForm server URL is empty or invalid.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HeyFormProxyValidationError(
      'HeyForm server URL must be a valid http:// or https:// URL.',
    );
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HeyFormProxyValidationError('Only http:// and https:// HeyForm URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new HeyFormProxyValidationError(
      'Server URL must not embed credentials; enter your API key or session cookie separately.',
    );
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new HeyFormProxyValidationError(
      `Host "${parsed.hostname}" is blocked by security policy.`,
      403,
    );
  }
  if (isHeyFormProxyPathname(parsed.pathname)) {
    throw new HeyFormProxyValidationError('Server URL cannot target the local proxy path.');
  }
  return parsed.origin;
}

export function normalizeHeyFormServerUrl(rawUrl: string): string {
  const origin = validateHeyFormServerOrigin(rawUrl);
  const parsed = new URL(rawUrl.trim());
  if (parsed.search || parsed.hash) {
    throw new HeyFormProxyValidationError(
      'Server URL must not contain query parameters or hash fragments.',
    );
  }
  const canonicalSegments = parseCanonicalPathSegments(parsed.pathname);
  const subpath = canonicalSegments.length > 0 ? buildCanonicalPathname(canonicalSegments) : '';
  return `${origin}${subpath}`;
}

export function validateHeyFormCredential(rawCredential: unknown): string {
  if (typeof rawCredential !== 'string') {
    throw new HeyFormProxyValidationError('HeyForm credential is required.');
  }
  const trimmed = rawCredential.trim();
  if (!trimmed || trimmed.length > 4096 || hasControlChars(trimmed)) {
    throw new HeyFormProxyValidationError(
      'HeyForm credential must be non-empty and free of control characters.',
    );
  }
  return trimmed;
}

export function toPublicConnectionProfile(
  profile: HeyFormConnectionProfile,
): HeyFormPublicConnectionProfile {
  return {
    serverUrl: profile.serverUrl,
    serverOrigin: profile.serverOrigin,
    authMode: profile.authMode,
    label: profile.label,
    hasCredential: true,
    updatedAt: profile.updatedAt,
    sessionOnly: profile.sessionOnly,
  };
}

export class HeyFormOriginAllowlist {
  private readonly origins = new Set<string>();
  private readonly storageFilePath: string | null;

  constructor(storageFilePath: string | null = null, initialUrls: readonly string[] = []) {
    this.storageFilePath = storageFilePath;
    for (const rawUrl of initialUrls) {
      try {
        this.origins.add(validateHeyFormServerOrigin(rawUrl));
      } catch {
        // Ignore invalid initial entries.
      }
    }
  }

  isAllowed(origin: string): boolean {
    try {
      return this.origins.has(validateHeyFormServerOrigin(origin));
    } catch {
      return false;
    }
  }

  list(): readonly string[] {
    return [...this.origins].sort();
  }

  async load(): Promise<void> {
    if (!this.storageFilePath) return;
    try {
      const raw = await readFile(this.storageFilePath, 'utf8');
      const parsed = JSON.parse(raw) as { origins?: unknown };
      this.origins.clear();
      if (Array.isArray(parsed?.origins)) {
        for (const item of parsed.origins) {
          if (typeof item === 'string') {
            try {
              this.origins.add(validateHeyFormServerOrigin(item));
            } catch {
              // Skip invalid entries.
            }
          }
        }
      }
    } catch {
      this.origins.clear();
    }
  }

  async syncOrigins(rawUrls: readonly string[]): Promise<readonly string[]> {
    const next = new Set<string>();
    for (const item of rawUrls) {
      if (typeof item === 'string' && item.trim()) {
        next.add(validateHeyFormServerOrigin(item));
      }
    }
    this.origins.clear();
    for (const origin of next) this.origins.add(origin);
    await this.persist();
    return this.list();
  }

  async clear(): Promise<void> {
    this.origins.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true }).catch(() => undefined);
    }
  }

  private async persist(): Promise<void> {
    if (!this.storageFilePath) return;
    await writeFileAtomic(
      this.storageFilePath,
      `${JSON.stringify({ origins: this.list() }, null, 2)}\n`,
    );
  }
}

interface StoredConnectionFilePayload {
  readonly serverUrl?: unknown;
  readonly serverOrigin?: unknown;
  readonly authMode?: unknown;
  readonly label?: unknown;
  readonly credential?: unknown;
  readonly credentialEncrypted?: unknown;
  readonly updatedAt?: unknown;
}

export class HeyFormConnectionStore {
  private profile: HeyFormConnectionProfile | null = null;
  private reconnectHint: HeyFormReconnectHint | null = null;
  private readonly storageFilePath: string | null;
  private readonly allowlist: HeyFormOriginAllowlist;
  private readonly cipher?: HeyFormSecretCipher;

  constructor(
    storageFilePath: string | null,
    allowlist: HeyFormOriginAllowlist,
    cipher?: HeyFormSecretCipher,
  ) {
    this.storageFilePath = storageFilePath;
    this.allowlist = allowlist;
    this.cipher = cipher;
  }

  private async writeDiskPayload(payload: Record<string, unknown>): Promise<void> {
    if (!this.storageFilePath) return;
    await writeFileAtomic(this.storageFilePath, `${JSON.stringify(payload, null, 2)}\n`);
  }

  async load(): Promise<HeyFormConnectionProfile | null> {
    if (!this.storageFilePath) {
      await this.allowlist.syncOrigins(this.profile ? [this.profile.serverOrigin] : []);
      return this.profile;
    }

    let raw: string;
    try {
      raw = await readFile(this.storageFilePath, 'utf8');
    } catch {
      this.profile = null;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([]);
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as StoredConnectionFilePayload | null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid HeyForm connection payload.');
      }
      const serverUrl = normalizeHeyFormServerUrl(
        typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '',
      );
      const serverOrigin = new URL(serverUrl).origin;
      const authMode: HeyFormAuthMode = parsed.authMode === 'cookie' ? 'cookie' : 'api-key';
      const rawLabel = typeof parsed.label === 'string' ? parsed.label.trim() : '';
      const label =
        rawLabel && !hasControlChars(rawLabel) ? rawLabel.slice(0, 80) : new URL(serverUrl).host;
      const updatedAt =
        typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
          ? parsed.updatedAt.trim()
          : new Date().toISOString();

      const hasLegacyPlaintext =
        typeof parsed.credential === 'string' && parsed.credential.trim().length > 0;
      const hasEncryptedField =
        typeof parsed.credentialEncrypted === 'string' &&
        parsed.credentialEncrypted.trim().length > 0;

      let credential: string | null = null;
      if (hasEncryptedField && this.cipher?.isAvailable()) {
        try {
          credential = validateHeyFormCredential(
            this.cipher.decrypt((parsed.credentialEncrypted as string).trim()),
          );
        } catch {
          credential = null;
        }
      }

      if (credential) {
        if (hasLegacyPlaintext || 'credential' in parsed) {
          await this.writeDiskPayload({
            serverUrl,
            serverOrigin,
            authMode,
            label,
            credentialEncrypted: (parsed.credentialEncrypted as string).trim(),
            updatedAt,
          });
        }
        this.profile = {
          serverUrl,
          serverOrigin,
          authMode,
          credential,
          label,
          updatedAt,
          sessionOnly: false,
        };
        this.reconnectHint = null;
        await this.allowlist.syncOrigins([serverOrigin]);
        return this.profile;
      }

      this.profile = null;
      if (hasLegacyPlaintext || 'credential' in parsed) {
        await this.writeDiskPayload({ serverUrl, serverOrigin, authMode, label, updatedAt });
        this.reconnectHint = { serverUrl, authMode, label, reason: 'legacy-plaintext-purged' };
      } else if (hasEncryptedField) {
        this.reconnectHint = { serverUrl, authMode, label, reason: 'encryption-unavailable' };
      } else {
        this.reconnectHint = { serverUrl, authMode, label, reason: 'session-only-reconnect' };
      }
      await this.allowlist.syncOrigins([]);
      return null;
    } catch {
      if (raw.includes('credential')) {
        await rm(this.storageFilePath, { force: true }).catch(() => undefined);
      }
      this.profile = null;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([]);
      return null;
    }
  }

  get(): HeyFormConnectionProfile | null {
    return this.profile;
  }

  getPublicProfile(): HeyFormPublicConnectionProfile | null {
    return this.profile ? toPublicConnectionProfile(this.profile) : null;
  }

  getReconnectHint(): HeyFormReconnectHint | null {
    return this.reconnectHint;
  }

  getBasePathnameForOrigin(origin: string): string | null {
    if (!this.profile) return null;
    try {
      if (validateHeyFormServerOrigin(origin) !== this.profile.serverOrigin) return null;
      return new URL(this.profile.serverUrl).pathname;
    } catch {
      return null;
    }
  }

  getAuthHeadersForOrigin(origin: string): Record<string, string> | null {
    if (!this.profile) return null;
    try {
      if (validateHeyFormServerOrigin(origin) !== this.profile.serverOrigin) return null;
    } catch {
      return null;
    }
    if (this.profile.authMode === 'cookie') {
      return { cookie: this.profile.credential };
    }
    return { authorization: `Bearer ${this.profile.credential}` };
  }

  async save(input: {
    readonly serverUrl: string;
    readonly authMode: HeyFormAuthMode;
    readonly credential: string;
    readonly label?: string;
  }): Promise<HeyFormConnectionProfile> {
    const serverUrl = normalizeHeyFormServerUrl(input.serverUrl);
    const serverOrigin = new URL(serverUrl).origin;
    const authMode: HeyFormAuthMode = input.authMode === 'cookie' ? 'cookie' : 'api-key';
    const credential = validateHeyFormCredential(input.credential);
    const rawLabel = typeof input.label === 'string' ? input.label.trim() : '';
    const label =
      rawLabel && !hasControlChars(rawLabel) ? rawLabel.slice(0, 80) : new URL(serverUrl).host;

    let encryptedCredential: string | null = null;
    if (this.cipher?.isAvailable()) {
      try {
        const candidate = this.cipher.encrypt(credential);
        if (typeof candidate === 'string' && candidate.trim()) {
          encryptedCredential = candidate.trim();
        }
      } catch {
        encryptedCredential = null;
      }
    }
    const sessionOnly = encryptedCredential === null;

    const next: HeyFormConnectionProfile = {
      serverUrl,
      serverOrigin,
      authMode,
      credential,
      label,
      updatedAt: new Date().toISOString(),
      sessionOnly,
    };

    this.profile = next;
    this.reconnectHint = null;
    try {
      if (this.storageFilePath) {
        await this.writeDiskPayload({
          serverUrl: next.serverUrl,
          serverOrigin: next.serverOrigin,
          authMode: next.authMode,
          label: next.label,
          ...(encryptedCredential ? { credentialEncrypted: encryptedCredential } : {}),
          updatedAt: next.updatedAt,
        });
      }
      await this.allowlist.syncOrigins([serverOrigin]);
    } catch (error) {
      this.profile = null;
      await this.allowlist.clear().catch(() => undefined);
      throw error;
    }
    return next;
  }

  async clear(): Promise<void> {
    this.profile = null;
    this.reconnectHint = null;
    await this.allowlist.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true }).catch(() => undefined);
    }
  }
}

export function encodeHeyFormProxyBaseUrl(rawServerUrl: string, proxyOrigin: string): string {
  const trimmed = rawServerUrl.trim();
  const normalizedProxyOrigin = new URL(proxyOrigin).origin;
  const existingPrefix = `${normalizedProxyOrigin}${HEYFORM_PROXY_PREFIX}/`;
  if (trimmed.startsWith(existingPrefix)) return trimmed.replace(/\/+$/u, '');

  const normalizedServerUrl = normalizeHeyFormServerUrl(trimmed);
  const parsed = new URL(normalizedServerUrl);
  const scheme = parsed.protocol === 'https:' ? 'https' : 'http';
  const hostSegment = parsed.hostname.includes(':')
    ? encodeURIComponent(parsed.host)
    : parsed.host;
  const cleanSubpath = parsed.pathname.replace(/\/+$/u, '');
  const subpath = cleanSubpath === '/' ? '' : cleanSubpath;
  return `${normalizedProxyOrigin}${HEYFORM_PROXY_PREFIX}/${scheme}/${hostSegment}${subpath}`;
}

export function parseHeyFormProxyRequestUrl(
  requestUrl: URL,
  activeServerUrl?: string | null,
): ParsedHeyFormProxyTarget {
  if (hasControlChars(requestUrl.href)) {
    throw new HeyFormProxyValidationError('Proxy request URL contains control characters.');
  }
  const prefixWithSlash = `${HEYFORM_PROXY_PREFIX}/`;
  if (!requestUrl.pathname.startsWith(prefixWithSlash)) {
    throw new HeyFormProxyValidationError('Invalid HeyForm proxy path prefix.');
  }
  const remainder = requestUrl.pathname.slice(prefixWithSlash.length);
  const segments = remainder.split('/');
  const schemeSegment = segments[0] ?? '';
  const rawHostSegment = segments[1] ?? '';

  if (schemeSegment !== 'http' && schemeSegment !== 'https') {
    if (!activeServerUrl) {
      throw new HeyFormProxyValidationError('No HeyForm server is currently configured.', 403);
    }
    const normalizedBase = normalizeHeyFormServerUrl(activeServerUrl);
    const baseParsed = new URL(normalizedBase);
    const baseSegments = parseCanonicalPathSegments(baseParsed.pathname);
    const rawRestPathname = `/${remainder}`;
    const restSegments = parseCanonicalPathSegments(rawRestPathname);
    const canonicalPathSegments = [...baseSegments, ...restSegments];
    const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);
    const targetUrl = new URL(baseParsed.origin);
    targetUrl.pathname = canonicalPathname;
    targetUrl.search = requestUrl.search;
    return {
      targetOrigin: baseParsed.origin,
      targetUrl,
      canonicalPathSegments,
      canonicalPathname,
      rawRestPathname:
        baseSegments.length > 0
          ? `${buildCanonicalPathname(baseSegments)}${rawRestPathname}`
          : rawRestPathname,
    };
  }

  if (!rawHostSegment) {
    throw new HeyFormProxyValidationError('Proxy host segment is missing.');
  }
  let decodedHost: string;
  try {
    decodedHost = decodeURIComponent(rawHostSegment);
  } catch {
    throw new HeyFormProxyValidationError('Proxy host segment has invalid percent-encoding.');
  }
  if (!decodedHost || hasControlChars(decodedHost) || /[\\/?#@\s]/u.test(decodedHost)) {
    throw new HeyFormProxyValidationError('Proxy host segment contains forbidden characters.');
  }
  let candidateBase: URL;
  try {
    candidateBase = new URL(`${schemeSegment}://${decodedHost}`);
  } catch {
    throw new HeyFormProxyValidationError('Proxy host is not a valid origin.');
  }
  if (candidateBase.host.toLowerCase() !== decodedHost.toLowerCase() || candidateBase.pathname !== '/') {
    throw new HeyFormProxyValidationError('Proxy host failed canonical verification.');
  }

  const targetOrigin = validateHeyFormServerOrigin(candidateBase.origin);
  const restSegments = segments.slice(2);
  const rawRestPathname = restSegments.length > 0 ? `/${restSegments.join('/')}` : '/';
  const canonicalPathSegments = parseCanonicalPathSegments(rawRestPathname);
  const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);
  const targetUrl = new URL(targetOrigin);
  targetUrl.pathname = canonicalPathname;
  targetUrl.search = requestUrl.search;
  if (targetUrl.origin !== targetOrigin) {
    throw new HeyFormProxyValidationError('Resolved target URL escaped target origin.', 403);
  }
  return { targetOrigin, targetUrl, canonicalPathSegments, canonicalPathname, rawRestPathname };
}

function assertNoMethodOverrideSmuggling(headers: Headers, url: URL): void {
  for (const headerName of METHOD_OVERRIDE_HEADERS) {
    if (headers.has(headerName)) {
      throw new HeyFormProxyValidationError(
        `HTTP method override header "${headerName}" is forbidden by HeyForm safety policy.`,
        403,
      );
    }
  }
  for (const key of url.searchParams.keys()) {
    if (METHOD_OVERRIDE_QUERY_KEYS.has(key.trim().toLowerCase())) {
      throw new HeyFormProxyValidationError(
        `HTTP method override query parameter "${key}" is forbidden by HeyForm safety policy.`,
        403,
      );
    }
  }
}

/**
 * Enforces HeyForm Companion's fail-closed destructive form/submission guard across BOTH REST v1 and GraphQL:
 * - Always permits read-only REST routes (`GET /api/v1/health`, `/api/v1/users/me`,
 *   `/api/v1/workspaces`, `/api/v1/workspaces/:id/projects`, `/api/v1/projects/:id/forms`,
 *   `/api/v1/forms/:id`, `/api/v1/forms/:id/submissions`, `/api/export/submissions`) and read-only GraphQL queries.
 * - **FAIL-CLOSED DESTRUCTIVE GUARD**: Unconditionally blocks destructive REST routes
 *   (`DELETE *`, `POST /api/v1/forms/:id/trash`, `POST /api/v1/forms/:id/publish`, `POST /api/v1/forms/:id/unpublish`)
 *   AND destructive GraphQL mutations (`deleteForm`, `deleteSubmissions`, `moveFormToTrash`, `dissolveTeam`,
 *   `removeTeamMember`, `publishForm`, `updateFormArchive`) with HTTP 403 unless BOTH
 *   `destructiveUnlocked === true` AND explicit confirmation headers (`x-heyform-user-confirmed: true` +
 *   matching `x-heyform-confirm-action`) are supplied!
 */
export function enforceHeyFormSafetyPolicy(
  method: string,
  rawOrCanonicalPathname: string,
  headers: Headers,
  bodyText: string,
  options: {
    readonly configuredBasePathname?: string;
    readonly destructiveUnlocked: boolean;
  },
): void {
  const normalizedMethod = method.toUpperCase();
  const segments = parseCanonicalPathSegments(rawOrCanonicalPathname);
  const baseSegments = parseCanonicalPathSegments(options.configuredBasePathname ?? '/');

  const matchesBase =
    segments.length >= baseSegments.length && baseSegments.every((seg, i) => segments[i] === seg);
  if (!matchesBase) {
    throw new HeyFormProxyValidationError(
      'Request path is outside the configured HeyForm server base path.',
      403,
    );
  }

  const rel = segments.slice(baseSegments.length);
  const [s0, s1, s2, s3, s4] = rel;

  // GraphQL endpoint inspection
  if (normalizedMethod === 'POST' && rel.length === 1 && s0 === 'graphql') {
    let gqlQuery = '';
    try {
      const parsed = JSON.parse(bodyText || '{}') as { query?: unknown };
      gqlQuery = typeof parsed.query === 'string' ? parsed.query : '';
    } catch {
      throw new HeyFormProxyValidationError('Invalid GraphQL JSON payload.', 400);
    }
    if (!gqlQuery.trim()) {
      throw new HeyFormProxyValidationError('GraphQL query string is required.', 400);
    }
    const isMutation = /^\s*mutation\b/iu.test(gqlQuery) || /\bmutation\s*[\w({]/u.test(gqlQuery);
    const destructiveMatch = DESTRUCTIVE_GQL_PATTERN.exec(gqlQuery);

    if (destructiveMatch) {
      if (!options.destructiveUnlocked) {
        throw new HeyFormProxyValidationError(
          `Blocked by fail-closed HeyForm safety guard: destructive GraphQL operation "${destructiveMatch[1]}" is locked in Read-Only Mode.`,
          403,
        );
      }
      const op = destructiveMatch[1];
      const expectedAction =
        op === 'deleteForm'
          ? 'delete-form'
          : op === 'deleteSubmissions'
            ? 'delete-submissions'
            : op === 'moveFormToTrash'
              ? 'trash-form'
              : 'publish-form';
      if (
        headers.get(HEYFORM_USER_CONFIRMED_HEADER) !== 'true' ||
        headers.get(HEYFORM_CONFIRM_ACTION_HEADER) !== expectedAction
      ) {
        throw new HeyFormProxyValidationError(
          `Destructive HeyForm GraphQL action "${expectedAction}" requires explicit user confirmation headers.`,
          403,
        );
      }
      return;
    }

    if (isMutation) {
      throw new HeyFormProxyValidationError(
        'Unapproved GraphQL mutation is blocked by HeyForm companion safety policy.',
        403,
      );
    }
    return;
  }

  // REST Export CSV endpoint
  if (
    (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') &&
    rel.length === 3 &&
    s0 === 'api' &&
    s1 === 'export' &&
    s2 === 'submissions'
  ) {
    return;
  }

  if (s0 !== 'api' || s1 !== 'v1') {
    throw new HeyFormProxyValidationError(
      `Only HeyForm /api/v1/*, /api/export/submissions, and /graphql routes are permitted; blocked "${buildCanonicalPathname(rel)}".`,
      403,
    );
  }

  if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') {
    const isHealth = rel.length === 3 && s2 === 'health';
    const isMe = rel.length === 4 && s2 === 'users' && s3 === 'me';
    const isWorkspaces = rel.length === 3 && s2 === 'workspaces';
    const isWorkspaceProjects =
      rel.length === 5 && s2 === 'workspaces' && Boolean(s3) && s4 === 'projects';
    const isProjectForms =
      rel.length === 5 && s2 === 'projects' && Boolean(s3) && s4 === 'forms';
    const isFormDetail = rel.length === 4 && s2 === 'forms' && Boolean(s3);
    const isFormSubmissions =
      rel.length >= 5 && rel.length <= 6 && s2 === 'forms' && Boolean(s3) && s4 === 'submissions';

    if (
      isHealth ||
      isMe ||
      isWorkspaces ||
      isWorkspaceProjects ||
      isProjectForms ||
      isFormDetail ||
      isFormSubmissions
    ) {
      return;
    }

    throw new HeyFormProxyValidationError(
      `HeyForm GET "${buildCanonicalPathname(rel)}" is not permitted by companion security policy.`,
      403,
    );
  }

  // Guarded destructive REST mutations
  const isTrashForm =
    normalizedMethod === 'POST' && rel.length === 5 && s2 === 'forms' && Boolean(s3) && s4 === 'trash';
  const isPublishOrUnpublish =
    normalizedMethod === 'POST' &&
    rel.length === 5 &&
    s2 === 'forms' &&
    Boolean(s3) &&
    (s4 === 'publish' || s4 === 'unpublish');
  const isDelete = normalizedMethod === 'DELETE';

  if (isTrashForm || isPublishOrUnpublish || isDelete) {
    if (!options.destructiveUnlocked) {
      throw new HeyFormProxyValidationError(
        'Blocked by fail-closed HeyForm safety guard: form/submission deletion, trashing, and publish toggles are locked in Read-Only Mode.',
        403,
      );
    }
    const expectedAction = isTrashForm
      ? 'trash-form'
      : isPublishOrUnpublish
        ? 'publish-form'
        : 'delete-form';
    if (
      headers.get(HEYFORM_USER_CONFIRMED_HEADER) !== 'true' ||
      headers.get(HEYFORM_CONFIRM_ACTION_HEADER) !== expectedAction
    ) {
      throw new HeyFormProxyValidationError(
        `Guarded HeyForm "${expectedAction}" action requires explicit user confirmation headers.`,
        403,
      );
    }
    return;
  }

  throw new HeyFormProxyValidationError(
    `HeyForm ${normalizedMethod} "${buildCanonicalPathname(rel)}" is blocked by companion safety policy.`,
    403,
  );
}

function stripCrossOriginQueryCredentials(
  sourceUrl: URL,
  targetUrl: URL,
  activeSecrets: readonly string[],
): void {
  const keysToDelete = new Set<string>();
  for (const [key, value] of targetUrl.searchParams.entries()) {
    const lower = key.toLowerCase();
    const isKnown = CREDENTIAL_QUERY_KEYS.has(lower);
    const leaksSecret = activeSecrets.some((secret) => secret.length > 0 && value.includes(secret));
    const echoed =
      CREDENTIAL_QUERY_KEYS.has(lower) && sourceUrl.searchParams.getAll(key).includes(value);
    if (isKnown || leaksSecret || echoed) {
      keysToDelete.add(key);
    }
  }
  for (const key of keysToDelete) targetUrl.searchParams.delete(key);
}

export async function handleHeyFormProxyRequest(
  request: Request,
  options: HeyFormProxyHandlerOptions,
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const secFetchSite = request.headers.get('sec-fetch-site');
  const requestOrigin = request.headers.get('origin');
  if (
    secFetchSite === 'cross-site' ||
    (requestOrigin !== null && requestOrigin !== options.rendererOrigin)
  ) {
    return Response.json({ error: 'Cross-origin access to HeyForm proxy is forbidden.' }, { status: 403 });
  }

  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (!ALLOWED_METHODS.has(method)) {
    return Response.json({ error: `Unsupported HTTP method: ${method}` }, { status: 405 });
  }

  const requestUrl = new URL(request.url);
  try {
    assertNoMethodOverrideSmuggling(request.headers, requestUrl);
  } catch (error) {
    const status = error instanceof HeyFormProxyValidationError ? error.statusCode : 403;
    return Response.json({ error: error instanceof Error ? error.message : 'Forbidden.' }, { status });
  }

  let parsedTarget: ParsedHeyFormProxyTarget;
  try {
    parsedTarget = parseHeyFormProxyRequestUrl(requestUrl, options.activeServerUrl);
  } catch (error) {
    const status = error instanceof HeyFormProxyValidationError ? error.statusCode : 400;
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid URL.' }, { status });
  }

  if (!options.allowlist.isAllowed(parsedTarget.targetOrigin)) {
    return Response.json({ error: 'Target HeyForm host origin is not authorized.' }, { status: 403 });
  }

  let configuredBasePathname = '/';
  if (options.activeServerUrl !== undefined) {
    if (!options.activeServerUrl) {
      return Response.json({ error: 'No HeyForm server is currently connected.' }, { status: 403 });
    }
    const parsedActive = new URL(normalizeHeyFormServerUrl(options.activeServerUrl));
    if (parsedActive.origin !== parsedTarget.targetOrigin) {
      return Response.json({ error: 'Target origin does not match active HeyForm server.' }, { status: 403 });
    }
    configuredBasePathname = parsedActive.pathname;
  } else if (options.getActiveServerBasePath) {
    const bp = options.getActiveServerBasePath(parsedTarget.targetOrigin);
    if (bp === null) {
      return Response.json({ error: 'Target origin does not match active HeyForm server.' }, { status: 403 });
    }
    configuredBasePathname = bp;
  }

  const mainProcessAuthHeaders = options.getActiveAuthHeaders?.(parsedTarget.targetOrigin) ?? null;
  if (!mainProcessAuthHeaders) {
    return Response.json({ error: 'No active HeyForm credential available. Connect first.' }, { status: 401 });
  }

  const bodyText = method === 'GET' || method === 'HEAD' ? '' : await request.text();
  const destructiveUnlocked = options.isDestructiveUnlocked?.() === true;
  try {
    enforceHeyFormSafetyPolicy(method, parsedTarget.rawRestPathname, request.headers, bodyText, {
      configuredBasePathname,
      destructiveUnlocked,
    });
  } catch (error) {
    const status = error instanceof HeyFormProxyValidationError ? error.statusCode : 403;
    return Response.json({ error: error instanceof Error ? error.message : 'Forbidden.' }, { status });
  }

  const forwardedHeaders = new Headers();
  for (const headerName of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(headerName);
    if (value && !hasControlChars(value)) forwardedHeaders.set(headerName, value);
  }
  forwardedHeaders.set('accept-encoding', 'identity');

  const activeSecrets: string[] = [];
  for (const [key, value] of Object.entries(mainProcessAuthHeaders)) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed && !hasControlChars(trimmed)) {
      forwardedHeaders.set(key, trimmed);
      activeSecrets.push(trimmed.replace(/^Bearer\s+/iu, ''));
    }
  }

  let currentUrl = new URL(parsedTarget.targetUrl.toString());
  let currentMethod = method;
  const timeoutMs = options.timeoutMs ?? 20_000;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    let upstreamRes: Response;
    try {
      upstreamRes = await fetchImpl(currentUrl.toString(), {
        method: currentMethod,
        headers: forwardedHeaders,
        body: currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : bodyText,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (error) {
      return Response.json(
        {
          error:
            error instanceof Error
              ? `Failed to reach HeyForm server: ${error.message}`
              : 'Failed to reach HeyForm server.',
        },
        { status: 502 },
      );
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }

    if (REDIRECT_STATUSES.has(upstreamRes.status)) {
      const location = upstreamRes.headers.get('location');
      if (!location || hop === MAX_REDIRECT_HOPS) {
        return Response.json({ error: 'HeyForm upstream returned an unsupported redirect.' }, { status: 502 });
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
        validateHeyFormServerOrigin(nextUrl.origin);
      } catch {
        return Response.json({ error: 'HeyForm upstream redirect target is forbidden.' }, { status: 502 });
      }
      if (nextUrl.origin !== parsedTarget.targetOrigin) {
        return Response.json({ error: 'Cross-origin redirects from HeyForm are blocked.' }, { status: 502 });
      }
      stripCrossOriginQueryCredentials(currentUrl, nextUrl, activeSecrets);
      if (upstreamRes.status === 303) currentMethod = 'GET';
      currentUrl = nextUrl;
      continue;
    }

    const outHeaders = new Headers();
    upstreamRes.headers.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
        outHeaders.set(key, value);
      }
    });
    outHeaders.set('cache-control', 'no-store');
    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: outHeaders,
    });
  }

  return Response.json({ error: 'Too many redirects from HeyForm upstream.' }, { status: 502 });
}

export async function testHeyFormConnection(input: {
  readonly serverUrl: string;
  readonly authMode: HeyFormAuthMode;
  readonly credential: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<HeyFormConnectionTestResult> {
  const fetchImpl = input.fetchImpl ?? globalThis.fetch;
  let serverUrl: string;
  let credential: string;
  const authMode: HeyFormAuthMode = input.authMode === 'cookie' ? 'cookie' : 'api-key';
  try {
    serverUrl = normalizeHeyFormServerUrl(input.serverUrl);
    credential = validateHeyFormCredential(input.credential);
  } catch (error) {
    return {
      ok: false,
      statusCode: error instanceof HeyFormProxyValidationError ? error.statusCode : 400,
      error: error instanceof Error ? error.message : 'Invalid HeyForm settings.',
    };
  }

  const serverOrigin = new URL(serverUrl).origin;

  try {
    if (authMode === 'api-key') {
      const headers = {
        accept: 'application/json',
        authorization: `Bearer ${credential}`,
      };
      const [meRes, wsRes] = await Promise.all([
        fetchImpl(`${serverUrl}/api/v1/users/me`, { method: 'GET', headers, redirect: 'manual' }),
        fetchImpl(`${serverUrl}/api/v1/workspaces`, { method: 'GET', headers, redirect: 'manual' }),
      ]);
      if (!meRes.ok) {
        return {
          ok: false,
          statusCode: meRes.status,
          error: `HeyForm REST API v1 rejected the Bearer key (HTTP ${meRes.status}).`,
        };
      }
      const me = (await meRes.json().catch(() => null)) as Record<string, unknown> | null;
      const ws = wsRes.ok ? ((await wsRes.json().catch(() => [])) as unknown) : [];
      const workspaceCount = Array.isArray(ws)
        ? ws.length
        : ws && typeof ws === 'object' && Array.isArray((ws as { data?: unknown }).data)
          ? (ws as { data: unknown[] }).data.length
          : 0;
      return {
        ok: true,
        statusCode: meRes.status,
        serverUrl,
        serverOrigin,
        authMode,
        accountName: typeof me?.name === 'string' ? me.name : null,
        accountEmail: typeof me?.email === 'string' ? me.email : null,
        workspaceCount,
      };
    }

    // GraphQL Cookie mode check
    const res = await fetchImpl(`${serverUrl}/graphql`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        cookie: credential,
      },
      body: JSON.stringify({
        query: 'query VerifySession { userDetail { id name email } teams { id name } }',
      }),
      redirect: 'manual',
    });
    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        error: `HeyForm GraphQL returned HTTP ${res.status}.`,
      };
    }
    const payload = (await res.json().catch(() => null)) as {
      data?: { userDetail?: { name?: string; email?: string }; teams?: unknown[] };
      errors?: Array<{ message?: string }>;
    } | null;
    if (payload?.errors?.length && !payload?.data?.userDetail) {
      return {
        ok: false,
        statusCode: 401,
        error: payload.errors[0]?.message || 'HeyForm rejected the session cookie.',
      };
    }
    return {
      ok: true,
      statusCode: res.status,
      serverUrl,
      serverOrigin,
      authMode,
      accountName: payload?.data?.userDetail?.name ?? null,
      accountEmail: payload?.data?.userDetail?.email ?? null,
      workspaceCount: Array.isArray(payload?.data?.teams) ? payload.data.teams.length : 0,
    };
  } catch (error) {
    return {
      ok: false,
      statusCode: 0,
      error:
        error instanceof Error
          ? `Could not connect to HeyForm server: ${error.message}`
          : 'Could not connect to HeyForm server.',
    };
  }
}

export type HeyFormAuthMode = 'api-key' | 'cookie';

export interface HeyFormConnectionInfo {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly proxyBaseUrl: string;
  readonly authMode: HeyFormAuthMode;
  readonly label: string;
  readonly hasCredential: true;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface HeyFormReconnectHint {
  readonly serverUrl: string;
  readonly authMode: HeyFormAuthMode;
  readonly label: string;
  readonly reason:
    | 'legacy-plaintext-purged'
    | 'encryption-unavailable'
    | 'session-only-reconnect';
}

export interface HeyFormSafetyState {
  readonly destructiveUnlocked: boolean;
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

export interface HeyFormHostBridge {
  readonly getConnection: () => Promise<HeyFormConnectionInfo | null>;
  readonly getReconnectHint: () => Promise<HeyFormReconnectHint | null>;
  readonly getSafetyState: () => Promise<HeyFormSafetyState>;
  readonly setDestructiveUnlocked: (unlocked: boolean) => Promise<HeyFormSafetyState>;
  readonly testConnection: (input: {
    readonly serverUrl: string;
    readonly authMode: HeyFormAuthMode;
    readonly credential: string;
  }) => Promise<HeyFormConnectionTestResult>;
  readonly saveConnection: (input: {
    readonly serverUrl: string;
    readonly authMode: HeyFormAuthMode;
    readonly credential: string;
    readonly label?: string;
  }) => Promise<HeyFormConnectionInfo>;
  readonly openPublicForm: (url: string) => Promise<{ readonly ok: boolean }>;
  readonly disconnect: () => Promise<{ readonly ok: boolean }>;
}

export interface HeyFormProject {
  readonly id: string;
  readonly name: string;
  readonly teamId: string;
  readonly formCount?: number;
}

export interface HeyFormWorkspace {
  readonly id: string;
  readonly name: string;
  readonly projects: readonly HeyFormProject[];
}

export interface HeyFormField {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
}

export interface HeyFormSummary {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly status: string | number;
  readonly submissionCount: number;
  readonly active?: boolean;
  readonly updatedAt?: string | number;
  readonly fields?: readonly HeyFormField[];
}

export interface HeyFormSubmissionAnswer {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  readonly value: string;
}

export interface HeyFormSubmission {
  readonly id: string;
  readonly formId: string;
  readonly category?: string;
  readonly endAt?: string | number;
  readonly createdAt?: string | number;
  readonly answers: readonly HeyFormSubmissionAnswer[];
}

export interface HeyFormLiveSnapshot {
  readonly accountName: string | null;
  readonly workspaces: readonly HeyFormWorkspace[];
  readonly activeProjectId: string | null;
  readonly forms: readonly HeyFormSummary[];
  readonly syncedAtIso: string;
}

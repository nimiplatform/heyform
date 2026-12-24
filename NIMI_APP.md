# HeyForm — Native REST API v1 & GraphQL Companion

Connect Nimi Desktop directly to your self-hosted HeyForm server (AGPL-3.0; zero local mock forms or fake responses).

## What You Can Do

- **Secure Dual-Mode Authentication**: Connect with either a HeyForm REST API v1 Bearer key (`ak-heyform-...`) or a HeyForm GraphQL session cookie (or sign in via main-process GraphQL `login` capturing `Set-Cookie` exclusively inside Electron main process). Credentials are encrypted via OS Electron `safeStorage` (atomic `0600` writes, never plaintext, never exposed to renderer).
- **Live Workspaces, Forms & Submissions**: Inspect real workspaces/teams, projects, forms, form schemas, and live server submissions; open the real server-hosted public submission URL (`/f/<formId>`) for cross-device testing; export real submissions to RFC 4180 CSV.
- **Fail-Closed Destructive Guard**: Starts in **Read-Only Mode** by default. Destructive REST calls (`DELETE`, `/api/v1/forms/:id/trash`, `/publish`, `/unpublish`) AND destructive GraphQL mutations (`deleteForm`, `deleteSubmissions`, `moveFormToTrash`, `dissolveTeam`, `publishForm`) are inspected and blocked fail-closed in the Electron main-process proxy (HTTP 403) unless explicitly unlocked AND confirmed per action.
- **AI Submission Summarizer & Survey Designer**: Invoke `form_architect` (`text.generate`) on demand through Nimi Runtime to summarize live submission themes or draft survey blueprints without altering server forms.

## First Steps

1. Start your self-hosted HeyForm server (for example `http://127.0.0.1:8000`).
2. Choose **API Key (REST v1)** or **Session Cookie / Login (GraphQL)**, enter your server URL and credential, click **Test Connection**, and click **Connect & Encrypt Credential**.
3. Browse workspaces, forms, and live submissions, export CSV, or open a form's live public URL.

## Data Handling & Limitations

- All HeyForm requests are proxied through the Electron main process strictly to your configured server origin with SSRF protection.
- Signing out or revoking your Nimi session immediately relocks destructive actions, clears stored credentials, and resets the account-scoped renderer.
- This companion does not embed MongoDB, Redis, or the NestJS HeyForm server locally.
- Report issues at [Nimi Issues](https://github.com/nimiplatform/nimi/issues).

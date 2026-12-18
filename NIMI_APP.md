# HeyForm

Design conversational surveys, run keyboard-friendly one-question-at-a-time forms, and analyze collected responses—completely local-first with zero account wall.

## What you can do today

- **Manage forms from your dashboard**: View active and draft forms with live response counts, completion rates, search, status toggles, duplication, deletion, and starter templates (Product Feedback & NPS Survey, Workshop RSVP, and Client Intake Form).
- **Build forms visually**: Compose 11 field block types (Short Text, Long Text, Multiple Choice, Checkboxes, Rating Stars, Opinion Scale 1–10, Yes/No, Email, Date, Number, and Statement), reorder blocks up or down, inspect live question previews, customize theme accents, and configure conditional jump and display rules.
- **Preview and collect live responses**: Launch the full-screen conversational runner with keyboard navigation (`Enter` to advance, letter/number shortcuts for choices and scales), progress bar, live validation, conditional branching, and a thank-you completion screen that saves every submission directly into your local responses.
- **Analyze and export responses**: Explore per-question distribution charts, NPS and rating breakdowns, a searchable responses table with full response inspection, CSV and JSON exports, and full workspace JSON backup and restore.
- **Use Nimi AI on demand**:
  - **AI Form Architect**: Describe a survey goal (such as a post-conference speaker feedback survey with NPS and session ratings) to generate a complete multi-question conversational form and create it in one click.
  - **AI Response Synthesizer**: Synthesize key themes, sentiment drivers, and prioritized action items from all collected responses on any form.
- **Share response summaries with other Nimi Apps**: When connected to Nimi PC, HeyForm passively exposes read-only form and response summaries (`io.github.nimiplatform.heyform.forms.v1` → `forms.list_responses`) for authorized partner apps.

## Setup and sign-in

- No sign-in, external server, or Nimi PC connection is required to build forms, collect responses in the runner, view charts, or export CSV and JSON files.
- Connecting to Nimi PC is requested only on demand when you run **AI Form Architect & Response Synthesizer** (`form_architect` text generation slot). Model selection is managed in Nimi Center, and cross-app provider permissions are managed in Nimi Home Integrations.

## Data and storage

- All forms, conditional logic rules, theme preferences, and submitted responses are stored locally in your browser's `localStorage` so your studio works offline and keeps respondent data on your device.
- No NestJS backend, MongoDB database, Redis instance, or third-party cloud analytics are required or contacted.
- When you invoke the AI Form Architect or Response Synthesizer, only the prompt or selected form's responses you submit are sent through your chosen Nimi Runtime model.

## Limits and help

- Submissions collected inside the interactive runner are saved to the current browser's local workspace; export workspace JSON to move forms and responses across devices.
- Cross-app consumers querying `forms.list_responses` require HeyForm to be open in Nimi with integration permission granted.
- Adapted from the AGPL-3.0-licensed [HeyForm](https://github.com/heyform/heyform) project. Report Nimi adaptation issues at [nimiplatform/heyform](https://github.com/nimiplatform/heyform/issues).

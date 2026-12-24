> **Independent Nimi adaptation** of [heyform/heyform](https://github.com/heyform/heyform)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# HeyForm (Nimi App Adaptation)

Local-first conversational form & survey studio adapted from [heyform/heyform](https://github.com/heyform/heyform) (baseline upstream commit `d9a0824`, AGPL-3.0) for the Nimi App platform (`managed-web` + `web`).

## Overview

This adaptation preserves HeyForm's Typeform-style conversational form building, interactive one-question-at-a-time runner, conditional branching, and response analytics while replacing the upstream NestJS / MongoDB / Redis stack with a zero-server React 18 + TypeScript + Vite 6 + Tailwind CSS v4 frontend backed by browser `localStorage`.

### Highlights

- **Forms Dashboard**: Status management (`Active` / `Draft`), response counts, completion rates, search/filtering, duplicate/delete, and workspace JSON backup/restore.
- **Visual Form Builder**: 11 field block types (`short_text`, `long_text`, `multiple_choice`, `checkboxes`, `rating`, `opinion_scale`, `yes_no`, `email`, `date`, `number`, `statement`), reorder up/down, live center preview, property inspector, choices editor, conditional jump & display rules, and theme accent customization.
- **Interactive Conversational Runner**: Full-screen keyboard-friendly 1-question-at-a-time experience (`Enter` to advance, letter/number shortcuts, progress bar, validation, conditional branching, and thank-you screen) writing real submissions straight to local storage.
- **Responses Table & Insights**: Per-question distribution charts, NPS & rating metrics, tabular response browser with detail inspection, CSV/JSON export, and workspace backup.
- **On-Demand Nimi AI (`form_architect`)**: Generates complete conversational forms from natural-language prompts with 1-click creation, and synthesizes themes & action items from collected responses via `requireNimiRuntime()` + `scope.client.ai.text.streamTurn()`.
- **Cross-App Provider (`io.github.nimiplatform.heyform.forms.v1`)**: Passively registers `forms.list_responses` (`effect: 'read'`) when a Nimi scope is connected, with zero intrusive UI chrome.

## Development Commands

```bash
pnpm install
pnpm run dev:web
pnpm run test:app
pnpm run build
pnpm run build:web
pnpm run check
pnpm run pack
```

## License

Preserves the upstream **GNU Affero General Public License v3.0 (AGPL-3.0)** in [LICENSE](./LICENSE).

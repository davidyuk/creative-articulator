# Creative Articulator

**English** · [Русский](README.ru.md)

A client-side SPA inspired by the *creative articulator* (`MACOSOFT`) from Victor Pelevin's novel *S.N.U.F.F.*
It is not a chat or autocomplete box — it is a literary instrument for sculpting a short raw thought (*seed*) step by step using a rotating CSS 3D text cube and a starburst of dynamic semantic axes.

## Features

- **Splash & minimal aesthetic**: brief `MACOSOFT` startup splash (skippable by click/key; respects `prefers-reduced-motion`).
- **Verbatim start**: enter a rough thought (or pick one of 3 random seed prompts) and press **Start** — your exact phrase lands on the first cube face immediately without calling an LLM.
- **Rotating CSS 3D prism (no Three.js / WebGL)**:
  - Horizontal drag/swipe, `ArrowLeft` / `ArrowRight`, chevron buttons, and dot indicators.
  - Turning right generates a fresh syntactic variation on demand (up to 5 faces per state), then wraps smoothly.
  - Font size auto-fits via binary search to fill the card cleanly with **zero scrolling**.
- **Starburst semantic axes**:
  - 7 initial tonal/emotional axes radiate from behind the central cube (up to 8 with the return ray).
  - Clicking any pole shifts the active face toward that pole, plays camera parallax, and reveals 6–7 fresh contextual axes.
  - Antonym pairs cancel 1-to-1 along the active pole history (`meaner`, `more ironic`, `kinder` → `more ironic`), while repeated poles intensify (`sharper ×3`).
  - Progressive `FORM` directives introduce metaphors, rhetorical questions, concrete scenes, and punchy endings as depth grows (length scales smoothly up to 1000 chars).
  - Mandatory return ray (`original` on step 1, antonym on deeper steps) and cached explored poles let you jump back/forward instantaneously without regenerating.
- **History drawer**: flat chronological list of every visited state — jump to any previous point with zero LLM calls.
- **Top instrument gauges**: last generation time (`ms`), golden Manitou score (boosted once per unique phrase when clicking **To Manitou**), and token count (`tok`), plus an adaptive asymptotic progress hairline estimated from previous response times.
- **Bilingual UI & prompts (`RU` / `EN`)**: detects browser language on first load, switches live (with reset confirmation when a trajectory is active), and ships separate static system prompts per language to preserve prefix caching.

## LLM Providers

Switch engines live in **Settings** (gear icon):

1. **WebLLM** (default local mode) — `@mlc-ai/web-llm` running strictly inside a Web Worker (`q4f16_1` models filtered dynamically from `prebuiltAppConfig.model_list`, lazy-loaded so the main bundle stays light).
2. **Gemini Nano (Chrome Built-in AI)** — native `LanguageModel` Prompt API with `responseConstraint` JSON Schema and session cloning per step.
3. **OpenAI-compatible API** — works with Ollama, `llama-server`, Google AI Studio OpenAI-compatible endpoint, OpenRouter, etc. Automatically falls back `json_schema` → `json_object` → plain JSON. Includes CORS hints for `localhost` / `127.0.0.1` (`OLLAMA_ORIGINS=*`). API keys are stored only in browser `localStorage`.
4. **Dummy** (`Муляж`) — instant offline transformations in both Russian and English for trying the UX without GPU or network.

> **Dev-only `agy` proxy**: when running `npm run dev` with the local `agy` CLI installed, `vite-plugins/agyDevProxy.ts` exposes `/__dev/agy/v1` using a persistent warm `stream-json` worker (excluded from production builds).

## Local Development

```bash
npm install
npm run dev
```

## Checks & Production Build

```bash
npx tsc --noEmit
npm test
npm run build
```

Vite is configured with `base: './'`, so the static output in `dist/` can be deployed directly to **GitHub Pages** (root or repository subpath) with no backend or database.

## Stack

- Vite + React 19 + TypeScript (`strict: true`)
- Tailwind CSS v4 + `zod`
- `@mlc-ai/web-llm` (lazy chunk + Web Worker)
- Vitest (unit tests for parser, scoring, pole cancellation, and length scaling)

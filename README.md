# BriefReady

**Raw Idea. To Realistic Work.**

BriefReady is a full-stack, Vercel-ready Node.js, Express, and AI-powered web application that turns informal, messy, or incomplete client project requests into a structured, editable 6-part project brief with live clarity scoring, gap resolution, scope revision tracking, and actionable handoff exports.

---

## Features

- **Resilient AI Brief Engine (`POST /api/analyze`)**:
  - Supports **Google Gemini** (`@google/genai` with `gemini-4-hydrogen` -> `gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite`) and **OpenRouter** (`sk-or-...` in `GEMINI_API_KEY` or `OPENROUTER_API_KEY`, falling back across `openai/gpt-4o-mini` and `openrouter/auto`).
  - Includes per-attempt timeouts (`25s`), bounded retries with exponential backoff + jitter on transient errors (`429`, `500`, `502`, `503`, `504`, network/timeout errors), and resilient JSON extraction.
  - Supports **Standard Brief** (`mode: "standard"`) and **Scope Revision / Follow-Up** (`mode: "revision"`) with `existingBrief`, `followUpText`, and optional `projectMeta` (`title`, `domainHint`, `timelineHint`, `budgetHint`, `audience`).
- **Explainable Clarity Score & Live Recalculation**:
  - `0%–100%` score with clarity band labels (*Low Clarity*, *Partial Scope*, *Clear Scope*), positive/negative **Clarity Breakdown** chips, live recalculation as items are edited or resolved, and **Reset to AI Score**.
- **Interactive Gap-to-Question & Decision Resolution**:
  - **Unclear Wording**: **Ask Client** (drafts a polite question into Client Clarification Questions without duplicates) and **Clarify Now** (inline resolution promoted to Confirmed Requirements).
  - **Missing Decisions**: **Turn into Question** and **Record Decision** (inline decision capture promoted to Confirmed Requirements).
- **Scope Revision & Workspace History (`briefready_saved_projects_v1`)**:
  - Saves up to 12 projects in `localStorage` with backward-compatible migration, editable project titles, workflow statuses (`Draft`, `Questions Sent`, `Client Approved`, `Revised`), search & status filtering, revision snapshots (`v1`, `v2`, ...), and **Duplicate as Revision**.
- **6-Part Editable Grid & Undo/Redo**:
  - Inline `contentEditable` editing, add/delete items, checklist checkboxes, **Undo / Redo** edit history, and section quick-jump pills.
- **Actionable Handoff Exports**:
  - **Client Message**, **Kickoff Handoff**, **Export .md**, **Copy Full Brief**, and **Copy Questions**.
- **Keyboard Shortcuts & Accessibility**:
  - `Ctrl/Cmd + Enter` inside the request editor triggers analysis; semantic ARIA labels/live regions and `prefers-reduced-motion: reduce` support.

---

## Tech Stack

- **Backend**: Node.js (`>=20`), Express (`^4.21.2`), `dotenv` (`^16.4.5`), `@google/genai` (`^3.8.0`)
- **Frontend**: HTML5, Tailwind CSS (`3.4.17` CDN), Three.js (`r128` CDN), Vanilla JavaScript
- **Deployment**: Vercel Serverless Functions (`api/index.js`, `api/[...slug].js`, `vercel.json`)

---

## Project Structure

```text
├── api/
│   ├── [...slug].js      # Vercel catch-all serverless handler for /api/*
│   └── index.js          # Vercel root /api handler
├── public/
│   └── index.html        # Single-page frontend (Tailwind CSS + Three.js r128)
├── server.js             # Express server + Gemini/OpenRouter integration (exports app)
├── package.json          # ESM configuration and dependencies
├── vercel.json           # Vercel deployment configuration
├── .env.example          # Environment variable template
└── .gitignore            # Ignores node_modules/, .env, .env.local, .vercel
```

---

## API Endpoints

- `GET /api/health`
  Returns `{ ok: true, hasServerApiKey: boolean, provider: "openrouter" | "gemini" | "unconfigured", model: string }`.
- `POST /api/analyze`
  Accepts `{ rawText, mode?, existingBrief?, followUpText?, projectMeta? }` (`rawText` up to 20,000 characters) and returns `{ brief, modelUsed, provider, fallbackUsed, attempts, revisionSummary? }`.

---

## Running Locally

1. **Install dependencies** (use `npm.cmd` in Windows PowerShell if `npm.ps1` is blocked):
   ```powershell
   npm.cmd install
   ```
2. **Configure environment variables**:
   Create `.env` in the project root (based on `.env.example`; never commit a real key — `.env.example` must only contain placeholders):
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   # or, for OpenRouter:
   # OPENROUTER_API_KEY=your_openrouter_api_key_here
   PORT=3000
   ```
3. **Start the server**:
   ```powershell
   npm.cmd start
   ```
   *(Or `node server.js`, or `npm.cmd run dev` for watch mode.)*
4. Open **http://localhost:3000** in your browser.

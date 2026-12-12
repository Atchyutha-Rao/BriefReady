# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Both freelancers/agencies and their clients (confirmed by owner). Freelancers and small agencies use it in the situation where a client sends a messy, informal request (e.g. a WhatsApp-style message) and they need a professional scope before quoting or kickoff. Clients use the generated clarification questions and handoff exports to respond and approve scope.

## Product Purpose

BriefReady turns an informal, incomplete client project request into a structured, editable 6-part project brief: Confirmed Requirements, Unclear Wording, Missing Decisions, Relevant Quotations, Deliverables Checklist, and Client Clarification Questions. Success means a usable brief the freelancer can send/edit in minutes, with an explainable clarity score that improves as gaps are resolved, plus exports (Client Message, Kickoff Handoff, Markdown, Copy Full Brief / Copy Questions).

## Positioning

A 6-part brief with explainable clarity scoring and scope-revision tracking, rather than a generic AI chat summary or static template. Evidence on hand in the codebase: clarity breakdown chips with live recalculation and reset-to-AI-score, gap-to-question and decision resolution that promotes items to Confirmed Requirements, local saved-projects history (up to 12, `briefready_saved_projects_v1`), revision snapshots (v1, v2, ...) via Follow-Up / Revision mode and Duplicate as Revision, undo/redo inline editing, and handoff exports.

## Operating Context

Desktop-first web workspace (responsive, mobile-supported). Workflow: paste request (optionally with project context: title, domain hint, timeline, budget, audience) -> Analyse & Save -> edit/resolve gaps inline -> export or copy questions to the client -> optionally submit a follow-up for a revision analysis with a revision impact summary (added/changed, unchanged, scope-creep flags, impact notes).

## Capabilities and Constraints

- Backend: Node.js Express server (`server.js`, ESM), `POST /api/analyze`, `GET /api/health`; serves `public/index.html` locally and is exported for Vercel serverless via `api/index.js` / `api/[...slug].js`.
- AI providers: Google Gemini via `@google/genai`, or OpenRouter when an `sk-or-...` key is supplied via `GEMINI_API_KEY` or `OPENROUTER_API_KEY`. Per-attempt timeouts, bounded retries on transient errors, fallback models, and resilient JSON extraction.
- Frontend: single-page `public/index.html`, Tailwind CSS via CDN, Three.js r128 background, vanilla JavaScript, `localStorage` history (no accounts/database).
- No confirmed constraints to preserve beyond the product facts above; owner stated future design may change ("Open to changes"). No pricing, testimonials, benchmarks, or deployment claims are established — do not invent them.
- API keys live only in server-side `.env` (gitignored); never ship a real key in `.env.example` or client code.

## Brand Commitments

Name: BriefReady. Headline voice: "Raw Idea. To Realistic Work." Existing incumbent visual identity is in `public/index.html` (dark navy hero, violet/blue/teal gradients, Inter). No separate brand assets (logo files, palette docs) exist in the repo.

## Evidence on Hand

- `README.md` (features, API contract, local run steps), `server.js` (system instructions, schemas, provider/fallback logic), `public/index.html` (full UI, demo scenarios, sample ideas, localStorage schema).
- Absent and not to fabricate: testimonials, case studies, press, pricing, user metrics, or performance benchmarks.

## Product Principles

1. Never invent unstated client facts — confirmed items must come from the request; gaps become questions.
2. Make ambiguity actionable: every unclear/missing item can become a client question or a recorded decision.
3. Explain the score: clarity must be breakdown-able and recalculable as the user edits/resolves.
4. Revisions are first-class: scope changes produce a versioned snapshot plus an impact summary, not a silent overwrite.
5. Exports are the handoff: the brief must be copyable/downloadable as a client message, kickoff handoff, and Markdown.

## Accessibility & Inclusion

Existing signals to preserve: semantic landmarks/labels and ARIA live regions, keyboard shortcut (`Ctrl/Cmd + Enter`), visible focus handling on editable items, and `prefers-reduced-motion: reduce` support for hero/3D animation. No formal WCAG target is on record yet.

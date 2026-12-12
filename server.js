import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const MODEL_CANDIDATES = [PRIMARY_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const OPENROUTER_MODELS = [
  'openai/gpt-4o-mini',
  'openrouter/auto',
];
const MAX_RAW_TEXT_LENGTH = 20000;
const ATTEMPT_TIMEOUT_MS = 25000;
const MAX_RETRIES_PER_MODEL = 2;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const SYSTEM_INSTRUCTION = `You are BriefReady, a principal technical producer and solutions architect who transforms informal, messy, or incomplete client project requests into a comprehensive, realistic, actionable 6-part project brief.

Analyze the user's raw project request thoroughly and return strictly valid JSON matching the schema. Be detailed, specific, and exhaustive—avoid generic filler:
1. domain: A concise, tailored project category (e.g., "Mobile App", "E-Commerce Store", "AI / SaaS App", "UI/UX & Portfolio", "Marketing Website", "Internal Tooling", "API & Backend Platform").
2. clarityPct: An integer from 0 to 100 scoring how clear and actionable the request is across scope, features, timeline, assets, and completion criteria.
3. confirmed: Thorough list of all explicitly stated requirements, platforms, features, integrations, target users, and constraints (never invent or assume unstated facts).
4. unclear: Every ambiguous word, vague phrase, or subjective term formatted strictly as: "\\"<phrase>\\" — <why it needs clarification and what concrete options exist>".
5. missing: 5 to 8+ high-impact missing technical, architecture, authentication, data privacy, integration, timeline, budget, content, testing, or deployment decisions needed before kickoff.
6. quotes: Verbatim sentences or key clauses copied directly from the request.
7. checklist: 6 to 10 concrete, tailored, end-to-end project deliverables (covering discovery, design, core build, integrations, QA/security, and launch) as { "text": string, "done": false }.
8. questions: 6 to 8 specific, polite, high-leverage clarification questions grouped around scope, UX, tech/data, timeline, and budget to send directly to the client.`;

const REVISION_INSTRUCTION = `You are BriefReady, a principal technical producer evaluating a mid-project client follow-up or scope change request against an existing project brief.

Compare the new client update against the existing brief and return strictly valid JSON with:
1. All standard brief fields updated to reflect the revised scope: domain, clarityPct (0-100), confirmed, unclear, missing, quotes, checklist, questions.
2. revisionSummary:
   - addedOrChanged: string[] (newly added or modified requirements)
   - unchanged: string[] (existing scope items that remain intact)
   - scopeCreepFlags: string[] (changes that expand timeline, budget, or architecture beyond original scope)
   - impactNotes: string[] (concise impact notes on delivery, dependencies, or risk)
   - revisedClarityPct: integer (0-100)`;

const BRIEF_PROPERTIES = {
  domain: {
    type: Type.STRING,
    description: 'Tailored project category such as Mobile App, E-Commerce Store, AI / SaaS App, UI/UX & Portfolio.',
  },
  clarityPct: {
    type: Type.INTEGER,
    description: 'Clarity score from 0 to 100 based on scope, features, timeline, assets, and completion criteria.',
  },
  confirmed: {
    type: Type.ARRAY,
    items: { type: Type.STRING },
    description: 'Explicitly stated requirements only—no invented facts.',
  },
  unclear: {
    type: Type.ARRAY,
    items: { type: Type.STRING },
    description: 'Ambiguous words/phrases formatted as "<phrase>" — <why it needs clarification>.',
  },
  missing: {
    type: Type.ARRAY,
    items: { type: Type.STRING },
    description: 'High-impact missing technical, timeline, content, or business decisions.',
  },
  quotes: {
    type: Type.ARRAY,
    items: { type: Type.STRING },
    description: 'Verbatim sentences from the request.',
  },
  checklist: {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING },
        done: { type: Type.BOOLEAN },
      },
      required: ['text', 'done'],
    },
    description: 'Tailored project deliverables.',
  },
  questions: {
    type: Type.ARRAY,
    items: { type: Type.STRING },
    description: 'Specific client clarification questions.',
  },
};

const BRIEF_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: BRIEF_PROPERTIES,
  required: ['domain', 'clarityPct', 'confirmed', 'unclear', 'missing', 'quotes', 'checklist', 'questions'],
};

const REVISION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    ...BRIEF_PROPERTIES,
    revisionSummary: {
      type: Type.OBJECT,
      properties: {
        addedOrChanged: { type: Type.ARRAY, items: { type: Type.STRING } },
        unchanged: { type: Type.ARRAY, items: { type: Type.STRING } },
        scopeCreepFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
        impactNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
        revisedClarityPct: { type: Type.INTEGER },
      },
      required: ['addedOrChanged', 'unchanged', 'scopeCreepFlags', 'impactNotes', 'revisedClarityPct'],
    },
  },
  required: [...BRIEF_RESPONSE_SCHEMA.required, 'revisionSummary'],
};

function isPlaceholderKey(value) {
  return /^(your[_-]|sk-or-v1-xxxx|xxx)/i.test(value) || /placeholder|_here$/i.test(value);
}

function getApiConfig() {
  const pickKey = (raw) => {
    const value = raw?.trim() || '';
    return value && !isPlaceholderKey(value) ? value : '';
  };
  const openRouterEnv = pickKey(process.env.OPENROUTER_API_KEY);
  const geminiEnv = pickKey(process.env.GEMINI_API_KEY);

  if (openRouterEnv) {
    return { provider: 'openrouter', apiKey: openRouterEnv };
  }

  if (geminiEnv) {
    if (geminiEnv.startsWith('sk-or-')) {
      return { provider: 'openrouter', apiKey: geminiEnv };
    }
    return { provider: 'gemini', apiKey: geminiEnv };
  }

  return { provider: null, apiKey: '' };
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 60)
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, 2000) : ''))
    .filter(Boolean);
}

function clampPct(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeBrief(raw) {
  const clarity = clampPct(raw?.clarityPct, 0);

  const checklist = Array.isArray(raw?.checklist)
    ? raw.checklist
        .slice(0, 60)
        .map((item) => {
          if (typeof item === 'string') {
            return { text: item.trim().slice(0, 2000), done: false };
          }
          return {
            text: typeof item?.text === 'string' ? item.text.trim().slice(0, 2000) : '',
            done: Boolean(item?.done),
          };
        })
        .filter((item) => item.text.length > 0)
    : [];

  return {
    domain: typeof raw?.domain === 'string' && raw.domain.trim() ? raw.domain.trim() : 'General Project',
    clarityPct: clarity,
    confirmed: normalizeStringArray(raw?.confirmed),
    unclear: normalizeStringArray(raw?.unclear),
    missing: normalizeStringArray(raw?.missing),
    quotes: normalizeStringArray(raw?.quotes),
    checklist,
    questions: normalizeStringArray(raw?.questions),
  };
}

function normalizeRevisionSummary(raw, fallbackClarity) {
  const src = raw?.revisionSummary || {};
  return {
    addedOrChanged: normalizeStringArray(src.addedOrChanged),
    unchanged: normalizeStringArray(src.unchanged),
    scopeCreepFlags: normalizeStringArray(src.scopeCreepFlags),
    impactNotes: normalizeStringArray(src.impactNotes),
    revisedClarityPct: clampPct(src.revisedClarityPct, fallbackClarity),
  };
}

function extractJsonObject(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) {
    throw new Error('Model returned an empty response.');
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Model returned malformed JSON.');
  }
}

function isTransientError(err) {
  const status = Number(err?.status || err?.code || 0);
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  if (err?.name === 'AbortError') return true;
  const msg = String(err?.message || '');
  return /timeout|timed out|high demand|UNAVAILABLE|rate limit|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
}

function isAuthError(err) {
  const status = Number(err?.status || 0);
  const msg = String(err?.message || '');
  return status === 401 || status === 403 || /API key not valid|UNAUTHENTICATED|ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(msg);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout(promiseFactory, timeoutMs) {
  const controller = new AbortController();
  let timer = null;
  try {
    return await Promise.race([
      promiseFactory(controller.signal),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          const err = new Error(`Request timed out after ${timeoutMs}ms`);
          err.name = 'AbortError';
          err.status = 504;
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function buildUserPrompt({ rawText, mode, existingBrief, followUpText, projectMeta }) {
  const parts = [];

  if (projectMeta && typeof projectMeta === 'object') {
    const metaLines = [];
    const metaValue = (v) => String(v ?? '').trim().slice(0, 300);
    if (projectMeta.title) metaLines.push(`Project Title: ${metaValue(projectMeta.title)}`);
    if (projectMeta.domainHint) metaLines.push(`Domain Hint: ${metaValue(projectMeta.domainHint)}`);
    if (projectMeta.timelineHint) metaLines.push(`Timeline Hint: ${metaValue(projectMeta.timelineHint)}`);
    if (projectMeta.budgetHint) metaLines.push(`Budget Hint: ${metaValue(projectMeta.budgetHint)}`);
    if (projectMeta.audience) metaLines.push(`Target Audience: ${metaValue(projectMeta.audience)}`);
    if (metaLines.length > 0) {
      parts.push(`Project Context:\n${metaLines.join('\n')}`);
    }
  }

  if (mode === 'revision') {
    if (existingBrief && typeof existingBrief === 'object') {
      parts.push(`Existing Brief JSON:\n${JSON.stringify(normalizeBrief(existingBrief))}`);
    }
    if (rawText) {
      parts.push(`Original / Base Request:\n${rawText}`);
    }
    if (followUpText) {
      parts.push(`New Client Follow-Up / Scope Change:\n${followUpText}`);
    }
  } else {
    parts.push(rawText);
  }

  return parts.join('\n\n');
}

async function generateBriefWithGemini(ai, model, prompt, isRevision) {
  const systemInstruction = isRevision ? REVISION_INSTRUCTION : SYSTEM_INSTRUCTION;
  const responseSchema = isRevision ? REVISION_RESPONSE_SCHEMA : BRIEF_RESPONSE_SCHEMA;

  const response = await withTimeout(
    (signal) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          abortSignal: signal,
        },
      }),
    ATTEMPT_TIMEOUT_MS
  );

  const text = response?.text;
  if (!text) {
    throw new Error(`Empty response returned by ${model}.`);
  }

  const parsed = extractJsonObject(text);
  const brief = normalizeBrief(parsed);
  return {
    brief,
    revisionSummary: isRevision ? normalizeRevisionSummary(parsed, brief.clarityPct) : undefined,
  };
}

async function generateBriefWithOpenRouter(apiKey, model, prompt, isRevision) {
  const baseInstr = isRevision ? REVISION_INSTRUCTION : SYSTEM_INSTRUCTION;
  const revisionBlock = isRevision
    ? `,
  "revisionSummary": {
    "addedOrChanged": string[],
    "unchanged": string[],
    "scopeCreepFlags": string[],
    "impactNotes": string[],
    "revisedClarityPct": integer (0-100)
  }`
    : '';

  const schemaPrompt = `${baseInstr}

Return ONLY a single valid JSON object with these exact keys:
{
  "domain": string,
  "clarityPct": integer (0-100),
  "confirmed": string[],
  "unclear": string[],
  "missing": string[],
  "quotes": string[],
  "checklist": [{ "text": string, "done": false }],
  "questions": string[]${revisionBlock}
}`;

  const data = await withTimeout(async (signal) => {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'http://localhost:3000',
        'X-Title': 'BriefReady',
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: schemaPrompt },
          { role: 'user', content: prompt },
        ],
      }),
    });

    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(json?.error?.message || `OpenRouter error (${response.status})`);
      err.status = response.status;
      throw err;
    }
    return json;
  }, ATTEMPT_TIMEOUT_MS);

  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`Empty response returned by ${model}.`);
  }

  const parsed = extractJsonObject(content);
  const brief = normalizeBrief(parsed);
  return {
    brief,
    revisionSummary: isRevision ? normalizeRevisionSummary(parsed, brief.clarityPct) : undefined,
  };
}

app.get('/api/health', (_req, res) => {
  const { provider, apiKey } = getApiConfig();
  res.json({
    ok: true,
    hasServerApiKey: Boolean(apiKey),
    provider: provider || 'unconfigured',
    model: provider === 'openrouter' ? OPENROUTER_MODELS[0] : PRIMARY_MODEL,
  });
});

app.post('/api/analyze', async (req, res) => {
  const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText.trim() : '';
  const followUpText = typeof req.body?.followUpText === 'string' ? req.body.followUpText.trim() : '';
  const mode = req.body?.mode === 'revision' ? 'revision' : 'standard';
  const existingBrief = req.body?.existingBrief || null;
  const projectMeta = req.body?.projectMeta || null;

  if (!rawText && !followUpText) {
    return res.status(400).json({
      error: 'Request body must include a non-empty "rawText" (or "followUpText" for revisions) string.',
    });
  }

  if (rawText.length > MAX_RAW_TEXT_LENGTH) {
    return res.status(400).json({
      error: `"rawText" exceeds the maximum length of ${MAX_RAW_TEXT_LENGTH} characters.`,
    });
  }

  if (followUpText.length > MAX_RAW_TEXT_LENGTH) {
    return res.status(400).json({
      error: `"followUpText" exceeds the maximum length of ${MAX_RAW_TEXT_LENGTH} characters.`,
    });
  }

  const { provider, apiKey } = getApiConfig();
  if (!apiKey) {
    return res.status(500).json({
      error: 'Server API key is not configured.',
    });
  }

  const prompt = buildUserPrompt({ rawText, mode, existingBrief, followUpText, projectMeta });
  const isRevision = mode === 'revision';
  const models = provider === 'openrouter' ? OPENROUTER_MODELS : MODEL_CANDIDATES;
  const ai = provider === 'gemini' ? new GoogleGenAI({ apiKey }) : null;

  const attempts = [];
  let lastError = null;

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    for (let retry = 0; retry < MAX_RETRIES_PER_MODEL; retry++) {
      try {
        const result =
          provider === 'openrouter'
            ? await generateBriefWithOpenRouter(apiKey, model, prompt, isRevision)
            : await generateBriefWithGemini(ai, model, prompt, isRevision);

        attempts.push({ model, attempt: retry + 1, ok: true });
        return res.json({
          brief: result.brief,
          modelUsed: model,
          provider,
          fallbackUsed: mIdx > 0,
          attempts,
          ...(result.revisionSummary ? { revisionSummary: result.revisionSummary } : {}),
        });
      } catch (err) {
        lastError = err;
        attempts.push({ model, attempt: retry + 1, ok: false, status: Number(err?.status || 0) || 502 });

        if (isAuthError(err)) {
          return res.status(401).json({
            error:
              provider === 'openrouter'
                ? 'Invalid OpenRouter API key. Update GEMINI_API_KEY (or OPENROUTER_API_KEY) in .env and restart the server.'
                : 'Invalid GEMINI_API_KEY. Update GEMINI_API_KEY in .env with an active key and restart the server.',
          });
        }

        if (isTransientError(err) && retry + 1 < MAX_RETRIES_PER_MODEL) {
          const jitter = Math.floor(Math.random() * 250);
          await sleep(450 * (retry + 1) + jitter);
          continue;
        }
        break;
      }
    }
  }

  console.error('All AI models failed:', lastError?.message || lastError);
  const busy = isTransientError(lastError);
  return res.status(busy ? 503 : 502).json({
    error: busy
      ? 'AI models are temporarily busy or timed out. Please try again in a moment.'
      : 'Failed to analyze project request.',
    attempts,
  });
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// JSON error responses for malformed bodies etc. (no HTML/stack leaks to API clients)
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, next) => {
  const isJsonParseError = err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err);
  const status = isJsonParseError ? 400 : Number(err?.status) || 500;
  if (status >= 500) console.error('Unhandled server error:', err);
  res.status(status).json({
    error: isJsonParseError ? 'Invalid JSON in request body.' : status >= 500 ? 'Internal server error.' : 'Request failed.',
  });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`BriefReady server listening on http://localhost:${PORT}`);
  });
}

export default app;

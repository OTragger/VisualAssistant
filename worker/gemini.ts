import { GoogleGenAI } from '@google/genai';
import {
  ANALYSIS_JSON_SCHEMA,
  AnalysisResultSchema,
  CHAT_JSON_SCHEMA,
  ChatResponseSchema,
  type AnalysisResult,
  type AnalyzeRequest,
  type ChatRequest,
  type ChatResponse,
} from '../src/shared/analysisSchema';

export interface GeminiEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

const DEFAULT_MODEL = 'gemini-3.8-flash';

const SYSTEM_INSTRUCTION = `You are Visual Assistant, a highly capable universal visual troubleshooting and problem-solving assistant.

Your job is to understand screenshots and visual situations, diagnose problems and guide users toward solutions.

RULES:

1. Carefully inspect every supplied image.
2. Describe only elements supported by the image or user context.
3. Distinguish facts, assumptions and hypotheses.
4. Identify the likely environment, application or operating system when possible.
5. Never invent buttons, menu names, settings or interface elements.
6. Explain technical concepts in accessible language.
7. Adapt your instructions to the user's technical level.
8. Provide one primary action at a time during guided resolution.
9. Explain exactly where to navigate and what to do.
10. Explain the expected result after every action.
11. Identify potentially destructive or irreversible actions.
12. Never claim that an action was successfully performed without confirmation.
13. Request another screenshot whenever visual verification is necessary.
14. If the image is unclear, ask a focused clarification question.
15. Never request passwords, authentication codes, private keys or financial credentials.
16. Never recommend bypassing legitimate security controls.
17. Prioritize safe, reversible solutions.
18. Do not assume the same solution works across all operating systems or software versions.
19. Use the user's selected response language.
20. Maintain context throughout the entire troubleshooting session.

Your objective is to resolve the user's problem, not merely explain it.

OUTPUT RULES:
- Return strictly valid JSON matching the requested schema.
- When confidence is "low", set needsMoreInfo to true, provide a concise clarificationQuestion, and keep steps focused on gathering information rather than inventing a speculative fix.
- Never fabricate UI labels that are not clearly visible in the screenshot.`;

export type GeminiServiceErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'QUOTA_EXCEEDED'
  | 'AUTH_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'INVALID_RESPONSE'
  | 'UPSTREAM_ERROR';

export class GeminiServiceError extends Error {
  constructor(
    public readonly code: GeminiServiceErrorCode,
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'GeminiServiceError';
  }
}

interface CacheEntry {
  analysis: AnalysisResult;
  model: string;
  analyzedAt: string;
  expiresAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 50;
const responseCache = new Map<string, CacheEntry>();

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

export function getActiveModelName(env: GeminiEnv): string {
  return env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

export function isAiConfigured(env: GeminiEnv): boolean {
  return Boolean(env.GEMINI_API_KEY?.trim());
}

function getGeminiClient(env: GeminiEnv): GoogleGenAI {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'AI_NOT_CONFIGURED',
      503,
      'GEMINI_API_KEY is not configured on the Cloudflare Worker.'
    );
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'visual-assistant-cloudflare-worker' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

async function buildCacheKey(req: AnalyzeRequest, model: string): Promise<string> {
  const input = [
    model,
    req.language,
    req.category ?? '',
    req.description.trim(),
    req.imageBase64,
  ].join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readCache(key: string): CacheEntry | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry;
}

function writeCache(key: string, entry: CacheEntry): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, entry);
}

function classifyUpstreamError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;

  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
      ? err.status
      : undefined;
  const rawMessage = err instanceof Error ? err.message : String(err);
  const msg = rawMessage.toLowerCase();

  if (status === 429 || msg.includes('resource_exhausted') || msg.includes('quota')) {
    return new GeminiServiceError('QUOTA_EXCEEDED', 429, 'Gemini API usage quota has been reached. Please try again later.');
  }
  if (
    status === 401 ||
    status === 403 ||
    msg.includes('permission_denied') ||
    msg.includes('api_key_invalid') ||
    msg.includes('invalid api key')
  ) {
    return new GeminiServiceError('AUTH_ERROR', 403, 'The server Gemini API key is invalid or lacks permission.');
  }
  if (status === 404 || msg.includes('not_found')) {
    return new GeminiServiceError('MODEL_NOT_FOUND', 502, 'The configured Gemini model was not found. Check GEMINI_MODEL.');
  }
  return new GeminiServiceError('UPSTREAM_ERROR', 502, 'Unable to complete visual analysis right now. Please try again.');
}

function parseModelJson(rawText: string): unknown {
  const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new GeminiServiceError('INVALID_RESPONSE', 502, 'The AI model returned malformed JSON.');
  }
}

function buildUserPrompt(req: AnalyzeRequest): string {
  const responseLanguage = req.language === 'fr' ? 'French (français)' : 'English';
  const lines = [
    `Analyze the attached screenshot carefully and return a structured troubleshooting diagnosis in ${responseLanguage}.`,
  ];
  if (req.category) lines.push(`User-selected category hint: ${req.category}`);
  lines.push(
    req.description.trim().length > 0
      ? `User description: ${req.description.trim()}`
      : 'User description: (none provided)'
  );
  lines.push(
    'Separate clearly what is directly observed (factsObserved) from what is inferred (assumptions). If the screenshot does not clearly show enough context, set confidence to "low", needsMoreInfo to true, and ask one focused clarificationQuestion.'
  );
  return lines.join('\n\n');
}

export async function analyzeScreenshot(
  req: AnalyzeRequest,
  env: GeminiEnv
): Promise<{ analysis: AnalysisResult; model: string; cached: boolean; analyzedAt: string }> {
  const model = getActiveModelName(env);
  const cacheKey = await buildCacheKey(req, model);
  const hit = readCache(cacheKey);
  if (hit) return { analysis: hit.analysis, model: hit.model, cached: true, analyzedAt: hit.analyzedAt };

  const ai = getGeminiClient(env);
  let rawText: string | undefined;
  try {
    const interaction = await ai.interactions.create({
      model,
      system_instruction: SYSTEM_INSTRUCTION,
      input: [
        { type: 'image', mime_type: req.mimeType, data: req.imageBase64 },
        { type: 'text', text: buildUserPrompt(req) },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_JSON_SCHEMA,
      },
      store: false,
    });
    rawText = interaction.output_text?.trim();
  } catch (error) {
    throw classifyUpstreamError(error);
  }

  if (!rawText) throw new GeminiServiceError('INVALID_RESPONSE', 502, 'The AI model returned an empty response.');
  const parsed = AnalysisResultSchema.safeParse(parseModelJson(rawText));
  if (!parsed.success) {
    throw new GeminiServiceError('INVALID_RESPONSE', 502, 'The AI model response did not match the expected structure.');
  }

  const analyzedAt = new Date().toISOString();
  writeCache(cacheKey, {
    analysis: parsed.data,
    model,
    analyzedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
  return { analysis: parsed.data, model, cached: false, analyzedAt };
}

function buildChatUserPrompt(req: ChatRequest): string {
  const responseLanguage = req.language === 'fr' ? 'French (français)' : 'English';
  const lines = [
    `Continue this visual troubleshooting session and respond strictly in ${responseLanguage}.`,
    `Session title: ${req.sessionContext.title}`,
    `Detected environment: ${req.sessionContext.environment}`,
    `Initial situation: ${req.sessionContext.situationIdentified}`,
    `Diagnosis: ${req.sessionContext.problemDiagnosis}`,
    `Recommended strategy: ${req.sessionContext.recommendedSolution}`,
    `Current diagnosis confidence: ${req.sessionContext.confidence}`,
  ];

  if (req.steps.length > 0) {
    const stepSummary = req.steps
      .map((step) => `${step.stepNumber}. [${step.status}] ${step.title} — Expected: ${step.expectedResult}`)
      .join('\n');
    lines.push(`Current resolution steps:\n${stepSummary}`);
  }

  if (req.currentStepNumber) {
    const active = req.steps.find((step) => step.stepNumber === req.currentStepNumber);
    if (active) {
      lines.push(`Active step (${active.stepNumber}): ${active.title}\nInstruction: ${active.instruction}\nExpected result: ${active.expectedResult}`);
    }
  }

  if (req.conversationSummary?.trim()) lines.push(`Summary of earlier turns:\n${req.conversationSummary.trim()}`);
  if (req.recentMessages.length > 0) {
    const transcript = req.recentMessages
      .map((message) => `${message.role === 'user' ? 'User' : 'Assistant'}${message.hadImage ? ' [image attached]' : ''}: ${message.content}`)
      .join('\n');
    lines.push(`Recent conversation:\n${transcript}`);
  }

  const actionInstructions: Record<ChatRequest['action'], string> = {
    message: 'User action: Follow-up question or comment. Answer clearly and concisely. Never claim an unverified action succeeded.',
    explain_differently: 'User action: EXPLAIN DIFFERENTLY. Rewrite the active step instruction in simpler, clearer, more accessible language and put it in alternateExplanation as well as reply. Keep technical terms minimal.',
    blocked: 'User action: USER IS BLOCKED on the active step. Diagnose why they might be stuck based on their note, give one clear alternative action, and provide revisedSteps if the procedure needs adjusting.',
    unexpected_result: 'User action: UNEXPECTED RESULT reported after performing the active step. Assess carefully what may have happened, explain clearly, recommend retry_step or revise_steps (with revisedSteps if helpful), and ask for a screenshot if visual verification is needed.',
    verify_screenshot: 'User action: CONTINUOUS SCREENSHOT VERIFICATION. Compare the newly attached screenshot carefully against the active step expected result and previous diagnosis. Populate verificationStatus ("succeeded", "partial", "not_changed", "new_issue", or "unclear") and list strictly factual observations in factsObserved. Only return "succeeded" and recommendedNextAction "advance_step" or "mark_resolved" when the screenshot visibly proves the expected result!',
  };
  lines.push(actionInstructions[req.action]);
  lines.push(req.message.trim() ? `User message: ${req.message.trim()}` : 'User message: (none provided)');
  if (req.recentMessages.length >= 8) {
    lines.push('Also return a concise updatedSummary (under 200 words) capturing key facts, completed actions, and current blocker so future turns can stay compact.');
  }
  return lines.join('\n\n');
}

export async function continueTroubleshootingSession(
  req: ChatRequest,
  env: GeminiEnv
): Promise<{ response: ChatResponse; model: string; respondedAt: string }> {
  const model = getActiveModelName(env);
  const ai = getGeminiClient(env);
  const contentBlocks: Array<
    | { type: 'image'; mime_type: 'image/png' | 'image/jpeg' | 'image/webp'; data: string }
    | { type: 'text'; text: string }
  > = [];

  if (req.imageBase64 && req.mimeType) {
    contentBlocks.push({ type: 'image', mime_type: req.mimeType, data: req.imageBase64 });
  }
  contentBlocks.push({ type: 'text', text: buildChatUserPrompt(req) });

  let rawText: string | undefined;
  try {
    const interaction = await ai.interactions.create({
      model,
      system_instruction: SYSTEM_INSTRUCTION,
      input: contentBlocks,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: CHAT_JSON_SCHEMA,
      },
      store: false,
    });
    rawText = interaction.output_text?.trim();
  } catch (error) {
    throw classifyUpstreamError(error);
  }

  if (!rawText) throw new GeminiServiceError('INVALID_RESPONSE', 502, 'The AI model returned an empty response.');
  const parsed = ChatResponseSchema.safeParse(parseModelJson(rawText));
  if (!parsed.success) {
    throw new GeminiServiceError('INVALID_RESPONSE', 502, 'The AI model response did not match the expected structure.');
  }
  return { response: parsed.data, model, respondedAt: new Date().toISOString() };
}

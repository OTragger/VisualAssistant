import { z } from 'zod';
import {
  AnalysisResultSchema,
  ChatResponseSchema,
  type AnalysisResult,
  type ChatAction,
  type ChatResponse,
} from '../shared/analysisSchema';
import type { AnalysisMeta, Language, ProblemCategory, SessionRecord, TrackedStep } from '../types';
import { auth } from './firebase';

export type ApiErrorCode =
  | 'AUTH_REQUIRED'
  | 'AUTH_CONFIG_ERROR'
  | 'EMAIL_NOT_VERIFIED'
  | 'INVALID_TOKEN'
  | 'AI_NOT_CONFIGURED'
  | 'QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'AUTH_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'INVALID_IMAGE'
  | 'IMAGE_TOO_LARGE'
  | 'INVALID_REQUEST'
  | 'INVALID_RESPONSE'
  | 'NETWORK_ERROR'
  | 'UPSTREAM_ERROR';

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new ApiError('AUTH_REQUIRED', 401, 'Please sign in to run AI analysis.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export class ApiError extends Error {
  code: ApiErrorCode;
  status: number;
  retryAfterSeconds?: number;

  constructor(code: ApiErrorCode, status: number, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const AnalyzeSuccessSchema = z.object({
  ok: z.literal(true),
  analysis: AnalysisResultSchema,
  meta: z.object({
    model: z.string(),
    cached: z.boolean(),
    analyzedAt: z.string(),
  }),
});

const AnalyzeFailureSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    retryAfterSeconds: z.number().optional(),
  }),
});

function extractBase64(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

export async function checkApiHealth(): Promise<{ ok: boolean; aiConfigured: boolean; model?: string }> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { ok: false, aiConfigured: false };
    const data = (await res.json()) as { ok?: boolean; aiConfigured?: boolean; model?: string };
    return {
      ok: Boolean(data.ok),
      aiConfigured: Boolean(data.aiConfigured),
      model: data.model,
    };
  } catch {
    return { ok: false, aiConfigured: false };
  }
}

export async function analyzeScreenshotApi(params: {
  dataUrl: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  description: string;
  category: ProblemCategory;
  language: Language;
}): Promise<{ analysis: AnalysisResult; meta: AnalysisMeta }> {
  let response: Response;
  try {
    const headers = await buildAuthHeaders();
    response = await fetch('/api/analyze', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        imageBase64: extractBase64(params.dataUrl),
        mimeType: params.mimeType,
        description: params.description,
        category: params.category,
        language: params.language,
      }),
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError('NETWORK_ERROR', 0, 'Network error while reaching the analysis server.');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError('INVALID_RESPONSE', response.status, 'Invalid response from server.');
  }

  if (!response.ok) {
    const fail = AnalyzeFailureSchema.safeParse(body);
    if (fail.success) {
      const code = fail.data.error.code as ApiErrorCode;
      throw new ApiError(
        code,
        response.status,
        fail.data.error.message,
        fail.data.error.retryAfterSeconds
      );
    }
    throw new ApiError('UPSTREAM_ERROR', response.status, 'Analysis request failed.');
  }

  const parsed = AnalyzeSuccessSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      'INVALID_RESPONSE',
      502,
      'Server returned an analysis response that failed validation.'
    );
  }

  return {
    analysis: parsed.data.analysis,
    meta: parsed.data.meta,
  };
}

const ChatSuccessSchema = z.object({
  ok: z.literal(true),
  result: ChatResponseSchema,
  meta: z.object({
    model: z.string(),
    respondedAt: z.string(),
  }),
});

export async function sendSessionChatApi(params: {
  action: ChatAction;
  message: string;
  language: Language;
  session: SessionRecord;
  steps: TrackedStep[];
  currentStepNumber?: number;
  image?: {
    dataUrl: string;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  };
}): Promise<{ result: ChatResponse; meta: { model: string; respondedAt: string } }> {
  const analysis = params.session.analysis;
  if (!analysis) {
    throw new ApiError('INVALID_REQUEST', 400, 'Session has no analysis context yet.');
  }

  // Rolling context window: keep only the most recent 10 messages + summary
  const recentMessages = (params.session.messages ?? [])
    .slice(-10)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 2000),
      hadImage: Boolean(m.hadImage),
    }));

  const payload = {
    action: params.action,
    message: params.message,
    language: params.language,
    ...(params.image
      ? {
          imageBase64: extractBase64(params.image.dataUrl),
          mimeType: params.image.mimeType,
        }
      : {}),
    sessionContext: {
      title: params.session.title.slice(0, 200),
      environment: analysis.environment.slice(0, 200),
      situationIdentified: analysis.situationIdentified.slice(0, 800),
      problemDiagnosis: analysis.problemDiagnosis.slice(0, 1200),
      recommendedSolution: analysis.recommendedSolution.slice(0, 1000),
      confidence: analysis.confidence,
    },
    steps: params.steps.slice(0, 12).map((s) => ({
      stepNumber: s.stepNumber,
      title: s.title.slice(0, 160),
      instruction: s.instruction.slice(0, 1200),
      expectedResult: s.expectedResult.slice(0, 600),
      status: s.status,
    })),
    ...(params.currentStepNumber ? { currentStepNumber: params.currentStepNumber } : {}),
    ...(params.session.conversationSummary
      ? { conversationSummary: params.session.conversationSummary.slice(0, 1500) }
      : {}),
    recentMessages,
  };

  let response: Response;
  try {
    const headers = await buildAuthHeaders();
    response = await fetch('/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError('NETWORK_ERROR', 0, 'Network error while reaching the server.');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError('INVALID_RESPONSE', response.status, 'Invalid response from server.');
  }

  if (!response.ok) {
    const fail = AnalyzeFailureSchema.safeParse(body);
    if (fail.success) {
      const code = fail.data.error.code as ApiErrorCode;
      throw new ApiError(
        code,
        response.status,
        fail.data.error.message,
        fail.data.error.retryAfterSeconds
      );
    }
    throw new ApiError('UPSTREAM_ERROR', response.status, 'Request failed.');
  }

  const parsed = ChatSuccessSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      'INVALID_RESPONSE',
      502,
      'Server returned a conversation response that failed validation.'
    );
  }

  return {
    result: parsed.data.result,
    meta: parsed.data.meta,
  };
}

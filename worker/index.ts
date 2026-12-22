import { AnalyzeRequestSchema, ChatRequestSchema } from '../src/shared/analysisSchema';
import { AuthServiceError, requireVerifiedUser } from './auth';
import {
  analyzeScreenshot,
  continueTroubleshootingSession,
  GeminiServiceError,
  getActiveModelName,
  isAiConfigured,
} from './gemini';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  FIREBASE_PROJECT_ID: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 15;

// This in-memory limiter is best-effort per Worker isolate. Use a Durable Object
// if a globally consistent quota is required at higher traffic.
const rateBuckets = new Map<string, number[]>();

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      ...extraHeaders,
    },
  });
}

async function readJson(request: Request): Promise<unknown> {
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    throw Object.assign(new Error('Request payload exceeds the allowed size limit.'), { status: 413 });
  }
  if (!request.body) throw Object.assign(new Error('Request body is required.'), { status: 400 });

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw Object.assign(new Error('Request payload exceeds the allowed size limit.'), { status: 413 });
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw Object.assign(new Error('Malformed JSON payload.'), { status: 400 });
  }
}

function decodeImage(base64: string, mimeType: 'image/png' | 'image/jpeg' | 'image/webp'): Uint8Array {
  const normalized = base64.replace(/^data:image\/[a-z+]+;base64,/i, '').replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw Object.assign(new Error('Image encoding is invalid.'), { code: 'INVALID_IMAGE', status: 400 });
  }

  let binary: string;
  try {
    binary = atob(normalized);
  } catch {
    throw Object.assign(new Error('Image encoding is invalid.'), { code: 'INVALID_IMAGE', status: 400 });
  }

  if (binary.length === 0 || binary.length > MAX_IMAGE_BYTES) {
    throw Object.assign(new Error('Image exceeds the 5 MB maximum allowed size.'), { code: 'IMAGE_TOO_LARGE', status: 413 });
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  const validPng =
    mimeType === 'image/png' &&
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const validJpeg =
    mimeType === 'image/jpeg' &&
    bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const validWebp =
    mimeType === 'image/webp' &&
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';

  if (!validPng && !validJpeg && !validWebp) {
    throw Object.assign(new Error('Image content does not match the declared PNG, JPEG, or WebP format.'), { code: 'INVALID_IMAGE', status: 400 });
  }
  return bytes;
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateBuckets.get(key) ?? []).filter((timestamp) => timestamp > windowStart);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSeconds = Math.max(1, Math.ceil((recent[0] + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateBuckets.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 1000) {
    for (const [bucketKey, stamps] of rateBuckets.entries()) {
      const alive = stamps.filter((timestamp) => timestamp > windowStart);
      if (alive.length === 0) rateBuckets.delete(bucketKey);
      else rateBuckets.set(bucketKey, alive);
    }
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function errorResponse(error: unknown): Response {
  if (error instanceof AuthServiceError) {
    return json({ ok: false, error: { code: error.code, message: error.message } }, error.status);
  }
  if (error instanceof GeminiServiceError) {
    return json({ ok: false, error: { code: error.code, message: error.message } }, error.status);
  }

  const err = error as { status?: number; code?: string; message?: string };
  const status = err.status === 413 ? 413 : err.status === 400 ? 400 : 500;
  const code = err.code ?? (status === 413 ? 'IMAGE_TOO_LARGE' : status === 400 ? 'INVALID_REQUEST' : 'INTERNAL_ERROR');
  // Do not expose unexpected runtime/provider details to the client.
  const message =
    status >= 500
      ? 'An unexpected error occurred while processing the request.'
      : err.message ?? 'Invalid request.';
  return json({ ok: false, error: { code, message } }, status);
}

async function handleAnalyze(request: Request, env: Env): Promise<Response> {
  const user = await requireVerifiedUser(request.headers.get('authorization'), env.FIREBASE_PROJECT_ID);
  const rate = checkRateLimit(`analyze:${user.uid}`);
  if (!rate.allowed) {
    return json(
      { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many analysis requests. Please wait before trying again.', retryAfterSeconds: rate.retryAfterSeconds } },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    );
  }

  const parsed = AnalyzeRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) return json({ ok: false, error: { code: 'INVALID_REQUEST', message: 'Invalid analysis request payload.' } }, 400);

  const imageBytes = decodeImage(parsed.data.imageBase64, parsed.data.mimeType);
  const safeBase64 = btoa(Array.from(imageBytes, (byte) => String.fromCharCode(byte)).join(''));
  const result = await analyzeScreenshot({ ...parsed.data, imageBase64: safeBase64 }, env);

  return json({
    ok: true,
    analysis: result.analysis,
    meta: { model: result.model, cached: result.cached, analyzedAt: result.analyzedAt },
  });
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  const user = await requireVerifiedUser(request.headers.get('authorization'), env.FIREBASE_PROJECT_ID);
  const rate = checkRateLimit(`chat:${user.uid}`);
  if (!rate.allowed) {
    return json(
      { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait before trying again.', retryAfterSeconds: rate.retryAfterSeconds } },
      429,
      { 'Retry-After': String(rate.retryAfterSeconds) }
    );
  }

  const parsed = ChatRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) return json({ ok: false, error: { code: 'INVALID_REQUEST', message: 'Invalid conversation request payload.' } }, 400);

  let imageBase64: string | undefined;
  let mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | undefined;
  if (parsed.data.imageBase64 || parsed.data.mimeType) {
    if (!parsed.data.imageBase64 || !parsed.data.mimeType) {
      return json({ ok: false, error: { code: 'INVALID_IMAGE', message: 'Both image payload and MIME type are required when attaching a screenshot.' } }, 400);
    }
    const imageBytes = decodeImage(parsed.data.imageBase64, parsed.data.mimeType);
    imageBase64 = btoa(Array.from(imageBytes, (byte) => String.fromCharCode(byte)).join(''));
    mimeType = parsed.data.mimeType;
  }

  const result = await continueTroubleshootingSession(
    { ...parsed.data, imageBase64, mimeType },
    env
  );
  return json({
    ok: true,
    result: result.response,
    meta: { model: result.model, respondedAt: result.respondedAt },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/health' && request.method === 'GET') {
      return json({
        ok: true,
        aiConfigured: isAiConfigured(env),
        model: getActiveModelName(env),
      });
    }

    if (url.pathname === '/api/analyze' && request.method === 'POST') {
      try {
        return await handleAnalyze(request, env);
      } catch (error) {
        console.error('[api/analyze]', error instanceof Error ? error.message : 'Unknown error');
        return errorResponse(error);
      }
    }

    if (url.pathname === '/api/chat' && request.method === 'POST') {
      try {
        return await handleChat(request, env);
      } catch (error) {
        console.error('[api/chat]', error instanceof Error ? error.message : 'Unknown error');
        return errorResponse(error);
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return json({ ok: false, error: { code: 'NOT_FOUND', message: 'API endpoint not found.' } }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};

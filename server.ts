import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { requireVerifiedAuth } from './server/auth';
import {
  analyzeScreenshot,
  continueTroubleshootingSession,
  GeminiServiceError,
  getActiveModelName,
  isAiConfigured,
} from './server/gemini';
import { AnalyzeRequestSchema, ChatRequestSchema } from './src/shared/analysisSchema';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB raw decoded bytes

// Simple per-client sliding window rate limiter for AI endpoints
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const RATE_LIMIT_MAX_REQUESTS = 15;
const rateBuckets = new Map<string, number[]>();

function getClientKey(req: Request): string {
  if (req.user?.uid) {
    return `uid:${req.user.uid}`;
  }
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateBuckets.get(key) ?? []).filter((ts) => ts > windowStart);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateBuckets.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  rateBuckets.set(key, recent);

  // Periodic cleanup to avoid unbounded memory growth
  if (rateBuckets.size > 1000) {
    for (const [k, stamps] of rateBuckets.entries()) {
      const alive = stamps.filter((ts) => ts > windowStart);
      if (alive.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, alive);
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

function matchesImageMagicBytes(
  buffer: Buffer,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
): boolean {
  if (buffer.length < 12) return false;

  if (mimeType === 'image/png') {
    // 89 50 4E 47 0D 0A 1A 0A
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimeType === 'image/jpeg') {
    // FF D8 FF
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/webp') {
    // "RIFF"...."WEBP"
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Basic iframe-compatible security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  // Health & configuration status (never exposes secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: isAiConfigured(),
      model: getActiveModelName(),
    });
  });

  // Multimodal visual analysis endpoint (requires verified Firebase user)
  app.post('/api/analyze', requireVerifiedAuth, async (req: Request, res: Response) => {
    const startTime = Date.now();
    const rate = checkRateLimit(getClientKey(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many analysis requests. Please wait before trying again.',
          retryAfterSeconds: rate.retryAfterSeconds,
        },
      });
      return;
    }

    const parsed = AnalyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'Invalid analysis request payload.',
        },
      });
      return;
    }

    // Strip optional data URL prefix safely if a caller sent one
    const rawBase64 = parsed.data.imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, '');
    if (!/^[A-Za-z0-9+/=\s]+$/.test(rawBase64)) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_IMAGE',
          message: 'Image encoding is invalid.',
        },
      });
      return;
    }

    const imageBuffer = Buffer.from(rawBase64, 'base64');
    if (imageBuffer.length === 0 || imageBuffer.length > MAX_IMAGE_BYTES) {
      res.status(413).json({
        ok: false,
        error: {
          code: 'IMAGE_TOO_LARGE',
          message: 'Image exceeds the 5 MB maximum allowed size.',
        },
      });
      return;
    }

    if (!matchesImageMagicBytes(imageBuffer, parsed.data.mimeType)) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_IMAGE',
          message: 'Image content does not match the declared PNG, JPEG, or WebP format.',
        },
      });
      return;
    }

    try {
      const result = await analyzeScreenshot({
        ...parsed.data,
        imageBase64: imageBuffer.toString('base64'),
      });

      const elapsedMs = Date.now() - startTime;
      // Log strictly non-sensitive operational metadata
      console.log(
        `[api/analyze] status=200 model=${result.model} cached=${result.cached} bytes=${imageBuffer.length} lang=${parsed.data.language} durationMs=${elapsedMs}`
      );

      res.json({
        ok: true,
        analysis: result.analysis,
        meta: {
          model: result.model,
          cached: result.cached,
          analyzedAt: result.analyzedAt,
        },
      });
    } catch (err) {
      const elapsedMs = Date.now() - startTime;
      if (err instanceof GeminiServiceError) {
        console.warn(
          `[api/analyze] status=${err.status} code=${err.code} durationMs=${elapsedMs}`
        );
        res.status(err.status).json({
          ok: false,
          error: {
            code: err.code,
            message: err.message,
          },
        });
        return;
      }

      console.error(`[api/analyze] status=500 code=INTERNAL_ERROR durationMs=${elapsedMs}`);
      res.status(500).json({
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred while analyzing the screenshot.',
        },
      });
    }
  });

  // Contextual follow-up chat, step feedback, and continuous screenshot verification (requires verified Firebase user)
  app.post('/api/chat', requireVerifiedAuth, async (req: Request, res: Response) => {
    const startTime = Date.now();
    const rate = checkRateLimit(`chat:${getClientKey(req)}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait before trying again.',
          retryAfterSeconds: rate.retryAfterSeconds,
        },
      });
      return;
    }

    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'Invalid conversation request payload.',
        },
      });
      return;
    }

    let validatedBase64: string | undefined;
    let validatedMime: 'image/png' | 'image/jpeg' | 'image/webp' | undefined;
    let imageByteLength = 0;

    if (parsed.data.imageBase64 || parsed.data.mimeType) {
      if (!parsed.data.imageBase64 || !parsed.data.mimeType) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'INVALID_IMAGE',
            message: 'Both image payload and MIME type are required when attaching a screenshot.',
          },
        });
        return;
      }

      const rawBase64 = parsed.data.imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, '');
      if (!/^[A-Za-z0-9+/=\s]+$/.test(rawBase64)) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'INVALID_IMAGE',
            message: 'Image encoding is invalid.',
          },
        });
        return;
      }

      const imageBuffer = Buffer.from(rawBase64, 'base64');
      if (imageBuffer.length === 0 || imageBuffer.length > MAX_IMAGE_BYTES) {
        res.status(413).json({
          ok: false,
          error: {
            code: 'IMAGE_TOO_LARGE',
            message: 'Image exceeds the 5 MB maximum allowed size.',
          },
        });
        return;
      }

      if (!matchesImageMagicBytes(imageBuffer, parsed.data.mimeType)) {
        res.status(400).json({
          ok: false,
          error: {
            code: 'INVALID_IMAGE',
            message: 'Image content does not match the declared PNG, JPEG, or WebP format.',
          },
        });
        return;
      }

      validatedBase64 = imageBuffer.toString('base64');
      validatedMime = parsed.data.mimeType;
      imageByteLength = imageBuffer.length;
    }

    try {
      const result = await continueTroubleshootingSession({
        ...parsed.data,
        imageBase64: validatedBase64,
        mimeType: validatedMime,
      });

      const elapsedMs = Date.now() - startTime;
      console.log(
        `[api/chat] status=200 action=${parsed.data.action} model=${result.model} hasImage=${Boolean(validatedBase64)} bytes=${imageByteLength} lang=${parsed.data.language} durationMs=${elapsedMs}`
      );

      res.json({
        ok: true,
        result: result.response,
        meta: {
          model: result.model,
          respondedAt: result.respondedAt,
        },
      });
    } catch (err) {
      const elapsedMs = Date.now() - startTime;
      if (err instanceof GeminiServiceError) {
        console.warn(
          `[api/chat] status=${err.status} code=${err.code} durationMs=${elapsedMs}`
        );
        res.status(err.status).json({
          ok: false,
          error: {
            code: err.code,
            message: err.message,
          },
        });
        return;
      }

      console.error(`[api/chat] status=500 code=INTERNAL_ERROR durationMs=${elapsedMs}`);
      res.status(500).json({
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred while processing your message.',
        },
      });
    }
  });

  // Malformed JSON / body too large handler
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({
        ok: false,
        error: {
          code: 'IMAGE_TOO_LARGE',
          message: 'Request payload exceeds the allowed size limit.',
        },
      });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'Malformed JSON payload.',
        },
      });
      return;
    }
    next(err);
  });

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const staticDir = fs.existsSync(path.join(distDir, 'index.html')) ? distDir : __dirname;
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Visual Assistant server running on http://0.0.0.0:${PORT} (aiConfigured=${isAiConfigured()}, model=${getActiveModelName()})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Visual Assistant server:', err);
  process.exit(1);
});

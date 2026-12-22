import {
  ALLOWED_IMAGE_MIME_TYPES,
  type CaptureSource,
  type CapturedImageData,
  MAX_UPLOAD_BYTES,
} from '../types';

export type ImageValidationErrorCode = 'unsupported_type' | 'file_too_large' | 'decode_failed';

export class ImageValidationError extends Error {
  code: ImageValidationErrorCode;
  constructor(code: ImageValidationErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'ImageValidationError';
    this.code = code;
  }
}

const MAX_DIMENSION = 1920;
const COMPRESSION_QUALITY = 0.82;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function computeSavingsPercent(original: number, compressed: number): number {
  if (original <= 0 || compressed >= original) return 0;
  return Math.round(((original - compressed) / original) * 100);
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function validateImageFile(file: File | Blob, fileName?: string): void {
  const mime = (file.type || '').toLowerCase();
  const isAllowedMime = (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime);

  if (!isAllowedMime) {
    const extMatch = (fileName || '').toLowerCase().match(/\.(png|jpe?g|webp)$/);
    if (!extMatch) {
      throw new ImageValidationError('unsupported_type');
    }
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new ImageValidationError('file_too_large');
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new ImageValidationError('decode_failed'));
    img.src = src;
  });
}

function canvasToBestDataUrl(
  canvas: HTMLCanvasElement,
  originalMime: string,
  originalBytes: number
): { dataUrl: string; mimeType: 'image/webp' | 'image/jpeg' | 'image/png'; bytes: number } {
  const webpUrl = canvas.toDataURL('image/webp', COMPRESSION_QUALITY);
  const webpSupported = webpUrl.startsWith('data:image/webp');
  if (webpSupported) {
    const webpBytes = estimateDataUrlBytes(webpUrl);
    if (originalMime === 'image/png' && webpBytes > originalBytes) {
      const pngUrl = canvas.toDataURL('image/png');
      return { dataUrl: pngUrl, mimeType: 'image/png', bytes: estimateDataUrlBytes(pngUrl) };
    }
    return { dataUrl: webpUrl, mimeType: 'image/webp', bytes: webpBytes };
  }

  const jpegUrl = canvas.toDataURL('image/jpeg', COMPRESSION_QUALITY);
  return { dataUrl: jpegUrl, mimeType: 'image/jpeg', bytes: estimateDataUrlBytes(jpegUrl) };
}

/**
 * Validates, decodes, resizes (max 1920px), and compresses an image blob entirely on-device.
 * Re-encoding onto an HTMLCanvasElement also strips EXIF/camera metadata automatically.
 */
export async function processImageBlob(
  blob: Blob,
  fileName: string,
  source: CaptureSource
): Promise<CapturedImageData> {
  validateImageFile(blob, fileName);

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(objectUrl);
    const originalWidth = img.naturalWidth || img.width;
    const originalHeight = img.naturalHeight || img.height;

    if (!originalWidth || !originalHeight) {
      throw new ImageValidationError('decode_failed');
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(originalWidth, originalHeight));
    const targetWidth = Math.max(1, Math.round(originalWidth * scale));
    const targetHeight = Math.max(1, Math.round(originalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new ImageValidationError('decode_failed');
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const encoded = canvasToBestDataUrl(canvas, blob.type, blob.size);

    return {
      id: generateId(),
      fileName: fileName || 'capture.webp',
      mimeType: encoded.mimeType,
      source,
      originalSizeBytes: blob.size,
      compressedSizeBytes: encoded.bytes,
      originalWidth,
      originalHeight,
      width: targetWidth,
      height: targetHeight,
      dataUrl: encoded.dataUrl,
      capturedAt: new Date().toISOString(),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Captures a single still frame from an active screen-share HTMLVideoElement
 * and compresses it down to a safe working resolution.
 */
export async function captureFrameFromVideo(
  video: HTMLVideoElement,
  fileName = 'screen-capture.webp'
): Promise<CapturedImageData> {
  const originalWidth = video.videoWidth;
  const originalHeight = video.videoHeight;

  if (!originalWidth || !originalHeight) {
    throw new ImageValidationError('decode_failed');
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(originalWidth, originalHeight));
  const targetWidth = Math.max(1, Math.round(originalWidth * scale));
  const targetHeight = Math.max(1, Math.round(originalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ImageValidationError('decode_failed');
  }

  ctx.drawImage(video, 0, 0, targetWidth, targetHeight);

  // Estimate uncompressed PNG frame baseline for comparison
  const rawBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  const encoded = canvasToBestDataUrl(canvas, 'image/png', rawBlob?.size ?? 0);

  return {
    id: generateId(),
    fileName,
    mimeType: encoded.mimeType,
    source: 'screen',
    originalSizeBytes: rawBlob?.size ?? encoded.bytes,
    compressedSizeBytes: encoded.bytes,
    originalWidth,
    originalHeight,
    width: targetWidth,
    height: targetHeight,
    dataUrl: encoded.dataUrl,
    capturedAt: new Date().toISOString(),
  };
}

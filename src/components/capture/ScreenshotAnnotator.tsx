import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, EyeOff, Highlighter, RotateCcw, Undo2, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { CapturedImageData } from '../../types';

type AnnotationTool = 'redact' | 'highlight';

interface NormalizedRect {
  tool: AnnotationTool;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ScreenshotAnnotatorProps {
  image: CapturedImageData;
  onApply: (updated: CapturedImageData) => void;
  onCancel: () => void;
}

function drawAnnotationsOnCanvas(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  rects: NormalizedRect[]
) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  for (const r of rects) {
    const px = Math.round(r.x * width);
    const py = Math.round(r.y * height);
    const pw = Math.round(r.w * width);
    const ph = Math.round(r.h * height);
    if (pw < 2 || ph < 2) continue;

    if (r.tool === 'redact') {
      // Irreversible mosaic pixelation + subtle dark veil for reliable redaction
      const blockSize = Math.max(8, Math.round(Math.min(width, height) / 48));
      const smallW = Math.max(1, Math.ceil(pw / blockSize));
      const smallH = Math.max(1, Math.ceil(ph / blockSize));
      const off = document.createElement('canvas');
      off.width = smallW;
      off.height = smallH;
      const offCtx = off.getContext('2d');
      if (offCtx) {
        offCtx.imageSmoothingEnabled = true;
        offCtx.drawImage(img, px, py, pw, ph, 0, 0, smallW, smallH);
        const prevSmooth = ctx.imageSmoothingEnabled;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, 0, 0, smallW, smallH, px, py, pw, ph);
        ctx.imageSmoothingEnabled = prevSmooth;
      }
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = Math.max(1, Math.round(width / 800));
      ctx.strokeRect(px, py, pw, ph);
    } else {
      // Crisp high-contrast highlight box to focus AI attention on an area
      const lw = Math.max(3, Math.round(Math.min(width, height) / 180));
      ctx.fillStyle = 'rgba(99, 102, 241, 0.12)';
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = lw;
      ctx.strokeRect(px, py, pw, ph);
    }
  }
}

export function ScreenshotAnnotator({ image, onApply, onCancel }: ScreenshotAnnotatorProps) {
  const { t } = useI18n();
  const [tool, setTool] = useState<AnnotationTool>('redact');
  const [annotations, setAnnotations] = useState<NormalizedRect[]>([]);
  const [draft, setDraft] = useState<NormalizedRect | null>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => setLoadedImg(img);
    img.src = image.dataUrl;
  }, [image.dataUrl]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImg) return;
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const list = draft ? [...annotations, draft] : annotations;
    drawAnnotationsOnCanvas(ctx, loadedImg, list);
  }, [loadedImg, image.width, image.height, annotations, draft]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  const getNormalizedPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = pt;
    setDraft({ tool, x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dragStartRef.current) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    const start = dragStartRef.current;
    setDraft({
      tool,
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      w: Math.abs(pt.x - start.x),
      h: Math.abs(pt.y - start.y),
    });
  };

  const handlePointerUp = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    if (draft && draft.w > 0.01 && draft.h > 0.01) {
      setAnnotations((prev) => [...prev, draft]);
    }
    setDraft(null);
  };

  const handleApply = () => {
    if (!loadedImg || annotations.length === 0) {
      onCancel();
      return;
    }
    setIsApplying(true);
    try {
      const out = document.createElement('canvas');
      out.width = image.width;
      out.height = image.height;
      const ctx = out.getContext('2d');
      if (!ctx) {
        setIsApplying(false);
        return;
      }
      drawAnnotationsOnCanvas(ctx, loadedImg, annotations);
      const mimeType =
        image.mimeType === 'image/png' || image.mimeType === 'image/jpeg'
          ? image.mimeType
          : 'image/webp';
      const quality = mimeType === 'image/png' ? undefined : 0.9;
      const dataUrl = out.toDataURL(mimeType, quality);
      const base64Part = dataUrl.split(',')[1] ?? '';
      const approxBytes = Math.round((base64Part.length * 3) / 4);

      onApply({
        ...image,
        dataUrl,
        mimeType,
        compressedSizeBytes: approxBytes,
      });
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="rounded-xl border border-line bg-surface overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-surface-subtle p-1 border border-line">
          <button
            type="button"
            onClick={() => setTool('redact')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tool === 'redact' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
            }`}
            aria-pressed={tool === 'redact'}
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.annotator.redactTool}</span>
          </button>
          <button
            type="button"
            onClick={() => setTool('highlight')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tool === 'highlight' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
            }`}
            aria-pressed={tool === 'highlight'}
          >
            <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.annotator.highlightTool}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={annotations.length === 0}
            onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink disabled:opacity-40 transition-colors"
            title={t.annotator.undo}
            aria-label={t.annotator.undo}
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t.annotator.undo}</span>
          </button>
          <button
            type="button"
            disabled={annotations.length === 0}
            onClick={() => setAnnotations([])}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink disabled:opacity-40 transition-colors"
            title={t.annotator.reset}
            aria-label={t.annotator.reset}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t.annotator.reset}</span>
          </button>
        </div>
      </div>

      {/* Canvas Stage */}
      <div className="bg-surface-subtle/60 p-4 flex flex-col items-center gap-3">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="max-h-[420px] max-w-full w-auto h-auto rounded-lg border border-line bg-canvas cursor-crosshair touch-none"
          aria-label={t.annotator.canvasLabel}
        />
        <p className="text-xs text-ink-muted text-center">
          {tool === 'redact' ? t.annotator.redactHint : t.annotator.highlightHint}
        </p>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
        <span className="font-mono text-xs text-ink-muted tabular-nums">
          {annotations.length} {t.annotator.countLabel}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover transition-colors"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.common.cancel}</span>
          </button>
          <button
            type="button"
            disabled={isApplying}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 transition-colors"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.annotator.apply}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

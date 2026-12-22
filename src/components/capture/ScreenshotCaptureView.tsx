import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  ClipboardPaste,
  EyeOff,
  Loader2,
  MonitorUp,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useI18n } from '../../i18n';
import { analyzeScreenshotApi, ApiError } from '../../lib/api';
import {
  captureFrameFromVideo,
  computeSavingsPercent,
  formatBytes,
  ImageValidationError,
  processImageBlob,
} from '../../lib/imageUtils';
import {
  PROBLEM_CATEGORIES,
  type CapturedImageData,
  type CaptureSource,
  type ProblemCategory,
} from '../../types';
import { ScreenshotAnnotator } from './ScreenshotAnnotator';

function isValidCategory(value: string | null): value is ProblemCategory {
  return value !== null && (PROBLEM_CATEGORIES as string[]).includes(value);
}

function isValidMethod(value: string | null): value is CaptureSource {
  return value === 'upload' || value === 'screen' || value === 'clipboard';
}

export function ScreenshotCaptureView() {
  const { t, aiLanguage, setAiLanguage } = useI18n();
  const { createSession } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialMethod = searchParams.get('method');
  const initialCategory = searchParams.get('category');

  const [activeTab, setActiveTab] = useState<CaptureSource>(
    isValidMethod(initialMethod) ? initialMethod : 'upload'
  );
  const [category, setCategory] = useState<ProblemCategory>(
    isValidCategory(initialCategory) ? initialCategory : 'computer_os'
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const [image, setImage] = useState<CapturedImageData | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isAnnotating, setIsAnnotating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Screen capture state
  const [isStartingScreen, setIsStartingScreen] = useState(false);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const supportsDisplayMedia =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  const stopScreenStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsSharingScreen(false);
    setIsStartingScreen(false);
  }, []);

  // Ensure tracks are always stopped on unmount
  useEffect(() => {
    return () => {
      stopScreenStream();
    };
  }, [stopScreenStream]);

  // Attach active MediaStream to video element whenever sharing starts
  useEffect(() => {
    if (isSharingScreen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {
        // autoplay may resolve once user interacts
      });
    }
  }, [isSharingScreen]);

  const handleImageError = useCallback(
    (err: unknown) => {
      if (err instanceof ImageValidationError) {
        setErrorMessage(t.capture.errors[err.code]);
      } else {
        setErrorMessage(t.capture.errors.decode_failed);
      }
    },
    [t]
  );

  const handleProcessBlob = useCallback(
    async (blob: Blob, fileName: string, source: CaptureSource) => {
      setErrorMessage(null);
      setInfoMessage(null);
      setIsProcessing(true);
      try {
        const processed = await processImageBlob(blob, fileName, source);
        setImage(processed);
        stopScreenStream();
      } catch (err) {
        handleImageError(err);
      } finally {
        setIsProcessing(false);
      }
    },
    [handleImageError, stopScreenStream]
  );

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleProcessBlob(file, file.name, 'upload');
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleProcessBlob(file, file.name, 'upload');
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleStartScreenShare = async () => {
    if (!supportsDisplayMedia) {
      setErrorMessage(t.capture.screen.unsupported);
      return;
    }

    setErrorMessage(null);
    setInfoMessage(null);
    setIsStartingScreen(true);

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 15, max: 30 },
        },
        audio: false,
      });

      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        stream.getTracks().forEach((tr) => tr.stop());
        setErrorMessage(t.capture.errors.screen_failed);
        setIsStartingScreen(false);
        return;
      }

      videoTrack.onended = () => {
        stopScreenStream();
      };

      streamRef.current = stream;
      setIsSharingScreen(true);
      setIsStartingScreen(false);
    } catch (err) {
      stopScreenStream();
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'AbortError') {
        setErrorMessage(t.capture.errors.screen_denied);
      } else {
        setErrorMessage(t.capture.errors.screen_failed);
      }
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !isSharingScreen) return;

    setErrorMessage(null);
    setIsProcessing(true);
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const captured = await captureFrameFromVideo(video, `screen-${timestamp}.webp`);
      setImage(captured);
    } catch (err) {
      handleImageError(err);
    } finally {
      // Stop media tracks immediately after capturing the frame
      stopScreenStream();
      setIsProcessing(false);
    }
  };

  const handleReadClipboardButton = async () => {
    setErrorMessage(null);
    setInfoMessage(null);

    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setInfoMessage(t.capture.clipboard.deniedClipboard);
      return;
    }

    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((type) =>
          ['image/png', 'image/jpeg', 'image/webp'].includes(type)
        );
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split('/')[1] || 'png';
          await handleProcessBlob(blob, `clipboard-${Date.now()}.${ext}`, 'clipboard');
          return;
        }
      }
      setInfoMessage(t.capture.clipboard.emptyClipboard);
    } catch {
      setInfoMessage(t.capture.clipboard.deniedClipboard);
    }
  };

  // Global Ctrl+V / Cmd+V listener while on the capture view
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            setActiveTab('clipboard');
            void handleProcessBlob(
              file,
              file.name || `clipboard-${Date.now()}.png`,
              'clipboard'
            );
            return;
          }
        }
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleProcessBlob]);

  const handleReplaceImage = () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setIsAnnotating(false);
    setImage(null);
    if (activeTab === 'upload') {
      requestAnimationFrame(() => fileInputRef.current?.click());
    }
  };

  const handleRemoveImage = () => {
    stopScreenStream();
    setIsAnnotating(false);
    setImage(null);
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handleSaveOnly = () => {
    if (!image) {
      setErrorMessage(t.capture.form.validationMissingImage);
      return;
    }

    const saved = createSession({
      title: title.trim() || `${t.categories[category]}`,
      description,
      category,
      language: aiLanguage,
      image,
    });
    navigate(`/captures/${saved.id}`);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!image) {
      setErrorMessage(t.capture.form.validationMissingImage);
      return;
    }

    setErrorMessage(null);
    setInfoMessage(null);
    setIsAnalyzing(true);
    try {
      const result = await analyzeScreenshotApi({
        dataUrl: image.dataUrl,
        mimeType: image.mimeType,
        description,
        category,
        language: aiLanguage,
      });

      const saved = createSession({
        title: title.trim() || result.analysis.title,
        description,
        category: result.analysis.category,
        language: aiLanguage,
        image,
        analysis: result.analysis,
        analysisMeta: result.meta,
      });
      navigate(`/captures/${saved.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        const localized = t.analysis.errors[err.code];
        setErrorMessage(localized || err.message);
      } else {
        setErrorMessage(t.analysis.errors.UPSTREAM_ERROR);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const tabs: { id: CaptureSource; label: string; icon: typeof Upload }[] = [
    { id: 'upload', label: t.capture.tabs.upload, icon: Upload },
    { id: 'screen', label: t.capture.tabs.screen, icon: MonitorUp },
    { id: 'clipboard', label: t.capture.tabs.clipboard, icon: ClipboardPaste },
  ];

  const savings = image
    ? computeSavingsPercent(image.originalSizeBytes, image.compressedSizeBytes)
    : 0;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="space-y-2 max-w-2xl">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
          {t.capture.pageTitle}
        </h1>
        <p className="text-[15px] leading-relaxed text-ink-secondary">
          {t.capture.pageSubtitle}
        </p>
      </div>

      {/* Privacy Notice (subtle hairline box, no thick left accent border) */}
      <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-subtle px-4 py-3.5 text-sm text-ink-secondary">
        <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-warning" aria-hidden="true" />
        <p className="leading-relaxed">{t.capture.privacyWarning}</p>
      </div>

      {/* Main 2-column capture + details layout */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left column: Input / Preview */}
        <div className="lg:col-span-7 space-y-5">
          {/* Hidden shared file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="sr-only"
            aria-label={t.capture.upload.browse}
          />

          {/* Capture method segmented tabs */}
          {!image && (
            <div
              className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-surface-subtle p-1 border border-line"
              role="tablist"
              aria-label={t.capture.pageTitle}
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      if (tab.id !== 'screen' && isSharingScreen) stopScreenStream();
                      setActiveTab(tab.id);
                      setErrorMessage(null);
                      setInfoMessage(null);
                    }}
                    className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Error / Info banners */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {infoMessage && !errorMessage && (
            <div
              role="status"
              className="rounded-xl border border-line bg-surface-subtle px-4 py-3 text-sm text-ink-secondary"
            >
              {infoMessage}
            </div>
          )}

          {/* Processing state */}
          {isProcessing && (
            <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-surface px-6 py-16 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-accent" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-ink">{t.capture.processing}</p>
            </div>
          )}

          {/* Preview or Redaction/Highlight Editor */}
          {!isProcessing && image && isAnnotating && (
            <ScreenshotAnnotator
              image={image}
              onApply={(updated) => {
                setImage(updated);
                setIsAnnotating(false);
              }}
              onCancel={() => setIsAnnotating(false)}
            />
          )}

          {!isProcessing && image && !isAnnotating && (
            <div className="rounded-xl border border-line bg-surface overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-ink truncate">
                    {t.capture.preview.title}
                  </h2>
                  <p className="text-xs text-ink-muted truncate">{image.fileName}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsAnnotating(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap"
                  >
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.annotator.openButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReplaceImage}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.common.replace}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger-soft transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.common.remove}</span>
                  </button>
                </div>
              </div>

              <div className="bg-surface-subtle/60 p-4 flex items-center justify-center">
                <img
                  src={image.dataUrl}
                  alt={title || image.fileName}
                  className="max-h-[420px] w-auto rounded-lg object-contain border border-line bg-canvas"
                />
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line border-t border-line text-xs">
                <div className="px-4 py-3">
                  <dt className="text-ink-muted">{t.capture.preview.originalSize}</dt>
                  <dd className="mt-1 font-mono font-medium text-ink tabular-nums">
                    {formatBytes(image.originalSizeBytes)}
                  </dd>
                </div>
                <div className="px-4 py-3">
                  <dt className="text-ink-muted">{t.capture.preview.compressedSize}</dt>
                  <dd className="mt-1 font-mono font-medium text-ink tabular-nums">
                    {formatBytes(image.compressedSizeBytes)}
                    {savings > 0 && (
                      <span className="ml-1.5 text-success">-{savings}%</span>
                    )}
                  </dd>
                </div>
                <div className="px-4 py-3">
                  <dt className="text-ink-muted">{t.capture.preview.dimensions}</dt>
                  <dd className="mt-1 font-mono font-medium text-ink tabular-nums">
                    {image.width} × {image.height}
                  </dd>
                </div>
                <div className="px-4 py-3">
                  <dt className="text-ink-muted">{t.capture.preview.source}</dt>
                  <dd className="mt-1 font-medium text-ink">{t.sources[image.source]}</dd>
                </div>
              </dl>

              <div className="flex items-center gap-2 border-t border-line bg-surface-subtle/40 px-4 py-2.5 text-xs text-ink-muted">
                <Check className="h-3.5 w-3.5 text-success shrink-0" aria-hidden="true" />
                <span>{t.capture.preview.metadataStripped}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono uppercase">{image.mimeType.replace('image/', '')}</span>
              </div>
            </div>
          )}

          {/* Input Panel: Upload */}
          {!isProcessing && !image && activeTab === 'upload' && (
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              role="button"
              tabIndex={0}
              className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center transition-colors ${
                isDragging
                  ? 'border-accent bg-accent-soft'
                  : 'border-line-strong bg-surface hover:border-accent/60 hover:bg-surface-subtle'
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-ink">
                {isDragging ? t.capture.upload.dropActive : t.capture.upload.dropTitle}
              </h2>
              <p className="mt-1.5 text-xs text-ink-muted">{t.capture.upload.formats}</p>
              <span className="mt-5 inline-flex items-center rounded-lg border border-line bg-surface-subtle px-4 py-2 text-sm font-medium text-ink">
                {t.capture.upload.browse}
              </span>
            </div>
          )}

          {/* Input Panel: Direct Screen Capture */}
          {!isProcessing && !image && activeTab === 'screen' && (
            <div className="rounded-xl border border-line bg-surface overflow-hidden">
              {isSharingScreen ? (
                <div>
                  <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
                    <span className="text-sm font-medium text-ink">
                      {t.capture.screen.previewLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={stopScreenStream}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
                      >
                        <Square className="h-3 w-3" aria-hidden="true" />
                        <span>{t.capture.screen.stopSharing}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCaptureFrame}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap"
                      >
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.capture.screen.captureFrame}</span>
                      </button>
                    </div>
                  </div>
                  <div className="bg-black/90 p-3 flex items-center justify-center">
                    <video
                      ref={videoRef}
                      muted
                      playsInline
                      className="max-h-[380px] w-full rounded-lg object-contain"
                    />
                  </div>
                </div>
              ) : (
                <div className="px-6 py-10 space-y-6">
                  <div className="text-center max-w-md mx-auto">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <MonitorUp className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h2 className="mt-4 text-base font-semibold text-ink">
                      {t.capture.screen.idleTitle}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                      {supportsDisplayMedia
                        ? t.capture.screen.idleDesc
                        : t.capture.screen.unsupported}
                    </p>
                    <button
                      type="button"
                      disabled={!supportsDisplayMedia || isStartingScreen}
                      onClick={handleStartScreenShare}
                      className="mt-5 inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      {isStartingScreen ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <MonitorUp className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>
                        {isStartingScreen
                          ? t.capture.screen.starting
                          : t.capture.screen.startButton}
                      </span>
                    </button>
                  </div>

                  <div className="border-t border-line pt-5">
                    <h3 className="text-xs font-semibold text-ink-muted mb-3">
                      {t.capture.screen.instructionsTitle}
                    </h3>
                    <ol className="space-y-2 text-sm text-ink-secondary list-decimal list-inside">
                      <li>{t.capture.screen.step1}</li>
                      <li>{t.capture.screen.step2}</li>
                      <li>{t.capture.screen.step3}</li>
                      <li>{t.capture.screen.step4}</li>
                    </ol>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Input Panel: Clipboard Paste */}
          {!isProcessing && !image && activeTab === 'clipboard' && (
            <div className="rounded-xl border border-dashed border-line-strong bg-surface px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <ClipboardPaste className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-ink">
                {t.capture.clipboard.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary max-w-md mx-auto">
                {t.capture.clipboard.description}
              </p>
              <button
                type="button"
                onClick={handleReadClipboardButton}
                className="mt-5 inline-flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-4 py-2 text-sm font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
                <span>{t.capture.clipboard.pasteButton}</span>
              </button>
              <p className="mt-3 font-mono text-xs text-ink-muted">
                {t.capture.clipboard.shortcutHint}
              </p>
            </div>
          )}
        </div>

        {/* Right column: Context Form */}
        <div className="lg:col-span-5 rounded-xl border border-line bg-surface p-5 sm:p-6 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="capture-title" className="block text-sm font-medium text-ink">
              {t.capture.form.titleLabel}
              <span className="ml-1.5 text-xs font-normal text-ink-muted">
                ({t.common.optional})
              </span>
            </label>
            <input
              id="capture-title"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.capture.form.titlePlaceholder}
              className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="capture-category" className="block text-sm font-medium text-ink">
              {t.capture.form.categoryLabel}
            </label>
            <select
              id="capture-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ProblemCategory)}
              className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none transition-colors"
            >
              {PROBLEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {t.categories[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="capture-description" className="block text-sm font-medium text-ink">
              {t.capture.form.descriptionLabel}
              <span className="ml-1.5 text-xs font-normal text-ink-muted">
                ({t.common.optional})
              </span>
            </label>
            <textarea
              id="capture-description"
              rows={4}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.capture.form.descriptionPlaceholder}
              className="w-full resize-y rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="capture-ai-lang" className="block text-sm font-medium text-ink">
              {t.capture.form.aiLanguageLabel}
            </label>
            <select
              id="capture-ai-lang"
              value={aiLanguage}
              onChange={(e) => setAiLanguage(e.target.value as 'fr' | 'en')}
              className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-accent focus:outline-none transition-colors"
            >
              <option value="fr">{t.common.french}</option>
              <option value="en">{t.common.english}</option>
            </select>
          </div>

          <div className="pt-2 space-y-2.5">
            <button
              type="submit"
              disabled={!image || isProcessing || isAnalyzing}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isAnalyzing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isAnalyzing ? t.capture.form.analyzing : t.capture.form.submitButton}</span>
            </button>
            <button
              type="button"
              disabled={!image || isProcessing || isAnalyzing}
              onClick={handleSaveOnly}
              className="w-full inline-flex items-center justify-center rounded-lg border border-line bg-surface-subtle px-5 py-2 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {t.capture.form.saveOnlyButton}
            </button>
            <p className="text-xs leading-relaxed text-ink-muted pt-0.5">
              {t.capture.form.submitHint}
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}

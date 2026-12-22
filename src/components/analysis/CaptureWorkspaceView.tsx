import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileDown,
  Loader2,
  Pencil,
  RefreshCw,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useI18n } from '../../i18n';
import { analyzeScreenshotApi, ApiError, sendSessionChatApi } from '../../lib/api';
import { buildSessionMarkdownReport, downloadMarkdownFile } from '../../lib/exportReport';
import {
  computeSavingsPercent,
  formatBytes,
  ImageValidationError,
  processImageBlob,
} from '../../lib/imageUtils';
import type { ChatAction } from '../../shared/analysisSchema';
import {
  PROBLEM_CATEGORIES,
  type CapturedImageData,
  type ProblemCategory,
  type SessionMessage,
  type TrackedStep,
} from '../../types';
import { DiagnosisPanel } from './DiagnosisPanel';
import { GuidedResolutionPanel } from './GuidedResolutionPanel';
import { SessionConversation } from './SessionConversation';
import { SessionFeedbackCard } from './SessionFeedbackCard';

function makeMsgId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function CaptureWorkspaceView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, formatDate } = useI18n();
  const {
    sessions,
    isSyncing,
    ephemeralImages,
    attachAnalysis,
    updateSessionState,
    registerEphemeralImage,
    updateSession,
    deleteSession,
    loadSessionDetailsIfNeeded,
    persistStepUpdate,
    persistStepsReplacement,
    persistSessionProgress,
    persistMessage,
  } = useApp();

  const session = sessions.find((s) => s.id === id);

  useEffect(() => {
    if (session?.id) {
      void loadSessionDetailsIfNeeded(session.id);
    }
  }, [session?.id, loadSessionDetailsIfNeeded]);

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState<ProblemCategory>('other');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [isChatBusy, setIsChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [revisedBanner, setRevisedBanner] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);

  const trackedSteps: TrackedStep[] = useMemo(() => {
    if (!session) return [];
    if (session.steps && session.steps.length > 0) return session.steps;
    if (session.analysis) {
      return session.analysis.steps.map((s) => ({ ...s, status: 'pending' as const }));
    }
    return [];
  }, [session]);

  if (!session) {
    if (isSyncing) {
      return (
        <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-surface px-6 py-20 text-center max-w-lg mx-auto">
          <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
          <p className="mt-3 text-sm text-ink-secondary">{t.auth.loadingWorkspace}</p>
        </div>
      );
    }
    return (
      <div className="rounded-xl border border-line bg-surface px-6 py-16 text-center max-w-lg mx-auto">
        <h1 className="text-lg font-semibold text-ink">{t.workspace.notFoundTitle}</h1>
        <p className="mt-2 text-sm text-ink-secondary">{t.workspace.notFoundDesc}</p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t.workspace.backToDashboard}</span>
        </Link>
      </div>
    );
  }

  const imageUrl = ephemeralImages[session.id] ?? session.previewDataUrl;
  const savings = computeSavingsPercent(
    session.imageMeta.originalSizeBytes,
    session.imageMeta.compressedSizeBytes
  );
  const currentStepIndex = Math.max(
    0,
    Math.min(session.currentStepIndex ?? 0, Math.max(0, trackedSteps.length - 1))
  );
  const messages = session.messages ?? [];

  const startEdit = () => {
    setEditTitle(session.title);
    setEditDescription(session.description);
    setEditCategory(session.category);
    setIsEditing(true);
  };

  const handleSaveEdit = (e: FormEvent) => {
    e.preventDefault();
    updateSession(session.id, {
      title: editTitle.trim() || session.title,
      description: editDescription.trim(),
      category: editCategory,
    });
    setIsEditing(false);
  };

  const handleRunAnalysis = async () => {
    if (!imageUrl) {
      setAnalysisError(t.workspace.noImageToAnalyze);
      return;
    }

    setAnalysisError(null);
    setIsAnalyzing(true);
    try {
      const mimeType =
        session.imageMeta.mimeType === 'image/png' ||
        session.imageMeta.mimeType === 'image/jpeg' ||
        session.imageMeta.mimeType === 'image/webp'
          ? session.imageMeta.mimeType
          : 'image/webp';

      const result = await analyzeScreenshotApi({
        dataUrl: imageUrl,
        mimeType,
        description: session.description,
        category: session.category,
        language: session.language,
      });

      attachAnalysis(session.id, result.analysis, result.meta);
    } catch (err) {
      if (err instanceof ApiError) {
        setAnalysisError(t.analysis.errors[err.code] || err.message);
      } else {
        setAnalysisError(t.analysis.errors.UPSTREAM_ERROR);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const runChatTurn = async ({
    action,
    text,
    attachment,
  }: {
    action: ChatAction;
    text: string;
    attachment: CapturedImageData | null;
  }) => {
    if (!session.analysis) return;

    setChatError(null);
    setRevisedBanner(false);
    setIsChatBusy(true);

    const activeStep = trackedSteps[currentStepIndex];
    const imageKey = attachment ? `chat-${makeMsgId()}` : undefined;
    if (attachment && imageKey) {
      registerEphemeralImage(imageKey, attachment.dataUrl);
    }

    const userMsgContent =
      text.trim() ||
      (action !== 'message' ? t.chat.actions[action] : t.chat.imageAttached);

    const userMsg: SessionMessage = {
      id: makeMsgId(),
      role: 'user',
      content: userMsgContent,
      action,
      createdAt: new Date().toISOString(),
      ...(imageKey ? { imageKey, hadImage: true } : {}),
    };

    // Optimistically record user turn
    const blockedStepUpdate: TrackedStep | null =
      action === 'blocked' && activeStep
        ? { ...activeStep, status: 'blocked' as const, userNote: text }
        : null;

    updateSessionState(session.id, (prev) => ({
      ...prev,
      messages: [...(prev.messages ?? []), userMsg],
      steps:
        blockedStepUpdate && prev.steps
          ? prev.steps.map((s, idx) => (idx === currentStepIndex ? blockedStepUpdate : s))
          : prev.steps,
    }));

    persistMessage(session.id, userMsg);
    if (blockedStepUpdate) {
      persistStepUpdate(session.id, blockedStepUpdate);
    }

    try {
      const apiResult = await sendSessionChatApi({
        action,
        message: text,
        language: session.language,
        session: {
          ...session,
          messages: [...messages, userMsg],
        },
        steps: trackedSteps,
        currentStepNumber: activeStep?.stepNumber,
        ...(attachment
          ? {
              image: {
                dataUrl: attachment.dataUrl,
                mimeType: attachment.mimeType,
              },
            }
          : {}),
      });

      const res = apiResult.result;
      const assistantMsg: SessionMessage = {
        id: makeMsgId(),
        role: 'assistant',
        content: res.reply,
        action,
        createdAt: apiResult.meta.respondedAt,
        verificationStatus: res.verificationStatus,
        factsObserved: res.factsObserved,
        recommendedNextAction: res.recommendedNextAction,
        needsScreenshot: res.needsScreenshot,
      };

      const hasRevisedSteps = Boolean(res.revisedSteps && res.revisedSteps.length > 0);
      if (hasRevisedSteps) {
        setRevisedBanner(true);
      }

      let nextSteps: TrackedStep[] = trackedSteps.map((s, idx) =>
        blockedStepUpdate && idx === currentStepIndex ? blockedStepUpdate : { ...s }
      );
      let nextIndex = currentStepIndex;
      let nextStatus = session.status;
      let nextResolvedAt = session.resolvedAt;
      let clearedResolved = false;
      let setResolved = false;
      let updatedStepForDb: TrackedStep | null = null;

      if (hasRevisedSteps && res.revisedSteps) {
        nextSteps = res.revisedSteps.map((s) => ({ ...s, status: 'pending' as const }));
        nextIndex = 0;
        if (nextStatus === 'resolved') {
          nextStatus = 'active';
          nextResolvedAt = undefined;
          clearedResolved = true;
        }
      } else {
        if (action === 'explain_differently' && res.alternateExplanation && nextSteps[nextIndex]) {
          nextSteps[nextIndex] = {
            ...nextSteps[nextIndex],
            alternateExplanation: res.alternateExplanation,
            updatedAt: apiResult.meta.respondedAt,
          };
          updatedStepForDb = nextSteps[nextIndex];
        }

        // Only mark visually verified when screenshot verification explicitly succeeded
        if (action === 'verify_screenshot' && res.verificationStatus === 'succeeded') {
          if (nextSteps[nextIndex]) {
            nextSteps[nextIndex] = {
              ...nextSteps[nextIndex],
              status: 'verified',
              updatedAt: apiResult.meta.respondedAt,
            };
            updatedStepForDb = nextSteps[nextIndex];
          }
          if (
            res.recommendedNextAction === 'advance_step' &&
            nextIndex < nextSteps.length - 1
          ) {
            nextIndex += 1;
          }
          if (res.recommendedNextAction === 'mark_resolved') {
            nextStatus = 'resolved';
            nextResolvedAt = apiResult.meta.respondedAt;
            setResolved = true;
          }
        }
      }

      updateSessionState(session.id, (prev) => ({
        ...prev,
        status: nextStatus,
        ...(nextResolvedAt ? { resolvedAt: nextResolvedAt } : { resolvedAt: undefined }),
        steps: nextSteps,
        currentStepIndex: nextIndex,
        messages: [...(prev.messages ?? []), assistantMsg],
        ...(res.updatedSummary ? { conversationSummary: res.updatedSummary } : {}),
      }));

      persistMessage(session.id, assistantMsg);
      if (hasRevisedSteps) {
        persistStepsReplacement(session.id, nextSteps);
      } else if (updatedStepForDb) {
        persistStepUpdate(session.id, updatedStepForDb);
      }
      persistSessionProgress(session.id, {
        status: nextStatus,
        currentStepIndex: nextIndex,
        ...(res.updatedSummary ? { conversationSummary: res.updatedSummary } : {}),
        ...(clearedResolved ? { clearResolvedAt: true } : {}),
        ...(setResolved ? { setResolvedAt: true } : {}),
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setChatError(t.analysis.errors[err.code] || err.message);
      } else {
        setChatError(t.analysis.errors.UPSTREAM_ERROR);
      }
    } finally {
      setIsChatBusy(false);
    }
  };

  const handleCompleteStep = (index: number) => {
    const target = trackedSteps[index];
    if (!target) return;
    const nowIso = new Date().toISOString();
    const updatedTarget: TrackedStep =
      target.status !== 'verified'
        ? { ...target, status: 'completed' as const, updatedAt: nowIso }
        : target;
    const nextIndex = index < trackedSteps.length - 1 ? index + 1 : index;

    updateSessionState(session.id, (prev) => {
      const baseSteps = prev.steps && prev.steps.length > 0 ? prev.steps : trackedSteps;
      return {
        ...prev,
        steps: baseSteps.map((s, i) => (i === index ? updatedTarget : s)),
        currentStepIndex: nextIndex,
      };
    });

    if (target.status !== 'verified') {
      persistStepUpdate(session.id, updatedTarget);
    }
    persistSessionProgress(session.id, { currentStepIndex: nextIndex });
  };

  const handleSelectStep = (index: number) => {
    const clamped = Math.max(0, Math.min(index, Math.max(0, trackedSteps.length - 1)));
    updateSessionState(session.id, (prev) => ({
      ...prev,
      currentStepIndex: clamped,
    }));
    persistSessionProgress(session.id, { currentStepIndex: clamped });
  };

  const handleAttachVerificationFile = async (file: File) => {
    setChatError(null);
    try {
      const processed = await processImageBlob(file, file.name, 'upload');
      await runChatTurn({
        action: 'verify_screenshot',
        text: '',
        attachment: processed,
      });
    } catch (err) {
      if (err instanceof ImageValidationError) {
        setChatError(t.capture.errors[err.code]);
      } else {
        setChatError(t.capture.errors.decode_failed);
      }
    }
  };

  const handleSendChatMessage = async (text: string, attachment: CapturedImageData | null) => {
    const action: ChatAction = attachment ? 'verify_screenshot' : 'message';
    await runChatTurn({ action, text, attachment });
  };

  const handleRestartProcedure = () => {
    setRevisedBanner(false);
    const resetSteps: TrackedStep[] = trackedSteps.map((s) => ({
      ...s,
      status: 'pending' as const,
      alternateExplanation: undefined,
      userNote: undefined,
    }));
    updateSessionState(session.id, (prev) => ({
      ...prev,
      status: 'active',
      resolvedAt: undefined,
      currentStepIndex: 0,
      steps: resetSteps,
    }));
    persistStepsReplacement(session.id, resetSteps);
    persistSessionProgress(session.id, {
      status: 'active',
      currentStepIndex: 0,
      clearResolvedAt: true,
    });
  };

  const handleToggleResolved = () => {
    const nextResolved = session.status !== 'resolved';
    const nextStatus = nextResolved ? 'resolved' : 'active';
    updateSessionState(session.id, (prev) => ({
      ...prev,
      status: nextStatus,
      resolvedAt: nextResolved ? new Date().toISOString() : undefined,
    }));
    persistSessionProgress(session.id, {
      status: nextStatus,
      ...(nextResolved ? { setResolvedAt: true } : { clearResolvedAt: true }),
    });
  };

  const handleDownload = () => {
    if (!imageUrl) return;
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = session.imageMeta.fileName || 'capture.webp';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopySummary = () => {
    const markdown = buildSessionMarkdownReport({ session, steps: trackedSteps, messages, t, formatDate });
    void navigator.clipboard?.writeText(markdown).then(() => {
      setSummaryCopied(true);
      setTimeout(() => setSummaryCopied(false), 2000);
    }).catch(() => {});
  };

  const handleExportMarkdown = () => {
    const markdown = buildSessionMarkdownReport({ session, steps: trackedSteps, messages, t, formatDate });
    downloadMarkdownFile(session.title, markdown);
  };

  const handleDelete = () => {
    deleteSession(session.id);
    navigate('/history');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <Link
            to="/history"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.nav.history}</span>
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-ink truncate">
            {session.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>{t.categories[session.category]}</span>
            <span aria-hidden="true">·</span>
            <span>{t.sources[session.source]}</span>
            <span aria-hidden="true">·</span>
            <span>{t.statuses[session.status]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatDate(session.createdAt)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {imageUrl && (
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={handleRunAnalysis}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {isAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : session.analysis ? (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isAnalyzing
                  ? t.workspace.reanalyzing
                  : session.analysis
                  ? t.workspace.reanalyze
                  : t.workspace.runAnalysis}
              </span>
            </button>
          )}
          {session.analysis && (
            <>
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap"
              >
                {summaryCopied ? (
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{summaryCopied ? t.workspace.copied : t.workspace.copySummary}</span>
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.workspace.exportMarkdown}</span>
              </button>
            </>
          )}
          {imageUrl && (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.common.download}</span>
            </button>
          )}
          {confirmDelete ? (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-lg bg-danger px-3 py-2 text-xs font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                {t.workspace.confirmDelete}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-surface-subtle transition-colors whitespace-nowrap"
              >
                {t.common.cancel}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-danger hover:bg-danger-soft transition-colors whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.workspace.deleteSession}</span>
            </button>
          )}
        </div>
      </div>

      {analysisError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{analysisError}</span>
        </div>
      )}

      {revisedBanner && (
        <div
          role="status"
          className="rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-ink"
        >
          {t.guided.revisedNotice}
        </div>
      )}

      {/* Screenshot preview + context */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-xl border border-line bg-surface overflow-hidden">
          {imageUrl ? (
            <div className="bg-surface-subtle/60 p-4 flex items-center justify-center">
              <img
                src={imageUrl}
                alt={session.title}
                className="max-h-[380px] w-auto rounded-lg object-contain border border-line bg-canvas"
              />
            </div>
          ) : (
            <div className="px-6 py-12 text-center text-sm text-ink-secondary">
              {t.workspace.noImageSaved}
            </div>
          )}

          <dl className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line border-t border-line text-xs">
            <div className="px-4 py-3">
              <dt className="text-ink-muted">{t.capture.preview.originalSize}</dt>
              <dd className="mt-1 font-mono font-medium text-ink tabular-nums">
                {formatBytes(session.imageMeta.originalSizeBytes)}
              </dd>
            </div>
            <div className="px-4 py-3">
              <dt className="text-ink-muted">{t.capture.preview.compressedSize}</dt>
              <dd className="mt-1 font-mono font-medium text-ink tabular-nums">
                {formatBytes(session.imageMeta.compressedSizeBytes)}
                {savings > 0 && <span className="ml-1.5 text-success">-{savings}%</span>}
              </dd>
            </div>
            <div className="px-4 py-3">
              <dt className="text-ink-muted">{t.capture.preview.dimensions}</dt>
              <dd className="mt-1 font-mono font-medium text-ink tabular-nums">
                {session.imageMeta.width} × {session.imageMeta.height}
              </dd>
            </div>
            <div className="px-4 py-3">
              <dt className="text-ink-muted">{t.capture.preview.format}</dt>
              <dd className="mt-1 font-mono font-medium text-ink uppercase">
                {session.imageMeta.mimeType.replace('image/', '')}
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-line bg-surface p-6 space-y-5">
          {isEditing ? (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="edit-title" className="block text-sm font-medium text-ink">
                  {t.capture.form.titleLabel}
                </label>
                <input
                  id="edit-title"
                  type="text"
                  maxLength={120}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="edit-category" className="block text-sm font-medium text-ink">
                  {t.capture.form.categoryLabel}
                </label>
                <select
                  id="edit-category"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as ProblemCategory)}
                  className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  {PROBLEM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t.categories[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="edit-desc" className="block text-sm font-medium text-ink">
                  {t.capture.form.descriptionLabel}
                </label>
                <textarea
                  id="edit-desc"
                  rows={4}
                  maxLength={2000}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full resize-y rounded-lg border border-line bg-canvas px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:bg-accent-hover transition-colors"
                >
                  {t.workspace.saveChanges}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="rounded-lg border border-line bg-surface-subtle px-4 py-2 text-xs font-medium text-ink hover:bg-surface-hover transition-colors"
                >
                  {t.common.cancel}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">{t.workspace.notesTitle}</h2>
                <button
                  type="button"
                  onClick={startEdit}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-hover transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.workspace.editDetails}</span>
                </button>
              </div>
              <p className="text-sm leading-relaxed text-ink-secondary whitespace-pre-wrap">
                {session.description || t.workspace.noDescription}
              </p>

              <div className="border-t border-line pt-4 space-y-2 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-ink-muted">{t.capture.form.aiLanguageLabel}</span>
                  <span className="font-medium text-ink">
                    {session.language === 'fr' ? t.common.french : t.common.english}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-ink-muted">{t.capture.preview.source}</span>
                  <span className="font-medium text-ink">{t.sources[session.source]}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-ink-muted">{t.dashboard.table.status}</span>
                  <span className="font-medium text-ink">{t.statuses[session.status]}</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Main analysis, guided resolution & contextual conversation */}
      {isAnalyzing ? (
        <div className="rounded-xl border border-line bg-surface px-6 py-14 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-accent" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-ink">{t.capture.form.analyzing}</p>
        </div>
      ) : session.analysis ? (
        <div className="space-y-6">
          {/* Interactive Guided Resolution + Follow-Up Conversation */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-7">
              <GuidedResolutionPanel
                steps={trackedSteps}
                currentIndex={currentStepIndex}
                sessionStatus={session.status}
                isBusy={isChatBusy}
                onSelectStep={handleSelectStep}
                onCompleteStep={handleCompleteStep}
                onStepAction={(action, note) =>
                  runChatTurn({ action, text: note, attachment: null })
                }
                onAttachVerificationScreenshot={handleAttachVerificationFile}
                onRestart={handleRestartProcedure}
                onToggleResolved={handleToggleResolved}
                feedbackSlot={<SessionFeedbackCard sessionId={session.id} />}
              />
            </div>

            <div className="xl:col-span-5">
              <SessionConversation
                messages={messages}
                ephemeralImages={ephemeralImages}
                isBusy={isChatBusy}
                error={chatError}
                onSendMessage={handleSendChatMessage}
              />
            </div>
          </div>

          {/* Structured Diagnosis Details */}
          <DiagnosisPanel analysis={session.analysis} meta={session.analysisMeta} />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface px-6 py-10 text-center space-y-3">
          <p className="text-sm text-ink-secondary max-w-lg mx-auto">
            {imageUrl ? t.capture.form.submitHint : t.workspace.noImageToAnalyze}
          </p>
          {imageUrl && (
            <button
              type="button"
              onClick={handleRunAnalysis}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover transition-colors"
            >
              <ScanLine className="h-4 w-4" aria-hidden="true" />
              <span>{t.workspace.runAnalysis}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

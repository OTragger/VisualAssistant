import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  HelpCircle,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { ChatAction } from '../../shared/analysisSchema';
import type { SessionStatus, TrackedStep } from '../../types';

interface GuidedResolutionPanelProps {
  steps: TrackedStep[];
  currentIndex: number;
  sessionStatus: SessionStatus;
  isBusy: boolean;
  onSelectStep: (index: number) => void;
  onCompleteStep: (index: number) => void;
  onStepAction: (action: ChatAction, note: string) => Promise<void>;
  onAttachVerificationScreenshot: (file: File) => Promise<void>;
  onRestart: () => void;
  onToggleResolved: () => void;
  feedbackSlot?: ReactNode;
}

export function GuidedResolutionPanel({
  steps,
  currentIndex,
  sessionStatus,
  isBusy,
  onSelectStep,
  onCompleteStep,
  onStepAction,
  onAttachVerificationScreenshot,
  onRestart,
  onToggleResolved,
  feedbackSlot,
}: GuidedResolutionPanelProps) {
  const { t } = useI18n();
  const [feedbackMode, setFeedbackMode] = useState<'blocked' | 'unexpected_result' | null>(null);
  const [feedbackText, setFeedbackText] = useState('');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [showOverview, setShowOverview] = useState(false);
  const [copiedStep, setCopiedStep] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const safeIndex = Math.max(0, Math.min(currentIndex, Math.max(0, steps.length - 1)));
  const activeStep = steps[safeIndex];
  const completedCount = steps.filter(
    (s) => s.status === 'completed' || s.status === 'verified'
  ).length;
  const allCompleted = steps.length > 0 && completedCount === steps.length;
  const progressPct = steps.length > 0 ? Math.round((completedCount / steps.length) * 100) : 0;

  const handleFeedbackSubmit = async () => {
    if (!feedbackMode) return;
    const mode = feedbackMode;
    const note = feedbackText.trim();
    setFeedbackMode(null);
    setFeedbackText('');
    await onStepAction(mode, note);
  };

  const handleScreenshotSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      await onAttachVerificationScreenshot(file);
    }
  };

  if (sessionStatus === 'resolved') {
    return (
      <section className="rounded-xl border border-success/30 bg-surface p-6 space-y-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 mt-0.5 shrink-0 text-success" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-ink">{t.guided.resolvedTitle}</h2>
            <p className="text-sm leading-relaxed text-ink-secondary">{t.guided.resolvedDesc}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onToggleResolved}
            className="rounded-lg border border-line bg-surface-subtle px-4 py-2 text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            {t.guided.reopenSession}
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.guided.restart}</span>
          </button>
        </div>
        {feedbackSlot && <div className="pt-2 border-t border-line">{feedbackSlot}</div>}
      </section>
    );
  }

  if (steps.length === 0 || !activeStep) {
    return (
      <section className="rounded-xl border border-line bg-surface p-6 space-y-3">
        <h2 className="text-base font-semibold text-ink">{t.guided.title}</h2>
        <p className="text-sm leading-relaxed text-ink-secondary">{t.guided.noSteps}</p>
        <div className="pt-1">
          <button
            type="button"
            onClick={onToggleResolved}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-4 py-2 text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.guided.resolveSession}</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-line bg-surface overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleScreenshotSelected}
        className="sr-only"
        aria-label={t.guided.verifyScreenshot}
      />

      {/* Header & progress bar */}
      <div className="border-b border-line px-6 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-ink">{t.guided.title}</h2>
            <p className="font-mono text-xs text-ink-muted tabular-nums">
              {t.guided.progressLabel}: {completedCount} {t.guided.stepOf} {steps.length} ({progressPct}%)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowOverview((prev) => !prev)}
              className="rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
            >
              {t.guided.stepsOverview}
            </button>
            {confirmRestart ? (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onRestart();
                    setConfirmRestart(false);
                  }}
                  className="rounded-lg bg-danger px-2.5 py-1.5 text-xs font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap"
                >
                  {t.guided.confirmRestart}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRestart(false)}
                  className="text-xs text-ink-muted hover:text-ink whitespace-nowrap"
                >
                  {t.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmRestart(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.guided.restart}</span>
              </button>
            )}
          </div>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
          <div
            className="h-full bg-accent transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
      </div>

      {/* Collapsible compact step index */}
      {showOverview && (
        <ol className="divide-y divide-line border-b border-line bg-surface-subtle/40 text-xs">
          {steps.map((step, idx) => {
            const isCurrent = idx === safeIndex;
            return (
              <li key={`${step.stepNumber}-${idx}`}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectStep(idx);
                    setShowOverview(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-6 py-2.5 text-left transition-colors ${
                    isCurrent
                      ? 'bg-accent-soft text-accent font-medium'
                      : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <span className="truncate">
                    <span className="font-mono mr-2 tabular-nums">
                      {String(step.stepNumber).padStart(2, '0')}.
                    </span>
                    {step.title}
                  </span>
                  <span className="shrink-0 text-ink-muted">
                    {t.guided.stepStatuses[step.status]}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {/* Active Step Body (ONE step at a time) */}
      <div className="p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-lg font-semibold tracking-tight text-ink">
            <span className="font-mono text-sm text-accent mr-2.5 tabular-nums">
              {String(activeStep.stepNumber).padStart(2, '0')}.
            </span>
            {activeStep.title}
          </h3>
          <span
            className={`text-xs font-medium ${
              activeStep.status === 'verified' || activeStep.status === 'completed'
                ? 'text-success'
                : activeStep.status === 'blocked'
                ? 'text-danger'
                : 'text-ink-muted'
            }`}
          >
            {t.guided.stepStatuses[activeStep.status]}
          </span>
        </div>

        <div className="flex items-start justify-between gap-3">
          <p className="text-[15px] leading-relaxed text-ink">{activeStep.instruction}</p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(activeStep.instruction).then(() => {
                setCopiedStep(true);
                setTimeout(() => setCopiedStep(false), 1800);
              }).catch(() => {});
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-line bg-surface-subtle px-2.5 text-xs text-ink-secondary hover:text-ink hover:bg-surface-hover transition-colors"
            title={t.guided.copyStep}
            aria-label={t.guided.copyStep}
          >
            {copiedStep ? (
              <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {copiedStep ? t.workspace.copied : t.workspace.copyText}
            </span>
          </button>
        </div>

        {activeStep.alternateExplanation && (
          <div className="rounded-lg border border-line bg-surface-subtle p-4 space-y-1">
            <p className="text-xs font-semibold text-accent">
              {t.guided.alternateExplanationLabel}
            </p>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {activeStep.alternateExplanation}
            </p>
          </div>
        )}

        <div className="space-y-1 text-sm">
          <p className="text-xs font-semibold text-ink-muted">
            {t.analysis.expectedResultLabel}
          </p>
          <p className="leading-relaxed text-ink-secondary">{activeStep.expectedResult}</p>
        </div>

        {activeStep.warning && (
          <div className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
            <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">{activeStep.warning}</p>
          </div>
        )}

        {activeStep.requiresScreenshotVerification &&
          activeStep.status !== 'verified' && (
            <div className="flex items-start gap-2.5 rounded-lg border border-line bg-surface-subtle px-4 py-3 text-xs text-ink-secondary">
              <Camera className="h-4 w-4 mt-0.5 shrink-0 text-accent" aria-hidden="true" />
              <p className="leading-relaxed">{t.guided.verificationHint}</p>
            </div>
          )}

        {/* Inline feedback composer for "I am blocked" or "Unexpected result" */}
        {feedbackMode && (
          <div className="rounded-lg border border-line-strong bg-canvas p-4 space-y-3">
            <p className="text-xs font-semibold text-ink">
              {feedbackMode === 'blocked' ? t.guided.blockedButton : t.guided.unexpectedResult}
            </p>
            <textarea
              rows={3}
              maxLength={1200}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder={t.guided.feedbackPlaceholder}
              className="w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={handleFeedbackSubmit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {isBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{t.guided.sendFeedback}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedbackMode(null);
                  setFeedbackText('');
                }}
                className="rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs font-medium text-ink hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        )}

        {/* Primary & secondary step actions */}
        <div className="pt-2 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onCompleteStep(safeIndex)}
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>{t.guided.markCompleted}</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-surface-hover disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>{t.guided.verifyScreenshot}</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => setFeedbackMode('blocked')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink-secondary hover:text-ink hover:bg-surface-subtle disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>{t.guided.blockedButton}</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onStepAction('explain_differently', '')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink-secondary hover:text-ink hover:bg-surface-subtle disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>{t.guided.explainDifferently}</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => setFeedbackMode('unexpected_result')}
            className="rounded-lg px-2.5 py-2 text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap"
          >
            {t.guided.unexpectedResult}
          </button>
        </div>

        {/* All-steps completed resolve banner */}
        {allCompleted && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-surface-subtle px-4 py-3">
            <p className="text-sm text-ink">{t.guided.allStepsCompleted}</p>
            <button
              type="button"
              onClick={onToggleResolved}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.guided.resolveSession}</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer Prev / Next navigation */}
      <div className="flex items-center justify-between gap-4 border-t border-line bg-surface-subtle/40 px-6 py-3">
        <button
          type="button"
          disabled={safeIndex === 0}
          onClick={() => onSelectStep(safeIndex - 1)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t.guided.previousStep}</span>
        </button>

        <span className="font-mono text-xs text-ink-muted tabular-nums">
          {safeIndex + 1} / {steps.length}
        </span>

        <button
          type="button"
          disabled={safeIndex >= steps.length - 1}
          onClick={() => onSelectStep(safeIndex + 1)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          <span>{t.guided.nextStep}</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

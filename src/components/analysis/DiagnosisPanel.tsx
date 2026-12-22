import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, HelpCircle, Info, ShieldAlert } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { AnalysisResult } from '../../shared/analysisSchema';
import type { AnalysisMeta } from '../../types';

interface DiagnosisPanelProps {
  analysis: AnalysisResult;
  meta?: AnalysisMeta;
  showStepsList?: boolean;
}

export function DiagnosisPanel({ analysis, meta, showStepsList = false }: DiagnosisPanelProps) {
  const { t } = useI18n();
  const [copiedSolution, setCopiedSolution] = useState(false);

  const confidenceColor =
    analysis.confidence === 'high'
      ? 'text-success'
      : analysis.confidence === 'medium'
      ? 'text-warning'
      : 'text-danger';

  const ConfidenceIcon =
    analysis.confidence === 'high'
      ? CheckCircle2
      : analysis.confidence === 'medium'
      ? Info
      : AlertTriangle;

  return (
    <div className="space-y-6">
      {/* Primary Diagnosis Card */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-ink">
              {t.analysis.diagnosisTitle}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>
                {t.analysis.environmentLabel} : <span className="text-ink-secondary">{analysis.environment}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.analysis.complexityLabel} :{' '}
                <span className="text-ink-secondary">
                  {t.analysis.complexityLevels[analysis.estimatedComplexity]}
                </span>
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-xs text-ink-muted">{t.analysis.confidenceLabel}</p>
            <p className={`mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold ${confidenceColor}`}>
              <ConfidenceIcon className="h-4 w-4" aria-hidden="true" />
              <span>{t.analysis.confidenceLevels[analysis.confidence]}</span>
            </p>
          </div>
        </div>

        <div className="space-y-4 border-t border-line pt-4">
          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-ink-muted">{t.analysis.situationLabel}</h3>
            <p className="text-sm leading-relaxed text-ink">{analysis.situationIdentified}</p>
          </div>

          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-ink-muted">{t.analysis.diagnosisTitle}</h3>
            <p className="text-sm leading-relaxed text-ink-secondary">{analysis.problemDiagnosis}</p>
          </div>

          <p className="text-xs text-ink-muted">{analysis.confidenceReason}</p>
        </div>
      </section>

      {/* Clarification prompt when confidence is low or more info is needed */}
      {(analysis.needsMoreInfo || analysis.confidence === 'low') && analysis.clarificationQuestion && (
        <section className="flex items-start gap-3 rounded-xl border border-warning/40 bg-surface-subtle p-5">
          <HelpCircle className="h-5 w-5 mt-0.5 shrink-0 text-warning" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-ink">{t.analysis.clarificationTitle}</h3>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {analysis.clarificationQuestion}
            </p>
          </div>
        </section>
      )}

      {/* Safety warnings */}
      {analysis.warnings.length > 0 && (
        <section className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-soft p-5">
          <ShieldAlert className="h-5 w-5 mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-danger">{t.analysis.warningsTitle}</h3>
            <ul className="space-y-1 text-sm text-ink list-disc list-inside">
              {analysis.warnings.map((warn, idx) => (
                <li key={idx} className="leading-relaxed">
                  {warn}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Facts vs Assumptions (clean 2-column hairline split, no nested cards) */}
      <section className="grid grid-cols-1 md:grid-cols-2 rounded-xl border border-line bg-surface divide-y md:divide-y-0 md:divide-x divide-line overflow-hidden">
        <div className="p-6 space-y-3">
          <h3 className="text-sm font-semibold text-ink">{t.analysis.factsTitle}</h3>
          {analysis.factsObserved.length > 0 ? (
            <ul className="space-y-2 text-sm text-ink-secondary list-disc list-inside">
              {analysis.factsObserved.map((fact, idx) => (
                <li key={idx} className="leading-relaxed">
                  {fact}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">{t.analysis.noFacts}</p>
          )}
        </div>

        <div className="p-6 space-y-3">
          <h3 className="text-sm font-semibold text-ink">{t.analysis.assumptionsTitle}</h3>
          {analysis.assumptions.length > 0 ? (
            <ul className="space-y-2 text-sm text-ink-secondary list-disc list-inside">
              {analysis.assumptions.map((item, idx) => (
                <li key={idx} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">{t.analysis.noAssumptions}</p>
          )}
        </div>
      </section>

      {/* Recommended solution */}
      <section className="rounded-xl border border-line bg-surface p-6 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">{t.analysis.recommendedSolutionTitle}</h3>
          <div className="flex items-center gap-3">
            {meta && (
              <span className="font-mono text-xs text-ink-muted shrink-0">
                {t.analysis.modelLabel}: {meta.model}
                {meta.cached ? ` · ${t.analysis.cachedNote}` : ''}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(analysis.recommendedSolution).then(() => {
                  setCopiedSolution(true);
                  setTimeout(() => setCopiedSolution(false), 1800);
                }).catch(() => {});
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-surface-subtle px-2.5 text-xs text-ink-secondary hover:text-ink hover:bg-surface-hover transition-colors shrink-0"
              aria-label={t.workspace.copyText}
            >
              {copiedSolution ? (
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedSolution ? t.workspace.copied : t.workspace.copyText}</span>
            </button>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-ink-secondary">{analysis.recommendedSolution}</p>
      </section>

      {/* Optional static resolution plan list */}
      {showStepsList && (
        <section className="rounded-xl border border-line bg-surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-6 py-4">
            <h3 className="text-sm font-semibold text-ink">{t.analysis.stepsTitle}</h3>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {analysis.steps.length}
            </span>
          </div>

          {analysis.steps.length === 0 ? (
            <div className="px-6 py-10 text-sm text-ink-secondary">{t.analysis.stepsEmpty}</div>
          ) : (
            <ol className="divide-y divide-line">
              {analysis.steps.map((step) => (
                <li key={step.stepNumber} className="px-6 py-5 space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-sm font-semibold text-ink">
                      <span className="font-mono text-xs text-accent mr-2 tabular-nums">
                        {String(step.stepNumber).padStart(2, '0')}.
                      </span>
                      {step.title}
                    </h4>
                    {step.requiresScreenshotVerification && (
                      <span className="text-xs text-ink-muted">
                        {t.analysis.verificationNeeded}
                      </span>
                    )}
                  </div>

                  <p className="text-sm leading-relaxed text-ink-secondary">{step.instruction}</p>

                  <p className="text-xs text-ink-muted">
                    <span className="font-medium text-ink-secondary">
                      {t.analysis.expectedResultLabel} :
                    </span>{' '}
                    {step.expectedResult}
                  </p>

                  {step.warning && (
                    <p className="inline-flex items-start gap-1.5 text-xs text-warning">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{step.warning}</span>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}

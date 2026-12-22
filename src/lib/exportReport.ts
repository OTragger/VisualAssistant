import type { Translations } from '../i18n/fr';
import type { SessionMessage, SessionRecord, TrackedStep } from '../types';

export function buildSessionMarkdownReport(params: {
  session: SessionRecord;
  steps: TrackedStep[];
  messages: SessionMessage[];
  t: Translations;
  formatDate: (iso: string) => string;
}): string {
  const { session, steps, messages, t, formatDate } = params;
  const lines: string[] = [];

  lines.push(`# ${session.title}`);
  lines.push('');
  lines.push(`- **${t.dashboard.table.category}:** ${t.categories[session.category]}`);
  lines.push(`- **${t.dashboard.table.status}:** ${t.statuses[session.status]}`);
  lines.push(`- **${t.dashboard.table.source}:** ${t.sources[session.source]}`);
  lines.push(`- **${t.dashboard.table.date}:** ${formatDate(session.createdAt)}`);
  if (session.resolvedAt) {
    lines.push(`- **${t.statuses.resolved}:** ${formatDate(session.resolvedAt)}`);
  }
  lines.push('');

  if (session.description) {
    lines.push(`## ${t.workspace.notesTitle}`);
    lines.push('');
    lines.push(session.description);
    lines.push('');
  }

  if (session.analysis) {
    const a = session.analysis;
    lines.push(`## ${t.analysis.diagnosisTitle}`);
    lines.push('');
    lines.push(`- **${t.analysis.environmentLabel}:** ${a.environment}`);
    lines.push(`- **${t.analysis.confidenceLabel}:** ${t.analysis.confidenceLevels[a.confidence]}`);
    lines.push(`- **${t.analysis.complexityLabel}:** ${t.analysis.complexityLevels[a.estimatedComplexity]}`);
    lines.push('');
    lines.push(`### ${t.analysis.situationLabel}`);
    lines.push('');
    lines.push(a.situationIdentified);
    lines.push('');
    lines.push(a.problemDiagnosis);
    lines.push('');

    if (a.factsObserved.length > 0) {
      lines.push(`### ${t.analysis.factsTitle}`);
      lines.push('');
      for (const fact of a.factsObserved) {
        lines.push(`- ${fact}`);
      }
      lines.push('');
    }

    if (a.assumptions.length > 0) {
      lines.push(`### ${t.analysis.assumptionsTitle}`);
      lines.push('');
      for (const item of a.assumptions) {
        lines.push(`- ${item}`);
      }
      lines.push('');
    }

    if (a.warnings.length > 0) {
      lines.push(`### ${t.analysis.warningsTitle}`);
      lines.push('');
      for (const warn of a.warnings) {
        lines.push(`- ${warn}`);
      }
      lines.push('');
    }

    lines.push(`### ${t.analysis.recommendedSolutionTitle}`);
    lines.push('');
    lines.push(a.recommendedSolution);
    lines.push('');
  }

  if (steps.length > 0) {
    lines.push(`## ${t.analysis.stepsTitle}`);
    lines.push('');
    for (const step of steps) {
      const statusLabel = t.guided.stepStatuses[step.status];
      lines.push(`${step.stepNumber}. **${step.title}** — _${statusLabel}_`);
      lines.push(`   ${step.instruction}`);
      lines.push(`   - **${t.analysis.expectedResultLabel}:** ${step.expectedResult}`);
      if (step.alternateExplanation) {
        lines.push(`   - **${t.guided.alternateExplanationLabel}:** ${step.alternateExplanation}`);
      }
      if (step.warning) {
        lines.push(`   - **${t.analysis.warningsTitle}:** ${step.warning}`);
      }
    }
    lines.push('');
  }

  if (messages.length > 0) {
    lines.push(`## ${t.chat.title}`);
    lines.push('');
    for (const msg of messages) {
      const speaker = msg.role === 'user' ? t.chat.userLabel : t.chat.assistantLabel;
      lines.push(`**${speaker}** (${formatDate(msg.createdAt)}):`);
      if (msg.verificationStatus) {
        lines.push(`_${t.chat.verificationStatuses[msg.verificationStatus]}_`);
      }
      if (msg.content) {
        lines.push(msg.content);
      }
      if (msg.hadImage) {
        lines.push(`(${t.chat.imageAttached})`);
      }
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}

export function downloadMarkdownFile(fileName: string, content: string): void {
  const safeName =
    fileName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'visual-assistant-report';
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

import type {
  AnalysisResult,
  ChatAction,
  RecommendedNextAction,
  ResolutionStep,
  VerificationStatus,
} from '../shared/analysisSchema';

export type Language = 'fr' | 'en';
export type ThemeMode = 'dark' | 'light';

export type ProblemCategory =
  | 'computer_os'
  | 'software_config'
  | 'web_dev'
  | 'smartphone'
  | 'websites'
  | 'network_server'
  | 'pro_software'
  | 'interface_nav'
  | 'other';

export type SessionStatus = 'draft' | 'active' | 'resolved';

export type CaptureSource = 'upload' | 'screen' | 'clipboard';

export type StepStatus = 'pending' | 'completed' | 'verified' | 'blocked';

export interface TrackedStep extends ResolutionStep {
  status: StepStatus;
  alternateExplanation?: string;
  userNote?: string;
  updatedAt?: string;
}

export interface SessionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  action?: ChatAction;
  createdAt: string;
  /** In-memory image key or optional saved dataUrl if privacy allows */
  imageKey?: string;
  hadImage?: boolean;
  verificationStatus?: VerificationStatus;
  factsObserved?: string[];
  recommendedNextAction?: RecommendedNextAction;
  needsScreenshot?: boolean;
}

export interface CapturedImageData {
  id: string;
  fileName: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  source: CaptureSource;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  /** Temporary in-memory or optional persisted data URL (respects retention setting) */
  dataUrl: string;
  capturedAt: string;
}

export interface AnalysisMeta {
  model: string;
  cached: boolean;
  analyzedAt: string;
}

export interface SessionRecord {
  id: string;
  title: string;
  description: string;
  category: ProblemCategory;
  status: SessionStatus;
  source: CaptureSource;
  language: Language;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  /** Metadata only unless user opted in to retaining screenshots locally */
  imageMeta: {
    fileName: string;
    mimeType: string;
    originalSizeBytes: number;
    compressedSizeBytes: number;
    width: number;
    height: number;
  };
  /** Optional preview image kept only when saveScreenshots is enabled */
  previewDataUrl?: string;
  /** Validated structured diagnosis returned by Gemini */
  analysis?: AnalysisResult;
  analysisMeta?: AnalysisMeta;
  /** Interactive guided resolution steps & active index */
  steps?: TrackedStep[];
  currentStepIndex?: number;
  /** Contextual follow-up messages and rolling summary for token control */
  messages?: SessionMessage[];
  conversationSummary?: string;
}

export interface PrivacySettings {
  saveScreenshotsLocally: boolean;
  stripMetadataOnCapture: boolean;
}

export const PROBLEM_CATEGORIES: ProblemCategory[] = [
  'computer_os',
  'software_config',
  'web_dev',
  'smartphone',
  'websites',
  'network_server',
  'pro_software',
  'interface_nav',
  'other',
];

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

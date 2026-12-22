import { z } from 'zod';

export const ProblemCategorySchema = z.enum([
  'computer_os',
  'software_config',
  'web_dev',
  'smartphone',
  'websites',
  'network_server',
  'pro_software',
  'interface_nav',
  'other',
]);

export const ConfidenceLevelSchema = z.enum(['high', 'medium', 'low']);
export const ComplexityLevelSchema = z.enum(['simple', 'moderate', 'advanced']);
export const AllowedMimeTypeSchema = z.enum(['image/png', 'image/jpeg', 'image/webp']);
export const LanguageSchema = z.enum(['fr', 'en']);

export const AnalyzeRequestSchema = z.object({
  imageBase64: z.string().min(16, 'Image payload is required').max(7_500_000, 'Image payload exceeds size limit'),
  mimeType: AllowedMimeTypeSchema,
  description: z.string().max(2000).optional().default(''),
  category: ProblemCategorySchema.optional(),
  language: LanguageSchema.default('fr'),
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const ResolutionStepSchema = z.object({
  stepNumber: z.number().int().min(1).max(20),
  title: z.string().min(1).max(160),
  instruction: z.string().min(1).max(1200),
  expectedResult: z.string().min(1).max(600),
  warning: z.string().max(500).optional(),
  requiresScreenshotVerification: z.boolean(),
});

export const AnalysisResultSchema = z.object({
  title: z.string().min(1).max(140),
  situationIdentified: z.string().min(1).max(800),
  environment: z.string().min(1).max(200),
  category: ProblemCategorySchema,
  problemDiagnosis: z.string().min(1).max(1200),
  confidence: ConfidenceLevelSchema,
  confidenceReason: z.string().min(1).max(400),
  needsMoreInfo: z.boolean(),
  clarificationQuestion: z.string().max(500).optional(),
  factsObserved: z.array(z.string().min(1).max(400)).max(10),
  assumptions: z.array(z.string().min(1).max(400)).max(8),
  recommendedSolution: z.string().min(1).max(1000),
  estimatedComplexity: ComplexityLevelSchema,
  warnings: z.array(z.string().min(1).max(400)).max(6),
  steps: z.array(ResolutionStepSchema).max(12),
});

export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;
export type ResolutionStep = z.infer<typeof ResolutionStepSchema>;
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;
export type ComplexityLevel = z.infer<typeof ComplexityLevelSchema>;

/**
 * JSON Schema passed to Gemini Interactions API response_format.
 * Strictly mirrors AnalysisResultSchema using lowercase JSON Schema types.
 */
export const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short descriptive title for the visual issue.' },
    situationIdentified: {
      type: 'string',
      description: 'Concise summary of what is visibly shown on the screenshot.',
    },
    environment: {
      type: 'string',
      description: 'Likely operating system, application, browser, or tool visible (or unknown).',
    },
    category: {
      type: 'string',
      enum: [
        'computer_os',
        'software_config',
        'web_dev',
        'smartphone',
        'websites',
        'network_server',
        'pro_software',
        'interface_nav',
        'other',
      ],
    },
    problemDiagnosis: {
      type: 'string',
      description: 'Clear, accessible explanation of the likely problem distinguishing facts from hypotheses.',
    },
    confidence: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
    },
    confidenceReason: {
      type: 'string',
      description: 'Short justification for the confidence level based solely on visible evidence.',
    },
    needsMoreInfo: {
      type: 'boolean',
      description: 'True when the image is unclear or lacks details needed for a reliable fix.',
    },
    clarificationQuestion: {
      type: 'string',
      description: 'A single focused question asking for missing information when confidence is low or needsMoreInfo is true.',
    },
    factsObserved: {
      type: 'array',
      items: { type: 'string' },
      description: 'Strictly factual visual elements directly observed in the image.',
    },
    assumptions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Hypotheses or assumptions that are not directly proven by the image.',
    },
    recommendedSolution: {
      type: 'string',
      description: 'High-level, safe, reversible strategy recommended to resolve the issue.',
    },
    estimatedComplexity: {
      type: 'string',
      enum: ['simple', 'moderate', 'advanced'],
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Safety warnings for potentially destructive, sensitive, or irreversible actions.',
    },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stepNumber: { type: 'integer' },
          title: { type: 'string' },
          instruction: { type: 'string' },
          expectedResult: { type: 'string' },
          warning: { type: 'string' },
          requiresScreenshotVerification: { type: 'boolean' },
        },
        required: [
          'stepNumber',
          'title',
          'instruction',
          'expectedResult',
          'requiresScreenshotVerification',
        ],
      },
      description: 'Ordered resolution steps. Provide an empty array if confidence is low and more information is required first.',
    },
  },
  required: [
    'title',
    'situationIdentified',
    'environment',
    'category',
    'problemDiagnosis',
    'confidence',
    'confidenceReason',
    'needsMoreInfo',
    'factsObserved',
    'assumptions',
    'recommendedSolution',
    'estimatedComplexity',
    'warnings',
    'steps',
  ],
} as const;

export const ChatActionSchema = z.enum([
  'message',
  'explain_differently',
  'blocked',
  'unexpected_result',
  'verify_screenshot',
]);
export type ChatAction = z.infer<typeof ChatActionSchema>;

export const VerificationStatusSchema = z.enum([
  'succeeded',
  'partial',
  'not_changed',
  'new_issue',
  'unclear',
]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const RecommendedNextActionSchema = z.enum([
  'advance_step',
  'retry_step',
  'revise_steps',
  'ask_clarification',
  'mark_resolved',
  'continue',
]);
export type RecommendedNextAction = z.infer<typeof RecommendedNextActionSchema>;

export const ContextMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(2000),
  hadImage: z.boolean().optional(),
});

export const ChatRequestSchema = z.object({
  action: ChatActionSchema.default('message'),
  message: z.string().max(2000).default(''),
  language: LanguageSchema.default('fr'),
  imageBase64: z.string().min(16).max(7_500_000).optional(),
  mimeType: AllowedMimeTypeSchema.optional(),
  sessionContext: z.object({
    title: z.string().max(200),
    environment: z.string().max(200),
    situationIdentified: z.string().max(800),
    problemDiagnosis: z.string().max(1200),
    recommendedSolution: z.string().max(1000),
    confidence: ConfidenceLevelSchema,
  }),
  steps: z.array(
    z.object({
      stepNumber: z.number().int().min(1).max(20),
      title: z.string().max(160),
      instruction: z.string().max(1200),
      expectedResult: z.string().max(600),
      status: z.enum(['pending', 'completed', 'verified', 'blocked']),
    })
  ).max(12),
  currentStepNumber: z.number().int().min(1).max(20).optional(),
  conversationSummary: z.string().max(1500).optional(),
  recentMessages: z.array(ContextMessageSchema).max(12).default([]),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const ChatResponseSchema = z.object({
  reply: z.string().min(1).max(2500),
  verificationStatus: VerificationStatusSchema.optional(),
  factsObserved: z.array(z.string().min(1).max(400)).max(8).default([]),
  recommendedNextAction: RecommendedNextActionSchema,
  alternateExplanation: z.string().max(1500).optional(),
  revisedSteps: z.array(ResolutionStepSchema).max(12).optional(),
  updatedSummary: z.string().max(1500).optional(),
  needsScreenshot: z.boolean().default(false),
});

export type ChatResponse = z.infer<typeof ChatResponseSchema>;

export const CHAT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Clear, helpful response in the requested language answering the user or explaining the visual verification result.',
    },
    verificationStatus: {
      type: 'string',
      enum: ['succeeded', 'partial', 'not_changed', 'new_issue', 'unclear'],
      description: 'Only set when a new screenshot was provided for verification.',
    },
    factsObserved: {
      type: 'array',
      items: { type: 'string' },
      description: 'Strictly factual observations seen in the new screenshot (empty if no screenshot attached).',
    },
    recommendedNextAction: {
      type: 'string',
      enum: ['advance_step', 'retry_step', 'revise_steps', 'ask_clarification', 'mark_resolved', 'continue'],
    },
    alternateExplanation: {
      type: 'string',
      description: 'When action is explain_differently, provide a simpler rewritten instruction for the active step.',
    },
    revisedSteps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stepNumber: { type: 'integer' },
          title: { type: 'string' },
          instruction: { type: 'string' },
          expectedResult: { type: 'string' },
          warning: { type: 'string' },
          requiresScreenshotVerification: { type: 'boolean' },
        },
        required: [
          'stepNumber',
          'title',
          'instruction',
          'expectedResult',
          'requiresScreenshotVerification',
        ],
      },
      description: 'Provide only when the troubleshooting plan needs to be revised or replaced due to a block, unexpected result, or new issue.',
    },
    updatedSummary: {
      type: 'string',
      description: 'Optional concise rolling summary of key facts and progress so far (<= 250 words) to keep future context compact.',
    },
    needsScreenshot: {
      type: 'boolean',
      description: 'True when visual verification with another screenshot is recommended.',
    },
  },
  required: ['reply', 'factsObserved', 'recommendedNextAction', 'needsScreenshot'],
} as const;


import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { AnalysisResult } from '../shared/analysisSchema';
import type {
  AnalysisMeta,
  Language,
  ProblemCategory,
  SessionMessage,
  SessionRecord,
  SessionStatus,
  ThemeMode,
  TrackedStep,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        // Preserve FieldValue sentinels (like serverTimestamp / deleteField) untouched
        if (v !== null && typeof v === 'object' && '_methodName' in (v as object)) {
          out[k] = v;
        } else {
          out[k] = stripUndefined(v);
        }
      }
    }
    return out as T;
  }
  return value;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || `id-${Date.now()}`;
}

export function stepDocId(stepNumber: number): string {
  return `step-${String(stepNumber).padStart(2, '0')}`;
}

function buildCleanImageMeta(meta: SessionRecord['imageMeta']) {
  const mimeType =
    meta.mimeType === 'image/png' || meta.mimeType === 'image/jpeg' || meta.mimeType === 'image/webp'
      ? meta.mimeType
      : 'image/webp';
  return {
    fileName: (meta.fileName || 'capture.webp').slice(0, 255),
    mimeType,
    originalSizeBytes: Math.max(0, Math.round(meta.originalSizeBytes || 0)),
    compressedSizeBytes: Math.max(0, Math.round(meta.compressedSizeBytes || 0)),
    width: Math.max(1, Math.min(10000, Math.round(meta.width || 1))),
    height: Math.max(1, Math.min(10000, Math.round(meta.height || 1))),
  };
}

function buildCleanAnalysis(analysis: AnalysisResult) {
  const clean: Record<string, unknown> = {
    title: analysis.title.slice(0, 200),
    situationIdentified: analysis.situationIdentified.slice(0, 1000),
    environment: analysis.environment.slice(0, 250),
    category: analysis.category,
    problemDiagnosis: analysis.problemDiagnosis.slice(0, 1500),
    confidence: analysis.confidence,
    confidenceReason: analysis.confidenceReason.slice(0, 500),
    needsMoreInfo: Boolean(analysis.needsMoreInfo),
    factsObserved: analysis.factsObserved.slice(0, 10).map((f) => f.slice(0, 400)),
    assumptions: analysis.assumptions.slice(0, 8).map((a) => a.slice(0, 400)),
    recommendedSolution: analysis.recommendedSolution.slice(0, 1200),
    estimatedComplexity: analysis.estimatedComplexity,
    warnings: analysis.warnings.slice(0, 6).map((w) => w.slice(0, 400)),
    steps: analysis.steps.slice(0, 12).map((s) =>
      stripUndefined({
        stepNumber: s.stepNumber,
        title: s.title.slice(0, 200),
        instruction: s.instruction.slice(0, 1500),
        expectedResult: s.expectedResult.slice(0, 800),
        ...(s.warning ? { warning: s.warning.slice(0, 600) } : {}),
        requiresScreenshotVerification: Boolean(s.requiresScreenshotVerification),
      })
    ),
  };
  if (analysis.clarificationQuestion) {
    clean.clarificationQuestion = analysis.clarificationQuestion.slice(0, 600);
  }
  return clean;
}

export interface StoredUserPreferences {
  uiLanguage: Language;
  aiLanguage: Language;
  theme: ThemeMode;
}

export async function syncUserProfileOnLogin(
  user: User,
  defaults: StoredUserPreferences
): Promise<StoredUserPreferences> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const prefs: StoredUserPreferences = {
        uiLanguage: data.uiLanguage === 'en' ? 'en' : 'fr',
        aiLanguage: data.aiLanguage === 'en' ? 'en' : 'fr',
        theme: data.theme === 'light' ? 'light' : 'dark',
      };
      await updateDoc(ref, {
        displayName: (user.displayName || '').slice(0, 120),
        email: (user.email || '').slice(0, 254),
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
        updatedAt: serverTimestamp(),
      });
      return prefs;
    }

    await setDoc(ref, {
      uid: user.uid,
      displayName: (user.displayName || '').slice(0, 120),
      email: (user.email || '').slice(0, 254),
      ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
      uiLanguage: defaults.uiLanguage,
      aiLanguage: defaults.aiLanguage,
      theme: defaults.theme,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return defaults;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserPreferences(
  uid: string,
  patch: Partial<StoredUserPreferences>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...stripUndefined(patch),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserSessions(uid: string): Promise<SessionRecord[]> {
  const path = 'sessions';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const records: SessionRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        description: String(data.description ?? ''),
        category: data.category as ProblemCategory,
        status: data.status as SessionStatus,
        source: data.source,
        language: data.language === 'en' ? 'en' : 'fr',
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
        ...(data.resolvedAt ? { resolvedAt: toIsoString(data.resolvedAt) } : {}),
        imageMeta: data.imageMeta,
        ...(data.analysis ? { analysis: data.analysis as AnalysisResult } : {}),
        ...(data.analysisMeta ? { analysisMeta: data.analysisMeta as AnalysisMeta } : {}),
        currentStepIndex: typeof data.currentStepIndex === 'number' ? data.currentStepIndex : 0,
        ...(data.conversationSummary ? { conversationSummary: String(data.conversationSummary) } : {}),
      };
    });
    records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadSessionDetails(
  uid: string,
  sessionId: string
): Promise<{ steps: TrackedStep[]; messages: SessionMessage[] }> {
  const stepsPath = `sessions/${sessionId}/steps`;
  const msgsPath = `sessions/${sessionId}/messages`;
  try {
    const [stepsSnap, msgsSnap] = await Promise.all([
      getDocs(query(collection(db, stepsPath), where('userId', '==', uid), limit(25))),
      getDocs(query(collection(db, msgsPath), where('userId', '==', uid), limit(100))),
    ]);

    const steps: TrackedStep[] = stepsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          stepNumber: Number(data.stepNumber),
          title: String(data.title ?? ''),
          instruction: String(data.instruction ?? ''),
          expectedResult: String(data.expectedResult ?? ''),
          ...(data.warning ? { warning: String(data.warning) } : {}),
          requiresScreenshotVerification: Boolean(data.requiresScreenshotVerification),
          status: data.status as TrackedStep['status'],
          ...(data.alternateExplanation ? { alternateExplanation: String(data.alternateExplanation) } : {}),
          ...(data.userNote ? { userNote: String(data.userNote) } : {}),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.stepNumber - b.stepNumber);

    const messages: SessionMessage[] = msgsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          role: data.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          content: String(data.content ?? ''),
          ...(data.action ? { action: data.action } : {}),
          createdAt: toIsoString(data.createdAt),
          hadImage: Boolean(data.hadImage),
          ...(data.verificationStatus ? { verificationStatus: data.verificationStatus } : {}),
          ...(Array.isArray(data.factsObserved) ? { factsObserved: data.factsObserved as string[] } : {}),
          ...(data.recommendedNextAction ? { recommendedNextAction: data.recommendedNextAction } : {}),
          needsScreenshot: Boolean(data.needsScreenshot),
        };
      })
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    return { steps, messages };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, stepsPath);
  }
}

export async function createSessionDoc(uid: string, record: SessionRecord): Promise<void> {
  const safeId = sanitizeId(record.id);
  const path = `sessions/${safeId}`;
  try {
    const batch = writeBatch(db);
    const sessionRef = doc(db, 'sessions', safeId);

    const docPayload: Record<string, unknown> = {
      id: safeId,
      userId: uid,
      title: (record.title || 'Capture').slice(0, 200),
      description: (record.description || '').slice(0, 2000),
      category: record.category,
      status: record.status,
      source: record.source,
      language: record.language,
      currentStepIndex: Math.max(0, Math.min(20, Math.round(record.currentStepIndex ?? 0))),
      imageMeta: buildCleanImageMeta(record.imageMeta),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (record.analysis) {
      docPayload.analysis = buildCleanAnalysis(record.analysis);
    }
    if (record.analysisMeta) {
      docPayload.analysisMeta = {
        model: record.analysisMeta.model.slice(0, 120),
        cached: Boolean(record.analysisMeta.cached),
        analyzedAt: record.analysisMeta.analyzedAt.slice(0, 64),
      };
    }

    batch.set(sessionRef, docPayload);

    if (record.steps && record.steps.length > 0) {
      for (const step of record.steps.slice(0, 12)) {
        const sRef = doc(db, 'sessions', safeId, 'steps', stepDocId(step.stepNumber));
        batch.set(
          sRef,
          stripUndefined({
            userId: uid,
            stepNumber: step.stepNumber,
            title: step.title.slice(0, 200),
            instruction: step.instruction.slice(0, 1500),
            expectedResult: step.expectedResult.slice(0, 800),
            ...(step.warning ? { warning: step.warning.slice(0, 600) } : {}),
            requiresScreenshotVerification: Boolean(step.requiresScreenshotVerification),
            status: step.status,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function attachAnalysisDoc(
  uid: string,
  sessionId: string,
  title: string,
  analysis: AnalysisResult,
  meta: AnalysisMeta,
  steps: TrackedStep[]
): Promise<void> {
  const safeId = sanitizeId(sessionId);
  const path = `sessions/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'sessions', safeId), {
      title: (title || analysis.title).slice(0, 200),
      category: analysis.category,
      status: 'active',
      analysis: buildCleanAnalysis(analysis),
      analysisMeta: {
        model: meta.model.slice(0, 120),
        cached: Boolean(meta.cached),
        analyzedAt: meta.analyzedAt.slice(0, 64),
      },
      currentStepIndex: 0,
      updatedAt: serverTimestamp(),
    });

    const existingSteps = await getDocs(
      query(collection(db, 'sessions', safeId, 'steps'), where('userId', '==', uid), limit(25))
    );
    existingSteps.docs.forEach((d) => batch.delete(d.ref));

    for (const step of steps.slice(0, 12)) {
      const sRef = doc(db, 'sessions', safeId, 'steps', stepDocId(step.stepNumber));
      batch.set(
        sRef,
        stripUndefined({
          userId: uid,
          stepNumber: step.stepNumber,
          title: step.title.slice(0, 200),
          instruction: step.instruction.slice(0, 1500),
          expectedResult: step.expectedResult.slice(0, 800),
          ...(step.warning ? { warning: step.warning.slice(0, 600) } : {}),
          requiresScreenshotVerification: Boolean(step.requiresScreenshotVerification),
          status: step.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSessionDetailsDoc(
  sessionId: string,
  patch: { title: string; description: string; category: ProblemCategory }
): Promise<void> {
  const safeId = sanitizeId(sessionId);
  const path = `sessions/${safeId}`;
  try {
    await updateDoc(doc(db, 'sessions', safeId), {
      title: patch.title.slice(0, 200),
      description: patch.description.slice(0, 2000),
      category: patch.category,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSessionProgressDoc(
  sessionId: string,
  patch: {
    status?: SessionStatus;
    currentStepIndex?: number;
    conversationSummary?: string;
    clearResolvedAt?: boolean;
    setResolvedAt?: boolean;
  }
): Promise<void> {
  const safeId = sanitizeId(sessionId);
  const path = `sessions/${safeId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.status) payload.status = patch.status;
    if (typeof patch.currentStepIndex === 'number') {
      payload.currentStepIndex = Math.max(0, Math.min(20, Math.round(patch.currentStepIndex)));
    }
    if (typeof patch.conversationSummary === 'string') {
      payload.conversationSummary = patch.conversationSummary.slice(0, 1500);
    }
    if (patch.setResolvedAt) payload.resolvedAt = serverTimestamp();
    if (patch.clearResolvedAt) payload.resolvedAt = deleteField();

    await updateDoc(doc(db, 'sessions', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateStepDoc(
  sessionId: string,
  step: TrackedStep
): Promise<void> {
  const safeId = sanitizeId(sessionId);
  const sId = stepDocId(step.stepNumber);
  const path = `sessions/${safeId}/steps/${sId}`;
  try {
    const payload: Record<string, unknown> = {
      status: step.status,
      updatedAt: serverTimestamp(),
    };
    if (step.alternateExplanation !== undefined) {
      payload.alternateExplanation = step.alternateExplanation
        ? step.alternateExplanation.slice(0, 1500)
        : deleteField();
    }
    if (step.userNote !== undefined) {
      payload.userNote = step.userNote ? step.userNote.slice(0, 1200) : deleteField();
    }
    await updateDoc(doc(db, 'sessions', safeId, 'steps', sId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function replaceStepsBatch(
  uid: string,
  sessionId: string,
  newSteps: TrackedStep[]
): Promise<void> {
  const safeId = sanitizeId(sessionId);
  const path = `sessions/${safeId}/steps`;
  try {
    const existing = await getDocs(
      query(collection(db, path), where('userId', '==', uid), limit(25))
    );
    const batch = writeBatch(db);
    existing.docs.forEach((d) => batch.delete(d.ref));
    for (const step of newSteps.slice(0, 12)) {
      const ref = doc(db, path, stepDocId(step.stepNumber));
      batch.set(
        ref,
        stripUndefined({
          userId: uid,
          stepNumber: step.stepNumber,
          title: step.title.slice(0, 200),
          instruction: step.instruction.slice(0, 1500),
          expectedResult: step.expectedResult.slice(0, 800),
          ...(step.warning ? { warning: step.warning.slice(0, 600) } : {}),
          requiresScreenshotVerification: Boolean(step.requiresScreenshotVerification),
          status: step.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addMessageDoc(
  uid: string,
  sessionId: string,
  msg: SessionMessage
): Promise<void> {
  const safeSessionId = sanitizeId(sessionId);
  const safeMsgId = sanitizeId(msg.id);
  const path = `sessions/${safeSessionId}/messages/${safeMsgId}`;
  try {
    await setDoc(
      doc(db, 'sessions', safeSessionId, 'messages', safeMsgId),
      stripUndefined({
        userId: uid,
        role: msg.role,
        content: msg.content.slice(0, 3000),
        ...(msg.action ? { action: msg.action } : {}),
        hadImage: Boolean(msg.hadImage),
        ...(msg.verificationStatus ? { verificationStatus: msg.verificationStatus } : {}),
        ...(msg.factsObserved && msg.factsObserved.length > 0
          ? { factsObserved: msg.factsObserved.slice(0, 8).map((f) => f.slice(0, 400)) }
          : {}),
        ...(msg.recommendedNextAction ? { recommendedNextAction: msg.recommendedNextAction } : {}),
        needsScreenshot: Boolean(msg.needsScreenshot),
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSessionCascade(uid: string, sessionId: string): Promise<void> {
  const safeId = sanitizeId(sessionId);
  const path = `sessions/${safeId}`;
  try {
    const [stepsSnap, msgsSnap] = await Promise.all([
      getDocs(query(collection(db, `${path}/steps`), where('userId', '==', uid), limit(50))),
      getDocs(query(collection(db, `${path}/messages`), where('userId', '==', uid), limit(200))),
    ]);

    const batch = writeBatch(db);
    stepsSnap.docs.forEach((d) => batch.delete(d.ref));
    msgsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'sessions', safeId));
    await batch.commit();
  } catch (error) {
    // Fallback single delete if subcollections already empty
    try {
      await deleteDoc(doc(db, 'sessions', safeId));
    } catch {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
}

export async function submitFeedbackDoc(
  uid: string,
  feedback: { sessionId?: string; rating: number; comment: string }
): Promise<void> {
  const feedbackId = sanitizeId(`fb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const path = `feedback/${feedbackId}`;
  try {
    await setDoc(doc(db, 'feedback', feedbackId), {
      userId: uid,
      ...(feedback.sessionId ? { sessionId: sanitizeId(feedback.sessionId) } : {}),
      rating: Math.max(1, Math.min(5, Math.round(feedback.rating))),
      comment: feedback.comment.slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

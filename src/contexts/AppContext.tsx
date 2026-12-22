import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useI18n } from '../i18n';
import {
  addMessageDoc,
  attachAnalysisDoc,
  createSessionDoc,
  deleteSessionCascade,
  listUserSessions,
  loadSessionDetails,
  replaceStepsBatch,
  saveUserPreferences,
  syncUserProfileOnLogin,
  updateSessionDetailsDoc,
  updateSessionProgressDoc,
  updateStepDoc,
} from '../lib/firestoreRepo';
import type { AnalysisResult } from '../shared/analysisSchema';
import type {
  AnalysisMeta,
  CapturedImageData,
  Language,
  PrivacySettings,
  ProblemCategory,
  SessionMessage,
  SessionRecord,
  SessionStatus,
  ThemeMode,
  TrackedStep,
} from '../types';
import { useAuth } from './AuthContext';

const THEME_KEY = 'va_theme';
const PRIVACY_KEY = 'va_privacy_v1';

const DEFAULT_PRIVACY: PrivacySettings = {
  saveScreenshotsLocally: false,
  stripMetadataOnCapture: true,
};

export interface SessionProgressPatch {
  status?: SessionStatus;
  currentStepIndex?: number;
  conversationSummary?: string;
  clearResolvedAt?: boolean;
  setResolvedAt?: boolean;
}

interface AppContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  privacy: PrivacySettings;
  updatePrivacy: (patch: Partial<PrivacySettings>) => void;
  sessions: SessionRecord[];
  isSyncing: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  /** Temporary in-memory image cache for the current tab (never saved to Firestore) */
  ephemeralImages: Record<string, string>;
  createSession: (params: {
    title: string;
    description: string;
    category: ProblemCategory;
    language: Language;
    image: CapturedImageData;
    analysis?: AnalysisResult;
    analysisMeta?: AnalysisMeta;
  }) => SessionRecord;
  attachAnalysis: (id: string, analysis: AnalysisResult, meta: AnalysisMeta) => void;
  updateSessionState: (id: string, updater: (session: SessionRecord) => SessionRecord) => void;
  registerEphemeralImage: (key: string, dataUrl: string) => void;
  updateSession: (
    id: string,
    patch: Partial<Pick<SessionRecord, 'title' | 'description' | 'category'>>
  ) => void;
  deleteSession: (id: string) => void;
  clearAllSessions: () => void;
  loadSessionDetailsIfNeeded: (sessionId: string) => Promise<void>;
  persistStepUpdate: (sessionId: string, step: TrackedStep) => void;
  persistStepsReplacement: (sessionId: string, steps: TrackedStep[]) => void;
  persistSessionProgress: (sessionId: string, patch: SessionProgressPatch) => void;
  persistMessage: (sessionId: string, msg: SessionMessage) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function readTheme(): ThemeMode {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // ignore
  }
  return 'dark';
}

function readPrivacy(): PrivacySettings {
  try {
    const raw = localStorage.getItem(PRIVACY_KEY);
    if (!raw) return DEFAULT_PRIVACY;
    const parsed = JSON.parse(raw) as Partial<PrivacySettings>;
    return {
      saveScreenshotsLocally: Boolean(parsed.saveScreenshotsLocally),
      stripMetadataOnCapture: parsed.stripMetadataOnCapture !== false,
    };
  } catch {
    return DEFAULT_PRIVACY;
  }
}

function makeSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { user, authReady, isVerified } = useAuth();
  const { uiLanguage, aiLanguage, setUiLanguage, setAiLanguage } = useI18n();

  const [theme, setThemeState] = useState<ThemeMode>(readTheme);
  const [privacy, setPrivacy] = useState<PrivacySettings>(readPrivacy);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [ephemeralImages, setEphemeralImages] = useState<Record<string, string>>({});
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const hydratedUidRef = useRef<string | null>(null);
  const lastSavedPrefsRef = useRef<{
    uiLanguage: Language;
    aiLanguage: Language;
    theme: ThemeMode;
  } | null>(null);
  const loadedDetailIdsRef = useRef<Set<string>>(new Set());
  const loadingDetailIdsRef = useRef<Set<string>>(new Set());
  const sessionsRef = useRef<SessionRecord[]>([]);
  sessionsRef.current = sessions;

  const currentPrefsRef = useRef({ uiLanguage, aiLanguage, theme });
  currentPrefsRef.current = { uiLanguage, aiLanguage, theme };

  const activeUid = authReady && user && isVerified ? user.uid : null;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Hydrate profile preferences and sessions from Firestore on verified login; clear on logout
  useEffect(() => {
    if (!authReady) return;

    if (!user || !isVerified) {
      hydratedUidRef.current = null;
      lastSavedPrefsRef.current = null;
      loadedDetailIdsRef.current.clear();
      loadingDetailIdsRef.current.clear();
      setSessions([]);
      setEphemeralImages({});
      setSyncError(null);
      setIsSyncing(false);
      return;
    }

    if (hydratedUidRef.current === user.uid) return;

    let cancelled = false;
    setIsSyncing(true);
    setSyncError(null);

    (async () => {
      try {
        const defaults = currentPrefsRef.current;
        const [savedPrefs, remoteSessions] = await Promise.all([
          syncUserProfileOnLogin(user, defaults),
          listUserSessions(user.uid),
        ]);
        if (cancelled) return;

        lastSavedPrefsRef.current = savedPrefs;
        hydratedUidRef.current = user.uid;

        if (savedPrefs.uiLanguage !== defaults.uiLanguage) {
          setUiLanguage(savedPrefs.uiLanguage);
        }
        if (savedPrefs.aiLanguage !== defaults.aiLanguage) {
          setAiLanguage(savedPrefs.aiLanguage);
        }
        if (savedPrefs.theme !== defaults.theme) {
          setThemeState(savedPrefs.theme);
        }

        loadedDetailIdsRef.current.clear();
        setSessions(remoteSessions);
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to hydrate Firestore workspace:', err);
          setSyncError('SYNC_FAILED');
        }
      } finally {
        if (!cancelled) setIsSyncing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user, isVerified, setUiLanguage, setAiLanguage]);

  // Sync user preference changes to Firestore after initial profile hydration
  useEffect(() => {
    if (!activeUid || hydratedUidRef.current !== activeUid) return;
    const prev = lastSavedPrefsRef.current;
    if (
      prev &&
      prev.uiLanguage === uiLanguage &&
      prev.aiLanguage === aiLanguage &&
      prev.theme === theme
    ) {
      return;
    }

    const patch: Partial<{ uiLanguage: Language; aiLanguage: Language; theme: ThemeMode }> = {};
    if (!prev || prev.uiLanguage !== uiLanguage) patch.uiLanguage = uiLanguage;
    if (!prev || prev.aiLanguage !== aiLanguage) patch.aiLanguage = aiLanguage;
    if (!prev || prev.theme !== theme) patch.theme = theme;

    lastSavedPrefsRef.current = { uiLanguage, aiLanguage, theme };
    void saveUserPreferences(activeUid, patch).catch((err) => {
      console.error('Failed to sync preferences:', err);
      setSyncError('SYNC_FAILED');
    });
  }, [activeUid, uiLanguage, aiLanguage, theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const clearSyncError = useCallback(() => {
    setSyncError(null);
  }, []);

  const updatePrivacy = useCallback((patch: Partial<PrivacySettings>) => {
    setPrivacy((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PRIVACY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (!next.saveScreenshotsLocally) {
        setSessions((current) =>
          current.map(({ previewDataUrl: _drop, ...rest }) => rest)
        );
      }
      return next;
    });
  }, []);

  const createSession = useCallback(
    ({
      title,
      description,
      category,
      language,
      image,
      analysis,
      analysisMeta,
    }: {
      title: string;
      description: string;
      category: ProblemCategory;
      language: Language;
      image: CapturedImageData;
      analysis?: AnalysisResult;
      analysisMeta?: AnalysisMeta;
    }): SessionRecord => {
      const now = new Date().toISOString();
      const id = makeSessionId();
      const initialSteps: TrackedStep[] | undefined = analysis
        ? analysis.steps.map((s) => ({ ...s, status: 'pending' as const }))
        : undefined;
      const record: SessionRecord = {
        id,
        title: title.trim() || analysis?.title || image.fileName,
        description: description.trim(),
        category: analysis?.category ?? category,
        status: analysis ? 'active' : 'draft',
        source: image.source,
        language,
        createdAt: now,
        updatedAt: now,
        imageMeta: {
          fileName: image.fileName,
          mimeType: image.mimeType,
          originalSizeBytes: image.originalSizeBytes,
          compressedSizeBytes: image.compressedSizeBytes,
          width: image.width,
          height: image.height,
        },
        ...(privacy.saveScreenshotsLocally ? { previewDataUrl: image.dataUrl } : {}),
        ...(analysis ? { analysis } : {}),
        ...(analysisMeta ? { analysisMeta } : {}),
        ...(initialSteps ? { steps: initialSteps, currentStepIndex: 0, messages: [] } : {}),
      };

      // Mark details as already loaded so navigating right to /captures/:id doesn't overwrite fresh state
      loadedDetailIdsRef.current.add(id);
      setEphemeralImages((prev) => ({ ...prev, [id]: image.dataUrl }));
      setSessions((prev) => [record, ...prev]);

      if (activeUid) {
        void createSessionDoc(activeUid, record).catch((err) => {
          console.error('Failed to persist session to Firestore:', err);
          setSyncError('SYNC_FAILED');
        });
      }

      return record;
    },
    [privacy.saveScreenshotsLocally, activeUid]
  );

  const attachAnalysis = useCallback(
    (id: string, analysis: AnalysisResult, meta: AnalysisMeta) => {
      const initialSteps: TrackedStep[] = analysis.steps.map((s) => ({
        ...s,
        status: 'pending' as const,
      }));
      const existing = sessionsRef.current.find((s) => s.id === id);
      const nextTitle = existing?.title || analysis.title;

      loadedDetailIdsRef.current.add(id);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                title: s.title || analysis.title,
                category: analysis.category,
                status: 'active' as const,
                analysis,
                analysisMeta: meta,
                steps: initialSteps,
                currentStepIndex: 0,
                messages: s.messages ?? [],
                updatedAt: new Date().toISOString(),
              }
            : s
        )
      );

      if (activeUid) {
        void attachAnalysisDoc(activeUid, id, nextTitle, analysis, meta, initialSteps).catch(
          (err) => {
            console.error('Failed to persist analysis to Firestore:', err);
            setSyncError('SYNC_FAILED');
          }
        );
      }
    },
    [activeUid]
  );

  const updateSessionState = useCallback(
    (id: string, updater: (session: SessionRecord) => SessionRecord) => {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === id ? { ...updater(s), updatedAt: new Date().toISOString() } : s
        )
      );
    },
    []
  );

  const registerEphemeralImage = useCallback((key: string, dataUrl: string) => {
    setEphemeralImages((prev) => ({ ...prev, [key]: dataUrl }));
  }, []);

  const updateSession = useCallback(
    (id: string, patch: Partial<Pick<SessionRecord, 'title' | 'description' | 'category'>>) => {
      const existing = sessionsRef.current.find((s) => s.id === id);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === id ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s
        )
      );

      if (activeUid && existing) {
        void updateSessionDetailsDoc(id, {
          title: patch.title ?? existing.title,
          description: patch.description ?? existing.description,
          category: patch.category ?? existing.category,
        }).catch((err) => {
          console.error('Failed to update session details in Firestore:', err);
          setSyncError('SYNC_FAILED');
        });
      }
    },
    [activeUid]
  );

  const deleteSession = useCallback(
    (id: string) => {
      loadedDetailIdsRef.current.delete(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      setEphemeralImages((prev) => {
        if (!(id in prev)) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });

      if (activeUid) {
        void deleteSessionCascade(activeUid, id).catch((err) => {
          console.error('Failed to delete session from Firestore:', err);
          setSyncError('SYNC_FAILED');
        });
      }
    },
    [activeUid]
  );

  const clearAllSessions = useCallback(() => {
    const ids = sessionsRef.current.map((s) => s.id);
    loadedDetailIdsRef.current.clear();
    setSessions([]);
    setEphemeralImages({});

    if (activeUid && ids.length > 0) {
      void Promise.allSettled(ids.map((id) => deleteSessionCascade(activeUid, id))).then(
        (results) => {
          if (results.some((r) => r.status === 'rejected')) {
            setSyncError('SYNC_FAILED');
          }
        }
      );
    }
  }, [activeUid]);

  const loadSessionDetailsIfNeeded = useCallback(
    async (sessionId: string) => {
      if (!activeUid) return;
      if (loadedDetailIdsRef.current.has(sessionId) || loadingDetailIdsRef.current.has(sessionId)) {
        return;
      }

      loadingDetailIdsRef.current.add(sessionId);
      try {
        const { steps, messages } = await loadSessionDetails(activeUid, sessionId);
        loadedDetailIdsRef.current.add(sessionId);
        setSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId
              ? {
                  ...s,
                  ...(steps.length > 0 ? { steps } : {}),
                  messages,
                }
              : s
          )
        );
      } catch (err) {
        console.error('Failed to load session details from Firestore:', err);
        setSyncError('SYNC_FAILED');
      } finally {
        loadingDetailIdsRef.current.delete(sessionId);
      }
    },
    [activeUid]
  );

  const persistStepUpdate = useCallback(
    (sessionId: string, step: TrackedStep) => {
      if (!activeUid) return;
      void updateStepDoc(sessionId, step).catch((err) => {
        console.error('Failed to update step in Firestore:', err);
        setSyncError('SYNC_FAILED');
      });
    },
    [activeUid]
  );

  const persistStepsReplacement = useCallback(
    (sessionId: string, steps: TrackedStep[]) => {
      if (!activeUid) return;
      void replaceStepsBatch(activeUid, sessionId, steps).catch((err) => {
        console.error('Failed to replace steps in Firestore:', err);
        setSyncError('SYNC_FAILED');
      });
    },
    [activeUid]
  );

  const persistSessionProgress = useCallback(
    (sessionId: string, patch: SessionProgressPatch) => {
      if (!activeUid) return;
      void updateSessionProgressDoc(sessionId, patch).catch((err) => {
        console.error('Failed to update session progress in Firestore:', err);
        setSyncError('SYNC_FAILED');
      });
    },
    [activeUid]
  );

  const persistMessage = useCallback(
    (sessionId: string, msg: SessionMessage) => {
      if (!activeUid) return;
      void addMessageDoc(activeUid, sessionId, msg).catch((err) => {
        console.error('Failed to save message in Firestore:', err);
        setSyncError('SYNC_FAILED');
      });
    },
    [activeUid]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      privacy,
      updatePrivacy,
      sessions,
      isSyncing,
      syncError,
      clearSyncError,
      ephemeralImages,
      createSession,
      attachAnalysis,
      updateSessionState,
      registerEphemeralImage,
      updateSession,
      deleteSession,
      clearAllSessions,
      loadSessionDetailsIfNeeded,
      persistStepUpdate,
      persistStepsReplacement,
      persistSessionProgress,
      persistMessage,
    }),
    [
      theme,
      setTheme,
      toggleTheme,
      privacy,
      updatePrivacy,
      sessions,
      isSyncing,
      syncError,
      clearSyncError,
      ephemeralImages,
      createSession,
      attachAnalysis,
      updateSessionState,
      registerEphemeralImage,
      updateSession,
      deleteSession,
      clearAllSessions,
      loadSessionDetailsIfNeeded,
      persistStepUpdate,
      persistStepsReplacement,
      persistSessionProgress,
      persistMessage,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { LessonReaderView } from './components/LessonReaderView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { QuizView } from './components/QuizView';
import { SettingsModal } from './components/SettingsModal';
import { StudentLibraryView } from './components/StudentLibraryView';
import { SubjectLessonsView } from './components/SubjectLessonsView';
import { SubscriptionView } from './components/SubscriptionView';
import { showAppNotification, useNotifications } from './hooks/useNotifications';
import { readStoredTtsRate, useTheme, writeStoredTtsRate } from './hooks/useTheme';
import { computeAccessSummary } from './lib/access';
import { ADMIN_EMAIL } from './lib/constants';
import {
  addFavorite,
  ensureUserProfile,
  fetchFavorites,
  fetchHistory,
  fetchLessons,
  fetchPayments,
  fetchSubjects,
  removeFavorite,
  updateUserDisplayName,
  updateUserLastLesson,
  upsertHistoryItem,
} from './lib/db';
import {
  auth,
  db,
  getAuthErrorDetails,
  googleProvider,
  isInIframe,
  OperationType,
  testConnection,
  type AuthErrorDetails,
} from './lib/firebase';
import type {
  AppRoute,
  FavoriteItem,
  HistoryItem,
  Lesson,
  PaymentRecord,
  Subject,
  UserProfile,
  ViewMode,
} from './lib/types';

function AppInner() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [emailVerifiedState, setEmailVerifiedState] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorDetails | null>(null);
  const signInInFlightRef = useRef(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileErrorDetail, setProfileErrorDetail] = useState<string | null>(null);
  const [profileSlow, setProfileSlow] = useState(false);
  const [profileRetryTick, setProfileRetryTick] = useState(0);
  const fbUserRef = useRef<User | null>(null);
  fbUserRef.current = fbUser;
  const [isAdmin, setIsAdmin] = useState(false);

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [route, setRoute] = useState<AppRoute>('home');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [previousRoute, setPreviousRoute] = useState<AppRoute>('home');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      return (localStorage.getItem('dspdasp_view_mode') as ViewMode) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });

  const { theme, isDark, setTheme } = useTheme();
  const notifications = useNotifications();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ttsRate, setTtsRate] = useState<number>(() => readStoredTtsRate());
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const prevSubStatusRef = useRef<string | null>(null);

  const handleTtsRateChange = useCallback((rate: number) => {
    setTtsRate(rate);
    writeStoredTtsRate(rate);
  }, []);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  const handleToggleNotifications = useCallback(
    async (next: boolean) => {
      const result = await notifications.setEnabled(next);
      if (!next) {
        notify('Notifications désactivées.', 'success');
      } else if (result === 'granted') {
        notify('Notifications autorisées.', 'success');
      } else if (result === 'denied') {
        notify(
          'Notifications bloquées par le navigateur. Autorisez-les dans les réglages du site.',
          'error',
        );
      } else if (result === 'unsupported') {
        notify('Notifications non prises en charge sur ce navigateur.', 'error');
      }
    },
    [notifications, notify],
  );

  const handleTestNotification = useCallback(async () => {
    const ok = await notifications.sendTestNotification();
    if (!ok) {
      notify("Impossible d'afficher la notification de test.", 'error');
    } else {
      notify('Notification de test envoyée.', 'success');
    }
  }, [notifications, notify]);

  const handleSaveDisplayName = useCallback(
    async (newName: string) => {
      if (!fbUser) return;
      const savedName = await updateUserDisplayName(fbUser.uid, newName);
      setProfile((prev) => (prev ? { ...prev, displayName: savedName } : prev));
      notify('Profil mis à jour.', 'success');
    },
    [fbUser, notify],
  );

  // Validate Firestore connectivity once on boot
  useEffect(() => {
    void testConnection();
  }, []);

  // Persist view mode preference locally
  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('dspdasp_view_mode', mode);
    } catch {
      // ignore storage errors
    }
  };

  // Subscribe to Auth state & process any redirect sign-in result
  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const details = getAuthErrorDetails(err);
      if (details.message) setAuthError(details);
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setEmailVerifiedState(Boolean(user?.emailVerified));
      setAuthReady(true);
      if (user) {
        setAuthError(null);
      } else {
        setProfile(null);
        setProfileError(null);
        setProfileSlow(false);
        setIsAdmin(false);
        setSubjects([]);
        setLessons([]);
        setFavorites([]);
        setHistory([]);
        setPayments([]);
        setRoute('home');
      }
    });
    return unsubscribe;
  }, []);

  // Live sync user profile + verify admin role against Firestore /admins/{uid}
  const uid = fbUser?.uid ?? null;
  const userEmail = fbUser?.email ?? null;
  const userEmailVerified = emailVerifiedState;

  useEffect(() => {
    const activeUser = fbUserRef.current;
    if (!authReady || !uid || !activeUser) return undefined;

    let cancelled = false;
    let unsubProfile: (() => void) | undefined;
    let timeoutId: number | undefined;
    let slowTimerId: number | undefined;

    setProfileError(null);
    setProfileErrorDetail(null);
    setProfileSlow(false);

    // Warn user if Firestore takes more than 6s so they never feel stuck
    slowTimerId = window.setTimeout(() => {
      if (!cancelled) setProfileSlow(true);
    }, 6000);

    const init = async () => {
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => {
            reject(new Error('TIMEOUT_PROFILE_LOAD'));
          }, 15000);
        });

        const loadedProfile = await Promise.race([
          ensureUserProfile(activeUser),
          timeoutPromise,
        ]);
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        if (slowTimerId !== undefined) window.clearTimeout(slowTimerId);
        if (cancelled) return;

        // Immediately set admin flag when verified email matches the principal admin
        const isPrimaryAdmin =
          Boolean(activeUser.emailVerified) &&
          (activeUser.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
        setIsAdmin(isPrimaryAdmin);

        // Render app immediately instead of blocking on onSnapshot delivery
        setProfile(loadedProfile);
        setProfileSlow(false);
        setProfileError(null);

        // Check /admins/{uid} registry in background for non-primary admins
        if (!isPrimaryAdmin) {
          void getDoc(doc(db, 'admins', uid))
            .then((adminSnap) => {
              if (!cancelled && adminSnap.exists()) {
                setIsAdmin(true);
              }
            })
            .catch(() => {
              // ignore: non-admin user
            });
        }

        prevSubStatusRef.current = loadedProfile.subscriptionStatus;

        // Real-time listener on own user profile so subscription activation updates immediately
        unsubProfile = onSnapshot(
          doc(db, 'users', uid),
          (snap) => {
            if (!cancelled && snap.exists()) {
              const nextProfile = snap.data() as UserProfile;
              const prevStatus = prevSubStatusRef.current;
              prevSubStatusRef.current = nextProfile.subscriptionStatus;
              setProfile(nextProfile);
              if (
                prevStatus &&
                prevStatus !== 'active' &&
                nextProfile.subscriptionStatus === 'active'
              ) {
                notify('Votre abonnement DSP DASP est activé !', 'success');
                void showAppNotification(
                  'Abonnement activé',
                  'Votre accès complet aux leçons et au Quiz IA DSP DASP est maintenant ouvert.',
                  'dsp-dasp-subscription-active',
                );
              }
            }
          },
          (error) => {
            console.error('Profile snapshot error:', OperationType.GET, `users/${uid}`, error);
          },
        );
      } catch (err) {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        if (slowTimerId !== undefined) window.clearTimeout(slowTimerId);
        if (cancelled) return;

        const raw = err instanceof Error ? err.message : String(err ?? '');
        const lower = raw.toLowerCase();
        console.error('Initialization error:', err);

        if (raw === 'TIMEOUT_PROFILE_LOAD') {
          setProfileError(
            "La connexion à la base de données met trop de temps. Vérifiez votre connexion Internet puis cliquez sur « Réessayer ».",
          );
        } else if (lower.includes('quota')) {
          setProfileError(
            'Le quota quotidien de la base de données est temporairement atteint. Réessayez plus tard.',
          );
        } else if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
          setProfileError(
            'Impossible de joindre le serveur. Vérifiez votre connexion Internet et réessayez.',
          );
        } else if (lower.includes('permission') || lower.includes('insufficient')) {
          setProfileError(
            "Accès refusé lors de la préparation de votre profil. Cliquez sur « Réessayer » ou reconnectez-vous.",
          );
          try {
            const parsed = JSON.parse(raw) as {
              operationType?: string;
              error?: string;
              authInfo?: {
                email?: string | null;
                emailVerified?: boolean | null;
                providerInfo?: { providerId?: string | null }[];
              };
            };
            const provider = parsed.authInfo?.providerInfo?.[0]?.providerId || 'inconnu';
            const op = parsed.operationType || 'unknown';
            const hasEmail = parsed.authInfo?.email ? 'oui' : 'non';
            const verified = parsed.authInfo?.emailVerified ? 'oui' : 'non';
            setProfileErrorDetail(
              `op=${op} · fournisseur=${provider} · email=${hasEmail} · vérifié=${verified}`,
            );
          } catch {
            setProfileErrorDetail(raw.slice(0, 120));
          }
        } else {
          setProfileError(
            "Impossible de préparer votre espace d'étude pour le moment. Cliquez sur « Réessayer ».",
          );
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (slowTimerId !== undefined) window.clearTimeout(slowTimerId);
      if (unsubProfile) unsubProfile();
    };
  }, [authReady, uid, userEmailVerified, profileRetryTick]);

  const refreshData = useCallback(async () => {
    if (!uid) return;
    setLoadingData(true);
    try {
      const [subList, lesList, favList, histList, payList] = await Promise.all([
        fetchSubjects(),
        fetchLessons(isAdmin),
        fetchFavorites(uid),
        fetchHistory(uid),
        fetchPayments(uid, isAdmin),
      ]);
      setSubjects(subList);
      setLessons(lesList);
      setFavorites(favList);
      setHistory(histList);
      setPayments(payList);
    } catch (err) {
      console.error('Data refresh error:', err);
    } finally {
      setLoadingData(false);
    }
  }, [uid, isAdmin]);

  useEffect(() => {
    if (!authReady || !uid || !profile) return;
    void refreshData();
  }, [authReady, uid, Boolean(profile), isAdmin, refreshData]);

  // Live 1-second timer for trial countdown display
  const access = useMemo(
    () => computeAccessSummary(profile, isAdmin, nowMs),
    [profile, isAdmin, nowMs],
  );

  useEffect(() => {
    if (access.state !== 'trial') return undefined;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [access.state]);

  const handleSignIn = async () => {
    if (signInInFlightRef.current) return;
    signInInFlightRef.current = true;
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const details = getAuthErrorDetails(err);
      if (details.message) {
        setAuthError(details);
      }
    } finally {
      signInInFlightRef.current = false;
    }
  };

  const handleSignInRedirect = async () => {
    if (signInInFlightRef.current || isInIframe()) return;
    signInInFlightRef.current = true;
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const details = getAuthErrorDetails(err);
      if (details.message) {
        setAuthError({ ...details, suggestRedirect: false });
      }
      signInInFlightRef.current = false;
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    if (signInInFlightRef.current) return;
    signInInFlightRef.current = true;
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      const details = getAuthErrorDetails(err);
      if (details.message) {
        setAuthError({ ...details, suggestRedirect: false, suggestExternalBrowser: false });
      }
    } finally {
      signInInFlightRef.current = false;
    }
  };

  const handleEmailSignUp = async (displayName: string, email: string, password: string) => {
    if (signInInFlightRef.current) return;
    signInInFlightRef.current = true;
    setAuthError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});
      }
      await sendEmailVerification(cred.user).catch((err) => {
        console.error('Verification email error:', err);
      });
    } catch (err) {
      const details = getAuthErrorDetails(err);
      if (details.message) {
        setAuthError({ ...details, suggestRedirect: false, suggestExternalBrowser: false });
      }
    } finally {
      signInInFlightRef.current = false;
    }
  };

  const handlePasswordReset = async (email: string): Promise<boolean> => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email);
      return true;
    } catch (err) {
      const details = getAuthErrorDetails(err);
      if (details.message) {
        setAuthError({ ...details, suggestRedirect: false, suggestExternalBrowser: false });
      }
      return false;
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleNavigate = (target: AppRoute) => {
    if (target === 'admin' && !isAdmin) return;
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenSubject = (subjectId: string) => {
    setSelectedSubjectId(subjectId);
    setRoute('subject');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenLesson = (lessonId: string) => {
    const lesson = lessons.find((l) => l.id === lessonId);
    if (!lesson) return;
    if (route !== 'lesson') {
      setPreviousRoute(route);
    }
    setSelectedLessonId(lessonId);
    setSelectedSubjectId(lesson.subjectId);
    setRoute('lesson');
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (uid && access.hasAccess) {
      void updateUserLastLesson(uid, lesson.id, lesson.title, lesson.subjectId).catch(() => {});
      void upsertHistoryItem(uid, lesson, historyByLessonId[lesson.id]?.scrollPercent ?? 0)
        .then(() => fetchHistory(uid).then(setHistory))
        .catch(() => {});
    }
  };

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.lessonId)), [favorites]);

  const historyByLessonId = useMemo(() => {
    const map: Record<string, HistoryItem> = {};
    for (const h of history) map[h.lessonId] = h;
    return map;
  }, [history]);

  const handleToggleFavorite = async (lesson: Lesson) => {
    if (!uid) return;
    const isFav = favoriteIds.has(lesson.id);
    try {
      if (isFav) {
        await removeFavorite(uid, lesson.id);
        setFavorites((prev) => prev.filter((f) => f.lessonId !== lesson.id));
        notify('Retirée des favoris.', 'success');
      } else {
        await addFavorite(uid, lesson);
        const updated = await fetchFavorites(uid);
        setFavorites(updated);
        notify('Ajoutée aux favoris.', 'success');
      }
    } catch {
      notify('Impossible de mettre à jour les favoris.', 'error');
    }
  };

  const handleSaveProgress = useCallback(
    (scrollPercent: number) => {
      if (!uid || !selectedLessonId) return;
      const lesson = lessons.find((l) => l.id === selectedLessonId);
      if (!lesson) return;
      void upsertHistoryItem(uid, lesson, scrollPercent)
        .then(() => fetchHistory(uid).then(setHistory))
        .catch(() => {});
    },
    [uid, selectedLessonId, lessons],
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <p className="font-display text-xl font-bold text-slate-900 tracking-tight">DSP DASP</p>
          <p className="text-xs text-slate-500 mt-2">Chargement…</p>
        </div>
      </div>
    );
  }

  if (!fbUser) {
    return (
      <>
        <AuthScreen
          onSignIn={handleSignIn}
          onSignInRedirect={handleSignInRedirect}
          onEmailSignIn={handleEmailSignIn}
          onEmailSignUp={handleEmailSignUp}
          onPasswordReset={handlePasswordReset}
          error={authError}
          onClearError={() => setAuthError(null)}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!profile) {
    return (
      <>
        <div className="min-h-screen bg-white dark:bg-black flex items-center justify-center px-5">
          <div className="w-full max-w-sm text-center">
            <p className="font-display text-xl font-bold text-slate-900 dark:text-zinc-50 tracking-tight">DSP DASP</p>
            {profileError ? (
              <div className="mt-5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-4 text-sm text-red-800 dark:text-red-300 space-y-3">
                <p className="leading-relaxed">{profileError}</p>
                {profileErrorDetail && (
                  <p className="text-[11px] font-mono text-red-700/80 break-words">
                    {profileErrorDetail}
                  </p>
                )}
                <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setProfileRetryTick((t) => t + 1)}
                    className="px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
                  >
                    Réessayer
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="px-4 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Se déconnecter
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="w-6 h-6 mx-auto rounded-full border-2 border-emerald-200 border-t-emerald-600 animate-spin" />
                <p className="text-sm text-slate-500">Préparation de votre espace d’étude…</p>
                {profileSlow && (
                  <div className="pt-3 space-y-2.5">
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Le chargement prend plus de temps que prévu.
                    </p>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setProfileRetryTick((t) => t + 1)}
                        className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
                      >
                        Réessayer
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Se déconnecter
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <OfflineIndicator />
      </>
    );
  }

  const selectedSubject = subjects.find((s) => s.id === selectedSubjectId);
  const selectedLesson = lessons.find((l) => l.id === selectedLessonId);

  // Full-screen distraction-free Lesson Reader
  if (route === 'lesson' && selectedLesson) {
    return (
      <>
        <LessonReaderView
          lesson={selectedLesson}
          subject={subjects.find((s) => s.id === selectedLesson.subjectId)}
          isFavorite={favoriteIds.has(selectedLesson.id)}
          initialScrollPercent={historyByLessonId[selectedLesson.id]?.scrollPercent ?? 0}
          access={access}
          isDark={isDark}
          ttsRate={ttsRate}
          onTtsRateChange={handleTtsRateChange}
          onOpenSettings={() => setSettingsOpen(true)}
          onBack={() => handleNavigate(previousRoute === 'lesson' ? 'home' : previousRoute)}
          onToggleFavorite={() => void handleToggleFavorite(selectedLesson)}
          onSaveProgress={handleSaveProgress}
          onOpenSubscription={() => handleNavigate('subscription')}
        />
        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          theme={theme}
          onThemeChange={setTheme}
          ttsRate={ttsRate}
          onTtsRateChange={handleTtsRateChange}
          notificationsPermission={notifications.permission}
          notificationsEnabled={notifications.enabled}
          notificationsBusy={notifications.requesting}
          onToggleNotifications={handleToggleNotifications}
          onTestNotification={handleTestNotification}
          profile={profile}
          accessState={access.state}
          daysRemaining={access.remainingMs > 0 ? Math.ceil(access.remainingMs / (24 * 60 * 60 * 1000)) : 0}
          onSaveDisplayName={handleSaveDisplayName}
          onSignOut={() => void handleSignOut()}
        />
        <OfflineIndicator />
        {toast && (
          <div
            role="status"
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg text-sm font-medium border shadow-sm whitespace-nowrap ${
              toast.tone === 'error'
                ? 'bg-red-50 dark:bg-red-950 text-red-800 dark:text-red-200 border-red-200 dark:border-red-900'
                : 'bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-slate-900 dark:border-zinc-100'
            }`}
          >
            {toast.message}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-black text-slate-900 dark:text-zinc-100 flex flex-col">
      <Header
        route={route}
        onNavigate={handleNavigate}
        user={profile}
        isAdmin={isAdmin}
        onOpenSettings={() => setSettingsOpen(true)}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1">
        {loadingData && subjects.length === 0 && route === 'home' ? (
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-40 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
              ))}
            </div>
          </div>
        ) : route === 'subject' && selectedSubject ? (
          <SubjectLessonsView
            subject={selectedSubject}
            lessons={lessons}
            favoriteIds={favoriteIds}
            historyByLessonId={historyByLessonId}
            access={access}
            isAdmin={isAdmin}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            onBack={() => handleNavigate('home')}
            onOpenLesson={handleOpenLesson}
            onToggleFavorite={(l) => void handleToggleFavorite(l)}
            onOpenSubscription={() => handleNavigate('subscription')}
          />
        ) : route === 'favorites' ? (
          <StudentLibraryView
            mode="favorites"
            subjects={subjects}
            lessons={lessons}
            favorites={favorites}
            history={history}
            access={access}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            onOpenLesson={handleOpenLesson}
            onToggleFavorite={(l) => void handleToggleFavorite(l)}
          />
        ) : route === 'quiz' ? (
          <QuizView
            subjects={subjects}
            lessons={lessons}
            history={history}
            access={access}
            onOpenLesson={handleOpenLesson}
            onOpenSubscription={() => handleNavigate('subscription')}
          />
        ) : route === 'subscription' ? (
          <SubscriptionView
            profile={profile}
            access={access}
            payments={payments}
            onPaymentSubmitted={(created) => setPayments((prev) => [created, ...prev])}
            onNotify={notify}
          />
        ) : route === 'admin' && isAdmin ? (
          <AdminDashboardView
            adminUid={fbUser.uid}
            subjects={subjects}
            lessons={lessons}
            payments={payments}
            onRefreshData={refreshData}
            onNotify={notify}
          />
        ) : (
          <HomeView
            profile={profile}
            subjects={subjects}
            lessons={lessons}
            history={history}
            access={access}
            isAdmin={isAdmin}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            onOpenSubject={handleOpenSubject}
            onOpenLesson={handleOpenLesson}
            onOpenSubscription={() => handleNavigate('subscription')}
            onOpenAdmin={() => handleNavigate('admin')}
          />
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onThemeChange={setTheme}
        ttsRate={ttsRate}
        onTtsRateChange={handleTtsRateChange}
        notificationsPermission={notifications.permission}
        notificationsEnabled={notifications.enabled}
        notificationsBusy={notifications.requesting}
        onToggleNotifications={handleToggleNotifications}
        onTestNotification={handleTestNotification}
        profile={profile}
        accessState={access.state}
        daysRemaining={access.remainingMs > 0 ? Math.ceil(access.remainingMs / (24 * 60 * 60 * 1000)) : 0}
        onSaveDisplayName={handleSaveDisplayName}
        onSignOut={() => void handleSignOut()}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-sm font-medium border shadow-sm max-w-[calc(100vw-2rem)] text-center ${
            toast.tone === 'error'
              ? 'bg-red-50 dark:bg-red-950 text-red-800 dark:text-red-200 border-red-200 dark:border-red-900'
              : 'bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-slate-900 dark:border-zinc-100'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}

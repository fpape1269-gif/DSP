import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Loader2,
  Lock,
  Quote,
  RotateCcw,
  Send,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { AccessSummary } from '../lib/access';
import { getApiUrl } from '../lib/apiConfig';
import { fetchLessonContent } from '../lib/db';
import { htmlToPlainText } from '../lib/documentHtml';
import type { HistoryItem, Lesson, Subject } from '../lib/types';

type QuizMode = 'mcq' | 'open' | 'mixed';
type QuizDifficulty = 'facile' | 'moyen' | 'difficile';
type QuizPhase = 'setup' | 'loading' | 'active' | 'summary';
type AnswerStatus = 'correct' | 'partial' | 'incorrect';

interface QuizQuestion {
  id: string;
  type: 'mcq' | 'open';
  question: string;
  options: string[];
  correctIndex: number;
  expectedAnswer: string;
  hint?: string;
  explanation: string;
  sourceExcerpt: string;
}

interface AnswerRecord {
  questionId: string;
  selectedIndex?: number;
  userText?: string;
  isCorrect: boolean;
  status: AnswerStatus;
  score: number;
  feedback: string;
  correction: string;
  strengths: string[];
  missingPoints: string[];
}

interface SavedQuizAttempt {
  lessonId: string;
  lessonTitle: string;
  percent: number;
  correct: number;
  total: number;
  difficulty: QuizDifficulty;
  mode: QuizMode;
  source: 'ai';
  completedAt: number;
}

interface QuizViewProps {
  subjects: Subject[];
  lessons: Lesson[];
  history: HistoryItem[];
  access: AccessSummary;
  onOpenLesson: (lessonId: string) => void;
  onOpenSubscription: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
const QUIZ_HISTORY_STORAGE_KEY = 'dsp_dasp_quiz_history_v1';
const MAX_SAVED_ATTEMPTS = 24;

function loadSavedAttempts(): SavedQuizAttempt[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUIZ_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedQuizAttempt =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as SavedQuizAttempt).lessonId === 'string' &&
        typeof (item as SavedQuizAttempt).percent === 'number',
    );
  } catch {
    return [];
  }
}

function persistSavedAttempt(attempt: SavedQuizAttempt, current: SavedQuizAttempt[]): SavedQuizAttempt[] {
  const next = [attempt, ...current].slice(0, MAX_SAVED_ATTEMPTS);
  try {
    window.localStorage.setItem(QUIZ_HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function QuizView({
  subjects,
  lessons,
  history,
  access,
  onOpenLesson,
  onOpenSubscription,
}: QuizViewProps) {
  const publishedLessons = useMemo(() => lessons.filter((l) => l.published), [lessons]);

  const subjectById = useMemo(() => {
    const map: Record<string, Subject> = {};
    for (const s of subjects) map[s.id] = s;
    return map;
  }, [subjects]);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('all');
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [mode, setMode] = useState<QuizMode>('mixed');
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('moyen');
  const [questionCount, setQuestionCount] = useState<number>(5);

  const [phase, setPhase] = useState<QuizPhase>('setup');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lessonPlainText, setLessonPlainText] = useState<string>('');
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({});
  const [showHint, setShowHint] = useState<boolean>(false);

  // Track asked questions per lesson to avoid repeats on "Nouvelles questions"
  const [askedByLesson, setAskedByLesson] = useState<Record<string, string[]>>({});
  const [savedAttempts, setSavedAttempts] = useState<SavedQuizAttempt[]>(() => loadSavedAttempts());
  const attemptRecordedRef = useRef<boolean>(false);

  // Current question input states
  const [openDraft, setOpenDraft] = useState<string>('');
  const [evaluating, setEvaluating] = useState<boolean>(false);
  const [loadingSlow, setLoadingSlow] = useState<boolean>(false);
  const [isRetryMistakesRound, setIsRetryMistakesRound] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  const filteredLessons = useMemo(() => {
    if (selectedSubjectId === 'all') return publishedLessons;
    return publishedLessons.filter((l) => l.subjectId === selectedSubjectId);
  }, [publishedLessons, selectedSubjectId]);

  useEffect(() => {
    if (filteredLessons.length === 0) {
      setSelectedLessonId('');
      return;
    }
    if (!filteredLessons.some((l) => l.id === selectedLessonId)) {
      setSelectedLessonId(filteredLessons[0].id);
    }
  }, [filteredLessons, selectedLessonId]);

  // Cancel any in-flight generation request on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Show progressive hint after 5s while waiting on AI generation
  useEffect(() => {
    if (phase !== 'loading') {
      setLoadingSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setLoadingSlow(true), 5000);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const recentLessons = useMemo(() => {
    const seen = new Set<string>();
    const list: Lesson[] = [];
    for (const h of history) {
      if (seen.has(h.lessonId)) continue;
      const found = publishedLessons.find((l) => l.id === h.lessonId);
      if (found) {
        seen.add(found.id);
        list.push(found);
      }
      if (list.length >= 3) break;
    }
    return list;
  }, [history, publishedLessons]);

  const selectedLessonStats = useMemo(() => {
    if (!selectedLessonId) return null;
    const attempts = savedAttempts.filter((a) => a.lessonId === selectedLessonId);
    if (attempts.length === 0) return null;
    const best = Math.max(...attempts.map((a) => a.percent));
    const last = attempts[0];
    return { best, last, count: attempts.length };
  }, [savedAttempts, selectedLessonId]);

  const recordQuestionsAsAsked = (lessonId: string, list: QuizQuestion[]) => {
    setAskedByLesson((prev) => {
      const existing = prev[lessonId] || [];
      const seen = new Set(existing.map((q) => q.toLowerCase()));
      const additions = list
        .map((q) => q.question.trim())
        .filter((q) => q && !seen.has(q.toLowerCase()));
      if (additions.length === 0) return prev;
      return {
        ...prev,
        [lessonId]: [...existing, ...additions].slice(-20),
      };
    });
  };

  const handleCancelLoading = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('setup');
    setErrorMsg(null);
  };

  const startQuiz = async (overrideLessonId?: string, avoidPrevious = false) => {
    const targetId = overrideLessonId || selectedLessonId;
    const lesson = publishedLessons.find((l) => l.id === targetId);
    if (!lesson) {
      setErrorMsg('Sélectionnez une leçon pour lancer les questions.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorMsg(null);
    setActiveLesson(lesson);
    setPhase('loading');
    setQuestions([]);
    setAnswers({});
    setCurrentIndex(0);
    setOpenDraft('');
    setShowHint(false);
    setIsRetryMistakesRound(false);
    attemptRecordedRef.current = false;

    const previousQuestions = avoidPrevious ? askedByLesson[lesson.id] || [] : [];

    try {
      const contentRes = await fetchLessonContent(lesson.id);
      if (controller.signal.aborted) return;

      if (contentRes.locked) {
        setPhase('setup');
        setErrorMsg("Activez votre abonnement pour accéder au contenu de cette leçon.");
        return;
      }

      const rawBody = contentRes.content?.body || '';
      let plainText = htmlToPlainText(rawBody);
      if (plainText.length < 120 && lesson.description?.trim()) {
        plainText = [lesson.description.trim(), plainText].filter(Boolean).join('\n\n');
      }
      if (plainText.length < 40) {
        setPhase('setup');
        setErrorMsg(
          'Cette leçon ne contient pas encore assez de texte rédigé pour générer des questions. Choisissez une autre leçon.',
        );
        return;
      }

      setLessonPlainText(plainText);
      const subjectName = subjectById[lesson.subjectId]?.name || 'Cours';
      const referenceQuestions = (contentRes.content?.aiQuestions || []).map((q) => ({
        question: q.question,
        answer: q.answer,
      }));

      let response: Response;
      try {
        response = await fetch(getApiUrl('/api/quiz/generate'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            lessonTitle: lesson.title,
            subjectName,
            lessonContent: plainText,
            mode,
            count: questionCount,
            difficulty,
            previousQuestions,
            referenceQuestions,
          }),
        });
      } catch (fetchErr) {
        if (controller.signal.aborted) return;
        if (fetchErr instanceof TypeError) {
          throw new Error(
            'Connexion au serveur Quiz IA impossible. Vérifiez votre connexion Internet puis réessayez.',
          );
        }
        throw fetchErr;
      }

      if (controller.signal.aborted) return;

      const contentType = response.headers.get('content-type') || '';
      const isStaticHostMissingApi =
        response.status === 404 ||
        response.status === 405 ||
        !contentType.toLowerCase().includes('application/json');

      if (isStaticHostMissingApi) {
        throw new Error(
          "Le serveur Quiz IA n'est pas disponible sur cet hébergement. Ouvrez l'application complète ou configurez VITE_API_BASE_URL.",
        );
      }

      const data = (await response.json().catch(() => ({}))) as {
        questions?: QuizQuestion[];
        error?: string;
      };

      if (!response.ok || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error(
          data.error || "Impossible de générer les questions pour cette leçon pour le moment.",
        );
      }

      setQuestions(data.questions);
      recordQuestionsAsAsked(lesson.id, data.questions);
      setPhase('active');
    } catch (err) {
      if (controller.signal.aborted) return;
      setPhase('setup');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Une erreur est survenue lors de la préparation du quiz.',
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const currentQuestion = questions[currentIndex] ?? null;
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;

  const handleSelectMcq = useCallback(
    (optionIndex: number) => {
      if (!currentQuestion || currentQuestion.type !== 'mcq' || currentAnswer) return;
      if (optionIndex < 0 || optionIndex >= currentQuestion.options.length) return;
      const isCorrect = optionIndex === currentQuestion.correctIndex;
      const record: AnswerRecord = {
        questionId: currentQuestion.id,
        selectedIndex: optionIndex,
        isCorrect,
        status: isCorrect ? 'correct' : 'incorrect',
        score: isCorrect ? 100 : 0,
        feedback: isCorrect
          ? 'Exact ! Vous avez retrouvé la bonne notion de la leçon.'
          : 'Ce n’est pas la bonne réponse selon la leçon.',
        correction:
          currentQuestion.options[currentQuestion.correctIndex] || currentQuestion.expectedAnswer,
        strengths: [],
        missingPoints: [],
      };
      setAnswers((prev) => ({ ...prev, [currentQuestion.id]: record }));
    },
    [currentQuestion, currentAnswer],
  );

  const handleSubmitOpen = useCallback(async () => {
    if (!currentQuestion || currentQuestion.type !== 'open' || currentAnswer || evaluating) return;
    const trimmed = openDraft.trim();
    if (!trimmed) {
      setErrorMsg('Écrivez votre réponse avant de vérifier.');
      return;
    }

    setErrorMsg(null);
    setEvaluating(true);
    try {
      let response: Response;
      try {
        response = await fetch(getApiUrl('/api/quiz/evaluate'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            lessonTitle: activeLesson?.title || '',
            lessonContent: lessonPlainText,
            question: currentQuestion.question,
            expectedAnswer: currentQuestion.expectedAnswer,
            userAnswer: trimmed,
          }),
        });
      } catch (fetchErr) {
        if (fetchErr instanceof TypeError) {
          throw new Error(
            'Connexion au serveur Quiz IA impossible. Vérifiez votre connexion Internet puis réessayez.',
          );
        }
        throw fetchErr;
      }

      const contentType = response.headers.get('content-type') || '';
      const isStaticHostMissingApi =
        response.status === 404 ||
        response.status === 405 ||
        !contentType.toLowerCase().includes('application/json');

      if (isStaticHostMissingApi) {
        throw new Error(
          "Le serveur Quiz IA n'est pas disponible sur cet hébergement. Ouvrez l'application complète ou configurez VITE_API_BASE_URL.",
        );
      }

      const data = (await response.json().catch(() => ({}))) as {
        isCorrect?: boolean;
        status?: AnswerStatus;
        score?: number;
        feedback?: string;
        correction?: string;
        strengths?: string[];
        missingPoints?: string[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Impossible d'évaluer votre réponse.");
      }

      const score =
        typeof data.score === 'number'
          ? Math.min(100, Math.max(0, Math.round(data.score)))
          : data.isCorrect
            ? 85
            : 25;
      const status: AnswerStatus =
        data.status === 'correct' || data.status === 'partial' || data.status === 'incorrect'
          ? data.status
          : score >= 65
            ? 'correct'
            : score >= 40
              ? 'partial'
              : 'incorrect';

      const record: AnswerRecord = {
        questionId: currentQuestion.id,
        userText: trimmed,
        isCorrect: score >= 65,
        status,
        score,
        feedback: data.feedback || '',
        correction: data.correction || currentQuestion.expectedAnswer,
        strengths: Array.isArray(data.strengths) ? data.strengths.filter(Boolean).slice(0, 2) : [],
        missingPoints: Array.isArray(data.missingPoints)
          ? data.missingPoints.filter(Boolean).slice(0, 3)
          : [],
      };
      setAnswers((prev) => ({ ...prev, [currentQuestion.id]: record }));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erreur lors de la correction. Réessayez.',
      );
    } finally {
      setEvaluating(false);
    }
  }, [currentQuestion, currentAnswer, evaluating, openDraft, activeLesson, lessonPlainText]);

  const handleNext = useCallback(() => {
    setErrorMsg(null);
    setOpenDraft('');
    setShowHint(false);
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setPhase('summary');
    }
  }, [currentIndex, questions.length]);

  const handleRetryMistakes = () => {
    const missed = questions.filter((q) => !answers[q.id]?.isCorrect);
    if (missed.length === 0) return;
    setErrorMsg(null);
    setQuestions(missed);
    setAnswers({});
    setCurrentIndex(0);
    setOpenDraft('');
    setShowHint(false);
    setIsRetryMistakesRound(true);
    attemptRecordedRef.current = false;
    setPhase('active');
  };

  const handleResetToSetup = () => {
    abortRef.current?.abort();
    setErrorMsg(null);
    setPhase('setup');
    setQuestions([]);
    setAnswers({});
    setCurrentIndex(0);
    setOpenDraft('');
    setShowHint(false);
    setIsRetryMistakesRound(false);
  };

  // Keyboard shortcuts for desktop fluency
  useEffect(() => {
    if (phase !== 'active' || !currentQuestion) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (isTyping) {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && currentQuestion.type === 'open' && !currentAnswer) {
          e.preventDefault();
          void handleSubmitOpen();
        }
        return;
      }

      if (currentAnswer) {
        if (e.key === 'Enter' || e.key === 'ArrowRight') {
          e.preventDefault();
          handleNext();
        }
        return;
      }

      if (e.key.toLowerCase() === 'h' && currentQuestion.hint) {
        e.preventDefault();
        setShowHint((prev) => !prev);
        return;
      }

      if (currentQuestion.type === 'mcq') {
        const keyMap: Record<string, number> = {
          '1': 0,
          '2': 1,
          '3': 2,
          '4': 3,
          a: 0,
          b: 1,
          c: 2,
          d: 3,
        };
        const idx = keyMap[e.key.toLowerCase()];
        if (idx !== undefined && idx < currentQuestion.options.length) {
          e.preventDefault();
          handleSelectMcq(idx);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, currentQuestion, currentAnswer, handleNext, handleSelectMcq, handleSubmitOpen]);

  const summaryStats = useMemo(() => {
    const total = questions.length;
    if (total === 0) return { correct: 0, missed: 0, total: 0, percent: 0 };
    let correct = 0;
    let scoreSum = 0;
    for (const q of questions) {
      const a = answers[q.id];
      if (a) {
        if (a.isCorrect) correct++;
        scoreSum += a.score;
      }
    }
    return {
      correct,
      missed: total - correct,
      total,
      percent: Math.round(scoreSum / total),
    };
  }, [questions, answers]);

  // Save completed quiz score locally (excluding retry-mistakes micro-rounds)
  useEffect(() => {
    if (phase !== 'summary' || !activeLesson || questions.length === 0 || isRetryMistakesRound) {
      return;
    }
    if (attemptRecordedRef.current) return;
    attemptRecordedRef.current = true;

    const newAttempt: SavedQuizAttempt = {
      lessonId: activeLesson.id,
      lessonTitle: activeLesson.title,
      percent: summaryStats.percent,
      correct: summaryStats.correct,
      total: summaryStats.total,
      difficulty,
      mode,
      source: 'ai',
      completedAt: Date.now(),
    };
    setSavedAttempts((prev) => persistSavedAttempt(newAttempt, prev));
  }, [phase, activeLesson, questions.length, isRetryMistakesRound, summaryStats, difficulty, mode]);

  if (!access.hasAccess) {
    return (
      <div className="max-w-3xl mx-auto px-5 sm:px-8 py-12 pb-24 md:pb-16">
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-8 sm:p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-zinc-100">
            Quiz IA réservé aux abonnés
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-2 max-w-md mx-auto">
            Activez votre accès pour vous entraîner avec des questions générées directement à partir de vos leçons et obtenir des corrections personnalisées.
          </p>
          <button
            type="button"
            onClick={onOpenSubscription}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Voir l’abonnement
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-10 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-16">
      {/* Header */}
      <div className="pb-5 sm:pb-6 border-b border-slate-200 dark:border-zinc-800 mb-6 sm:mb-7">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight flex items-center gap-2">
              <BrainCircuit className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Quiz IA</span>
            </h1>
            <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1.5 max-w-xl leading-relaxed">
              Testez vos connaissances avec des questions tirées de vos leçons, des indices à la demande et une correction détaillée.
            </p>
          </div>
          {phase !== 'setup' && phase !== 'loading' && (
            <button
              type="button"
              onClick={handleResetToSetup}
              aria-label="Changer de leçon"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] px-2.5 sm:px-3 rounded-xl sm:rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 active:scale-[0.97] transition-all cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Changer de leçon</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline error notice */}
      {errorMsg && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5 flex-1 min-w-[200px]">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
            <span>{errorMsg}</span>
          </div>
          {phase === 'setup' && selectedLessonId && (
            <button
              type="button"
              onClick={() => void startQuiz(selectedLessonId)}
              className="text-xs font-semibold text-red-900 dark:text-red-200 underline underline-offset-2 hover:text-red-700 dark:hover:text-red-100 cursor-pointer shrink-0"
            >
              Réessayer
            </button>
          )}
        </div>
      )}

      {/* Phase 1: Setup */}
      {phase === 'setup' && (
        <div className="space-y-6">
          {publishedLessons.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/40 dark:bg-zinc-950 p-10 text-center">
              <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-zinc-900 text-slate-400 dark:text-zinc-500 flex items-center justify-center mx-auto mb-3">
                <BookOpen className="w-5 h-5" />
              </div>
              <p className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">
                Aucune leçon disponible pour le moment
              </p>
              <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
                Dès que des leçons seront publiées, vous pourrez générer des questions de révision à partir de leur contenu.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl sm:rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 sm:p-7 space-y-5 sm:space-y-6">
              {/* Subject & Lesson selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="quiz-subject"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 mb-2"
                  >
                    Matière
                  </label>
                  <select
                    id="quiz-subject"
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="w-full h-12 sm:h-11 px-3.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-900 text-base sm:text-sm text-slate-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  >
                    <option value="all">Toutes les matières</option>
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="quiz-lesson"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 mb-2"
                  >
                    Leçon à réviser
                  </label>
                  <select
                    id="quiz-lesson"
                    value={selectedLessonId}
                    onChange={(e) => setSelectedLessonId(e.target.value)}
                    disabled={filteredLessons.length === 0}
                    className="w-full h-12 sm:h-11 px-3.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50/60 dark:bg-zinc-900 text-base sm:text-sm text-slate-900 dark:text-zinc-100 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 disabled:opacity-60"
                  >
                    {filteredLessons.length === 0 ? (
                      <option value="">Aucune leçon dans cette matière</option>
                    ) : (
                      filteredLessons.map((lesson) => (
                        <option key={lesson.id} value={lesson.id}>
                          {subjectById[lesson.subjectId]?.code
                            ? `${subjectById[lesson.subjectId].code} — `
                            : ''}
                          {lesson.title}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {/* Saved progress summary for selected lesson */}
              {selectedLessonStats && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/35 border border-emerald-200/70 dark:border-emerald-900/60 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Trophy className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    Meilleur score sur cette leçon :{' '}
                    <strong className="font-bold tabular-nums">{selectedLessonStats.best}%</strong>
                  </span>
                  <span className="text-emerald-800/80 dark:text-emerald-300/80 tabular-nums">
                    Dernier essai : {selectedLessonStats.last.percent}% ({selectedLessonStats.last.correct}/{selectedLessonStats.last.total}) · {selectedLessonStats.count} essai{selectedLessonStats.count > 1 ? 's' : ''}
                  </span>
                </div>
              )}

              {/* Options row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 pt-3 border-t border-slate-100 dark:border-zinc-800">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 mb-2">
                    Type de questions
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'mixed', label: 'Mixte' },
                        { id: 'mcq', label: 'QCM' },
                        { id: 'open', label: 'Libres' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMode(item.id)}
                        className={`h-11 sm:h-9 rounded-xl sm:rounded-lg text-xs font-semibold border active:scale-[0.98] transition-all cursor-pointer ${
                          mode === item.id
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 mb-2">
                    Niveau
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'facile', label: 'Facile' },
                        { id: 'moyen', label: 'Moyen' },
                        { id: 'difficile', label: 'Difficile' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setDifficulty(item.id)}
                        className={`h-11 sm:h-9 rounded-xl sm:rounded-lg text-xs font-semibold border active:scale-[0.98] transition-all cursor-pointer ${
                          difficulty === item.id
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 mb-2">
                    Nombre
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[3, 5, 8].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setQuestionCount(n)}
                        className={`h-11 sm:h-9 rounded-xl sm:rounded-lg text-xs font-semibold border tabular-nums active:scale-[0.98] transition-all cursor-pointer ${
                          questionCount === n
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                            : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {n}
                        <span className="hidden sm:inline"> questions</span>
                        <span className="sm:hidden"> q.</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Action bar */}
              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
                {selectedLessonId ? (
                  <button
                    type="button"
                    onClick={() => onOpenLesson(selectedLessonId)}
                    className="inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[44px] sm:min-h-0 text-sm font-medium text-slate-600 dark:text-zinc-400 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    Relire cette leçon avant de commencer
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => void startQuiz()}
                  disabled={!selectedLessonId}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-12 sm:h-11 px-6 rounded-xl sm:rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] disabled:bg-slate-300 dark:disabled:bg-zinc-800 text-white text-sm font-semibold transition-all cursor-pointer disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-4 h-4" />
                  Générer le quiz
                </button>
              </div>
            </div>
          )}

          {/* Quick-pick recent lessons */}
          {recentLessons.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 mb-3">
                Lancer rapidement sur vos dernières leçons
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {recentLessons.map((lesson) => {
                  const subj = subjectById[lesson.subjectId];
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => {
                        setSelectedSubjectId('all');
                        setSelectedLessonId(lesson.id);
                        void startQuiz(lesson.id);
                      }}
                      className="text-left rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-emerald-300 dark:hover:border-emerald-700 p-4 transition-colors cursor-pointer group"
                    >
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mb-1">
                        {subj?.name || 'Cours'}
                      </p>
                      <p className="font-display text-sm font-semibold text-slate-900 dark:text-zinc-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 leading-snug line-clamp-2">
                        {lesson.title}
                      </p>
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-3 inline-flex items-center gap-1">
                        Poser des questions
                        <ArrowRight className="w-3 h-3" />
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Phase 2: Loading */}
      {phase === 'loading' && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-10 sm:p-12 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 animate-spin mx-auto" />
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-zinc-100">
            {loadingSlow
              ? 'Rédaction et vérification des questions…'
              : 'Lecture de la leçon et préparation du quiz…'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
            {activeLesson?.title || 'Analyse du document en cours.'}
            {loadingSlow && ' Merci de patienter encore quelques instants.'}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleCancelLoading}
              className="text-xs font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200 underline underline-offset-2 cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Phase 3: Active Quiz */}
      {phase === 'active' && currentQuestion && activeLesson && (
        <div className="space-y-5">
          {/* Progress header */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4 text-xs">
              <span className="text-slate-500 dark:text-zinc-400 truncate">
                {isRetryMistakesRound && (
                  <strong className="font-semibold text-amber-700 dark:text-amber-400 mr-1.5">
                    Rattrapage ·
                  </strong>
                )}
                {subjectById[activeLesson.subjectId]?.name || 'Cours'} ·{' '}
                <strong className="font-semibold text-slate-700 dark:text-zinc-200">
                  {activeLesson.title}
                </strong>
              </span>
              <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums whitespace-nowrap">
                Question {currentIndex + 1} / {questions.length}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                Quiz IA personnalisé à partir de la leçon
              </span>
              <span className="hidden sm:inline text-slate-400 dark:text-zinc-500">
                {currentAnswer
                  ? 'Entrée : suivante'
                  : currentQuestion.type === 'mcq'
                    ? 'Clavier : A-D / 1-4'
                    : 'Ctrl+Entrée : valider'}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{
                  width: `${Math.round(((currentIndex + (currentAnswer ? 1 : 0)) / questions.length) * 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Question card */}
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 sm:p-8 space-y-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <HelpCircle className="w-3.5 h-3.5" />
                  {currentQuestion.type === 'mcq'
                    ? 'Question à choix multiples'
                    : 'Question ouverte'}
                </span>
                {currentQuestion.hint && !currentAnswer && (
                  <button
                    type="button"
                    onClick={() => setShowHint((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 cursor-pointer"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    {showHint ? 'Masquer l’indice' : 'Voir un indice'}
                  </button>
                )}
              </div>

              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100 leading-snug">
                {currentQuestion.question}
              </h2>

              {showHint && currentQuestion.hint && !currentAnswer && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                  <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>{currentQuestion.hint}</span>
                </div>
              )}
            </div>

            {/* MCQ choices */}
            {currentQuestion.type === 'mcq' && (
              <div className="space-y-2.5">
                {currentQuestion.options.map((option, idx) => {
                  const answered = Boolean(currentAnswer);
                  const isSelected = currentAnswer?.selectedIndex === idx;
                  const isRightChoice = idx === currentQuestion.correctIndex;

                  let styleClass =
                    'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-emerald-400 dark:hover:border-emerald-600 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/25 text-slate-800 dark:text-zinc-200';
                  if (answered) {
                    if (isRightChoice) {
                      styleClass =
                        'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-950 dark:text-emerald-100';
                    } else if (isSelected && !isRightChoice) {
                      styleClass =
                        'border-red-400 dark:border-red-700 bg-red-50 dark:bg-red-950/40 text-red-950 dark:text-red-100';
                    } else {
                      styleClass =
                        'border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950 text-slate-500 dark:text-zinc-500';
                    }
                  }

                  return (
                    <button
                      key={`${currentQuestion.id}-${idx}`}
                      type="button"
                      disabled={answered}
                      onClick={() => handleSelectMcq(idx)}
                      className={`w-full text-left flex items-start gap-3.5 rounded-xl border px-4 py-3.5 transition-colors ${
                        answered ? 'cursor-default' : 'cursor-pointer'
                      } ${styleClass}`}
                    >
                      <span
                        className={`w-7 h-7 rounded-md text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 border ${
                          answered && isRightChoice
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : answered && isSelected && !isRightChoice
                              ? 'bg-red-600 border-red-600 text-white'
                              : 'bg-slate-50 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200'
                        }`}
                      >
                        {OPTION_LETTERS[idx] || idx + 1}
                      </span>
                      <span className="text-sm sm:text-[15px] leading-relaxed flex-1 pt-0.5">
                        {option}
                      </span>
                      {answered && isRightChoice && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                      )}
                      {answered && isSelected && !isRightChoice && (
                        <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-1" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Open-ended answer input */}
            {currentQuestion.type === 'open' && !currentAnswer && (
              <div className="space-y-3">
                <textarea
                  value={openDraft}
                  onChange={(e) => setOpenDraft(e.target.value)}
                  rows={4}
                  placeholder="Rédigez votre réponse à partir de ce que vous avez retenu de la leçon…"
                  disabled={evaluating}
                  className="w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/50 dark:bg-zinc-900 px-4 py-3 text-base sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 disabled:opacity-60"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSubmitOpen()}
                    disabled={evaluating || openDraft.trim().length === 0}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-12 sm:h-10 px-5 rounded-xl sm:rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] disabled:bg-slate-300 dark:disabled:bg-zinc-800 text-white text-sm font-semibold transition-all cursor-pointer disabled:cursor-not-allowed"
                  >
                    {evaluating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Correction en cours…
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        Vérifier ma réponse
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Open-ended user answer preview after submit */}
            {currentQuestion.type === 'open' && currentAnswer?.userText && (
              <div className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400 mb-1">
                  Votre réponse
                </p>
                <p className="text-sm text-slate-800 dark:text-zinc-200 whitespace-pre-wrap">
                  {currentAnswer.userText}
                </p>
              </div>
            )}

            {/* Instant feedback panel */}
            {currentAnswer && (
              <div
                className={`rounded-xl border p-5 space-y-3 ${
                  currentAnswer.status === 'correct'
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/35'
                    : currentAnswer.status === 'partial'
                      ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/35'
                      : 'border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/35'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {currentAnswer.status === 'correct' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    ) : currentAnswer.status === 'partial' ? (
                      <AlertCircle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0" />
                    )}
                    <p
                      className={`font-display text-base font-bold ${
                        currentAnswer.status === 'correct'
                          ? 'text-emerald-900 dark:text-emerald-200'
                          : currentAnswer.status === 'partial'
                            ? 'text-amber-900 dark:text-amber-200'
                            : 'text-red-900 dark:text-red-200'
                      }`}
                    >
                      {currentAnswer.status === 'correct'
                        ? 'Bonne réponse'
                        : currentAnswer.status === 'partial'
                          ? 'Presque !'
                          : 'À revoir'}
                    </p>
                  </div>
                  {currentQuestion.type === 'open' && (
                    <span className="text-sm font-bold tabular-nums text-slate-800 dark:text-zinc-100">
                      {currentAnswer.score} / 100
                    </span>
                  )}
                </div>

                <p className="text-sm text-slate-800 dark:text-zinc-200 leading-relaxed">
                  {currentAnswer.feedback}
                </p>

                {currentAnswer.strengths.length > 0 && (
                  <div className="text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 space-y-1">
                    <p className="font-semibold">Points réussis :</p>
                    <ul className="list-disc pl-5 space-y-0.5 text-emerald-800 dark:text-emerald-300">
                      {currentAnswer.strengths.map((point, idx) => (
                        <li key={idx}>{point}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {currentAnswer.missingPoints.length > 0 && currentAnswer.score < 100 && (
                  <div className="text-xs sm:text-sm text-slate-900 dark:text-zinc-100 space-y-1">
                    <p className="font-semibold">
                      {currentAnswer.isCorrect ? 'Pour aller plus loin :' : 'À compléter :'}
                    </p>
                    <ul className="list-disc pl-5 space-y-0.5 text-slate-700 dark:text-zinc-300">
                      {currentAnswer.missingPoints.map((point, idx) => (
                        <li key={idx}>{point}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {!currentAnswer.isCorrect && currentAnswer.correction && (
                  <p className="text-sm text-slate-900 dark:text-zinc-100">
                    <span className="font-semibold">Réponse attendue :</span>{' '}
                    {currentAnswer.correction}
                  </p>
                )}

                {currentQuestion.explanation && (
                  <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                    {currentQuestion.explanation}
                  </p>
                )}

                {currentQuestion.sourceExcerpt && (
                  <div className="flex items-start gap-2 pt-2 border-t border-black/10 dark:border-white/10 text-xs text-slate-600 dark:text-zinc-400 italic">
                    <Quote className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400 dark:text-zinc-500" />
                    <span>Extrait de la leçon : « {currentQuestion.sourceExcerpt} »</span>
                  </div>
                )}

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-12 sm:h-10 px-5 rounded-xl sm:rounded-lg bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 active:scale-[0.99] text-white text-sm font-semibold transition-all cursor-pointer"
                  >
                    {currentIndex + 1 < questions.length ? (
                      <>
                        Question suivante
                        <ArrowRight className="w-4 h-4" />
                      </>
                    ) : (
                      <>
                        Voir mon bilan
                        <CheckCircle2 className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Phase 4: Summary */}
      {phase === 'summary' && activeLesson && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-7 sm:p-9 text-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
              {isRetryMistakesRound ? 'Rattrapage · ' : ''}
              {subjectById[activeLesson.subjectId]?.name || 'Cours'} · {activeLesson.title}
            </p>
            <p className="font-display text-5xl font-bold text-slate-900 dark:text-zinc-100 tabular-nums mt-3">
              {summaryStats.percent}%
            </p>
            <p className="text-sm text-slate-600 dark:text-zinc-400 mt-2">
              {summaryStats.correct} bonne{summaryStats.correct > 1 ? 's' : ''} réponse
              {summaryStats.correct > 1 ? 's' : ''} sur {summaryStats.total} question
              {summaryStats.total > 1 ? 's' : ''}.{' '}
              {summaryStats.percent >= 80
                ? 'Excellente maîtrise de la leçon !'
                : summaryStats.percent >= 50
                  ? 'Bon travail, relisez les points signalés pour consolider.'
                  : 'Prenez quelques minutes pour relire la leçon puis réessayez.'}
            </p>

            <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3">
              {summaryStats.missed > 0 && (
                <button
                  type="button"
                  onClick={handleRetryMistakes}
                  className="inline-flex items-center justify-center gap-2 h-12 sm:h-10 px-5 rounded-xl sm:rounded-lg bg-amber-600 hover:bg-amber-700 active:scale-[0.99] text-white text-sm font-semibold transition-all cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Refaire les erreurs ({summaryStats.missed})
                </button>
              )}
              <button
                type="button"
                onClick={() => void startQuiz(activeLesson.id, true)}
                className="inline-flex items-center justify-center gap-2 h-12 sm:h-10 px-5 rounded-xl sm:rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-sm font-semibold transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Nouvelles questions
              </button>
              <button
                type="button"
                onClick={() => onOpenLesson(activeLesson.id)}
                className="inline-flex items-center justify-center gap-2 h-12 sm:h-10 px-5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 active:scale-[0.99] text-sm font-semibold transition-all cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                Ouvrir la leçon
              </button>
              <button
                type="button"
                onClick={handleResetToSetup}
                className="inline-flex items-center justify-center gap-2 h-11 sm:h-10 px-4 rounded-xl sm:rounded-lg text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 text-sm font-medium transition-colors cursor-pointer"
              >
                Choisir une autre leçon
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
            {questions.map((q, idx) => {
              const a = answers[q.id];
              const status: AnswerStatus = a?.status || 'incorrect';
              const ok = status === 'correct';
              return (
                <div key={q.id} className="p-5 space-y-2">
                  <div className="flex items-start gap-3">
                    {ok ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : status === 'partial' ? (
                      <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400 mb-0.5">
                        Question {idx + 1} · {q.type === 'mcq' ? 'QCM' : 'Réponse libre'}
                        {q.type === 'open' && a ? ` · ${a.score}/100` : ''}
                      </p>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-zinc-100">
                        {q.question}
                      </h3>
                      {a?.userText && (
                        <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1">
                          <span className="font-medium text-slate-800 dark:text-zinc-200">
                            Votre réponse :
                          </span>{' '}
                          {a.userText}
                        </p>
                      )}
                      {q.type === 'mcq' && a?.selectedIndex !== undefined && (
                        <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1">
                          <span className="font-medium text-slate-800 dark:text-zinc-200">
                            Votre choix :
                          </span>{' '}
                          {q.options[a.selectedIndex]}
                        </p>
                      )}
                      {!ok && (
                        <p className="text-sm text-emerald-800 dark:text-emerald-400 mt-1">
                          <span className="font-semibold">Réponse attendue :</span>{' '}
                          {a?.correction || q.expectedAnswer}
                        </p>
                      )}
                      {q.explanation && (
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Lock,
  Search,
  Settings,
} from 'lucide-react';
import {
  formatCountdown,
  formatDateFr,
  type AccessSummary,
} from '../lib/access';
import type { HistoryItem, Lesson, Subject, UserProfile, ViewMode } from '../lib/types';
import { SubjectIcon } from './SubjectIcon';

interface HomeViewProps {
  profile: UserProfile | null;
  subjects: Subject[];
  lessons: Lesson[];
  history: HistoryItem[];
  access: AccessSummary;
  isAdmin: boolean;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onOpenSubject: (subjectId: string) => void;
  onOpenLesson: (lessonId: string) => void;
  onOpenSubscription: () => void;
  onOpenAdmin: () => void;
}

export function HomeView({
  profile,
  subjects,
  lessons,
  history,
  access,
  isAdmin,
  viewMode,
  onViewModeChange,
  onOpenSubject,
  onOpenLesson,
  onOpenSubscription,
  onOpenAdmin,
}: HomeViewProps) {
  const [search, setSearch] = useState('');

  const lessonCountBySubject = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const lesson of lessons) {
      if (lesson.published) {
        counts[lesson.subjectId] = (counts[lesson.subjectId] || 0) + 1;
      }
    }
    return counts;
  }, [lessons]);

  const subjectById = useMemo(() => {
    const map: Record<string, Subject> = {};
    for (const s of subjects) map[s.id] = s;
    return map;
  }, [subjects]);

  const trimmedSearch = search.trim().toLowerCase();

  const matchingSubjects = useMemo(() => {
    if (!trimmedSearch) return subjects;
    return subjects.filter(
      (s) =>
        s.name.toLowerCase().includes(trimmedSearch) ||
        s.code.toLowerCase().includes(trimmedSearch) ||
        s.description.toLowerCase().includes(trimmedSearch),
    );
  }, [subjects, trimmedSearch]);

  const matchingLessons = useMemo(() => {
    if (!trimmedSearch) return [];
    return lessons
      .filter(
        (l) =>
          (isAdmin || l.published) &&
          (l.title.toLowerCase().includes(trimmedSearch) ||
            l.description.toLowerCase().includes(trimmedSearch)),
      )
      .slice(0, 12);
  }, [lessons, trimmedSearch, isAdmin]);

  const resumeItem = useMemo(() => {
    if (history.length > 0) {
      const top = history[0];
      const lesson = lessons.find((l) => l.id === top.lessonId);
      if (lesson) {
        return { lesson, scrollPercent: top.scrollPercent };
      }
    }
    if (profile?.lastLessonId) {
      const lesson = lessons.find((l) => l.id === profile.lastLessonId);
      if (lesson) {
        return { lesson, scrollPercent: 0 };
      }
    }
    return null;
  }, [history, lessons, profile]);

  const firstName = profile?.displayName?.split(' ')[0] || 'Élève';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-16">
      {/* Calm Notes-Style Greeting + Access Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 sm:mb-8">
        <div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-slate-900">
            Bonjour, {firstName}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600">
            {access.state === 'admin' && (
              <span>Espace Administrateur DSP DASP · Accès complet</span>
            )}
            {access.state === 'active' && (
              <span>
                Abonnement actif · Expire le{' '}
                <span className="font-mono tabular-nums text-slate-800">
                  {formatDateFr(access.subscriptionExpiresAtMs)}
                </span>
              </span>
            )}
            {access.state === 'trial' && (
              <>
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                  <Clock className="w-3.5 h-3.5" />
                  Essai gratuit
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-800 font-medium">
                  {formatCountdown(access.remainingMs)}
                </span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenSubscription}
                  className="text-emerald-700 hover:text-emerald-800 underline underline-offset-2 cursor-pointer"
                >
                  Activer via Wave
                </button>
              </>
            )}
            {access.state === 'expired' && (
              <>
                <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                  <Lock className="w-3.5 h-3.5" />
                  Essai de 24h terminé
                </span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenSubscription}
                  className="text-emerald-700 font-semibold hover:text-emerald-800 underline underline-offset-2 cursor-pointer"
                >
                  Payer 300 FCFA avec Wave
                </button>
              </>
            )}
          </div>
        </div>

        {/* Search + View Toggle Toolbar */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une matière…"
              className="w-full h-11 sm:h-10 pl-9 pr-3 rounded-xl sm:rounded-lg border border-slate-200 bg-slate-50/70 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
            />
          </div>

          <div
            className="flex items-center p-1 rounded-xl sm:rounded-lg bg-slate-100 shrink-0"
            role="group"
            aria-label="Mode d'affichage"
          >
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              title="Affichage en grille"
              aria-pressed={viewMode === 'grid'}
              className={`min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg sm:rounded-md transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              title="Affichage en liste"
              aria-pressed={viewMode === 'list'}
              className={`min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg sm:rounded-md transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Subtle Expired Access Banner */}
      {access.state === 'expired' && (
        <div className="mb-8 rounded-xl border border-amber-200 bg-amber-50/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="font-display text-base font-semibold text-slate-900">
              Débloquez l'accès complet aux leçons
            </p>
            <p className="text-sm text-slate-600 mt-1">
              Votre période d'essai gratuite de 24 heures est arrivée à échéance. Activez 30 jours
              d'accès pour 300 FCFA via Wave.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSubscription}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Payer avec Wave
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Resume Reading Strip (only when student has a recent lesson & not searching) */}
      {!trimmedSearch && resumeItem && (
        <section className="mb-7 sm:mb-10">
          <button
            type="button"
            onClick={() => onOpenLesson(resumeItem.lesson.id)}
            className="w-full min-h-[60px] text-left rounded-2xl sm:rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/50 hover:border-emerald-200 active:scale-[0.99] transition-all px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-3 cursor-pointer group"
          >
            <div className="min-w-0">
              <p className="text-xs font-medium text-emerald-700">
                Reprendre la lecture ·{' '}
                {subjectById[resumeItem.lesson.subjectId]?.name || 'Cours'}
                {resumeItem.scrollPercent > 0 && (
                  <span className="font-mono tabular-nums">
                    {' '}
                    · {resumeItem.scrollPercent}%
                  </span>
                )}
              </p>
              <p className="font-display text-base font-semibold text-slate-900 truncate mt-0.5">
                {resumeItem.lesson.title}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 shrink-0 group-hover:translate-x-0.5 transition-transform">
              Ouvrir
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </section>
      )}

      {/* Empty Subjects State (before admin initializes catalog) */}
      {subjects.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-10 text-center">
          <h2 className="font-display text-xl font-semibold text-slate-900 mb-2">
            Aucune matière enregistrée pour le moment
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">
            {isAdmin
              ? 'Rendez-vous dans votre espace administrateur pour initialiser les 6 matières (SVT, GH, EC COM, GO, MATHS, MUSIQUE) en un clic.'
              : 'L’administrateur DSP DASP est en train de préparer les cours. Revenez très bientôt.'}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              Ouvrir l'espace administrateur
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Subjects Section */}
          <section>
            <div className="flex items-baseline justify-between gap-4 mb-5">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Matières
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {matchingSubjects.length}{' '}
                {matchingSubjects.length > 1 ? 'matières' : 'matière'}
              </span>
            </div>

            {matchingSubjects.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                Aucune matière ne correspond à « {search} ».
              </p>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {matchingSubjects.map((subject) => {
                  const count = lessonCountBySubject[subject.id] || 0;
                  return (
                    <button
                      key={subject.id}
                      type="button"
                      onClick={() => onOpenSubject(subject.id)}
                      className="text-left rounded-2xl sm:rounded-xl border border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50/40 active:scale-[0.98] p-4 sm:p-5 transition-all flex flex-col gap-3 sm:gap-4 cursor-pointer group"
                    >
                      <div className="flex items-start justify-between gap-2 sm:gap-4">
                        <SubjectIcon icon={subject.icon} color={subject.color} size="md" />
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-all mt-1 shrink-0" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display text-base sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                          {subject.name}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 mt-1 line-clamp-2 leading-snug sm:leading-relaxed">
                          {subject.description}
                        </p>
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-500 mt-auto pt-0.5 tabular-nums">
                        {count} {count > 1 ? 'leçons' : 'leçon'}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                {matchingSubjects.map((subject) => {
                  const count = lessonCountBySubject[subject.id] || 0;
                  return (
                    <button
                      key={subject.id}
                      type="button"
                      onClick={() => onOpenSubject(subject.id)}
                      className="w-full text-left px-5 py-4 hover:bg-slate-50/80 transition-colors flex items-center gap-4 cursor-pointer group"
                    >
                      <SubjectIcon icon={subject.icon} color={subject.color} size="md" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline gap-2">
                          <h3 className="font-display text-base font-semibold text-slate-900">
                            {subject.name}
                          </h3>
                          <span className="text-xs text-slate-500 tabular-nums">
                            · {count} {count > 1 ? 'leçons' : 'leçon'}
                          </span>
                        </div>
                        <p className="text-sm text-slate-600 truncate mt-0.5">
                          {subject.description}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Instant Search Results for Lessons */}
          {trimmedSearch && (
            <section className="mt-10 pt-8 border-t border-slate-200">
              <div className="flex items-baseline justify-between gap-4 mb-4">
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Leçons correspondantes
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {matchingLessons.length} résultat{matchingLessons.length > 1 ? 's' : ''}
                </span>
              </div>
              {matchingLessons.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Aucune leçon trouvée pour « {search} ».
                </p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
                  {matchingLessons.map((lesson) => (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => onOpenLesson(lesson.id)}
                      className="w-full text-left px-5 py-4 hover:bg-slate-50 transition-colors flex items-center justify-between gap-4 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500 mb-0.5">
                          {subjectById[lesson.subjectId]?.name || 'Cours'} ·{' '}
                          <span className="tabular-nums">{lesson.estimatedMinutes} min</span>
                          {!lesson.published && ' · Brouillon'}
                        </p>
                        <p className="font-display text-base font-semibold text-slate-900 truncate">
                          {lesson.title}
                        </p>
                        {lesson.description && (
                          <p className="text-sm text-slate-600 truncate mt-0.5">
                            {lesson.description}
                          </p>
                        )}
                      </div>
                      {!access.hasAccess ? (
                        <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Lock,
  Search,
  Star,
} from 'lucide-react';
import type { AccessSummary } from '../lib/access';
import type { HistoryItem, Lesson, Subject, ViewMode } from '../lib/types';
import { SubjectIcon } from './SubjectIcon';

interface SubjectLessonsViewProps {
  subject: Subject;
  lessons: Lesson[];
  favoriteIds: Set<string>;
  historyByLessonId: Record<string, HistoryItem>;
  access: AccessSummary;
  isAdmin: boolean;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onBack: () => void;
  onOpenLesson: (lessonId: string) => void;
  onToggleFavorite: (lesson: Lesson) => void;
  onOpenSubscription: () => void;
}

export function SubjectLessonsView({
  subject,
  lessons,
  favoriteIds,
  historyByLessonId,
  access,
  isAdmin,
  viewMode,
  onViewModeChange,
  onBack,
  onOpenLesson,
  onToggleFavorite,
  onOpenSubscription,
}: SubjectLessonsViewProps) {
  const [search, setSearch] = useState('');

  const filteredLessons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lessons
      .filter((l) => l.subjectId === subject.id && (isAdmin || l.published))
      .filter(
        (l) =>
          !q ||
          l.title.toLowerCase().includes(q) ||
          l.description.toLowerCase().includes(q),
      );
  }, [lessons, subject.id, isAdmin, search]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-16">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 min-h-[40px] -ml-1.5 px-1.5 rounded-lg text-sm font-medium text-slate-600 hover:text-emerald-700 hover:bg-slate-50 active:bg-slate-100 transition-colors mb-4 sm:mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour aux matières
      </button>

      {/* Subject Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 sm:gap-6 pb-6 sm:pb-7 border-b border-slate-200 mb-6 sm:mb-7">
        <div className="flex items-start gap-3.5 sm:gap-4">
          <SubjectIcon icon={subject.icon} color={subject.color} size="lg" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {subject.name}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-1 max-w-xl leading-relaxed">
              {subject.description}
            </p>
            <p className="text-xs text-slate-500 mt-2 tabular-nums">
              {filteredLessons.length}{' '}
              {filteredLessons.length > 1 ? 'leçons disponibles' : 'leçon disponible'}
            </p>
          </div>
        </div>

        {/* Search + View Mode */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Chercher en ${subject.name}…`}
              className="w-full h-11 sm:h-10 pl-9 pr-3 rounded-xl sm:rounded-lg border border-slate-200 bg-slate-50/70 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
            />
          </div>

          <div
            className="flex items-center p-1 rounded-xl sm:rounded-lg bg-slate-100 shrink-0"
            role="group"
            aria-label="Mode d'affichage des leçons"
          >
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              title="Vue grille"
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
              title="Vue liste"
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

      {/* Expired Lock Notice */}
      {!access.hasAccess && (
        <div className="mb-7 rounded-xl border border-amber-200 bg-amber-50/60 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-slate-700">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Votre essai gratuit est expiré. Activez votre abonnement Wave (300 FCFA) pour lire
              le contenu complet et les PDF.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSubscription}
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Payer avec Wave
          </button>
        </div>
      )}

      {/* Lessons List / Grid */}
      {filteredLessons.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-10 text-center">
          <p className="font-display text-base font-semibold text-slate-900">
            {search
              ? `Aucune leçon ne correspond à « ${search} »`
              : `Aucune leçon publiée en ${subject.name}`}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {search
              ? 'Essayez un autre mot-clé.'
              : 'De nouvelles fiches de cours apparaîtront ici dès leur publication.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLessons.map((lesson, idx) => {
            const isFav = favoriteIds.has(lesson.id);
            const prog = historyByLessonId[lesson.id]?.scrollPercent ?? 0;
            const metaParts = [`${lesson.estimatedMinutes} min`];
            if (lesson.hasPdf) metaParts.push('Doc');
            if (lesson.hasImages) metaParts.push('Images');
            if (!lesson.published) metaParts.push('Brouillon');

            return (
              <article
                key={lesson.id}
                className="rounded-xl border border-slate-200 bg-white hover:border-emerald-300 transition-colors flex flex-col"
              >
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(lesson);
                      }}
                      aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                      className={`p-1.5 -m-1.5 rounded-md transition-colors cursor-pointer ${
                        isFav
                          ? 'text-amber-500 hover:text-amber-600'
                          : 'text-slate-300 hover:text-slate-600'
                      }`}
                    >
                      <Star className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenLesson(lesson.id)}
                    className="text-left flex-1 flex flex-col cursor-pointer group"
                  >
                    <h2 className="font-display text-lg font-semibold text-slate-900 group-hover:text-emerald-700 transition-colors leading-snug">
                      {lesson.title}
                    </h2>
                    {lesson.description && (
                      <p className="text-sm text-slate-600 mt-2 line-clamp-3 leading-relaxed">
                        {lesson.description}
                      </p>
                    )}

                    <div className="mt-auto pt-4 flex items-center justify-between gap-3 text-xs text-slate-500">
                      <span>{metaParts.join(' · ')}</span>
                      {!access.hasAccess ? (
                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : prog > 0 ? (
                        <span className="font-mono tabular-nums text-emerald-700">
                          {prog}% lu
                        </span>
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 shrink-0" />
                      )}
                    </div>
                  </button>
                </div>
                {prog > 0 && access.hasAccess && (
                  <div className="h-0.5 bg-slate-100 rounded-b-xl overflow-hidden">
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${Math.min(100, prog)}%` }}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
          {filteredLessons.map((lesson, idx) => {
            const isFav = favoriteIds.has(lesson.id);
            const prog = historyByLessonId[lesson.id]?.scrollPercent ?? 0;
            const metaParts = [`${lesson.estimatedMinutes} min`];
            if (lesson.hasPdf) metaParts.push('PDF');
            if (lesson.hasImages) metaParts.push('Images');
            if (prog > 0 && access.hasAccess) metaParts.push(`${prog}% lu`);
            if (!lesson.published) metaParts.push('Brouillon');

            return (
              <div
                key={lesson.id}
                className="px-5 py-4 hover:bg-slate-50/70 transition-colors flex items-center gap-4"
              >
                <span className="text-xs font-mono tabular-nums text-slate-400 w-6 shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenLesson(lesson.id)}
                  className="flex-1 min-w-0 text-left cursor-pointer group"
                >
                  <h2 className="font-display text-base font-semibold text-slate-900 group-hover:text-emerald-700 transition-colors truncate">
                    {lesson.title}
                  </h2>
                  {lesson.description && (
                    <p className="text-sm text-slate-600 truncate mt-0.5">
                      {lesson.description}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 mt-1">{metaParts.join(' · ')}</p>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(lesson)}
                  aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                  className={`p-2 rounded-lg transition-colors cursor-pointer shrink-0 ${
                    isFav ? 'text-amber-500' : 'text-slate-300 hover:text-slate-600'
                  }`}
                >
                  <Star className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLesson(lesson.id)}
                  aria-label="Ouvrir la leçon"
                  className="p-1 text-slate-400 hover:text-emerald-700 cursor-pointer shrink-0"
                >
                  {!access.hasAccess ? (
                    <Lock className="w-4 h-4 text-amber-600" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

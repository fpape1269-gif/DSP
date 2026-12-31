import { useMemo, useState } from 'react';
import { ChevronRight, Clock, LayoutGrid, List, Lock, Search, Star } from 'lucide-react';
import { formatDateTimeFr, type AccessSummary } from '../lib/access';
import type { FavoriteItem, HistoryItem, Lesson, Subject, ViewMode } from '../lib/types';

interface StudentLibraryViewProps {
  mode: 'favorites' | 'history';
  subjects: Subject[];
  lessons: Lesson[];
  favorites: FavoriteItem[];
  history: HistoryItem[];
  access: AccessSummary;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onOpenLesson: (lessonId: string) => void;
  onToggleFavorite: (lesson: Lesson) => void;
}

export function StudentLibraryView({
  mode,
  subjects,
  lessons,
  favorites,
  history,
  access,
  viewMode,
  onViewModeChange,
  onOpenLesson,
  onToggleFavorite,
}: StudentLibraryViewProps) {
  const [search, setSearch] = useState('');

  const subjectById = useMemo(() => {
    const map: Record<string, Subject> = {};
    for (const s of subjects) map[s.id] = s;
    return map;
  }, [subjects]);

  const lessonById = useMemo(() => {
    const map: Record<string, Lesson> = {};
    for (const l of lessons) map[l.id] = l;
    return map;
  }, [lessons]);

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.lessonId)), [favorites]);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const raw =
      mode === 'favorites'
        ? favorites.map((f) => ({
            lessonId: f.lessonId,
            subjectId: f.subjectId,
            title: f.title,
            timestampMs: f.createdAt?.toMillis() ?? null,
            scrollPercent: null as number | null,
          }))
        : history.map((h) => ({
            lessonId: h.lessonId,
            subjectId: h.subjectId,
            title: h.title,
            timestampMs: h.lastReadAt?.toMillis() ?? null,
            scrollPercent: h.scrollPercent,
          }));

    return raw
      .map((entry) => ({ ...entry, lesson: lessonById[entry.lessonId] }))
      .filter((entry) => {
        if (!entry.lesson) return false;
        if (!q) return true;
        const subjectName = subjectById[entry.subjectId]?.name.toLowerCase() || '';
        return (
          entry.title.toLowerCase().includes(q) ||
          subjectName.includes(q) ||
          entry.lesson.description.toLowerCase().includes(q)
        );
      });
  }, [mode, favorites, history, lessonById, subjectById, search]);

  const title = mode === 'favorites' ? 'Favoris' : 'Récemment consultées';
  const subtitle =
    mode === 'favorites'
      ? 'Vos leçons enregistrées pour réviser rapidement.'
      : 'Reprenez vos dernières lectures là où vous vous êtes arrêté.';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-10 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 sm:pb-6 border-b border-slate-200 mb-6 sm:mb-7">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {title}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrer…"
              className="w-full h-11 sm:h-10 pl-9 pr-3 rounded-xl sm:rounded-lg border border-slate-200 bg-slate-50/70 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
          <div className="flex items-center p-1 rounded-xl sm:rounded-lg bg-slate-100 shrink-0">
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              aria-label="Vue grille"
              className={`min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg sm:rounded-md cursor-pointer ${
                viewMode === 'grid' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              aria-label="Vue liste"
              className={`min-h-[38px] min-w-[38px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-lg sm:rounded-md cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-10 text-center">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            {mode === 'favorites' ? <Star className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
          </div>
          <p className="font-display text-base font-semibold text-slate-900">
            {mode === 'favorites'
              ? 'Aucune leçon en favoris'
              : 'Aucun historique de lecture'}
          </p>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
            {mode === 'favorites'
              ? "Appuyez sur l'étoile d'une leçon pour la retrouver ici facilement."
              : 'Ouvrez une leçon depuis l’accueil pour suivre votre progression.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const lesson = item.lesson!;
            const isFav = favoriteIds.has(lesson.id);
            const subjectName = subjectById[item.subjectId]?.name || 'Cours';
            return (
              <article
                key={item.lessonId}
                className="rounded-xl border border-slate-200 bg-white hover:border-emerald-300 transition-colors flex flex-col"
              >
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="text-xs text-slate-500">{subjectName}</span>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(lesson)}
                      aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                      className={`p-1 -m-1 rounded cursor-pointer ${
                        isFav ? 'text-amber-500' : 'text-slate-300 hover:text-slate-600'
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
                    <h2 className="font-display text-lg font-semibold text-slate-900 group-hover:text-emerald-700 leading-snug">
                      {lesson.title}
                    </h2>
                    <p className="text-xs text-slate-500 mt-auto pt-4 tabular-nums">
                      {item.scrollPercent !== null
                        ? `${item.scrollPercent}% lu · `
                        : ''}
                      {formatDateTimeFr(item.timestampMs)}
                    </p>
                  </button>
                </div>
                {item.scrollPercent !== null && item.scrollPercent > 0 && (
                  <div className="h-0.5 bg-slate-100 rounded-b-xl overflow-hidden">
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${Math.min(100, item.scrollPercent)}%` }}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
          {items.map((item) => {
            const lesson = item.lesson!;
            const isFav = favoriteIds.has(lesson.id);
            const subjectName = subjectById[item.subjectId]?.name || 'Cours';
            return (
              <div
                key={item.lessonId}
                className="px-5 py-4 hover:bg-slate-50/80 transition-colors flex items-center gap-4"
              >
                <button
                  type="button"
                  onClick={() => onOpenLesson(lesson.id)}
                  className="flex-1 min-w-0 text-left cursor-pointer group"
                >
                  <p className="text-xs text-slate-500 mb-0.5">
                    {subjectName}
                    {item.scrollPercent !== null ? ` · ${item.scrollPercent}% lu` : ''} ·{' '}
                    {formatDateTimeFr(item.timestampMs)}
                  </p>
                  <h2 className="font-display text-base font-semibold text-slate-900 group-hover:text-emerald-700 truncate">
                    {lesson.title}
                  </h2>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(lesson)}
                  aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                  className={`p-2 rounded-lg cursor-pointer shrink-0 ${
                    isFav ? 'text-amber-500' : 'text-slate-300 hover:text-slate-600'
                  }`}
                >
                  <Star className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                </button>
                {!access.hasAccess ? (
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

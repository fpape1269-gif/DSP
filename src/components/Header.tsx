import { BookOpen, BrainCircuit, CreditCard, LogOut, Settings, Shield, Star } from 'lucide-react';
import type { AppRoute, UserProfile } from '../lib/types';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  user: UserProfile | null;
  isAdmin: boolean;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

export function Header({
  route,
  onNavigate,
  user,
  isAdmin,
  onOpenSettings,
  onSignOut,
}: HeaderProps) {
  const isNavActive = (target: AppRoute) => {
    if (target === 'home' && (route === 'home' || route === 'subject' || route === 'lesson')) {
      return true;
    }
    return route === target;
  };

  const navItems: { id: AppRoute; label: string; icon: typeof BookOpen }[] = [
    { id: 'home', label: 'Matières', icon: BookOpen },
    { id: 'favorites', label: 'Favoris', icon: Star },
    { id: 'quiz', label: 'Quiz IA', icon: BrainCircuit },
    { id: 'subscription', label: 'Abonnement', icon: CreditCard },
  ];

  if (isAdmin) {
    navItems.push({ id: 'admin', label: 'Admin', icon: Shield });
  }

  return (
    <>
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-black/95 backdrop-blur-md border-b border-slate-200/80 dark:border-zinc-800/90">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-50 whitespace-nowrap shrink-0 cursor-pointer hover:text-emerald-700 dark:hover:text-emerald-400 active:opacity-80 transition-colors min-h-[40px] flex items-center"
          >
            DSP DASP
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                    active
                      ? 'text-emerald-700 dark:text-emerald-400 border-emerald-600 dark:border-emerald-500'
                      : 'text-slate-600 dark:text-zinc-400 border-transparent hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Install, account & round Settings button */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={onSignOut}
              title={`Déconnexion (${user?.email || ''})`}
              aria-label="Déconnexion"
              className="hidden sm:inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-900 hover:text-slate-900 dark:hover:text-zinc-100 active:scale-[0.97] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Déconnexion</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Paramètres"
              aria-label="Paramètres"
              className="w-10 h-10 rounded-full border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-emerald-700 dark:hover:text-emerald-400 active:scale-[0.95] inline-flex items-center justify-center transition-all shrink-0 cursor-pointer"
            >
              <Settings className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </header>

      {/* Compact Mobile Bottom Tab Bar (56px content + safe area, <= 15% mobile cap) */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-black/95 backdrop-blur-md border-t border-slate-200/90 dark:border-zinc-800 pb-safe"
      >
        <div className="flex items-stretch justify-around h-[58px] px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative flex-1 min-w-0 flex flex-col items-center justify-center gap-1 px-0.5 text-[10px] sm:text-[11px] tracking-tight transition-colors active:bg-slate-50 dark:active:bg-zinc-900 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : 'text-slate-500 dark:text-zinc-400 font-medium'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-b-full bg-emerald-600 dark:bg-emerald-500"
                  />
                )}
                <Icon className="w-[20px] h-[20px] shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}

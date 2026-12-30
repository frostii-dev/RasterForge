import { FolderUp, Keyboard, Moon, Plus, Sun } from 'lucide-react';
import { Button } from './ui/button';
import { PWAInstallButton } from './PWAInstallButton';
import type { AppView } from '../types/image';
import type { Theme } from '../hooks/useTheme';
import { cn } from '../lib/utils';

interface TopBarProps {
  activeView: AppView;
  onViewChange: (view: AppView) => void;
  onAddFilesClick: () => void;
  onAddFolderClick: () => void;
  onOpenShortcuts: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  queueCount: number;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'queue', label: 'Queue' },
  { id: 'formats', label: 'Formats' },
  { id: 'engine', label: 'Engine' },
];

export function TopBar({
  activeView,
  onViewChange,
  onAddFilesClick,
  onAddFolderClick,
  onOpenShortcuts,
  theme,
  onToggleTheme,
  queueCount,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-card">
      <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6 min-w-0">
          <button
            type="button"
            onClick={() => onViewChange('queue')}
            className="text-base font-semibold tracking-tight text-foreground whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-none"
          >
            Raster Forge
          </button>

          <nav aria-label="Main navigation" className="hidden sm:flex items-center gap-5">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onViewChange(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-none',
                    isActive
                      ? 'text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span>
                    {item.label}
                    {item.id === 'queue' && queueCount > 0 && (
                      <span className="ml-1.5 font-mono text-xs tabular-nums text-muted-foreground">
                        {queueCount}
                      </span>
                    )}
                  </span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="rp-nav-indicator absolute inset-x-0 -bottom-[15px] h-[2px] bg-primary"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="hidden sm:inline-flex"
          >
            <Keyboard className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>

          <PWAInstallButton />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onAddFolderClick}
            aria-label="Import folder"
            title="Import folder preserving subfolder structure"
            className="hidden md:inline-flex whitespace-nowrap shrink-0"
          >
            <FolderUp className="h-3.5 w-3.5" />
            Folder
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={onAddFilesClick}
            className="whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Add images</span>
            <span className="sm:hidden">Add</span>
          </Button>
        </div>
      </div>

      {/* Slim mobile view switcher (<640px) — keeps header height under 15% of mobile viewport */}
      <nav
        aria-label="Mobile navigation"
        className="flex sm:hidden items-center gap-1 border-t border-border px-3 py-1"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onViewChange(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex-1 rounded-none py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {item.label}
              {item.id === 'queue' && queueCount > 0 && (
                <span className="ml-1 font-mono text-[11px] tabular-nums opacity-75">
                  {queueCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

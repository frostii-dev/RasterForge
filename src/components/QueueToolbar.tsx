import {
  Archive,
  FolderDown,
  Loader2,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Progress } from './ui/progress';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import type { BatchSizeEstimate, QueueStatusFilter } from '../types/image';
import { formatBytes, formatEstimatedDelta } from '../lib/imageMath';

interface QueueToolbarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  statusFilter: QueueStatusFilter;
  onStatusFilterChange: (value: QueueStatusFilter) => void;
  counts: {
    all: number;
    queued: number;
    done: number;
    error: number;
  };
  selectedCount: number;
  selectedDoneCount: number;
  visibleCount: number;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  onToggleSelectAllVisible: () => void;
  onClearSelection: () => void;
  onRemoveSelected: () => void;
  totalSavedBytes: number;
  batchEstimate?: BatchSizeEstimate | null;
  isConverting: boolean;
  batchProgress: { completed: number; total: number };
  isZipping: boolean;
  zipProgress: number;
  isSavingToFolder: boolean;
  folderSaveProgress: { completed: number; total: number };
  onDownloadZip: () => void;
  onSaveToFolder: () => void;
  onClearCompleted: () => void;
  onClearAll: () => void;
  onOpenMobileSettings: () => void;
}

export function QueueToolbar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  counts,
  selectedCount,
  selectedDoneCount,
  visibleCount,
  allVisibleSelected,
  someVisibleSelected,
  onToggleSelectAllVisible,
  onClearSelection,
  onRemoveSelected,
  totalSavedBytes,
  batchEstimate = null,
  isConverting,
  batchProgress,
  isZipping,
  zipProgress,
  isSavingToFolder,
  folderSaveProgress,
  onDownloadZip,
  onSaveToFolder,
  onClearCompleted,
  onClearAll,
  onOpenMobileSettings,
}: QueueToolbarProps) {
  const exportCount = selectedCount > 0 ? selectedDoneCount : counts.done;
  const exportDisabled = exportCount === 0 || isSavingToFolder || isZipping || isConverting;
  const progressPercent =
    batchProgress.total > 0
      ? Math.round((batchProgress.completed / batchProgress.total) * 100)
      : 0;

  return (
    <div className="shrink-0 border-b border-border bg-card">
      <div className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Select all + Search + Filter */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center min-w-0 flex-1">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Checkbox
              checked={allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false}
              disabled={visibleCount === 0}
              onCheckedChange={() => onToggleSelectAllVisible()}
              aria-label={allVisibleSelected ? 'Deselect all visible images' : 'Select all visible images'}
              title={allVisibleSelected ? 'Deselect all visible' : 'Select all visible'}
            />
            <div className="relative w-full sm:max-w-[220px]">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Filter files…"
                aria-label="Filter queue by filename"
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>

          <Tabs
            value={statusFilter}
            onValueChange={(v) => onStatusFilterChange(v as QueueStatusFilter)}
          >
            <TabsList className="w-full sm:w-auto">
              <TabsTrigger value="all" className="flex-1 sm:flex-initial">
                All <span className="ml-1 font-mono text-[11px] tabular-nums opacity-70">{counts.all}</span>
              </TabsTrigger>
              <TabsTrigger value="queued" className="flex-1 sm:flex-initial">
                Queued <span className="ml-1 font-mono text-[11px] tabular-nums opacity-70">{counts.queued}</span>
              </TabsTrigger>
              <TabsTrigger value="done" className="flex-1 sm:flex-initial">
                Done <span className="ml-1 font-mono text-[11px] tabular-nums opacity-70">{counts.done}</span>
              </TabsTrigger>
              {counts.error > 0 && (
                <TabsTrigger value="error" className="flex-1 sm:flex-initial">
                  Failed <span className="ml-1 font-mono text-[11px] tabular-nums text-destructive">{counts.error}</span>
                </TabsTrigger>
              )}
            </TabsList>
          </Tabs>
        </div>

        {/* Batch Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {selectedCount > 0 ? (
            <div className="flex items-center gap-1.5 mr-1 text-xs">
              <span className="font-mono tabular-nums font-medium text-foreground">
                {selectedCount} selected
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="text-muted-foreground hover:text-foreground underline-offset-2 hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          ) : counts.done > 0 && totalSavedBytes !== 0 ? (
            <span className="hidden xl:inline font-mono text-xs tabular-nums text-muted-foreground mr-1">
              {totalSavedBytes > 0
                ? `Saved ${formatBytes(totalSavedBytes)}`
                : `+${formatBytes(Math.abs(totalSavedBytes))}`}
            </span>
          ) : (
            counts.queued > 0 &&
            batchEstimate &&
            batchEstimate.itemCount > 0 &&
            !isConverting && (
              <span
                title={`Estimated range: ${formatBytes(batchEstimate.totalMinBytes)} – ${formatBytes(batchEstimate.totalMaxBytes)}`}
                className="hidden xl:inline font-mono text-xs tabular-nums text-muted-foreground mr-1"
              >
                {batchEstimate.allPassThrough
                  ? `Pass-through · ${formatBytes(batchEstimate.totalInputBytes)}`
                  : `Est. ~${formatBytes(batchEstimate.totalExpectedBytes)} (${formatEstimatedDelta(batchEstimate.deltaPercent)})`}
              </span>
            )
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenMobileSettings}
            className="lg:hidden"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Settings
          </Button>

          {counts.done > 0 && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSaveToFolder}
                disabled={exportDisabled}
                title={
                  selectedCount > 0
                    ? `Save ${selectedDoneCount} selected converted file${selectedDoneCount === 1 ? '' : 's'} to a local folder`
                    : 'Save converted files directly to a local folder preserving subfolders'
                }
              >
                {isSavingToFolder ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderDown className="h-3.5 w-3.5" />
                )}
                {isSavingToFolder
                  ? `Saving ${folderSaveProgress.completed}/${folderSaveProgress.total || exportCount}`
                  : selectedCount > 0
                    ? `Save (${selectedDoneCount})`
                    : 'Save to folder'}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onDownloadZip}
                disabled={exportDisabled}
              >
                {isZipping ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                {isZipping
                  ? `Zipping ${zipProgress}%`
                  : selectedCount > 0
                    ? `ZIP (${selectedDoneCount})`
                    : `Download ZIP (${counts.done})`}
              </Button>
            </>
          )}

          {selectedCount === 0 && counts.done > 0 && counts.queued > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearCompleted}
              disabled={isConverting}
            >
              Clear done
            </Button>
          )}

          {selectedCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRemoveSelected}
              disabled={isConverting}
              aria-label={`Remove ${selectedCount} selected images`}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Remove</span>
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearAll}
              disabled={counts.all === 0}
              aria-label="Clear All"
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear All</span>
            </Button>
          )}
        </div>
      </div>

      {/* Live Batch Progress Bar */}
      {isConverting && batchProgress.total > 0 && (
        <div className="rp-fade-in border-t border-border bg-muted/30 px-4 py-2.5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium text-foreground">
              Converting batch…
            </span>
            <span className="font-mono tabular-nums text-muted-foreground">
              {batchProgress.completed} / {batchProgress.total} ({progressPercent}%)
            </span>
          </div>
          <Progress value={progressPercent} aria-label="Batch conversion progress" />
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Columns2,
  Download,
  FileImage,
  Loader2,
  Pencil,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import type { ConversionSettings, FormatDescriptor, QueueItem } from '../types/image';
import {
  buildOutputFilename,
  calculateAspectDimensions,
  calculateSavings,
  estimateConvertedFileSize,
  formatBytes,
  formatEstimatedDelta,
} from '../lib/imageMath';
import { cn } from '../lib/utils';

interface QueueRowProps {
  item: QueueItem;
  settings: ConversionSettings;
  targetFormat: FormatDescriptor | undefined;
  isConvertingBatch: boolean;
  selected: boolean;
  onToggleSelect: (id: string, shiftKey: boolean) => void;
  onUpdateStem: (id: string, stem: string) => void;
  onDownload: (item: QueueItem) => void;
  onCompare: (item: QueueItem) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}

export function QueueRow({
  item,
  settings,
  targetFormat,
  isConvertingBatch,
  selected,
  onToggleSelect,
  onUpdateStem,
  onDownload,
  onCompare,
  onRetry,
  onRemove,
}: QueueRowProps) {
  const [editing, setEditing] = useState(false);
  const [draftStem, setDraftStem] = useState(item.customStem);
  const [thumbFailed, setThumbFailed] = useState(false);

  const ext = targetFormat?.extension ?? settings.outputFormat;
  const plannedFilename = buildOutputFilename(
    item.customStem,
    ext,
    settings.filenameSuffix,
    settings.filenamePrefix
  );
  const displayFilename = item.result ? item.result.filename : plannedFilename;

  const targetDims = item.inspection
    ? settings.resizeMode !== 'none' || targetFormat?.maxDimension
      ? calculateAspectDimensions(
          item.inspection.width,
          item.inspection.height,
          settings.resizeMode,
          settings.width,
          settings.height,
          {
            lockAspectRatio: settings.lockAspectRatio,
            noUpscale: settings.noUpscale,
            maxDimension: targetFormat?.maxDimension,
            fitMode: settings.resizeFitMode,
          }
        )
      : { width: item.inspection.width, height: item.inspection.height }
    : null;

  const sizeEstimate =
    item.status === 'queued'
      ? estimateConvertedFileSize(
          item.originalSize,
          item.inspection,
          settings,
          targetFormat?.maxDimension
        )
      : null;

  const savings = item.result ? calculateSavings(item.originalSize, item.result.size) : null;

  const startEdit = () => {
    setDraftStem(item.customStem);
    setEditing(true);
  };

  const commitEdit = () => {
    const trimmed = draftStem.trim();
    if (trimmed) {
      onUpdateStem(item.id, trimmed);
    }
    setEditing(false);
  };

  const cancelEdit = () => {
    setDraftStem(item.customStem);
    setEditing(false);
  };

  return (
    <div
      className={cn(
        'rp-fade-in group flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:gap-4 transition-colors duration-150 hover:bg-muted/50',
        selected && 'bg-accent/55 hover:bg-accent/70',
        item.status === 'error' && 'bg-destructive/[0.04]'
      )}
    >
      {/* Checkbox + Thumbnail */}
      <div className="flex items-start gap-3 sm:items-center min-w-0 flex-1">
        <div className="flex shrink-0 items-center self-center">
          <Checkbox
            checked={selected}
            onCheckedChange={(_checked, shiftKey) => onToggleSelect(item.id, shiftKey)}
            aria-label={`Select ${item.originalName}`}
            title="Select (Shift+click for range)"
          />
        </div>
        <button
          type="button"
          onClick={() => onCompare(item)}
          disabled={item.status === 'inspecting'}
          aria-label={`Inspect ${item.originalName}`}
          className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md border border-border checkerboard flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
        >
          {item.previewUrl && !thumbFailed ? (
            <img
              src={item.previewUrl}
              alt={item.originalName}
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              referrerPolicy="no-referrer"
              onError={() => setThumbFailed(true)}
              className="rp-fade-in h-full w-full object-cover select-none"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-muted text-muted-foreground">
              <FileImage className="h-4 w-4" />
              <span className="mt-0.5 font-mono text-[9px] uppercase leading-none">
                {item.inspection?.format || item.originalName.split('.').pop()?.slice(0, 4) || 'IMG'}
              </span>
            </div>
          )}
        </button>

        {/* Filename + Metadata */}
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="flex items-center gap-1.5 max-w-sm">
              <Input
                value={draftStem}
                onChange={(e) => setDraftStem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEdit();
                  if (e.key === 'Escape') cancelEdit();
                }}
                aria-label={`Output filename for ${item.originalName}`}
                autoFocus
                className="h-7 text-xs font-medium px-2"
              />
              <span className="font-mono text-xs text-muted-foreground shrink-0">.{ext}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7"
                onClick={commitEdit}
                aria-label="Save filename"
              >
                <Check className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7"
                onClick={cancelEdit}
                aria-label="Cancel rename"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="truncate text-sm font-medium text-foreground"
                title={item.relativeDir ? `${item.relativeDir}/${displayFilename}` : displayFilename}
              >
                {item.relativeDir && (
                  <span className="font-mono text-xs font-normal text-muted-foreground">
                    {item.relativeDir}/
                  </span>
                )}
                {displayFilename}
              </span>
              {item.status !== 'converting' && (
                <button
                  type="button"
                  onClick={startEdit}
                  aria-label={`Rename output for ${item.originalName}`}
                  title="Edit output filename"
                  className="shrink-0 rounded p-1 text-muted-foreground opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 hover:bg-muted hover:text-foreground transition-opacity cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
              {item.customStem !== item.originalName.replace(/\.[^.]+$/, '') && (
                <span className="hidden md:inline truncate text-xs text-muted-foreground">
                  from {item.originalName}
                </span>
              )}
            </div>
          )}

          {/* Unboxed metadata row with tabular numerals */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums font-mono">
            {item.inspection ? (
              <>
                <span className="uppercase text-foreground/80">{item.inspection.format}</span>
                <span aria-hidden="true" className="text-border">·</span>
                <span>
                  {item.inspection.width} × {item.inspection.height}
                </span>
                <span aria-hidden="true" className="text-border">·</span>
                <span>{formatBytes(item.originalSize)}</span>
                {item.inspection.hasAlpha && (
                  <>
                    <span aria-hidden="true" className="text-border">·</span>
                    <span className="font-sans">Alpha</span>
                  </>
                )}
              </>
            ) : (
              <>
                <span>{formatBytes(item.originalSize)}</span>
                {item.status === 'inspecting' && (
                  <>
                    <span aria-hidden="true" className="text-border">·</span>
                    <span className="font-sans">Reading metadata…</span>
                  </>
                )}
              </>
            )}

            {/* Target / converted summary */}
            {item.result ? (
              <>
                <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden="true" />
                <span className="uppercase text-foreground">{item.result.format}</span>
                <span aria-hidden="true" className="text-border">·</span>
                <span className="text-foreground">
                  {item.result.width} × {item.result.height}
                </span>
                <span aria-hidden="true" className="text-border">·</span>
                <span className="text-foreground">{formatBytes(item.result.size)}</span>
                {savings && (
                  <>
                    <span aria-hidden="true" className="text-border">·</span>
                    <span
                      className={cn(
                        'font-medium',
                        savings.isSmaller
                          ? 'text-lime-700 dark:text-lime-400'
                          : savings.isSame
                            ? 'text-muted-foreground'
                            : 'text-amber-700 dark:text-amber-400'
                      )}
                    >
                      {savings.label}
                    </span>
                  </>
                )}
              </>
            ) : sizeEstimate && item.status === 'queued' ? (
              <>
                <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden="true" />
                <span className="uppercase">{ext}</span>
                {targetDims && (
                  <>
                    <span aria-hidden="true" className="text-border">·</span>
                    <span>
                      {targetDims.width} × {targetDims.height}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-border">·</span>
                {sizeEstimate.isPassThrough ? (
                  <span className="font-sans text-muted-foreground">Pass-through</span>
                ) : (
                  <span
                    title={`Estimated range: ${formatBytes(sizeEstimate.minBytes)} – ${formatBytes(sizeEstimate.maxBytes)}`}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span>~{formatBytes(sizeEstimate.expectedBytes)}</span>
                    <span
                      className={cn(
                        'font-medium',
                        sizeEstimate.deltaPercent <= -2
                          ? 'text-lime-700/90 dark:text-lime-400/90'
                          : sizeEstimate.deltaPercent >= 5
                            ? 'text-amber-700/90 dark:text-amber-400/90'
                            : 'text-muted-foreground'
                      )}
                    >
                      {formatEstimatedDelta(sizeEstimate.deltaPercent)}
                    </span>
                  </span>
                )}
              </>
            ) : null}
          </div>

          {item.status === 'error' && item.error && (
            <p className="mt-1 text-xs text-destructive leading-snug">{item.error}</p>
          )}
        </div>
      </div>

      {/* Status + Actions */}
      <div className="flex items-center justify-between gap-3 pl-[60px] sm:pl-0 sm:justify-end shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
          {item.status === 'inspecting' && (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
              <span className="text-muted-foreground">Inspecting</span>
            </>
          )}
          {item.status === 'queued' && (
            <span className="text-muted-foreground">Queued</span>
          )}
          {item.status === 'converting' && (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              <span className="font-mono tabular-nums text-primary">
                {item.jobProgress?.stage === 'streaming'
                  ? `Streaming ${item.jobProgress.percent}%`
                  : item.jobProgress?.stage === 'decoding'
                    ? 'Decoding…'
                    : item.jobProgress?.stage === 'encoding'
                      ? 'Encoding…'
                      : 'Converting'}
              </span>
            </>
          )}
          {item.status === 'done' && (
            <span className="rp-fade-in inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400" />
              <span className="text-lime-700 dark:text-lime-400">
                {item.result?.skippedReencode ? 'Unchanged' : 'Done'}
              </span>
            </span>
          )}
          {item.status === 'error' && (
            <>
              <AlertCircle className="h-3.5 w-3.5 text-destructive" />
              <span className="text-destructive">Failed</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1">
          {item.status === 'done' && item.result && (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onCompare(item)}
                    aria-label={`Compare ${item.originalName}`}
                  >
                    <Columns2 className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Compare before & after</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => onDownload(item)}
                    aria-label={`Download ${item.result.filename}`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Save</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Download converted image</TooltipContent>
              </Tooltip>
            </>
          )}

          {item.status === 'error' && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={isConvertingBatch}
                  onClick={() => onRetry(item.id)}
                  aria-label={`Retry converting ${item.originalName}`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Retry conversion</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => onRemove(item.id)}
                disabled={item.status === 'converting'}
                aria-label={`Remove ${item.originalName}`}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Remove from queue</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}

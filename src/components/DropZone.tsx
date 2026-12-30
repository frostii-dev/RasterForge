import { FolderUp, ImagePlus, Loader2, Upload } from 'lucide-react';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import type { EngineInitProgress, FormatDescriptor } from '../types/image';
import { formatBytes } from '../lib/imageMath';
import { cn } from '../lib/utils';

interface DropZoneProps {
  isDragActive: boolean;
  onBrowseClick: () => void;
  onBrowseFolderClick: () => void;
  onLoadSamples: () => void;
  isLoadingSamples: boolean;
  writableFormats: FormatDescriptor[];
  engineAvailable: boolean;
  engineLoading: boolean;
  initProgress: EngineInitProgress;
}

export function DropZone({
  isDragActive,
  onBrowseClick,
  onBrowseFolderClick,
  onLoadSamples,
  isLoadingSamples,
  writableFormats,
  engineAvailable,
  engineLoading,
  initProgress,
}: DropZoneProps) {
  const showInitProgress =
    engineLoading && (initProgress.phase === 'downloading' || initProgress.phase === 'compiling');

  return (
    <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
      <div
        className={cn(
          'flex w-full max-w-2xl flex-col items-center justify-center rounded-none border border-dashed px-6 py-12 sm:px-12 sm:py-16 text-center transition-colors duration-150',
          isDragActive
            ? 'border-primary bg-accent/60'
            : 'border-input bg-card'
        )}
      >
        <div
          className={cn(
            'mb-5 flex h-12 w-12 items-center justify-center rounded-none border transition-colors',
            isDragActive
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-border bg-muted/60 text-muted-foreground'
          )}
        >
          {isDragActive ? (
            <Upload className="h-5 w-5" />
          ) : (
            <ImagePlus className="h-5 w-5" />
          )}
        </div>

        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground text-balance">
          {isDragActive ? 'Drop images or folders to add to queue' : 'Batch convert images with precision'}
        </h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground leading-relaxed">
          Drop images or entire folders here, select files, or paste directly from your clipboard. Everything runs locally in your browser with ImageMagick WebAssembly.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button type="button" onClick={onBrowseClick} size="lg">
            <Upload className="h-4 w-4" />
            Select images
          </Button>
          <Button type="button" variant="outline" size="lg" onClick={onBrowseFolderClick}>
            <FolderUp className="h-4 w-4" />
            Select folder
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={onLoadSamples}
            disabled={isLoadingSamples || (!engineAvailable && !engineLoading)}
          >
            {isLoadingSamples ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ImagePlus className="h-4 w-4" />
            )}
            Load samples
          </Button>
        </div>

        {showInitProgress && (
          <div className="mt-6 w-full max-w-sm space-y-2 text-left">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" />
                {initProgress.phase === 'compiling'
                  ? 'Initializing ImageMagick WASM…'
                  : 'Loading ImageMagick WASM…'}
              </span>
              <span className="font-mono tabular-nums text-foreground">
                {initProgress.totalBytes > 0
                  ? `${formatBytes(initProgress.loadedBytes)} / ${formatBytes(initProgress.totalBytes)}`
                  : `${initProgress.percent}%`}
              </span>
            </div>
            <Progress value={initProgress.percent} className="h-1.5" />
          </div>
        )}

        {writableFormats.length > 0 && (
          <div className="mt-8 w-full border-t border-border pt-5">
            <p className="text-xs text-muted-foreground leading-relaxed">
              <span className="font-medium text-foreground">WASM output formats:</span>{' '}
              <span className="font-mono tracking-tight">
                {writableFormats.map((f) => f.label).join(' / ')}
              </span>
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Up to 1 GB per file · Paste with Ctrl/Cmd+V · Press ? for shortcuts · 100% in-browser
            </p>
          </div>
        )}

        {!engineLoading && !engineAvailable && (
          <div
            role="alert"
            className="mt-6 w-full rounded-none border border-destructive/30 bg-destructive/10 px-4 py-3 text-left text-xs text-destructive"
          >
            ImageMagick WebAssembly failed to initialize. Check the Engine tab for details or reload the page.
          </div>
        )}
      </div>
    </div>
  );
}

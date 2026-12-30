import { useState } from 'react';
import { Download, FileImage, MoveHorizontal } from 'lucide-react';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import type { QueueItem } from '../types/image';
import { calculateSavings, formatBytes } from '../lib/imageMath';
import { cn } from '../lib/utils';

interface CompareModalProps {
  item: QueueItem | null;
  onClose: () => void;
  onDownload: (item: QueueItem) => void;
}

export function CompareModal({ item, onClose, onDownload }: CompareModalProps) {
  const [splitPercent, setSplitPercent] = useState(50);

  if (!item) return null;

  const hasConverted = Boolean(item.result);
  const canCompareVisuals = Boolean(item.previewUrl) && Boolean(item.result?.url);
  const savings = item.result ? calculateSavings(item.originalSize, item.result.size) : null;

  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'none';
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="max-w-4xl h-[min(86dvh,780px)] max-h-[90dvh] flex flex-col gap-4 overflow-hidden p-4 sm:p-6"
      >
        <DialogHeader className="shrink-0">
          <DialogTitle className="truncate">{item.result?.filename ?? item.originalName}</DialogTitle>
          <DialogDescription>
            {hasConverted
              ? `Converted from ${item.inspection?.format.toUpperCase() ?? 'source'} to ${item.result!.format.toUpperCase()} in ${item.result!.durationMs} ms`
              : 'Source image preview and metadata'}
          </DialogDescription>
        </DialogHeader>

        {/* Visual Stage */}
        <div
          className={cn(
            'relative flex-1 min-h-0 w-full overflow-hidden rounded-none border border-border select-none',
            item.inspection?.hasAlpha ? 'checkerboard' : 'bg-background'
          )}
        >
          {canCompareVisuals ? (
            <div className="absolute inset-0">
              {/* Converted (underlay, full right side) */}
              <div className="absolute inset-0 flex items-center justify-center p-2 sm:p-3 pointer-events-none">
                <img
                  src={item.result!.url!}
                  alt={`Converted ${item.result!.filename}`}
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  className="block max-h-full max-w-full w-auto h-auto object-contain select-none"
                />
              </div>

              {/* Original (clipped left side) */}
              <div
                className="absolute inset-0 flex items-center justify-center p-2 sm:p-3 overflow-hidden pointer-events-none"
                style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
              >
                <img
                  src={item.previewUrl!}
                  alt={`Original ${item.originalName}`}
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  className="block max-h-full max-w-full w-auto h-auto object-contain select-none"
                />
              </div>

              {/* Divider handle */}
              <div
                aria-hidden="true"
                className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(0,0,0,0.45)] pointer-events-none"
                style={{ left: `${splitPercent}%` }}
              >
                <div className="rf-circle absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md">
                  <MoveHorizontal className="h-4 w-4" />
                </div>
              </div>

              {/* Side Labels */}
              <span className="pointer-events-none absolute left-3 top-3 rounded-none bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-[2px]">
                Original · {item.inspection?.format.toUpperCase()}
                {item.previewIsWasm ? ' (WASM preview)' : ''}
              </span>
              <span className="pointer-events-none absolute right-3 top-3 rounded-none bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-[2px]">
                Converted · {item.result!.format.toUpperCase()}
                {item.result!.previewIsWasm ? ' (WASM preview)' : ''}
              </span>

              {/* Accessible Range Control */}
              <input
                type="range"
                min={0}
                max={100}
                value={splitPercent}
                onChange={(e) => setSplitPercent(Number(e.target.value))}
                aria-label="Adjust before and after comparison slider"
                className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
              />
            </div>
          ) : item.previewUrl && !hasConverted ? (
            <div className="absolute inset-0 flex items-center justify-center p-2 sm:p-3">
              <img
                src={item.previewUrl}
                alt={item.originalName}
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                className="block max-h-full max-w-full w-auto h-auto object-contain select-none"
              />
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center">
              <FileImage className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">
                {item.result && item.result.format === 'pdf'
                  ? 'PDF preview is download only'
                  : 'Preview unavailable for this format'}
              </p>
              <p className="max-w-sm text-xs text-muted-foreground">
                The image was processed locally by ImageMagick WebAssembly. Save or download the file to open it in a desktop viewer.
              </p>
            </div>
          )}
        </div>

        {/* Side-by-side Metadata */}
        <div className="shrink-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-border pt-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-2 text-xs">
            <div>
              <div className="text-muted-foreground">Original</div>
              <div className="mt-0.5 font-mono tabular-nums text-foreground">
                {item.inspection
                  ? `${item.inspection.width}×${item.inspection.height} · ${formatBytes(item.originalSize)}`
                  : formatBytes(item.originalSize)}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Converted</div>
              <div className="mt-0.5 font-mono tabular-nums text-foreground">
                {item.result
                  ? `${item.result.width}×${item.result.height} · ${formatBytes(item.result.size)}`
                  : 'Pending'}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Size change</div>
              <div
                className={cn(
                  'mt-0.5 font-mono tabular-nums font-medium',
                  savings?.isSmaller
                    ? 'text-lime-700 dark:text-lime-400'
                    : savings && !savings.isSame
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-foreground'
                )}
              >
                {savings ? savings.label : '—'}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Color space</div>
              <div className="mt-0.5 font-mono text-foreground">
                {item.inspection
                  ? `${item.inspection.colorSpace}${item.inspection.hasAlpha ? ' + Alpha' : ''}`
                  : '—'}
              </div>
            </div>
          </div>

          {item.result && (
            <Button type="button" onClick={() => onDownload(item)} className="shrink-0">
              <Download className="h-4 w-4" />
              Download {item.result.format.toUpperCase()}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

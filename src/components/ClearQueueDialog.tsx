import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

interface ClearQueueDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemCount: number;
  isConverting: boolean;
  onConfirm: () => void;
}

export function ClearQueueDialog({
  open,
  onOpenChange,
  itemCount,
  isConverting,
  onConfirm,
}: ClearQueueDialogProps) {
  const confirmingRef = useRef(false);

  useEffect(() => {
    if (open) {
      confirmingRef.current = false;
    }
  }, [open]);

  const handleConfirm = () => {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    onConfirm();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-5 sm:p-6">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-none border border-destructive/25 bg-destructive/10 text-destructive"
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="space-y-1">
              <DialogTitle>Clear all queued images?</DialogTitle>
              <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
                This will remove all{' '}
                <span className="font-mono font-medium tabular-nums text-foreground">
                  {itemCount}
                </span>{' '}
                {itemCount === 1 ? 'image' : 'images'} and any unsaved conversion outputs from the
                queue.
                {isConverting
                  ? ' Active conversion tasks will be stopped immediately.'
                  : ' This action cannot be undone.'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            autoFocus
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleConfirm}
          >
            Clear All
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

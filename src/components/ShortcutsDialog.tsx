import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const isMac =
  typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl';

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: [MOD, 'Enter'], label: 'Convert all queued images' },
  { keys: [MOD, 'V'], label: 'Paste image from clipboard' },
  { keys: [MOD, 'O'], label: 'Select image files' },
  { keys: [MOD, 'Shift', 'O'], label: 'Import folder with subfolders' },
  { keys: [MOD, 'Shift', 'D'], label: 'Download converted ZIP' },
  { keys: ['?'], label: 'Open keyboard shortcuts' },
  { keys: ['Esc'], label: 'Close open dialog or cancel edit' },
];

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Speed up batch intake, conversion, and export.
          </DialogDescription>
        </DialogHeader>

        <div className="divide-y divide-border border-t border-border">
          {SHORTCUTS.map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-4 py-2.5 text-sm"
            >
              <span className="text-foreground">{item.label}</span>
              <span className="flex items-center gap-1 shrink-0">
                {item.keys.map((key) => (
                  <kbd
                    key={key}
                    className="inline-flex min-w-[22px] items-center justify-center rounded-none border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground"
                  >
                    {key}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

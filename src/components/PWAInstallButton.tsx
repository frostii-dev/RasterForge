import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={install}
        className="hidden sm:inline-flex whitespace-nowrap shrink-0"
        title="Install Raster Forge as an offline desktop or mobile app"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">Install app</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowIOSGuide(true)}
          className="whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Install
        </Button>

        <Dialog open={showIOSGuide} onOpenChange={setShowIOSGuide}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Install Raster Forge on iOS</DialogTitle>
              <DialogDescription>
                Add Raster Forge to your home screen for offline conversions.
              </DialogDescription>
            </DialogHeader>
            <ol className="space-y-2 text-sm text-muted-foreground list-decimal pl-5 leading-relaxed">
              <li>
                Tap the <strong className="font-medium text-foreground">Share</strong> button in Safari.
              </li>
              <li>
                Scroll down and tap{' '}
                <strong className="font-medium text-foreground">Add to Home Screen</strong>.
              </li>
            </ol>
            <div className="flex justify-end pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowIOSGuide(false)}>
                Close
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return null;
}

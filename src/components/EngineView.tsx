import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, RefreshCw, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Separator } from './ui/separator';
import type { EngineInfo } from '../types/image';
import { formatBytes } from '../lib/imageMath';

interface EngineViewProps {
  engine: EngineInfo | null;
  loading: boolean;
  onRefresh: () => void;
}

const LOCAL_COMMANDS = `# Install dependencies (ImageMagick WASM is bundled automatically)
npm install

# Start development server (pure static browser app on port 3000)
npm run dev

# Build static production bundle (no backend server required)
npm run build
npm run preview`;

export function EngineView({ engine, loading, onRefresh }: EngineViewProps) {
  const [wasmCached, setWasmCached] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const checkCache = async () => {
      if (typeof caches === 'undefined') {
        if (active) setWasmCached(false);
        return;
      }
      try {
        const names = await caches.keys();
        for (const name of names) {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          if (keys.some((req) => /\.wasm(\?|$)/i.test(req.url))) {
            if (active) setWasmCached(true);
            return;
          }
        }
        if (active) setWasmCached(false);
      } catch {
        if (active) setWasmCached(false);
      }
    };
    checkCache();
    return () => {
      active = false;
    };
  }, [engine]);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Copied ${label}`);
    } catch {
      toast.error('Clipboard permission unavailable.');
    }
  };

  return (
    <main className="flex-1 overflow-y-auto subtle-scroll p-4 sm:p-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Processing engine
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              RasterPress runs ImageMagick compiled to WebAssembly entirely inside a dedicated browser Web Worker. No files are uploaded and no server or native installation is required.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh status
          </Button>
        </div>

        {/* Active Engine Details */}
        <section className="rounded-lg border border-border bg-card divide-y divide-border">
          <div className="flex items-center justify-between px-5 py-4 gap-3">
            <div className="flex items-center gap-2.5">
              {engine?.available ? (
                <CheckCircle2 className="h-4 w-4 text-lime-600 dark:text-lime-400" />
              ) : (
                <XCircle className="h-4 w-4 text-destructive" />
              )}
              <span className="text-sm font-medium text-foreground">
                {loading
                  ? 'Initializing ImageMagick WebAssembly…'
                  : engine?.available
                    ? 'ImageMagick WebAssembly active (Web Worker)'
                    : 'ImageMagick WebAssembly unavailable'}
              </span>
            </div>
            <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">
              @imagemagick/magick-wasm
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 px-5 py-4 text-xs">
            <div>
              <dt className="text-muted-foreground">Version</dt>
              <dd className="mt-1 font-mono text-foreground break-words">
                {engine?.version ? engine.version.split('https://')[0].trim() : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">WASM module</dt>
              <dd className="mt-1 font-mono tabular-nums text-foreground">
                {engine && engine.wasmSizeBytes > 0
                  ? `${formatBytes(engine.wasmSizeBytes)}${engine.initTimeMs ? ` · ${engine.initTimeMs} ms` : ''}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Max file / dimension</dt>
              <dd className="mt-1 font-mono tabular-nums text-foreground">
                {engine
                  ? `${formatBytes(engine.limits.maxUploadBytes)} · ${engine.limits.maxDimension} px`
                  : '1 GB · 32000 px'}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Memory / area limit</dt>
              <dd className="mt-1 font-mono tabular-nums text-foreground">
                {engine?.limits.configuredMemoryMb
                  ? `${engine.limits.configuredMemoryMb} MB / ${engine.limits.area ?? '—'}`
                  : engine?.limits.memory || engine?.limits.area
                    ? `${engine.limits.memory ?? '—'} / ${engine.limits.area ?? '—'}`
                    : 'Default'}
              </dd>
            </div>
          </dl>

          {engine && engine.delegates.length > 0 && (
            <div className="px-5 py-4 space-y-3">
              <div>
                <div className="text-xs text-muted-foreground mb-1.5">Compiled delegates</div>
                <p className="font-mono text-xs text-foreground leading-relaxed">
                  {engine.delegates.join(' · ')}
                </p>
              </div>
              {engine.features.length > 0 && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Registered coders &amp; offline cache</div>
                  <p className="font-mono text-xs text-foreground tabular-nums">
                    {engine.totalDetectedFormats} formats · {engine.features.join(' · ')}
                    {wasmCached !== null
                      ? ` · Offline WASM: ${wasmCached ? 'Cached' : 'Caching on next load'}`
                      : ''}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>

        <Separator />

        {/* Architecture & Limitations */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Architecture &amp; limitations</h2>
          <ul className="space-y-2 text-sm text-muted-foreground leading-relaxed list-disc pl-5">
            <li>
              <strong className="font-medium text-foreground">100% client-side WebAssembly:</strong>{' '}
              All inspection and encoding run locally via <span className="font-mono text-xs">@imagemagick/magick-wasm</span> with zero server calls, zero external APIs, and zero silent fallbacks to native tools or HTML canvas re-encoding.
            </li>
            <li>
              <strong className="font-medium text-foreground">Dedicated Web Worker:</strong>{' '}
              Image decoding and encoding execute off the main UI thread so the workspace stays responsive. Cancelling a batch terminates the worker immediately to halt CPU-intensive jobs and release WASM heap memory.
            </li>
            <li>
              <strong className="font-medium text-foreground">Memory management &amp; 1 GB limit:</strong>{' '}
              Input files up to 1 GB (1024 MB) are accepted. Image inspection uses header-only <span className="font-mono text-xs">ping()</span> calls, and converted outputs are copied out of the transient WASM heap inside auto-disposing <span className="font-mono text-xs">ImageMagick.read</span> callbacks with zero-copy worker transfers. You can tune the memory budget in Settings (up to 4 GB total; single allocations in 32-bit WASM cap near 2 GB). Actual availability depends on your browser, device, and OS.
            </li>
            <li>
              <strong className="font-medium text-foreground">HEIC / HEIF encoding:</strong>{' '}
              This WASM build can decode HEIC/HEIF inputs, but does not bundle an HEVC encoder delegate, so HEIC is clearly marked read-only in the Formats view.
            </li>
            <li>
              <strong className="font-medium text-foreground">Browser preview support:</strong>{' '}
              Formats like TIFF, JPEG XL, QOI, JPEG 2000, TGA, PPM, PSD, HDR, and PDF are encoded directly by ImageMagick WASM but cannot be rendered inline in standard browsers. Use Download or Export ZIP to inspect them locally.
            </li>
            <li>
              <strong className="font-medium text-foreground">ICO output sizing &amp; ZIP export:</strong>{' '}
              Windows icon files are automatically bounded to 256×256 px. Batch ZIP exports are built client-side in STORE mode while preserving imported subfolder structures.
            </li>
          </ul>
        </section>

        <Separator />

        {/* Local Hosting Instructions */}
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Run locally</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              No system ImageMagick binary or backend server is needed. Run the static Vite app directly in any modern browser.
            </p>
          </div>

          <div className="relative rounded-lg border border-border bg-card">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="absolute right-2 top-2 h-7 text-xs"
              onClick={() => copyText(LOCAL_COMMANDS, 'startup commands')}
            >
              <Copy className="h-3 w-3" />
              Copy
            </Button>
            <pre className="overflow-x-auto p-4 pr-20 font-mono text-xs leading-relaxed text-foreground">
              <code>{LOCAL_COMMANDS}</code>
            </pre>
          </div>
        </section>
      </div>
    </main>
  );
}

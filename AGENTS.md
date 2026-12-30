# AGENTS.md

Guidance for AI coding agents and maintainers working on **Raster Forge**.

## 1. Project Overview

**Raster Forge** is a 100% browser-only, offline-capable PWA batch image converter powered by **ImageMagick WebAssembly** (`@imagemagick/magick-wasm`). No backend server, native ImageMagick installation, or external conversion API is used.

**Core capabilities**
- Multi-file drag-and-drop, recursive folder import (preserving subfolder structure), clipboard paste (`Ctrl`/`Cmd+V`), and built-in sample batch.
- Dynamic format detection from `Magick.supportedFormats` (distinguishing read/write, read-only `HEIC`/`HEIF`, and unsupported targets like vector SVG output).
- Queue management with checkboxes, indeterminate Select All, Shift+click range selection, search/status filters, inline output stem renaming, and selective Convert / Save / ZIP / Remove.
- Configurable output quality, lossless mode, compression level, resizing (Printing ISO A0–A10, B0–B10, C-series envelopes, US, JIS, non-standard F4 `210×330 mm`; Photography `3R`–`10R` + aspect ratios; Screen HD/FHD/QHD/4K/Ultrawide/Mobile/Tablet; Social Media; Custom) with `mm`-to-px DPI conversion, portrait/landscape orientation, `fit`/`fill`/`pad`/`stretch` scaling, crop/pad warnings, and no-upscale guard, transparency preservation / hex matte flattening, metadata stripping with optional **Keep ICC color profile**, same-format pass-through skip, and filename prefix/suffix/ZIP naming.
- Configurable **1–4 parallel Web Workers** (with automatic throttling on heavy batches) and **adjustable WASM memory limit** (`256 MB–4096 MB`, default `1024 MB` or device-recommended via `navigator.deviceMemory`).
- **1 GB (`1024 MB`)** max input file size guard (`MAX_UPLOAD_BYTES`) and `32000 px` max dimension guard (`MAX_WASM_DIMENSION`).
- Centered image preview & interactive split before/after comparison modal (`CompareModal`), including WASM-generated WebP previews for non-browser-native formats (e.g., TIFF, JXL, HEIC/HEIF, QOI, JP2, TGA, PPM, PSD, HDR).
- Export as individual downloads, client-side ZIP (`JSZip` `STORE` mode with case-insensitive path deduplication), or direct local folder save via the File System Access API (`showDirectoryPicker`).
- Offline PWA caching of the app shell and ~15 MB `magick.wasm` binary via `vite-plugin-pwa` + Workbox.

**Tech stack**
- **Build & Dev**: Vite `8.3.x`, TypeScript `7.0.x`, `vite-plugin-pwa` `2.0.x`
- **UI**: React `19.0.x`, Tailwind CSS `4.3.x` (`@tailwindcss/vite`), shadcn/ui-style Radix UI primitives, `lucide-react`, `sonner`
- **Processing & Packaging**: `@imagemagick/magick-wasm` `0.0.47` (`ImageMagick 7.1.2-37 Q8 wasm32`), `jszip` `3.10.x`

## 2. Development Environment

**Prerequisites**
- Node.js (LTS recommended; tested with `tsx` for unit tests)
- npm or Bun (`bun.lock` is present; standard scripts work with npm)

**Commands**
```bash
# Install dependencies (includes @imagemagick/magick-wasm)
npm install

# Start development server on http://localhost:3000
npm run dev

# Type-check (no emit)
npm run lint

# Run pure logic unit tests (Node built-in test runner)
npx tsx --test src/lib/fileIntake.test.ts src/lib/imageMath.test.ts src/lib/resizePresets.test.ts

# Build static production bundle into dist/
npm run build

# Preview production bundle on http://localhost:3000
npm run start
# or default Vite preview port:
npm run preview

# Clean build output
npm run clean
```

> **Note**: In AI Studio, `DISABLE_HMR=true` disables Vite HMR and file watching (`vite.config.ts`). Restart the dev server after edits before verifying in a browser.

## 3. Project Architecture

```text
/
├── .github/
│   └── workflows/
│       └── deploy.yml          # GitHub Actions Pages build & deploy workflow
├── index.html                  # Document shell, %BASE_URL% icons, pre-paint dark theme script
├── metadata.json               # App name/description metadata
├── vite.config.ts              # Base resolution, React, Tailwind v4, VitePWA, 404/.nojekyll hook
├── tsconfig.json               # ES2022 + bundler resolution + @/* path alias
├── public/                     # Static PWA icons & .nojekyll
└── src/
    ├── main.tsx                # React root bootstrap
    ├── index.css               # Tailwind v4 @import, theme tokens, keyframes, checkerboard
    ├── App.tsx                 # Top-level shell, view routing, drag/drop, paste, shortcuts
    ├── assets/images/          # Bundled sample images (imported statically + copied to dist/)
    ├── components/
    │   ├── TopBar.tsx          # Header, nav (Queue/Formats/Engine), theme/shortcuts/import
    │   ├── OfflineBanner.tsx   # Offline network indicator banner
    │   ├── PWAInstallButton.tsx# Install prompt button & fallback instructions dialog
    │   ├── DropZone.tsx        # Empty-queue import hero, format chips, WASM init progress
    │   ├── QueueToolbar.tsx    # Select all, search, status tabs, batch export/clear actions
    │   ├── QueueRow.tsx        # Row checkbox, thumbnail, inline rename, metrics, actions
    │   ├── ClearQueueDialog.tsx# Confirmation modal before clearing queued images
    │   ├── SettingsPanel.tsx   # Presets, format, quality, resize, ICC, workers, memory limit
    │   ├── ResizePresetSection.tsx # Categorized searchable resize presets, DPI & fit/fill/pad/stretch
    │   ├── CompareModal.tsx    # Centered single preview & before/after split slider dialog
    │   ├── ShortcutsDialog.tsx # Keyboard shortcuts reference dialog
    │   ├── FormatsView.tsx     # Dynamic catalog of read/write, read-only, unsupported formats
    │   ├── EngineView.tsx      # WASM version, delegates, features, limits, coder counts
    │   └── ui/                 # Radix-based shadcn/ui primitives (14 components)
    ├── hooks/
    │   ├── useImageQueue.ts    # Queue lifecycle, inspection, parallel pool, export, URL cleanup
    │   ├── usePresetsAndSettings.ts # Settings & custom presets persisted in localStorage
    │   ├── useTheme.ts         # dark/light class toggle persisted in rasterforge-theme (fallback rasterpress-theme)
    │   ├── useOnlineStatus.ts  # navigator.onLine listener
    │   └── usePWAInstall.ts    # beforeinstallprompt handling
    ├── lib/
    │   ├── imageMath.ts        # Pure limits, memory safety, resize, filename/ZIP helpers
    │   ├── imageMath.test.ts   # node:test unit tests for imageMath.ts
    │   ├── resizePresets.ts    # Centralized print/photo/screen/social presets & DPI/fit math
    │   ├── resizePresets.test.ts # node:test unit tests for resizePresets.ts
    │   ├── formatCatalog.ts    # Curated format metadata mapped to ImageMagick coder codes
    │   ├── fileIntake.ts       # Recursive folder drop, webkitdirectory, clipboard, self-drag guards
    │   ├── fileIntake.test.ts  # node:test unit tests for fileIntake.ts
    │   └── utils.ts            # cn() helper (clsx + tailwind-merge)
    ├── services/
    │   ├── magickClient.ts     # Worker pool manager (1–4 workers), progress, abort, OOM reset
    │   ├── converterApi.ts     # High-level wrappers, safe ArrayBuffer reads, JSZip export
    │   └── folderExport.ts     # File System Access API direct folder export
    ├── types/
    │   └── image.ts            # Shared TypeScript interfaces and types
    └── workers/
        └── magick.worker.ts    # Dedicated ImageMagick WASM worker (init, ping, preview, convert)
```

**State management**
- Pure React hooks + refs (`useImageQueue`, `usePresetsAndSettings`, `useTheme`) — no Redux/Zustand/external store.
- Persisted `localStorage` keys:
  - `rasterforge-theme` (`'dark' | 'light'`, defaults to `'dark'`, fallback `rasterpress-theme`)
  - `rasterforge-settings-v1` (current `ConversionSettings`, including `parallelWorkers` and `memoryLimitMb`, fallback `rasterpress-settings-v1`)
  - `rasterforge-presets-v1` (user-saved `ConversionPreset[]`, fallback `rasterpress-presets-v1`)
- All `blob:` object URLs created for previews and conversion outputs are tracked and revoked on item removal, clear, re-conversion, or unmount.

## 4. ImageMagick WebAssembly

- **Source package & asset resolution**:
  - Installed via `@imagemagick/magick-wasm` (`^0.0.47`).
  - `src/workers/magick.worker.ts` imports the binary URL via Vite: `import wasmUrl from '@imagemagick/magick-wasm/magick.wasm?url';`.
  - `vite.config.ts` excludes `@imagemagick/magick-wasm` from `optimizeDeps` so the `.wasm` URL resolves cleanly in dev and production.
  - Production builds emit the hashed binary to `dist/assets/magick-*.wasm` (~15 MB), which Workbox precaches (`maximumFileSizeToCacheInBytes: 25 * 1024 * 1024`) and serves with `CacheFirst` runtime caching (`rasterforge-wasm-cache`).
- **Initialization**:
  - `App.tsx` calls `fetchEngineInfo()` on mount, which lazily spawns the primary ES module worker (`type: 'module'`).
  - `fetchWasmWithProgress()` streams the `.wasm` response using `ReadableStream` to emit `initProgress` percentages, then calls `initializeImageMagick(wasmBytes)`, applies `ResourceLimits`, and builds `EngineInfo` from live `Magick.imageMagickVersion`, `Magick.delegates`, `Magick.features`, and `Magick.supportedFormats`.
- **Inspection & conversion pipeline**:
  - **Zero main-thread buffer allocation & streaming**: `File` handles are passed directly to workers via `postMessage` (avoiding main-thread `file.arrayBuffer()` copies) and read inside the worker via `file.stream().getReader()` into pre-sized buffers with throttled `jobProgress` updates (`streaming` → `decoding` → `encoding`).
  - **Inspect**: Files over `4 MB` (`HEADER_PING_THRESHOLD_BYTES`) first probe bounded `1 MB` / `4 MB` header slices with `MagickImageCollection.ping()` before falling back to full streaming + `ImageMagick.read()`, keeping inspection RAM under a few MB even on multi-hundred-MB files.
  - **Previews**: Non-browser-native formats (except PDF) are rendered to <=`1024 px` WebP previews in WASM (auto-skipped for source files >`256 MB` or outputs >`128 MB` to protect RAM).
  - **Convert**: Pass-through unchanged files (`skipUnchanged`) bypass full reads and wrap the original `File` directly as `Blob` (0 bytes copied). All re-encodings run inside `ImageMagick.read()` (or `ImageMagick.readCollection()` for multi-frame animated GIF → GIF) so native handles auto-dispose, copying output bytes out before freeing input references.
  - **Conversion contract (ongoing)**: Never perform output-size estimation before conversion or introduce estimated output-size displays, warnings, or preliminary estimation steps in future implementations. Start conversion immediately when requested. Continue to report actual output file size after conversion, and preserve memory limits, input validation, OOM handling, and conversion progress reporting.
  - **ICC profile preservation**: When `stripMetadata` and `preserveColorProfile` are both enabled, `img.getColorProfile()` bytes are cloned out of the WASM heap *before* `img.strip()` and re-attached via `img.setProfile()`.
- **Limits & memory management**:
  - Constants in `src/lib/imageMath.ts`: `MAX_UPLOAD_BYTES = 1024 * 1024 * 1024` (1 GB), `MAX_WASM_DIMENSION = 32000`, `HEADER_PING_THRESHOLD_BYTES = 4 MB`, `LARGE_FILE_STREAM_THRESHOLD_BYTES = 96 MB`, `MIN_MEMORY_LIMIT_MB = 256`, `DEFAULT_MEMORY_LIMIT_MB = 1024`, `MAX_MEMORY_LIMIT_MB = 4096`, `MEMORY_LIMIT_STEP_MB = 128`.
  - `applySafeResourceLimits()` sets `ResourceLimits.width`, `height`, `area` (scaled to budget, min 256 MP), `memory`, `maxMemoryRequest`, `disk = 0n`, and `listLength = 256n`.
  - `syncEngineMemoryLimit()` updates all live workers when the user changes the Settings memory slider/input.
  - Before starting a batch, `useImageQueue` checks `isLargeFileStreamingCandidate()` (`>= 96 MB` file or `>= 256 MB` decoded pixel cache) and uses the memory-only `estimateImageMemoryBytes()` / `assessMemoryUsage()` helpers solely to select a safe worker count.
  - After each batch completes, `releaseExtraWorkers()` terminates secondary workers beyond the primary worker to reclaim WASM heap memory.
  - Cancelling a batch triggers `AbortSignal` → `resetAllWorkers()`, terminating workers immediately.
- **Error handling & OOM recovery**:
  - `formatReadableError()` translates ImageMagick exceptions (`NoDecodeDelegateForThisImageFormat`, `NoEncodeDelegateForThisImageFormat`, `MemoryAllocationFailed` / `OOM` / `memory access out of bounds` / `CacheResourcesExhausted`, dimension exceeded, corrupt image) into user-facing messages.
  - `worker.onerror` and `worker.onmessageerror` reject pending requests, terminate the crashed worker, and remove it from `this.slots` so subsequent jobs spawn a fresh worker cleanly without crashing the app.

## 5. UI Conventions

- **Tailwind CSS v4 & Theme (`src/index.css`)**:
  - Configured via `@import "tailwindcss";`, `@custom-variant dark (&:where(.dark, .dark *));`, and `@theme inline` CSS variables.
  - **Default theme is dark charcoal + vivid lime**:
    - Dark (`.dark`): `--background: #09090b` (`zinc-950`), `--card: #18181b` (`zinc-900`), `--secondary`/`--border: #27272a` (`zinc-800`), `--primary: #a3e635` (`lime-400`), `--primary-hover: #bef264` (`lime-300`), `--primary-active: #84cc16` (`lime-500`), `--primary-foreground: #09090b`.
    - Light (`:root`): `--background: #f4f4f5`, `--card: #ffffff`, `--border: #e4e4e7`, `--primary: #65a30d` (`lime-600`), `--primary-hover: #84cc16`, `--primary-active: #4d7c0f`.
  - Use semantic tokens (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`) instead of hardcoded colors; use `font-mono tabular-nums` for dimensions, file sizes, savings, and counts; use `.checkerboard` for alpha preview backgrounds.
- **shadcn/ui primitives (`src/components/ui/`)**:
  - Styled wrappers around Radix UI primitives using `cva` and `cn()`.
  - Keep imports aligned with existing convention (`@/` alias in `ui/*` or relative imports inside feature modules).
  - **Tailwind v4 `translate` caveat**: Tailwind v4 compiles `translate-x-[-50%] translate-y-[-50%]` to the standalone CSS `translate` property. Do **not** include `translate3d(-50%, -50%, 0)` in `@keyframes` attached to elements that use Tailwind translate utilities (it composes and double-offsets the element).
- **Animations & transitions**:
  - Minimal, unobtrusive GPU-composited utilities in `src/index.css`: `.rp-view-enter` (clean 120ms fade without sliding or scaling), `.rp-fade-in` (120ms fade), `.rp-nav-indicator` (120ms fade), and Radix overlay/dialog/sheet/popover states.
  - All animations respect `@media (prefers-reduced-motion: reduce)` (instant 0.01ms).
- **Preview modal alignment (`CompareModal.tsx`)**:
  - `DialogContent` uses `h-[min(86dvh,780px)] max-h-[90dvh] flex flex-col gap-4 overflow-hidden` with `shrink-0` header and footer and a `relative flex-1 min-h-0` stage.
  - Both single previews and split-comparison layers sit inside `absolute inset-0 flex items-center justify-center p-2 sm:p-3`, with `img.block.max-h-full.max-w-full.w-auto.h-auto.object-contain` so aspect ratio and centering hold for portrait, landscape, square, and oversized images on every viewport.
- **Square-corner theme (sharp 90° corners everywhere)**:
  - **Choke point (`src/index.css`)**: `--radius` and `--radius-xs` through `--radius-4xl` in `@theme inline`, plus `--radius` and `--border-radius` in `:root`, are explicitly set to `0px` (never use `calc(var(--radius) - ...)` formulas). Native form controls (`input`, `button`, `select`, `textarea`), color input swatches, and `.subtle-scroll::-webkit-scrollbar-thumb` are set to `border-radius: 0`.
  - **Component sweep**: UI primitives and feature components use `rounded-none` explicitly; do not introduce `rounded*` or non-zero `border-radius` on new components without an explicit documented exception.
  - **Safety net**: A global `*, *::before, *::after { border-radius: 0 !important; }` rule in `src/index.css` catches third-party or injected chrome (e.g. `sonner` toasts, which also get `[data-sonner-toaster] { --border-radius: 0px; }`).
  - **Policy B circles exception list** (preserved via `.rf-circle { border-radius: 9999px !important; }` with higher specificity than the safety net): `Switch` track & thumb (`src/components/ui/switch.tsx`), `Slider` thumb (`src/components/ui/slider.tsx`), and the `CompareModal` split-slider drag handle (`src/components/CompareModal.tsx`). Bars/tracks (`Progress`, `Slider` track) are square. `public/icon.svg` keeps its rounded app-icon artwork (`rx`).
- **Accessibility**:
  - Preserve `aria-label`, `aria-current`, `aria-hidden`, focus-visible rings (`focus-visible:ring-2 focus-visible:ring-ring`), keyboard shortcuts (`?`, `Ctrl/Cmd+Enter`, `Ctrl/Cmd+O`, `Ctrl/Cmd+Shift+O`, `Ctrl/Cmd+Shift+D`, `Escape`), and tooltips for icon-only buttons.

## 6. Deployment

**Static hosting & GitHub Pages**
- `bun run build` (or `npm run build`) produces a fully static site in `dist/` containing `index.html`, `404.html` (SPA fallback copy of `index.html`), `.nojekyll`, `manifest.webmanifest`, `sw.js`, `workbox-*.js`, `public/` icons, `dist/assets/` (including `magick-*.wasm`, `magick.worker-*.js`, and hashed sample images), and `dist/src/assets/images/`.
- **Base-path configuration**: `vite.config.ts` uses a straightforward Vite `base` setting (`mode === 'production' ? process.env.VITE_BASE_PATH || '/RasterForge/' : '/'`) so dev (`http://localhost:3000/`) runs at `/` while production builds target the configured repository subpath (or can be edited directly in `vite.config.ts` or overridden via `VITE_BASE_PATH`).
- **Manual `gh-pages` deploy**: `package.json` includes `homepage`, `predeploy`, and `deploy` (`gh-pages -d dist`) scripts for direct publishing from local builds.
- **Subpath-safe assets**:
  - `index.html` references `%BASE_URL%icon.svg` and `%BASE_URL%apple-touch-icon.png`.
  - `vite.config.ts` aligns `VitePWA` manifest `id`, `start_url`, `scope`, and `icons` with `base`.
  - `src/hooks/useImageQueue.ts` imports `SAMPLE_ASSETS` statically so Vite bundles them under `${base}assets/`.
  - `src/workers/magick.worker.ts` resolves `magick.wasm` via `new URL(wasmUrl, import.meta.url).href`.
- **GitHub Actions (`.github/workflows/deploy.yml`)**:
  - Triggers automatically on pushes to `main` and manually via `workflow_dispatch`.
  - Uses `oven-sh/setup-bun@v2` + `bun install --frozen-lockfile` (matching `bun.lock`), runs `bun run lint` and `bun x tsx --test src/lib/fileIntake.test.ts src/lib/imageMath.test.ts src/lib/resizePresets.test.ts`, resolves `VITE_BASE_PATH` from `actions/configure-pages@v5`, builds `dist/`, uploads with `actions/upload-pages-artifact@v3`, and deploys with `actions/deploy-pages@v4`.
- **Manual GitHub setup**: In `github.com/<owner>/<repo>`, open **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions** (or the `gh-pages` branch if deploying via `npm run deploy`).
- **Note**: File System Access API (`showDirectoryPicker`) requires a secure context (`https://` or `localhost`) and may be blocked inside cross-origin iframes (the app falls back to guiding users toward Download ZIP).

## 7. Development Guidelines

- **Keep processing 100% client-side**: Never add backend conversion routes, native binaries, or silent API fallbacks.
- **Keep static-host compatible**: Avoid server-only runtime dependencies; unused template packages in `package.json` (`express`, `multer`, `@google/genai`, `dotenv`) are not imported by `src/`.
- **Avoid unnecessary dependencies**: Prefer existing Radix UI primitives, `lucide-react`, `jszip`, and pure helpers in `src/lib/`.
- **Manage WASM memory carefully**: Always copy bytes out of transient ImageMagick callbacks before returning, dispose manually created collections, keep `ResourceLimits` synced, and respect `MAX_UPLOAD_BYTES` / `MAX_WASM_DIMENSION`.
- **Test before committing**: Run `npm run lint`, `npx tsx --test src/lib/imageMath.test.ts`, and `npm run build` after changes. Keep UI responsive across desktop, short desktop, and mobile viewports in both dark and light modes.
- **Keep docs current**: Update `AGENTS.md` whenever limits, worker behavior, theming, asset layout, or deployment configuration change.

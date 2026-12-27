# Raster Forge

A portable, browser-only batch image conversion, resizing, and compression application built with **Vite**, **React**, **TypeScript**, **Tailwind CSS**, **shadcn/ui**, and **ImageMagick WebAssembly** (`@imagemagick/magick-wasm`).

No backend server, native ImageMagick installation, or external API is required.

## Architecture

- **Frontend (`src/`)**: Modular React + TypeScript UI using shadcn/ui (Radix UI primitives) with Light and Dark themes.
  - `src/components/`: Workspace components (`TopBar`, `DropZone`, `QueueToolbar`, `QueueRow`, `SettingsPanel`, `CompareModal`, `ShortcutsDialog`, `FormatsView`, `EngineView`) and reusable `src/components/ui/` primitives.
  - `src/hooks/`: Application state (`useImageQueue` with serial async WASM processing, instant cancellation, and object URL cleanup; `usePresetsAndSettings` with `localStorage` persistence; `useTheme`).
  - `src/lib/formatCatalog.ts`: Curated format metadata mapped to real `Magick.supportedFormats` coder entries.
  - `src/lib/imageMath.ts`: Pure calculation, filename sanitization, subfolder path handling, deduplication, and validation logic with unit tests (`imageMath.test.ts`).
- **WebAssembly Engine (`src/workers/magick.worker.ts`, `src/services/magickClient.ts`)**:
  - Dedicated ES module Web Worker loading the local bundled `magick.wasm` binary with streaming download progress.
  - Queries `Magick.imageMagickVersion`, `Magick.delegates`, `Magick.features`, and `Magick.supportedFormats` dynamically on startup.
  - Inspects images using header-only `MagickImageCollection.ping()` when possible to avoid unnecessary full-buffer decoding.
  - Executes conversions inside scoped `ImageMagick.read` / `readCollection` callbacks (auto-disposing WASM handles), copies output bytes out of transient heap memory, and transfers `ArrayBuffer`s zero-copy back to the UI thread.
  - Cancelling an active batch immediately terminates the worker to halt CPU-bound processing and free WASM heap memory.

## Supported & Read-Only Formats

Formats are detected dynamically from `@imagemagick/magick-wasm` (`278` coders registered in the bundled ImageMagick 7.1.2-37 Q8 build):

- **Read & Write**: `WebP`, `AVIF`, `JPEG XL`, `QOI`, `PNG`, `JPEG`, `GIF`, `BMP`, `TIFF`, `JPEG 2000`, `PSD`, `ICO`, `TGA`, `PPM`, `HDR`, and `PDF` (export).
- **Read-Only**: `HEIC` / `HEIF` can be decoded as inputs, but cannot be written because no HEVC encoder delegate is compiled in this WASM build.
- **Not Supported**: Vector SVG output writing.


## Limitations & Notes

- **Browser preview support**: Formats such as TIFF, JPEG XL, QOI, JPEG 2000, TGA, PPM, PSD, HDR, and PDF are encoded by ImageMagick WASM; for non-browser-native formats, Raster Forge generates WebP previews inline. Use Download or Export ZIP to open them locally.
- **ICO sizing**: Windows icon outputs are capped at `256×256 px` to satisfy the ICO specification.
- **Memory & dimension guards**: Single files are guarded at `1 GB (1024 MB)`, dimensions at `32000 px`, with a user-configurable ImageMagick memory budget (256 MB–4096 MB) and automatic batch throttling to prevent tab crashes.
- **ZIP archives**: Generated client-side using `STORE` mode (no redundant double-compression) with case-insensitive filename deduplication and preserved subfolder hierarchy.

## License

Copyright © 2026 **frostii-dev**.

RasterForge is free software licensed under the **GNU General Public License, version 3 or (at your option) any later version** (`GPL-3.0-or-later`). See [LICENSE](LICENSE) for the full license text and the [GNU GPL v3](https://www.gnu.org/licenses/gpl-3.0.html) for details.

You may use, study, modify, and distribute RasterForge, including commercially, provided you comply with the GPL. When distributing the software, you must provide the corresponding source code and preserve the applicable license notices.

This license applies to RasterForge's original source code. Third-party components and dependencies, including ImageMagick WebAssembly, remain subject to their own licenses.

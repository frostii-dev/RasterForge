/// <reference lib="webworker" />

import {
  AlphaAction,
  ColorSpace,
  CompressionMethod,
  Gravity,
  ImageMagick,
  Interlace,
  Magick,
  MagickColor,
  MagickColors,
  MagickFormat,
  MagickGeometry,
  MagickImageCollection,
  ResourceLimits,
  initializeImageMagick,
} from '@imagemagick/magick-wasm';
import type { IMagickFormatInfo, IMagickImage } from '@imagemagick/magick-wasm';
import wasmUrl from '@imagemagick/magick-wasm/magick.wasm?url';
import type {
  ConversionSettings,
  EngineInfo,
  EngineInitProgress,
  FormatDescriptor,
  ImageInspection,
  JobProgressInfo,
} from '../types/image';
import { CURATED_BY_ID, CURATED_FORMAT_CATALOG } from '../lib/formatCatalog';
import {
  buildOutputFilename,
  clampMemoryLimitMb,
  DEFAULT_MEMORY_LIMIT_MB,
  extractFileStem,
  formatBytes,
  HEADER_PING_THRESHOLD_BYTES,
  isBrowserPreviewableFormat,
  isValidHexColor,
  LARGE_FILE_STREAM_THRESHOLD_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_WASM_DIMENSION,
  normalizeFormatId,
  shouldSkipRecompression,
} from '../lib/imageMath';

const MAX_DIMENSION = MAX_WASM_DIMENSION;
const HEADER_SLICE_INITIAL_BYTES = 1024 * 1024; // 1 MB fast header probe
const HEADER_SLICE_EXTENDED_BYTES = 4 * 1024 * 1024; // 4 MB extended header probe
const LARGE_PREVIEW_SKIP_BYTES = 256 * 1024 * 1024; // 256 MB
const LARGE_OUTPUT_PREVIEW_SKIP_BYTES = 128 * 1024 * 1024; // 128 MB

type WorkerRequest =
  | { id: number; type: 'init'; memoryLimitMb?: number }
  | { id: number; type: 'refreshEngine'; memoryLimitMb?: number }
  | { id: number; type: 'setMemoryLimit'; memoryLimitMb: number }
  | {
      id: number;
      type: 'inspect';
      file?: File;
      bytes?: ArrayBuffer;
      filename: string;
      memoryLimitMb?: number;
    }
  | {
      id: number;
      type: 'preview';
      file?: File;
      bytes?: ArrayBuffer;
      filename: string;
      maxEdge?: number;
      memoryLimitMb?: number;
    }
  | {
      id: number;
      type: 'convert';
      file?: File;
      bytes?: ArrayBuffer;
      filename: string;
      inspection?: ImageInspection | null;
      options: ConversionSettings & { customStem?: string };
    };

type WorkerEvent =
  | { type: 'initProgress'; progress: EngineInitProgress }
  | { type: 'jobProgress'; id: number; progress: JobProgressInfo }
  | { type: 'response'; id: number; ok: true; payload: unknown }
  | { type: 'response'; id: number; ok: false; error: string };

interface ConvertPayload {
  bytes: ArrayBuffer;
  previewBytes?: ArrayBuffer;
  filename: string;
  format: string;
  mimeType: string;
  width: number;
  height: number;
  size: number;
  durationMs: number;
  skippedReencode: boolean;
  passThroughOriginalFile?: boolean;
}

const COLOR_SPACE_NAMES = new Map<number, string>();
for (const [key, value] of Object.entries(ColorSpace)) {
  if (typeof value === 'number') {
    COLOR_SPACE_NAMES.set(value, key);
  }
}

const MAGICK_FORMAT_MAP: Record<string, (typeof MagickFormat)[keyof typeof MagickFormat]> = {
  WEBP: MagickFormat.WebP,
  AVIF: MagickFormat.Avif,
  JXL: MagickFormat.Jxl,
  QOI: MagickFormat.Qoi,
  PNG: MagickFormat.Png,
  JPEG: MagickFormat.Jpeg,
  GIF: MagickFormat.Gif,
  HEIC: MagickFormat.Heic,
  HEIF: MagickFormat.Heif,
  TIFF: MagickFormat.Tiff,
  BMP: MagickFormat.Bmp,
  ICO: MagickFormat.Ico,
  JP2: MagickFormat.Jp2,
  TGA: MagickFormat.Tga,
  PPM: MagickFormat.Ppm,
  PSD: MagickFormat.Psd,
  HDR: MagickFormat.Hdr,
  PDF: MagickFormat.Pdf,
};

let initialized = false;
let initPromise: Promise<EngineInfo> | null = null;
let cachedEngineInfo: EngineInfo | null = null;
let wasmSizeBytes = 0;
let initTimeMs = 0;
let configuredMemoryLimitMb = DEFAULT_MEMORY_LIMIT_MB;

function postEvent(message: WorkerEvent, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(message, transfer);
  } else {
    self.postMessage(message);
  }
}

function emitProgress(progress: EngineInitProgress): void {
  postEvent({ type: 'initProgress', progress });
}

function emitJobProgress(id: number, progress: JobProgressInfo): void {
  postEvent({ type: 'jobProgress', id, progress });
}

function applySafeResourceLimits(memoryLimitMb = configuredMemoryLimitMb): void {
  configuredMemoryLimitMb = clampMemoryLimitMb(memoryLimitMb);
  const memoryBytes = BigInt(configuredMemoryLimitMb) * 1024n * 1024n;
  // Scale area limit relative to memory budget (approx 1 byte per pixel * 4 channels = 4 B/px, minimum 256 MP)
  const budgetArea = BigInt(configuredMemoryLimitMb) * 1024n * 1024n / 4n;
  const maxDimArea = BigInt(MAX_DIMENSION) * BigInt(MAX_DIMENSION);
  const minArea = 256n * 1000n * 1000n;
  const safeArea = budgetArea > maxDimArea ? maxDimArea : budgetArea < minArea ? minArea : budgetArea;

  try {
    ResourceLimits.width = BigInt(MAX_DIMENSION);
  } catch {
    // Ignore if build restricts mutating width
  }
  try {
    ResourceLimits.height = BigInt(MAX_DIMENSION);
  } catch {
    // Ignore if build restricts mutating height
  }
  try {
    ResourceLimits.area = safeArea;
  } catch {
    // Ignore if build restricts mutating area
  }
  try {
    ResourceLimits.memory = memoryBytes;
  } catch {
    // Ignore if build restricts mutating memory
  }
  try {
    ResourceLimits.maxMemoryRequest = memoryBytes;
  } catch {
    // Ignore if build restricts mutating maxMemoryRequest
  }
  try {
    ResourceLimits.disk = 0n;
  } catch {
    // Ignore if build restricts mutating disk
  }
  try {
    ResourceLimits.listLength = 256n;
  } catch {
    // Ignore if build restricts mutating listLength
  }
}

function buildFormatLookup(): Map<string, IMagickFormatInfo> {
  const lookup = new Map<string, IMagickFormatInfo>();
  for (const info of Magick.supportedFormats) {
    const code = String(info.format).toUpperCase();
    lookup.set(code, info);
  }
  return lookup;
}

function buildEngineInfo(): EngineInfo {
  const versionRaw = Magick.imageMagickVersion || 'ImageMagick WASM';
  const majorMatch = versionRaw.match(/ImageMagick\s+(\d+)\./i);
  const majorVersion = majorMatch ? Number.parseInt(majorMatch[1], 10) : null;
  const delegates = (Magick.delegates || '')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const features = (Magick.features || '')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const lookup = buildFormatLookup();
  const formats: FormatDescriptor[] = [];
  const readOnlyFormats: string[] = [];
  const unsupportedFormats: string[] = [];

  for (const entry of CURATED_FORMAT_CATALOG) {
    const info = lookup.get(entry.imagemagickCode);
    const canRead = Boolean(info?.supportsReading);
    const canWrite = Boolean(info?.supportsWriting);

    if (!canRead && !canWrite) {
      unsupportedFormats.push(entry.label);
    } else if (canRead && !canWrite) {
      readOnlyFormats.push(entry.label);
    }

    formats.push({
      id: entry.id,
      extension: entry.extension,
      label: entry.label,
      mimeType: info?.mimeType || entry.mimeType,
      category: entry.category,
      canRead,
      canWrite,
      supportsAlpha: entry.supportsAlpha,
      supportsLossyQuality: entry.supportsLossyQuality,
      supportsLossless: entry.supportsLossless,
      supportsCompressionLevel: entry.supportsCompressionLevel,
      browserPreviewable: entry.browserPreviewable,
      description: entry.description,
      maxDimension: entry.maxDimension,
      imagemagickCode: entry.imagemagickCode,
      supportsMultipleFrames: Boolean(info?.supportsMultipleFrames),
      wasmNote: entry.wasmNote,
    });
  }

  let memoryLimit: string | undefined;
  let areaLimit: string | undefined;
  let listLimit: string | undefined;
  let widthLimit: string | undefined;
  let heightLimit: string | undefined;
  try {
    memoryLimit = formatBytes(Number(ResourceLimits.memory));
    areaLimit = `${Math.round(Number(ResourceLimits.area) / 1_000_000)} MP`;
    listLimit = String(ResourceLimits.listLength);
    widthLimit = `${String(ResourceLimits.width)} px`;
    heightLimit = `${String(ResourceLimits.height)} px`;
  } catch {
    // Ignore if unavailable
  }

  return {
    available: true,
    mode: 'wasm',
    engineName: 'ImageMagick WebAssembly',
    workerActive: true,
    version: versionRaw,
    majorVersion,
    wasmSizeBytes,
    initTimeMs,
    delegates,
    features,
    formats,
    readOnlyFormats,
    unsupportedFormats,
    totalDetectedFormats: Magick.supportedFormats.length,
    limits: {
      maxUploadBytes: MAX_UPLOAD_BYTES,
      maxDimension: MAX_DIMENSION,
      timeoutMs: 120000,
      memory: memoryLimit,
      area: areaLimit,
      listLength: listLimit,
      policyWidth: widthLimit,
      policyHeight: heightLimit,
      configuredMemoryMb: configuredMemoryLimitMb,
      headerPingThresholdBytes: HEADER_PING_THRESHOLD_BYTES,
      streamingThresholdBytes: LARGE_FILE_STREAM_THRESHOLD_BYTES,
    },
    detectedAt: new Date().toISOString(),
  };
}

async function fetchWasmWithProgress(): Promise<Uint8Array> {
  emitProgress({
    phase: 'downloading',
    percent: 0,
    loadedBytes: 0,
    totalBytes: 0,
    message: 'Fetching ImageMagick WebAssembly module…',
  });

  const resolvedWasmUrl = new URL(wasmUrl, import.meta.url).href;
  const response = await fetch(resolvedWasmUrl);
  if (!response.ok) {
    throw new Error(`Failed to download ImageMagick WASM module (HTTP ${response.status}).`);
  }

  const totalBytes = Number.parseInt(response.headers.get('content-length') || '0', 10) || 0;

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    emitProgress({
      phase: 'downloading',
      percent: 100,
      loadedBytes: buf.byteLength,
      totalBytes: buf.byteLength,
      message: 'ImageMagick WASM downloaded.',
    });
    return buf;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;
  let lastPercent = -1;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      const percent =
        totalBytes > 0 ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100)) : 50;
      if (percent !== lastPercent) {
        lastPercent = percent;
        emitProgress({
          phase: 'downloading',
          percent,
          loadedBytes,
          totalBytes,
          message: `Downloading ImageMagick WASM…`,
        });
      }
    }
  }

  const combined = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  emitProgress({
    phase: 'downloading',
    percent: 100,
    loadedBytes,
    totalBytes: totalBytes || loadedBytes,
    message: 'ImageMagick WASM downloaded.',
  });

  return combined;
}

async function ensureInitialized(): Promise<EngineInfo> {
  if (initialized && cachedEngineInfo) {
    return cachedEngineInfo;
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const startedAt = performance.now();
    try {
      const wasmBytes = await fetchWasmWithProgress();
      wasmSizeBytes = wasmBytes.byteLength;

      emitProgress({
        phase: 'compiling',
        percent: 98,
        loadedBytes: wasmSizeBytes,
        totalBytes: wasmSizeBytes,
        message: 'Initializing ImageMagick WASM engine…',
      });

      await initializeImageMagick(wasmBytes);
      applySafeResourceLimits();

      initTimeMs = Math.round(performance.now() - startedAt);
      initialized = true;
      cachedEngineInfo = buildEngineInfo();

      emitProgress({
        phase: 'ready',
        percent: 100,
        loadedBytes: wasmSizeBytes,
        totalBytes: wasmSizeBytes,
        message: 'ImageMagick WASM ready.',
      });

      return cachedEngineInfo;
    } catch (err) {
      initPromise = null;
      const msg =
        err instanceof Error ? err.message : 'Failed to initialize ImageMagick WebAssembly.';
      emitProgress({
        phase: 'error',
        percent: 0,
        loadedBytes: 0,
        totalBytes: 0,
        message: msg,
      });
      throw new Error(msg);
    }
  })();

  return initPromise;
}

function getColorSpaceName(value: number): string {
  return COLOR_SPACE_NAMES.get(value) ?? 'sRGB';
}

function formatReadableError(err: unknown, context: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/NoDecodeDelegateForThisImageFormat/i.test(raw)) {
    return `${context}: Unsupported input image format in ImageMagick WASM.`;
  }
  if (/NoEncodeDelegateForThisImageFormat/i.test(raw)) {
    return `${context}: This output format is read-only or has no encoder in ImageMagick WASM.`;
  }
  if (/MemoryAllocationFailed|cannot allocate memory|OOM|memory access out of bounds|Array buffer allocation failed|allocation failed|CacheResourcesExhausted|PixelCache/i.test(raw)) {
    return `${context}: Out of WebAssembly memory (budget: ${configuredMemoryLimitMb} MB). Try raising the memory limit in Settings, reducing parallel workers to 1, or resizing the image. Actual availability depends on your browser and device.`;
  }
  if (/width or height exceeds limit/i.test(raw)) {
    return `${context}: Image dimensions exceed the ${MAX_DIMENSION} px WASM limit.`;
  }
  if (/CorruptImage|ImproperImageHeader|Not enough pixel data/i.test(raw)) {
    return `${context}: File appears corrupted or is not a valid image.`;
  }
  return raw || `${context} failed.`;
}

function guessMimeFromFormat(formatId: string): string {
  const entry = CURATED_BY_ID.get(normalizeFormatId(formatId));
  if (entry) return entry.mimeType;
  const info = buildFormatLookup().get(formatId.trim().toUpperCase());
  return info?.mimeType || `image/${formatId.toLowerCase()}`;
}

/**
 * Streams a File incrementally inside the worker directly into a single pre-sized Uint8Array
 * so the main UI thread never allocates an ArrayBuffer and duplicate chunk buffers are avoided.
 */
async function readFileStreaming(
  file: File,
  jobId?: number
): Promise<Uint8Array> {
  if (file.size === 0) {
    return new Uint8Array(0);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File exceeds the ${formatBytes(MAX_UPLOAD_BYTES)} (1024 MB) browser processing limit.`
    );
  }

  const totalBytes = file.size;
  if (typeof file.stream !== 'function') {
    const ab = await file.arrayBuffer();
    if (jobId !== undefined) {
      emitJobProgress(jobId, {
        stage: 'streaming',
        percent: 100,
        loadedBytes: ab.byteLength,
        totalBytes: ab.byteLength,
      });
    }
    return new Uint8Array(ab);
  }

  let target: Uint8Array;
  try {
    target = new Uint8Array(totalBytes);
  } catch {
    throw new Error(
      `WebAssembly worker could not allocate ${formatBytes(totalBytes)} to stream "${file.name}". Close unused tabs or try a smaller file.`
    );
  }

  const reader = file.stream().getReader();
  let offset = 0;
  let lastReportedPercent = -1;

  if (jobId !== undefined && totalBytes >= 8 * 1024 * 1024) {
    emitJobProgress(jobId, {
      stage: 'streaming',
      percent: 0,
      loadedBytes: 0,
      totalBytes,
    });
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (offset + value.byteLength > target.byteLength) {
        // Resize cleanly only if stream size exceeded reported File.size
        const grown = new Uint8Array(offset + value.byteLength);
        grown.set(target.subarray(0, offset), 0);
        target = grown;
      }

      target.set(value, offset);
      offset += value.byteLength;

      if (jobId !== undefined && totalBytes >= 8 * 1024 * 1024) {
        const percent = Math.min(99, Math.round((offset / totalBytes) * 100));
        if (percent - lastReportedPercent >= 4) {
          lastReportedPercent = percent;
          emitJobProgress(jobId, {
            stage: 'streaming',
            percent,
            loadedBytes: offset,
            totalBytes,
          });
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (jobId !== undefined && totalBytes >= 8 * 1024 * 1024) {
    emitJobProgress(jobId, {
      stage: 'streaming',
      percent: 100,
      loadedBytes: offset,
      totalBytes,
    });
  }

  return offset === target.byteLength ? target : target.subarray(0, offset);
}

function tryPingHeaderBytes(bytes: Uint8Array, filename: string): ImageInspection | null {
  if (bytes.byteLength === 0) return null;
  const collection = MagickImageCollection.create();
  try {
    collection.ping(bytes);
    if (collection.length === 0) {
      return null;
    }
    const first = collection[0];
    const width = first.width || 0;
    const height = first.height || 0;
    if (width > 0 && height > 0) {
      const format = normalizeFormatId(String(first.format || 'unknown'));
      return {
        format,
        mimeType: guessMimeFromFormat(format),
        width,
        height,
        hasAlpha: Boolean(first.hasAlpha),
        colorSpace: getColorSpaceName(Number(first.colorSpace)),
        bitDepth: first.depth || 8,
        frameCount: collection.length,
      };
    }
    return null;
  } catch (pingErr) {
    const msg = pingErr instanceof Error ? pingErr.message : String(pingErr);
    if (/NoDecodeDelegate/i.test(msg)) {
      throw new Error(formatReadableError(pingErr, `Could not read "${filename}"`));
    }
    return null;
  } finally {
    collection.dispose();
  }
}

function inspectImageBytes(bytes: Uint8Array, filename: string): ImageInspection {
  if (bytes.byteLength === 0) {
    throw new Error('File is empty.');
  }
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(`File exceeds the ${formatBytes(MAX_UPLOAD_BYTES)} browser processing limit.`);
  }

  const pingResult = tryPingHeaderBytes(bytes, filename);
  if (pingResult) {
    return pingResult;
  }

  // Fallback read when ping reports zero dimensions
  try {
    return ImageMagick.read(bytes, (img) => {
      const format = normalizeFormatId(String(img.format || 'unknown'));
      return {
        format,
        mimeType: guessMimeFromFormat(format),
        width: img.width || 0,
        height: img.height || 0,
        hasAlpha: Boolean(img.hasAlpha),
        colorSpace: getColorSpaceName(Number(img.colorSpace)),
        bitDepth: img.depth || 8,
        frameCount: 1,
      };
    });
  } catch (err) {
    throw new Error(formatReadableError(err, `Could not read "${filename}"`));
  }
}

/**
 * Probes bounded header slices first for multi-MB files so inspecting a 500 MB image
 * avoids streaming hundreds of megabytes unless metadata sits outside the header.
 */
async function inspectFileStreaming(file: File, jobId: number): Promise<ImageInspection> {
  if (file.size === 0) {
    throw new Error('File is empty.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`File exceeds the ${formatBytes(MAX_UPLOAD_BYTES)} browser processing limit.`);
  }

  if (file.size > HEADER_PING_THRESHOLD_BYTES) {
    const probes = [HEADER_SLICE_INITIAL_BYTES, HEADER_SLICE_EXTENDED_BYTES];
    for (const probeLimit of probes) {
      if (probeLimit >= file.size) break;
      const sliceBytes = new Uint8Array(await file.slice(0, probeLimit).arrayBuffer());
      const probed = tryPingHeaderBytes(sliceBytes, file.name);
      if (probed) {
        return probed;
      }
    }
  }

  const fullBytes = await readFileStreaming(file, jobId);
  return inspectImageBytes(fullBytes, file.name);
}

function encodeWebpPreviewFromImage(img: IMagickImage, maxEdge = 1024): ArrayBuffer | undefined {
  try {
    return img.clone((clone) => {
      clone.autoOrient();
      if (clone.width > maxEdge || clone.height > maxEdge) {
        const geom = new MagickGeometry(maxEdge, maxEdge);
        geom.greater = true;
        clone.resize(geom);
      }
      clone.settings.setDefine(MagickFormat.WebP, 'method', '2');
      clone.settings.setDefine(MagickFormat.WebP, 'lossless', 'false');
      clone.quality = 82;
      let out = new Uint8Array(0);
      clone.write(MagickFormat.WebP, (data) => {
        out = new Uint8Array(data);
      });
      return out.byteLength > 0 ? out.buffer : undefined;
    });
  } catch {
    return undefined;
  }
}

function renderPreviewBytes(
  inputBytes: Uint8Array,
  filename: string,
  maxEdge = 1024
): ArrayBuffer {
  if (inputBytes.byteLength === 0) {
    throw new Error('Cannot preview an empty file.');
  }
  if (inputBytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(`File exceeds the ${formatBytes(MAX_UPLOAD_BYTES)} browser processing limit.`);
  }
  try {
    const out = ImageMagick.read(inputBytes, (img) => encodeWebpPreviewFromImage(img, maxEdge));
    if (!out) {
      throw new Error(`Could not render preview for "${filename}".`);
    }
    return out;
  } catch (err) {
    throw new Error(formatReadableError(err, `Could not preview "${filename}"`));
  }
}

function buildResizeGeometry(
  settings: ConversionSettings,
  maxDimension: number | undefined
): MagickGeometry | null {
  let targetW = settings.width && settings.width > 0 ? Math.min(Math.round(settings.width), MAX_DIMENSION) : null;
  let targetH = settings.height && settings.height > 0 ? Math.min(Math.round(settings.height), MAX_DIMENSION) : null;

  if (settings.resizeMode === 'none') {
    if (maxDimension) {
      const geom = new MagickGeometry(maxDimension, maxDimension);
      geom.greater = true;
      return geom;
    }
    return null;
  }

  if (maxDimension) {
    if (targetW !== null) targetW = Math.min(targetW, maxDimension);
    if (targetH !== null) targetH = Math.min(targetH, maxDimension);
  }

  if (settings.resizeMode === 'width' && targetW !== null) {
    const geom = new MagickGeometry(targetW, 0);
    geom.greater = settings.noUpscale;
    return geom;
  }

  if (settings.resizeMode === 'height' && targetH !== null) {
    const geom = new MagickGeometry(0, targetH);
    geom.greater = settings.noUpscale;
    return geom;
  }

  if (settings.resizeMode === 'contain' && (targetW !== null || targetH !== null)) {
    const w = targetW ?? MAX_DIMENSION;
    const h = targetH ?? MAX_DIMENSION;
    const geom = new MagickGeometry(w, h);
    geom.greater = settings.noUpscale;
    return geom;
  }

  if (settings.resizeMode === 'exact' && (targetW !== null || targetH !== null)) {
    const w = targetW ?? 0;
    const h = targetH ?? 0;
    const geom = new MagickGeometry(w, h);
    geom.greater = settings.noUpscale;
    if (!settings.lockAspectRatio && w > 0 && h > 0) {
      geom.ignoreAspectRatio = true;
    }
    return geom;
  }

  return null;
}

function applyImageResize(
  img: IMagickImage,
  settings: ConversionSettings,
  targetSupportsAlpha: boolean,
  maxDimension: number | undefined
): void {
  const mode = settings.resizeMode;
  const fitMode = settings.resizeFitMode ?? 'fit';
  const rawW =
    settings.width && settings.width > 0 ? Math.min(Math.round(settings.width), MAX_DIMENSION) : null;
  const rawH =
    settings.height && settings.height > 0 ? Math.min(Math.round(settings.height), MAX_DIMENSION) : null;

  let targetW = rawW;
  let targetH = rawH;
  if (maxDimension) {
    if (targetW !== null) targetW = Math.min(targetW, maxDimension);
    if (targetH !== null) targetH = Math.min(targetH, maxDimension);
  }

  // Handle full box modes (fit / fill / pad / stretch) when both W and H are provided
  if ((mode === 'contain' || mode === 'exact') && targetW !== null && targetH !== null) {
    const effectiveFit =
      mode === 'exact'
        ? settings.lockAspectRatio
          ? fitMode === 'stretch'
            ? 'fit'
            : fitMode
          : 'stretch'
        : fitMode;

    if (effectiveFit === 'fill') {
      const srcW = Math.max(1, img.width);
      const srcH = Math.max(1, img.height);
      const srcRatio = srcW / srcH;
      const tgtRatio = targetW / targetH;
      if (settings.noUpscale && (srcW < targetW || srcH < targetH)) {
        // Avoid upscaling: center-crop to match target aspect ratio within source bounds
        let cropW = srcW;
        let cropH = srcH;
        if (srcRatio > tgtRatio) {
          cropW = Math.max(1, Math.round(srcH * tgtRatio));
        } else if (srcRatio < tgtRatio) {
          cropH = Math.max(1, Math.round(srcW / tgtRatio));
        }
        img.extent(cropW, cropH, Gravity.Center);
        img.resetPage();
      } else {
        const geom = new MagickGeometry(targetW, targetH);
        geom.fillArea = true;
        img.resize(geom);
        img.extent(targetW, targetH, Gravity.Center);
        img.resetPage();
      }
      return;
    }

    if (effectiveFit === 'pad') {
      const geom = new MagickGeometry(targetW, targetH);
      geom.greater = settings.noUpscale;
      img.resize(geom);
      const keepAlpha = targetSupportsAlpha && settings.preserveTransparency;
      const safeBg = isValidHexColor(settings.backgroundColor)
        ? settings.backgroundColor.trim()
        : '#FFFFFF';
      const padColor = keepAlpha ? MagickColors.Transparent : new MagickColor(safeBg);
      img.backgroundColor = padColor;
      const extentGeom = new MagickGeometry(targetW, targetH);
      img.extent(extentGeom, Gravity.Center, padColor);
      img.resetPage();
      return;
    }

    if (effectiveFit === 'stretch') {
      const geom = new MagickGeometry(targetW, targetH);
      geom.ignoreAspectRatio = true;
      geom.greater = settings.noUpscale;
      img.resize(geom);
      return;
    }
  }

  const resizeGeometry = buildResizeGeometry(settings, maxDimension);
  if (resizeGeometry) {
    img.resize(resizeGeometry);
  }
}

function applyImageProcessingOptions(
  img: IMagickImage,
  settings: ConversionSettings,
  targetId: string,
  targetSupportsAlpha: boolean,
  targetMagickCode: string,
  maxDimension: number | undefined
): void {
  img.autoOrient();

  if (settings.stripMetadata) {
    let savedIccName: string | null = null;
    let savedIccData: Uint8Array | null = null;

    if (settings.preserveColorProfile) {
      try {
        const icc = img.getColorProfile();
        if (icc && icc.data.byteLength > 0) {
          savedIccName = icc.name || 'icc';
          // Copy out of transient WASM heap before strip() frees profile memory
          savedIccData = new Uint8Array(icc.data);
        }
      } catch {
        savedIccData = null;
      }
    }

    img.strip();

    if (savedIccName && savedIccData) {
      try {
        img.setProfile(savedIccName, savedIccData);
      } catch {
        // Ignore if target coder rejects custom ICC profiles
      }
    }
  }

  applyImageResize(img, settings, targetSupportsAlpha, maxDimension);

  const keepAlpha = targetSupportsAlpha && settings.preserveTransparency;
  if (!keepAlpha && img.hasAlpha) {
    const safeBg = isValidHexColor(settings.backgroundColor)
      ? settings.backgroundColor.trim()
      : '#FFFFFF';
    img.backgroundColor = new MagickColor(safeBg);
    img.alpha(AlphaAction.Remove);
    img.alpha(AlphaAction.Off);
  }

  const quality = Math.max(1, Math.min(100, Math.round(settings.quality)));
  const compressionLevel = Math.max(0, Math.min(9, Math.round(settings.compressionLevel)));

  if (targetId === 'png') {
    img.settings.setDefine(MagickFormat.Png, 'compression-level', String(compressionLevel));
  } else if (targetId === 'webp') {
    img.settings.setDefine(MagickFormat.WebP, 'method', '4');
    if (settings.lossless) {
      img.settings.setDefine(MagickFormat.WebP, 'lossless', 'true');
      img.quality = 100;
    } else {
      img.settings.setDefine(MagickFormat.WebP, 'lossless', 'false');
      img.quality = quality;
    }
  } else if (targetId === 'avif') {
    if (settings.lossless) {
      img.settings.setDefine(MagickFormat.Heic, 'lossless', 'true');
      img.quality = 100;
    } else {
      img.settings.setDefine(MagickFormat.Heic, 'lossless', 'false');
      img.quality = quality;
    }
  } else if (targetId === 'jxl') {
    if (settings.lossless) {
      img.quality = 100;
    } else {
      img.quality = quality;
    }
  } else if (targetId === 'jpg') {
    img.quality = quality;
    img.settings.interlace = Interlace.Plane;
  } else if (targetId === 'tiff') {
    img.settings.compression =
      compressionLevel >= 5 ? CompressionMethod.LZW : CompressionMethod.NoCompression;
  } else if (targetId === 'jp2' || targetId === 'pdf') {
    img.quality = quality;
  }

  const magickFormat = MAGICK_FORMAT_MAP[targetMagickCode];
  if (magickFormat) {
    img.format = magickFormat;
  }
}

function convertImageBytes(
  inputBytes: Uint8Array,
  filename: string,
  options: ConversionSettings & { customStem?: string },
  precomputedInspection?: ImageInspection | null,
  jobId?: number
): ConvertPayload {
  const startedAt = performance.now();

  if (inputBytes.byteLength === 0) {
    throw new Error('Cannot convert an empty file.');
  }
  if (inputBytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(`File exceeds the ${formatBytes(MAX_UPLOAD_BYTES)} browser processing limit.`);
  }

  const targetId = normalizeFormatId(options.outputFormat);
  const catalogEntry = CURATED_BY_ID.get(targetId);
  if (!catalogEntry) {
    throw new Error(`Unsupported target format "${options.outputFormat}".`);
  }

  const formatInfo = buildFormatLookup().get(catalogEntry.imagemagickCode);
  if (!formatInfo?.supportsWriting) {
    throw new Error(
      `${catalogEntry.label} is read-only in this ImageMagick WebAssembly build and cannot be encoded.`
    );
  }

  const magickTarget = MAGICK_FORMAT_MAP[catalogEntry.imagemagickCode];
  if (!magickTarget) {
    throw new Error(`Format mapping unavailable for ${catalogEntry.label}.`);
  }

  const inspection = precomputedInspection ?? inspectImageBytes(inputBytes, filename);
  const stem = options.customStem?.trim() || extractFileStem(filename);
  const outputFilename = buildOutputFilename(
    stem,
    catalogEntry.extension,
    options.filenameSuffix,
    options.filenamePrefix
  );
  const mimeType = formatInfo.mimeType || catalogEntry.mimeType;

  // Pass-through skip-recompression when output matches source with no transforms requested
  if (shouldSkipRecompression(inspection, options)) {
    const outBuffer = inputBytes.slice().buffer;
    return {
      bytes: outBuffer,
      filename: outputFilename,
      format: catalogEntry.id,
      mimeType: inspection.mimeType || mimeType,
      width: inspection.width,
      height: inspection.height,
      size: inputBytes.byteLength,
      durationMs: Math.round(performance.now() - startedAt),
      skippedReencode: true,
    };
  }

  if (jobId !== undefined && inputBytes.byteLength >= 8 * 1024 * 1024) {
    emitJobProgress(jobId, { stage: 'decoding', percent: 50 });
  }

  // Preserve animated multi-frame GIFs when converting GIF -> GIF
  if (inspection.format === 'gif' && targetId === 'gif' && inspection.frameCount > 1) {
    try {
      return ImageMagick.readCollection(inputBytes, (collection) => {
        collection.coalesce();
        for (const frame of collection) {
          applyImageProcessingOptions(
            frame,
            options,
            targetId,
            catalogEntry.supportsAlpha,
            catalogEntry.imagemagickCode,
            catalogEntry.maxDimension
          );
        }
        collection.optimizeTransparency();
        const first = collection[0];
        const outW = first?.width || inspection.width;
        const outH = first?.height || inspection.height;
        if (jobId !== undefined && inputBytes.byteLength >= 8 * 1024 * 1024) {
          emitJobProgress(jobId, { stage: 'encoding', percent: 80 });
        }
        let clonedBytes = new Uint8Array(0);
        collection.write(magickTarget, (data) => {
          // Copy out of transient WASM heap before callback returns
          clonedBytes = new Uint8Array(data);
        });
        return {
          bytes: clonedBytes.buffer,
          filename: outputFilename,
          format: catalogEntry.id,
          mimeType,
          width: outW,
          height: outH,
          size: clonedBytes.byteLength,
          durationMs: Math.round(performance.now() - startedAt),
          skippedReencode: false,
        };
      });
    } catch (err) {
      throw new Error(formatReadableError(err, `Failed converting "${filename}" to GIF`));
    }
  }

  // Standard single-frame conversion via ImageMagick.read (auto-disposes native memory in finally)
  try {
    return ImageMagick.read(inputBytes, (img) => {
      applyImageProcessingOptions(
        img,
        options,
        targetId,
        catalogEntry.supportsAlpha,
        catalogEntry.imagemagickCode,
        catalogEntry.maxDimension
      );

      const outW = img.width || inspection.width;
      const outH = img.height || inspection.height;

      if (jobId !== undefined && inputBytes.byteLength >= 8 * 1024 * 1024) {
        emitJobProgress(jobId, { stage: 'encoding', percent: 80 });
      }

      let clonedBytes = new Uint8Array(0);
      img.write(magickTarget, (data) => {
        // Copy out of transient WASM heap before callback returns
        clonedBytes = new Uint8Array(data);
      });

      if (clonedBytes.byteLength === 0) {
        throw new Error(`ImageMagick produced empty output for ${catalogEntry.label}.`);
      }

      // Skip extra preview encode on very large inputs/outputs to preserve WASM heap
      const shouldRenderPreview =
        !isBrowserPreviewableFormat(catalogEntry.id) &&
        catalogEntry.id !== 'pdf' &&
        inputBytes.byteLength <= LARGE_PREVIEW_SKIP_BYTES &&
        clonedBytes.byteLength <= LARGE_OUTPUT_PREVIEW_SKIP_BYTES;

      const previewBytes = shouldRenderPreview
        ? encodeWebpPreviewFromImage(img, 1024)
        : undefined;

      return {
        bytes: clonedBytes.buffer,
        previewBytes,
        filename: outputFilename,
        format: catalogEntry.id,
        mimeType,
        width: outW,
        height: outH,
        size: clonedBytes.byteLength,
        durationMs: Math.round(performance.now() - startedAt),
        skippedReencode: false,
      };
    });
  } catch (err) {
    throw new Error(formatReadableError(err, `Failed converting "${filename}" to ${catalogEntry.label}`));
  }
}

async function convertFileStreaming(
  file: File,
  filename: string,
  options: ConversionSettings & { customStem?: string },
  precomputedInspection: ImageInspection | null | undefined,
  jobId: number
): Promise<ConvertPayload> {
  const startedAt = performance.now();
  const targetId = normalizeFormatId(options.outputFormat);
  const catalogEntry = CURATED_BY_ID.get(targetId);
  if (!catalogEntry) {
    throw new Error(`Unsupported target format "${options.outputFormat}".`);
  }

  const formatInfo = buildFormatLookup().get(catalogEntry.imagemagickCode);
  if (!formatInfo?.supportsWriting) {
    throw new Error(
      `${catalogEntry.label} is read-only in this ImageMagick WebAssembly build and cannot be encoded.`
    );
  }

  // Zero-copy pass-through fast path for large files when skipUnchanged applies
  let knownInspection = precomputedInspection ?? null;
  if (!knownInspection && options.skipUnchanged && file.size > HEADER_PING_THRESHOLD_BYTES) {
    knownInspection = await inspectFileStreaming(file, jobId);
  }
  if (knownInspection && shouldSkipRecompression(knownInspection, options)) {
    const stem = options.customStem?.trim() || extractFileStem(filename);
    const outputFilename = buildOutputFilename(
      stem,
      catalogEntry.extension,
      options.filenameSuffix,
      options.filenamePrefix
    );
    return {
      bytes: new ArrayBuffer(0),
      filename: outputFilename,
      format: catalogEntry.id,
      mimeType: knownInspection.mimeType || formatInfo.mimeType || catalogEntry.mimeType,
      width: knownInspection.width,
      height: knownInspection.height,
      size: file.size,
      durationMs: Math.round(performance.now() - startedAt),
      skippedReencode: true,
      passThroughOriginalFile: true,
    };
  }

  let inputBytes: Uint8Array | null = await readFileStreaming(file, jobId);
  try {
    return convertImageBytes(inputBytes, filename, options, knownInspection, jobId);
  } finally {
    // Drop large source buffer reference promptly to free worker JS heap
    inputBytes = null;
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'init') {
      if (typeof req.memoryLimitMb === 'number') {
        configuredMemoryLimitMb = clampMemoryLimitMb(req.memoryLimitMb);
      }
      await ensureInitialized();
      applySafeResourceLimits(configuredMemoryLimitMb);
      cachedEngineInfo = buildEngineInfo();
      postEvent({ type: 'response', id: req.id, ok: true, payload: cachedEngineInfo });
      return;
    }

    if (req.type === 'setMemoryLimit') {
      configuredMemoryLimitMb = clampMemoryLimitMb(req.memoryLimitMb);
      if (initialized) {
        applySafeResourceLimits(configuredMemoryLimitMb);
        cachedEngineInfo = buildEngineInfo();
      }
      postEvent({ type: 'response', id: req.id, ok: true, payload: cachedEngineInfo });
      return;
    }

    if (req.type === 'refreshEngine') {
      if (typeof req.memoryLimitMb === 'number') {
        configuredMemoryLimitMb = clampMemoryLimitMb(req.memoryLimitMb);
      }
      await ensureInitialized();
      applySafeResourceLimits(configuredMemoryLimitMb);
      cachedEngineInfo = buildEngineInfo();
      postEvent({ type: 'response', id: req.id, ok: true, payload: cachedEngineInfo });
      return;
    }

    await ensureInitialized();

    if (req.type === 'inspect') {
      if (typeof req.memoryLimitMb === 'number') {
        applySafeResourceLimits(req.memoryLimitMb);
      }
      const inspection = req.file
        ? await inspectFileStreaming(req.file, req.id)
        : inspectImageBytes(new Uint8Array(req.bytes ?? new ArrayBuffer(0)), req.filename);
      postEvent({ type: 'response', id: req.id, ok: true, payload: inspection });
      return;
    }

    if (req.type === 'preview') {
      if (typeof req.memoryLimitMb === 'number') {
        applySafeResourceLimits(req.memoryLimitMb);
      }
      let previewInput: Uint8Array | null = req.file
        ? await readFileStreaming(req.file, req.id)
        : new Uint8Array(req.bytes ?? new ArrayBuffer(0));
      const previewBytes = renderPreviewBytes(
        previewInput,
        req.filename,
        req.maxEdge ?? 1024
      );
      previewInput = null;
      postEvent(
        { type: 'response', id: req.id, ok: true, payload: { bytes: previewBytes } },
        [previewBytes]
      );
      return;
    }

    if (req.type === 'convert') {
      if (typeof req.options.memoryLimitMb === 'number') {
        applySafeResourceLimits(req.options.memoryLimitMb);
      }
      const result = req.file
        ? await convertFileStreaming(req.file, req.filename, req.options, req.inspection, req.id)
        : convertImageBytes(
            new Uint8Array(req.bytes ?? new ArrayBuffer(0)),
            req.filename,
            req.options,
            req.inspection,
            req.id
          );
      const transfers: Transferable[] = [];
      if (result.bytes.byteLength > 0) {
        transfers.push(result.bytes);
      }
      if (result.previewBytes) {
        transfers.push(result.previewBytes);
      }
      postEvent(
        { type: 'response', id: req.id, ok: true, payload: result },
        transfers
      );
      return;
    }
  } catch (err) {
    const message = formatReadableError(err, 'ImageMagick WebAssembly worker');
    postEvent({ type: 'response', id: req.id, ok: false, error: message });
  }
};

import type {
  BatchSizeEstimate,
  ConversionPreset,
  ConversionSettings,
  ImageInspection,
  OutputSizeEstimate,
  QueueItem,
  ResizeMode,
} from '../types/image';
import {
  assessResizeEffect,
  DEFAULT_DPI,
  MAX_DPI,
  MIN_DPI,
  type ResizeFitMode,
} from './resizePresets';

export const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB (1024 MB)
export const MAX_WASM_DIMENSION = 32000;
export const MIN_MEMORY_LIMIT_MB = 256;
export const DEFAULT_MEMORY_LIMIT_MB = 1024;
export const MAX_MEMORY_LIMIT_MB = 4096;
export const MEMORY_LIMIT_STEP_MB = 128;
export const HEADER_PING_THRESHOLD_BYTES = 4 * 1024 * 1024; // 4 MB header-slice ping fast path
export const LARGE_FILE_STREAM_THRESHOLD_BYTES = 96 * 1024 * 1024; // 96 MB sequential streaming mode

export function getRecommendedMemoryLimitMb(): number {
  if (typeof navigator === 'undefined') return DEFAULT_MEMORY_LIMIT_MB;
  const deviceMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof deviceMem === 'number' && Number.isFinite(deviceMem)) {
    if (deviceMem <= 2) return 512;
    if (deviceMem <= 4) return 768;
    if (deviceMem >= 8) return 1536;
  }
  return DEFAULT_MEMORY_LIMIT_MB;
}

export function clampMemoryLimitMb(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MEMORY_LIMIT_MB;
  const rounded = Math.round(value / MEMORY_LIMIT_STEP_MB) * MEMORY_LIMIT_STEP_MB;
  return Math.max(MIN_MEMORY_LIMIT_MB, Math.min(MAX_MEMORY_LIMIT_MB, rounded));
}

export interface MemoryEstimate {
  estimatedBytes: number;
  budgetBytes: number;
  ratio: number;
  isNearLimit: boolean;
  exceedsLimit: boolean;
}

/**
 * Estimates peak ImageMagick WASM working memory for a single image conversion:
 * raw input buffer + decoded pixel cache + working copy/encode buffer.
 */
export function estimateImageMemoryBytes(
  fileSizeBytes: number,
  inspection?: ImageInspection | null
): number {
  const safeSize = Math.max(0, Number.isFinite(fileSizeBytes) ? fileSizeBytes : 0);
  if (inspection && inspection.width > 0 && inspection.height > 0) {
    const frames = Math.max(1, Math.min(inspection.frameCount || 1, 16));
    const channels = inspection.hasAlpha ? 4 : 4; // ImageMagick Q8 RGBA pixel cache
    const pixelBytes = inspection.width * inspection.height * channels * frames;
    // Account for input bytes + decoded cache + working transform/encoder copy
    return Math.round(safeSize + pixelBytes * 2.5 + 32 * 1024 * 1024);
  }
  // Conservative fallback when dimensions aren't known yet
  return Math.round(safeSize * 3 + 32 * 1024 * 1024);
}

export function assessMemoryUsage(
  estimatedBytes: number,
  memoryLimitMb: number
): MemoryEstimate {
  const budgetBytes = clampMemoryLimitMb(memoryLimitMb) * 1024 * 1024;
  const ratio = budgetBytes > 0 ? estimatedBytes / budgetBytes : 1;
  return {
    estimatedBytes,
    budgetBytes,
    ratio,
    isNearLimit: ratio >= 0.7 && ratio <= 1,
    exceedsLimit: ratio > 1,
  };
}

export function isLargeFileStreamingCandidate(
  fileSizeBytes: number,
  inspection?: ImageInspection | null
): boolean {
  if (fileSizeBytes >= LARGE_FILE_STREAM_THRESHOLD_BYTES) {
    return true;
  }
  if (inspection && inspection.width > 0 && inspection.height > 0) {
    const frames = Math.max(1, Math.min(inspection.frameCount || 1, 16));
    const decodedBytes = inspection.width * inspection.height * 4 * frames;
    if (decodedBytes >= 256 * 1024 * 1024) {
      return true;
    }
  }
  return false;
}

const SOURCE_BASELINE_BPP: Record<string, number> = {
  avif: 0.9,
  jxl: 1.1,
  webp: 1.5,
  jpg: 1.9,
  jp2: 1.6,
  heic: 1.0,
  heif: 1.0,
  gif: 2.8,
  png: 5.5,
  qoi: 7.5,
  ico: 4.5,
  tiff: 16,
  bmp: 24,
  tga: 24,
  ppm: 24,
  psd: 18,
  hdr: 32,
};

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function formatEstimatedDelta(deltaPercent: number): string {
  if (!Number.isFinite(deltaPercent)) return '~0%';
  const rounded = Math.round(deltaPercent);
  if (rounded === 0) return '~0%';
  return rounded < 0 ? `~${rounded}%` : `~+${rounded}%`;
}

/**
 * Estimates output file size and min/max range before running conversion,
 * accounting for target format, quality/lossless/compression level, pixel resize ratio,
 * alpha preservation, metadata stripping, and source compressibility.
 */
export function estimateConvertedFileSize(
  inputSizeBytes: number,
  inspection: ImageInspection | null,
  settings: ConversionSettings,
  targetMaxDimension?: number
): OutputSizeEstimate {
  const safeInput = Math.max(0, Number.isFinite(inputSizeBytes) ? inputSizeBytes : 0);
  if (safeInput === 0) {
    return {
      minBytes: 0,
      expectedBytes: 0,
      maxBytes: 0,
      deltaPercent: 0,
      isPassThrough: false,
      confidence: 'low',
    };
  }

  if (shouldSkipRecompression(inspection, settings)) {
    return {
      minBytes: safeInput,
      expectedBytes: safeInput,
      maxBytes: safeInput,
      deltaPercent: 0,
      isPassThrough: true,
      confidence: 'high',
    };
  }

  const targetFormat = normalizeFormatId(settings.outputFormat);
  const quality = clampNumber(settings.quality, 1, 100);
  const qNorm = quality / 100;
  const compLevel = clampNumber(settings.compressionLevel, 0, 9);

  if (!inspection || inspection.width <= 0 || inspection.height <= 0) {
    const coarseRatioMap: Record<string, number> = {
      avif: settings.lossless ? 1.4 : 0.28 + qNorm * 0.35,
      jxl: settings.lossless ? 1.25 : 0.32 + qNorm * 0.4,
      webp: settings.lossless ? 1.55 : 0.35 + qNorm * 0.45,
      jpg: 0.4 + qNorm * 0.55,
      jp2: 0.42 + qNorm * 0.55,
      png: compLevel === 0 ? 4.5 : 1.6 - compLevel * 0.04,
      qoi: 2.0,
      gif: 0.9,
      ico: 0.35,
      bmp: 4.5,
      tga: 4.5,
      ppm: 4.5,
      tiff: compLevel >= 5 ? 2.4 : 4.5,
      hdr: 4.0,
      pdf: 0.65 + qNorm * 0.6,
    };
    const ratio = coarseRatioMap[targetFormat] ?? 0.8;
    const expectedBytes = Math.max(512, Math.round(safeInput * ratio));
    const deltaPercent = ((expectedBytes - safeInput) / safeInput) * 100;
    return {
      minBytes: Math.max(512, Math.round(expectedBytes * 0.55)),
      expectedBytes,
      maxBytes: Math.max(512, Math.round(expectedBytes * 1.65)),
      deltaPercent,
      isPassThrough: false,
      confidence: 'low',
    };
  }

  const sourceFormat = normalizeFormatId(inspection.format);
  const srcPixels = Math.max(1, inspection.width * inspection.height);
  const dims =
    settings.resizeMode !== 'none' || targetMaxDimension
      ? calculateAspectDimensions(
          inspection.width,
          inspection.height,
          settings.resizeMode,
          settings.width,
          settings.height,
          {
            lockAspectRatio: settings.lockAspectRatio,
            noUpscale: settings.noUpscale,
            maxDimension: targetMaxDimension,
            fitMode: settings.resizeFitMode,
          }
        )
      : { width: inspection.width, height: inspection.height };

  const outPixels = Math.max(1, dims.width * dims.height);
  const frames =
    targetFormat === 'gif' && sourceFormat === 'gif'
      ? Math.max(1, Math.min(inspection.frameCount || 1, 64))
      : 1;
  const frameWeight = frames > 1 ? 1 + (frames - 1) * 0.42 : 1;

  const hasOutAlpha =
    inspection.hasAlpha &&
    settings.preserveTransparency &&
    !['jpg', 'bmp', 'ppm', 'hdr'].includes(targetFormat);

  const srcFramesWeight =
    inspection.frameCount > 1 ? 1 + (Math.min(inspection.frameCount, 64) - 1) * 0.42 : 1;
  const srcBpp = (safeInput * 8) / (srcPixels * srcFramesWeight);
  const baselineBpp = SOURCE_BASELINE_BPP[sourceFormat] ?? 2.2;
  const rawComplexity = clampNumber(srcBpp / baselineBpp, 0.45, 1.8);
  const complexityFactor = 0.6 + 0.4 * rawComplexity;

  let bpp = 1.4;
  let spread = 0.28;
  let deterministic = false;

  if (targetFormat === 'avif') {
    bpp = settings.lossless
      ? 3.4 * complexityFactor * (hasOutAlpha ? 1.2 : 1)
      : (0.1 + Math.pow(qNorm, 2.05) * 0.92) * complexityFactor * (hasOutAlpha ? 1.15 : 1);
    spread = 0.3;
  } else if (targetFormat === 'jxl') {
    bpp = settings.lossless
      ? 3.0 * complexityFactor * (hasOutAlpha ? 1.2 : 1)
      : (0.13 + Math.pow(qNorm, 2.0) * 1.05) * complexityFactor * (hasOutAlpha ? 1.15 : 1);
    spread = 0.28;
  } else if (targetFormat === 'webp') {
    bpp = settings.lossless
      ? 4.2 * complexityFactor * (hasOutAlpha ? 1.22 : 1)
      : (0.15 + Math.pow(qNorm, 2.0) * 1.25) * complexityFactor * (hasOutAlpha ? 1.18 : 1);
    spread = 0.26;
  } else if (targetFormat === 'jpg') {
    bpp = (0.2 + Math.pow(qNorm, 1.85) * 1.75) * complexityFactor;
    spread = 0.24;
  } else if (targetFormat === 'jp2') {
    bpp = (0.22 + Math.pow(qNorm, 1.8) * 1.65) * complexityFactor;
    spread = 0.28;
  } else if (targetFormat === 'png') {
    if (compLevel === 0) {
      bpp = hasOutAlpha ? 32 : 24;
      spread = 0.06;
      deterministic = true;
    } else {
      bpp = (hasOutAlpha ? 9.2 : 7.0) * (1.16 - compLevel * 0.032) * complexityFactor;
      spread = 0.25;
    }
  } else if (targetFormat === 'qoi') {
    bpp = (hasOutAlpha ? 10.2 : 8.0) * complexityFactor;
    spread = 0.22;
  } else if (targetFormat === 'gif') {
    bpp = 2.9 * (0.75 + 0.25 * complexityFactor);
    spread = 0.32;
  } else if (targetFormat === 'ico') {
    bpp = (hasOutAlpha ? 5.0 : 4.0) * complexityFactor;
    spread = 0.26;
  } else if (targetFormat === 'bmp' || targetFormat === 'tga' || targetFormat === 'ppm') {
    bpp = hasOutAlpha && targetFormat === 'tga' ? 32 : 24;
    spread = 0.05;
    deterministic = true;
  } else if (targetFormat === 'tiff') {
    if (compLevel >= 5) {
      bpp = (hasOutAlpha ? 15.5 : 11.8) * (0.78 + 0.22 * complexityFactor);
      spread = 0.22;
    } else {
      bpp = hasOutAlpha ? 32 : 24;
      spread = 0.05;
      deterministic = true;
    }
  } else if (targetFormat === 'hdr') {
    bpp = 32;
    spread = 0.12;
  } else if (targetFormat === 'pdf') {
    bpp = (0.3 + Math.pow(qNorm, 1.8) * 1.9) * complexityFactor;
    spread = 0.28;
  }

  const pixelPayloadBytes = (outPixels * frameWeight * bpp) / 8;
  const headerBytes =
    targetFormat === 'ico'
      ? 1024
      : targetFormat === 'pdf'
        ? 4096
        : settings.stripMetadata
          ? settings.preserveColorProfile
            ? 2048
            : 512
          : 16 * 1024;

  const expectedBytes = Math.max(512, Math.round(pixelPayloadBytes + headerBytes));
  const minBytes = Math.max(512, Math.round(expectedBytes * (1 - spread)));
  const maxBytes = Math.max(minBytes, Math.round(expectedBytes * (1 + spread)));
  const deltaPercent = ((expectedBytes - safeInput) / safeInput) * 100;

  return {
    minBytes,
    expectedBytes,
    maxBytes,
    deltaPercent,
    isPassThrough: false,
    confidence: deterministic ? 'high' : 'medium',
  };
}

export function estimateBatchOutputSize(
  items: QueueItem[],
  settings: ConversionSettings,
  targetMaxDimension?: number
): BatchSizeEstimate {
  let totalInputBytes = 0;
  let totalMinBytes = 0;
  let totalExpectedBytes = 0;
  let totalMaxBytes = 0;
  let itemCount = 0;
  let passThroughCount = 0;

  for (const item of items) {
    if (item.status === 'inspecting') continue;
    const est = estimateConvertedFileSize(
      item.originalSize,
      item.inspection,
      settings,
      targetMaxDimension
    );
    totalInputBytes += item.originalSize;
    totalMinBytes += est.minBytes;
    totalExpectedBytes += est.expectedBytes;
    totalMaxBytes += est.maxBytes;
    itemCount += 1;
    if (est.isPassThrough) passThroughCount += 1;
  }

  const deltaPercent =
    totalInputBytes > 0 ? ((totalExpectedBytes - totalInputBytes) / totalInputBytes) * 100 : 0;

  return {
    totalInputBytes,
    totalMinBytes,
    totalExpectedBytes,
    totalMaxBytes,
    deltaPercent,
    itemCount,
    allPassThrough: itemCount > 0 && passThroughCount === itemCount,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  if (exponent === 0) return `${Math.round(value)} B`;
  const formatted = value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2);
  return `${formatted.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')} ${units[exponent]}`;
}

export interface SavingsInfo {
  deltaBytes: number;
  percentChange: number; // negative means smaller (saved), positive means larger
  isSmaller: boolean;
  isSame: boolean;
  label: string;
}

export function calculateSavings(originalBytes: number, convertedBytes: number): SavingsInfo {
  if (originalBytes <= 0 || !Number.isFinite(convertedBytes)) {
    return { deltaBytes: 0, percentChange: 0, isSmaller: false, isSame: true, label: '0%' };
  }
  const deltaBytes = convertedBytes - originalBytes;
  const percentChange = ((convertedBytes - originalBytes) / originalBytes) * 100;
  const rounded = Math.round(percentChange);

  if (deltaBytes === 0 || rounded === 0) {
    return { deltaBytes, percentChange: 0, isSmaller: false, isSame: true, label: '0%' };
  }
  if (deltaBytes < 0) {
    return {
      deltaBytes,
      percentChange,
      isSmaller: true,
      isSame: false,
      label: `${rounded}%`,
    };
  }
  return {
    deltaBytes,
    percentChange,
    isSmaller: false,
    isSame: false,
    label: `+${rounded}%`,
  };
}

export function extractFileStem(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const trimmed = base.trim();
  if (!trimmed) return 'image';
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0) return trimmed;
  return trimmed.slice(0, lastDot);
}

export function sanitizeFilenameSegment(raw: string): string {
  const cleaned = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/\.+$/, '');
  if (!cleaned) return 'image';
  return cleaned.slice(0, 120);
}

export function buildOutputFilename(
  stem: string,
  targetExtension: string,
  suffix = '',
  prefix = ''
): string {
  const cleanExt = targetExtension.replace(/^\.+/, '').toLowerCase() || 'png';
  const cleanStem = sanitizeFilenameSegment(stem);
  const cleanPrefix = prefix ? sanitizeFilenameSegment(prefix) : '';
  const cleanSuffix = suffix ? sanitizeFilenameSegment(suffix) : '';
  // Avoid repeating prefix or suffix if already present
  let finalStem = cleanStem;
  if (cleanPrefix && !finalStem.startsWith(cleanPrefix)) {
    finalStem = `${cleanPrefix}${finalStem}`;
  }
  if (cleanSuffix && !finalStem.endsWith(cleanSuffix)) {
    finalStem = `${finalStem}${cleanSuffix}`;
  }
  return `${finalStem}.${cleanExt}`;
}

export function sanitizeZipFilename(raw: string): string {
  const fallback = `rasterforge-converted-${new Date().toISOString().slice(0, 10)}.zip`;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const withoutExt = trimmed.replace(/\.zip$/i, '');
  const safeStem = sanitizeFilenameSegment(withoutExt);
  if (!safeStem || safeStem === 'image') {
    return withoutExt.trim().toLowerCase() === 'image' ? 'image.zip' : fallback;
  }
  return `${safeStem}.zip`;
}

export function sanitizeRelativeDir(raw: string): string {
  if (!raw) return '';
  const segments = raw
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
    .map((seg) =>
      seg
        // eslint-disable-next-line no-control-regex
        .replace(/[\x00-\x1f\x7f]/g, '')
        .replace(/[<>:"|?*]+/g, '_')
        .trim()
        .slice(0, 80)
    )
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
  return segments.join('/');
}

export function buildZipEntryPath(relativeDir: string, filename: string): string {
  const cleanDir = sanitizeRelativeDir(relativeDir);
  const cleanFile = filename.split(/[/\\]/).pop() ?? filename;
  return cleanDir ? `${cleanDir}/${cleanFile}` : cleanFile;
}

function splitPathStemExt(fullPath: string): { dir: string; stem: string; ext: string } {
  const lastSlash = fullPath.lastIndexOf('/');
  const dir = lastSlash >= 0 ? fullPath.slice(0, lastSlash + 1) : '';
  const base = lastSlash >= 0 ? fullPath.slice(lastSlash + 1) : fullPath;
  const lastDot = base.lastIndexOf('.');
  if (lastDot > 0) {
    return { dir, stem: base.slice(0, lastDot), ext: base.slice(lastDot) };
  }
  return { dir, stem: base, ext: '' };
}

export function deduplicateFilenames(filenames: string[]): string[] {
  const seen = new Map<string, number>();
  return filenames.map((name) => {
    const key = name.toLowerCase();
    const count = seen.get(key) ?? 0;
    if (count === 0) {
      seen.set(key, 1);
      return name;
    }
    const { dir, stem, ext } = splitPathStemExt(name);
    let nextCount = count + 1;
    let candidate = `${dir}${stem} (${nextCount})${ext}`;
    while (seen.has(candidate.toLowerCase())) {
      nextCount += 1;
      candidate = `${dir}${stem} (${nextCount})${ext}`;
    }
    seen.set(key, nextCount);
    seen.set(candidate.toLowerCase(), 1);
    return candidate;
  });
}

export interface Dimensions {
  width: number;
  height: number;
}

export function calculateAspectDimensions(
  sourceWidth: number,
  sourceHeight: number,
  mode: ResizeMode,
  targetWidth: number | null,
  targetHeight: number | null,
  options: {
    lockAspectRatio?: boolean;
    noUpscale?: boolean;
    maxDimension?: number;
    fitMode?: ResizeFitMode;
  } = {}
): Dimensions {
  const safeSrcW = Math.max(1, Math.round(sourceWidth));
  const safeSrcH = Math.max(1, Math.round(sourceHeight));
  const { lockAspectRatio = true, noUpscale = true, maxDimension, fitMode = 'fit' } = options;

  let outW = safeSrcW;
  let outH = safeSrcH;

  if (mode === 'width' && targetWidth && targetWidth > 0) {
    const w = Math.round(targetWidth);
    outW = noUpscale ? Math.min(w, safeSrcW) : w;
    outH = Math.max(1, Math.round((outW / safeSrcW) * safeSrcH));
  } else if (mode === 'height' && targetHeight && targetHeight > 0) {
    const h = Math.round(targetHeight);
    outH = noUpscale ? Math.min(h, safeSrcH) : h;
    outW = Math.max(1, Math.round((outH / safeSrcH) * safeSrcW));
  } else if (mode === 'contain' && (targetWidth || targetHeight)) {
    const maxW = targetWidth && targetWidth > 0 ? Math.round(targetWidth) : safeSrcW * 100;
    const maxH = targetHeight && targetHeight > 0 ? Math.round(targetHeight) : safeSrcH * 100;
    if (targetWidth && targetHeight && fitMode !== 'fit') {
      const effect = assessResizeEffect(safeSrcW, safeSrcH, maxW, maxH, fitMode, noUpscale, maxDimension);
      return { width: effect.outputWidth, height: effect.outputHeight };
    }
    let scale = Math.min(maxW / safeSrcW, maxH / safeSrcH);
    if (noUpscale) scale = Math.min(scale, 1);
    outW = Math.max(1, Math.round(safeSrcW * scale));
    outH = Math.max(1, Math.round(safeSrcH * scale));
  } else if (mode === 'exact' && (targetWidth || targetHeight)) {
    if (targetWidth && targetHeight) {
      const effectiveFit: ResizeFitMode = lockAspectRatio
        ? fitMode === 'stretch'
          ? 'fit'
          : fitMode
        : 'stretch';
      const effect = assessResizeEffect(
        safeSrcW,
        safeSrcH,
        targetWidth,
        targetHeight,
        effectiveFit,
        noUpscale,
        maxDimension
      );
      return { width: effect.outputWidth, height: effect.outputHeight };
    } else {
      const w = targetWidth && targetWidth > 0 ? Math.round(targetWidth) : safeSrcW;
      const h = targetHeight && targetHeight > 0 ? Math.round(targetHeight) : safeSrcH;
      outW = noUpscale ? Math.min(w, safeSrcW) : w;
      outH = noUpscale ? Math.min(h, safeSrcH) : h;
    }
  }

  if (maxDimension && maxDimension > 0 && (outW > maxDimension || outH > maxDimension)) {
    const clampScale = Math.min(maxDimension / outW, maxDimension / outH);
    outW = Math.max(1, Math.round(outW * clampScale));
    outH = Math.max(1, Math.round(outH * clampScale));
  }

  return { width: outW, height: outH };
}

export function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function validateConversionSettings(
  settings: ConversionSettings,
  maxDimension = MAX_WASM_DIMENSION
): string[] {
  const errors: string[] = [];

  if (!settings.outputFormat || !/^[a-z0-9]{2,8}$/i.test(settings.outputFormat)) {
    errors.push('Select a valid output format.');
  }

  if (!Number.isFinite(settings.quality) || settings.quality < 1 || settings.quality > 100) {
    errors.push('Quality must be between 1 and 100.');
  }

  if (
    !Number.isFinite(settings.compressionLevel) ||
    settings.compressionLevel < 0 ||
    settings.compressionLevel > 9
  ) {
    errors.push('Compression level must be between 0 and 9.');
  }

  if (settings.resizeMode === 'width') {
    if (!settings.width || settings.width < 1 || settings.width > maxDimension) {
      errors.push(`Enter a width between 1 and ${maxDimension} px.`);
    }
  } else if (settings.resizeMode === 'height') {
    if (!settings.height || settings.height < 1 || settings.height > maxDimension) {
      errors.push(`Enter a height between 1 and ${maxDimension} px.`);
    }
  } else if (settings.resizeMode === 'contain' || settings.resizeMode === 'exact') {
    const hasW = settings.width !== null && settings.width > 0;
    const hasH = settings.height !== null && settings.height > 0;
    if (!hasW && !hasH) {
      errors.push('Enter a target width or height.');
    }
    if (settings.width !== null && (settings.width < 1 || settings.width > maxDimension)) {
      errors.push(`Width must be between 1 and ${maxDimension} px.`);
    }
    if (settings.height !== null && (settings.height < 1 || settings.height > maxDimension)) {
      errors.push(`Height must be between 1 and ${maxDimension} px.`);
    }
  }

  if (!settings.preserveTransparency && !isValidHexColor(settings.backgroundColor)) {
    errors.push('Background color must be a 6-digit hex code (for example #FFFFFF).');
  }

  if (
    !Number.isFinite(settings.parallelWorkers) ||
    settings.parallelWorkers < 1 ||
    settings.parallelWorkers > 4
  ) {
    errors.push('Parallel workers must be between 1 and 4.');
  }

  if (
    !Number.isFinite(settings.memoryLimitMb) ||
    settings.memoryLimitMb < MIN_MEMORY_LIMIT_MB ||
    settings.memoryLimitMb > MAX_MEMORY_LIMIT_MB
  ) {
    errors.push(
      `Memory limit must be between ${MIN_MEMORY_LIMIT_MB} MB and ${MAX_MEMORY_LIMIT_MB} MB.`
    );
  }

  if (
    !Number.isFinite(settings.resizeDpi) ||
    settings.resizeDpi < MIN_DPI ||
    settings.resizeDpi > MAX_DPI
  ) {
    errors.push(`DPI must be between ${MIN_DPI} and ${MAX_DPI}.`);
  }

  return errors;
}

export function getRecommendedWorkers(): number {
  if (typeof navigator === 'undefined') return 1;
  const cores = navigator.hardwareConcurrency;
  if (!Number.isFinite(cores) || cores < 4) return 1;
  return 2;
}

export function normalizeFormatId(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'jpeg') return 'jpg';
  if (lower === 'tif') return 'tiff';
  if (lower === 'icon') return 'ico';
  return lower;
}

export function shouldSkipRecompression(
  inspection: ImageInspection | null,
  settings: ConversionSettings
): boolean {
  if (!settings.skipUnchanged || !inspection) return false;
  const sourceFormat = normalizeFormatId(inspection.format);
  const targetFormat = normalizeFormatId(settings.outputFormat);
  if (sourceFormat !== targetFormat) return false;
  if (settings.resizeMode !== 'none') return false;
  if (settings.stripMetadata) return false;
  if (!settings.preserveTransparency && inspection.hasAlpha) return false;
  if (settings.lossless && (targetFormat === 'webp' || targetFormat === 'avif')) return false;
  return true;
}

export function isBrowserPreviewableFormat(formatId: string): boolean {
  const norm = normalizeFormatId(formatId);
  return ['png', 'jpg', 'webp', 'avif', 'gif', 'bmp', 'ico'].includes(norm);
}

export const DEFAULT_CONVERSION_SETTINGS: ConversionSettings = {
  outputFormat: 'webp',
  quality: 82,
  lossless: false,
  compressionLevel: 6,
  resizeMode: 'none',
  resizeCategory: 'custom',
  resizePresetId: null,
  resizeOrientation: 'portrait',
  resizeDpi: DEFAULT_DPI,
  resizeFitMode: 'fit',
  width: 1920,
  height: 1080,
  lockAspectRatio: true,
  noUpscale: true,
  preserveTransparency: true,
  backgroundColor: '#FFFFFF',
  stripMetadata: true,
  preserveColorProfile: true,
  skipUnchanged: false,
  parallelWorkers: 2,
  memoryLimitMb: DEFAULT_MEMORY_LIMIT_MB,
  filenamePrefix: '',
  filenameSuffix: '',
  zipFilename: '',
};

export function areSettingsEqual(a: ConversionSettings, b: ConversionSettings): boolean {
  return (
    a.outputFormat === b.outputFormat &&
    a.quality === b.quality &&
    a.lossless === b.lossless &&
    a.compressionLevel === b.compressionLevel &&
    a.resizeMode === b.resizeMode &&
    a.resizeCategory === b.resizeCategory &&
    a.resizePresetId === b.resizePresetId &&
    a.resizeOrientation === b.resizeOrientation &&
    a.resizeDpi === b.resizeDpi &&
    a.resizeFitMode === b.resizeFitMode &&
    a.width === b.width &&
    a.height === b.height &&
    a.lockAspectRatio === b.lockAspectRatio &&
    a.noUpscale === b.noUpscale &&
    a.preserveTransparency === b.preserveTransparency &&
    a.backgroundColor.toUpperCase() === b.backgroundColor.toUpperCase() &&
    a.stripMetadata === b.stripMetadata &&
    a.preserveColorProfile === b.preserveColorProfile &&
    a.skipUnchanged === b.skipUnchanged &&
    a.parallelWorkers === b.parallelWorkers &&
    a.memoryLimitMb === b.memoryLimitMb &&
    a.filenamePrefix === b.filenamePrefix &&
    a.filenameSuffix === b.filenameSuffix &&
    a.zipFilename === b.zipFilename
  );
}

export const BUILT_IN_PRESETS: ConversionPreset[] = [
  {
    id: 'builtin-web-webp',
    name: 'Web WebP',
    builtIn: true,
    createdAt: 0,
    settings: {
      ...DEFAULT_CONVERSION_SETTINGS,
      outputFormat: 'webp',
      quality: 82,
      lossless: false,
      resizeMode: 'width',
      width: 1920,
      noUpscale: true,
      preserveTransparency: true,
      stripMetadata: true,
    },
  },
  {
    id: 'builtin-avif-compact',
    name: 'AVIF small',
    builtIn: true,
    createdAt: 0,
    settings: {
      ...DEFAULT_CONVERSION_SETTINGS,
      outputFormat: 'avif',
      quality: 62,
      lossless: false,
      resizeMode: 'none',
      preserveTransparency: true,
      stripMetadata: true,
    },
  },
  {
    id: 'builtin-png-lossless',
    name: 'PNG archive',
    builtIn: true,
    createdAt: 0,
    settings: {
      ...DEFAULT_CONVERSION_SETTINGS,
      outputFormat: 'png',
      compressionLevel: 6,
      resizeMode: 'none',
      preserveTransparency: true,
      stripMetadata: false,
    },
  },
  {
    id: 'builtin-jpg-share',
    name: 'JPEG share',
    builtIn: true,
    createdAt: 0,
    settings: {
      ...DEFAULT_CONVERSION_SETTINGS,
      outputFormat: 'jpg',
      quality: 85,
      resizeMode: 'width',
      width: 1600,
      noUpscale: true,
      preserveTransparency: false,
      backgroundColor: '#FFFFFF',
      stripMetadata: true,
    },
  },
  {
    id: 'builtin-ico-256',
    name: 'Icon 256',
    builtIn: true,
    createdAt: 0,
    settings: {
      ...DEFAULT_CONVERSION_SETTINGS,
      outputFormat: 'ico',
      resizeMode: 'contain',
      width: 256,
      height: 256,
      noUpscale: true,
      preserveTransparency: true,
      stripMetadata: true,
    },
  },
];

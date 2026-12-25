import JSZip from 'jszip';
import type {
  ConversionResult,
  ConversionSettings,
  EngineInfo,
  EngineInitProgress,
  ImageInspection,
  QueueItem,
} from '../types/image';
import {
  buildZipEntryPath,
  deduplicateFilenames,
  formatBytes,
  isBrowserPreviewableFormat,
  MAX_UPLOAD_BYTES,
  sanitizeZipFilename,
} from '../lib/imageMath';
import { magickClient } from './magickClient';

async function readFileBytesSafely(file: File): Promise<ArrayBuffer> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File exceeds the ${formatBytes(MAX_UPLOAD_BYTES)} (1024 MB) browser processing limit.`
    );
  }
  try {
    return await file.arrayBuffer();
  } catch {
    throw new Error(
      `Browser could not allocate memory to read "${file.name}" (${formatBytes(file.size)}). Close unused tabs or try a smaller file.`
    );
  }
}

export function subscribeEngineProgress(
  listener: (progress: EngineInitProgress) => void
): () => void {
  return magickClient.subscribeProgress(listener);
}

export async function fetchEngineInfo(
  refresh = false,
  memoryLimitMb?: number
): Promise<EngineInfo> {
  return magickClient.initEngine(refresh, memoryLimitMb);
}

export async function syncEngineMemoryLimit(memoryLimitMb: number): Promise<EngineInfo | null> {
  return magickClient.setMemoryLimit(memoryLimitMb);
}

export async function inspectImageFile(
  file: File,
  memoryLimitMb?: number
): Promise<ImageInspection> {
  const buffer = await readFileBytesSafely(file);
  return magickClient.inspectBytes(buffer, file.name, memoryLimitMb);
}

export async function renderWasmPreview(
  file: File,
  maxEdge = 1024,
  memoryLimitMb?: number
): Promise<string> {
  const buffer = await readFileBytesSafely(file);
  const previewBuffer = await magickClient.renderPreviewBytes(
    buffer,
    file.name,
    maxEdge,
    memoryLimitMb
  );
  const blob = new Blob([previewBuffer], { type: 'image/webp' });
  return URL.createObjectURL(blob);
}

export function releaseExtraWorkers(): void {
  magickClient.releaseExtraWorkers();
}

export async function convertImageFile(
  file: File,
  options: ConversionSettings & { customStem?: string },
  signal?: AbortSignal,
  maxWorkers = 1
): Promise<ConversionResult> {
  const buffer = await readFileBytesSafely(file);
  const payload = await magickClient.convertBytes(buffer, file.name, options, signal, maxWorkers);
  const blob = new Blob([payload.bytes], { type: payload.mimeType });
  const browserPreviewable = isBrowserPreviewableFormat(payload.format);
  let url: string | null = null;
  let previewIsWasm = false;

  if (browserPreviewable) {
    url = URL.createObjectURL(blob);
  } else if (payload.previewBytes && payload.previewBytes.byteLength > 0) {
    url = URL.createObjectURL(new Blob([payload.previewBytes], { type: 'image/webp' }));
    previewIsWasm = true;
  }

  return {
    blob,
    url,
    filename: payload.filename,
    format: payload.format,
    mimeType: payload.mimeType,
    size: payload.size,
    width: payload.width,
    height: payload.height,
    durationMs: payload.durationMs,
    skippedReencode: payload.skippedReencode,
    browserPreviewable,
    previewIsWasm,
    convertedAt: Date.now(),
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Delay revoke slightly so browser finishes reading blob
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function exportBatchZip(
  items: QueueItem[],
  customZipName = '',
  onProgress?: (percent: number) => void,
  targetIds?: Set<string>
): Promise<{ filename: string; count: number; size: number }> {
  const converted = items.filter(
    (item) =>
      item.status === 'done' &&
      item.result !== null &&
      (!targetIds || targetIds.size === 0 || targetIds.has(item.id))
  );
  if (converted.length === 0) {
    throw new Error('No converted images available to export.');
  }

  const zip = new JSZip();
  const rawPaths = converted.map((item) =>
    buildZipEntryPath(item.relativeDir, item.result!.filename)
  );
  const uniquePaths = deduplicateFilenames(rawPaths);

  converted.forEach((item, index) => {
    zip.file(uniquePaths[index], item.result!.blob, { binary: true });
  });

  const zipBlob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'STORE', // Images are already compressed; STORE avoids wasted CPU
    },
    (metadata) => {
      if (onProgress) onProgress(Math.round(metadata.percent));
    }
  );

  const filename = sanitizeZipFilename(customZipName);
  downloadBlob(zipBlob, filename);

  return { filename, count: converted.length, size: zipBlob.size };
}

export function readBrowserImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Preview unavailable'));
    img.src = url;
  });
}

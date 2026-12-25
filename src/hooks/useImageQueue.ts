import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ConversionSettings, ImportedFile, QueueItem } from '../types/image';
import {
  convertImageFile,
  downloadBlob,
  exportBatchZip,
  inspectImageFile,
  releaseExtraWorkers,
  renderWasmPreview,
} from '../services/converterApi';
import { exportToLocalFolder } from '../services/folderExport';
import {
  assessMemoryUsage,
  estimateImageMemoryBytes,
  extractFileStem,
  formatBytes,
  isBrowserPreviewableFormat,
  isLargeFileStreamingCandidate,
  MAX_UPLOAD_BYTES,
  sanitizeFilenameSegment,
  sanitizeRelativeDir,
  validateConversionSettings,
} from '../lib/imageMath';
import sampleAlpineLakeUrl from '../assets/images/sample_alpine_lake_1798126131974.jpg';
import sampleCeramicVesselUrl from '../assets/images/sample_ceramic_vessel_1798126131695.jpg';
import sampleArchitecturalAtriumUrl from '../assets/images/sample_architectural_atrium_1798126131574.jpg';

const MAX_AUTO_PREVIEW_BYTES = 256 * 1024 * 1024;

const SAMPLE_ASSETS = [
  {
    url: sampleAlpineLakeUrl,
    filename: 'alpine-lake.jpg',
    mime: 'image/jpeg',
  },
  {
    url: sampleCeramicVesselUrl,
    filename: 'ceramic-vessel.jpg',
    mime: 'image/jpeg',
  },
  {
    url: sampleArchitecturalAtriumUrl,
    filename: 'museum-atrium.jpg',
    mime: 'image/jpeg',
  },
];

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function revokeItemUrls(item: QueueItem): void {
  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  if (item.result?.url) URL.revokeObjectURL(item.result.url);
}

export function useImageQueue(maxDimension = 32000, memoryLimitMb = 1024) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [isConverting, setIsConverting] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState(0);
  const [isSavingToFolder, setIsSavingToFolder] = useState(false);
  const [folderSaveProgress, setFolderSaveProgress] = useState({ completed: 0, total: 0 });
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ completed: 0, total: 0 });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const abortControllerRef = useRef<AbortController | null>(null);
  const queueEpochRef = useRef(0);
  const itemsRef = useRef<QueueItem[]>([]);
  const selectedIdsRef = useRef<Set<string>>(new Set());
  const lastSelectedIdRef = useRef<string | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  // Revoke any remaining object URLs on unmount to avoid memory leaks
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      for (const item of itemsRef.current) {
        revokeItemUrls(item);
      }
    };
  }, []);

  const inspectQueuedItem = useCallback(
    async (id: string, file: File, epoch: number) => {
      if (queueEpochRef.current !== epoch) return;

      if (file.size > MAX_UPLOAD_BYTES) {
        if (queueEpochRef.current !== epoch) return;
        const message = `File is ${formatBytes(file.size)}, which exceeds the ${formatBytes(MAX_UPLOAD_BYTES)} (1024 MB) limit.`;
        setItems((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'error', error: message } : item
          )
        );
        return;
      }

      try {
        const inspection = await inspectImageFile(file, memoryLimitMb);
        if (queueEpochRef.current !== epoch) return;

        const nativePreview =
          isBrowserPreviewableFormat(inspection.format) ||
          file.type.startsWith('image/png') ||
          file.type.startsWith('image/jpeg') ||
          file.type.startsWith('image/webp') ||
          file.type.startsWith('image/gif');

        let wasmPreviewUrl: string | null = null;
        if (!nativePreview && inspection.format !== 'pdf' && file.size <= MAX_AUTO_PREVIEW_BYTES) {
          try {
            wasmPreviewUrl = await renderWasmPreview(file, 1024, memoryLimitMb);
          } catch {
            wasmPreviewUrl = null;
          }
        }

        if (queueEpochRef.current !== epoch) {
          if (wasmPreviewUrl) URL.revokeObjectURL(wasmPreviewUrl);
          return;
        }

        setItems((prev) =>
          prev.map((item) => {
            if (item.id !== id) return item;
            if (!nativePreview && item.previewUrl) {
              URL.revokeObjectURL(item.previewUrl);
            }
            return {
              ...item,
              inspection,
              previewUrl: nativePreview ? item.previewUrl : wasmPreviewUrl,
              previewIsWasm: !nativePreview && Boolean(wasmPreviewUrl),
              status: 'queued',
              error: null,
            };
          })
        );
      } catch (err) {
        if (queueEpochRef.current !== epoch) return;
        const message =
          err instanceof Error ? err.message : 'Unsupported or corrupted image file.';
        setItems((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'error', error: message } : item
          )
        );
      }
    },
    [memoryLimitMb]
  );

  const addImportedFiles = useCallback(
    async (incoming: ImportedFile[], sourceLabel?: 'clipboard' | 'folder') => {
      if (incoming.length === 0) return;

      const newItems: QueueItem[] = incoming.map(({ file, relativeDir }) => {
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        const maybePreviewable =
          file.type.startsWith('image/png') ||
          file.type.startsWith('image/jpeg') ||
          file.type.startsWith('image/webp') ||
          file.type.startsWith('image/gif') ||
          file.type.startsWith('image/bmp') ||
          file.type.startsWith('image/avif') ||
          file.type.includes('icon') ||
          ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'ico'].includes(ext);

        return {
          id: createId(),
          file,
          originalName: file.name,
          relativeDir: sanitizeRelativeDir(relativeDir),
          customStem: extractFileStem(file.name),
          originalSize: file.size,
          previewUrl:
            maybePreviewable && file.size <= MAX_AUTO_PREVIEW_BYTES
              ? URL.createObjectURL(file)
              : null,
          inspection: null,
          status: 'inspecting',
          error: null,
          result: null,
          jobProgress: null,
          addedAt: Date.now(),
        };
      });

      const epoch = queueEpochRef.current;
      setItems((prev) => [...prev, ...newItems]);

      // Inspect files sequentially inside the single WASM worker to keep heap usage bounded
      for (const next of newItems) {
        if (queueEpochRef.current !== epoch) return;
        await inspectQueuedItem(next.id, next.file, epoch);
      }

      if (queueEpochRef.current !== epoch) return;

      const folderCount = new Set(newItems.map((i) => i.relativeDir).filter(Boolean)).size;
      if (sourceLabel === 'clipboard') {
        toast.success(
          incoming.length === 1
            ? `Pasted "${incoming[0].file.name}" from clipboard`
            : `Pasted ${incoming.length} images from clipboard`
        );
      } else if (folderCount > 0 || sourceLabel === 'folder') {
        toast.success(
          `Added ${incoming.length} image${incoming.length === 1 ? '' : 's'} from ${Math.max(folderCount, 1)} folder${folderCount === 1 ? '' : 's'}`
        );
      } else {
        toast.success(
          incoming.length === 1
            ? `Added "${incoming[0].file.name}" to queue`
            : `Added ${incoming.length} images to queue`
        );
      }
    },
    [inspectQueuedItem]
  );

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList).map((file) => ({ file, relativeDir: '' }));
      await addImportedFiles(incoming);
    },
    [addImportedFiles]
  );

  const loadSampleBatch = useCallback(async () => {
    if (isLoadingSamples) return;
    setIsLoadingSamples(true);
    try {
      const files = await Promise.all(
        SAMPLE_ASSETS.map(async (asset) => {
          const res = await fetch(asset.url);
          if (!res.ok) throw new Error(`Could not load sample image ${asset.filename}`);
          const blob = await res.blob();
          return new File([blob], asset.filename, { type: asset.mime });
        })
      );
      await addFiles(files);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load sample images.');
    } finally {
      setIsLoadingSamples(false);
    }
  }, [addFiles, isLoadingSamples]);

  const toggleSelect = useCallback(
    (id: string, shiftKey = false, visibleOrder: string[] = []) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastSelectedIdRef.current && visibleOrder.length > 0) {
          const start = visibleOrder.indexOf(lastSelectedIdRef.current);
          const end = visibleOrder.indexOf(id);
          if (start >= 0 && end >= 0) {
            const [lo, hi] = start < end ? [start, end] : [end, start];
            const shouldSelect = !prev.has(id);
            for (let i = lo; i <= hi; i += 1) {
              if (shouldSelect) {
                next.add(visibleOrder[i]);
              } else {
                next.delete(visibleOrder[i]);
              }
            }
            lastSelectedIdRef.current = id;
            return next;
          }
        }
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        lastSelectedIdRef.current = id;
        return next;
      });
    },
    []
  );

  const toggleSelectAllVisible = useCallback((visibleIds: string[]) => {
    if (visibleIds.length === 0) return;
    setSelectedIds((prev) => {
      const allSelected = visibleIds.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    lastSelectedIdRef.current = null;
  }, []);

  const removeSelected = useCallback(() => {
    const active = selectedIdsRef.current;
    if (active.size === 0) return;
    setItems((prev) => {
      prev.filter((item) => active.has(item.id) && item.status !== 'converting').forEach(revokeItemUrls);
      return prev.filter((item) => !active.has(item.id) || item.status === 'converting');
    });
    setSelectedIds(new Set());
    lastSelectedIdRef.current = null;
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) revokeItemUrls(target);
      return prev.filter((item) => item.id !== id);
    });
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const clearCompleted = useCallback(() => {
    setItems((prev) => {
      const removed = new Set(prev.filter((item) => item.status === 'done').map((i) => i.id));
      prev.filter((item) => item.status === 'done').forEach(revokeItemUrls);
      if (removed.size > 0) {
        setSelectedIds((sel) => {
          const next = new Set(sel);
          for (const id of removed) next.delete(id);
          return next;
        });
      }
      return prev.filter((item) => item.status !== 'done');
    });
  }, []);

  const clearAll = useCallback(() => {
    queueEpochRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    releaseExtraWorkers();
    setIsConverting(false);
    setItems((prev) => {
      prev.forEach(revokeItemUrls);
      return [];
    });
    setSelectedIds(new Set());
    lastSelectedIdRef.current = null;
    setBatchProgress({ completed: 0, total: 0 });
  }, []);

  const updateCustomStem = useCallback((id: string, value: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, customStem: value } : item))
    );
  }, []);

  const runConversion = useCallback(
    async (settings: ConversionSettings, targetIds?: string[]) => {
      const validationErrors = validateConversionSettings(settings, maxDimension);
      if (validationErrors.length > 0) {
        toast.error(validationErrors[0]);
        return;
      }

      const activeSelection = selectedIdsRef.current;
      const candidates = itemsRef.current.filter((item) => {
        if (item.status === 'inspecting') return false;
        if (targetIds && targetIds.length > 0) {
          return targetIds.includes(item.id);
        }
        if (activeSelection.size > 0) {
          return activeSelection.has(item.id);
        }
        return true;
      });

      if (candidates.length === 0) {
        toast.info('Add or select at least one ready image before converting.');
        return;
      }

      const epoch = queueEpochRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsConverting(true);
      setBatchProgress({ completed: 0, total: candidates.length });

      // Reset targeted items to queued and clear old result URLs
      const candidateIdSet = new Set(candidates.map((c) => c.id));
      setItems((prev) =>
        prev.map((item) => {
          if (!candidateIdSet.has(item.id)) return item;
          if (item.result?.url) URL.revokeObjectURL(item.result.url);
          return {
            ...item,
            status: 'queued',
            error: null,
            result: null,
            jobProgress: null,
          };
        })
      );

      let completed = 0;
      let succeeded = 0;
      let failed = 0;

      const workQueue = [...candidates];

      const worker = async () => {
        while (workQueue.length > 0) {
          if (controller.signal.aborted || queueEpochRef.current !== epoch) break;
          const current = workQueue.shift();
          if (!current) break;

          setItems((prev) =>
            prev.map((item) =>
              item.id === current.id
                ? { ...item, status: 'converting', error: null, jobProgress: null }
                : item
            )
          );

          try {
            const safeStem = sanitizeFilenameSegment(
              current.customStem || extractFileStem(current.originalName)
            );
            const result = await convertImageFile(
              current.file,
              {
                ...settings,
                customStem: safeStem,
              },
              controller.signal,
              poolSize,
              current.inspection,
              (progress) => {
                if (queueEpochRef.current !== epoch || controller.signal.aborted) return;
                setItems((prev) =>
                  prev.map((item) =>
                    item.id === current.id ? { ...item, jobProgress: progress } : item
                  )
                );
              }
            );
            if (queueEpochRef.current !== epoch) {
              if (result.url) URL.revokeObjectURL(result.url);
              break;
            }
            succeeded += 1;
            setItems((prev) =>
              prev.map((item) =>
                item.id === current.id
                  ? { ...item, status: 'done', result, error: null, jobProgress: null }
                  : item
              )
            );
          } catch (err) {
            if (controller.signal.aborted || queueEpochRef.current !== epoch) {
              if (queueEpochRef.current === epoch) {
                setItems((prev) =>
                  prev.map((item) =>
                    item.id === current.id
                      ? { ...item, status: 'queued', jobProgress: null }
                      : item
                  )
                );
              }
              break;
            }
            failed += 1;
            const message = err instanceof Error ? err.message : 'Conversion failed.';
            setItems((prev) =>
              prev.map((item) =>
                item.id === current.id
                  ? { ...item, status: 'error', error: message, jobProgress: null }
                  : item
              )
            );
          } finally {
            if (queueEpochRef.current === epoch) {
              completed += 1;
              setBatchProgress({ completed, total: candidates.length });
            }
          }
        }
      };

      const requestedPoolSize = Math.max(1, Math.min(4, Math.round(settings.parallelWorkers || 1)));
      const hasLargeStreamingFile = candidates.some((item) =>
        isLargeFileStreamingCandidate(item.originalSize, item.inspection)
      );
      const peakSingleBytes = Math.max(
        ...candidates.map((item) => estimateImageMemoryBytes(item.originalSize, item.inspection))
      );
      const singleAssessment = assessMemoryUsage(peakSingleBytes, settings.memoryLimitMb);
      let poolSize = requestedPoolSize;
      if (hasLargeStreamingFile && poolSize > 1) {
        poolSize = 1;
        releaseExtraWorkers();
        toast.info(
          'Large file detected — streaming 1 image at a time to keep memory usage low.'
        );
      } else if (poolSize > 1 && peakSingleBytes * poolSize > settings.memoryLimitMb * 1024 * 1024) {
        poolSize = Math.max(1, Math.floor((settings.memoryLimitMb * 1024 * 1024) / Math.max(peakSingleBytes, 1)));
        releaseExtraWorkers();
        toast.warning(
          `Running ${poolSize} worker${poolSize === 1 ? '' : 's'} at a time to stay within your ${settings.memoryLimitMb} MB memory budget.`
        );
      } else if (singleAssessment.exceedsLimit) {
        toast.warning(
          `Largest image is estimated around ${formatBytes(peakSingleBytes)}, above your ${settings.memoryLimitMb} MB memory limit.`
        );
      }

      const workerCount = Math.min(poolSize, candidates.length);
      try {
        await Promise.all(Array.from({ length: workerCount }, () => worker()));
      } finally {
        releaseExtraWorkers();
      }

      if (queueEpochRef.current !== epoch) {
        return;
      }

      setIsConverting(false);
      abortControllerRef.current = null;

      if (controller.signal.aborted) {
        toast.info('Conversion cancelled.');
      } else if (failed === 0 && succeeded > 0) {
        toast.success(
          succeeded === 1
            ? `Converted to ${settings.outputFormat.toUpperCase()}`
            : `Converted ${succeeded} images to ${settings.outputFormat.toUpperCase()}`
        );
      } else if (succeeded > 0 && failed > 0) {
        toast.warning(`Converted ${succeeded} images; ${failed} failed.`);
      } else if (failed > 0) {
        toast.error(`Failed to convert ${failed} image${failed === 1 ? '' : 's'}.`);
      }
    },
    [maxDimension]
  );

  const cancelConversion = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const downloadSingle = useCallback((item: QueueItem) => {
    if (!item.result) return;
    downloadBlob(item.result.blob, item.result.filename);
    toast.success(`Downloaded ${item.result.filename}`);
  }, []);

  const downloadAllZip = useCallback(
    async (customZipName = '') => {
      if (isZipping) return;
      setIsZipping(true);
      setZipProgress(0);
      try {
        const targetIds = selectedIdsRef.current.size > 0 ? selectedIdsRef.current : undefined;
        const result = await exportBatchZip(
          itemsRef.current,
          customZipName,
          setZipProgress,
          targetIds
        );
        toast.success(`Downloaded ${result.count} files as ${result.filename}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not build ZIP archive.');
      } finally {
        setIsZipping(false);
        setZipProgress(0);
      }
    },
    [isZipping]
  );

  const saveAllToFolder = useCallback(async () => {
    if (isSavingToFolder) return;
    setIsSavingToFolder(true);
    setFolderSaveProgress({ completed: 0, total: 0 });
    try {
      const targetIds = selectedIdsRef.current.size > 0 ? selectedIdsRef.current : undefined;
      const outcome = await exportToLocalFolder(
        itemsRef.current,
        (completed, total) => {
          setFolderSaveProgress({ completed, total });
        },
        targetIds
      );
      if (outcome.cancelled) {
        toast.info('Folder export cancelled.');
      } else {
        toast.success(
          `Saved ${outcome.count} file${outcome.count === 1 ? '' : 's'} to "${outcome.folderName}"`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save files to folder.');
    } finally {
      setIsSavingToFolder(false);
      setFolderSaveProgress({ completed: 0, total: 0 });
    }
  }, [isSavingToFolder]);

  return {
    items,
    selectedIds,
    isConverting,
    isZipping,
    zipProgress,
    isSavingToFolder,
    folderSaveProgress,
    isLoadingSamples,
    batchProgress,
    addFiles,
    addImportedFiles,
    loadSampleBatch,
    toggleSelect,
    toggleSelectAllVisible,
    clearSelection,
    removeSelected,
    removeItem,
    clearCompleted,
    clearAll,
    updateCustomStem,
    runConversion,
    cancelConversion,
    downloadSingle,
    downloadAllZip,
    saveAllToFolder,
  };
}

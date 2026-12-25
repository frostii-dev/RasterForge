import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';
import { TopBar } from './components/TopBar';
import { DropZone } from './components/DropZone';
import { QueueToolbar } from './components/QueueToolbar';
import { QueueRow } from './components/QueueRow';
import { SettingsPanel } from './components/SettingsPanel';
import { CompareModal } from './components/CompareModal';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { ClearQueueDialog } from './components/ClearQueueDialog';
import { FormatsView } from './components/FormatsView';
import { EngineView } from './components/EngineView';
import { OfflineBanner } from './components/OfflineBanner';
import { Sheet, SheetContent } from './components/ui/sheet';
import { TooltipProvider } from './components/ui/tooltip';
import { Toaster } from './components/ui/sonner';
import { useTheme } from './hooks/useTheme';
import { useImageQueue } from './hooks/useImageQueue';
import { usePresetsAndSettings } from './hooks/usePresetsAndSettings';
import {
  fetchEngineInfo,
  subscribeEngineProgress,
  syncEngineMemoryLimit,
} from './services/converterApi';
import {
  estimateBatchOutputSize,
  estimateImageMemoryBytes,
  isLargeFileStreamingCandidate,
  MAX_UPLOAD_BYTES,
  MAX_WASM_DIMENSION,
} from './lib/imageMath';
import {
  extractClipboardImages,
  extractDroppedFiles,
  extractFolderInputFiles,
  isExternalFileDrag,
} from './lib/fileIntake';
import type {
  AppView,
  ConversionPreset,
  EngineInfo,
  EngineInitProgress,
  QueueItem,
  QueueStatusFilter,
} from './types/image';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    settings,
    setSettings,
    updateSettings,
    presets,
    activePresetId,
    applyPreset,
    saveCustomPreset,
    deleteCustomPreset,
  } = usePresetsAndSettings();

  const [activeView, setActiveView] = useState<AppView>('queue');
  const [engine, setEngine] = useState<EngineInfo | null>(null);
  const [engineLoading, setEngineLoading] = useState(true);
  const [initProgress, setInitProgress] = useState<EngineInitProgress>({
    phase: 'idle',
    percent: 0,
    loadedBytes: 0,
    totalBytes: 0,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<QueueStatusFilter>('all');
  const [compareItemId, setCompareItemId] = useState<string | null>(null);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const dragDepthRef = useRef(0);
  const internalDragRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Set webkitdirectory attribute imperatively to avoid React DOM typing quirks
  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    return subscribeEngineProgress(setInitProgress);
  }, []);

  const memoryLimitRef = useRef(settings.memoryLimitMb);
  useEffect(() => {
    memoryLimitRef.current = settings.memoryLimitMb;
  }, [settings.memoryLimitMb]);

  const loadEngine = useCallback(async (refresh = false) => {
    setEngineLoading(true);
    try {
      const info = await fetchEngineInfo(refresh, memoryLimitRef.current);
      setEngine(info);
      setSettings((prev) => {
        const writable = info.formats.filter((f) => f.canWrite);
        if (writable.length === 0) return prev;
        if (writable.some((f) => f.id === prev.outputFormat)) return prev;
        return {
          ...prev,
          outputFormat: writable[0].id,
          preserveTransparency: writable[0].supportsAlpha,
        };
      });
      if (refresh) {
        toast.success('Refreshed ImageMagick WebAssembly capabilities.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not initialize ImageMagick WASM.');
      setEngine({
        available: false,
        mode: 'wasm',
        engineName: 'Unavailable',
        workerActive: false,
        version: null,
        majorVersion: null,
        wasmSizeBytes: 0,
        initTimeMs: null,
        delegates: [],
        features: [],
        formats: [],
        readOnlyFormats: [],
        unsupportedFormats: [],
        totalDetectedFormats: 0,
        limits: {
          maxUploadBytes: MAX_UPLOAD_BYTES,
          maxDimension: MAX_WASM_DIMENSION,
          timeoutMs: 120000,
          configuredMemoryMb: memoryLimitRef.current,
        },
        detectedAt: new Date().toISOString(),
        message: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setEngineLoading(false);
    }
  }, [setSettings]);

  useEffect(() => {
    loadEngine(false);
  }, [loadEngine]);

  // Keep active ImageMagick WASM workers synced when the user adjusts the memory budget
  useEffect(() => {
    let active = true;
    syncEngineMemoryLimit(settings.memoryLimitMb).then((updated) => {
      if (active && updated) {
        setEngine(updated);
      }
    }).catch(() => {
      // Worker may not be initialized yet; init passes the configured budget
    });
    return () => {
      active = false;
    };
  }, [settings.memoryLimitMb]);

  const queue = useImageQueue(
    engine?.limits.maxDimension ?? MAX_WASM_DIMENSION,
    settings.memoryLimitMb
  );

  const writableFormats = useMemo(
    () => (engine?.formats ?? []).filter((f) => f.canWrite),
    [engine]
  );

  const targetFormat = useMemo(
    () => writableFormats.find((f) => f.id === settings.outputFormat),
    [writableFormats, settings.outputFormat]
  );

  const counts = useMemo(() => {
    let queued = 0;
    let done = 0;
    let error = 0;
    let totalSavedBytes = 0;
    for (const item of queue.items) {
      if (item.status === 'done' && item.result) {
        done += 1;
        totalSavedBytes += item.originalSize - item.result.size;
      } else if (item.status === 'error') {
        error += 1;
      } else {
        queued += 1;
      }
    }
    return {
      all: queue.items.length,
      queued,
      done,
      error,
      totalSavedBytes,
    };
  }, [queue.items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return queue.items.filter((item) => {
      if (statusFilter === 'queued' && (item.status === 'done' || item.status === 'error')) {
        return false;
      }
      if (statusFilter === 'done' && item.status !== 'done') return false;
      if (statusFilter === 'error' && item.status !== 'error') return false;
      if (!q) return true;
      return (
        item.originalName.toLowerCase().includes(q) ||
        item.customStem.toLowerCase().includes(q) ||
        item.relativeDir.toLowerCase().includes(q) ||
        (item.inspection?.format.toLowerCase().includes(q) ?? false) ||
        (item.result?.filename.toLowerCase().includes(q) ?? false)
      );
    });
  }, [queue.items, searchQuery, statusFilter]);

  const visibleIds = useMemo(() => filteredItems.map((item) => item.id), [filteredItems]);

  const selectionStats = useMemo(() => {
    let selectedCount = 0;
    let selectedReadyCount = 0;
    let selectedDoneCount = 0;
    for (const item of queue.items) {
      if (!queue.selectedIds.has(item.id)) continue;
      selectedCount += 1;
      if (item.status !== 'inspecting') selectedReadyCount += 1;
      if (item.status === 'done' && item.result !== null) selectedDoneCount += 1;
    }
    const visibleSelectedCount = visibleIds.filter((id) => queue.selectedIds.has(id)).length;
    return {
      selectedCount,
      selectedReadyCount,
      selectedDoneCount,
      allVisibleSelected: visibleIds.length > 0 && visibleSelectedCount === visibleIds.length,
      someVisibleSelected: visibleSelectedCount > 0 && visibleSelectedCount < visibleIds.length,
    };
  }, [queue.items, queue.selectedIds, visibleIds]);

  const peakEstimatedMemoryBytes = useMemo(() => {
    const active = queue.selectedIds.size > 0
      ? queue.items.filter((item) => queue.selectedIds.has(item.id) && item.status !== 'inspecting')
      : queue.items.filter((item) => item.status !== 'inspecting');
    if (active.length === 0) return 0;
    return Math.max(
      ...active.map((item) => estimateImageMemoryBytes(item.originalSize, item.inspection))
    );
  }, [queue.items, queue.selectedIds]);

  const hasLargeStreamingFile = useMemo(() => {
    const active = queue.selectedIds.size > 0
      ? queue.items.filter((item) => queue.selectedIds.has(item.id) && item.status !== 'inspecting')
      : queue.items.filter((item) => item.status !== 'inspecting');
    return active.some((item) => isLargeFileStreamingCandidate(item.originalSize, item.inspection));
  }, [queue.items, queue.selectedIds]);

  const batchEstimate = useMemo(() => {
    const ready = queue.items.filter((item) => item.status !== 'inspecting');
    if (ready.length === 0) return null;
    const targets =
      queue.selectedIds.size > 0
        ? ready.filter((item) => queue.selectedIds.has(item.id))
        : ready.some((item) => item.status === 'queued')
          ? ready.filter((item) => item.status === 'queued')
          : ready;
    if (targets.length === 0) return null;
    return estimateBatchOutputSize(targets, settings, targetFormat?.maxDimension);
  }, [queue.items, queue.selectedIds, settings, targetFormat?.maxDimension]);

  const sampleSourceDims = useMemo(() => {
    const active = queue.selectedIds.size > 0
      ? queue.items.find((item) => queue.selectedIds.has(item.id) && item.inspection)
      : queue.items.find((item) => item.inspection);
    if (!active?.inspection) return null;
    return { width: active.inspection.width, height: active.inspection.height };
  }, [queue.items, queue.selectedIds]);

  const compareItem: QueueItem | null = useMemo(() => {
    if (!compareItemId) return null;
    return queue.items.find((item) => item.id === compareItemId) ?? null;
  }, [compareItemId, queue.items]);

  const handleAddFilesClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleAddFolderClick = useCallback(() => {
    folderInputRef.current?.click();
  }, []);

  const handleFileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        queue.addFiles(e.target.files);
        setActiveView('queue');
      }
      e.target.value = '';
    },
    [queue]
  );

  const handleFolderInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        const imported = extractFolderInputFiles(e.target.files);
        if (imported.length === 0) {
          toast.info('No supported image files found in the selected folder.');
        } else {
          queue.addImportedFiles(imported, 'folder');
          setActiveView('queue');
        }
      }
      e.target.value = '';
    },
    [queue]
  );

  // Track drags originating inside the application window and prevent unhandled portal drops
  useEffect(() => {
    const onWindowDragStart = (e: DragEvent) => {
      if (e.target instanceof HTMLImageElement) {
        e.preventDefault();
        internalDragRef.current = false;
        return;
      }
      internalDragRef.current = true;
      try {
        e.dataTransfer?.setData('application/x-rasterforge-internal', '1');
      } catch {
        // Ignore browsers that restrict custom drag data types
      }
    };

    const resetInternalDrag = () => {
      internalDragRef.current = false;
      dragDepthRef.current = 0;
      setIsDragActive(false);
    };

    const onWindowDragOver = (e: DragEvent) => {
      if (!e.defaultPrevented) {
        e.preventDefault();
        if (e.dataTransfer) {
          e.dataTransfer.dropEffect = 'none';
        }
      }
    };

    const onWindowDrop = (e: DragEvent) => {
      internalDragRef.current = false;
      if (!e.defaultPrevented) {
        e.preventDefault();
      }
    };

    window.addEventListener('dragstart', onWindowDragStart, true);
    window.addEventListener('dragend', resetInternalDrag, true);
    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);

    return () => {
      window.removeEventListener('dragstart', onWindowDragStart, true);
      window.removeEventListener('dragend', resetInternalDrag, true);
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
    };
  }, []);

  // Full-window drag-and-drop handlers (with recursive folder traversal)
  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!isExternalFileDrag(e.dataTransfer, { isInternalDrag: internalDragRef.current })) {
      return;
    }
    dragDepthRef.current += 1;
    setIsDragActive(true);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (isExternalFileDrag(e.dataTransfer, { isInternalDrag: internalDragRef.current })) {
      e.dataTransfer.dropEffect = 'copy';
    } else {
      e.dataTransfer.dropEffect = 'none';
    }
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (internalDragRef.current) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragActive(false);
    }
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      const isInternal = internalDragRef.current;
      internalDragRef.current = false;
      dragDepthRef.current = 0;
      setIsDragActive(false);

      if (!isExternalFileDrag(e.dataTransfer, { isInternalDrag: isInternal })) {
        return;
      }

      try {
        const imported = await extractDroppedFiles(e.dataTransfer);
        if (imported.length > 0) {
          queue.addImportedFiles(imported);
          setActiveView('queue');
        }
      } catch {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          queue.addFiles(e.dataTransfer.files);
          setActiveView('queue');
        }
      }
    },
    [queue]
  );

  const handleUseFormat = useCallback(
    (formatId: string) => {
      const next = writableFormats.find((f) => f.id === formatId);
      if (!next) return;
      setSettings((prev) => ({
        ...prev,
        outputFormat: next.id,
        lossless: next.supportsLossless ? prev.lossless : false,
        preserveTransparency: next.supportsAlpha,
      }));
      setActiveView('queue');
      toast.success(`Output format set to ${next.label}`);
    },
    [writableFormats, setSettings]
  );

  const handleApplyPreset = useCallback(
    (preset: ConversionPreset) => {
      applyPreset(preset);
      toast.success(`Applied preset "${preset.name}"`);
    },
    [applyPreset]
  );

  const handleSavePreset = useCallback(
    (name: string) => {
      const saved = saveCustomPreset(name);
      if (saved) {
        toast.success(`Saved preset "${saved.name}"`);
      }
    },
    [saveCustomPreset]
  );

  const handleDeletePreset = useCallback(
    (id: string) => {
      const target = presets.find((p) => p.id === id);
      deleteCustomPreset(id);
      if (target) {
        toast.info(`Deleted preset "${target.name}"`);
      }
    },
    [deleteCustomPreset, presets]
  );

  const handleConvert = useCallback(() => {
    setMobileSettingsOpen(false);
    queue.runConversion(settings);
  }, [queue, settings]);

  const handleRetryItem = useCallback(
    (id: string) => {
      queue.runConversion(settings, [id]);
    },
    [queue, settings]
  );

  // Global clipboard paste handler for images (Ctrl/Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isEditableElement(e.target)) return;
      const pasted = extractClipboardImages(e.clipboardData);
      if (pasted.length === 0) return;
      e.preventDefault();
      queue.addImportedFiles(pasted, 'clipboard');
      setActiveView('queue');
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [queue]);

  // Global power-user keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (key === '?' && !mod && !isEditableElement(e.target)) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (mod && key === 'enter') {
        if (queue.isConverting) return;
        const readyCount = queue.items.filter((i) => i.status !== 'inspecting').length;
        if (readyCount > 0 && engine?.available) {
          e.preventDefault();
          setActiveView('queue');
          handleConvert();
        }
        return;
      }

      if (mod && key === 'o') {
        e.preventDefault();
        if (e.shiftKey) {
          handleAddFolderClick();
        } else {
          handleAddFilesClick();
        }
        return;
      }

      if (mod && e.shiftKey && key === 'd') {
        if (counts.done > 0 && !queue.isZipping && !queue.isConverting) {
          e.preventDefault();
          queue.downloadAllZip(settings.zipFilename);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    counts.done,
    engine?.available,
    handleAddFilesClick,
    handleAddFolderClick,
    handleConvert,
    queue,
    settings.zipFilename,
  ]);

  return (
    <TooltipProvider delayDuration={250}>
      <div
        className="flex h-full flex-col bg-background text-foreground overflow-hidden"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Hidden Multi-file Input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.heic,.heif,.avif,.webp,.jxl,.qoi,.tif,.tiff,.bmp,.ico,.jp2,.tga,.ppm,.pgm,.pbm,.psd,.hdr"
          onChange={handleFileInputChange}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />

        {/* Hidden Folder Input */}
        <input
          ref={folderInputRef}
          type="file"
          multiple
          onChange={handleFolderInputChange}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />

        <TopBar
          activeView={activeView}
          onViewChange={setActiveView}
          onAddFilesClick={handleAddFilesClick}
          onAddFolderClick={handleAddFolderClick}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
          queueCount={queue.items.length}
        />

        <OfflineBanner />

        {activeView === 'queue' && (
          <div key="view-queue" className="rp-view-enter relative flex flex-1 min-h-0 overflow-hidden">
            {/* Main Workspace Queue */}
            <main className="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
              {queue.items.length === 0 ? (
                <DropZone
                  isDragActive={isDragActive}
                  onBrowseClick={handleAddFilesClick}
                  onBrowseFolderClick={handleAddFolderClick}
                  onLoadSamples={queue.loadSampleBatch}
                  isLoadingSamples={queue.isLoadingSamples}
                  writableFormats={writableFormats}
                  engineAvailable={engine?.available ?? false}
                  engineLoading={engineLoading}
                  initProgress={initProgress}
                />
              ) : (
                <>
                  <QueueToolbar
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    statusFilter={statusFilter}
                    onStatusFilterChange={setStatusFilter}
                    counts={counts}
                    selectedCount={selectionStats.selectedCount}
                    selectedDoneCount={selectionStats.selectedDoneCount}
                    visibleCount={visibleIds.length}
                    allVisibleSelected={selectionStats.allVisibleSelected}
                    someVisibleSelected={selectionStats.someVisibleSelected}
                    onToggleSelectAllVisible={() => queue.toggleSelectAllVisible(visibleIds)}
                    onClearSelection={queue.clearSelection}
                    onRemoveSelected={queue.removeSelected}
                    totalSavedBytes={counts.totalSavedBytes}
                    batchEstimate={batchEstimate}
                    isConverting={queue.isConverting}
                    batchProgress={queue.batchProgress}
                    isZipping={queue.isZipping}
                    zipProgress={queue.zipProgress}
                    isSavingToFolder={queue.isSavingToFolder}
                    folderSaveProgress={queue.folderSaveProgress}
                    onDownloadZip={() => queue.downloadAllZip(settings.zipFilename)}
                    onSaveToFolder={queue.saveAllToFolder}
                    onClearCompleted={queue.clearCompleted}
                    onClearAll={() => setClearDialogOpen(true)}
                    onOpenMobileSettings={() => setMobileSettingsOpen(true)}
                  />

                  <div className="flex-1 overflow-y-auto subtle-scroll bg-card">
                    {filteredItems.length > 0 ? (
                      <div>
                        {filteredItems.map((item) => (
                          <QueueRow
                            key={item.id}
                            item={item}
                            settings={settings}
                            targetFormat={targetFormat}
                            isConvertingBatch={queue.isConverting}
                            selected={queue.selectedIds.has(item.id)}
                            onToggleSelect={(id, shiftKey) => queue.toggleSelect(id, shiftKey, visibleIds)}
                            onUpdateStem={queue.updateCustomStem}
                            onDownload={queue.downloadSingle}
                            onCompare={(target) => setCompareItemId(target.id)}
                            onRetry={handleRetryItem}
                            onRemove={queue.removeItem}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-6 py-12 text-center">
                        <p className="text-sm font-medium text-foreground">No matching files</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Adjust your search query or status filter to see queued images.
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}
            </main>

            {/* Desktop Settings Sidebar */}
            <aside
              aria-label="Conversion settings"
              className="hidden lg:flex w-[320px] xl:w-[340px] shrink-0 flex-col border-l border-border bg-card min-h-0"
            >
              <div className="flex h-[57px] shrink-0 items-center justify-between border-b border-border px-4">
                <h2 className="text-sm font-semibold text-foreground">Conversion settings</h2>
                {targetFormat && (
                  <span className="font-mono text-xs uppercase text-muted-foreground">
                    {targetFormat.label}
                  </span>
                )}
              </div>
              <div className="flex-1 min-h-0">
                <SettingsPanel
                  settings={settings}
                  onChange={updateSettings}
                  presets={presets}
                  activePresetId={activePresetId}
                  onApplyPreset={handleApplyPreset}
                  onSavePreset={handleSavePreset}
                  onDeletePreset={handleDeletePreset}
                  writableFormats={writableFormats}
                  maxDimension={engine?.limits.maxDimension ?? MAX_WASM_DIMENSION}
                  queueCount={queue.items.filter((i) => i.status !== 'inspecting').length}
                  selectedCount={selectionStats.selectedReadyCount}
                  peakEstimatedMemoryBytes={peakEstimatedMemoryBytes}
                  batchEstimate={batchEstimate}
                  hasLargeStreamingFile={hasLargeStreamingFile}
                  sampleSourceDims={sampleSourceDims}
                  isConverting={queue.isConverting}
                  engineAvailable={engine?.available ?? false}
                  onConvert={handleConvert}
                  onCancel={queue.cancelConversion}
                />
              </div>
            </aside>

            {/* Global Drop Overlay when queue is non-empty */}
            {isDragActive && queue.items.length > 0 && (
              <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-background/80 backdrop-blur-[2px]">
                <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-primary bg-card px-10 py-8 shadow-lg">
                  <Upload className="h-6 w-6 text-primary" />
                  <p className="text-sm font-semibold text-foreground">
                    Drop images or folders to append to queue
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {activeView === 'formats' && (
          <div key="view-formats" className="rp-view-enter flex flex-1 min-h-0 overflow-hidden">
            <FormatsView
              engine={engine}
              loading={engineLoading}
              onRefresh={() => loadEngine(true)}
              onUseFormat={handleUseFormat}
            />
          </div>
        )}

        {activeView === 'engine' && (
          <div key="view-engine" className="rp-view-enter flex flex-1 min-h-0 overflow-hidden">
            <EngineView
              engine={engine}
              loading={engineLoading}
              onRefresh={() => loadEngine(true)}
            />
          </div>
        )}

        {/* Mobile Conversion Settings Drawer */}
        <Sheet open={mobileSettingsOpen} onOpenChange={setMobileSettingsOpen}>
          <SheetContent>
            <SettingsPanel
              settings={settings}
              onChange={updateSettings}
              presets={presets}
              activePresetId={activePresetId}
              onApplyPreset={handleApplyPreset}
              onSavePreset={handleSavePreset}
              onDeletePreset={handleDeletePreset}
              writableFormats={writableFormats}
              maxDimension={engine?.limits.maxDimension ?? MAX_WASM_DIMENSION}
              queueCount={queue.items.filter((i) => i.status !== 'inspecting').length}
              selectedCount={selectionStats.selectedReadyCount}
              peakEstimatedMemoryBytes={peakEstimatedMemoryBytes}
              batchEstimate={batchEstimate}
              hasLargeStreamingFile={hasLargeStreamingFile}
              sampleSourceDims={sampleSourceDims}
              isConverting={queue.isConverting}
              engineAvailable={engine?.available ?? false}
              onConvert={handleConvert}
              onCancel={queue.cancelConversion}
            />
          </SheetContent>
        </Sheet>

        {/* Before / After Comparison Modal */}
        <CompareModal
          item={compareItem}
          onClose={() => setCompareItemId(null)}
          onDownload={queue.downloadSingle}
        />

        {/* Keyboard Shortcuts Reference */}
        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

        {/* Clear All Confirmation */}
        <ClearQueueDialog
          open={clearDialogOpen && queue.items.length > 0}
          onOpenChange={setClearDialogOpen}
          itemCount={queue.items.length}
          isConverting={queue.isConverting}
          onConfirm={() => {
            setCompareItemId(null);
            queue.clearAll();
          }}
        />

        <Toaster theme={theme} />
      </div>
    </TooltipProvider>
  );
}

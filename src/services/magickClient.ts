import type {
  ConversionSettings,
  EngineInfo,
  EngineInitProgress,
  ImageInspection,
  JobProgressInfo,
} from '../types/image';
import { clampMemoryLimitMb, DEFAULT_MEMORY_LIMIT_MB } from '../lib/imageMath';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  onProgress?: (progress: JobProgressInfo) => void;
}

interface WorkerConvertResponse {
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

type WorkerMessage =
  | { type: 'initProgress'; progress: EngineInitProgress }
  | { type: 'jobProgress'; id: number; progress: JobProgressInfo }
  | { type: 'response'; id: number; ok: true; payload: unknown }
  | { type: 'response'; id: number; ok: false; error: string };

type ProgressListener = (progress: EngineInitProgress) => void;

interface WorkerSlot {
  worker: Worker;
  pending: Map<number, PendingRequest>;
  isPrimary: boolean;
}

class MagickWasmClient {
  private slots: WorkerSlot[] = [];
  private nextId = 1;
  private listeners = new Set<ProgressListener>();
  private currentMemoryLimitMb = DEFAULT_MEMORY_LIMIT_MB;
  private initProgress: EngineInitProgress = {
    phase: 'idle',
    percent: 0,
    loadedBytes: 0,
    totalBytes: 0,
  };

  subscribeProgress(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    listener(this.initProgress);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getInitProgress(): EngineInitProgress {
    return this.initProgress;
  }

  getActiveWorkerCount(): number {
    return this.slots.length;
  }

  private setProgress(progress: EngineInitProgress): void {
    this.initProgress = progress;
    for (const listener of this.listeners) {
      listener(progress);
    }
  }

  private createSlot(isPrimary: boolean): WorkerSlot {
    if (typeof Worker === 'undefined') {
      throw new Error('Web Workers are not supported in this browser.');
    }
    if (typeof WebAssembly === 'undefined') {
      throw new Error('WebAssembly is not supported in this browser.');
    }

    const worker = new Worker(new URL('../workers/magick.worker.ts', import.meta.url), {
      type: 'module',
    });
    const slot: WorkerSlot = {
      worker,
      pending: new Map(),
      isPrimary,
    };

    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data;
      if (msg.type === 'initProgress') {
        // Only broadcast startup progress from the primary worker to avoid flicker when scaling pool
        if (slot.isPrimary) {
          this.setProgress(msg.progress);
        }
        return;
      }
      if (msg.type === 'jobProgress') {
        const entry = slot.pending.get(msg.id);
        entry?.onProgress?.(msg.progress);
        return;
      }
      if (msg.type === 'response') {
        const entry = slot.pending.get(msg.id);
        if (!entry) return;
        slot.pending.delete(msg.id);
        if (msg.ok) {
          entry.resolve(msg.payload);
        } else {
          entry.reject(new Error(msg.error));
        }
      }
    };

    worker.onerror = (event) => {
      const raw = event.message || 'ImageMagick WebAssembly worker crashed unexpectedly.';
      const isOom = /out of memory|memory access out of bounds|allocation failed|oom/i.test(raw);
      const message = isOom
        ? `WebAssembly ran out of memory (budget: ${this.currentMemoryLimitMb} MB). The worker was restarted cleanly — try raising the memory limit in Settings, switching to 1 worker, or resizing the image.`
        : raw;
      if (slot.isPrimary && slot.pending.size === 0) {
        this.setProgress({
          phase: 'error',
          percent: 0,
          loadedBytes: 0,
          totalBytes: 0,
          message,
        });
      }
      for (const entry of slot.pending.values()) {
        entry.reject(new Error(message));
      }
      slot.pending.clear();
      slot.worker.terminate();
      this.slots = this.slots.filter((s) => s !== slot);
    };

    worker.onmessageerror = () => {
      const message =
        'Failed to transfer image data between browser thread and WebAssembly worker. The file may exceed available browser memory.';
      for (const entry of slot.pending.values()) {
        entry.reject(new Error(message));
      }
      slot.pending.clear();
    };

    this.slots.push(slot);
    return slot;
  }

  private ensurePrimarySlot(): WorkerSlot {
    const primary = this.slots.find((s) => s.isPrimary);
    if (primary) return primary;
    return this.createSlot(true);
  }

  private pickSlot(maxWorkers: number): WorkerSlot {
    const safeMax = Math.max(1, Math.min(4, Math.round(maxWorkers)));
    const primary = this.ensurePrimarySlot();

    // First look for an idle existing slot
    const idle = this.slots.find((s) => s.pending.size === 0);
    if (idle) return idle;

    // Scale up the pool while below the requested worker cap
    if (this.slots.length < safeMax) {
      return this.createSlot(false);
    }

    // Otherwise pick the least-busy worker
    return this.slots.reduce(
      (best, current) => (current.pending.size < best.pending.size ? current : best),
      primary
    );
  }

  private sendToSlot<T>(
    slot: WorkerSlot,
    message: Record<string, unknown>,
    transfer: Transferable[] = [],
    signal?: AbortSignal,
    onProgress?: (progress: JobProgressInfo) => void
  ): Promise<T> {
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Conversion cancelled.', 'AbortError'));
    }

    const id = this.nextId++;

    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        if (slot.pending.has(id)) {
          slot.pending.delete(id);
          reject(new DOMException('Conversion cancelled.', 'AbortError'));
          // Terminate all workers immediately to halt CPU-bound WASM jobs and free memory
          this.resetAllWorkers();
        }
      };

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      slot.pending.set(id, {
        resolve: (value) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(value as T);
        },
        reject: (reason) => {
          signal?.removeEventListener('abort', onAbort);
          reject(reason);
        },
        onProgress,
      });

      try {
        slot.worker.postMessage({ ...message, id }, transfer);
      } catch (err) {
        slot.pending.delete(id);
        signal?.removeEventListener('abort', onAbort);
        const msg =
          err instanceof Error
            ? `Could not send file to WebAssembly worker: ${err.message}`
            : 'Could not send file to WebAssembly worker due to browser memory limits.';
        reject(new Error(msg));
      }
    });
  }

  /** Terminates idle extra workers beyond the primary worker to reclaim WASM heap memory after a batch. */
  releaseExtraWorkers(): void {
    const keep: WorkerSlot[] = [];
    for (const slot of this.slots) {
      if (slot.isPrimary || slot.pending.size > 0) {
        keep.push(slot);
      } else {
        slot.worker.terminate();
      }
    }
    this.slots = keep;
  }

  /** Terminates all active workers to cancel ongoing WASM execution and free heap memory. */
  resetAllWorkers(): void {
    const active = this.slots;
    this.slots = [];
    for (const slot of active) {
      slot.worker.terminate();
      for (const entry of slot.pending.values()) {
        entry.reject(new DOMException('Conversion cancelled.', 'AbortError'));
      }
      slot.pending.clear();
    }
    this.setProgress({
      phase: 'idle',
      percent: 0,
      loadedBytes: 0,
      totalBytes: 0,
    });
  }

  async setMemoryLimit(memoryLimitMb: number): Promise<EngineInfo | null> {
    this.currentMemoryLimitMb = clampMemoryLimitMb(memoryLimitMb);
    if (this.slots.length === 0) return null;
    const results = await Promise.allSettled(
      this.slots.map((slot) =>
        this.sendToSlot<EngineInfo | null>(slot, {
          type: 'setMemoryLimit',
          memoryLimitMb: this.currentMemoryLimitMb,
        })
      )
    );
    const primary = results[0];
    return primary && primary.status === 'fulfilled' ? primary.value : null;
  }

  async initEngine(refresh = false, memoryLimitMb?: number): Promise<EngineInfo> {
    if (typeof memoryLimitMb === 'number') {
      this.currentMemoryLimitMb = clampMemoryLimitMb(memoryLimitMb);
    }
    const primary = this.ensurePrimarySlot();
    if (refresh) {
      return this.sendToSlot<EngineInfo>(primary, {
        type: 'refreshEngine',
        memoryLimitMb: this.currentMemoryLimitMb,
      });
    }
    return this.sendToSlot<EngineInfo>(primary, {
      type: 'init',
      memoryLimitMb: this.currentMemoryLimitMb,
    });
  }

  async inspectFile(
    file: File,
    memoryLimitMb = this.currentMemoryLimitMb
  ): Promise<ImageInspection> {
    return this.sendToSlot<ImageInspection>(this.ensurePrimarySlot(), {
      type: 'inspect',
      file,
      filename: file.name,
      memoryLimitMb: clampMemoryLimitMb(memoryLimitMb),
    });
  }

  async inspectBytes(
    bytes: ArrayBuffer,
    filename: string,
    memoryLimitMb = this.currentMemoryLimitMb
  ): Promise<ImageInspection> {
    return this.sendToSlot<ImageInspection>(
      this.ensurePrimarySlot(),
      { type: 'inspect', bytes, filename, memoryLimitMb: clampMemoryLimitMb(memoryLimitMb) },
      [bytes]
    );
  }

  async renderPreviewFile(
    file: File,
    maxEdge = 1024,
    memoryLimitMb = this.currentMemoryLimitMb
  ): Promise<ArrayBuffer> {
    const res = await this.sendToSlot<{ bytes: ArrayBuffer }>(this.ensurePrimarySlot(), {
      type: 'preview',
      file,
      filename: file.name,
      maxEdge,
      memoryLimitMb: clampMemoryLimitMb(memoryLimitMb),
    });
    return res.bytes;
  }

  async renderPreviewBytes(
    bytes: ArrayBuffer,
    filename: string,
    maxEdge = 1024,
    memoryLimitMb = this.currentMemoryLimitMb
  ): Promise<ArrayBuffer> {
    const res = await this.sendToSlot<{ bytes: ArrayBuffer }>(
      this.ensurePrimarySlot(),
      { type: 'preview', bytes, filename, maxEdge, memoryLimitMb: clampMemoryLimitMb(memoryLimitMb) },
      [bytes]
    );
    return res.bytes;
  }

  async convertFile(
    file: File,
    options: ConversionSettings & { customStem?: string },
    config: {
      signal?: AbortSignal;
      maxWorkers?: number;
      inspection?: ImageInspection | null;
      onProgress?: (progress: JobProgressInfo) => void;
    } = {}
  ): Promise<WorkerConvertResponse> {
    const slot = this.pickSlot(config.maxWorkers ?? 1);
    return this.sendToSlot<WorkerConvertResponse>(
      slot,
      {
        type: 'convert',
        file,
        filename: file.name,
        inspection: config.inspection ?? null,
        options: {
          ...options,
          memoryLimitMb: clampMemoryLimitMb(options.memoryLimitMb ?? this.currentMemoryLimitMb),
        },
      },
      [],
      config.signal,
      config.onProgress
    );
  }

  async convertBytes(
    bytes: ArrayBuffer,
    filename: string,
    options: ConversionSettings & { customStem?: string },
    signal?: AbortSignal,
    maxWorkers = 1
  ): Promise<WorkerConvertResponse> {
    const slot = this.pickSlot(maxWorkers);
    return this.sendToSlot<WorkerConvertResponse>(
      slot,
      {
        type: 'convert',
        bytes,
        filename,
        options: {
          ...options,
          memoryLimitMb: clampMemoryLimitMb(options.memoryLimitMb ?? this.currentMemoryLimitMb),
        },
      },
      [bytes],
      signal
    );
  }
}

export const magickClient = new MagickWasmClient();

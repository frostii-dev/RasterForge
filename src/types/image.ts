import type {
  ResizeCategory,
  ResizeFitMode,
  ResizeOrientation,
} from '../lib/resizePresets';

export type FormatCategory = 'web' | 'standard' | 'print' | 'specialized';

export interface FormatDescriptor {
  id: string;
  extension: string;
  label: string;
  mimeType: string;
  category: FormatCategory;
  canRead: boolean;
  canWrite: boolean;
  supportsAlpha: boolean;
  supportsLossyQuality: boolean;
  supportsLossless: boolean;
  supportsCompressionLevel: boolean;
  browserPreviewable: boolean;
  description: string;
  maxDimension?: number;
  imagemagickCode: string;
  supportsMultipleFrames?: boolean;
  wasmNote?: string;
}

export interface EngineLimits {
  maxUploadBytes: number;
  maxDimension: number;
  timeoutMs: number;
  memory?: string;
  area?: string;
  listLength?: string;
  policyWidth?: string;
  policyHeight?: string;
  configuredMemoryMb?: number;
  headerPingThresholdBytes?: number;
  streamingThresholdBytes?: number;
}

export type EngineInitPhase = 'idle' | 'downloading' | 'compiling' | 'ready' | 'error';

export interface EngineInitProgress {
  phase: EngineInitPhase;
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  message?: string;
}

export type JobProgressStage = 'streaming' | 'decoding' | 'encoding';

export interface JobProgressInfo {
  stage: JobProgressStage;
  percent: number;
  loadedBytes?: number;
  totalBytes?: number;
}

export interface OutputSizeEstimate {
  minBytes: number;
  expectedBytes: number;
  maxBytes: number;
  deltaPercent: number;
  isPassThrough: boolean;
  confidence: 'high' | 'medium' | 'low';
}

export interface BatchSizeEstimate {
  totalInputBytes: number;
  totalMinBytes: number;
  totalExpectedBytes: number;
  totalMaxBytes: number;
  deltaPercent: number;
  itemCount: number;
  allPassThrough: boolean;
}

export interface EngineInfo {
  available: boolean;
  mode: 'wasm';
  engineName: string;
  workerActive: boolean;
  version: string | null;
  majorVersion: number | null;
  wasmSizeBytes: number;
  initTimeMs: number | null;
  delegates: string[];
  features: string[];
  formats: FormatDescriptor[];
  readOnlyFormats: string[];
  unsupportedFormats: string[];
  totalDetectedFormats: number;
  limits: EngineLimits;
  detectedAt: string;
  message?: string;
}

export type ResizeMode = 'none' | 'contain' | 'width' | 'height' | 'exact';

export interface ConversionSettings {
  outputFormat: string;
  quality: number;
  lossless: boolean;
  compressionLevel: number;
  resizeMode: ResizeMode;
  resizeCategory: ResizeCategory;
  resizePresetId: string | null;
  resizeOrientation: ResizeOrientation;
  resizeDpi: number;
  resizeFitMode: ResizeFitMode;
  width: number | null;
  height: number | null;
  lockAspectRatio: boolean;
  noUpscale: boolean;
  preserveTransparency: boolean;
  backgroundColor: string;
  stripMetadata: boolean;
  preserveColorProfile: boolean;
  skipUnchanged: boolean;
  parallelWorkers: number;
  memoryLimitMb: number;
  filenamePrefix: string;
  filenameSuffix: string;
  zipFilename: string;
}

export type QueueItemStatus = 'inspecting' | 'queued' | 'converting' | 'done' | 'error';

export interface ImageInspection {
  format: string;
  mimeType: string;
  width: number;
  height: number;
  hasAlpha: boolean;
  colorSpace: string;
  bitDepth: number;
  frameCount: number;
}

export interface ConversionResult {
  blob: Blob;
  url: string | null;
  filename: string;
  format: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  durationMs: number;
  skippedReencode: boolean;
  browserPreviewable: boolean;
  previewIsWasm?: boolean;
  convertedAt: number;
}

export interface ImportedFile {
  file: File;
  relativeDir: string;
}

export interface ConversionPreset {
  id: string;
  name: string;
  builtIn: boolean;
  settings: ConversionSettings;
  createdAt: number;
}

export interface QueueItem {
  id: string;
  file: File;
  originalName: string;
  relativeDir: string;
  customStem: string;
  originalSize: number;
  previewUrl: string | null;
  previewIsWasm?: boolean;
  inspection: ImageInspection | null;
  status: QueueItemStatus;
  error: string | null;
  result: ConversionResult | null;
  jobProgress?: JobProgressInfo | null;
  addedAt: number;
}

export type AppView = 'queue' | 'formats' | 'engine';

export type QueueStatusFilter = 'all' | 'queued' | 'done' | 'error';

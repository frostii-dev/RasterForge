import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ConversionPreset, ConversionSettings } from '../types/image';
import {
  areSettingsEqual,
  BUILT_IN_PRESETS,
  clampMemoryLimitMb,
  DEFAULT_CONVERSION_SETTINGS,
  getRecommendedMemoryLimitMb,
  getRecommendedWorkers,
} from '../lib/imageMath';
import { clampDpi, DEFAULT_DPI, type ResizeCategory, type ResizeFitMode, type ResizeOrientation } from '../lib/resizePresets';

const VALID_RESIZE_CATEGORIES = new Set<ResizeCategory>(['print', 'photo', 'screen', 'social', 'custom']);
const VALID_RESIZE_ORIENTATIONS = new Set<ResizeOrientation>(['portrait', 'landscape']);
const VALID_RESIZE_FIT_MODES = new Set<ResizeFitMode>(['fit', 'fill', 'pad', 'stretch']);

const SETTINGS_KEY = 'rasterforge-settings-v1';
const LEGACY_SETTINGS_KEY = 'rasterpress-settings-v1';
const PRESETS_KEY = 'rasterforge-presets-v1';
const LEGACY_PRESETS_KEY = 'rasterpress-presets-v1';

function loadPersistedSettings(): ConversionSettings {
  if (typeof window === 'undefined') return DEFAULT_CONVERSION_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY) ?? window.localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return DEFAULT_CONVERSION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ConversionSettings>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_CONVERSION_SETTINGS;
    return {
      ...DEFAULT_CONVERSION_SETTINGS,
      ...parsed,
      outputFormat:
        typeof parsed.outputFormat === 'string' && parsed.outputFormat.trim().length > 0
          ? parsed.outputFormat.toLowerCase()
          : DEFAULT_CONVERSION_SETTINGS.outputFormat,
      quality:
        typeof parsed.quality === 'number' && parsed.quality >= 1 && parsed.quality <= 100
          ? Math.round(parsed.quality)
          : DEFAULT_CONVERSION_SETTINGS.quality,
      compressionLevel:
        typeof parsed.compressionLevel === 'number' &&
        parsed.compressionLevel >= 0 &&
        parsed.compressionLevel <= 9
          ? Math.round(parsed.compressionLevel)
          : DEFAULT_CONVERSION_SETTINGS.compressionLevel,
      width:
        parsed.width === null || (typeof parsed.width === 'number' && parsed.width > 0)
          ? parsed.width
          : DEFAULT_CONVERSION_SETTINGS.width,
      height:
        parsed.height === null || (typeof parsed.height === 'number' && parsed.height > 0)
          ? parsed.height
          : DEFAULT_CONVERSION_SETTINGS.height,
      resizeCategory:
        typeof parsed.resizeCategory === 'string' &&
        VALID_RESIZE_CATEGORIES.has(parsed.resizeCategory as ResizeCategory)
          ? (parsed.resizeCategory as ResizeCategory)
          : DEFAULT_CONVERSION_SETTINGS.resizeCategory,
      resizePresetId:
        typeof parsed.resizePresetId === 'string' ? parsed.resizePresetId : null,
      resizeOrientation:
        typeof parsed.resizeOrientation === 'string' &&
        VALID_RESIZE_ORIENTATIONS.has(parsed.resizeOrientation as ResizeOrientation)
          ? (parsed.resizeOrientation as ResizeOrientation)
          : DEFAULT_CONVERSION_SETTINGS.resizeOrientation,
      resizeDpi:
        typeof parsed.resizeDpi === 'number' && Number.isFinite(parsed.resizeDpi)
          ? clampDpi(parsed.resizeDpi)
          : DEFAULT_DPI,
      resizeFitMode:
        typeof parsed.resizeFitMode === 'string' &&
        VALID_RESIZE_FIT_MODES.has(parsed.resizeFitMode as ResizeFitMode)
          ? (parsed.resizeFitMode as ResizeFitMode)
          : DEFAULT_CONVERSION_SETTINGS.resizeFitMode,
      backgroundColor:
        typeof parsed.backgroundColor === 'string'
          ? parsed.backgroundColor
          : DEFAULT_CONVERSION_SETTINGS.backgroundColor,
      preserveColorProfile:
        typeof parsed.preserveColorProfile === 'boolean'
          ? parsed.preserveColorProfile
          : DEFAULT_CONVERSION_SETTINGS.preserveColorProfile,
      parallelWorkers:
        typeof parsed.parallelWorkers === 'number' &&
        parsed.parallelWorkers >= 1 &&
        parsed.parallelWorkers <= 4
          ? Math.round(parsed.parallelWorkers)
          : getRecommendedWorkers(),
      memoryLimitMb:
        typeof parsed.memoryLimitMb === 'number' && Number.isFinite(parsed.memoryLimitMb)
          ? clampMemoryLimitMb(parsed.memoryLimitMb)
          : getRecommendedMemoryLimitMb(),
      filenamePrefix:
        typeof parsed.filenamePrefix === 'string' ? parsed.filenamePrefix : '',
      filenameSuffix:
        typeof parsed.filenameSuffix === 'string' ? parsed.filenameSuffix : '',
      zipFilename:
        typeof parsed.zipFilename === 'string' ? parsed.zipFilename : '',
    };
  } catch {
    return DEFAULT_CONVERSION_SETTINGS;
  }
}

function loadCustomPresets(): ConversionPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PRESETS_KEY) ?? window.localStorage.getItem(LEGACY_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ConversionPreset =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ConversionPreset).id === 'string' &&
          typeof (item as ConversionPreset).name === 'string' &&
          typeof (item as ConversionPreset).settings === 'object'
      )
      .map((item) => ({
        ...item,
        builtIn: false,
        settings: {
          ...DEFAULT_CONVERSION_SETTINGS,
          ...item.settings,
        },
      }));
  } catch {
    return [];
  }
}

export function usePresetsAndSettings() {
  const [settings, setSettings] = useState<ConversionSettings>(loadPersistedSettings);
  const [customPresets, setCustomPresets] = useState<ConversionPreset[]>(loadCustomPresets);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore quota / storage access errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PRESETS_KEY, JSON.stringify(customPresets));
    } catch {
      // ignore quota / storage access errors
    }
  }, [customPresets]);

  const allPresets = useMemo(
    () => [...BUILT_IN_PRESETS, ...customPresets],
    [customPresets]
  );

  const activePresetId = useMemo(() => {
    const match = allPresets.find((preset) => areSettingsEqual(preset.settings, settings));
    return match?.id ?? null;
  }, [allPresets, settings]);

  const updateSettings = useCallback((patch: Partial<ConversionSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const applyPreset = useCallback((preset: ConversionPreset) => {
    setSettings({ ...preset.settings });
  }, []);

  const saveCustomPreset = useCallback(
    (rawName: string): ConversionPreset | null => {
      const name = rawName.trim().slice(0, 32);
      if (!name) return null;
      const preset: ConversionPreset = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        builtIn: false,
        settings: { ...settings },
        createdAt: Date.now(),
      };
      setCustomPresets((prev) => [...prev, preset]);
      return preset;
    },
    [settings]
  );

  const deleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((preset) => preset.id !== id));
  }, []);

  return {
    settings,
    setSettings,
    updateSettings,
    presets: allPresets,
    customPresets,
    activePresetId,
    applyPreset,
    saveCustomPreset,
    deleteCustomPreset,
  };
}

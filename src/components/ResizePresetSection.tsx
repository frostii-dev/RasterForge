import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Crop,
  Expand,
  Lock,
  Maximize2,
  MoveHorizontal,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  Search,
  Unlock,
} from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { Switch } from './ui/switch';
import type { ConversionSettings, ResizeMode } from '../types/image';
import { formatBytes } from '../lib/imageMath';
import {
  assessResizeEffect,
  clampDpi,
  COMMON_DPI_OPTIONS,
  DEFAULT_DPI,
  DEFAULT_RATIO_LONG_EDGE_PX,
  filterResizePresets,
  formatMm,
  getPresetsByCategory,
  getResizePresetById,
  isSquarePreset,
  MAX_DPI,
  MIN_DPI,
  RESIZE_CATEGORIES,
  resolvePresetDimensions,
  type ResizeCategory,
  type ResizeFitMode,
  type ResizeOrientation,
  type ResizePresetDefinition,
} from '../lib/resizePresets';
import { cn } from '../lib/utils';

const WIDTH_PRESETS = [512, 1024, 1280, 1920, 2560];

const FIT_MODE_OPTIONS: {
  id: ResizeFitMode;
  label: string;
  title: string;
  icon: typeof Maximize2;
}[] = [
  { id: 'fit', label: 'Fit', title: 'Scale inside frame (no crop)', icon: Maximize2 },
  { id: 'fill', label: 'Fill', title: 'Cover frame and center-crop edges', icon: Crop },
  { id: 'pad', label: 'Pad', title: 'Fit inside frame and add padding', icon: Expand },
  { id: 'stretch', label: 'Stretch', title: 'Force exact size (ignores aspect ratio)', icon: MoveHorizontal },
];

interface ResizePresetSectionProps {
  settings: ConversionSettings;
  onChange: (patch: Partial<ConversionSettings>) => void;
  maxDimension: number;
  formatMaxDimension?: number;
  sampleSourceDims?: { width: number; height: number } | null;
}

export function ResizePresetSection({
  settings,
  onChange,
  maxDimension,
  formatMaxDimension,
  sampleSourceDims,
}: ResizePresetSectionProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveMaxDim = formatMaxDimension ?? maxDimension;
  const isActive = settings.resizeMode !== 'none';
  const activeCategory: ResizeCategory = settings.resizeCategory ?? 'custom';
  const activePreset = getResizePresetById(settings.resizePresetId);
  const activeFitMode: ResizeFitMode = settings.resizeFitMode ?? 'fit';
  const activeOrientation: ResizeOrientation = settings.resizeOrientation ?? 'portrait';
  const activeDpi = clampDpi(settings.resizeDpi ?? DEFAULT_DPI);

  const categoryPresets = useMemo(() => {
    if (activeCategory === 'custom') return [];
    return getPresetsByCategory(activeCategory);
  }, [activeCategory]);

  const filteredPresets = useMemo(
    () => filterResizePresets(categoryPresets, searchQuery),
    [categoryPresets, searchQuery]
  );

  const groupedPresets = useMemo(() => {
    const groups: { group: string; items: ResizePresetDefinition[] }[] = [];
    const indexByName = new Map<string, number>();
    for (const preset of filteredPresets) {
      const existing = indexByName.get(preset.group);
      if (existing !== undefined) {
        groups[existing].items.push(preset);
      } else {
        indexByName.set(preset.group, groups.length);
        groups.push({ group: preset.group, items: [preset] });
      }
    }
    return groups;
  }, [filteredPresets]);

  const ratioLongEdge = useMemo(() => {
    const w = settings.width ?? DEFAULT_RATIO_LONG_EDGE_PX;
    const h = settings.height ?? DEFAULT_RATIO_LONG_EDGE_PX;
    return Math.max(1, Math.max(w, h));
  }, [settings.width, settings.height]);

  const resolvedActivePreset = useMemo(() => {
    if (!activePreset || activeCategory === 'custom') return null;
    return resolvePresetDimensions(activePreset, activeOrientation, activeDpi, ratioLongEdge);
  }, [activePreset, activeCategory, activeOrientation, activeDpi, ratioLongEdge]);

  const handleNumberInput = (raw: string): number | null => {
    if (raw.trim() === '') return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const applyPresetSelection = (
    preset: ResizePresetDefinition,
    orientationOverride?: ResizeOrientation,
    dpiOverride?: number
  ) => {
    const nextOrientation = isSquarePreset(preset)
      ? preset.defaultOrientation
      : (orientationOverride ?? preset.defaultOrientation);
    const nextDpi = clampDpi(dpiOverride ?? activeDpi);
    const longEdge =
      preset.unit === 'ratio'
        ? sampleSourceDims
          ? Math.min(effectiveMaxDim, Math.max(sampleSourceDims.width, sampleSourceDims.height))
          : DEFAULT_RATIO_LONG_EDGE_PX
        : DEFAULT_RATIO_LONG_EDGE_PX;
    const resolved = resolvePresetDimensions(preset, nextOrientation, nextDpi, longEdge);
    onChange({
      resizeMode: 'contain',
      resizeCategory: preset.category,
      resizePresetId: preset.id,
      resizeOrientation: nextOrientation,
      resizeDpi: nextDpi,
      width: resolved.widthPx,
      height: resolved.heightPx,
      lockAspectRatio: settings.resizeFitMode !== 'stretch',
    });
  };

  const handleCategoryChange = (category: ResizeCategory) => {
    setDropdownOpen(false);
    setSearchQuery('');

    if (category === 'custom') {
      onChange({
        resizeCategory: 'custom',
        resizePresetId: null,
        resizeMode: settings.resizeMode === 'none' ? 'width' : settings.resizeMode,
      });
      return;
    }

    const existingInCat =
      activePreset && activePreset.category === category
        ? activePreset
        : getPresetsByCategory(category).find(
            (p) =>
              p.id === 'print-a4' ||
              p.id === 'photo-4r' ||
              p.id === 'screen-fhd' ||
              p.id === 'social-square'
          ) ?? getPresetsByCategory(category)[0];

    if (existingInCat) {
      applyPresetSelection(existingInCat);
    }
  };

  const handleOrientationChange = (nextOrientation: ResizeOrientation) => {
    if (!activePreset || isSquarePreset(activePreset)) {
      onChange({ resizeOrientation: nextOrientation });
      return;
    }
    const resolved = resolvePresetDimensions(activePreset, nextOrientation, activeDpi, ratioLongEdge);
    onChange({
      resizeOrientation: nextOrientation,
      width: resolved.widthPx,
      height: resolved.heightPx,
    });
  };

  const handleDpiChange = (nextDpiRaw: number) => {
    if (!Number.isFinite(nextDpiRaw)) return;
    if (!activePreset || activePreset.unit !== 'mm') {
      onChange({ resizeDpi: nextDpiRaw });
      return;
    }
    const safeDpi = clampDpi(nextDpiRaw);
    const resolved = resolvePresetDimensions(activePreset, activeOrientation, safeDpi, ratioLongEdge);
    onChange({
      resizeDpi: nextDpiRaw,
      width: resolved.widthPx,
      height: resolved.heightPx,
    });
  };

  const handleRatioEdgeChange = (raw: string) => {
    const parsed = handleNumberInput(raw);
    if (!activePreset || activePreset.unit !== 'ratio' || !parsed || parsed < 1) {
      onChange({ width: parsed, height: parsed });
      return;
    }
    const resolved = resolvePresetDimensions(activePreset, activeOrientation, activeDpi, parsed);
    onChange({ width: resolved.widthPx, height: resolved.heightPx });
  };

  const handleFitModeChange = (fitMode: ResizeFitMode) => {
    onChange({
      resizeFitMode: fitMode,
      lockAspectRatio: fitMode !== 'stretch',
    });
  };

  const handleResetOriginal = () => {
    setDropdownOpen(false);
    setSearchQuery('');
    onChange({
      resizeMode: 'none',
      resizePresetId: null,
      width: null,
      height: null,
    });
  };

  const targetW = settings.width ?? 0;
  const targetH = settings.height ?? 0;
  const showBoxControls =
    isActive &&
    targetW > 0 &&
    targetH > 0 &&
    (settings.resizeMode === 'contain' || settings.resizeMode === 'exact');

  const estimatedTargetBytes = useMemo(() => {
    if (!showBoxControls) return 0;
    return targetW * targetH * 4 * 2.5 + 32 * 1024 * 1024;
  }, [showBoxControls, targetW, targetH]);

  const budgetBytes = settings.memoryLimitMb * 1024 * 1024;
  const exceedsMemory = estimatedTargetBytes > budgetBytes;
  const exceedsDimension =
    (settings.width !== null && settings.width > effectiveMaxDim) ||
    (settings.height !== null && settings.height > effectiveMaxDim);

  const sampleEffect = useMemo(() => {
    if (!sampleSourceDims || !showBoxControls) return null;
    const effectiveFit: ResizeFitMode =
      settings.resizeMode === 'exact' && !settings.lockAspectRatio ? 'stretch' : activeFitMode;
    return assessResizeEffect(
      sampleSourceDims.width,
      sampleSourceDims.height,
      targetW,
      targetH,
      effectiveFit,
      settings.noUpscale,
      formatMaxDimension
    );
  }, [
    sampleSourceDims,
    showBoxControls,
    settings.resizeMode,
    settings.lockAspectRatio,
    activeFitMode,
    targetW,
    targetH,
    settings.noUpscale,
    formatMaxDimension,
  ]);

  const canSwapOrientation = Boolean(activePreset && !isSquarePreset(activePreset));

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold text-foreground">Resize</h2>
          {!isActive && (
            <span className="font-mono text-[11px] text-primary tabular-nums">Original</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {formatMaxDimension && (
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              Max {formatMaxDimension}px
            </span>
          )}
          {isActive && (
            <button
              type="button"
              onClick={handleResetOriginal}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="Reset to original dimensions"
            >
              <RotateCcw className="h-3 w-3" />
              Reset to Original
            </button>
          )}
        </div>
      </div>

      {/* Resize mode & category selector */}
      <div
        className="flex flex-wrap gap-1"
        role="group"
        aria-label="Resize mode and preset category"
      >
        <button
          type="button"
          onClick={handleResetOriginal}
          aria-pressed={!isActive}
          className={cn(
            'rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            !isActive
              ? 'border-primary bg-accent text-accent-foreground font-semibold shadow-xs'
              : 'border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          Original
        </button>
        {RESIZE_CATEGORIES.map((cat) => {
          const selected = isActive && activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleCategoryChange(cat.id)}
              aria-pressed={selected}
              className={cn(
                'rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'border-primary bg-accent text-accent-foreground font-semibold shadow-xs'
                  : 'border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {!isActive && (
        <div className="rounded-md border border-border/60 bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground flex items-center gap-2 rp-fade-in">
          <Check className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>
            Original image dimensions are preserved. No resizing, cropping, or scaling is applied.
          </span>
        </div>
      )}

      {isActive && activeCategory !== 'custom' && (
        <div className="space-y-2.5 rp-fade-in">
          {/* Searchable preset dropdown trigger */}
          <div className="space-y-1.5">
            <Label htmlFor="resize-preset-trigger">Preset size</Label>
            <button
              id="resize-preset-trigger"
              type="button"
              aria-expanded={dropdownOpen}
              aria-haspopup="listbox"
              onClick={() => {
                setDropdownOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    window.setTimeout(() => searchInputRef.current?.focus(), 0);
                  }
                  return next;
                });
              }}
              className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-2.5 text-left text-xs text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="truncate font-medium">
                  {activePreset?.label ?? 'Choose preset'}
                </span>
                {activePreset?.isNonStandard && (
                  <span className="shrink-0 rounded border border-amber-500/40 bg-amber-500/10 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
                    Non-std
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {resolvedActivePreset && activePreset?.unit === 'mm' && (
                  <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {formatMm(resolvedActivePreset.physicalWidthMm!)}×{formatMm(resolvedActivePreset.physicalHeightMm!)} mm
                  </span>
                )}
                {resolvedActivePreset && activePreset?.unit === 'px' && (
                  <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {resolvedActivePreset.widthPx}×{resolvedActivePreset.heightPx} px
                  </span>
                )}
                {resolvedActivePreset && activePreset?.unit === 'ratio' && (
                  <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {resolvedActivePreset.aspectRatioLabel}
                  </span>
                )}
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 text-muted-foreground transition-transform duration-150',
                    dropdownOpen && 'rotate-180'
                  )}
                />
              </span>
            </button>

            {dropdownOpen && (
              <div
                className="rounded-md border border-border bg-popover text-popover-foreground shadow-lg overflow-hidden rp-fade-in"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setDropdownOpen(false);
                  }
                }}
              >
                <div className="relative border-b border-border p-1.5">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    ref={searchInputRef}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search size (e.g. A4, F4, 4R, 4K)…"
                    aria-label="Search resize presets"
                    className="h-7 pl-7 pr-2 text-xs bg-background"
                  />
                </div>
                <div
                  role="listbox"
                  aria-label="Resize presets"
                  className="max-h-56 overflow-y-auto subtle-scroll p-1"
                >
                  {groupedPresets.length === 0 ? (
                    <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                      No matching presets
                    </p>
                  ) : (
                    groupedPresets.map(({ group, items }) => (
                      <div key={group} className="mb-1 last:mb-0">
                        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {group}
                        </div>
                        {items.map((preset) => {
                          const isSelected = preset.id === activePreset?.id;
                          const preview = resolvePresetDimensions(
                            preset,
                            isSelected ? activeOrientation : preset.defaultOrientation,
                            activeDpi,
                            ratioLongEdge
                          );
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                applyPresetSelection(preset);
                                setDropdownOpen(false);
                                setSearchQuery('');
                              }}
                              className={cn(
                                'flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors cursor-pointer',
                                isSelected
                                  ? 'bg-accent text-accent-foreground'
                                  : 'hover:bg-muted text-foreground'
                              )}
                            >
                              <span className="flex flex-col min-w-0">
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className="truncate font-medium">{preset.label}</span>
                                  {preset.isNonStandard && (
                                    <span className="shrink-0 rounded border border-amber-500/40 bg-amber-500/10 px-1 py-0 text-[9px] font-medium text-amber-700 dark:text-amber-300">
                                      Non-standard
                                    </span>
                                  )}
                                </span>
                                {preset.note && (
                                  <span className="truncate text-[10px] text-muted-foreground">
                                    {preset.note}
                                  </span>
                                )}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                                {preset.unit === 'mm'
                                  ? `${formatMm(preview.physicalWidthMm!)}×${formatMm(preview.physicalHeightMm!)} mm`
                                  : preset.unit === 'px'
                                    ? `${preview.widthPx}×${preview.heightPx} px`
                                    : preview.aspectRatioLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activePreset?.isNonStandard && activePreset.note && (
              <p className="text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                {activePreset.note}
              </p>
            )}
          </div>

          {/* Orientation toggle */}
          {canSwapOrientation && (
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-normal text-muted-foreground">Orientation</Label>
              <div className="grid grid-cols-2 gap-1" role="group" aria-label="Preset orientation">
                <button
                  type="button"
                  onClick={() => handleOrientationChange('portrait')}
                  aria-pressed={activeOrientation === 'portrait'}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                    activeOrientation === 'portrait'
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <RectangleVertical className="h-3 w-3" />
                  Portrait
                </button>
                <button
                  type="button"
                  onClick={() => handleOrientationChange('landscape')}
                  aria-pressed={activeOrientation === 'landscape'}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                    activeOrientation === 'landscape'
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <RectangleHorizontal className="h-3 w-3" />
                  Landscape
                </button>
              </div>
            </div>
          )}

          {/* DPI selector — ONLY for physical millimeter presets */}
          {activePreset?.unit === 'mm' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="resize-dpi-input">Print resolution (DPI)</Label>
                <div className="flex items-center gap-1">
                  <Input
                    id="resize-dpi-input"
                    type="number"
                    min={MIN_DPI}
                    max={MAX_DPI}
                    value={settings.resizeDpi}
                    onChange={(e) => {
                      const parsed = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(parsed)) {
                        handleDpiChange(parsed);
                      }
                    }}
                    onBlur={() => handleDpiChange(clampDpi(settings.resizeDpi))}
                    aria-label="Custom DPI"
                    className="h-7 w-[68px] px-2 text-right font-mono text-xs tabular-nums"
                  />
                  <span className="font-mono text-[10px] text-muted-foreground">DPI</span>
                </div>
              </div>
              <div className="grid grid-cols-5 gap-1" role="group" aria-label="Common print DPI">
                {COMMON_DPI_OPTIONS.map((dpi) => (
                  <button
                    key={dpi}
                    type="button"
                    onClick={() => handleDpiChange(dpi)}
                    aria-pressed={activeDpi === dpi}
                    className={cn(
                      'rounded border py-1 font-mono text-[10px] font-medium tabular-nums transition-colors cursor-pointer',
                      activeDpi === dpi
                        ? 'border-primary bg-accent text-accent-foreground'
                        : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    {dpi}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-muted-foreground leading-snug">
                Physical size converts to target pixels via <span className="font-mono">(mm / 25.4) × DPI</span>.
              </p>
            </div>
          )}

          {/* Longest edge input for pure aspect ratio presets */}
          {activePreset?.unit === 'ratio' && (
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="ratio-edge-input" className="text-xs font-normal text-muted-foreground">
                Long edge (px)
              </Label>
              <Input
                id="ratio-edge-input"
                type="number"
                min={1}
                max={effectiveMaxDim}
                value={ratioLongEdge}
                onChange={(e) => handleRatioEdgeChange(e.target.value)}
                className="h-7 w-[92px] px-2 text-right font-mono text-xs tabular-nums"
              />
            </div>
          )}

          {/* Resulting Dimensions Summary */}
          {resolvedActivePreset && (
            <div className="rounded-md border border-border bg-background/70 px-2.5 py-2 space-y-1 text-[11px]">
              {activePreset?.unit === 'mm' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Physical size</span>
                  <span className="font-mono tabular-nums text-foreground">
                    {formatMm(resolvedActivePreset.physicalWidthMm!)} × {formatMm(resolvedActivePreset.physicalHeightMm!)} mm
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Target pixels</span>
                <span className="font-mono tabular-nums font-medium text-foreground">
                  {resolvedActivePreset.widthPx.toLocaleString()} × {resolvedActivePreset.heightPx.toLocaleString()} px
                  {activePreset?.unit === 'mm' ? ` @ ${activeDpi}` : ''}
                </span>
              </div>
              {activePreset?.unit === 'px' && (
                <p className="text-[10px] text-muted-foreground leading-snug pt-0.5">
                  Digital pixel dimensions are independent of print DPI.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Custom manual mode */}
      {isActive && activeCategory === 'custom' && (
        <div className="space-y-2.5 rp-fade-in">
          <Select
            value={settings.resizeMode}
            onValueChange={(value) => onChange({ resizeMode: value as ResizeMode })}
          >
            <SelectTrigger id="resize-mode" aria-label="Resize mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="width">Fit by width</SelectItem>
              <SelectItem value="height">Fit by height</SelectItem>
              <SelectItem value="contain">Fit within box</SelectItem>
              <SelectItem value="exact">Custom width &amp; height</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex items-end gap-2">
            {(settings.resizeMode === 'width' ||
              settings.resizeMode === 'contain' ||
              settings.resizeMode === 'exact') && (
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="resize-width">Width (px)</Label>
                <Input
                  id="resize-width"
                  type="number"
                  min={1}
                  max={effectiveMaxDim}
                  value={settings.width ?? ''}
                  onChange={(e) => onChange({ width: handleNumberInput(e.target.value) })}
                  placeholder="1920"
                  className="font-mono text-xs tabular-nums"
                />
              </div>
            )}

            {settings.resizeMode === 'exact' && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => onChange({ lockAspectRatio: !settings.lockAspectRatio })}
                aria-label={settings.lockAspectRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                title={settings.lockAspectRatio ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
                className={cn(
                  settings.lockAspectRatio && 'border-primary/50 text-primary bg-accent/60'
                )}
              >
                {settings.lockAspectRatio ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
              </Button>
            )}

            {(settings.resizeMode === 'height' ||
              settings.resizeMode === 'contain' ||
              settings.resizeMode === 'exact') && (
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="resize-height">Height (px)</Label>
                <Input
                  id="resize-height"
                  type="number"
                  min={1}
                  max={effectiveMaxDim}
                  value={settings.height ?? ''}
                  onChange={(e) => onChange({ height: handleNumberInput(e.target.value) })}
                  placeholder="1080"
                  className="font-mono text-xs tabular-nums"
                />
              </div>
            )}
          </div>

          {(settings.resizeMode === 'width' || settings.resizeMode === 'contain') && (
            <div className="flex flex-wrap gap-1">
              {WIDTH_PRESETS.filter((px) => px <= effectiveMaxDim).map((px) => (
                <button
                  key={px}
                  type="button"
                  onClick={() =>
                    onChange({
                      width: px,
                      ...(settings.resizeMode === 'contain' ? { height: px } : {}),
                    })
                  }
                  className={cn(
                    'rounded border px-2 py-0.5 font-mono text-[11px] tabular-nums transition-colors cursor-pointer',
                    settings.width === px
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  {px}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Fit / Fill / Pad / Stretch controls whenever both width & height apply */}
      {showBoxControls && (
        <div className="space-y-1.5">
          <Label className="text-xs font-normal text-muted-foreground">Scaling mode</Label>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Resize scaling mode">
            {FIT_MODE_OPTIONS.map(({ id, label, title, icon: Icon }) => {
              const selected =
                settings.resizeMode === 'exact' && !settings.lockAspectRatio
                  ? id === 'stretch'
                  : activeFitMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  title={title}
                  onClick={() => handleFitModeChange(id)}
                  aria-pressed={selected}
                  className={cn(
                    'inline-flex flex-col items-center justify-center gap-0.5 rounded-md border py-1.5 text-[10px] font-medium transition-colors cursor-pointer',
                    selected
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <Icon className="h-3 w-3" />
                  {label}
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-muted-foreground leading-snug">
            {activeFitMode === 'fit' && 'Preserves aspect ratio inside the frame with no cropping.'}
            {activeFitMode === 'fill' && 'Fills the exact frame and center-crops overflowing edges.'}
            {activeFitMode === 'pad' && 'Fits proportionally and pads empty edges using alpha or matte color.'}
            {activeFitMode === 'stretch' && 'Forces exact dimensions without preserving aspect ratio.'}
          </p>
        </div>
      )}

      {/* Live preview against sample queued image */}
      {sampleEffect && sampleSourceDims && (
        <div className="rounded-md border border-border bg-background/50 px-2.5 py-2 space-y-1 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">Preview output</span>
            <span className="font-mono tabular-nums text-foreground">
              {sampleSourceDims.width}×{sampleSourceDims.height} → {sampleEffect.outputWidth}×{sampleEffect.outputHeight} px
            </span>
          </div>
          {sampleEffect.willCrop && (
            <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
              Edges will be cropped to match target aspect ratio.
            </p>
          )}
          {sampleEffect.willPad && (
            <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
              Padding will be added around the image to match exact frame.
            </p>
          )}
          {sampleEffect.willStretch && (
            <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
              Image will be stretched (aspect ratio mismatch).
            </p>
          )}
          {settings.noUpscale &&
            !sampleEffect.willUpscale &&
            (targetW > sampleSourceDims.width || targetH > sampleSourceDims.height) &&
            !sampleEffect.willPad && (
              <p className="text-[10px] text-muted-foreground">
                No upscale active — source will stay within its original resolution.
              </p>
            )}
        </div>
      )}

      {/* Dimension / memory validation warning */}
      {isActive && (exceedsDimension || exceedsMemory) && (
        <div
          role="status"
          className={cn(
            'rp-fade-in flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11px] leading-snug',
            exceedsDimension
              ? 'border-destructive/40 bg-destructive/10 text-destructive'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
          )}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>
            {exceedsDimension
              ? `Target exceeds the ${effectiveMaxDim.toLocaleString()} px limit. Lower DPI or choose a smaller size.`
              : `Target buffer (~${formatBytes(estimatedTargetBytes)}) exceeds your ${settings.memoryLimitMb} MB memory limit. Lower DPI or raise the budget in Settings.`}
          </span>
        </div>
      )}

      {isActive && (
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <Label htmlFor="no-upscale-switch" className="text-xs font-normal text-foreground">
            Do not upscale smaller images
          </Label>
          <Switch
            id="no-upscale-switch"
            checked={settings.noUpscale}
            onCheckedChange={(checked) => onChange({ noUpscale: checked })}
          />
        </div>
      )}
    </section>
  );
}

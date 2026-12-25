import { useState } from 'react';
import { AlertTriangle, Check, Loader2, Play, Plus, Square, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { ResizePresetSection } from './ResizePresetSection';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { Separator } from './ui/separator';
import { Slider } from './ui/slider';
import { Switch } from './ui/switch';
import type {
  BatchSizeEstimate,
  ConversionPreset,
  ConversionSettings,
  FormatCategory,
  FormatDescriptor,
} from '../types/image';
import {
  assessMemoryUsage,
  clampMemoryLimitMb,
  formatBytes,
  formatEstimatedDelta,
  isValidHexColor,
  MAX_MEMORY_LIMIT_MB,
  MEMORY_LIMIT_STEP_MB,
  MIN_MEMORY_LIMIT_MB,
  validateConversionSettings,
} from '../lib/imageMath';
import { cn } from '../lib/utils';

interface SettingsPanelProps {
  settings: ConversionSettings;
  onChange: (patch: Partial<ConversionSettings>) => void;
  presets: ConversionPreset[];
  activePresetId: string | null;
  onApplyPreset: (preset: ConversionPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  writableFormats: FormatDescriptor[];
  maxDimension: number;
  queueCount: number;
  selectedCount?: number;
  peakEstimatedMemoryBytes?: number;
  batchEstimate?: BatchSizeEstimate | null;
  hasLargeStreamingFile?: boolean;
  sampleSourceDims?: { width: number; height: number } | null;
  isConverting: boolean;
  engineAvailable: boolean;
  onConvert: () => void;
  onCancel: () => void;
}

const CATEGORY_ORDER: { key: FormatCategory; label: string }[] = [
  { key: 'web', label: 'Web & modern' },
  { key: 'standard', label: 'Standard' },
  { key: 'print', label: 'Print & archival' },
  { key: 'specialized', label: 'Icons & specialized' },
];

const QUALITY_PRESETS = [
  { label: 'Small', value: 65 },
  { label: 'Balanced', value: 82 },
  { label: 'High', value: 92 },
  { label: 'Max', value: 100 },
];

const BACKGROUND_SWATCHES = ['#FFFFFF', '#000000', '#F1F5F9', '#0F172A'];

export function SettingsPanel({
  settings,
  onChange,
  presets,
  activePresetId,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  writableFormats,
  maxDimension,
  queueCount,
  selectedCount = 0,
  peakEstimatedMemoryBytes = 0,
  batchEstimate = null,
  hasLargeStreamingFile = false,
  sampleSourceDims = null,
  isConverting,
  engineAvailable,
  onConvert,
  onCancel,
}: SettingsPanelProps) {
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState('');

  const selectedFormat = writableFormats.find((f) => f.id === settings.outputFormat);
  const validationErrors = validateConversionSettings(settings, maxDimension);
  const effectiveCount = selectedCount > 0 ? selectedCount : queueCount;
  const canConvert = engineAvailable && effectiveCount > 0 && validationErrors.length === 0;
  const memoryRisk =
    peakEstimatedMemoryBytes > 0
      ? assessMemoryUsage(peakEstimatedMemoryBytes, settings.memoryLimitMb)
      : null;
  const parallelMemoryRisk =
    peakEstimatedMemoryBytes > 0 && settings.parallelWorkers > 1
      ? assessMemoryUsage(
          peakEstimatedMemoryBytes * settings.parallelWorkers,
          settings.memoryLimitMb
        )
      : null;

  const availablePresets = presets.filter((p) =>
    writableFormats.length === 0 || writableFormats.some((f) => f.id === p.settings.outputFormat)
  );

  const groupedFormats = CATEGORY_ORDER.map((group) => ({
    ...group,
    formats: writableFormats.filter((f) => f.category === group.key),
  })).filter((g) => g.formats.length > 0);

  const commitPreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setPresetName('');
    setSavingPreset(false);
  };

  return (
    <div className="flex h-full flex-col bg-card">
      <div className="flex-1 overflow-y-auto subtle-scroll p-4 space-y-3.5">
        {/* Saved Presets */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Presets</Label>
            {!savingPreset && (
              <button
                type="button"
                onClick={() => setSavingPreset(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                <Plus className="h-3 w-3" />
                Save current
              </button>
            )}
          </div>

          {savingPreset && (
            <div className="flex items-center gap-1.5">
              <Input
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitPreset();
                  if (e.key === 'Escape') {
                    setPresetName('');
                    setSavingPreset(false);
                  }
                }}
                placeholder="Preset name…"
                aria-label="New preset name"
                maxLength={32}
                autoFocus
                className="h-7 text-xs px-2"
              />
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="h-7 w-7 shrink-0"
                onClick={commitPreset}
                disabled={!presetName.trim()}
                aria-label="Save preset"
              >
                <Check className="h-3.5 w-3.5 text-lime-600 dark:text-lime-400" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="h-7 w-7 shrink-0"
                onClick={() => {
                  setPresetName('');
                  setSavingPreset(false);
                }}
                aria-label="Cancel saving preset"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {availablePresets.map((preset) => {
              const isActive = preset.id === activePresetId;
              return (
                <div
                  key={preset.id}
                  className={cn(
                    'inline-flex items-center rounded-md border text-[11px] font-medium transition-colors',
                    isActive
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onApplyPreset(preset)}
                    className="px-2 py-1 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-l-md"
                  >
                    {preset.name}
                  </button>
                  {!preset.builtIn && (
                    <button
                      type="button"
                      onClick={() => onDeletePreset(preset.id)}
                      aria-label={`Delete preset ${preset.name}`}
                      title={`Delete ${preset.name}`}
                      className="pr-1.5 pl-0.5 py-1 text-muted-foreground hover:text-destructive cursor-pointer rounded-r-md"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <Separator />

        {/* Output Format */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="output-format">Output format</Label>
            {selectedFormat && (
              <span className="font-mono text-[11px] uppercase text-muted-foreground">
                .{selectedFormat.extension}
              </span>
            )}
          </div>

          <Select
            value={settings.outputFormat}
            onValueChange={(value) => {
              const nextFmt = writableFormats.find((f) => f.id === value);
              onChange({
                outputFormat: value,
                lossless: nextFmt?.supportsLossless ? settings.lossless : false,
                preserveTransparency: nextFmt?.supportsAlpha ?? false,
              });
            }}
          >
            <SelectTrigger id="output-format">
              <SelectValue placeholder="Choose format" />
            </SelectTrigger>
            <SelectContent>
              {groupedFormats.map((group) => (
                <SelectGroup key={group.key}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.formats.map((fmt) => (
                    <SelectItem key={fmt.id} value={fmt.id}>
                      <span>{fmt.label}</span>
                      <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                        .{fmt.extension}
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>

          {selectedFormat && (
            <p className="text-xs text-muted-foreground leading-relaxed">
              {selectedFormat.description}
            </p>
          )}
        </section>

        <Separator />

        {/* Quality & Compression */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-foreground">Quality & compression</h2>

          {selectedFormat?.supportsLossless && selectedFormat.supportsLossyQuality && (
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="lossless-switch" className="text-xs font-normal text-foreground">
                  Lossless encoding
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Zero quality loss, larger files
                </p>
              </div>
              <Switch
                id="lossless-switch"
                checked={settings.lossless}
                onCheckedChange={(checked) => onChange({ lossless: checked })}
              />
            </div>
          )}

          {selectedFormat?.supportsLossyQuality && !settings.lossless && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="quality-slider">Quality</Label>
                <span className="font-mono text-xs tabular-nums font-medium text-foreground">
                  {settings.quality}%
                </span>
              </div>
              <Slider
                id="quality-slider"
                min={1}
                max={100}
                step={1}
                value={[settings.quality]}
                onValueChange={([value]) => onChange({ quality: value })}
                aria-label="Output image quality"
              />
              <div className="grid grid-cols-4 gap-1">
                {QUALITY_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChange({ quality: preset.value })}
                    className={cn(
                      'rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                      settings.quality === preset.value
                        ? 'border-primary bg-accent text-accent-foreground'
                        : 'border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedFormat?.supportsCompressionLevel && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="compression-slider">
                  {selectedFormat.id === 'tiff' ? 'LZW compression' : 'Compression level'}
                </Label>
                <span className="font-mono text-xs tabular-nums font-medium text-foreground">
                  {selectedFormat.id === 'tiff'
                    ? settings.compressionLevel >= 5
                      ? 'On'
                      : 'Off'
                    : settings.compressionLevel}
                </span>
              </div>
              <Slider
                id="compression-slider"
                min={0}
                max={9}
                step={1}
                value={[settings.compressionLevel]}
                onValueChange={([value]) => onChange({ compressionLevel: value })}
                aria-label="Compression level"
              />
              <p className="text-[11px] text-muted-foreground">
                {selectedFormat.id === 'png'
                  ? 'Lossless zlib effort (0 fastest, 9 smallest file).'
                  : 'Level 5+ enables lossless LZW compression for TIFF.'}
              </p>
            </div>
          )}

          {selectedFormat &&
            !selectedFormat.supportsLossyQuality &&
            !selectedFormat.supportsCompressionLevel && (
              <p className="text-xs text-muted-foreground">
                {selectedFormat.label} uses fixed format encoding with no quality slider.
              </p>
            )}
        </section>

        <Separator />

        {/* Transparency */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-foreground">Transparency</h2>
          {selectedFormat?.supportsAlpha ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="alpha-switch" className="text-xs font-normal text-foreground">
                  Preserve alpha channel
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Keep transparent pixels intact
                </p>
              </div>
              <Switch
                id="alpha-switch"
                checked={settings.preserveTransparency}
                onCheckedChange={(checked) => onChange({ preserveTransparency: checked })}
              />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {selectedFormat?.label ?? 'This format'} does not support transparency. Transparent regions will be flattened onto the color below.
            </p>
          )}

          {(!selectedFormat?.supportsAlpha || !settings.preserveTransparency) && (
            <div className="space-y-2">
              <Label htmlFor="bg-color-input">Matte background</Label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick matte background color"
                  value={isValidHexColor(settings.backgroundColor) ? settings.backgroundColor : '#FFFFFF'}
                  onChange={(e) => onChange({ backgroundColor: e.target.value.toUpperCase() })}
                  className="h-9 w-10 shrink-0 rounded-md border border-input bg-card p-1 cursor-pointer"
                />
                <Input
                  id="bg-color-input"
                  value={settings.backgroundColor}
                  onChange={(e) => onChange({ backgroundColor: e.target.value })}
                  className="font-mono text-xs uppercase"
                  placeholder="#FFFFFF"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {BACKGROUND_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChange({ backgroundColor: hex })}
                    aria-label={`Set background to ${hex}`}
                    className={cn(
                      'h-5 w-5 rounded border transition-transform cursor-pointer',
                      settings.backgroundColor.toUpperCase() === hex
                        ? 'border-primary ring-1 ring-primary scale-105'
                        : 'border-border'
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          )}
        </section>

        <Separator />

        {/* Resize */}
        <ResizePresetSection
          settings={settings}
          onChange={onChange}
          maxDimension={maxDimension}
          formatMaxDimension={selectedFormat?.maxDimension}
          sampleSourceDims={sampleSourceDims}
        />

        <Separator />

        {/* Output Options */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-foreground">Output options</h2>

          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="strip-meta-switch" className="text-xs font-normal text-foreground">
                Strip metadata
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Remove EXIF, GPS, and comments
              </p>
            </div>
            <Switch
              id="strip-meta-switch"
              checked={settings.stripMetadata}
              onCheckedChange={(checked) => onChange({ stripMetadata: checked })}
            />
          </div>

          {settings.stripMetadata && (
            <div className="rp-fade-in flex items-center justify-between gap-3 pl-3 border-l border-border">
              <div>
                <Label htmlFor="keep-icc-switch" className="text-xs font-normal text-foreground">
                  Keep ICC color profile
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Preserve P3, Adobe RGB &amp; sRGB
                </p>
              </div>
              <Switch
                id="keep-icc-switch"
                checked={settings.preserveColorProfile}
                onCheckedChange={(checked) => onChange({ preserveColorProfile: checked })}
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="skip-unchanged-switch" className="text-xs font-normal text-foreground">
                Avoid re-encoding unchanged
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Pass through same-format files
              </p>
            </div>
            <Switch
              id="skip-unchanged-switch"
              checked={settings.skipUnchanged}
              onCheckedChange={(checked) => onChange({ skipUnchanged: checked })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div className="space-y-1.5">
              <Label htmlFor="filename-prefix">Prefix</Label>
              <Input
                id="filename-prefix"
                value={settings.filenamePrefix}
                onChange={(e) => onChange({ filenamePrefix: e.target.value })}
                placeholder="e.g. web-"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="filename-suffix">Suffix</Label>
              <Input
                id="filename-suffix"
                value={settings.filenameSuffix}
                onChange={(e) => onChange({ filenameSuffix: e.target.value })}
                placeholder="e.g. -2x"
                className="h-8 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="zip-filename">ZIP archive name</Label>
            <Input
              id="zip-filename"
              value={settings.zipFilename}
              onChange={(e) => onChange({ zipFilename: e.target.value })}
              placeholder="rasterforge-converted.zip"
              className="h-8 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Parallel workers</Label>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {settings.parallelWorkers === 1 ? 'Single (low RAM)' : `${settings.parallelWorkers}× faster`}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1" role="group" aria-label="Parallel WebAssembly workers">
              {[1, 2, 3, 4].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => onChange({ parallelWorkers: count })}
                  aria-pressed={settings.parallelWorkers === count}
                  className={cn(
                    'rounded-md border px-2 py-1 font-mono text-[11px] font-medium tabular-nums transition-[background-color,border-color,color,transform] duration-150 active:scale-95 cursor-pointer',
                    settings.parallelWorkers === count
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  {count}
                </button>
              ))}
            </div>
            {hasLargeStreamingFile && settings.parallelWorkers > 1 && (
              <p className="text-[11px] text-muted-foreground leading-snug">
                Large files (96 MB+) auto-stream 1 at a time to keep RAM usage low.
              </p>
            )}
          </div>

          <Separator className="my-2" />

          {/* Adjustable WebAssembly Memory Limit */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="memory-limit-input">Memory limit</Label>
              <div className="flex items-center gap-1.5">
                <Input
                  id="memory-limit-input"
                  type="number"
                  min={MIN_MEMORY_LIMIT_MB}
                  max={MAX_MEMORY_LIMIT_MB}
                  step={MEMORY_LIMIT_STEP_MB}
                  value={settings.memoryLimitMb}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(parsed)) {
                      onChange({ memoryLimitMb: parsed });
                    }
                  }}
                  onBlur={() => {
                    onChange({ memoryLimitMb: clampMemoryLimitMb(settings.memoryLimitMb) });
                  }}
                  aria-label="Memory limit in megabytes"
                  className="h-7 w-[78px] px-2 text-right font-mono text-xs tabular-nums"
                />
                <span className="font-mono text-[11px] text-muted-foreground">MB</span>
              </div>
            </div>

            <Slider
              id="memory-limit-slider"
              min={MIN_MEMORY_LIMIT_MB}
              max={MAX_MEMORY_LIMIT_MB}
              step={MEMORY_LIMIT_STEP_MB}
              value={[clampMemoryLimitMb(settings.memoryLimitMb)]}
              onValueChange={([value]) => onChange({ memoryLimitMb: value })}
              aria-label="WebAssembly memory budget"
            />

            <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-muted-foreground">
              <span>{MIN_MEMORY_LIMIT_MB} MB</span>
              <span>
                {settings.memoryLimitMb >= 1024
                  ? `${(settings.memoryLimitMb / 1024).toFixed(settings.memoryLimitMb % 1024 === 0 ? 0 : 2)} GB budget`
                  : `${settings.memoryLimitMb} MB budget`}
              </span>
              <span>{MAX_MEMORY_LIMIT_MB / 1024} GB</span>
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Applied to ImageMagick WebAssembly resource limits. Actual memory available depends on your browser, device, and OS.
            </p>

            {(memoryRisk?.exceedsLimit || memoryRisk?.isNearLimit || parallelMemoryRisk?.exceedsLimit) && (
              <div
                role="status"
                className={cn(
                  'rp-fade-in flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11px] leading-snug',
                  memoryRisk?.exceedsLimit
                    ? 'border-destructive/40 bg-destructive/10 text-destructive'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                )}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>
                  {memoryRisk?.exceedsLimit
                    ? `Largest queued image may need ~${formatBytes(memoryRisk.estimatedBytes)}, exceeding your ${settings.memoryLimitMb} MB budget. Raise the limit or resize to avoid out-of-memory errors.`
                    : parallelMemoryRisk?.exceedsLimit
                      ? `Running ${settings.parallelWorkers} workers concurrently may exceed ${settings.memoryLimitMb} MB. Raster Forge will throttle concurrency automatically if needed.`
                      : `Largest queued image is estimated at ~${formatBytes(memoryRisk?.estimatedBytes ?? 0)}, nearing your ${settings.memoryLimitMb} MB budget.`}
                </span>
              </div>
            )}
          </div>
        </section>

        {validationErrors.length > 0 && (
          <div
            role="alert"
            className="rp-fade-in rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive space-y-1"
          >
            {validationErrors.map((err) => (
              <p key={err}>{err}</p>
            ))}
          </div>
        )}
      </div>

      {/* Anchored Convert Action + Pre-Batch Output Size Estimate */}
      <div className="shrink-0 border-t border-border bg-card p-4 space-y-2.5">
        {!isConverting && batchEstimate && batchEstimate.itemCount > 0 && (
          <div
            aria-label="Estimated batch output size"
            className="rounded-md border border-border bg-background/60 px-2.5 py-2 text-xs space-y-0.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">
                Est. output ({batchEstimate.itemCount} {batchEstimate.itemCount === 1 ? 'file' : 'files'})
              </span>
              {batchEstimate.allPassThrough ? (
                <span className="font-mono font-medium tabular-nums text-foreground">
                  {formatBytes(batchEstimate.totalInputBytes)} · Pass-through
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-mono font-medium tabular-nums">
                  <span className="text-foreground">~{formatBytes(batchEstimate.totalExpectedBytes)}</span>
                  <span
                    className={cn(
                      batchEstimate.deltaPercent <= -2
                        ? 'text-lime-700 dark:text-lime-400'
                        : batchEstimate.deltaPercent >= 5
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-muted-foreground'
                    )}
                  >
                    {formatEstimatedDelta(batchEstimate.deltaPercent)}
                  </span>
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-muted-foreground">
              <span>
                {batchEstimate.allPassThrough
                  ? 'Zero re-encode copy'
                  : `Range ~${formatBytes(batchEstimate.totalMinBytes)} – ${formatBytes(batchEstimate.totalMaxBytes)}`}
              </span>
              <span>from {formatBytes(batchEstimate.totalInputBytes)}</span>
            </div>
          </div>
        )}

        {isConverting ? (
          <Button
            key="cancel-btn"
            type="button"
            variant="destructive"
            className="w-full"
            size="lg"
            onClick={onCancel}
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Cancel conversion
          </Button>
        ) : (
          <Button
            key="convert-btn"
            type="button"
            className="w-full"
            size="lg"
            onClick={onConvert}
            disabled={!canConvert}
          >
            {!engineAvailable ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            {queueCount === 0
              ? 'Add images to convert'
              : selectedCount > 0
                ? `Convert ${selectedCount} selected to ${(selectedFormat?.label ?? settings.outputFormat).toUpperCase()}`
                : `Convert ${queueCount} image${queueCount === 1 ? '' : 's'} to ${(selectedFormat?.label ?? settings.outputFormat).toUpperCase()}`}
          </Button>
        )}
      </div>
    </div>
  );
}

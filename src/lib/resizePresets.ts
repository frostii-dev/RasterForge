export type ResizeCategory = 'print' | 'photo' | 'screen' | 'social' | 'custom';
export type ResizeOrientation = 'portrait' | 'landscape';
export type ResizeFitMode = 'fit' | 'fill' | 'pad' | 'stretch';
export type ResizePresetUnit = 'mm' | 'px' | 'ratio';

export interface ResizePresetDefinition {
  id: string;
  label: string;
  category: Exclude<ResizeCategory, 'custom'>;
  group: string;
  unit: ResizePresetUnit;
  /** Width in mm (unit='mm'), px (unit='px'), or ratio antecedent (unit='ratio'). Always stored in default orientation. */
  width: number;
  /** Height in mm (unit='mm'), px (unit='px'), or ratio consequent (unit='ratio'). Always stored in default orientation. */
  height: number;
  defaultOrientation: ResizeOrientation;
  /** True for non-ISO special sizes such as F4 (210 × 330 mm). */
  isNonStandard?: boolean;
  /** Optional clarifying note shown in the dropdown and detail line. */
  note?: string;
  /** Extra search terms (e.g. aliases like "1080p", "folio", "postcard"). */
  keywords?: string[];
}

export const RESIZE_CATEGORIES: { id: ResizeCategory; label: string }[] = [
  { id: 'print', label: 'Printing' },
  { id: 'photo', label: 'Photography' },
  { id: 'screen', label: 'Screen' },
  { id: 'social', label: 'Social Media' },
  { id: 'custom', label: 'Custom' },
];

export const COMMON_DPI_OPTIONS = [72, 96, 150, 300, 600] as const;
export const MIN_DPI = 1;
export const MAX_DPI = 2400;
export const DEFAULT_DPI = 300;
export const DEFAULT_RATIO_LONG_EDGE_PX = 2400;

export const RESIZE_PRESETS: ResizePresetDefinition[] = [
  // ── 1. Printing: ISO A-series (A0–A10) ─────────────────────────────────
  { id: 'print-a0', label: 'A0', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 841, height: 1189, defaultOrientation: 'portrait', keywords: ['iso', 'poster'] },
  { id: 'print-a1', label: 'A1', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 594, height: 841, defaultOrientation: 'portrait', keywords: ['iso', 'poster'] },
  { id: 'print-a2', label: 'A2', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 420, height: 594, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-a3', label: 'A3', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 297, height: 420, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-a4', label: 'A4', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 210, height: 297, defaultOrientation: 'portrait', keywords: ['iso', 'document'] },
  { id: 'print-a5', label: 'A5', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 148, height: 210, defaultOrientation: 'portrait', keywords: ['iso', 'flyer'] },
  { id: 'print-a6', label: 'A6', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 105, height: 148, defaultOrientation: 'portrait', keywords: ['iso', 'postcard'] },
  { id: 'print-a7', label: 'A7', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 74, height: 105, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-a8', label: 'A8', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 52, height: 74, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-a9', label: 'A9', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 37, height: 52, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-a10', label: 'A10', category: 'print', group: 'ISO A-Series', unit: 'mm', width: 26, height: 37, defaultOrientation: 'portrait', keywords: ['iso'] },

  // ── 1. Printing: ISO B-series (B0–B10) ─────────────────────────────────
  { id: 'print-b0', label: 'B0', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 1000, height: 1414, defaultOrientation: 'portrait', keywords: ['iso', 'poster'] },
  { id: 'print-b1', label: 'B1', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 707, height: 1000, defaultOrientation: 'portrait', keywords: ['iso', 'poster'] },
  { id: 'print-b2', label: 'B2', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 500, height: 707, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-b3', label: 'B3', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 353, height: 500, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-b4', label: 'B4', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 250, height: 353, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-b5', label: 'B5', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 176, height: 250, defaultOrientation: 'portrait', keywords: ['iso', 'book'] },
  { id: 'print-b6', label: 'B6', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 125, height: 176, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-b7', label: 'B7', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 88, height: 125, defaultOrientation: 'portrait', keywords: ['iso', 'passport'] },
  { id: 'print-b8', label: 'B8', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 62, height: 88, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-b9', label: 'B9', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 44, height: 62, defaultOrientation: 'portrait', keywords: ['iso'] },
  { id: 'print-b10', label: 'B10', category: 'print', group: 'ISO B-Series', unit: 'mm', width: 31, height: 44, defaultOrientation: 'portrait', keywords: ['iso'] },

  // ── 1. Printing: ISO C-Series Envelopes ────────────────────────────────
  { id: 'print-c3', label: 'C3 Envelope', category: 'print', group: 'ISO C-Series Envelopes', unit: 'mm', width: 324, height: 458, defaultOrientation: 'portrait', keywords: ['envelope', 'iso'] },
  { id: 'print-c4', label: 'C4 Envelope', category: 'print', group: 'ISO C-Series Envelopes', unit: 'mm', width: 229, height: 324, defaultOrientation: 'portrait', keywords: ['envelope', 'iso'] },
  { id: 'print-c5', label: 'C5 Envelope', category: 'print', group: 'ISO C-Series Envelopes', unit: 'mm', width: 162, height: 229, defaultOrientation: 'portrait', keywords: ['envelope', 'iso'] },
  { id: 'print-c6', label: 'C6 Envelope', category: 'print', group: 'ISO C-Series Envelopes', unit: 'mm', width: 114, height: 162, defaultOrientation: 'portrait', keywords: ['envelope', 'iso'] },
  { id: 'print-c7', label: 'C7 Envelope', category: 'print', group: 'ISO C-Series Envelopes', unit: 'mm', width: 81, height: 114, defaultOrientation: 'portrait', keywords: ['envelope', 'iso'] },
  { id: 'print-dl', label: 'DL Envelope', category: 'print', group: 'ISO C-Series Envelopes', unit: 'mm', width: 110, height: 220, defaultOrientation: 'portrait', keywords: ['envelope', 'iso', 'dimension lengthwise'] },

  // ── 1. Printing: Special / Non-standard ────────────────────────────────
  {
    id: 'print-f4',
    label: 'F4',
    category: 'print',
    group: 'Special / Non-standard',
    unit: 'mm',
    width: 210,
    height: 330,
    defaultOrientation: 'portrait',
    isNonStandard: true,
    note: 'Special non-standard folio size (210 × 330 mm), not an ISO A-series size.',
    keywords: ['folio', 'foolscap', 'non-standard', 'special', 'indonesia', 'f4'],
  },

  // ── 1. Printing: US Paper Sizes ────────────────────────────────────────
  { id: 'print-us-letter', label: 'US Letter', category: 'print', group: 'US Paper Sizes', unit: 'mm', width: 215.9, height: 279.4, defaultOrientation: 'portrait', note: '8.5 × 11 in', keywords: ['ansi', 'us', 'letter'] },
  { id: 'print-us-legal', label: 'US Legal', category: 'print', group: 'US Paper Sizes', unit: 'mm', width: 215.9, height: 355.6, defaultOrientation: 'portrait', note: '8.5 × 14 in', keywords: ['ansi', 'us', 'legal'] },
  { id: 'print-us-executive', label: 'US Executive', category: 'print', group: 'US Paper Sizes', unit: 'mm', width: 184.15, height: 266.7, defaultOrientation: 'portrait', note: '7.25 × 10.5 in', keywords: ['ansi', 'us', 'executive'] },
  { id: 'print-us-tabloid', label: 'US Tabloid', category: 'print', group: 'US Paper Sizes', unit: 'mm', width: 279.4, height: 431.8, defaultOrientation: 'portrait', note: '11 × 17 in (portrait)', keywords: ['ansi', 'us', 'tabloid', 'b'] },
  { id: 'print-us-ledger', label: 'US Ledger', category: 'print', group: 'US Paper Sizes', unit: 'mm', width: 431.8, height: 279.4, defaultOrientation: 'landscape', note: '17 × 11 in (landscape)', keywords: ['ansi', 'us', 'ledger', 'b'] },

  // ── 1. Printing: Japanese Paper Sizes (JIS) ────────────────────────────
  { id: 'print-jis-b4', label: 'JIS B4', category: 'print', group: 'Japanese Paper (JIS)', unit: 'mm', width: 257, height: 364, defaultOrientation: 'portrait', note: 'Japanese JIS standard', keywords: ['japan', 'jis', 'b4'] },
  { id: 'print-jis-b5', label: 'JIS B5', category: 'print', group: 'Japanese Paper (JIS)', unit: 'mm', width: 182, height: 257, defaultOrientation: 'portrait', note: 'Japanese JIS standard', keywords: ['japan', 'jis', 'b5', 'notebook'] },
  { id: 'print-jis-b6', label: 'JIS B6', category: 'print', group: 'Japanese Paper (JIS)', unit: 'mm', width: 128, height: 182, defaultOrientation: 'portrait', note: 'Japanese JIS standard', keywords: ['japan', 'jis', 'b6'] },
  { id: 'print-jis-hagaki', label: 'Hagaki (Postcard)', category: 'print', group: 'Japanese Paper (JIS)', unit: 'mm', width: 100, height: 148, defaultOrientation: 'portrait', note: 'Japanese postcard', keywords: ['japan', 'postcard', 'hagaki'] },

  // ── 2. Photography: Photo Prints (mm) ──────────────────────────────────
  { id: 'photo-3r', label: '3R', category: 'photo', group: 'Photo Prints', unit: 'mm', width: 89, height: 127, defaultOrientation: 'portrait', note: '3.5 × 5 in', keywords: ['print', 'photo', '3x5'] },
  { id: 'photo-4r', label: '4R', category: 'photo', group: 'Photo Prints', unit: 'mm', width: 102, height: 152, defaultOrientation: 'portrait', note: '4 × 6 in', keywords: ['print', 'photo', '4x6', 'postcard'] },
  { id: 'photo-5r', label: '5R', category: 'photo', group: 'Photo Prints', unit: 'mm', width: 127, height: 178, defaultOrientation: 'portrait', note: '5 × 7 in', keywords: ['print', 'photo', '5x7'] },
  { id: 'photo-6r', label: '6R', category: 'photo', group: 'Photo Prints', unit: 'mm', width: 152, height: 203, defaultOrientation: 'portrait', note: '6 × 8 in', keywords: ['print', 'photo', '6x8'] },
  { id: 'photo-8r', label: '8R', category: 'photo', group: 'Photo Prints', unit: 'mm', width: 203, height: 254, defaultOrientation: 'portrait', note: '8 × 10 in', keywords: ['print', 'photo', '8x10'] },
  { id: 'photo-10r', label: '10R', category: 'photo', group: 'Photo Prints', unit: 'mm', width: 254, height: 305, defaultOrientation: 'portrait', note: '10 × 12 in', keywords: ['print', 'photo', '10x12'] },
  { id: 'photo-square-100', label: 'Square Photo', category: 'photo', group: 'Photo Prints', unit: 'mm', width: 100, height: 100, defaultOrientation: 'portrait', note: '100 × 100 mm', keywords: ['print', 'photo', 'square'] },

  // ── 2. Photography: Common Aspect Ratios ───────────────────────────────
  { id: 'photo-ratio-1-1', label: '1:1 Square', category: 'photo', group: 'Aspect Ratios', unit: 'ratio', width: 1, height: 1, defaultOrientation: 'portrait', keywords: ['aspect', 'ratio', 'square'] },
  { id: 'photo-ratio-3-2', label: '3:2 Classic 35mm', category: 'photo', group: 'Aspect Ratios', unit: 'ratio', width: 3, height: 2, defaultOrientation: 'landscape', keywords: ['aspect', 'ratio', 'dslr', '35mm'] },
  { id: 'photo-ratio-4-3', label: '4:3 Standard', category: 'photo', group: 'Aspect Ratios', unit: 'ratio', width: 4, height: 3, defaultOrientation: 'landscape', keywords: ['aspect', 'ratio', 'micro four thirds'] },
  { id: 'photo-ratio-5-4', label: '5:4 Medium Format', category: 'photo', group: 'Aspect Ratios', unit: 'ratio', width: 5, height: 4, defaultOrientation: 'landscape', keywords: ['aspect', 'ratio', '8x10'] },
  { id: 'photo-ratio-16-9', label: '16:9 Widescreen', category: 'photo', group: 'Aspect Ratios', unit: 'ratio', width: 16, height: 9, defaultOrientation: 'landscape', keywords: ['aspect', 'ratio', 'wide'] },

  // ── 3. Screen: HD & Full HD ────────────────────────────────────────────
  { id: 'screen-hd', label: 'HD (720p)', category: 'screen', group: 'HD & Full HD', unit: 'px', width: 1280, height: 720, defaultOrientation: 'landscape', keywords: ['hd', '720p', '16:9'] },
  { id: 'screen-wxga', label: 'WXGA Laptop', category: 'screen', group: 'HD & Full HD', unit: 'px', width: 1366, height: 768, defaultOrientation: 'landscape', keywords: ['laptop', 'wxga'] },
  { id: 'screen-fhd', label: 'Full HD (1080p)', category: 'screen', group: 'HD & Full HD', unit: 'px', width: 1920, height: 1080, defaultOrientation: 'landscape', keywords: ['fhd', '1080p', '16:9'] },

  // ── 3. Screen: QHD & 4K ────────────────────────────────────────────────
  { id: 'screen-qhd', label: 'QHD (1440p)', category: 'screen', group: 'QHD & 4K', unit: 'px', width: 2560, height: 1440, defaultOrientation: 'landscape', keywords: ['qhd', '2k', '1440p'] },
  { id: 'screen-4k', label: '4K UHD (2160p)', category: 'screen', group: 'QHD & 4K', unit: 'px', width: 3840, height: 2160, defaultOrientation: 'landscape', keywords: ['4k', 'uhd', '2160p'] },

  // ── 3. Screen: Ultrawide ───────────────────────────────────────────────
  { id: 'screen-uw-fhd', label: 'Ultrawide FHD', category: 'screen', group: 'Ultrawide', unit: 'px', width: 2560, height: 1080, defaultOrientation: 'landscape', keywords: ['ultrawide', '21:9'] },
  { id: 'screen-uw-qhd', label: 'Ultrawide QHD', category: 'screen', group: 'Ultrawide', unit: 'px', width: 3440, height: 1440, defaultOrientation: 'landscape', keywords: ['ultrawide', '21:9', 'uwqhd'] },
  { id: 'screen-uw-5k', label: 'Ultrawide 5K2K', category: 'screen', group: 'Ultrawide', unit: 'px', width: 5120, height: 2160, defaultOrientation: 'landscape', keywords: ['ultrawide', '21:9', '5k2k'] },

  // ── 3. Screen: Mobile & Tablet ─────────────────────────────────────────
  { id: 'screen-phone-compact', label: 'Smartphone Compact', category: 'screen', group: 'Mobile', unit: 'px', width: 1170, height: 2532, defaultOrientation: 'portrait', keywords: ['mobile', 'phone', 'iphone'] },
  { id: 'screen-phone-fhd', label: 'Smartphone FHD+', category: 'screen', group: 'Mobile', unit: 'px', width: 1080, height: 2400, defaultOrientation: 'portrait', keywords: ['mobile', 'phone', 'android'] },
  { id: 'screen-phone-qhd', label: 'Smartphone QHD+', category: 'screen', group: 'Mobile', unit: 'px', width: 1440, height: 3200, defaultOrientation: 'portrait', keywords: ['mobile', 'phone', 'android'] },
  { id: 'screen-tablet-std', label: 'Tablet Standard', category: 'screen', group: 'Tablet', unit: 'px', width: 1620, height: 2160, defaultOrientation: 'portrait', keywords: ['tablet', 'ipad'] },
  { id: 'screen-tablet-pro', label: 'Tablet Pro', category: 'screen', group: 'Tablet', unit: 'px', width: 2048, height: 2732, defaultOrientation: 'portrait', keywords: ['tablet', 'ipad pro'] },
  { id: 'screen-tablet-wide', label: 'Tablet Widescreen', category: 'screen', group: 'Tablet', unit: 'px', width: 2560, height: 1600, defaultOrientation: 'landscape', keywords: ['tablet', 'android', '16:10'] },

  // ── 3. Social Media ────────────────────────────────────────────────────
  { id: 'social-square', label: 'Square Post', category: 'social', group: 'Social Media', unit: 'px', width: 1080, height: 1080, defaultOrientation: 'portrait', note: '1:1 feed post', keywords: ['instagram', 'facebook', 'linkedin', 'square'] },
  { id: 'social-portrait', label: 'Portrait Post', category: 'social', group: 'Social Media', unit: 'px', width: 1080, height: 1350, defaultOrientation: 'portrait', note: '4:5 vertical post', keywords: ['instagram', 'portrait', '4:5'] },
  { id: 'social-story', label: 'Story / Reel', category: 'social', group: 'Social Media', unit: 'px', width: 1080, height: 1920, defaultOrientation: 'portrait', note: '9:16 vertical', keywords: ['instagram', 'tiktok', 'youtube shorts', 'story', 'reel'] },
  { id: 'social-landscape', label: 'Landscape Post', category: 'social', group: 'Social Media', unit: 'px', width: 1920, height: 1080, defaultOrientation: 'landscape', note: '16:9 horizontal / thumbnail', keywords: ['youtube', 'twitter', 'x', 'facebook', 'landscape'] },
];

export const RESIZE_PRESETS_BY_ID = new Map<string, ResizePresetDefinition>(
  RESIZE_PRESETS.map((preset) => [preset.id, preset])
);

export function getResizePresetById(id: string | null | undefined): ResizePresetDefinition | undefined {
  if (!id) return undefined;
  return RESIZE_PRESETS_BY_ID.get(id);
}

export function getPresetsByCategory(
  category: Exclude<ResizeCategory, 'custom'>
): ResizePresetDefinition[] {
  return RESIZE_PRESETS.filter((preset) => preset.category === category);
}

export function filterResizePresets(
  presets: ResizePresetDefinition[],
  query: string
): ResizePresetDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return presets;
  return presets.filter((preset) => {
    const dimText =
      preset.unit === 'mm'
        ? `${preset.width}x${preset.height} ${preset.width}×${preset.height} mm`
        : preset.unit === 'px'
          ? `${preset.width}x${preset.height} ${preset.width}×${preset.height} px`
          : `${preset.width}:${preset.height}`;
    const haystack = [
      preset.label,
      preset.group,
      preset.note ?? '',
      preset.isNonStandard ? 'non-standard special' : '',
      dimText,
      ...(preset.keywords ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function clampDpi(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DPI;
  return Math.max(MIN_DPI, Math.min(MAX_DPI, Math.round(value)));
}

/**
 * Converts a physical length in millimeters to integer pixels at the given DPI.
 * Formula: pixels = (millimeters / 25.4) × DPI
 */
export function mmToPx(millimeters: number, dpi: number): number {
  const safeDpi = clampDpi(dpi);
  return Math.max(1, Math.round((millimeters / 25.4) * safeDpi));
}

export function formatMm(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function isSquarePreset(preset: ResizePresetDefinition): boolean {
  return preset.width === preset.height;
}

export interface ResolvedPresetDimensions {
  widthPx: number;
  heightPx: number;
  physicalWidthMm?: number;
  physicalHeightMm?: number;
  aspectRatioLabel: string;
}

export function resolvePresetDimensions(
  preset: ResizePresetDefinition,
  orientation: ResizeOrientation,
  dpi: number,
  ratioLongEdgePx = DEFAULT_RATIO_LONG_EDGE_PX
): ResolvedPresetDimensions {
  const shouldSwap = !isSquarePreset(preset) && orientation !== preset.defaultOrientation;
  const rawW = shouldSwap ? preset.height : preset.width;
  const rawH = shouldSwap ? preset.width : preset.height;

  const gcd = (a: number, b: number): number => {
    let x = Math.round(Math.abs(a) * 100);
    let y = Math.round(Math.abs(b) * 100);
    while (y !== 0) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x || 1;
  };

  if (preset.unit === 'mm') {
    const safeDpi = clampDpi(dpi);
    const widthPx = mmToPx(rawW, safeDpi);
    const heightPx = mmToPx(rawH, safeDpi);
    const aspect = rawW / rawH;
    return {
      widthPx,
      heightPx,
      physicalWidthMm: rawW,
      physicalHeightMm: rawH,
      aspectRatioLabel: aspect >= 1 ? `${aspect.toFixed(2)}:1` : `1:${(1 / aspect).toFixed(2)}`,
    };
  }

  if (preset.unit === 'ratio') {
    const safeLong = Math.max(1, Math.round(ratioLongEdgePx));
    const maxSide = Math.max(rawW, rawH);
    const scale = safeLong / maxSide;
    const widthPx = Math.max(1, Math.round(rawW * scale));
    const heightPx = Math.max(1, Math.round(rawH * scale));
    return {
      widthPx,
      heightPx,
      aspectRatioLabel: `${rawW}:${rawH}`,
    };
  }

  // Digital pixel preset: DPI does not alter intrinsic pixel dimensions.
  const div = gcd(rawW, rawH);
  const rw = Math.round((rawW * 100) / div);
  const rh = Math.round((rawH * 100) / div);
  const ratioLabel =
    rw <= 32 && rh <= 32
      ? `${rw}:${rh}`
      : `${(rawW / rawH).toFixed(2)}:1`;

  return {
    widthPx: Math.round(rawW),
    heightPx: Math.round(rawH),
    aspectRatioLabel: ratioLabel,
  };
}

export interface ResizeEffectAssessment {
  outputWidth: number;
  outputHeight: number;
  willCrop: boolean;
  willPad: boolean;
  willStretch: boolean;
  willUpscale: boolean;
  aspectMismatch: boolean;
}

/**
 * Predicts exact output dimensions and geometric effects (crop, pad, stretch, upscale)
 * for a source image resized into a target W×H box using the chosen fit mode.
 */
export function assessResizeEffect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  fitMode: ResizeFitMode,
  noUpscale: boolean,
  maxDimension?: number
): ResizeEffectAssessment {
  const srcW = Math.max(1, Math.round(sourceWidth));
  const srcH = Math.max(1, Math.round(sourceHeight));
  let tgtW = Math.max(1, Math.round(targetWidth));
  let tgtH = Math.max(1, Math.round(targetHeight));

  if (maxDimension && maxDimension > 0 && (tgtW > maxDimension || tgtH > maxDimension)) {
    const clampScale = Math.min(maxDimension / tgtW, maxDimension / tgtH);
    tgtW = Math.max(1, Math.round(tgtW * clampScale));
    tgtH = Math.max(1, Math.round(tgtH * clampScale));
  }

  const srcRatio = srcW / srcH;
  const tgtRatio = tgtW / tgtH;
  const aspectMismatch = Math.abs(srcRatio - tgtRatio) / Math.max(srcRatio, tgtRatio) > 0.01;

  if (fitMode === 'stretch') {
    const outW = noUpscale ? Math.min(srcW, tgtW) : tgtW;
    const outH = noUpscale ? Math.min(srcH, tgtH) : tgtH;
    return {
      outputWidth: outW,
      outputHeight: outH,
      willCrop: false,
      willPad: false,
      willStretch: aspectMismatch && !(noUpscale && outW === srcW && outH === srcH),
      willUpscale: !noUpscale && (tgtW > srcW || tgtH > srcH),
      aspectMismatch,
    };
  }

  if (fitMode === 'fill') {
    if (noUpscale && (srcW < tgtW || srcH < tgtH)) {
      let cropW = srcW;
      let cropH = srcH;
      if (srcRatio > tgtRatio) {
        cropW = Math.max(1, Math.round(srcH * tgtRatio));
      } else if (srcRatio < tgtRatio) {
        cropH = Math.max(1, Math.round(srcW / tgtRatio));
      }
      return {
        outputWidth: cropW,
        outputHeight: cropH,
        willCrop: aspectMismatch,
        willPad: false,
        willStretch: false,
        willUpscale: false,
        aspectMismatch,
      };
    }
    return {
      outputWidth: tgtW,
      outputHeight: tgtH,
      willCrop: aspectMismatch,
      willPad: false,
      willStretch: false,
      willUpscale: tgtW > srcW || tgtH > srcH,
      aspectMismatch,
    };
  }

  if (fitMode === 'pad') {
    const scale = Math.min(tgtW / srcW, tgtH / srcH);
    const effectiveScale = noUpscale ? Math.min(scale, 1) : scale;
    const scaledW = Math.round(srcW * effectiveScale);
    const scaledH = Math.round(srcH * effectiveScale);
    return {
      outputWidth: tgtW,
      outputHeight: tgtH,
      willCrop: false,
      willPad: scaledW < tgtW || scaledH < tgtH,
      willStretch: false,
      willUpscale: !noUpscale && scale > 1,
      aspectMismatch,
    };
  }

  // 'fit' (proportional contain, no crop, no padding)
  const scale = Math.min(tgtW / srcW, tgtH / srcH);
  const effectiveScale = noUpscale ? Math.min(scale, 1) : scale;
  return {
    outputWidth: Math.max(1, Math.round(srcW * effectiveScale)),
    outputHeight: Math.max(1, Math.round(srcH * effectiveScale)),
    willCrop: false,
    willPad: false,
    willStretch: false,
    willUpscale: !noUpscale && scale > 1,
    aspectMismatch,
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBytes,
  calculateSavings,
  extractFileStem,
  sanitizeFilenameSegment,
  sanitizeRelativeDir,
  buildZipEntryPath,
  buildOutputFilename,
  sanitizeZipFilename,
  deduplicateFilenames,
  calculateAspectDimensions,
  validateConversionSettings,
  shouldSkipRecompression,
  areSettingsEqual,
  clampMemoryLimitMb,
  estimateImageMemoryBytes,
  assessMemoryUsage,
  isLargeFileStreamingCandidate,
  LARGE_FILE_STREAM_THRESHOLD_BYTES,
  MAX_UPLOAD_BYTES,
  MIN_MEMORY_LIMIT_MB,
  MAX_MEMORY_LIMIT_MB,
  BUILT_IN_PRESETS,
  DEFAULT_CONVERSION_SETTINGS,
} from './imageMath';

test('formatBytes formats byte sizes cleanly', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1024), '1 KB');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(2 * 1024 * 1024), '2 MB');
  assert.equal(formatBytes(12.34 * 1024 * 1024), '12.3 MB');
});

test('calculateSavings reports reductions, increases, and unchanged sizes', () => {
  const saved = calculateSavings(1000, 250);
  assert.equal(saved.isSmaller, true);
  assert.equal(saved.label, '-75%');

  const larger = calculateSavings(1000, 1450);
  assert.equal(larger.isSmaller, false);
  assert.equal(larger.isSame, false);
  assert.equal(larger.label, '+45%');

  const same = calculateSavings(1000, 1000);
  assert.equal(same.isSame, true);
  assert.equal(same.label, '0%');
});

test('extractFileStem and sanitizeFilenameSegment handle tricky names', () => {
  assert.equal(extractFileStem('photo.vacation.JPG'), 'photo.vacation');
  assert.equal(extractFileStem('/Users/demo/shot.png'), 'shot');
  assert.equal(extractFileStem('noextension'), 'noextension');
  assert.equal(sanitizeFilenameSegment('../secret:name?.png'), '_secret_name_.png');
  assert.equal(sanitizeFilenameSegment('   '), 'image');
});

test('sanitizeRelativeDir and buildZipEntryPath strip traversal and normalize slashes', () => {
  assert.equal(sanitizeRelativeDir('../photos\\2026/./summer/'), 'photos/2026/summer');
  assert.equal(sanitizeRelativeDir('  /.. / . '), '');
  assert.equal(buildZipEntryPath('photos/trip', 'lake.webp'), 'photos/trip/lake.webp');
  assert.equal(buildZipEntryPath('', 'lake.webp'), 'lake.webp');
});

test('buildOutputFilename replaces extension and appends prefix/suffix once', () => {
  assert.equal(buildOutputFilename('alpine-lake', 'webp'), 'alpine-lake.webp');
  assert.equal(buildOutputFilename('alpine-lake', '.AVIF', '-web'), 'alpine-lake-web.avif');
  assert.equal(buildOutputFilename('alpine-lake-web', 'avif', '-web'), 'alpine-lake-web.avif');
  assert.equal(buildOutputFilename('hero', 'webp', '-2x', 'blog-'), 'blog-hero-2x.webp');
  assert.equal(buildOutputFilename('blog-hero-2x', 'webp', '-2x', 'blog-'), 'blog-hero-2x.webp');
});

test('sanitizeZipFilename normalizes extension and strips unsafe chars', () => {
  assert.equal(sanitizeZipFilename('campaign:2026'), 'campaign_2026.zip');
  assert.equal(sanitizeZipFilename('assets.ZIP'), 'assets.zip');
  assert.match(sanitizeZipFilename('   '), /^rasterforge-converted-\d{4}-\d{2}-\d{2}\.zip$/);
});

test('deduplicateFilenames prevents ZIP collisions including nested folder paths', () => {
  assert.deepEqual(
    deduplicateFilenames(['hero.webp', 'Hero.webp', 'hero.webp', 'hero (2).webp']),
    ['hero.webp', 'Hero (2).webp', 'hero (3).webp', 'hero (2) (2).webp']
  );
  assert.deepEqual(
    deduplicateFilenames(['v1.2/banner.webp', 'v1.2/banner.webp', 'v1.2/readme', 'v1.2/readme']),
    ['v1.2/banner.webp', 'v1.2/banner (2).webp', 'v1.2/readme', 'v1.2/readme (2)']
  );
});

test('calculateAspectDimensions preserves aspect ratio and respects noUpscale and maxDimension', () => {
  assert.deepEqual(
    calculateAspectDimensions(2000, 1000, 'width', 1000, null, { noUpscale: true }),
    { width: 1000, height: 500 }
  );
  assert.deepEqual(
    calculateAspectDimensions(800, 600, 'width', 1600, null, { noUpscale: true }),
    { width: 800, height: 600 }
  );
  assert.deepEqual(
    calculateAspectDimensions(800, 600, 'width', 1600, null, { noUpscale: false }),
    { width: 1600, height: 1200 }
  );
  assert.deepEqual(
    calculateAspectDimensions(1600, 1200, 'contain', 500, 500, { noUpscale: true }),
    { width: 500, height: 375 }
  );
  assert.deepEqual(
    calculateAspectDimensions(1600, 800, 'exact', 500, 500, { lockAspectRatio: false }),
    { width: 500, height: 500 }
  );
  assert.deepEqual(
    calculateAspectDimensions(1024, 512, 'none', null, null, { maxDimension: 256 }),
    { width: 256, height: 128 }
  );
});

test('validateConversionSettings flags invalid bounds and colors', () => {
  assert.deepEqual(validateConversionSettings(DEFAULT_CONVERSION_SETTINGS), []);

  const invalid = {
    ...DEFAULT_CONVERSION_SETTINGS,
    quality: 140,
    resizeMode: 'width' as const,
    width: 0,
    preserveTransparency: false,
    backgroundColor: 'white',
    parallelWorkers: 8,
    memoryLimitMb: 64,
  };
  const errors = validateConversionSettings(invalid);
  assert.equal(errors.length, 5);
});

test('memory budget helpers enforce upload caps, clamping, and working-memory requirements', () => {
  assert.equal(MAX_UPLOAD_BYTES, 1024 * 1024 * 1024);
  assert.equal(clampMemoryLimitMb(10), MIN_MEMORY_LIMIT_MB);
  assert.equal(clampMemoryLimitMb(99999), MAX_MEMORY_LIMIT_MB);
  assert.equal(clampMemoryLimitMb(1020), 1024);

  const huge = estimateImageMemoryBytes(40 * 1024 * 1024, {
    format: 'tiff',
    mimeType: 'image/tiff',
    width: 12000,
    height: 8000,
    hasAlpha: true,
    colorSpace: 'sRGB',
    bitDepth: 8,
    frameCount: 1,
  });
  assert.ok(huge > 40 * 1024 * 1024);
  assert.equal(assessMemoryUsage(huge, 512).exceedsLimit, true);
  assert.equal(assessMemoryUsage(huge, 2048).exceedsLimit, false);
  assert.equal(estimateImageMemoryBytes(0), 32 * 1024 * 1024);
});

test('shouldSkipRecompression detects unchanged pass-through conversions', () => {
  const inspection = {
    format: 'jpeg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 800,
    hasAlpha: false,
    colorSpace: 'sRGB',
    bitDepth: 8,
    frameCount: 1,
  };
  assert.equal(
    shouldSkipRecompression(inspection, {
      ...DEFAULT_CONVERSION_SETTINGS,
      outputFormat: 'jpg',
      skipUnchanged: true,
      stripMetadata: false,
    }),
    true
  );
  assert.equal(
    shouldSkipRecompression(inspection, {
      ...DEFAULT_CONVERSION_SETTINGS,
      outputFormat: 'jpg',
      skipUnchanged: true,
      stripMetadata: true,
    }),
    false
  );
  assert.equal(
    shouldSkipRecompression(inspection, {
      ...DEFAULT_CONVERSION_SETTINGS,
      outputFormat: 'webp',
      skipUnchanged: true,
      stripMetadata: false,
    }),
    false
  );
});

test('areSettingsEqual matches presets case-insensitively on hex colors', () => {
  const base = BUILT_IN_PRESETS[3].settings;
  assert.equal(areSettingsEqual(base, { ...base, backgroundColor: '#ffffff' }), true);
  assert.equal(areSettingsEqual(base, { ...base, quality: base.quality - 5 }), false);
});

test('isLargeFileStreamingCandidate triggers on large file sizes or huge pixel dimensions', () => {
  assert.equal(isLargeFileStreamingCandidate(10 * 1024 * 1024, null), false);
  assert.equal(isLargeFileStreamingCandidate(LARGE_FILE_STREAM_THRESHOLD_BYTES, null), true);
  assert.equal(
    isLargeFileStreamingCandidate(12 * 1024 * 1024, {
      format: 'png',
      mimeType: 'image/png',
      width: 10000,
      height: 8000,
      hasAlpha: true,
      colorSpace: 'sRGB',
      bitDepth: 8,
      frameCount: 1,
    }),
    true
  );
});

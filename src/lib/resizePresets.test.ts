import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RESIZE_PRESETS,
  getPresetsByCategory,
  getResizePresetById,
  filterResizePresets,
  mmToPx,
  resolvePresetDimensions,
  assessResizeEffect,
} from './resizePresets';

test('mmToPx uses exact (mm / 25.4) * DPI formula', () => {
  // A4: 210 × 297 mm
  assert.equal(mmToPx(210, 300), 2480);
  assert.equal(mmToPx(297, 300), 3508);
  // A4 at 72 DPI
  assert.equal(mmToPx(210, 72), 595);
  assert.equal(mmToPx(297, 72), 842);
  // F4: 210 × 330 mm at 300 DPI
  assert.equal(mmToPx(210, 300), 2480);
  assert.equal(mmToPx(330, 300), 3898);
  // 4R: 102 × 152 mm at 300 DPI
  assert.equal(mmToPx(102, 300), 1205);
  assert.equal(mmToPx(152, 300), 1795);
});

test('printing catalog includes ISO A0-A10, B0-B10, US, JIS, C envelopes, and non-standard F4', () => {
  const print = getPresetsByCategory('print');
  for (let i = 0; i <= 10; i += 1) {
    assert.ok(print.some((p) => p.label === `A${i}` && p.group === 'ISO A-Series'), `Missing A${i}`);
    assert.ok(print.some((p) => p.label === `B${i}` && p.group === 'ISO B-Series'), `Missing B${i}`);
  }
  for (const name of ['US Letter', 'US Legal', 'US Executive', 'US Tabloid', 'US Ledger']) {
    assert.ok(print.some((p) => p.label === name), `Missing ${name}`);
  }
  assert.ok(print.some((p) => p.group === 'ISO C-Series Envelopes'));
  assert.ok(print.some((p) => p.group === 'Japanese Paper (JIS)'));

  const f4 = getResizePresetById('print-f4');
  assert.ok(f4);
  assert.equal(f4.width, 210);
  assert.equal(f4.height, 330);
  assert.equal(f4.isNonStandard, true);
  assert.notEqual(f4.group, 'ISO A-Series');
});

test('photography, screen, and social catalogs include required presets', () => {
  const photo = getPresetsByCategory('photo');
  for (const r of ['3R', '4R', '5R', '6R', '8R', '10R', 'Square Photo']) {
    assert.ok(photo.some((p) => p.label === r), `Missing photo preset ${r}`);
  }
  for (const ratio of ['1:1', '3:2', '4:3', '5:4', '16:9']) {
    assert.ok(photo.some((p) => p.unit === 'ratio' && p.label.startsWith(ratio)), `Missing ratio ${ratio}`);
  }

  const screen = getPresetsByCategory('screen');
  for (const [w, h] of [
    [1280, 720],
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
    [2560, 1080],
    [3440, 1440],
    [5120, 2160],
  ]) {
    assert.ok(screen.some((p) => p.width === w && p.height === h), `Missing screen ${w}×${h}`);
  }
  assert.ok(screen.some((p) => p.group === 'Mobile'));
  assert.ok(screen.some((p) => p.group === 'Tablet'));

  const social = getPresetsByCategory('social');
  for (const [w, h] of [
    [1080, 1080],
    [1080, 1350],
    [1080, 1920],
    [1920, 1080],
  ]) {
    assert.ok(social.some((p) => p.width === w && p.height === h), `Missing social ${w}×${h}`);
  }
});

test('orientation swaps non-square presets and DPI does not change pixel presets', () => {
  const a4 = getResizePresetById('print-a4')!;
  const portrait = resolvePresetDimensions(a4, 'portrait', 300);
  const landscape = resolvePresetDimensions(a4, 'landscape', 300);
  assert.equal(portrait.widthPx, 2480);
  assert.equal(portrait.heightPx, 3508);
  assert.equal(landscape.widthPx, 3508);
  assert.equal(landscape.heightPx, 2480);

  const fhd = getResizePresetById('screen-fhd')!;
  const fhd72 = resolvePresetDimensions(fhd, 'landscape', 72);
  const fhd600 = resolvePresetDimensions(fhd, 'landscape', 600);
  assert.equal(fhd72.widthPx, 1920);
  assert.equal(fhd72.heightPx, 1080);
  assert.equal(fhd600.widthPx, 1920);
  assert.equal(fhd600.heightPx, 1080);
  const fhdPortrait = resolvePresetDimensions(fhd, 'portrait', 96);
  assert.equal(fhdPortrait.widthPx, 1080);
  assert.equal(fhdPortrait.heightPx, 1920);

  const ratio32 = getResizePresetById('photo-ratio-3-2')!;
  assert.deepEqual(
    { w: resolvePresetDimensions(ratio32, 'landscape', 300, 1500).widthPx, h: resolvePresetDimensions(ratio32, 'landscape', 300, 1500).heightPx },
    { w: 1500, h: 1000 }
  );
  assert.deepEqual(
    { w: resolvePresetDimensions(ratio32, 'portrait', 300, 1500).widthPx, h: resolvePresetDimensions(ratio32, 'portrait', 300, 1500).heightPx },
    { w: 1000, h: 1500 }
  );
});

test('filterResizePresets searches labels, aliases, notes, and non-standard tags', () => {
  assert.ok(filterResizePresets(RESIZE_PRESETS, 'folio').some((p) => p.id === 'print-f4'));
  assert.ok(filterResizePresets(RESIZE_PRESETS, 'non-standard').some((p) => p.id === 'print-f4'));
  assert.ok(filterResizePresets(RESIZE_PRESETS, '1080p').some((p) => p.id === 'screen-fhd'));
  assert.ok(filterResizePresets(RESIZE_PRESETS, '4r').some((p) => p.id === 'photo-4r'));
});

test('assessResizeEffect accurately predicts crop, pad, stretch, and no-upscale behavior', () => {
  // Fit 1200×800 into 1000×1000 -> 1000×667, no crop/pad/stretch
  const fit = assessResizeEffect(1200, 800, 1000, 1000, 'fit', true);
  assert.deepEqual(
    { w: fit.outputWidth, h: fit.outputHeight, crop: fit.willCrop, pad: fit.willPad, stretch: fit.willStretch },
    { w: 1000, h: 667, crop: false, pad: false, stretch: false }
  );

  // Fill 1200×800 into 500×500 -> 500×500, crops edges
  const fill = assessResizeEffect(1200, 800, 500, 500, 'fill', true);
  assert.equal(fill.outputWidth, 500);
  assert.equal(fill.outputHeight, 500);
  assert.equal(fill.willCrop, true);

  // Fill 800×600 into 1080×1920 with noUpscale -> center-crop without upscaling (338×600)
  const fillNoUp = assessResizeEffect(800, 600, 1080, 1920, 'fill', true);
  assert.equal(fillNoUp.outputHeight, 600);
  assert.equal(fillNoUp.outputWidth, 338);
  assert.equal(fillNoUp.willUpscale, false);
  assert.equal(fillNoUp.willCrop, true);

  // Pad 1200×800 into 1000×1000 -> 1000×1000 with padding
  const pad = assessResizeEffect(1200, 800, 1000, 1000, 'pad', true);
  assert.equal(pad.outputWidth, 1000);
  assert.equal(pad.outputHeight, 1000);
  assert.equal(pad.willPad, true);

  // Stretch 1200×800 into 600×600 -> 600×600 with distortion warning
  const stretch = assessResizeEffect(1200, 800, 600, 600, 'stretch', true);
  assert.equal(stretch.outputWidth, 600);
  assert.equal(stretch.outputHeight, 600);
  assert.equal(stretch.willStretch, true);
});

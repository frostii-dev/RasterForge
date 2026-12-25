import test from 'node:test';
import assert from 'node:assert/strict';
import { isExternalFileDrag } from './fileIntake';

test('isExternalFileDrag accepts standard external OS file drags', () => {
  assert.equal(
    isExternalFileDrag({
      types: ['Files'],
      items: [{ kind: 'file' }],
      files: [],
    }),
    true
  );

  // Some Linux/macOS file managers also attach text/uri-list alongside Files
  assert.equal(
    isExternalFileDrag({
      types: ['Files', 'text/uri-list'],
      items: [{ kind: 'file' }],
      files: [],
    }),
    true
  );

  // Synthetic drop with populated FileList
  assert.equal(
    isExternalFileDrag({
      types: [],
      items: [],
      files: [new File(['abc'], 'photo.png', { type: 'image/png' })],
    }),
    true
  );
});

test('isExternalFileDrag rejects internal app drags and DOM image/HTML drags', () => {
  // Active internal drag flagged by window dragstart listener
  assert.equal(
    isExternalFileDrag(
      {
        types: ['Files'],
        items: [{ kind: 'file' }],
        files: [new File(['abc'], 'dup.png', { type: 'image/png' })],
      },
      { isInternalDrag: true }
    ),
    false
  );

  // Internal custom MIME marker
  assert.equal(
    isExternalFileDrag({
      types: ['Files', 'application/x-rasterforge-internal'],
      items: [{ kind: 'file' }],
      files: [],
    }),
    false
  );

  // Browser DOM image/fragment drag carrying text/html
  assert.equal(
    isExternalFileDrag({
      types: ['text/uri-list', 'text/html', 'Files'],
      items: [{ kind: 'string' }, { kind: 'file' }],
      files: [],
    }),
    false
  );

  // Plain URI/text drag without any File payload
  assert.equal(
    isExternalFileDrag({
      types: ['text/uri-list', 'text/plain'],
      items: [{ kind: 'string' }],
      files: [],
    }),
    false
  );

  assert.equal(isExternalFileDrag(null), false);
  assert.equal(isExternalFileDrag(undefined), false);
});

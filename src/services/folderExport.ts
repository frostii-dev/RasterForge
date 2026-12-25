import type { QueueItem } from '../types/image';
import { buildZipEntryPath, deduplicateFilenames } from '../lib/imageMath';

interface WritableStreamLike {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface FileHandleLike {
  createWritable: () => Promise<WritableStreamLike>;
}

interface DirectoryHandleLike {
  name: string;
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<DirectoryHandleLike>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FileHandleLike>;
}

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: string;
  }) => Promise<DirectoryHandleLike>;
};

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export async function exportToLocalFolder(
  items: QueueItem[],
  onProgress?: (completed: number, total: number) => void,
  targetIds?: Set<string>
): Promise<{ cancelled: boolean; folderName?: string; count: number }> {
  const converted = items.filter(
    (item) =>
      item.status === 'done' &&
      item.result !== null &&
      (!targetIds || targetIds.size === 0 || targetIds.has(item.id))
  );
  if (converted.length === 0) {
    throw new Error('No converted images available to save.');
  }

  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error(
      'Direct folder saving is not supported in this browser. Use Download ZIP instead.'
    );
  }

  let rootHandle: DirectoryHandleLike;
  try {
    rootHandle = await picker({
      id: 'rasterpress-export',
      mode: 'readwrite',
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { cancelled: true, count: 0 };
    }
    if (err instanceof DOMException && err.name === 'SecurityError') {
      throw new Error(
        'Folder access is blocked inside an embedded frame. Install the app or open it in its own tab, or use Download ZIP.'
      );
    }
    throw err instanceof Error ? err : new Error('Could not open destination folder.');
  }

  const rawPaths = converted.map((item) =>
    buildZipEntryPath(item.relativeDir, item.result!.filename)
  );
  const uniquePaths = deduplicateFilenames(rawPaths);

  let written = 0;
  for (let i = 0; i < converted.length; i += 1) {
    const fullPath = uniquePaths[i];
    const segments = fullPath.split('/').filter(Boolean);
    const filename = segments.pop()!;

    let targetDir = rootHandle;
    for (const dirSegment of segments) {
      targetDir = await targetDir.getDirectoryHandle(dirSegment, { create: true });
    }

    const fileHandle = await targetDir.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(converted[i].result!.blob);
    await writable.close();

    written += 1;
    onProgress?.(written, converted.length);
  }

  return {
    cancelled: false,
    folderName: rootHandle.name,
    count: written,
  };
}

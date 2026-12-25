import type { ImportedFile } from '../types/image';
import { sanitizeRelativeDir } from './imageMath';

interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
}

interface WebkitFileEntry extends WebkitEntry {
  file: (success: (file: File) => void, error?: (err: Error) => void) => void;
}

interface WebkitDirectoryReader {
  readEntries: (
    success: (entries: WebkitEntry[]) => void,
    error?: (err: Error) => void
  ) => void;
}

interface WebkitDirectoryEntry extends WebkitEntry {
  createReader: () => WebkitDirectoryReader;
}

const IMAGE_EXTENSION_RE =
  /\.(png|jpe?g|webp|avif|jxl|qoi|gif|bmp|ico|tiff?|heic|heif|jp2|j2k|tga|ppm|pgm|pbm|psd|hdr|exr)$/i;

function isLikelyImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return IMAGE_EXTENSION_RE.test(file.name);
}

function readAllDirectoryEntries(reader: WebkitDirectoryReader): Promise<WebkitEntry[]> {
  return new Promise((resolve, reject) => {
    const collected: WebkitEntry[] = [];
    const readNext = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(collected);
            return;
          }
          collected.push(...batch);
          readNext();
        },
        (err) => reject(err)
      );
    };
    readNext();
  });
}

async function traverseEntry(
  entry: WebkitEntry,
  parentDir: string,
  out: ImportedFile[],
  filterImagesOnly: boolean
): Promise<void> {
  if (entry.isFile) {
    const fileEntry = entry as WebkitFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    if (!filterImagesOnly || isLikelyImageFile(file)) {
      out.push({ file, relativeDir: sanitizeRelativeDir(parentDir) });
    }
    return;
  }

  if (entry.isDirectory) {
    // Skip hidden system directories like __MACOSX or .git
    if (entry.name.startsWith('.') || entry.name === '__MACOSX') return;
    const dirEntry = entry as WebkitDirectoryEntry;
    const nextDir = parentDir ? `${parentDir}/${entry.name}` : entry.name;
    const children = await readAllDirectoryEntries(dirEntry.createReader());
    for (const child of children) {
      await traverseEntry(child, nextDir, out, filterImagesOnly);
    }
  }
}

export interface DragValidationOptions {
  isInternalDrag?: boolean;
}

const INTERNAL_DRAG_MIME = 'application/x-rasterforge-internal';

/**
 * Validates that a drag/drop DataTransfer represents external OS files rather than
 * an internal DOM/image drag or HTML selection from inside the browser.
 */
export function isExternalFileDrag(
  dataTransfer:
    | {
        types?: readonly string[] | DOMStringList | null;
        items?: ArrayLike<{ kind?: string }> | null;
        files?: ArrayLike<File> | null;
      }
    | null
    | undefined,
  options: DragValidationOptions = {}
): boolean {
  if (!dataTransfer || options.isInternalDrag) {
    return false;
  }

  const types = dataTransfer.types ? Array.from(dataTransfer.types) : [];

  if (types.includes(INTERNAL_DRAG_MIME) || types.includes('text/html')) {
    return false;
  }

  const hasFilesType = types.includes('Files');
  const hasFileItem = Boolean(
    dataTransfer.items &&
      Array.from(dataTransfer.items).some((item) => item.kind === 'file')
  );
  const hasFilesList = Boolean(dataTransfer.files && dataTransfer.files.length > 0);

  return hasFilesType || hasFileItem || hasFilesList;
}

/**
 * Extracts loose files and recursively traverses dropped folders via webkitGetAsEntry.
 * Preserves relative folder hierarchy for ZIP export.
 */
export async function extractDroppedFiles(dataTransfer: DataTransfer): Promise<ImportedFile[]> {
  if (!isExternalFileDrag(dataTransfer)) {
    return [];
  }

  const items = dataTransfer.items;
  if (items && items.length > 0 && typeof items[0].webkitGetAsEntry === 'function') {
    const entries: WebkitEntry[] = [];
    let hasDirectory = false;
    for (let i = 0; i < items.length; i += 1) {
      const entry = items[i].webkitGetAsEntry() as WebkitEntry | null;
      if (entry) {
        if (entry.isDirectory) hasDirectory = true;
        entries.push(entry);
      }
    }

    if (entries.length > 0) {
      const out: ImportedFile[] = [];
      for (const entry of entries) {
        // Filter out non-image files (like .DS_Store) when traversing directories
        await traverseEntry(entry, '', out, hasDirectory);
      }
      return out;
    }
  }

  return Array.from(dataTransfer.files).map((file) => ({
    file,
    relativeDir: '',
  }));
}

/**
 * Extracts files from `<input type="file" webkitdirectory>` preserving relative subfolders.
 */
export function extractFolderInputFiles(fileList: FileList): ImportedFile[] {
  const out: ImportedFile[] = [];
  for (const file of Array.from(fileList)) {
    if (!isLikelyImageFile(file)) continue;
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const lastSlash = rel.lastIndexOf('/');
    const dir = lastSlash > 0 ? rel.slice(0, lastSlash) : '';
    out.push({
      file,
      relativeDir: sanitizeRelativeDir(dir),
    });
  }
  return out;
}

function extensionForMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes('jpeg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('avif')) return 'avif';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('bmp')) return 'bmp';
  if (lower.includes('tiff')) return 'tiff';
  if (lower.includes('icon')) return 'ico';
  return 'png';
}

/**
 * Extracts pasted image blobs from a ClipboardEvent and gives generic pasted images readable names.
 */
export function extractClipboardImages(clipboardData: DataTransfer | null): ImportedFile[] {
  if (!clipboardData) return [];
  const results: ImportedFile[] = [];
  const stamp = new Date();
  const timePart = `${String(stamp.getHours()).padStart(2, '0')}${String(
    stamp.getMinutes()
  ).padStart(2, '0')}${String(stamp.getSeconds()).padStart(2, '0')}`;

  const items = clipboardData.items;
  if (items && items.length > 0) {
    let idx = 0;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
      const blob = item.getAsFile();
      if (!blob) continue;
      idx += 1;
      const genericName = !blob.name || blob.name === 'image.png' || blob.name === 'blob';
      const ext = extensionForMime(blob.type || 'image/png');
      const filename = genericName
        ? `clipboard-${timePart}${idx > 1 ? `-${idx}` : ''}.${ext}`
        : blob.name;
      const namedFile = genericName ? new File([blob], filename, { type: blob.type }) : blob;
      results.push({ file: namedFile, relativeDir: '' });
    }
  }

  return results;
}

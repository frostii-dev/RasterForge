import { useMemo, useState } from 'react';
import { Check, Info, Minus, RefreshCw, Search } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import type { EngineInfo, FormatCategory } from '../types/image';
import { UNSUPPORTED_COMMON_NOTES } from '../lib/formatCatalog';

interface FormatsViewProps {
  engine: EngineInfo | null;
  loading: boolean;
  onRefresh: () => void;
  onUseFormat: (formatId: string) => void;
}

export function FormatsView({ engine, loading, onRefresh, onUseFormat }: FormatsViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | FormatCategory>('all');

  const filtered = useMemo(() => {
    if (!engine) return [];
    const q = query.trim().toLowerCase();
    return engine.formats.filter((fmt) => {
      if (category !== 'all' && fmt.category !== category) return false;
      if (!q) return true;
      return (
        fmt.label.toLowerCase().includes(q) ||
        fmt.extension.toLowerCase().includes(q) ||
        fmt.description.toLowerCase().includes(q) ||
        fmt.mimeType.toLowerCase().includes(q) ||
        (fmt.wasmNote?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [engine, query, category]);

  const readWriteCount = engine?.formats.filter((f) => f.canRead && f.canWrite).length ?? 0;
  const writeOnlyCount = engine?.formats.filter((f) => !f.canRead && f.canWrite).length ?? 0;
  const readOnlyCount = engine?.formats.filter((f) => f.canRead && !f.canWrite).length ?? 0;

  return (
    <main className="flex-1 overflow-y-auto subtle-scroll p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Supported formats
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Queried directly from ImageMagick WebAssembly ({engine?.totalDetectedFormats ?? 0} total coders registered · {readWriteCount} read &amp; write{writeOnlyCount > 0 ? `, ${writeOnlyCount} write-only` : ''}{readOnlyCount > 0 ? `, ${readOnlyCount} read-only` : ''} in the curated matrix).
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Re-scan
          </Button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search formats…"
              aria-label="Search supported formats"
              className="h-8 pl-8 text-xs"
            />
          </div>

          <Tabs value={category} onValueChange={(v) => setCategory(v as 'all' | FormatCategory)}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="web">Web</TabsTrigger>
              <TabsTrigger value="standard">Standard</TabsTrigger>
              <TabsTrigger value="print">Print</TabsTrigger>
              <TabsTrigger value="specialized">Icons &amp; 3D</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="overflow-x-auto rounded-none border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3">Read</th>
                <th className="px-4 py-3">Write</th>
                <th className="px-4 py-3">Alpha</th>
                <th className="px-4 py-3">Preview</th>
                <th className="px-4 py-3">Encoding</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((fmt) => (
                <tr key={fmt.id} className="hover:bg-muted/35 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-baseline gap-2">
                      <span className="font-medium text-foreground">{fmt.label}</span>
                      <span className="font-mono text-xs text-muted-foreground">.{fmt.extension}</span>
                      {fmt.canRead && !fmt.canWrite && (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          Read-only
                        </span>
                      )}
                      {!fmt.canRead && !fmt.canWrite && (
                        <span className="text-[11px] font-medium text-muted-foreground">
                          Unsupported
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground max-w-md">
                      {fmt.description}
                      {fmt.wasmNote ? ` ${fmt.wasmNote}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {fmt.canRead ? (
                      <Check className="h-4 w-4 text-lime-600 dark:text-lime-400" aria-label="Supported" />
                    ) : (
                      <Minus className="h-4 w-4 text-muted-foreground/50" aria-label="Not supported" />
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {fmt.canWrite ? (
                      <Check className="h-4 w-4 text-lime-600 dark:text-lime-400" aria-label="Supported" />
                    ) : (
                      <Minus className="h-4 w-4 text-muted-foreground/50" aria-label="Not supported" />
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {fmt.supportsAlpha ? 'Yes' : 'No'}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {fmt.browserPreviewable
                      ? 'Inline'
                      : fmt.id === 'pdf'
                        ? 'Download only'
                        : 'WASM preview'}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {fmt.supportsLossyQuality && fmt.supportsLossless
                      ? 'Lossy & lossless'
                      : fmt.supportsLossyQuality
                        ? 'Lossy quality'
                        : fmt.supportsCompressionLevel
                          ? 'Lossless (zlib/LZW)'
                          : 'Lossless'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!fmt.canWrite}
                      onClick={() => onUseFormat(fmt.id)}
                    >
                      Use
                    </Button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {loading ? 'Loading ImageMagick WASM formats…' : 'No formats match your filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-start gap-3 rounded-none border border-border bg-card p-4 text-xs text-muted-foreground">
          <Info className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
          <div className="space-y-1.5">
            <p className="font-medium text-foreground">
              Unsupported or read-only in this WebAssembly build
            </p>
            <ul className="space-y-1 leading-relaxed">
              {engine && engine.readOnlyFormats.length > 0 && (
                <li>
                  <span className="font-mono text-foreground">{engine.readOnlyFormats.join(', ')}</span>
                  {' — '}can be decoded as input images, but cannot be encoded as output because no write delegate is bundled.
                </li>
              )}
              {UNSUPPORTED_COMMON_NOTES.map((note) => (
                <li key={note.id}>
                  <span className="font-medium text-foreground">{note.label}</span>
                  {' — '}
                  {note.reason}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </main>
  );
}

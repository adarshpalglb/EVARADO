import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  FolderArchive,
  FolderOpen,
  Maximize2,
  Monitor,
  PanelLeft,
  RotateCcw,
  RotateCw,
  Send,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import {
  buildZipBlob,
  bundleFilesToHtml,
  getQuickFeatureSuggestions,
  injectPreviewRuntimeShim,
  ProjectFile,
  triggerFileDownload,
} from '../lib/projectFiles';

interface WebStudioPanelProps {
  title: string;
  files: ProjectFile[];
  onFilesChange: (nextFiles: ProjectFile[]) => void;
  /** Latest runnable HTML (bundled automatically if files are edited) */
  entryHtml: string;
  /** 'inline' renders compact inside a chat message; 'fullscreen' fills parent flex container */
  mode?: 'inline' | 'fullscreen';
  viewMode: 'preview' | 'split' | 'code';
  onViewModeChange: (mode: 'preview' | 'split' | 'code') => void;
  viewport: 'desktop' | 'tablet' | 'mobile';
  onViewportChange: (vp: 'desktop' | 'tablet' | 'mobile') => void;
  /** Optional handler to ask AI to add features / modify the current site */
  onIterate?: (instruction: string, currentHtml: string) => void;
  isIterating?: boolean;
  /** Optional handler to open this inline chat website inside the fullscreen App Builder */
  onExpand?: (title: string, html: string) => void;
  onShowToast?: (msg: string) => void;
}

function FileIcon({ language }: { language: ProjectFile['language'] }) {
  if (language === 'markdown' || language === 'text') {
    return <FileText className="h-3.5 w-3.5 shrink-0 text-[#5f6368] dark:text-[#a1a1aa]" />;
  }
  const color =
    language === 'html'
      ? 'text-[#ea4335] dark:text-[#f28b82]'
      : language === 'css'
        ? 'text-[#1a73e8] dark:text-[#f4f4f5]'
        : language === 'javascript' || language === 'typescript'
          ? 'text-[#b06000] dark:text-[#fdd663]'
          : 'text-[#0ea5a4] dark:text-[#5eead4]';
  return <FileCode2 className={`h-3.5 w-3.5 shrink-0 ${color}`} />;
}

export const WebStudioPanel: React.FC<WebStudioPanelProps> = ({
  title,
  files,
  onFilesChange,
  entryHtml,
  mode = 'inline',
  viewMode,
  onViewModeChange,
  viewport,
  onViewportChange,
  onIterate,
  isIterating = false,
  onExpand,
  onShowToast,
}) => {
  const [selectedPath, setSelectedPath] = useState<string>(files[0]?.path || 'index.html');
  const [showFilesMenu, setShowFilesMenu] = useState<boolean>(mode === 'fullscreen');
  const [mobileFilesOpen, setMobileFilesOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [previewHtml, setPreviewHtml] = useState<string>(entryHtml);
  const [hasEdits, setHasEdits] = useState<boolean>(false);
  const [iterateText, setIterateText] = useState<string>('');
  const originalFilesRef = useRef<ProjectFile[]>(files);

  // Sync when a brand-new build / iteration arrives from parent
  useEffect(() => {
    setPreviewHtml(entryHtml);
    originalFilesRef.current = files;
    setHasEdits(false);
    if (!files.some((f) => f.path === selectedPath) && files[0]) {
      setSelectedPath(files[0].path);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryHtml]);

  // Auto-open side files menu when user enters Code or Split view
  useEffect(() => {
    if (viewMode === 'code' || viewMode === 'split') {
      setShowFilesMenu(true);
    }
  }, [viewMode]);

  // Debounce live preview update after user edits a file in Code Explorer
  useEffect(() => {
    if (!hasEdits) return;
    const timer = window.setTimeout(() => {
      const bundled = bundleFilesToHtml(files, title);
      setPreviewHtml(bundled);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [files, hasEdits, title]);

  const activeFile = useMemo(
    () => files.find((f) => f.path === selectedPath) || files[0],
    [files, selectedPath]
  );

  const lineCount = useMemo(() => {
    if (!activeFile) return 0;
    return activeFile.content.split(/\r?\n/).length;
  }, [activeFile]);

  const quickChips = useMemo(() => getQuickFeatureSuggestions(previewHtml), [previewHtml]);

  const safeSlug = useMemo(
    () =>
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 36) || 'chanakya-website',
    [title]
  );

  const copyText = async (text: string, key: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onShowToast?.(msg);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      onShowToast?.('Unable to copy');
    }
  };

  const handleDownloadHtml = () => {
    const html = hasEdits ? bundleFilesToHtml(files, title) : previewHtml;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    triggerFileDownload(blob, `${safeSlug}.html`);
    onShowToast?.(`Downloaded ${safeSlug}.html`);
  };

  const handleDownloadZip = () => {
    const blob = buildZipBlob(files);
    triggerFileDownload(blob, `${safeSlug}.zip`);
    onShowToast?.(`Downloaded ${safeSlug}.zip (${files.length} files)`);
  };

  const handleDownloadSingleFile = (file: ProjectFile) => {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    triggerFileDownload(blob, file.path.split('/').pop() || file.path);
    onShowToast?.(`Downloaded ${file.path}`);
  };

  const handleEditActiveFile = (nextContent: string) => {
    if (!activeFile) return;
    setHasEdits(true);
    onFilesChange(files.map((f) => (f.path === activeFile.path ? { ...f, content: nextContent } : f)));
  };

  const handleResetActiveFile = () => {
    if (!activeFile) return;
    const orig = originalFilesRef.current.find((f) => f.path === activeFile.path);
    if (!orig) return;
    const next = files.map((f) => (f.path === activeFile.path ? orig : f));
    onFilesChange(next);
    setPreviewHtml(bundleFilesToHtml(next, title));
    setHasEdits(
      next.some((f) => {
        const o = originalFilesRef.current.find((x) => x.path === f.path);
        return !o || o.content !== f.content;
      })
    );
    onShowToast?.(`Reset ${activeFile.path}`);
  };

  const submitIterate = (instruction: string) => {
    const clean = instruction.trim();
    if (!clean || !onIterate || isIterating) return;
    const latestHtml = hasEdits ? bundleFilesToHtml(files, title) : previewHtml;
    onIterate(clean, latestHtml);
    setIterateText('');
  };

  const frameWidthClass =
    viewport === 'mobile'
      ? 'w-[375px] max-w-full'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-full';

  const runnablePreviewHtml = useMemo(
    () => injectPreviewRuntimeShim(previewHtml, title),
    [previewHtml, title]
  );

  const containerHeightClass =
    mode === 'fullscreen' ? 'h-full min-h-0 flex-1' : 'h-[500px] sm:h-[580px]';

  const renderFileList = (onPick?: () => void) => (
    <div className="flex h-full flex-col bg-[#f8fafd] dark:bg-[#0a0a0b]">
      <div className="flex items-center justify-between border-b border-black/[0.07] px-3 py-2 dark:border-white/[0.08]">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#444746] dark:text-[#d4d4d8]">
          <FolderOpen className="h-3.5 w-3.5 text-[#1a73e8] dark:text-[#f4f4f5]" />
          <span className="whitespace-nowrap">Files</span>
          <span className="font-normal text-[#5f6368] dark:text-[#a1a1aa]">· {files.length}</span>
        </div>
        {onPick && (
          <button
            type="button"
            onClick={onPick}
            aria-label="Close files menu"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#5f6368] hover:bg-black/5 dark:text-[#a1a1aa] dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <nav aria-label="Generated website files" className="custom-scrollbar flex-1 space-y-0.5 overflow-y-auto p-1.5">
        {files.map((file) => {
          const isSelected = activeFile?.path === file.path;
          const fileLines = file.content.split(/\r?\n/).length;
          return (
            <button
              key={file.path}
              type="button"
              onClick={() => {
                setSelectedPath(file.path);
                if (viewMode === 'preview') onViewModeChange('code');
                onPick?.();
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                isSelected
                  ? 'bg-[#e8f0fe] font-semibold text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]'
                  : 'text-[#1f1f1f] hover:bg-[#eef2f7] dark:text-[#d6d9dc] dark:hover:bg-[#232529]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <FileIcon language={file.language} />
                <span className="truncate font-mono text-[11.5px]">{file.path}</span>
              </span>
              <span className="shrink-0 tabular-nums text-[10px] text-[#5f6368] dark:text-[#a1a1aa]">
                {fileLines}L
              </span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-black/[0.07] p-2 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={handleDownloadZip}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#1f1f1f] ring-1 ring-black/[0.08] transition-colors hover:bg-[#eef2f7] dark:bg-[#171719] dark:text-[#f4f4f5] dark:ring-white/10 dark:hover:bg-[#2d2f33]"
        >
          <FolderArchive className="h-3.5 w-3.5 text-[#0ea5a4] dark:text-[#5eead4]" />
          <span className="whitespace-nowrap">Download .zip</span>
        </button>
      </div>
    </div>
  );

  const renderCodeEditor = () => {
    if (!activeFile) return null;
    const isModified = (() => {
      const o = originalFilesRef.current.find((x) => x.path === activeFile.path);
      return Boolean(o && o.content !== activeFile.content);
    })();

    return (
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#111317] text-[#e3e3e3]">
        {/* Active file header bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#17191f] px-3 py-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileFilesOpen(true)}
              aria-label="Open files menu"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#c4c7c5] hover:bg-white/10 md:hidden"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <FileIcon language={activeFile.language} />
            <span className="truncate font-mono text-xs font-medium text-[#e3e3e3]">
              {activeFile.path}
            </span>
            <span className="hidden text-[10.5px] text-[#9aa0a6] sm:inline">
              · {lineCount} lines{isModified ? ' · edited' : ''}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {isModified && (
              <button
                type="button"
                onClick={handleResetActiveFile}
                title="Reset file to generated version"
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-[#fdd663] hover:bg-white/10"
              >
                <RotateCcw className="h-3 w-3" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void copyText(activeFile.content, activeFile.path, `Copied ${activeFile.path}`)}
              title="Copy file"
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-[#c4c7c5] hover:bg-white/10 hover:text-white"
            >
              {copiedKey === activeFile.path ? <Check className="h-3 w-3 text-[#81c995]" /> : <Copy className="h-3 w-3" />}
              <span className="hidden sm:inline">{copiedKey === activeFile.path ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadSingleFile(activeFile)}
              title="Download file"
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-[#c4c7c5] hover:bg-white/10 hover:text-white"
            >
              <Download className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Editable monospace code area with line gutter */}
        <div className="custom-scrollbar relative flex min-h-0 flex-1 overflow-auto font-mono text-[12px] leading-[1.65]">
          <div
            aria-hidden="true"
            className="select-none border-r border-white/[0.06] bg-[#14161b] px-2.5 py-3 text-right tabular-nums text-[#5f6368]"
          >
            {Array.from({ length: Math.min(lineCount, 1800) }).map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
          <textarea
            value={activeFile.content}
            onChange={(e) => handleEditActiveFile(e.target.value)}
            spellCheck={false}
            aria-label={`Code editor for ${activeFile.path}`}
            className="min-h-full min-w-0 flex-1 resize-none bg-transparent p-3 font-mono text-[12px] leading-[1.65] text-[#c2e7ff] outline-none selection:bg-[#1a73e8]/45"
            style={{
              tabSize: 2,
              whiteSpace: 'pre',
              overflowWrap: 'normal',
            }}
          />
        </div>
      </div>
    );
  };

  const renderPreviewPane = () => (
    <div className="flex h-full min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden bg-[#eef2f7] p-2 sm:p-3 dark:bg-[#050506]">
      <div
        className={`h-full overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-black/10 transition-[width] duration-200 dark:ring-white/10 ${frameWidthClass}`}
      >
        {/* Strict sandbox: NO allow-same-origin, NO allow-top-navigation */}
        <iframe
          key={reloadNonce}
          title={title || 'EVARADO Live Website Preview'}
          sandbox="allow-scripts allow-forms allow-modals"
          srcDoc={runnablePreviewHtml}
          className="h-full w-full border-0 bg-white"
        />
      </div>
    </div>
  );

  return (
    <div
      className={`flex flex-col overflow-hidden ${
        mode === 'inline'
          ? 'rounded-2xl border border-black/[0.09] bg-white shadow-sm dark:border-white/[0.1] dark:bg-[#0f0f11]'
          : 'min-h-0 flex-1 bg-white dark:bg-[#0f0f11]'
      }`}
    >
      {/* Clean Single-Row Studio Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-[#0f0f11]">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) setMobileFilesOpen((v) => !v);
              else setShowFilesMenu((v) => !v);
            }}
            aria-label="Toggle files code menu"
            title="Show/hide project files"
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors ${
              showFilesMenu
                ? 'bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]'
                : 'text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]'
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5" />
            <span className="hidden whitespace-nowrap sm:inline">Files</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="truncate font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                {title}
              </span>
              <span className="hidden shrink-0 text-[#5f6368] sm:inline dark:text-[#a1a1aa]">
                · {files.length} files
              </span>
              {hasEdits && (
                <span className="shrink-0 text-[11px] font-medium text-[#b06000] dark:text-[#fdd663]">
                  · Edited
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Mode Tabs */}
          <div className="flex items-center rounded-lg bg-[#f0f4f9] p-0.5 dark:bg-[#1c1c1f]">
            <button
              type="button"
              onClick={() => onViewModeChange('preview')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                viewMode === 'preview'
                  ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                  : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
              }`}
            >
              <Eye className="h-3 w-3" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('split')}
              className={`hidden items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors lg:inline-flex ${
                viewMode === 'split'
                  ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                  : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
              }`}
            >
              <Columns2 className="h-3 w-3" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('code')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                viewMode === 'code'
                  ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                  : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>Code</span>
            </button>
          </div>

          {/* Viewport Switcher */}
          {viewMode !== 'code' && (
            <div className="hidden items-center gap-0.5 rounded-lg bg-[#f0f4f9] p-0.5 md:flex dark:bg-[#1c1c1f]">
              <button
                type="button"
                aria-label="Desktop view"
                onClick={() => onViewportChange('desktop')}
                className={`rounded-md p-1 ${
                  viewport === 'desktop'
                    ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                    : 'text-[#5f6368] dark:text-[#a1a1aa]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Tablet view"
                onClick={() => onViewportChange('tablet')}
                className={`rounded-md p-1 ${
                  viewport === 'tablet'
                    ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                    : 'text-[#5f6368] dark:text-[#a1a1aa]'
                }`}
              >
                <Tablet className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Mobile view"
                onClick={() => onViewportChange('mobile')}
                className={`rounded-md p-1 ${
                  viewport === 'mobile'
                    ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                    : 'text-[#5f6368] dark:text-[#a1a1aa]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {viewMode !== 'code' && (
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              aria-label="Reload preview"
              title="Reload live preview"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadHtml}
            title="Download single HTML file"
            className="hidden h-8 items-center gap-1 rounded-lg bg-[#f0f4f9] px-2.5 text-[11px] font-medium whitespace-nowrap text-[#1f1f1f] hover:bg-[#e1e6ed] sm:inline-flex dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#2c2c30]"
          >
            <Download className="h-3 w-3" />
            <span>.html</span>
          </button>

          {onExpand && mode === 'inline' && (
            <button
              type="button"
              onClick={() => onExpand(title, hasEdits ? bundleFilesToHtml(files, title) : previewHtml)}
              title="Open in full App Builder studio"
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1a73e8] px-2.5 text-[11px] font-semibold whitespace-nowrap text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Open Studio</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split Body: Side Files Explorer + Code / Preview */}
      <div className={`relative flex min-w-0 overflow-hidden ${containerHeightClass}`}>
        {/* Desktop Side File Explorer */}
        {showFilesMenu && (
          <aside className="hidden w-48 shrink-0 border-r border-black/[0.08] md:block lg:w-52 dark:border-white/[0.08]">
            {renderFileList()}
          </aside>
        )}

        {/* Mobile Slide-Over File Explorer */}
        {mobileFilesOpen && (
          <div className="absolute inset-0 z-30 flex md:hidden">
            <div className="h-full w-60 max-w-[78%] shadow-2xl ring-1 ring-black/15 dark:ring-white/15">
              {renderFileList(() => setMobileFilesOpen(false))}
            </div>
            <button
              type="button"
              aria-label="Close files drawer"
              className="flex-1 bg-black/40"
              onClick={() => setMobileFilesOpen(false)}
            />
          </div>
        )}

        {/* Center / Right Content Area */}
        {viewMode === 'code' ? (
          renderCodeEditor()
        ) : viewMode === 'split' ? (
          <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 lg:grid-cols-2">
            <div className="flex min-h-0 min-w-0 border-b border-white/[0.08] lg:border-b-0 lg:border-r">
              {renderCodeEditor()}
            </div>
            {renderPreviewPane()}
          </div>
        ) : (
          renderPreviewPane()
        )}
      </div>

      {/* Inline Continue-Building & Feature Iteration Strip (shown in inline chat mode) */}
      {mode === 'inline' && onIterate && (
        <div className="space-y-2 border-t border-black/[0.08] bg-[#f8fafd] px-3 py-2.5 dark:border-white/[0.08] dark:bg-[#0a0a0b]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitIterate(iterateText);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={iterateText}
              onChange={(e) => setIterateText(e.target.value)}
              disabled={isIterating}
              placeholder="Aur feature add karo ya change bolo... (e.g. 'pricing section add karo')"
              className="min-h-[38px] min-w-0 flex-1 rounded-xl bg-white px-3 text-xs text-[#1f1f1f] placeholder-[#5f6368] ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-[#1a73e8] disabled:opacity-60 dark:bg-[#171719] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:ring-white/10"
            />
            <button
              type="submit"
              disabled={isIterating || !iterateText.trim()}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1a73e8] px-3.5 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-[#1557b0] disabled:opacity-50 dark:bg-[#f4f4f5] dark:text-black"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{isIterating ? 'Updating...' : 'Update Site'}</span>
            </button>
          </form>

          <div className="custom-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {quickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isIterating}
                onClick={() => submitIterate(chip)}
                className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[#444746] ring-1 ring-black/[0.08] transition-colors hover:bg-[#e8f0fe] hover:text-[#1a73e8] disabled:opacity-50 dark:bg-[#171719] dark:text-[#d4d4d8] dark:ring-white/10 dark:hover:bg-[#222225] dark:hover:text-white"
              >
                + {chip}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

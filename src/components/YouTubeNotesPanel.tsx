import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  FileVideo,
  ImagePlus,
  Link2,
  Loader2,
  RefreshCw,
  Share2,
  Trash2,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import {
  buildSlidesOnlyPdf,
  buildStudyNotesPdf,
  extractUniqueFramesFromVideoFile,
  isValidYouTubeUrl,
  type NoteSlideImage,
  type PdfThemeId,
  readImageFilesAsSlides,
  sharePdfFile,
  slugifyFilename,
  triggerPdfDownload,
  uploadPdfForShareLink,
  type YouTubeNotesResponse,
} from '../lib/notesPdf';
import type { SavedCreationPayload } from '../lib/types';

interface YouTubeNotesPanelProps {
  initialUrl?: string;
  authHeaders: () => Promise<Record<string, string>>;
  onShowToast: (msg: string) => void;
  onApiError: (status: number, data: { error?: string; code?: string; used?: number }) => void;
  onSaveCreation?: (creation: SavedCreationPayload) => void;
}

type NotesMode = 'youtube' | 'topic' | 'slides';

const THEME_OPTIONS: Array<{ id: PdfThemeId; label: string; swatch: string }> = [
  { id: 'classic', label: 'Navy', swatch: 'bg-[#0f172a]' },
  { id: 'minimal', label: 'Mono', swatch: 'bg-[#18181b]' },
  { id: 'ink', label: 'Forest', swatch: 'bg-[#064e3b]' },
];

export const YouTubeNotesPanel: React.FC<YouTubeNotesPanelProps> = ({
  initialUrl = '',
  authHeaders,
  onShowToast,
  onApiError,
  onSaveCreation,
}) => {
  const [mode, setMode] = useState<NotesMode>('youtube');
  const [ytUrl, setYtUrl] = useState(initialUrl);
  const [topicInput, setTopicInput] = useState('');
  const [rawNotesText, setRawNotesText] = useState('');
  const [language, setLanguage] = useState<'hinglish' | 'en' | 'hi'>('hinglish');
  const [topicHint, setTopicHint] = useState('');
  const [pdfTheme, setPdfTheme] = useState<PdfThemeId>('classic');
  const [slidesTitle, setSlidesTitle] = useState('');
  const [slidesPerPage, setSlidesPerPage] = useState<1 | 2>(1);
  const [slides, setSlides] = useState<NoteSlideImage[]>([]);
  const [result, setResult] = useState<YouTubeNotesResponse | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfFilename, setPdfFilename] = useState('chanakya-study-notes.pdf');
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pagePreviews, setPagePreviews] = useState<string[]>([]);
  const [showPreview, setShowPreview] = useState(true);
  const [zoomedPage, setZoomedPage] = useState<string | null>(null);

  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareWarning, setShareWarning] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialUrl) {
      setMode('youtube');
      setYtUrl(initialUrl);
    }
  }, [initialUrl]);

  const invalidateBuiltPdf = () => {
    setPdfBlob(null);
    setPdfPageCount(0);
    setPagePreviews([]);
    setShareUrl(null);
    setShareWarning(null);
  };

  const finalizePdfUpload = async (
    blob: Blob,
    filename: string,
    pageCount: number,
    previews: string[],
    headers: Record<string, string>
  ): Promise<string> => {
    setPdfBlob(blob);
    setPdfFilename(filename);
    setPdfPageCount(pageCount);
    setPagePreviews(previews);
    setShowPreview(true);
    setShareWarning(null);

    setStatusMsg('Creating download & share link...');
    const uploaded = await uploadPdfForShareLink(blob, filename, headers);
    if (uploaded.downloadUrl) {
      const fullUrl = `${window.location.origin}${uploaded.downloadUrl}`;
      setShareUrl(fullUrl);
      return fullUrl;
    }
    setShareUrl(null);
    if (uploaded.error) {
      setShareWarning(uploaded.error);
    }
    return '';
  };

  const handleAddImages = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setBusy(true);
    setStatusMsg('Adding note images...');
    try {
      const added = await readImageFilesAsSlides(files);
      if (added.length === 0) {
        setError('Could not read selected image files. Please pick JPG, PNG, or WebP images.');
        return;
      }
      setSlides((prev) => [...prev, ...added].slice(0, 40));
      invalidateBuiltPdf();
      onShowToast(`Added ${added.length} slide image${added.length > 1 ? 's' : ''}`);
    } finally {
      setBusy(false);
      setStatusMsg('');
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleExtractFromVideo = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setError('Please pick a valid video file (MP4, WebM, MOV).');
      return;
    }
    setError(null);
    setBusy(true);
    setStatusMsg('Scanning video for unique note slides...');
    try {
      const extracted = await extractUniqueFramesFromVideoFile(file, {
        maxSlides: 24,
        onProgress: (pct, count) => {
          setStatusMsg(`Extracting unique slides... ${pct}% (${count} captured)`);
        },
      });
      if (extracted.length === 0) {
        setError('Could not extract frames from this video file.');
        return;
      }
      setSlides((prev) => [...prev, ...extracted].slice(0, 40));
      if (!slidesTitle.trim()) {
        setSlidesTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 64));
      }
      invalidateBuiltPdf();
      onShowToast(`Captured ${extracted.length} unique note frames!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract frames from video.');
    } finally {
      setBusy(false);
      setStatusMsg('');
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const saveNotesCreation = (data: YouTubeNotesResponse, slideCount: number, fullDownloadUrl: string) => {
    const sectionLines = (data.notes.sections || [])
      .slice(0, 6)
      .map(
        (s) =>
          `**${s.heading}**\n${(s.bullets || [])
            .slice(0, 4)
            .map((b) => `- ${b}`)
            .join('\n')}`
      )
      .join('\n\n');
    onSaveCreation?.({
      kind: 'notes',
      title: (data.notes.title || data.videoTitle || 'Study Notes PDF').slice(0, 90),
      prompt: data.sourceUrl || topicInput.trim() || 'Topic Notes PDF',
      summary: [
        `### Study Notes PDF: **${data.notes.title || data.videoTitle}**`,
        data.notes.subject ? `- **Subject:** ${data.notes.subject}` : '',
        data.authorName ? `- **Source:** ${data.authorName}` : '',
        slideCount > 0 ? `- **Slides included:** ${slideCount}` : '',
        fullDownloadUrl
          ? `- **Download Link:** [Download PDF](${fullDownloadUrl}) *(valid 2 hrs)*`
          : '',
        data.notes.summary ? `\n${data.notes.summary}` : '',
        sectionLines ? `\n\n${sectionLines}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  };

  const handleGenerateFromYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = ytUrl.trim();
    if (!isValidYouTubeUrl(trimmed)) {
      setError('Please paste a valid YouTube link (youtube.com or youtu.be).');
      return;
    }

    setBusy(true);
    invalidateBuiltPdf();
    setStatusMsg('Reading video details, captions & frames...');

    try {
      const headers = await authHeaders();
      const res = await fetch('/api/youtube-notes', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: trimmed,
          language,
          ...(topicHint.trim() ? { topicHint: topicHint.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as YouTubeNotesResponse & {
        error?: string;
        code?: string;
        used?: number;
      };
      if (!res.ok) {
        onApiError(res.status, data);
        setError(data.error || 'Could not generate notes for this YouTube link.');
        return;
      }

      setResult({ ...data, sourceType: 'youtube' });
      const ytFrames: NoteSlideImage[] = (data.images || []).map((img, i) => ({
        id: `yt_${data.videoId || 'v'}_${i}`,
        label: img.label || `Frame ${i + 1}`,
        dataUrl: img.dataUrl,
      }));
      const combinedSlides = [
        ...slides.filter((s) => !s.id.startsWith('yt_')),
        ...ytFrames,
      ];
      setSlides(combinedSlides);

      setStatusMsg('Designing high-DPI Unicode PDF...');
      const built = await buildStudyNotesPdf({
        notes: data.notes,
        slides: combinedSlides,
        sourceUrl: data.sourceUrl,
        authorName: data.authorName,
        theme: pdfTheme,
      });
      const filename = slugifyFilename(data.notes.title || data.videoTitle);
      const fullDownloadUrl = await finalizePdfUpload(
        built.blob,
        filename,
        built.pageCount,
        built.previews,
        headers
      );
      saveNotesCreation(data, combinedSlides.length, fullDownloadUrl);
      onShowToast('Study Notes PDF ready & saved in Recent!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while creating the PDF.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleGenerateFromTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const topic = topicInput.trim();
    const rawText = rawNotesText.trim();
    if (topic.length < 2 && rawText.length < 15) {
      setError('Enter a topic name (e.g. Electrostatics) or paste your study text.');
      return;
    }

    setBusy(true);
    invalidateBuiltPdf();
    setStatusMsg('Writing structured exam-ready notes...');

    try {
      const headers = await authHeaders();
      const res = await fetch('/api/topic-notes', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          topic,
          content: rawText,
          language,
          ...(topicHint.trim() ? { examFocus: topicHint.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as YouTubeNotesResponse & {
        error?: string;
        code?: string;
        used?: number;
      };
      if (!res.ok) {
        onApiError(res.status, data);
        setError(data.error || 'Could not generate notes for this topic.');
        return;
      }

      setResult({ ...data, sourceType: 'topic' });
      const activeSlides = slides.filter((s) => !s.id.startsWith('yt_'));
      setSlides(activeSlides);

      setStatusMsg('Designing high-DPI Unicode PDF...');
      const built = await buildStudyNotesPdf({
        notes: data.notes,
        slides: activeSlides,
        authorName: topicHint.trim() || 'EVARADO Notes',
        theme: pdfTheme,
      });
      const filename = slugifyFilename(data.notes.title || topic || 'topic-notes');
      const fullDownloadUrl = await finalizePdfUpload(
        built.blob,
        filename,
        built.pageCount,
        built.previews,
        headers
      );
      saveNotesCreation(data, activeSlides.length, fullDownloadUrl);
      onShowToast('Topic Notes PDF ready & saved in Recent!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while creating the PDF.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleRebuildPdf = async () => {
    setError(null);
    setBusy(true);
    invalidateBuiltPdf();
    setStatusMsg('Rendering updated PDF...');
    try {
      const headers = await authHeaders();
      let built;
      let filename: string;
      let pdfTitle: string;

      if (mode !== 'slides' && result) {
        built = await buildStudyNotesPdf({
          notes: result.notes,
          slides,
          sourceUrl: result.sourceUrl,
          authorName: result.authorName,
          theme: pdfTheme,
        });
        pdfTitle = result.notes.title || result.videoTitle || 'EVARADO Study Notes';
        filename = slugifyFilename(pdfTitle);
      } else {
        if (slides.length === 0) {
          setError('Please add at least 1 screenshot or extract frames from a video first.');
          return;
        }
        pdfTitle = slidesTitle.trim() || 'EVARADO Study Notes';
        built = await buildSlidesOnlyPdf(pdfTitle, slides, {
          perPage: slidesPerPage,
          theme: pdfTheme,
        });
        filename = slugifyFilename(pdfTitle);
      }

      const fullDownloadUrl = await finalizePdfUpload(
        built.blob,
        filename,
        built.pageCount,
        built.previews,
        headers
      );

      onSaveCreation?.({
        kind: 'notes',
        title: pdfTitle.slice(0, 90),
        prompt:
          mode !== 'slides' && result?.sourceUrl
            ? result.sourceUrl
            : `PDF (${built.pageCount} pages, ${slides.length} images)`,
        summary: [
          `### Saved Notes PDF: **${pdfTitle}**`,
          `- **Pages:** ${built.pageCount}`,
          slides.length > 0 ? `- **Slides / Images:** ${slides.length}` : '',
          fullDownloadUrl
            ? `- **Download Link:** [Download PDF](${fullDownloadUrl}) *(valid 2 hrs)*`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
      });
      onShowToast('PDF updated & ready!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build PDF.');
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleSharePdf = async () => {
    if (!pdfBlob) return;
    const outcome = await sharePdfFile(pdfBlob, pdfFilename, pdfFilename.replace(/\.pdf$/i, ''));
    if (outcome === 'shared') {
      onShowToast('PDF shared!');
    } else if (outcome === 'unsupported') {
      if (shareUrl) {
        await handleCopyShareLink();
      } else {
        triggerPdfDownload(pdfBlob, pdfFilename);
        onShowToast('Direct share not supported here — downloading PDF instead.');
      }
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      onShowToast('PDF download link copied!');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onShowToast('Could not copy link automatically.');
    }
  };

  const moveSlide = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
    invalidateBuiltPdf();
  };

  const removeSlide = (id: string) => {
    setSlides((prev) => prev.filter((s) => s.id !== id));
    invalidateBuiltPdf();
  };

  const openInlineUrl = shareUrl ? `${shareUrl}?inline=1` : null;

  return (
    <div className="space-y-4">
      {/* Mode Switch + PDF Theme Selector */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-[#f0f4f9] p-1 dark:bg-[#1a1a1e]">
          <button
            type="button"
            onClick={() => {
              setMode('youtube');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'youtube'
                ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-[#2c2c32] dark:text-white'
                : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-white'
            }`}
          >
            <Youtube className="h-3.5 w-3.5" />
            <span>YouTube</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('topic');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'topic'
                ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-[#2c2c32] dark:text-white'
                : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-white'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Topic / Text</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('slides');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'slides'
                ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-[#2c2c32] dark:text-white'
                : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-white'
            }`}
          >
            <FileVideo className="h-3.5 w-3.5" />
            <span>Video / Images</span>
          </button>
        </div>

        {/* Compact PDF Style Picker */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">Style:</span>
          {THEME_OPTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setPdfTheme(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                pdfTheme === t.id
                  ? 'border-[#1f1f1f] bg-[#1f1f1f]/5 text-[#1f1f1f] dark:border-white/70 dark:bg-white/10 dark:text-white'
                  : 'border-black/10 text-[#5f6368] hover:border-black/25 dark:border-white/10 dark:text-[#a1a1aa]'
              }`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${t.swatch}`} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void handleAddImages(e.target.files)}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => void handleExtractFromVideo(e.target.files)}
      />

      {/* Single Clear Error Banner */}
      {error && (
        <div className="rounded-xl bg-[#fce8e6] px-4 py-2.5 text-xs text-[#8c1d18] dark:bg-[#3c2322] dark:text-[#f6aea9]">
          {error}
        </div>
      )}

      {/* Active Mode Form */}
      {mode === 'youtube' && (
        <form onSubmit={(e) => void handleGenerateFromYouTube(e)} className="space-y-3">
          <div className="rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
            <label
              htmlFor="yt-notes-url"
              className="mb-1.5 block text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]"
            >
              Paste YouTube Video Link
            </label>
            <input
              id="yt-notes-url"
              type="url"
              value={ytUrl}
              onChange={(e) => setYtUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
              disabled={busy}
              className="min-h-[42px] w-full rounded-xl border border-black/10 bg-white px-3.5 text-sm text-[#1f1f1f] outline-none focus:ring-1 focus:ring-[#1a73e8] dark:border-white/10 dark:bg-black dark:text-[#f4f4f5] dark:focus:ring-white/35"
            />

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="yt-notes-lang"
                  className="mb-1 block text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]"
                >
                  Notes Language
                </label>
                <select
                  id="yt-notes-lang"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as 'hinglish' | 'en' | 'hi')}
                  disabled={busy}
                  className="min-h-[40px] w-full rounded-xl border border-black/10 bg-white px-3 text-xs text-[#1f1f1f] outline-none dark:border-white/10 dark:bg-black dark:text-[#f4f4f5]"
                >
                  <option value="hinglish">Hinglish (Easy Exam Style)</option>
                  <option value="hi">Hindi (हिन्दी Devanagari)</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="yt-notes-hint"
                  className="mb-1 block text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]"
                >
                  Class / Exam Focus (optional)
                </label>
                <input
                  id="yt-notes-hint"
                  type="text"
                  value={topicHint}
                  onChange={(e) => setTopicHint(e.target.value)}
                  placeholder="e.g. Class 12 Physics, NEET, UPSC"
                  disabled={busy}
                  className="min-h-[40px] w-full rounded-xl border border-black/10 bg-white px-3 text-xs text-[#1f1f1f] outline-none dark:border-white/10 dark:bg-black dark:text-[#f4f4f5]"
                />
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={busy || !ytUrl.trim()}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#1f1f1f] px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-[#f4f4f5] dark:text-black"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                <span>{busy ? statusMsg || 'Generating...' : 'Generate Notes PDF'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] disabled:opacity-50 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Add Slides</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => videoInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] disabled:opacity-50 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
              >
                <FileVideo className="h-3.5 w-3.5" />
                <span>Video Frames</span>
              </button>
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
              Reads YouTube captions/topic + fetches key frames to build a clean Unicode PDF
              (Hindi + English + comparison tables + formulas + Q&amp;A).
            </p>
          </div>
        </form>
      )}

      {mode === 'topic' && (
        <form onSubmit={(e) => void handleGenerateFromTopic(e)} className="space-y-3">
          <div className="rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
            <label
              htmlFor="topic-pdf-title"
              className="mb-1.5 block text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]"
            >
              Topic / Chapter Name
            </label>
            <input
              id="topic-pdf-title"
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="e.g. Photosynthesis, Mughal Empire, Newton's Laws, Python OOP"
              disabled={busy}
              className="min-h-[42px] w-full rounded-xl border border-black/10 bg-white px-3.5 text-sm text-[#1f1f1f] outline-none focus:ring-1 focus:ring-[#1a73e8] dark:border-white/10 dark:bg-black dark:text-[#f4f4f5] dark:focus:ring-white/35"
            />

            <label
              htmlFor="topic-pdf-raw"
              className="mt-3 mb-1.5 block text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]"
            >
              Paste Rough Notes / Chapter Text (optional — leave blank to auto-write)
            </label>
            <textarea
              id="topic-pdf-raw"
              rows={4}
              value={rawNotesText}
              onChange={(e) => setRawNotesText(e.target.value)}
              placeholder="Paste your rough lecture notes, syllabus bullets, or WhatsApp text to turn into clean formatted PDF notes..."
              disabled={busy}
              className="w-full resize-y rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-[#1f1f1f] outline-none focus:ring-1 focus:ring-[#1a73e8] dark:border-white/10 dark:bg-black dark:text-[#f4f4f5] dark:focus:ring-white/35"
            />

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="topic-notes-lang"
                  className="mb-1 block text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]"
                >
                  PDF Language
                </label>
                <select
                  id="topic-notes-lang"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as 'hinglish' | 'en' | 'hi')}
                  disabled={busy}
                  className="min-h-[40px] w-full rounded-xl border border-black/10 bg-white px-3 text-xs text-[#1f1f1f] outline-none dark:border-white/10 dark:bg-black dark:text-[#f4f4f5]"
                >
                  <option value="hinglish">Hinglish (Easy Exam Style)</option>
                  <option value="hi">Hindi (हिन्दी Devanagari)</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="topic-notes-hint"
                  className="mb-1 block text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]"
                >
                  Class / Exam Focus (optional)
                </label>
                <input
                  id="topic-notes-hint"
                  type="text"
                  value={topicHint}
                  onChange={(e) => setTopicHint(e.target.value)}
                  placeholder="e.g. Class 10 Board, JEE, SSC, College"
                  disabled={busy}
                  className="min-h-[40px] w-full rounded-xl border border-black/10 bg-white px-3 text-xs text-[#1f1f1f] outline-none dark:border-white/10 dark:bg-black dark:text-[#f4f4f5]"
                />
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={busy || (!topicInput.trim() && rawNotesText.trim().length < 15)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#1f1f1f] px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-[#f4f4f5] dark:text-black"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                <span>{busy ? statusMsg || 'Generating...' : 'Create Study PDF'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] disabled:opacity-50 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Attach Diagrams</span>
              </button>
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
              No YouTube link needed — enter any topic or paste your rough text to generate crisp
              revision notes with formulas, tables, exam tips &amp; Q&amp;A flashcards.
            </p>
          </div>
        </form>
      )}

      {mode === 'slides' && (
        <div className="space-y-3 rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="slides-pdf-title"
                className="mb-1 block text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]"
              >
                PDF Title
              </label>
              <input
                id="slides-pdf-title"
                type="text"
                value={slidesTitle}
                onChange={(e) => setSlidesTitle(e.target.value)}
                placeholder="e.g. Organic Chemistry Chapter 3 Notes"
                disabled={busy}
                className="min-h-[40px] w-full rounded-xl border border-black/10 bg-white px-3.5 text-sm text-[#1f1f1f] outline-none dark:border-white/10 dark:bg-black dark:text-[#f4f4f5]"
              />
            </div>
            <div>
              <label
                htmlFor="slides-per-page"
                className="mb-1 block text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]"
              >
                Layout
              </label>
              <select
                id="slides-per-page"
                value={slidesPerPage}
                onChange={(e) => {
                  setSlidesPerPage(Number(e.target.value) === 2 ? 2 : 1);
                  invalidateBuiltPdf();
                }}
                disabled={busy}
                className="min-h-[40px] w-full rounded-xl border border-black/10 bg-white px-3 text-xs text-[#1f1f1f] outline-none dark:border-white/10 dark:bg-black dark:text-[#f4f4f5]"
              >
                <option value={1}>1 slide per page (HD)</option>
                <option value={2}>2 slides per page (Compact)</option>
              </select>
            </div>
          </div>

          {/* Drag & Drop Image Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleAddImages(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-5 text-center transition-colors ${
              isDragging
                ? 'border-[#1a73e8] bg-[#eaf2ff]/60 dark:border-white/60 dark:bg-white/10'
                : 'border-black/15 bg-white/70 dark:border-white/15 dark:bg-black/40'
            }`}
          >
            <Upload className="mb-1.5 h-5 w-5 text-[#5f6368] dark:text-[#a1a1aa]" />
            <div className="text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
              Drag &amp; drop note photos or screenshots here
            </div>
            <div className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
              JPG, PNG, WebP (up to 40 slides) or auto-capture from a lecture video
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1f1f1f] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#f4f4f5] dark:text-black"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Upload Images</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => videoInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-black/10 bg-white px-4 text-xs font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] disabled:opacity-50 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
              >
                <FileVideo className="h-3.5 w-3.5" />
                <span>Pick Lecture Video</span>
              </button>
              {slides.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRebuildPdf()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#188038] px-4 text-xs font-semibold text-white hover:bg-[#137333] disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileDown className="h-4 w-4" />
                  )}
                  <span>
                    {busy ? statusMsg || 'Building...' : `Make PDF (${slides.length} Slides)`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Ready PDF Download, Share & Visual Preview Card */}
      {pdfBlob && (
        <div className="space-y-3 rounded-2xl border border-[#188038]/25 bg-[#e6f4ea]/75 p-4 dark:border-[#81c995]/25 dark:bg-[#121f17]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#137333] dark:text-[#81c995]">
                PDF Ready ({pdfPageCount} {pdfPageCount === 1 ? 'page' : 'pages'})
              </div>
              <div className="truncate font-mono text-[11px] text-[#3c4043] dark:text-[#d4d4d8]">
                {pdfFilename} · {(pdfBlob.size / 1024).toFixed(0)} KB
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => triggerPdfDownload(pdfBlob, pdfFilename, shareUrl)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#188038] px-4 text-xs font-semibold text-white hover:bg-[#137333]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSharePdf()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#188038]/30 bg-white px-3.5 text-xs font-medium text-[#137333] hover:bg-[#f0f9f2] dark:border-white/15 dark:bg-[#1c1c1f] dark:text-[#81c995]"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRebuildPdf()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 text-xs font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] disabled:opacity-50 dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Apply Style</span>
              </button>

              {pagePreviews.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPreview((v) => !v)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 text-xs font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] dark:border-white/10 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{showPreview ? 'Hide Preview' : 'Preview'}</span>
                </button>
              )}
            </div>
          </div>

          {shareUrl && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white/90 px-3 py-2 ring-1 ring-black/[0.06] dark:bg-black/70 dark:ring-white/10">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-[#5f6368] dark:text-[#a1a1aa]" />
              <a
                href={openInlineUrl || shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 truncate font-mono text-[11px] text-[#1a73e8] underline dark:text-[#93c5fd]"
              >
                {shareUrl}
              </a>
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f0f4f9] px-2.5 py-1 text-[11px] font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] dark:bg-[#27272a] dark:text-[#f4f4f5]"
              >
                {copiedLink ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedLink ? 'Copied' : 'Copy'}</span>
              </button>
              <a
                href={openInlineUrl || shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open PDF in viewer"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f0f4f9] px-2.5 py-1 text-[11px] font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] dark:bg-[#27272a] dark:text-[#f4f4f5]"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Open</span>
              </a>
            </div>
          )}

          {!shareUrl && shareWarning && (
            <div className="rounded-xl bg-white/75 px-3 py-2 text-[11px] text-[#5f6368] dark:bg-black/50 dark:text-[#a1a1aa]">
              Note: {shareWarning}
            </div>
          )}

          {/* Rendered Page Preview Strip */}
          {showPreview && pagePreviews.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-[#3c4043] dark:text-[#d4d4d8]">
                PDF Preview (tap any page to enlarge)
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {pagePreviews.map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setZoomedPage(src)}
                    className="group relative shrink-0 overflow-hidden rounded-lg border border-black/15 bg-white shadow-sm transition-transform hover:scale-[1.02] dark:border-white/15"
                  >
                    <img
                      src={src}
                      alt={`PDF page ${i + 1}`}
                      className="h-40 w-[113px] object-cover sm:h-44 sm:w-[124px]"
                    />
                    <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                      {i + 1}/{pdfPageCount}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Slides / Images Strip with Reorder Controls */}
      {slides.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              Included Slides / Images ({slides.length})
            </h3>
            <button
              type="button"
              onClick={() => {
                setSlides([]);
                invalidateBuiltPdf();
              }}
              className="text-[11px] font-medium text-[#b3261e] hover:underline dark:text-[#f2b8b5]"
            >
              Clear all
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {slides.map((s, idx) => (
              <div
                key={s.id}
                className="group relative overflow-hidden rounded-xl border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#171719]"
              >
                <img
                  src={s.dataUrl}
                  alt={s.label}
                  className="aspect-video w-full object-cover"
                />
                <div className="flex items-center justify-between gap-1 px-2 py-1 text-[10.5px] text-[#5f6368] dark:text-[#a1a1aa]">
                  <span className="truncate">
                    #{idx + 1} · {s.label}
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSlide(idx, -1)}
                      aria-label={`Move ${s.label} left`}
                      className="rounded p-0.5 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === slides.length - 1}
                      onClick={() => moveSlide(idx, 1)}
                      aria-label={`Move ${s.label} right`}
                      className="rounded p-0.5 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSlide(s.id)}
                      aria-label={`Remove ${s.label}`}
                      className="rounded p-0.5 text-[#b3261e] hover:bg-red-50 dark:text-[#f2b8b5] dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Structured Notes Summary */}
      {result && mode !== 'slides' && (
        <div className="rounded-2xl border border-black/[0.08] bg-white p-4 text-xs leading-relaxed dark:border-white/[0.08] dark:bg-[#111113]">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              {result.notes.title}
            </h3>
            <span className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
              {result.sourceType === 'topic'
                ? 'Generated from topic / text'
                : result.transcriptUsed
                  ? 'From video captions'
                  : 'From video title & topic search'}
            </span>
          </div>
          <p className="mb-3 text-[#444746] dark:text-[#d4d4d8]">{result.notes.summary}</p>
          <div className="space-y-2.5">
            {(result.notes.sections || []).slice(0, 4).map((sec, i) => (
              <div key={i}>
                <div className="font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                  {i + 1}. {sec.heading}
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#444746] dark:text-[#d4d4d8]">
                  {(sec.bullets || []).slice(0, 3).map((b, bi) => (
                    <li key={bi}>{b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lightbox for Enlarged PDF Page Preview */}
      {zoomedPage && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setZoomedPage(null)}
        >
          <button
            type="button"
            aria-label="Close page preview"
            onClick={() => setZoomedPage(null)}
            className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={zoomedPage}
            alt="Enlarged PDF page"
            className="max-h-[88vh] max-w-full rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};

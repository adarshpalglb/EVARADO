import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Disc3,
  Download,
  Loader2,
  Music,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { CREDIT_COSTS, PlanTier } from '../lib/types';
import { VOICE_PERSONAS } from '../lib/voices';
import { renderSongToWav } from '../lib/songMixer';
import { CreditSymbol } from './CreditSymbol';

interface SongApiResponse {
  id: string;
  title: string;
  genre: string;
  language: string;
  mode: 'clip' | 'full';
  voiceId: string;
  moodTag: string;
  lyrics: string;
  bpm: number;
  keyRoot: string;
  scale: 'major' | 'minor';
  chords: number[][];
  durationSec: number;
  vocalAudioBase64: string | null;
  vocalMimeType: string;
  cost: number;
}

const GENRES = [
  'Bollywood Romantic',
  'Lo-Fi Chill',
  'Punjabi Beat',
  'Acoustic Indie',
  'Devotional / Bhajan',
  'Hip-Hop / Rap',
  'Pop Anthem',
  'Cinematic BGM',
] as const;

const SONG_LANGUAGES = [
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'hi', label: 'Hindi' },
  { id: 'en', label: 'English' },
  { id: 'instrumental', label: 'Instrumental' },
] as const;

interface SongStudioPanelProps {
  plan: PlanTier;
  selectedVoiceId?: string;
  onShowToast: (msg: string) => void;
  onCreditsConsumed: () => void;
  onSaveSong?: (song: {
    title: string;
    prompt: string;
    genre: string;
    language: string;
    moodTag: string;
    bpm: number;
    keyRoot: string;
    scale: 'major' | 'minor';
    durationSec: number;
    lyrics: string;
  }) => void;
  onRequireAuth?: () => void;
  onLimitReached?: () => void;
}

export const SongStudioPanel: React.FC<SongStudioPanelProps> = ({
  plan,
  selectedVoiceId = 'priya',
  onShowToast,
  onCreditsConsumed,
  onSaveSong,
  onRequireAuth,
  onLimitReached,
}) => {
  const [prompt, setPrompt] = useState('');
  const [customLyrics, setCustomLyrics] = useState('');
  const [genre, setGenre] = useState<string>(GENRES[0]);
  const [language, setLanguage] = useState<'hinglish' | 'hi' | 'en' | 'instrumental'>('hinglish');
  const [mode, setMode] = useState<'clip' | 'full'>('clip');
  const [voiceId, setVoiceId] = useState<string>(selectedVoiceId);

  const [isGenerating, setIsGenerating] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [songData, setSongData] = useState<SongApiResponse | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [includeVocals, setIncludeVocals] = useState(true);
  const [isRemixing, setIsRemixing] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current);
      }
    };
  }, []);

  const buildMixedTrack = async (data: SongApiResponse, withVocals: boolean) => {
    const rendered = await renderSongToWav({
      title: data.title,
      genre: data.genre,
      bpm: data.bpm,
      keyRoot: data.keyRoot,
      scale: data.scale,
      chords: data.chords,
      durationSec: data.durationSec,
      includeVocals: withVocals && Boolean(data.vocalAudioBase64),
      vocalAudioBase64: data.vocalAudioBase64,
      vocalMimeType: data.vocalMimeType,
    });
    if (currentUrlRef.current) URL.revokeObjectURL(currentUrlRef.current);
    currentUrlRef.current = rendered.url;
    setAudioUrl(rendered.url);
    setDurationSec(Math.round(rendered.durationSec));
  };

  const handleGenerate = async () => {
    if (!prompt.trim() && !customLyrics.trim()) {
      onShowToast('Song ka idea ya lyrics likhein');
      return;
    }
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      onRequireAuth?.();
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);
    setStatusNote('Composing original melody, chords & lyrics...');

    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/audio/song', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          prompt: prompt.trim(),
          customLyrics: customLyrics.trim(),
          genre,
          language,
          mode,
          voiceId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 && data?.code === 'DAILY_LIMIT_EXCEEDED') {
          onLimitReached?.();
        }
        throw new Error(data?.error || 'Song generation failed.');
      }

      const song = data as SongApiResponse;
      setSongData(song);
      const wantVocals = song.language !== 'instrumental' && Boolean(song.vocalAudioBase64);
      setIncludeVocals(wantVocals);
      setStatusNote('Mixing studio backing track & vocals...');
      await buildMixedTrack(song, wantVocals);
      onSaveSong?.({
        title: song.title || 'EVARADO Song',
        prompt: prompt.trim() || customLyrics.trim().slice(0, 180) || `${song.genre} song`,
        genre: song.genre,
        language: song.language,
        moodTag: song.moodTag,
        bpm: song.bpm,
        keyRoot: song.keyRoot,
        scale: song.scale,
        durationSec: song.durationSec,
        lyrics: song.lyrics || customLyrics.trim(),
      });
      onCreditsConsumed();
      onShowToast(
        plan === 'free'
          ? `Song ready & saved in Recent! (${CREDIT_COSTS.song} credits used)`
          : 'Song ready & saved in Recent!'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate song right now.';
      setErrorMsg(msg);
      onShowToast(msg);
    } finally {
      setIsGenerating(false);
      setStatusNote('');
    }
  };

  const handleToggleVocals = async (nextWithVocals: boolean) => {
    if (!songData || !songData.vocalAudioBase64) return;
    setIncludeVocals(nextWithVocals);
    setIsRemixing(true);
    try {
      await buildMixedTrack(songData, nextWithVocals);
    } finally {
      setIsRemixing(false);
    }
  };

  const handleDownload = () => {
    if (!audioUrl || !songData) return;
    const slug = songData.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 36);
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = `${slug || 'chanakya-song'}${includeVocals ? '' : '-instrumental'}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onShowToast('Song downloaded (.wav)');
  };

  const handleCopyLyrics = async () => {
    if (!songData?.lyrics) return;
    try {
      await navigator.clipboard.writeText(`${songData.title}\n\n${songData.lyrics}`);
      setCopiedLyrics(true);
      onShowToast('Lyrics copied');
      window.setTimeout(() => setCopiedLyrics(false), 1800);
    } catch {
      onShowToast('Unable to copy lyrics');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Left column: Controls */}
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
            Song topic or vibe
          </label>
          <textarea
            rows={2}
            maxLength={600}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Baarish ki shaam, chai aur dosti par ek soulful romantic song"
            className="w-full resize-none rounded-2xl bg-[#f0f4f9] px-4 py-3 text-sm text-[#1f1f1f] placeholder-[#5f6368] outline-none ring-1 ring-transparent focus:bg-white focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:focus:bg-black"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
            Custom lyrics (optional)
          </label>
          <textarea
            rows={2}
            maxLength={1200}
            value={customLyrics}
            onChange={(e) => setCustomLyrics(e.target.value)}
            placeholder="Apne khud ke lines yahan likhein, ya khaali chhod dein — AI khud likh dega"
            className="w-full resize-none rounded-2xl bg-[#f0f4f9] px-4 py-2.5 text-sm text-[#1f1f1f] placeholder-[#5f6368] outline-none ring-1 ring-transparent focus:bg-white focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:focus:bg-black"
          />
        </div>

        {/* Genre */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
            Genre &amp; Beat Style
          </label>
          <div className="flex flex-wrap gap-1.5">
            {GENRES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGenre(g)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  genre === g
                    ? 'bg-[#1a73e8] text-white dark:bg-[#f4f4f5] dark:text-black'
                    : 'bg-[#f0f4f9] text-[#444746] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        {/* Language & Length */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
              Language
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {SONG_LANGUAGES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setLanguage(l.id)}
                  className={`rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                    language === l.id
                      ? 'bg-[#e8f0fe] text-[#1a73e8] ring-1 ring-[#1a73e8]/40 dark:bg-[#27272a] dark:text-[#f4f4f5]'
                      : 'bg-[#f0f4f9] text-[#444746] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
              Track Length
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMode('clip')}
                className={`rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                  mode === 'clip'
                    ? 'bg-[#e8f0fe] text-[#1a73e8] ring-1 ring-[#1a73e8]/40 dark:bg-[#27272a] dark:text-[#f4f4f5]'
                    : 'bg-[#f0f4f9] text-[#444746] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                }`}
              >
                30s Reel
              </button>
              <button
                type="button"
                onClick={() => setMode('full')}
                className={`rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                  mode === 'full'
                    ? 'bg-[#e8f0fe] text-[#1a73e8] ring-1 ring-[#1a73e8]/40 dark:bg-[#27272a] dark:text-[#f4f4f5]'
                    : 'bg-[#f0f4f9] text-[#444746] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                }`}
              >
                Full (~60s)
              </button>
            </div>
          </div>
        </div>

        {/* Vocal Voice selector */}
        {language !== 'instrumental' && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
              Vocal Voice
            </label>
            <div className="flex flex-wrap gap-1.5">
              {VOICE_PERSONAS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVoiceId(v.id)}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors ${
                    voiceId === v.id
                      ? 'bg-[#188038] text-white dark:bg-[#81c995] dark:text-[#0b2e13]'
                      : 'bg-[#f0f4f9] text-[#444746] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                  }`}
                >
                  {v.name} · {v.gender === 'male' ? 'M' : 'F'}
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={isGenerating}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#1a73e8] via-[#4f46e5] to-[#0ea5a4] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{statusNote || 'Creating song...'}</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>Generate Song</span>
              {plan === 'free' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold">
                  <CreditSymbol size={11} /> {CREDIT_COSTS.song}
                </span>
              )}
            </>
          )}
        </button>

        {errorMsg && (
          <p className="rounded-xl bg-[#fce8e6] px-3.5 py-2 text-xs text-[#b3261e] dark:bg-[#3c2322] dark:text-[#f28b82]">
            {errorMsg}
          </p>
        )}
      </div>

      {/* Right column: Studio Player & Lyrics */}
      <div className="flex flex-col gap-4">
        <div className="rounded-3xl bg-gradient-to-br from-[#0f172a] via-[#1e1b4b] to-[#0f766e] p-5 text-white shadow-md">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-sm ${
                  isGenerating ? 'animate-spin' : ''
                }`}
              >
                {songData ? <Disc3 className="h-6 w-6 text-[#99f6e4]" /> : <Music className="h-6 w-6 text-[#a8c7fa]" />}
              </div>
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-semibold">
                  {songData ? songData.title : 'Your Song Studio'}
                </h3>
                <p className="mt-0.5 text-xs text-white/75">
                  {songData
                    ? `${songData.genre} · ${songData.bpm} BPM · Key ${songData.keyRoot} ${songData.scale}${durationSec ? ` · ${durationSec}s` : ''}`
                    : `${genre} · ${mode === 'full' ? '~60s Full Track' : '30s Reel Clip'} · Stereo WAV`}
                </p>
              </div>
            </div>
          </div>

          {audioUrl ? (
            <div className="mt-4 space-y-3">
              <audio
                key={audioUrl}
                controls
                src={audioUrl}
                className="w-full rounded-xl"
                preload="metadata"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {songData?.vocalAudioBase64 && (
                  <button
                    type="button"
                    disabled={isRemixing}
                    onClick={() => void handleToggleVocals(!includeVocals)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/25 disabled:opacity-60"
                  >
                    {isRemixing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : includeVocals ? (
                      <Volume2 className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                    <span>{includeVocals ? 'Vocals + Beat' : 'Instrumental Only'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#0f172a] transition-colors hover:bg-[#e8f0fe]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Song (.wav)</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5 rounded-2xl border border-white/15 bg-white/5 px-4 py-6 text-center text-xs leading-relaxed text-white/75">
              Apna topic ya lyrics likhkar <strong>Generate Song</strong> dabaiye. AI original lyrics, chords, backing beat, aur real voice vocals mix karke downloadable stereo song bana dega.
            </div>
          )}
        </div>

        {/* Lyrics card */}
        {songData?.lyrics && (
          <div className="flex-1 rounded-2xl bg-[#f0f4f9] p-4 dark:bg-[#1c1c1f]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Lyrics
              </span>
              <button
                type="button"
                onClick={() => void handleCopyLyrics()}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#1a73e8] hover:bg-black/[0.05] dark:text-[#f4f4f5] dark:hover:bg-white/[0.08]"
              >
                {copiedLyrics ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedLyrics ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="custom-scrollbar max-h-56 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#2c2f33] dark:text-[#d6d9dc]">
              {songData.lyrics}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};

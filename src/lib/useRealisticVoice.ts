import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from './firebase';
import { LanguageMode } from './types';
import { DEFAULT_VOICE_ID, getVoiceById } from './voices';

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' code block omitted ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\|[-:\s]+\|/g, ' ')
    .replace(/[#*_>~[\]()|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1400);
}

export function useRealisticVoice(language: LanguageMode, defaultVoiceId?: string) {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
    setLoadingId(null);
  }, []);

  useEffect(() => {
    return () => {
      stop();
      cacheRef.current.forEach((url) => URL.revokeObjectURL(url));
      cacheRef.current.clear();
    };
  }, [stop]);

  const fallbackBrowserSpeak = useCallback(
    (id: string, cleanText: string, langCode: string, onEnd?: () => void) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingId(null);
        setLoadingId(null);
        onEnd?.();
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = langCode;
      utter.rate = 1.0;
      utter.onend = () => {
        setSpeakingId(null);
        onEnd?.();
      };
      utter.onerror = () => {
        setSpeakingId(null);
        onEnd?.();
      };
      setLoadingId(null);
      setSpeakingId(id);
      window.speechSynthesis.speak(utter);
    },
    []
  );

  const playUrl = useCallback((id: string, url: string, onEnd?: () => void) => {
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => {
      if (audioRef.current === audio) audioRef.current = null;
      setSpeakingId(null);
      onEnd?.();
    };
    audio.onerror = () => {
      if (audioRef.current === audio) audioRef.current = null;
      setSpeakingId(null);
      onEnd?.();
    };
    setLoadingId(null);
    setSpeakingId(id);
    audio.play().catch(() => {
      if (audioRef.current === audio) audioRef.current = null;
      setSpeakingId(null);
      onEnd?.();
    });
  }, []);

  const speak = useCallback(
    async (
      id: string,
      rawText: string,
      opts?: { voiceId?: string; onEnd?: () => void; toggleIfSame?: boolean }
    ) => {
      const toggle = opts?.toggleIfSame !== false;
      if (toggle && (speakingId === id || loadingId === id)) {
        stop();
        return;
      }
      stop();

      const clean = cleanTextForSpeech(rawText);
      if (!clean) {
        opts?.onEnd?.();
        return;
      }

      const voice = getVoiceById(opts?.voiceId || defaultVoiceId || DEFAULT_VOICE_ID);
      const cacheKey = `${voice.id}::${language}::${clean}`;
      const cachedUrl = cacheRef.current.get(cacheKey);
      if (cachedUrl) {
        playUrl(id, cachedUrl, opts?.onEnd);
        return;
      }

      const langCode =
        language === 'hi' ? 'hi-IN' : language === 'hinglish' ? 'en-IN' : voice.language;
      const controller = new AbortController();
      abortRef.current = controller;
      setLoadingId(id);

      try {
        const currentUser = auth.currentUser;
        const idToken = currentUser ? await currentUser.getIdToken() : '';
        const res = await fetch('/api/audio/tts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          signal: controller.signal,
          body: JSON.stringify({
            text: clean,
            voiceId: voice.id,
            language,
          }),
        });

        if (!res.ok) {
          throw new Error(`TTS HTTP ${res.status}`);
        }
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        const objectUrl = URL.createObjectURL(blob);
        if (cacheRef.current.size > 30) {
          const oldestKey = cacheRef.current.keys().next().value;
          if (oldestKey) {
            const oldUrl = cacheRef.current.get(oldestKey);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            cacheRef.current.delete(oldestKey);
          }
        }
        cacheRef.current.set(cacheKey, objectUrl);
        playUrl(id, objectUrl, opts?.onEnd);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        // Graceful browser fallback only if server TTS is unreachable
        fallbackBrowserSpeak(id, clean, langCode, opts?.onEnd);
      }
    },
    [defaultVoiceId, fallbackBrowserSpeak, language, loadingId, playUrl, speakingId, stop]
  );

  return {
    speakingId,
    loadingId,
    speak,
    stop,
  };
}

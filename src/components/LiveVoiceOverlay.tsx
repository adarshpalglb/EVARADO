import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Gauge,
  Hand,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { ClientContextPayload, LanguageMode, ModelTier } from '../lib/types';
import { DEFAULT_VOICE_ID, getVoiceById, VOICE_PERSONAS } from '../lib/voices';
import { LuminaStar } from './LuminaStar';

interface VoiceTurn {
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
}

interface LiveVoiceOverlayProps {
  open: boolean;
  onClose: () => void;
  language: LanguageMode;
  modelTier: ModelTier;
  isOwner?: boolean;
  systemInstruction?: string;
  selectedVoiceId?: string;
  onSelectVoice?: (voiceId: string) => void;
  initialHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  clientContext?: ClientContextPayload;
  onTurnComplete: (userText: string, aiText: string) => void;
  onRequireAuth?: () => void;
}

type VoicePhase =
  | 'idle'
  | 'listening'
  | 'hearing'
  | 'thinking'
  | 'speaking'
  | 'paused'
  | 'unsupported';

const SPEED_OPTIONS = [0.85, 1, 1.15] as const;
const MAX_TURN_MS = 22_000;
// Balanced human thinking pause (1.05s) + instant barge-in if user continues speaking!
const SILENCE_SEND_MS = 1_050;
const MIN_SPEECH_MS = 260;
const PCM_SAMPLE_RATE = 24000;

function pickBestAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const m of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      // ignore
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read audio clip'));
    reader.readAsDataURL(blob);
  });
}

function base64PcmToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const byteLen = binary.length - (binary.length % 2);
  const samples = new Float32Array(new ArrayBuffer(byteLen * 2));
  for (let i = 0; i < samples.length; i++) {
    const lo = binary.charCodeAt(i * 2);
    const hi = binary.charCodeAt(i * 2 + 1);
    let val = (hi << 8) | lo;
    if (val >= 0x8000) val -= 0x10000;
    samples[i] = val / 32768;
  }
  return samples;
}

export const LiveVoiceOverlay: React.FC<LiveVoiceOverlayProps> = ({
  open,
  onClose,
  language,
  selectedVoiceId = DEFAULT_VOICE_ID,
  onSelectVoice,
  initialHistory = [],
  clientContext,
  onTurnComplete,
  onRequireAuth,
}) => {
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [easyMode, setEasyMode] = useState(true);
  const [speechSpeed, setSpeechSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [showTranscript, setShowTranscript] = useState(false);
  const [showVoices, setShowVoices] = useState(false);
  const [userCaption, setUserCaption] = useState('');
  const [aiCaption, setAiCaption] = useState('');
  const [mergedPreview, setMergedPreview] = useState('');
  const [errorNote, setErrorNote] = useState('');
  const [activeVoiceId, setActiveVoiceId] = useState(selectedVoiceId);
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [energy, setEnergy] = useState(0);

  // Progressive gapless PCM playback AudioContext
  const playCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const streamEndedRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);
  const pendingFallbackTextRef = useRef<string | null>(null);

  // ALWAYS-ON single microphone hardware stream (stays warm across listening/thinking/speaking!)
  const micStreamRef = useRef<MediaStream | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);
  const mimeTypeRef = useRef('');

  // Full-duplex Voice Activity Detection (VAD) state
  const phaseRef = useRef<VoicePhase>('idle');
  const hasSpokenRef = useRef(false);
  const speechStartedAtRef = useRef(0);
  const lastLoudAtRef = useRef(0);
  const recordStartedAtRef = useRef(0);
  const bargeInStartedAtRef = useRef(0);
  const noiseFloorRef = useRef(0.022);
  const energyPhaseRef = useRef(0);
  const aiSpeakingStartedAtRef = useRef(0);

  // Thought-merging queue (combines interrupted unfinished speech with continuation!)
  const currentTurnAudioRef = useRef<{ data: string; mimeType: string } | null>(null);
  const currentTurnUserTextRef = useRef('');
  const pendingUserTextPartsRef = useRef<string[]>([]);
  const pendingAudioClipsRef = useRef<Array<{ data: string; mimeType: string }>>([]);
  const committedCurrentTurnRef = useRef(false);

  // Network & lifecycle refs
  const turnAbortRef = useRef<AbortController | null>(null);
  const activeRef = useRef(false);
  const mutedRef = useRef(false);
  const pausedRef = useRef(false);
  const easyModeRef = useRef(true);
  const speedRef = useRef<(typeof SPEED_OPTIONS)[number]>(1);
  const voiceIdRef = useRef(selectedVoiceId);
  const clientContextRef = useRef<ClientContextPayload | undefined>(clientContext);
  const historyRef = useRef<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const runVoiceTurnRef = useRef<
    (opts: { blob?: Blob; mimeType?: string; textPrompt?: string }) => Promise<void>
  >(async () => {});
  const startRecordingOnWarmStreamRef = useRef<() => void>(() => {});
  const handleBargeInRef = useRef<(fromPhase: VoicePhase) => void>(() => {});

  const updatePhase = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  useEffect(() => {
    setActiveVoiceId(selectedVoiceId);
    voiceIdRef.current = selectedVoiceId;
  }, [selectedVoiceId]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    easyModeRef.current = easyMode;
  }, [easyMode]);

  useEffect(() => {
    speedRef.current = speechSpeed;
  }, [speechSpeed]);

  useEffect(() => {
    clientContextRef.current = clientContext;
  }, [clientContext]);

  useEffect(() => {
    if (showTranscript) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [turns, userCaption, aiCaption, showTranscript]);

  const ensurePlayCtx = useCallback(() => {
    if (!playCtxRef.current || playCtxRef.current.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      playCtxRef.current = new AudioCtx();
    }
    if (playCtxRef.current.state === 'suspended') {
      void playCtxRef.current.resume().catch(() => {});
    }
    return playCtxRef.current;
  }, []);

  const stopRecorderOnly = useCallback((discard = true) => {
    discardRecordingRef.current = discard;
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  const stopAudioPlayback = useCallback(() => {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    pendingFallbackTextRef.current = null;
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current = [];
    nextPlayTimeRef.current = 0;
    streamEndedRef.current = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const stopMicHardware = useCallback(() => {
    if (vadRafRef.current !== null) {
      window.cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    stopRecorderOnly(true);
    analyserRef.current = null;
    if (meterCtxRef.current) {
      void meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setEnergy(0);
  }, [stopRecorderOnly]);

  const stopAll = useCallback(() => {
    activeRef.current = false;
    turnAbortRef.current?.abort();
    turnAbortRef.current = null;
    stopMicHardware();
    stopAudioPlayback();
    pendingUserTextPartsRef.current = [];
    pendingAudioClipsRef.current = [];
    currentTurnAudioRef.current = null;
    currentTurnUserTextRef.current = '';
    setMergedPreview('');
    if (playCtxRef.current) {
      void playCtxRef.current.close().catch(() => {});
      playCtxRef.current = null;
    }
  }, [stopAudioPlayback, stopMicHardware]);

  const clearPendingContext = useCallback(() => {
    pendingUserTextPartsRef.current = [];
    pendingAudioClipsRef.current = [];
    currentTurnAudioRef.current = null;
    currentTurnUserTextRef.current = '';
    setMergedPreview('');
  }, []);

  // Interrupt AI cleanly and preserve interrupted unfinished thought so the next answer merges BOTH!
  const handleBargeIn = useCallback(
    (fromPhase: VoicePhase) => {
      turnAbortRef.current?.abort();
      turnAbortRef.current = null;
      const elapsedSinceSpeak =
        fromPhase === 'speaking' && aiSpeakingStartedAtRef.current
          ? Date.now() - aiSpeakingStartedAtRef.current
          : 0;
      stopAudioPlayback();

      // Preserve unfinished/interrupted user part if AI hadn't finished replying yet
      const shouldMergePrevious =
        fromPhase === 'thinking' || (fromPhase === 'speaking' && elapsedSinceSpeak < 3500);

      if (shouldMergePrevious && !committedCurrentTurnRef.current) {
        const priorText = currentTurnUserTextRef.current.trim();
        const priorAudio = currentTurnAudioRef.current;
        if (priorText) {
          pendingUserTextPartsRef.current = [...pendingUserTextPartsRef.current.slice(-2), priorText];
          setMergedPreview(pendingUserTextPartsRef.current.join(' '));
        } else if (priorAudio) {
          pendingAudioClipsRef.current = [...pendingAudioClipsRef.current.slice(-1), priorAudio];
          setMergedPreview('Pichhli baat yaad hai — ab aage boliye...');
        }
      } else if (fromPhase === 'speaking' && elapsedSinceSpeak < 2600 && currentTurnUserTextRef.current.trim()) {
        // Even if text finished streaming, user interrupted early in audio — carry context gently
        pendingUserTextPartsRef.current = [
          ...pendingUserTextPartsRef.current.slice(-1),
          currentTurnUserTextRef.current.trim(),
        ];
        setMergedPreview(pendingUserTextPartsRef.current.join(' '));
      }

      currentTurnAudioRef.current = null;
      currentTurnUserTextRef.current = '';
      setAiCaption('');
      setUserCaption('');
      setPaused(false);
      pausedRef.current = false;
      setMuted(false);
      mutedRef.current = false;
      bargeInStartedAtRef.current = 0;

      // Immediately start capturing the new speech on the already-warm microphone stream!
      startRecordingOnWarmStreamRef.current();
    },
    [stopAudioPlayback]
  );

  // Start recording on the already-open mic stream (0ms hardware lag!)
  const startRecordingOnWarmStream = useCallback(() => {
    if (!activeRef.current || mutedRef.current || pausedRef.current) return;
    const stream = micStreamRef.current;
    if (!stream || !stream.active) {
      updatePhase('idle');
      return;
    }

    stopRecorderOnly(true);
    chunksRef.current = [];
    hasSpokenRef.current = false;
    speechStartedAtRef.current = 0;
    lastLoudAtRef.current = 0;
    bargeInStartedAtRef.current = 0;
    recordStartedAtRef.current = Date.now();
    discardRecordingRef.current = false;

    try {
      const mime = mimeTypeRef.current;
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const shouldDiscard = discardRecordingRef.current;
        const usedMime = recorder.mimeType || mime || 'audio/webm';
        const recorded = chunksRef.current.slice();
        chunksRef.current = [];
        if (shouldDiscard || !activeRef.current || mutedRef.current || pausedRef.current) return;
        const blob = new Blob(recorded, { type: usedMime });
        if (blob.size < 550) {
          startRecordingOnWarmStreamRef.current();
          return;
        }
        void runVoiceTurnRef.current({ blob, mimeType: usedMime });
      };

      recorderRef.current = recorder;
      recorder.start(150);
      updatePhase('listening');
    } catch {
      updatePhase('idle');
    }
  }, [stopRecorderOnly, updatePhase]);

  const finishCurrentRecording = useCallback(
    (discard = false) => {
      stopRecorderOnly(discard);
    },
    [stopRecorderOnly]
  );

  // Persistent Always-On Full-Duplex VAD loop (monitors mic during listening, hearing, thinking & speaking!)
  const startVadLoop = useCallback(() => {
    if (vadRafRef.current !== null) window.cancelAnimationFrame(vadRafRef.current);

    const timeDomain = new Uint8Array(256);
    const loop = () => {
      if (!activeRef.current || mutedRef.current || pausedRef.current) {
        setEnergy(0);
        return;
      }

      const analyser = analyserRef.current;
      const currentPhase = phaseRef.current;

      if (analyser) {
        analyser.getByteTimeDomainData(timeDomain);
        let sumSq = 0;
        for (let i = 0; i < timeDomain.length; i++) {
          const v = (timeDomain[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / timeDomain.length);
        const now = Date.now();

        // Smooth ambient noise calibration when idle/listening (not while speaking)
        if (currentPhase === 'listening' && !hasSpokenRef.current && rms < 0.085) {
          noiseFloorRef.current = Math.max(
            0.012,
            Math.min(0.068, noiseFloorRef.current * 0.92 + rms * 0.08)
          );
        }

        const micLevel = Math.min(1, Math.max(0, (rms - noiseFloorRef.current * 0.45) * 7.0));

        if (currentPhase === 'speaking') {
          // Visual speaking wave + echo-resistant sustained-speech barge-in detection!
          energyPhaseRef.current += 0.22;
          const wave =
            0.34 +
            Math.abs(Math.sin(energyPhaseRef.current)) * 0.44 +
            Math.abs(Math.sin(energyPhaseRef.current * 2.1 + 0.6)) * 0.22;
          setEnergy(Math.min(1, wave));

          const bargeThreshold = Math.max(0.072, noiseFloorRef.current * 3.15);
          if (rms > bargeThreshold) {
            if (!bargeInStartedAtRef.current) bargeInStartedAtRef.current = now;
            if (now - bargeInStartedAtRef.current >= 210) {
              handleBargeInRef.current('speaking');
            }
          } else {
            bargeInStartedAtRef.current = 0;
          }
        } else if (currentPhase === 'thinking') {
          // User continued speaking while AI was loading answer -> STOP loading & LISTEN FIRST!
          setEnergy(micLevel * 0.85);
          const interruptThreshold = Math.max(0.048, noiseFloorRef.current * 2.45);
          if (rms > interruptThreshold) {
            if (!bargeInStartedAtRef.current) bargeInStartedAtRef.current = now;
            if (now - bargeInStartedAtRef.current >= 150) {
              handleBargeInRef.current('thinking');
            }
          } else {
            bargeInStartedAtRef.current = 0;
          }
        } else if (currentPhase === 'listening' || currentPhase === 'hearing') {
          setEnergy(micLevel);
          const speechThreshold = Math.max(0.036, noiseFloorRef.current * 2.05);
          const elapsed = now - recordStartedAtRef.current;

          if (rms > speechThreshold && elapsed > 120) {
            if (!hasSpokenRef.current) {
              hasSpokenRef.current = true;
              speechStartedAtRef.current = now;
              updatePhase('hearing');
            }
            lastLoudAtRef.current = now;
          }

          if (
            hasSpokenRef.current &&
            now - speechStartedAtRef.current >= MIN_SPEECH_MS &&
            now - lastLoudAtRef.current >= SILENCE_SEND_MS
          ) {
            finishCurrentRecording(false);
          } else if (elapsed >= MAX_TURN_MS) {
            finishCurrentRecording(!hasSpokenRef.current);
            if (!hasSpokenRef.current) {
              startRecordingOnWarmStreamRef.current();
            }
          }
        }
      }

      vadRafRef.current = window.requestAnimationFrame(loop);
    };

    vadRafRef.current = window.requestAnimationFrame(loop);
  }, [finishCurrentRecording, updatePhase]);

  // Open single persistent hardware mic stream ONCE when live session starts/resumes
  const ensureMicOpenAndListen = useCallback(async () => {
    if (!activeRef.current || mutedRef.current || pausedRef.current) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      updatePhase('unsupported');
      setErrorNote('Voice recording is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (micStreamRef.current && micStreamRef.current.active) {
      startRecordingOnWarmStreamRef.current();
      startVadLoop();
      return;
    }

    setErrorNote('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!activeRef.current || mutedRef.current || pausedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      micStreamRef.current = stream;
      mimeTypeRef.current = pickBestAudioMime();

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      meterCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.55;
      source.connect(analyser);
      analyserRef.current = analyser;

      startRecordingOnWarmStreamRef.current();
      startVadLoop();
    } catch (err) {
      const name = (err as Error)?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorNote(
          'Microphone blocked! Address bar me lock icon par click karke Microphone Allow karein.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorNote('Koi microphone device nahi mila. Headset ya mic connect karke try karein.');
      } else {
        setErrorNote('Microphone start nahi ho paya. Tap orb karke dobara try karein.');
      }
      updatePhase('idle');
    }
  }, [startVadLoop, updatePhase]);

  const scheduleNextListen = useCallback(() => {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (activeRef.current && !mutedRef.current && !pausedRef.current) {
      // Only clear pending parts after a clean full answer finished
      if (committedCurrentTurnRef.current) {
        clearPendingContext();
      }
      if (micStreamRef.current && micStreamRef.current.active) {
        startRecordingOnWarmStreamRef.current();
      } else {
        void ensureMicOpenAndListen();
      }
    } else if (activeRef.current) {
      updatePhase(pausedRef.current ? 'paused' : 'idle');
    }
  }, [clearPendingContext, ensureMicOpenAndListen, updatePhase]);

  const schedulePcmChunk = useCallback(
    (base64Pcm: string) => {
      if (!activeRef.current || pausedRef.current || phaseRef.current === 'hearing') return;
      try {
        const ctx = ensurePlayCtx();
        const floatSamples = base64PcmToFloat32(base64Pcm);
        if (floatSamples.length === 0) return;

        const buffer = ctx.createBuffer(1, floatSamples.length, PCM_SAMPLE_RATE);
        buffer.copyToChannel(floatSamples, 0);

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = speedRef.current;
        source.connect(ctx.destination);

        const now = ctx.currentTime;
        const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
        nextPlayTimeRef.current = startAt + buffer.duration / speedRef.current;

        activeSourcesRef.current.push(source);
        source.onended = () => {
          activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
          if (
            streamEndedRef.current &&
            activeSourcesRef.current.length === 0 &&
            phaseRef.current === 'speaking'
          ) {
            scheduleNextListen();
          }
        };

        source.start(startAt);
        if (phaseRef.current !== 'speaking') {
          aiSpeakingStartedAtRef.current = Date.now();
          updatePhase('speaking');
        }
      } catch {
        // ignore malformed chunk
      }
    },
    [ensurePlayCtx, scheduleNextListen, updatePhase]
  );

  const fallbackBrowserSpeak = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        scheduleNextListen();
        return;
      }
      const voice = getVoiceById(voiceIdRef.current);
      const utter = new SpeechSynthesisUtterance(text.slice(0, 500));
      utter.lang =
        language === 'hi' ? 'hi-IN' : language === 'hinglish' ? 'en-IN' : voice.language;
      utter.rate = speedRef.current;
      utter.onend = () => {
        if (phaseRef.current === 'speaking') scheduleNextListen();
      };
      utter.onerror = () => {
        if (phaseRef.current === 'speaking') scheduleNextListen();
      };
      aiSpeakingStartedAtRef.current = Date.now();
      updatePhase('speaking');
      window.speechSynthesis.speak(utter);
    },
    [language, scheduleNextListen, updatePhase]
  );

  // ULTRA-FAST Single-Hop Turn with Thought Merging
  const runVoiceTurn = useCallback(
    async ({ blob, mimeType, textPrompt }: { blob?: Blob; mimeType?: string; textPrompt?: string }) => {
      if (!activeRef.current || pausedRef.current || mutedRef.current) return;

      stopAudioPlayback();
      ensurePlayCtx();
      committedCurrentTurnRef.current = false;
      currentTurnUserTextRef.current = textPrompt || '';
      currentTurnAudioRef.current = null;
      bargeInStartedAtRef.current = 0;

      updatePhase('thinking');
      setErrorNote('');
      setAiCaption('');
      if (textPrompt) setUserCaption(textPrompt);

      const controller = new AbortController();
      turnAbortRef.current = controller;

      const priorText = pendingUserTextPartsRef.current.join(' ').trim();
      const priorClips = pendingAudioClipsRef.current.slice(-2);

      try {
        const currentUser = auth.currentUser;
        if (!currentUser || !currentUser.emailVerified) {
          stopAll();
          onClose();
          onRequireAuth?.();
          return;
        }
        const [audioBase64, idToken] = await Promise.all([
          blob ? blobToBase64(blob) : Promise.resolve(''),
          currentUser.getIdToken(),
        ]);
        if (controller.signal.aborted || !activeRef.current) return;

        // Save current turn's raw audio in case user speaks AGAIN before transcription returns!
        if (audioBase64) {
          currentTurnAudioRef.current = { data: audioBase64, mimeType: mimeType || 'audio/webm' };
        }

        const res = await fetch('/api/audio/voice-turn', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            ...(audioBase64 ? { audioBase64, mimeType: mimeType || 'audio/webm' } : {}),
            ...(textPrompt ? { textPrompt } : {}),
            ...(priorText ? { previousUserText: priorText } : {}),
            ...(priorClips.length > 0 ? { previousAudioClips: priorClips } : {}),
            voiceId: voiceIdRef.current,
            language,
            easyMode: easyModeRef.current,
            history: historyRef.current.slice(-6),
            clientContext: clientContextRef.current,
          }),
        });

        if (res.status === 401) {
          stopAll();
          onClose();
          onRequireAuth?.();
          return;
        }
        if (!res.ok || !res.body) {
          throw new Error('Could not reach EVARADO Live right now.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let heardText = textPrompt || priorText;
        let replyAccum = '';
        let gotAnyAudio = false;
        let sawSilence = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (controller.signal.aborted) return;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith('data:')) continue;
            try {
              const payload = JSON.parse(line.slice(5).trim()) as {
                type: string;
                text?: string;
                userText?: string;
                pcm?: string;
                message?: string;
              };
              if (payload.type === 'user' && payload.text) {
                heardText = payload.text;
                currentTurnUserTextRef.current = payload.text;
                setUserCaption(payload.text);
              } else if (payload.type === 'ai_delta' && payload.text) {
                replyAccum += payload.text;
                setAiCaption(replyAccum);
              } else if (payload.type === 'ai_done' && payload.text) {
                replyAccum = payload.text;
                if (payload.userText) {
                  heardText = payload.userText;
                  currentTurnUserTextRef.current = payload.userText;
                }
                setAiCaption(payload.text);
                committedCurrentTurnRef.current = true;
                // Clear merged preview now that BOTH parts were answered cleanly!
                pendingUserTextPartsRef.current = [];
                pendingAudioClipsRef.current = [];
                setMergedPreview('');
                if (heardText) {
                  historyRef.current = [
                    ...historyRef.current,
                    { role: 'user', text: heardText },
                    { role: 'assistant', text: payload.text },
                  ];
                  setTurns((prev) => [
                    ...prev,
                    { role: 'user', text: heardText, timestamp: Date.now() },
                    { role: 'assistant', text: payload.text!, timestamp: Date.now() },
                  ]);
                  onTurnComplete(heardText, payload.text);
                }
              } else if (payload.type === 'audio' && payload.pcm) {
                gotAnyAudio = true;
                schedulePcmChunk(payload.pcm);
              } else if (payload.type === 'tts_fallback' && payload.text) {
                pendingFallbackTextRef.current = payload.text;
              } else if (payload.type === 'silence') {
                sawSilence = true;
              } else if (payload.type === 'error') {
                setErrorNote(payload.message || 'Voice reply failed.');
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }

        if (controller.signal.aborted || !activeRef.current) return;

        if (sawSilence) {
          scheduleNextListen();
          return;
        }

        streamEndedRef.current = true;
        if (gotAnyAudio) {
          if (activeSourcesRef.current.length === 0) {
            scheduleNextListen();
          } else {
            const ctx = playCtxRef.current;
            const remainingMs = ctx
              ? Math.max(400, Math.round((nextPlayTimeRef.current - ctx.currentTime) * 1000) + 350)
              : 1500;
            finishTimerRef.current = window.setTimeout(() => {
              if (
                activeRef.current &&
                streamEndedRef.current &&
                activeSourcesRef.current.length === 0 &&
                phaseRef.current === 'speaking'
              ) {
                scheduleNextListen();
              }
            }, remainingMs);
          }
        } else if (pendingFallbackTextRef.current || replyAccum) {
          fallbackBrowserSpeak(pendingFallbackTextRef.current || replyAccum);
        } else {
          scheduleNextListen();
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError' && activeRef.current) {
          setErrorNote('Connection slow/interrupted. Tap orb to try again.');
          updatePhase('idle');
        }
      }
    },
    [
      ensurePlayCtx,
      fallbackBrowserSpeak,
      language,
      onClose,
      onRequireAuth,
      onTurnComplete,
      scheduleNextListen,
      schedulePcmChunk,
      stopAll,
      stopAudioPlayback,
      updatePhase,
    ]
  );

  useEffect(() => {
    runVoiceTurnRef.current = runVoiceTurn;
  }, [runVoiceTurn]);

  useEffect(() => {
    startRecordingOnWarmStreamRef.current = startRecordingOnWarmStream;
  }, [startRecordingOnWarmStream]);

  useEffect(() => {
    handleBargeInRef.current = handleBargeIn;
  }, [handleBargeIn]);

  useEffect(() => {
    if (open) {
      activeRef.current = true;
      pausedRef.current = false;
      mutedRef.current = false;
      clearPendingContext();
      setTurns([]);
      setUserCaption('');
      setAiCaption('');
      setErrorNote('');
      setMuted(false);
      setPaused(false);
      setShowTranscript(false);
      setShowVoices(false);
      historyRef.current = initialHistory
        .slice(-6)
        .filter((m) => m.text.trim())
        .map((m) => ({ role: m.role, text: m.text.slice(0, 600) }));
      ensurePlayCtx();
      void ensureMicOpenAndListen();
    } else {
      stopAll();
    }
    return stopAll;
  }, [open, stopAll]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOrbTap = useCallback(() => {
    ensurePlayCtx();
    if (phaseRef.current === 'hearing' && hasSpokenRef.current) {
      finishCurrentRecording(false);
      return;
    }
    if (phaseRef.current === 'thinking' || phaseRef.current === 'speaking') {
      handleBargeInRef.current(phaseRef.current);
      return;
    }
    setPaused(false);
    pausedRef.current = false;
    setMuted(false);
    mutedRef.current = false;
    void ensureMicOpenAndListen();
  }, [ensureMicOpenAndListen, ensurePlayCtx, finishCurrentRecording]);

  const handleSelectVoice = (id: string) => {
    setActiveVoiceId(id);
    voiceIdRef.current = id;
    onSelectVoice?.(id);
    setShowVoices(false);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    if (next) {
      turnAbortRef.current?.abort();
      stopMicHardware();
      stopAudioPlayback();
      updatePhase('idle');
    } else {
      ensurePlayCtx();
      setPaused(false);
      pausedRef.current = false;
      void ensureMicOpenAndListen();
    }
  };

  const handleTogglePause = () => {
    const next = !paused;
    setPaused(next);
    pausedRef.current = next;
    if (next) {
      turnAbortRef.current?.abort();
      stopMicHardware();
      stopAudioPlayback();
      updatePhase('paused');
    } else if (!mutedRef.current) {
      ensurePlayCtx();
      void ensureMicOpenAndListen();
    } else {
      updatePhase('idle');
    }
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(speechSpeed);
    setSpeechSpeed(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
  };

  const handleAskEasier = () => {
    ensurePlayCtx();
    turnAbortRef.current?.abort();
    stopAudioPlayback();
    stopRecorderOnly(true);
    setPaused(false);
    pausedRef.current = false;
    const prompt =
      language === 'en'
        ? 'I still did not understand that. Explain it in a much easier way with one simple daily-life example.'
        : 'Samajh nahi aaya. Please aur easy way me ek simple daily-life example se samjhao.';
    void runVoiceTurnRef.current({ textPrompt: prompt });
  };

  if (!open) return null;

  const activeVoice = getVoiceById(activeVoiceId);
  const statusLabel =
    phase === 'listening'
      ? 'Boliye... I am listening (auto voice-detect ON)'
      : phase === 'hearing'
        ? 'Sun raha hoon · Rukiye ya tap karke bhejein'
        : phase === 'thinking'
          ? 'Soch raha hoon... (beech me bolenge to ruk jaunga)'
          : phase === 'speaking'
            ? `${activeVoice.name} bol raha hai · Beech me bolkar rok sakte hain`
            : phase === 'paused'
              ? 'Paused · Tap resume to talk'
              : phase === 'unsupported'
                ? 'Microphone not supported here'
                : muted
                  ? 'Microphone muted'
                  : 'Tap orb to start speaking';

  const orbScale =
    phase === 'hearing'
      ? 1.06 + energy * 0.28
      : phase === 'listening'
        ? 1 + energy * 0.16
        : phase === 'speaking'
          ? 1 + energy * 0.18
          : 1;

  const bars = [0.55, 0.9, 1.0, 0.85, 0.5];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="EVARADO Live voice conversation"
      className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden bg-black px-4 py-5 text-[#f4f4f5] sm:px-6 sm:py-6"
    >
      {/* Dynamic radial backdrop */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
          phase === 'hearing' || phase === 'speaking'
            ? 'opacity-50'
            : phase === 'listening'
              ? 'opacity-35'
              : 'opacity-20'
        }`}
        style={{
          background:
            phase === 'speaking'
              ? 'radial-gradient(circle at 50% 44%, rgba(56,189,248,0.45), rgba(124,108,246,0.22) 38%, transparent 72%)'
              : phase === 'hearing'
                ? 'radial-gradient(circle at 50% 44%, rgba(20,184,166,0.52), rgba(59,130,246,0.24) 40%, transparent 72%)'
                : phase === 'listening'
                  ? 'radial-gradient(circle at 50% 44%, rgba(66,133,244,0.38), rgba(20,184,166,0.16) 40%, transparent 72%)'
                  : phase === 'thinking'
                    ? 'radial-gradient(circle at 50% 44%, rgba(139,92,246,0.38), rgba(59,130,246,0.18) 40%, transparent 72%)'
                    : 'radial-gradient(circle at 50% 44%, rgba(148,163,184,0.16), transparent 65%)',
        }}
      />

      {/* Top Gemini-Live Header */}
      <div className="relative z-10 w-full max-w-2xl space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setShowVoices((v) => !v);
              setShowTranscript(false);
            }}
            className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-3.5 py-2 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-white/[0.15]"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                phase === 'hearing' || phase === 'listening'
                  ? 'animate-pulse bg-[#34d399]'
                  : phase === 'speaking'
                    ? 'animate-pulse bg-[#38bdf8]'
                    : phase === 'thinking'
                      ? 'animate-pulse bg-[#a78bfa]'
                      : 'bg-white/40'
              }`}
            />
            <span className="font-display text-sm font-medium">Live · {activeVoice.name}</span>
            <span className="hidden text-[11px] text-white/60 sm:inline">({activeVoice.toneTag})</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowTranscript((v) => !v);
                setShowVoices(false);
              }}
              aria-label="Toggle live transcript"
              className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium backdrop-blur-md transition-colors ${
                showTranscript
                  ? 'bg-[#1a73e8] text-white'
                  : 'bg-white/[0.08] text-white/85 hover:bg-white/[0.15]'
              }`}
            >
              <MessageSquareText className="h-4 w-4" />
              <span className="hidden sm:inline">Transcript</span>
              {turns.length > 0 && (
                <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] leading-none">
                  {turns.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                stopAll();
                onClose();
              }}
              aria-label="Close live voice"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white backdrop-blur-md transition-colors hover:bg-white/[0.18]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Collapsible Voice Picker Grid */}
        {showVoices && (
          <div className="rounded-3xl border border-white/10 bg-[#0e0e10]/95 p-3 shadow-2xl backdrop-blur-xl">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-white/60">
                Choose Clear HD Voice
              </span>
              <span className="text-[11px] text-white/45">Tap to switch live</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {VOICE_PERSONAS.map((v) => {
                const isSelected = v.id === activeVoiceId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleSelectVoice(v.id)}
                    className={`flex flex-col items-start gap-0.5 rounded-2xl p-2.5 text-left transition-all ${
                      isSelected
                        ? `bg-gradient-to-br ${v.accentClass} text-white shadow-md`
                        : 'bg-white/[0.06] text-white/85 hover:bg-white/[0.12]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-xs font-semibold">{v.name}</span>
                      {isSelected && <Check className="h-3.5 w-3.5" />}
                    </div>
                    <span className={`text-[10px] ${isSelected ? 'text-white/90' : 'text-white/55'}`}>
                      {v.gender} · {v.toneTag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Center: Orb or Live Transcript */}
      <div className="relative z-10 flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-5 overflow-hidden py-4 text-center">
        {showTranscript ? (
          <div className="custom-scrollbar flex h-full w-full max-w-xl flex-col gap-3 overflow-y-auto rounded-3xl border border-white/10 bg-black/30 p-4 text-left backdrop-blur-xl">
            {turns.length === 0 && !userCaption && !aiCaption ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-white/55">
                <MessageSquareText className="h-8 w-8 opacity-40" />
                <p className="text-sm">Start speaking — your live transcript will appear here.</p>
              </div>
            ) : (
              <>
                {turns.map((turn, i) => (
                  <div
                    key={`${turn.timestamp}-${i}`}
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      turn.role === 'user'
                        ? 'self-end bg-white/12 text-white'
                        : 'self-start bg-[#1a73e8]/25 text-[#d2e3fc]'
                    }`}
                  >
                    <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-60">
                      {turn.role === 'user' ? 'You' : activeVoice.name}
                    </div>
                    {turn.text}
                  </div>
                ))}
                {phase === 'thinking' && userCaption && (
                  <div className="max-w-[88%] self-end rounded-2xl bg-white/10 px-3.5 py-2 text-xs italic text-white/80">
                    {userCaption}
                  </div>
                )}
                {phase === 'thinking' && aiCaption && (
                  <div className="max-w-[88%] self-start rounded-2xl bg-[#1a73e8]/20 px-3.5 py-2 text-xs text-[#a8c7fa]">
                    {aiCaption}
                  </div>
                )}
                <div ref={transcriptEndRef} />
              </>
            )}
          </div>
        ) : (
          <>
            {mergedPreview && (
              <div className="max-w-md rounded-2xl border border-[#14b8a6]/35 bg-[#14b8a6]/15 px-3.5 py-1.5 text-[11.5px] text-[#99f6e4] backdrop-blur-md">
                <span className="font-semibold">Jod raha hoon:</span> &ldquo;{mergedPreview}&rdquo;
              </div>
            )}

            <button
              type="button"
              onClick={handleOrbTap}
              aria-label={
                phase === 'hearing'
                  ? 'Send voice message now'
                  : phase === 'speaking' || phase === 'thinking'
                    ? 'Interrupt and speak'
                    : 'Tap to speak now'
              }
              className="group relative flex h-60 w-60 items-center justify-center rounded-full focus:outline-none"
            >
              {(phase === 'listening' || phase === 'hearing' || phase === 'speaking') && (
                <>
                  <div
                    className={`animate-orb-ring absolute inset-3 rounded-full ${
                      phase === 'hearing' ? 'bg-[#14b8a6]/30' : 'bg-[#4285f4]/25'
                    }`}
                    style={{ animationDuration: phase === 'hearing' || phase === 'speaking' ? '1.8s' : '2.9s' }}
                  />
                  <div
                    className="animate-orb-ring absolute inset-3 rounded-full bg-[#38bdf8]/20"
                    style={{
                      animationDelay: '0.8s',
                      animationDuration: phase === 'hearing' || phase === 'speaking' ? '1.8s' : '2.9s',
                    }}
                  />
                </>
              )}

              <div
                style={{
                  transform: `scale(${orbScale.toFixed(3)})`,
                  transition: 'transform 85ms ease-out',
                }}
                className={`relative flex h-40 w-40 items-center justify-center rounded-full shadow-2xl ${
                  phase === 'speaking'
                    ? `bg-gradient-to-br ${activeVoice.accentClass} shadow-[0_0_95px_rgba(56,189,248,0.52)]`
                    : phase === 'hearing'
                      ? 'bg-gradient-to-br from-[#0d9488] via-[#14b8a6] to-[#3b82f6] shadow-[0_0_95px_rgba(20,184,166,0.58)]'
                      : phase === 'thinking'
                        ? 'animate-lumina-thinking bg-gradient-to-br from-[#4285f4] via-[#7c3aed] to-[#38bdf8] shadow-[0_0_80px_rgba(124,58,237,0.45)]'
                        : phase === 'listening'
                          ? 'bg-gradient-to-br from-[#1a73e8] via-[#3b82f6] to-[#14b8a6] shadow-[0_0_75px_rgba(59,130,246,0.48)]'
                          : phase === 'paused'
                            ? 'bg-gradient-to-br from-[#30343c] to-[#1e2128]'
                            : 'bg-gradient-to-br from-[#282d37] to-[#1c2029]'
                }`}
              >
                {phase === 'listening' || phase === 'hearing' || phase === 'speaking' ? (
                  <div className="flex h-12 items-center gap-1.5">
                    {bars.map((mult, idx) => {
                      const heightPx = Math.max(
                        10,
                        Math.round(12 + energy * 40 * mult + (idx === 2 ? 6 : 0))
                      );
                      return (
                        <span
                          key={idx}
                          style={{ height: `${heightPx}px`, transition: 'height 75ms ease-out' }}
                          className="w-2 rounded-full bg-white/95 shadow-sm"
                        />
                      );
                    })}
                  </div>
                ) : phase === 'thinking' ? (
                  <Loader2 className="h-11 w-11 animate-spin text-white" />
                ) : phase === 'paused' ? (
                  <Pause className="h-11 w-11 text-white/75" />
                ) : (
                  <LuminaStar size={54} className="brightness-150" />
                )}
              </div>
            </button>

            <div className="max-w-md space-y-2 px-2">
              <p className="font-display text-base font-medium tracking-tight text-white sm:text-lg">
                {statusLabel}
              </p>
              {userCaption && (
                <p className="line-clamp-2 text-sm text-white/80">&ldquo;{userCaption}&rdquo;</p>
              )}
              {aiCaption && (
                <p className="line-clamp-4 text-[14.5px] leading-relaxed text-[#a8c7fa]">
                  {aiCaption}
                </p>
              )}
              {errorNote && (
                <p className="rounded-2xl bg-[#601410]/85 px-4 py-2.5 text-xs leading-relaxed text-[#f2b8b5]">
                  {errorNote}
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="pb-safe relative z-10 flex w-full max-w-md flex-col items-center gap-3.5">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setEasyMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium backdrop-blur-md transition-colors ${
              easyMode
                ? 'bg-[#14b8a6]/25 text-[#5eead4] ring-1 ring-[#14b8a6]/45'
                : 'bg-white/[0.08] text-white/70 hover:bg-white/[0.15]'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5" />
            <span>Easy Teacher {easyMode ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={handleCycleSpeed}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[11px] font-medium text-white/85 backdrop-blur-md transition-colors hover:bg-white/[0.15]"
          >
            <Gauge className="h-3.5 w-3.5 text-[#8ab4f8]" />
            <span>{speechSpeed}x Speed</span>
          </button>

          {turns.length > 0 && (
            <button
              type="button"
              onClick={handleAskEasier}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1a73e8]/25 px-3 py-1.5 text-[11px] font-medium text-[#a8c7fa] ring-1 ring-[#1a73e8]/40 backdrop-blur-md transition-colors hover:bg-[#1a73e8]/40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Aur easy samjhao</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-3.5 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 backdrop-blur-xl">
          <button
            type="button"
            onClick={handleTogglePause}
            aria-label={paused ? 'Resume live chat' : 'Pause live chat'}
            title={paused ? 'Resume' : 'Pause'}
            className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
              paused
                ? 'bg-[#fbbc04] text-[#1f1f1f]'
                : 'bg-white/[0.1] text-white hover:bg-white/[0.2]'
            }`}
          >
            {paused ? <Play className="h-5 w-5 fill-current" /> : <Pause className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            disabled={phase === 'unsupported'}
            aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
            title={muted ? 'Unmute' : 'Mute'}
            className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors disabled:opacity-40 ${
              muted
                ? 'bg-white text-[#131314] hover:bg-[#e3e3e3]'
                : 'bg-white/[0.14] text-white hover:bg-white/[0.24]'
            }`}
          >
            {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
          </button>

          {phase === 'hearing' ? (
            <button
              type="button"
              onClick={() => finishCurrentRecording(false)}
              aria-label="Send spoken message"
              title="Send now"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[#14b8a6] text-white transition-colors hover:bg-[#0d9488]"
            >
              <Send className="h-5 w-5" />
            </button>
          ) : phase === 'speaking' || phase === 'thinking' ? (
            <button
              type="button"
              onClick={handleOrbTap}
              aria-label="Interrupt and speak"
              title="Interrupt & speak"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1a73e8] text-white transition-colors hover:bg-[#1557b0]"
            >
              <Hand className="h-5 w-5" />
            </button>
          ) : phase === 'idle' && !muted && !paused ? (
            <button
              type="button"
              onClick={handleOrbTap}
              aria-label="Speak now"
              title="Speak"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1a73e8] text-white transition-colors hover:bg-[#1557b0]"
            >
              <Volume2 className="h-5 w-5" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              stopAll();
              onClose();
            }}
            aria-label="End live chat"
            title="End live chat"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-[#ea4335] text-white transition-colors hover:bg-[#c5221f]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

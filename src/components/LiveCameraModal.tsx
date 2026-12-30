import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';

interface LiveCameraModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
  onFallbackUpload: () => void;
}

export const LiveCameraModal: React.FC<LiveCameraModalProps> = ({
  open,
  onClose,
  onCapture,
  onFallbackUpload,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [flash, setFlash] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setError(null);
      setStarting(true);
      try {
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices ||
          !navigator.mediaDevices.getUserMedia
        ) {
          throw new Error('UNSUPPORTED');
        }
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any available camera (e.g. laptop webcam)
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'UNSUPPORTED') {
          setError('Is browser me live camera support nahi hai. Neeche se photo upload karein.');
        } else {
          setError('Camera permission allow nahi hui ya camera busy hai. Permission allow karein ya file se photo choose karein.');
        }
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
      setCapturedUrl(null);
      setCapturedBlob(null);
      setError(null);
      return;
    }
    if (!capturedUrl) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facingMode]);

  useEffect(() => {
    return () => {
      stopStream();
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    };
  }, [capturedUrl, stopStream]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror selfie shot so it matches preview
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    setFlash(true);
    window.setTimeout(() => setFlash(false), 160);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        if (capturedUrl) URL.revokeObjectURL(capturedUrl);
        setCapturedBlob(blob);
        setCapturedUrl(url);
        stopStream();
      },
      'image/jpeg',
      0.9
    );
  };

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedBlob(null);
    void startCamera(facingMode);
  };

  const handleUsePhoto = () => {
    if (!capturedBlob) return;
    const file = new File([capturedBlob], `chanakya-cam-${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    onCapture(file);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Live Camera"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-xs sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/[0.12] bg-[#0a0a0c] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <Camera className="h-4.5 w-4.5 text-[#f4f4f5]" />
            <span className="font-display text-sm font-semibold">Live Camera</span>
          </div>
          <div className="flex items-center gap-1.5">
            {!capturedUrl && !error && (
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                aria-label="Switch camera"
                title="Switch front / back camera"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#d4d4d8] transition-colors hover:bg-white/[0.1]"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close camera"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#d4d4d8] transition-colors hover:bg-white/[0.1]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Viewfinder */}
        <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-black">
          {error ? (
            <div className="flex max-w-sm flex-col items-center gap-3 px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.08]">
                <Camera className="h-6 w-6 text-[#a1a1aa]" />
              </div>
              <p className="text-xs leading-relaxed text-[#d4d4d8]">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="rounded-full bg-white/[0.12] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.2]"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onFallbackUpload();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-medium text-black hover:bg-[#e4e4e7]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Open Camera / File</span>
                </button>
              </div>
            </div>
          ) : capturedUrl ? (
            <img
              src={capturedUrl}
              alt="Captured photo"
              className="h-full w-full object-contain"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
              />
              {starting && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/60 text-xs text-[#d4d4d8]">
                  Starting camera...
                </div>
              )}
              {flash && <div className="pointer-events-none absolute inset-0 bg-white/85" />}
            </>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-center gap-4 border-t border-white/[0.08] bg-[#0f0f11] px-5 py-4">
          {capturedUrl ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.16] bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/[0.14]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Retake</span>
              </button>
              <button
                type="button"
                onClick={handleUsePhoto}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-[#e4e4e7]"
              >
                <Check className="h-4 w-4" />
                <span>Use Photo</span>
              </button>
            </>
          ) : (
            !error && (
              <button
                type="button"
                disabled={starting}
                onClick={handleSnap}
                aria-label="Capture photo"
                className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white/85 bg-white/15 p-1 transition-transform active:scale-95 disabled:opacity-50"
              >
                <span className="h-full w-full rounded-full bg-white" />
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};

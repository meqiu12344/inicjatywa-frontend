'use client';

import { useEffect, useRef, useState } from 'react';
import { FRAME_RATIO, readTicketFrame, sampleWidths } from '../lib/gate/qrReader';

// Niektóre bilety dają się odczytać tylko przy jednej skali próbkowania.
// Pojedynczy brak odczytu nie oznacza, że bilet zniknął z kadru.
const EMPTY_FRAMES_TO_REARM = 2 * sampleWidths.length;

interface QRScannerProps {
  onScan: (decodedText: string) => void | boolean;
  onCameraActive?: (ready: boolean) => void;
  paused: boolean;
  className?: string;
}

export default function QRScanner({ onScan, onCameraActive, paused, className }: QRScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const activeRef = useRef(onCameraActive);
  // Tylko w pamięci bieżącego czytnika, również podczas wyświetlania wyniku.
  const heldCode = useRef<string | null>(null);
  const [held, setHeld] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => { onScanRef.current = onScan; }, [onScan]);
  useEffect(() => { activeRef.current = onCameraActive; }, [onCameraActive]);
  useEffect(() => { activeRef.current?.(ready); }, [ready, cameraError]);
  useEffect(() => () => {
    heldCode.current = null;
    activeRef.current?.(false);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || cameraError) return;
    let active = true;
    let stream: MediaStream | undefined;
    function stop() {
      stream?.getVideoTracks()[0]?.removeEventListener('ended', failed);
      stream?.getTracks().forEach(track => track.stop());
      if (video && video.srcObject === stream) video.srcObject = null;
    }
    function failed() {
      stop();
      if (active) {
        setReady(false);
        setCameraError(true);
      }
    }
    async function start(target: HTMLVideoElement) {
      setReady(false);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (!active) return stop();
        stream.getVideoTracks()[0]?.addEventListener('ended', failed, { once: true });
        target.srcObject = stream;
        await target.play();
        if (active && target.srcObject === stream) setReady(true);
      } catch {
        failed();
      }
    }
    void start(video);
    return () => {
      active = false;
      stop();
    };
  }, [cameraError]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !ready || paused) return;
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      setReady(false);
      setCameraError(true);
      return;
    }
    let timer: number;
    let attempt = 0;
    let failures = 0;
    let emptyFrames = 0;
    let lastFrameTime = -1;
    function scan() {
      if (!video || !ctx) return;
      if (document.hidden || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        emptyFrames = 0;
      } else {
        let code: string | null = null;
        try {
          code = readTicketFrame(ctx, video, attempt++);
          failures = 0;
        } catch {
          // Zmiana orientacji może chwilowo przerwać dostęp do klatek.
          emptyFrames = 0;
          if (++failures >= 3) {
            setReady(false);
            setCameraError(true);
            return;
          }
        }
        const normalized = code?.trim();
        if (normalized) {
          emptyFrames = 0;
          if (normalized === heldCode.current) {
            setHeld(true);
          } else if (onScanRef.current(normalized) !== false) {
            heldCode.current = normalized;
            setHeld(false);
            return;
          }
        } else if (!failures && heldCode.current && video.currentTime !== lastFrameTime) {
          if (++emptyFrames >= EMPTY_FRAMES_TO_REARM) {
            heldCode.current = null;
            setHeld(false);
          }
        }
        lastFrameTime = video.currentTime;
      }
      timer = window.setTimeout(scan, 100);
    }
    timer = window.setTimeout(scan, 0);
    return () => window.clearTimeout(timer);
  }, [ready, paused]);

  return (
    <div className={className}>
      <div className="relative mx-auto aspect-square w-full max-w-[min(30rem,66dvh)] overflow-hidden rounded-xl bg-black">
        <video ref={videoRef} muted autoPlay playsInline className="h-full w-full object-cover" />
        {cameraError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gray-900 p-4 text-center text-sm text-white">
            <p role="alert">Nie udało się uruchomić aparatu. Sprawdź dostęp do kamery lub wpisz kod ręcznie.</p>
            <button type="button" onClick={() => setCameraError(false)}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold">Spróbuj ponownie</button>
          </div>
        ) : !paused && (
          <div aria-hidden="true" className="pointer-events-none absolute rounded-xl border-2 border-indigo-300 shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]"
            style={{ inset: ((1 - FRAME_RATIO) * 50) + '%' }} />
        )}
      </div>
      {!paused && !cameraError && (
        <p role="status" className="mt-3 text-center text-sm text-gray-200">
          {!ready ? 'Uruchamianie aparatu…' : held ? 'Odsuń zeskanowany bilet' : 'Umieść cały kod QR w ramce'}
        </p>
      )}
    </div>
  );
}

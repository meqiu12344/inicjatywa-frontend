'use client';

import { useEffect, useRef, useState } from 'react';
import { FRAME_RATIO, readTicketFrame } from '../lib/gate/qrReader';

interface QRScannerProps {
  onScan: (decodedText: string) => void;
  paused: boolean;
  className?: string;
}

export default function QRScanner({ onScan, paused, className }: QRScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [cameraError, setCameraError] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => { onScanRef.current = onScan; }, [onScan]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || cameraError) return;
    let active = true;
    let stream: MediaStream | undefined;
    function stop() {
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
        if (active) setReady(true);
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
    function scan() {
      if (!video || !ctx) return;
      if (!document.hidden) {
        let code: string | null = null;
        try {
          code = readTicketFrame(ctx, video, attempt++);
          failures = 0;
        } catch {
          // Zmiana orientacji może chwilowo przerwać dostęp do klatek.
          if (++failures >= 3) {
            setReady(false);
            setCameraError(true);
            return;
          }
        }
        if (code) {
          // Po odczycie czekaj na wznowienie przez obsługę bramki.
          onScanRef.current(code);
          return;
        }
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
        <p className="mt-3 text-center text-sm text-gray-200">
          {ready ? 'Umieść cały kod QR w ramce' : 'Uruchamianie aparatu…'}
        </p>
      )}
    </div>
  );
}

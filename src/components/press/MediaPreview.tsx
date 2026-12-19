'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye, Headphones, X } from 'lucide-react';
import { fetchPressBlob, PressAttachment, pressError } from '@/lib/api/press';

const formats: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4',
};

function AudioPlayer({ source, name, onError }: { source: string; name: string; onError: () => void }) {
  const [seconds, setSeconds] = useState<number | null>(null);
  return (
    <>
      <audio
        src={source}
        controls
        preload="metadata"
        aria-label={name}
        onDurationChange={event => {
          const duration = event.currentTarget.duration;
          setSeconds(Number.isFinite(duration) && duration > 0 ? Math.max(1, Math.round(duration)) : null);
        }}
        onError={onError}
      />
      {seconds !== null && (
        <small role="status">Czas nagrania {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</small>
      )}
    </>
  );
}

function PreviewContent({ attachment, mediaType, onPlayback, draft }: {
  attachment: PressAttachment; mediaType: string; onPlayback?: (id: number) => void; draft: boolean;
}) {
  const started = useRef(false);
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    setSource(''); setError('');
    async function load() {
      try {
        const blob = await fetchPressBlob(`/press/attachments/${attachment.id}/${draft ? 'draft' : 'preview'}/`, controller.signal);
        if (controller.signal.aborted) return;
        if (blob.type.split(';')[0] !== mediaType) {
          setError('Nieprawidłowy format podglądu. Pobierz plik, aby sprawdzić go lokalnie.');
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      } catch (failure) {
        if (!controller.signal.aborted) setError(pressError(failure));
      }
    }
    void load();
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [attachment.id, attempt, mediaType, draft]);

  return <div className="press-preview-content" onPlayingCapture={() => {
    // Pausing, seeking and resuming the same preview do not count as new starts.
    if (!started.current) {
      started.current = true;
      onPlayback?.(attachment.id);
    }
  }}>
    {error ? <div><p role="alert" className="press-error">{error}</p><button onClick={() => setAttempt(attempt + 1)}>Spróbuj ponownie</button></div> : !source ? <p role="status">Ładowanie podglądu…</p> : mediaType.startsWith('image/') ?
      <img src={source} alt={attachment.original_name} onError={() => setError('Nie udało się wyświetlić obrazu.')} /> : mediaType.startsWith('audio/') ?
      <AudioPlayer source={source} name={attachment.original_name} onError={() => setError('Przeglądarka nie obsługuje tego nagrania. Pobierz plik.')} /> :
      <video src={source} controls playsInline preload="metadata" aria-label={attachment.original_name} onError={() => setError('Przeglądarka nie obsługuje kodeka tego filmu. Pobierz plik.')} />}
  </div>;
}

export default function MediaPreview({ attachment, blocked, radio = false, onPlayback, draft = false }: {
  attachment: PressAttachment; blocked: boolean; radio?: boolean; onPlayback?: (id: number) => void; draft?: boolean;
}) {
  const [opened, setOpened] = useState(false);
  const mediaType = formats[attachment.original_name.split('.').pop()?.toLowerCase() ?? ''];
  if (!mediaType) return null;
  const expanded = opened && !blocked;
  const Icon = expanded ? X : radio ? Headphones : Eye;
  return <div className="press-preview">
    <button type="button" disabled={blocked} aria-expanded={expanded} onClick={() => setOpened(!opened)}>
      <Icon size={17} aria-hidden />
      {radio ? (
        <span>{expanded ? 'Zamknij odsłuch' : 'Odsłuchaj'} {attachment.original_name}</span>
      ) : expanded ? 'Zamknij podgląd' : 'Podgląd'}
    </button>
    {expanded && <PreviewContent attachment={attachment} mediaType={mediaType} onPlayback={onPlayback} draft={draft} />}
  </div>;
}
